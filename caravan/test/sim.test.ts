import { describe, expect, it } from 'vitest';
import {
  advance, applyOutfit, checkOutfit, createGame, dismissOasis, drawOasis,
  outfitCost, setDeterministicWeather, type OutfitParams,
} from '../src/sim/engine';
import {
  CAMEL_CAPACITY, CAMEL_MAX_BODY_WATER, DAY_SLOTS, SEASON_LENGTH_DAYS,
} from '../src/sim/constants';
import {
  camelLoad, camelSpeed, camelWaterDemand, currentHeat, rationsBalanceError,
  totalBodyWater, totalWaterInSkins, waterBalanceError,
} from '../src/sim/helpers';
import type { GameState, GoodKind, Season } from '../src/sim/types';

const goods = (silk = 0, tea = 0, spice = 0): Record<GoodKind, number> => ({
  silk, tea, spice,
});

function freshGame(seed = 42, route = 'middle', season: Season = 'autumn'): GameState {
  return createGame(seed, route, season);
}

/** 一组可行的备货参数：4 峰驼、4 人、适量水粮与货 */
function baseOutfit(s: GameState, override: Partial<OutfitParams> = {}): OutfitParams {
  const camels = override.camelCount ?? 4;
  return {
    camelCount: camels,
    partyMembers: 4,
    goods: goods(150, 150, 0),
    waterTotal: camels * CAMEL_MAX_BODY_WATER + 160,
    rations: 120,
    ...override,
  };
}

function outfitAndGo(s: GameState, p?: Partial<OutfitParams>): GameState {
  const params = baseOutfit(s, p);
  const check = checkOutfit(s, params);
  expect(check.ok, check.reason).toBe(true);
  expect(applyOutfit(s, params).ok).toBe(true);
  return s;
}

function marchMany(s: GameState, n: number, pace: 'slow' | 'normal' | 'fast' = 'normal'): void {
  for (let i = 0; i < n; i += 1) {
    if (s.status !== 'traveling') break;
    if (s.oasisPrompt) dismissOasis(s);
    advance(s, { kind: 'march', pace });
  }
}

describe('出城备货', () => {
  it('每峰驼的驮重不超过驮量', () => {
    const s = outfitAndGo(freshGame());
    for (const c of s.camels) {
      expect(camelLoad(c)).toBeLessThanOrEqual(CAMEL_CAPACITY + 0.001);
    }
  });

  it('超重备货被拒绝', () => {
    const s = freshGame();
    const p = baseOutfit(s, { camelCount: 2, goods: goods(500, 200, 0), waterTotal: 400 });
    expect(checkOutfit(s, p).ok).toBe(false);
  });

  it('银两不足被拒绝，费用随骆驼/水/货变化', () => {
    const s = freshGame();
    const cheap = outfitCost(s, baseOutfit(s, { camelCount: 2 }));
    const expensive = outfitCost(s, baseOutfit(s, { camelCount: 8 }));
    expect(expensive).toBeGreaterThan(cheap);
    const broke = freshGame(1, 'north', 'summer');
    broke.silver = 10;
    expect(checkOutfit(broke, baseOutfit(broke)).ok).toBe(false);
  });

  it('备水必须先让骆驼出城喝饱', () => {
    const s = freshGame();
    const p = baseOutfit(s, { waterTotal: 50 }); // 4 峰至少需要 240 斤
    expect(checkOutfit(s, p).ok).toBe(false);
  });
});

