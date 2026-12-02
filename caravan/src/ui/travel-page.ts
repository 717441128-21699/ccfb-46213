// 沙漠行进页：队伍状态、行动控制、事件日志、绿洲取水弹窗
import {
  CAMEL_MAX_BODY_WATER, DAY_SLOTS, PACE_LABEL, SEASON_LABEL,
} from '../sim/constants';
import {
  advance, dismissOasis, drawOasis, drinkFillAtOasis, oasisCapacityForBody,
  oasisCapacityForSkins,
} from '../sim/engine';
import {
  aliveCamels, camelLoad, currentHeat, distanceToNextStop, isNight, nextStopName,
  terrainAt, totalBodyWater, totalRations, totalWaterInSkins, waterBalanceError,
} from '../sim/helpers';
import type { ActionKind, GameState, Pace } from '../sim/types';

const WEATHER_TEXT: Record<string, { t: string; cls: string }> = {
  clear: { t: '晴朗', cls: 'good' },
  windy: { t: '起风', cls: 'warn' },
  warning: { t: '天色昏黄 · 沙暴将至', cls: 'bad' },
  storm: { t: '沙暴肆虐', cls: 'bad' },
};

export function renderTravelPage(
  s: GameState,
  onChange: () => void,
): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = `
    <div class="panel">
      <div class="flex-between">
        <div>
          <h2 style="border:none;margin:0;padding:0">第二页 · 穿沙西行</h2>
          <div style="margin-top:6px">
            <span class="pill">${SEASON_LABEL[s.season]}季 · 第 ${s.day} 天 · ${DAY_SLOTS[s.slotIndex].name}
            ${isNight(s) ? '（夜间凉爽省水）' : ''}</span>
            <span class="pill ${WEATHER_TEXT[s.weather].cls}">${WEATHER_TEXT[s.weather].t}
            ${s.weather === 'storm' ? `（剩 ${s.stormBlocksLeft} 段）` : ''}</span>
            <span class="pill">热度 ${(currentHeat(s) * 100).toFixed(0)}%</span>
            <span class="pill">${terrainAt(s) === 'dune' ? '沙丘' : terrainAt(s) === 'saltflat' ? '盐渍地' : '戈壁'}</span>
          </div>
        </div>
        <div class="right">
          <div class="muted">距 ${nextStopName(s)}</div>
          <div style="font-size:22px;font-weight:bold;color:var(--accent-deep)">
            ${distanceToNextStop(s)} 里</div>
          <div class="muted">已走 ${s.position} / ${s.route.totalDistance} 里</div>
        </div>
      </div>
      <div class="bar" style="margin-top:10px"><i class="stam" style="width:${(s.position / s.route.totalDistance) * 100}%"></i></div>
    </div>

    <div class="grid two" style="margin-top:14px">
      <div class="panel">
        <h3>驼队家底（水账守恒）</h3>
        <div class="stat-row">
          <div class="stat"><div class="k">水袋存水</div><div class="v water">${Math.round(totalWaterInSkins(s))}</div><div class="muted">斤</div></div>
          <div class="stat"><div class="k">骆驼体内水</div><div class="v water">${Math.round(totalBodyWater(s))}</div><div class="muted">斤 / 上限 ${aliveCamels(s).length * CAMEL_MAX_BODY_WATER}</div></div>
          <div class="stat"><div class="k">干粮</div><div class="v">${Math.round(totalRations(s))}</div><div class="muted">斤</div></div>
          <div class="stat"><div class="k">银两</div><div class="v">${s.silver}</div><div class="muted">两</div></div>
        </div>
        <div class="help">
          初始水 ${Math.round(s.ledger.initialWater)} 斤 + 绿洲补水 ${Math.round(s.ledger.oasisDrawn)} 斤
          = 留存 ${Math.round(s.ledger.remaining)} + 驼喝 ${Math.round(s.ledger.drunkByCamels)}
          + 人喝 ${Math.round(s.ledger.drunkByPeople)} + 损失 ${Math.round(s.ledger.lossWater)}
          <span class="${Math.abs(waterBalanceError(s)) < 0.25 ? 'tag-good' : 'tag-bad'}">
          （账差 ${waterBalanceError(s)}）</span>
        </div>
        <h3>各峰骆驼</h3>
        <div id="camel-list"></div>
        <h3>驼工</h3>
        <div class="camel-row">
          <span class="nm">${s.party.members}人</span>
          <div class="bars">
            <div class="bar"><i class="stam ${s.party.stamina < 25 ? 'low' : ''}" style="width:${s.party.stamina}%"></i></div>
          </div>
          <span class="muted">体力 ${s.party.stamina.toFixed(0)}</span>
        </div>
      </div>

      <div class="panel">
        <h3>决策：这一时段怎么走</h3>
        <p class="help" id="weather-hint"></p>
        <div id="action-buttons"></div>
        <h3>行旅日志</h3>
        <div class="log" id="event-log"></div>
      </div>
    </div>`;

  // 天气提示
  const hint = root.querySelector('#weather-hint')!;
  if (s.weather === 'warning') {
    hint.innerHTML = '⚠️ <b>沙暴前兆！</b>下一时段沙暴就到，现在应立刻让骆驼卧倒，硬走会走散。';
  } else if (s.weather === 'storm') {
    hint.innerHTML = '🌪️ 沙暴正猛。<b>卧倒等待</b>只损失少量水；硬走会洒漏水袋、还可能走散骆驼。';
  } else if (s.slotIndex === 2) {
    hint.innerHTML = '☀️ 现在是午后最热的时辰，耗水最快。可考虑卧倒避暑，等凌晨/夜里趁凉赶路。';
  } else if (isNight(s)) {
    hint.innerHTML = '🌙 夜里凉快，行进比正午省水，是赶路的好时辰。';
  } else {
    hint.innerHTML = '天气尚可。注意权衡：疾行快但耗水耗体力，缓行省水但走得慢。';
  }

  // 行动按钮
  const btnBox = root.querySelector('#action-buttons')!;
  const paces: Pace[] = ['slow', 'normal', 'fast'];
  btnBox.innerHTML = paces.map((p) =>
    `<button data-act="march" data-pace="${p}">${PACE_LABEL[p]}赶路</button>`).join('')
    + `<button class="ghost" data-act="hunker">原地卧倒/歇息</button>`
    + `<button class="ghost" data-act="rest">扎营休整(恢复体力)</button>`;
  btnBox.querySelectorAll('button').forEach((b) => {
    b.addEventListener('click', () => {
      const act = b.dataset.act as ActionKind;
      advance(s, { kind: act, pace: b.dataset.pace as Pace });
      onChange();
    });
  });

  // 骆驼列表
  const list = root.querySelector('#camel-list')!;
  list.innerHTML = aliveCamels(s).map((c) => {
    const load = camelLoad(c);
    const goodsW = c.goods.silk + c.goods.tea + c.goods.spice;
    return `<div class="camel-row">
      <span class="nm">${c.name}</span>
      <div class="bars">
        <div class="bar"><i class="stam ${c.stamina < 25 ? 'low' : ''}" style="width:${c.stamina}%"></i></div>
        <div class="bar"><i class="water ${c.bodyWater < 12 ? 'low' : ''}" style="width:${(c.bodyWater / c.maxBodyWater) * 100}%"></i></div>
      </div>
      <span class="muted">体${c.stamina.toFixed(0)} 水${c.bodyWater.toFixed(0)} 驮${Math.round(load)}/${c.capacity}</span>
      <span class="muted">${goodsW > 0 ? '货' + Math.round(goodsW) : ''}</span>
    </div>`;
  }).join('') || '<p class="tag-bad">已无可用骆驼！</p>';

  // 日志
  root.querySelector('#event-log')!.innerHTML = s.events.slice(0, 30).map((e) =>
    `<div class="e-${e.kind}"><span class="t">第${e.day}天·${DAY_SLOTS[e.slotIndex].name}</span>${e.text}</div>`)
    .join('');

  // 失败/抵达遮罩由主程序按 status 切换页面，这里只补绿洲弹窗
  if (s.oasisPrompt) root.appendChild(renderOasisModal(s, onChange));
  return root;
}

