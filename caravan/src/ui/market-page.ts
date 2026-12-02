// 到城交易页：清点货物、按行情买卖、查看本程盈亏，再组新一程
import { GOOD_LABEL } from '../sim/constants';
import { buyGoods, marketQuotes, sellGoods } from '../sim/engine';
import { totalGoods, waterBalanceError } from '../sim/helpers';
import type { GameState, GoodKind } from '../sim/types';

export function renderMarketPage(
  s: GameState,
  onChange: () => void,
  onRestart: () => void,
): HTMLElement {
  const root = document.createElement('div');
  const city = s.arrivalCity!;
  const onHand = totalGoods(s);
  const quotes = marketQuotes(city);
  const goods = Object.keys(GOOD_LABEL) as GoodKind[];

  const profit = s.silver; // 重启时以当前银两为新本钱
  const lostGoods = s.goodsLedger.lost;

  root.innerHTML = `
    <div class="panel">
      <h2>第三页 · ${city.name}互市</h2>
      <p class="help">${city.flavor}</p>
      <div class="stat-row">
        <div class="stat"><div class="k">随身银两</div><div class="v">${s.silver}</div><div class="muted">两</div></div>
        <div class="stat"><div class="k">本程倒下/走散骆驼</div><div class="v ${s.deaths ? 'bad' : 'good'}">${s.deaths}</div><div class="muted">峰</div></div>
        <div class="stat"><div class="k">损失货物</div><div class="v ${lostGoods ? 'bad' : 'good'}">${Math.round(lostGoods)}</div><div class="muted">斤</div></div>
        <div class="stat"><div class="k">水账误差</div><div class="v ${Math.abs(waterBalanceError(s)) < 0.25 ? 'good' : 'bad'}">${waterBalanceError(s)}</div><div class="muted">斤（应≈0）</div></div>
      </div>
      <p class="muted">全程 ${s.position} 里，用时 ${s.day} 天（${s.block} 个时辰段）。
      骆驼累计喝 ${Math.round(s.ledger.drunkByCamels)} 斤、驼工喝 ${Math.round(s.ledger.drunkByPeople)} 斤、
      各类损失 ${Math.round(s.ledger.lossWater)} 斤。</p>
    </div>

    <div class="panel" style="margin-top:14px">
      <h3>互市行情与交易</h3>
      <table>
        <thead><tr><th>货物</th><th>存货(斤)</th><th>买入价(两/斤)</th><th>卖出价(两/斤)</th><th>操作</th></tr></thead>
        <tbody>
          ${goods.map((g) => {
            const q = quotes.find((x) => x.good === g)!;
            const favored = city.favored.includes(g);
            return `<tr data-good="${g}">
              <td>${GOOD_LABEL[g]} ${favored ? '<span class="pill good">此地抢手</span>' : ''}</td>
              <td>${Math.round(onHand[g])}</td>
              <td>${q.buyPrice}</td>
              <td class="tag-good">${q.sellPrice}</td>
              <td>
                <input type="number" min="0" value="0" style="width:80px" id="qty-${g}">
                <button class="small good" data-op="sell" data-good="${g}">卖出</button>
                <button class="small" data-op="buy" data-good="${g}">买入</button>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      <div id="market-msg" style="margin-top:10px"></div>
    </div>

    <div class="panel" style="margin-top:14px">
      <h3>本程货账</h3>
      <table>
        <thead><tr><th>货物</th><th>累计买入</th><th>累计卖出</th><th>现存</th></tr></thead>
        <tbody>
          ${goods.map((g) => `<tr>
            <td>${GOOD_LABEL[g]}</td>
            <td>${Math.round(s.goodsLedger.bought[g])}</td>
            <td>${Math.round(s.goodsLedger.sold[g])}</td>
            <td>${Math.round(onHand[g])}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <div style="margin-top:14px">
        <button class="good" id="btn-restart">带着 ${Math.round(profit)} 两银，回敦煌再走一程 →</button>
      </div>
    </div>`;

  const msg = root.querySelector('#market-msg')!;
  root.querySelectorAll<HTMLElement>('[data-op]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const g = btn.dataset.good as GoodKind;
      const qty = Math.max(0, Number(root.querySelector<HTMLInputElement>(`#qty-${g}`)?.value ?? 0));
      if (qty <= 0) {
        msg.innerHTML = '<span class="pill bad">先填数量</span>';
        return;
      }
      const r = btn.dataset.op === 'sell' ? sellGoods(s, g, qty) : buyGoods(s, g, qty);
      msg.innerHTML = r.ok
        ? '<span class="pill good">成交</span>'
        : `<span class="pill bad">${r.reason}</span>`;
      onChange();
    });
  });

  root.querySelector('#btn-restart')!.addEventListener('click', onRestart);
  return root;
}