describe('水账守恒', () => {
  it('任意时刻：初始水+绿洲补水 = 留存+驼喝+人喝+损失', () => {
    const s = outfitAndGo(freshGame(7, 'middle', 'summer'));
    for (let i = 0; i < 60; i += 1) {
      if (s.status !== 'traveling') break;
      if (s.oasisPrompt) {
        // 在绿洲尽量补水，分别装水袋与喝体内
        drawOasis(s, 80, 'skins');
        drawOasis(s, 60, 'body');
        dismissOasis(s);
      }
      advance(s, { kind: i % 3 === 0 ? 'rest' : 'march' });
      expect(Math.abs(waterBalanceError(s)), `第 ${i} 段水账不平`).toBeLessThan(0.25);
      expect(Math.abs(rationsBalanceError(s)), `第 ${i} 段干粮账不平`).toBeLessThan(0.25);
    }
  });

  it('硬走沙暴与卧倒的水损失都记账，账依然平', () => {
    const s = outfitAndGo(freshGame(99, 'south', 'spring'));
    let stormsSeen = 0;
    for (let i = 0; i < 120 && s.status === 'traveling'; i += 1) {
      if (s.oasisPrompt) dismissOasis(s);
      if (s.weather === 'storm') {
        stormsSeen += 1;
        // 一半硬走一半卧倒
        advance(s, { kind: stormsSeen % 2 === 0 ? 'march' : 'hunker' });
      } else {
        advance(s, { kind: 'march' });
      }
      expect(Math.abs(waterBalanceError(s))).toBeLessThan(0.25);
    }
    expect(stormsSeen).toBeGreaterThan(0);
  });
});

describe('热度、负重与昼夜的消耗规律', () => {
  it('同样路程下，夜里比正午省水', () => {
    // 公式级：同一峰驼、同一地形，夜里热度低 -> 每时段耗水少
    const s = outfitAndGo(freshGame(123, 'north', 'summer'));
    const c = s.camels[0];
    const heatNight = currentHeat({ ...s, slotIndex: 3 } as GameState);
    const heatNoon = currentHeat({ ...s, slotIndex: 2 } as GameState);
    expect(heatNight).toBeLessThan(heatNoon);
    expect(camelWaterDemand(c, heatNoon, 'gobi'))
      .toBeGreaterThan(camelWaterDemand(c, heatNight, 'gobi'));

    // 引擎取速公式：同一峰驼同地形同负重，正午热度下比夜里走得慢
    const speedNight = camelSpeed(c, heatNight, 'gobi');
    const speedNoon = camelSpeed(c, heatNoon, 'gobi');
    expect(speedNoon).toBeLessThan(speedNight);
  });

  it('驮得越重耗水越多、走得越慢', () => {
    const light = outfitAndGo(freshGame(5, 'north', 'autumn'),
      { camelCount: 4, goods: goods(0, 0, 0), rations: 40 });
    const heavy = outfitAndGo(freshGame(5, 'north', 'autumn'),
      { camelCount: 4, goods: goods(180, 180, 0), rations: 80 });
    const h = currentHeat({ ...heavy, slotIndex: 1 } as GameState);

    // 公式级：货物被均衡摊到各峰驼上，重载队每峰负重率都更高 -> 全队总耗水更多、速度更慢
    const teamDemand = (g: GameState) => g.camels
      .reduce((sum, c) => sum + camelWaterDemand(c, h, 'gobi'), 0);
    const teamSpeed = (g: GameState) => Math.min(
      ...g.camels.map((c) => camelSpeed(c, h, 'gobi')),
    );
    expect(teamDemand(heavy)).toBeGreaterThan(teamDemand(light));
    expect(teamSpeed(heavy)).toBeLessThan(teamSpeed(light));

    // 引擎级：确定性天气下，重载队一个时段实际耗水更多、行进里程更短
    setDeterministicWeather(true);
    try {
      light.weather = 'clear';
      heavy.weather = 'clear';
      const before = (g: GameState) => totalBodyWater(g) + totalWaterInSkins(g);
      const l0 = before(light);
      const h0 = before(heavy);
      const ev1 = advance(light, { kind: 'march' });
      const ev2 = advance(heavy, { kind: 'march' });
      expect(h0 - before(heavy)).toBeGreaterThan(l0 - before(light));
      const moved = (evs: ReturnType<typeof advance>) =>
        Number(evs.find((e) => e.text.includes('里'))?.text.match(/(\d+(?:\.\d+)?) 里/)?.[1] ?? 0);
      expect(moved(ev2)).toBeLessThan(moved(ev1));
    } finally {
      setDeterministicWeather(false);
    }
  });

  it('体内水耗光后体力快速下降，最终倒下', () => {
    const s = outfitAndGo(freshGame(77, 'south', 'summer'),
      { camelCount: 3, waterTotal: 3 * CAMEL_MAX_BODY_WATER + 10, rations: 30,
        goods: goods(0, 0, 0) });
    // 不补水，连续疾行，骆驼迟早渴倒
    let guard = 0;
    while (s.status === 'traveling' && guard < 200) {
      if (s.oasisPrompt) dismissOasis(s);
      advance(s, { kind: 'march', pace: 'fast' });
      guard += 1;
    }
    expect(s.status === 'failed' || s.deaths > 0).toBe(true);
    expect(s.failReason.length).toBeGreaterThan(0);
  });
});