function renderOasisModal(s: GameState, onChange: () => void): HTMLElement {
  const os = s.oasisPrompt!;
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  const dry = os.seasonDried || os.remaining <= 0;
  mask.innerHTML = `
    <div class="modal">
      <h3>抵达 ${os.name}</h3>
      ${dry
    ? '<p class="tag-bad">这一季水眼干涸，井底只剩湿沙，取不到水。本季节内不会恢复，须等换季。</p>'
    : `<p>泉中本季还剩 <b>${Math.round(os.remaining)}</b> 斤水，先到的商队已打走
       <b>${Math.round(os.otherDraw)}</b> 斤——去的人多，水就不够分。</p>
       <p class="muted">你的水袋还能装 ${Math.round(oasisCapacityForSkins(s))} 斤，
       骆驼体内还能喝 ${Math.round(oasisCapacityForBody(s))} 斤。</p>
       <label class="field"><span class="lbl">装水袋（斤）</span>
         <input type="number" id="oasis-skins" min="0" value="0" max="${os.remaining}"></label>
       <label class="field"><span class="lbl">给骆驼喝（斤）</span>
         <input type="number" id="oasis-body" min="0" value="0" max="${os.remaining}"></label>
       <div id="oasis-msg"></div>`}
      <div style="margin-top:14px">
        ${dry ? '' : '<button class="good" id="oasis-drinkall">骆驼一键喝饱</button>'}
        <button id="oasis-leave">离开绿洲继续西行</button>
      </div>
    </div>`;

  if (!dry) {
    const skinsInp = mask.querySelector<HTMLInputElement>('#oasis-skins')!;
    const bodyInp = mask.querySelector<HTMLInputElement>('#oasis-body')!;
    const msg = mask.querySelector('#oasis-msg')!;
    const validate = () => {
      const a = Number(skinsInp.value) || 0;
      const b = Number(bodyInp.value) || 0;
      if (a + b > os.remaining + 0.001) {
        msg.innerHTML = '<span class="pill bad">取水总量超过泉中剩余</span>';
      } else {
        msg.innerHTML = '<span class="pill good">可取</span>';
      }
    };
    skinsInp.addEventListener('input', validate);
    bodyInp.addEventListener('input', validate);

    mask.querySelector('#oasis-drinkall')!.addEventListener('click', () => {
      drinkFillAtOasis(s);
      onChange();
    });
    mask.querySelector('#oasis-leave')!.addEventListener('click', () => {
      const a = Number(skinsInp.value) || 0;
      const b = Number(bodyInp.value) || 0;
      if (a > 0) drawOasis(s, a, 'skins');
      if (b > 0) drawOasis(s, b, 'body');
      dismissOasis(s);
      onChange();
    });
  } else {
    mask.querySelector('#oasis-leave')!.addEventListener('click', () => {
      dismissOasis(s);
      onChange();
    });
  }
  return mask;
}
