// 端到端冒烟测试：用系统 Chrome 驱动真实页面，走完 备货→行进→到城 三个页面
// 运行：node test/e2e-smoke.mjs（需先启动 vite dev server）
import puppeteer from 'puppeteer-core';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL = process.env.E2E_URL || 'http://localhost:5173/';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 页面每次行动后整体重建 DOM，元素句柄可能在重渲染瞬间失效；
// 每次都按选择器重新查询并对协议错误重试
async function clickFresh(selector, tries = 3) {
  for (let i = 0; i < tries; i += 1) {
    try {
      await page.waitForSelector(selector, { timeout: 15000 });
      await page.click(selector);
      return;
    } catch (e) {
      if (i === tries - 1) throw e;
      await sleep(300);
    }
  }
}
const errors = [];
const logs = [];

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  ],
});
let page;
try {
  page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1400 });
  page.on('console', (m) => {
    const t = m.text();
    logs.push(`[${m.type()}] ${t}`);
    // favicon 等静态资源 404 不算 JS 错误
    if (m.type() === 'error' && !t.includes('Failed to load resource')) errors.push(t);
  });
  page.on('pageerror', (e) => errors.push(`PAGEERROR: ${e.message}`));

  // Vite HMR 保持长连接，networkidle0 不会触发，用 domcontentloaded 后等待
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('h2', { timeout: 15000 });
  await sleep(800);

  // —— 页面一：备货页 ——
  const outfitTitle = await page.$eval('h2', (e) => e.textContent);
  assert(outfitTitle.includes('备货'), '备货页标题');
  const routeCards = await page.$$eval('.route-card', (els) => els.length);
  assert(routeCards === 3, `渲染 3 条商路（实际 ${routeCards}）`);
  const seasonCards = await page.$$eval('.season-card', (els) => els.length);
  assert(seasonCards === 4, `渲染 4 个季节（实际 ${seasonCards}）`);
  // 切换到南线、夏季，验证世界重建（标题提示更新）
  await page.click('[data-route="south"]');
  await sleep(150);
  await page.click('[data-season="summer"]');
  await sleep(150);
  const selRoute = await page.$eval('.route-card.sel', (e) => e.dataset.route);
  assert(selRoute === 'south', '切换商路生效');
  // 切回中线秋季（绿洲较稳，便于走到终点）
  await page.click('[data-route="middle"]');
  await page.click('[data-season="autumn"]');
  await sleep(150);
  // 出城按钮初始应可用（默认备货可行）
  const departDisabled = await page.$eval('#btn-depart', (b) => b.disabled);
  assert(!departDisabled, '默认备货可出城');
  await page.click('#btn-depart');
  await sleep(600);

  // —— 页面二：行进页 ——
  const travelTitle = await page.$eval('h2', (e) => e.textContent);
  assert(travelTitle.includes('穿沙西行'), `进入行进页（实际：${travelTitle}）`);
  const camels = await page.$$eval('.camel-row', (els) => els.length);
  assert(camels >= 5, `渲染骆驼行（实际 ${camels}）`);
  const ledgerText = await page.$eval('.help', (e) => e.textContent);
  assert(ledgerText.includes('账差'), '显示水账守恒');

  // 连续行进，遇到绿洲弹窗就取水后离开，最多 120 个时段
  let arrived = false;
  let oasesVisited = 0;
  for (let i = 0; i < 140; i += 1) {
    // 绿洲弹窗
    const modal = await page.$('.modal-mask');
    if (modal) {
      oasesVisited += 1;
      if (await page.$('#oasis-drinkall')) { await clickFresh('#oasis-drinkall'); await sleep(120); }
      if (await page.$('#oasis-leave')) { await clickFresh('#oasis-leave'); await sleep(150); }
      continue;
    }
    // 失败遮罩
    const fail = await page.$('#btn-retry');
    if (fail) throw new Error(`旅程在第 ${i} 步失败`);
    // 到城则退出
    const h2 = await page.$eval('h2', (e) => e.textContent).catch(() => '');
    if (h2.includes('互市')) { arrived = true; break; }

    // 沙暴/预警或正午 -> 卧倒；否则常速赶路
    const pillText = await page.$eval('.panel', (e) => e.textContent).catch(() => '');
    if (pillText.includes('沙暴')) {
      await clickFresh('[data-act="hunker"]');
    } else {
      await clickFresh('[data-act="march"][data-pace="normal"]');
    }
    await sleep(70);
  }
  assert(arrived, '能走到鄯善进入交易页');
  assert(oasesVisited >= 2, `中途停靠绿洲（实际 ${oasesVisited} 处）`);

  // —— 页面三：交易页 ——
  const marketTitle = await page.$eval('h2', (e) => e.textContent);
  assert(marketTitle.includes('互市'), `交易页标题（实际：${marketTitle}）`);
  const rows = await page.$$eval('tbody tr', (els) => els.length);
  assert(rows >= 3, `行情表至少 3 行（实际 ${rows}）`);
  // 卖出丝绸（输入框默认值 "0"，用赋值而非逐键 type，避免追加成 "050"）
  await page.$eval('#qty-silk', (el) => { el.value = '50'; });
  const silverBefore = await page.$eval('.stat .v', (e) => Number(e.textContent));
  await page.click('[data-op="sell"][data-good="silk"]');
  await sleep(200);
  const silverAfter = await page.$eval('.stat .v', (e) => Number(e.textContent));
  assert(silverAfter > silverBefore, `卖出后银两增加（${silverBefore} -> ${silverAfter}）`);
  // 水账误差应接近 0
  const bodyText = await page.$eval('body', (e) => e.textContent);
  const errMatch = bodyText.match(/水账误差[^\d-]*(-?[\d.]+)/);
  assert(errMatch && Math.abs(Number(errMatch[1])) < 0.25,
    `到城水账误差≈0（实际 ${errMatch?.[1]}）`);

  console.log('\n✅ E2E 冒烟通过：备货→行进→绿洲取水→到城交易 全流程无错');
  console.log(`   停靠绿洲 ${oasesVisited} 处，卖丝绸 50 斤，银两 ${silverBefore}→${silverAfter}`);
} catch (e) {
  console.error('❌ E2E 失败:', e.message);
  await page.screenshot({ path: 'C:/Users/Administrator/AppData/Local/Temp/e2e-fail.png' }).catch(() => {});
  process.exitCode = 1;
} finally {
  if (errors.length) {
    console.log('\n--- 浏览器控制台错误 ---');
    errors.forEach((e) => console.log(' •', e));
    process.exitCode = 1;
  } else {
    console.log('（浏览器控制台无 error 级日志）');
  }
  await browser.close();
}

function assert(cond, msg) {
  if (!cond) throw new Error(`断言失败：${msg}`);
  console.log('  ✓', msg);
}