describe('绿洲与季节', () => {
  it('绿洲的水被取光后本季节不再恢复，要等换季', () => {
    const s = outfitAndGo(freshGame(31, 'middle', 'summer'));
    // 走到第一个绿洲
    while (!s.oasisPrompt && s.status === 'traveling') advance(s, { kind: 'march' });
    const os = s.oasisPrompt!;
    const cap = os.remaining;
    expect(cap).toBeGreaterThan(0);
    drawOasis(s, cap, 'skins');
    expect(os.remaining).toBe(0);
    dismissOasis(s);
    // 本季节内不会刷新
    expect(s.oases.find((o) => o.id === os.id)!.remaining).toBe(0);

    // 连续推进直到换季（每次都在绿洲处直接离开），绿洲对象被重建、容量恢复
    const beforeSeason = s.season;
    let guard = 0;
    while (s.season === beforeSeason && guard < SEASON_LENGTH_DAYS * 4 + 4) {
      if (s.oasisPrompt) dismissOasis(s);
      advance(s, { kind: 'hunker' });
      guard += 1;
    }
    expect(s.season).not.toBe(beforeSeason);
    const rebuilt = s.oases.find((o) => o.id === os.id)!;
    expect(rebuilt.remaining).toBeGreaterThan(0);
  });

  it('夏季部分绿洲可能干涸，取不到水', () => {
    // 多试几个种子，夏季中线至少有一局出现干涸绿洲
    let sawDry = false;
    for (let seed = 1; seed <= 12; seed += 1) {
      const s = createGame(seed, 'middle', 'summer');
      if (s.oases.some((o) => o.seasonDried || o.remaining === 0)) {
        sawDry = true;
        break;
      }
    }
    expect(sawDry).toBe(true);
  });

  it('别的商队取过水，玩家能取的水少于满额容量', () => {
    const s = freshGame(2, 'north', 'spring');
    for (const o of s.oases) {
      expect(o.remaining).toBeLessThanOrEqual(o.capacity);
      expect(o.otherDraw).toBeGreaterThan(0);
    }
  });
});

describe('完整旅程', () => {
  it('备货合理时可以走到鄯善，水账始终守恒', () => {
    const s = outfitAndGo(freshGame(2024, 'middle', 'autumn'),
      { camelCount: 5, waterTotal: 5 * CAMEL_MAX_BODY_WATER + 250, rations: 180,
        goods: goods(200, 200, 0) });
    let guard = 0;
    while (s.status === 'traveling' && guard < 300) {
      if (s.oasisPrompt) {
        drawOasis(s, s.oasisPrompt.remaining, 'body');
        drawOasis(s, s.oasisPrompt.remaining, 'skins');
        dismissOasis(s);
      }
      // 正午卧倒避暑，其余时段赶路
      const action = s.slotIndex === 2 ? { kind: 'hunker' as const } : { kind: 'march' as const };
      advance(s, action);
      expect(Math.abs(waterBalanceError(s))).toBeLessThan(0.25);
      guard += 1;
    }
    expect(s.status).toBe('arrived');
    expect(s.screen).toBe('market');
    expect(s.position).toBe(s.route.totalDistance);
  });

  it('一天恰有 4 个时辰段，时段名称包含凌晨与夜里', () => {
    expect(DAY_SLOTS.map((d) => d.name)).toEqual(['凌晨', '上午', '午后', '夜里']);
  });
});
