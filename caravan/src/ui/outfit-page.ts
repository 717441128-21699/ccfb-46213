// 出城备货页：选商路、季节、骆驼数、驼工数、备货量
import {
  CAMEL_CAPACITY, CAMEL_MAX_BODY_WATER, CITIES, RATION_PRICE_PER_JIN,
  ROUTES, SEASON_LABEL_FULL, SEASON_ORDER, START_CAMEL_PRICE, WATER_PRICE_PER_JIN,
} from '../sim/constants';
import { checkOutfit, outfitCost, type OutfitParams } from '../sim/engine';
import type { GameState, GoodKind, Season } from '../sim/types';

export interface OutfitSelections {
  routeId: string;
  season: Season;
  camelCount: number;
  partyMembers: number;
  goods: Record<GoodKind, number>;
  waterTotal: number;
  rations: number;
}

export function defaultSelections(): OutfitSelections {
  return {
    routeId: ROUTES[1].id,
    season: 'autumn',
    camelCount: 5,
    partyMembers: 4,
    goods: { silk: 200, tea: 200, spice: 0 },
    waterTotal: 5 * CAMEL_MAX_BODY_WATER + 250,
    rations: 180,
  };
}

export function renderOutfitPage(
  s: GameState,
  sel: OutfitSelections,
  onOutfit: (p: OutfitParams) => void,
  onWorldChange: (routeId: string, season: Season) => void,
): HTMLElement {
  const root = document.createElement('div');
  const city = CITIES.dunhuang;

  const routeCards = ROUTES.map((r) => `
    <div class="route-card ${sel.routeId === r.id ? 'sel' : ''}" data-route="${r.id}">
      <h4>${r.name}</h4>
      <p>全程 <b>${r.totalDistance}</b> 里 · 途经 ${r.oases.map((o) => o.name).join('、')}</p>
      <p>${r.description}</p>
    </div>`).join('');

  const seasonCards = SEASON_ORDER.map((sea) => `
    <div class="season-card ${sel.season === sea ? 'sel' : ''}" data-season="${sea}">
      <h4>${SEASON_LABEL_FULL[sea].split('（')[0]}</h4>
      <p>${SEASON_LABEL_FULL[sea].split('（')[1]?.replace('）', '') ?? ''}</p>
    </div>`).join('');

  root.innerHTML = `
    <div class="panel">
      <h2>第一页 · 敦煌城外备货</h2>
      <p class="help">${city.flavor} 你手头有 <b>${s.silver}</b> 两银。出城后每一步消耗都照实结算，
      水袋和货物一起占骆驼驮量——水带多了货就少，货驮重了骆驼走得慢、喝得多。</p>
    </div>

    <div class="panel" style="margin-top:14px">
      <h3>① 选一条商路</h3>
      <div class="grid three">${routeCards}</div>
      <h3>② 选出发季节</h3>
      <div class="grid" style="grid-template-columns:repeat(4,1fr)">${seasonCards}</div>
    </div>

    <div class="panel" style="margin-top:14px">
      <h3>③ 组队与备货</h3>
      <div class="grid two">
        <div>
          <label class="field"><span class="lbl">骆驼（峰）</span>
            <input type="number" id="in-camels" min="1" max="12" value="${sel.camelCount}">
            <span class="muted">每峰驮量 ${CAMEL_CAPACITY} 斤、买价 ${START_CAMEL_PRICE} 两</span>
          </label>
          <label class="field"><span class="lbl">驼工（人）</span>
            <input type="number" id="in-party" min="2" max="8" value="${sel.partyMembers}">
            <span class="muted">人也要喝水吃干粮</span>
          </label>
          <label class="field"><span class="lbl">丝绸（斤）</span>
            <input type="number" id="in-silk" min="0" value="${sel.goods.silk}">
            <span class="muted">买价 ${city.prices.silk} 两/斤</span>
          </label>
          <label class="field"><span class="lbl">茶叶（斤）</span>
            <input type="number" id="in-tea" min="0" value="${sel.goods.tea}">
            <span class="muted">买价 ${city.prices.tea} 两/斤</span>
          </label>
          <label class="field"><span class="lbl">香料（斤）</span>
            <input type="number" id="in-spice" min="0" value="${sel.goods.spice}">
            <span class="muted">买价 ${city.prices.spice} 两/斤（敦煌极贵）</span>
          </label>
        </div>
        <div>
          <label class="field"><span class="lbl">总备水（斤）</span>
            <input type="number" id="in-water" min="0" value="${sel.waterTotal}">
            <span class="muted">${WATER_PRICE_PER_JIN} 两/斤；含骆驼出城喝饱的体内水</span>
          </label>
          <label class="field"><span class="lbl">干粮（斤）</span>
            <input type="number" id="in-rations" min="0" value="${sel.rations}">
            <span class="muted">${RATION_PRICE_PER_JIN} 两/斤</span>
          </label>
          <div id="load-summary" class="help" style="margin-top:10px"></div>
          <div id="cost-summary" style="margin-top:10px"></div>
          <div id="outfit-msg"></div>
          <button class="good" id="btn-depart" style="margin-top:12px">封垛出城，西出阳关 →</button>
        </div>
      </div>
    </div>`;

  // 交互
  root.querySelectorAll<HTMLElement>('[data-route]').forEach((card) => {
    card.addEventListener('click', () => {
      sel.routeId = card.dataset.route!;
      onWorldChange(sel.routeId, sel.season);
    });
  });
  root.querySelectorAll<HTMLElement>('[data-season]').forEach((card) => {
    card.addEventListener('click', () => {
      sel.season = card.dataset.season as Season;
      onWorldChange(sel.routeId, sel.season);
    });
  });

  const num = (id: string) => Math.max(0, Number(root.querySelector<HTMLInputElement>(id)?.value ?? 0));
  const readParams = (): OutfitParams => ({
    camelCount: Math.round(num('#in-camels')),
    partyMembers: Math.round(num('#in-party')),
    goods: { silk: num('#in-silk'), tea: num('#in-tea'), spice: num('#in-spice') },
    waterTotal: num('#in-water'),
    rations: num('#in-rations'),
  });

  function refresh(): void {
    // 同步选择态到卡片
    root.querySelectorAll<HTMLElement>('[data-route]').forEach((c) =>
      c.classList.toggle('sel', c.dataset.route === sel.routeId));
    root.querySelectorAll<HTMLElement>('[data-season]').forEach((c) =>
      c.classList.toggle('sel', c.dataset.season === sel.season));

    const p = readParams();
    const bodyFill = p.camelCount * CAMEL_MAX_BODY_WATER;
    const skins = Math.max(0, p.waterTotal - bodyFill);
    const goodsW = p.goods.silk + p.goods.tea + p.goods.spice;
    const totalLoad = skins + p.rations + goodsW;
    const cap = p.camelCount * CAMEL_CAPACITY;
    const over = totalLoad > cap;
    const summary = root.querySelector('#load-summary')!;
    summary.innerHTML = `
      <div>骆驼体内喝饱需水 <b>${bodyFill}</b> 斤，装水袋 <b>${Math.round(skins)}</b> 斤</div>
      <div>总驮重 <b class="${over ? 'tag-bad' : ''}">${Math.round(totalLoad)}</b> 斤 / 驮量上限
      <b>${cap}</b> 斤 ${over ? '<span class="tag-bad">超重！</span>' : ''}</div>
      <div class="muted">驮重含：水袋 ${Math.round(skins)} + 干粮 ${p.rations} + 货 ${goodsW} 斤</div>`;

    const cost = outfitCost(s, p);
    const afford = cost <= s.silver;
    root.querySelector('#cost-summary')!.innerHTML = `
      <div class="stat-row">
        <div class="stat"><div class="k">总花费</div><div class="v ${afford ? '' : 'bad'}">${cost} 两</div></div>
        <div class="stat"><div class="k">剩余银两</div><div class="v">${Math.round((s.silver - cost) * 100) / 100}</div></div>
      </div>`;

    const check = checkOutfit(s, p);
    const msg = root.querySelector('#outfit-msg')!;
    msg.innerHTML = check.ok
      ? '<span class="pill good">备货可行</span>'
      : `<span class="pill bad">${check.reason}</span>`;
    root.querySelector<HTMLButtonElement>('#btn-depart')!.disabled = !check.ok;
  }

  root.querySelectorAll('input').forEach((inp) => inp.addEventListener('input', refresh));
  root.querySelector('#btn-depart')!.addEventListener('click', () => {
    const p = readParams();
    if (checkOutfit(s, p).ok) onOutfit(p);
  });

  refresh();
  return root;
}
