// 丝路驼队 —— 核心规则引擎（纯 TypeScript，无渲染依赖）
import {
  BASE_STAMINA_PER_SLOT, CAMEL_CAPACITY,
  CAMEL_MAX_BODY_WATER, CITIES, DAY_SLOTS, DEHYD_STAMINA_PER_SLOT,
  GOOD_LABEL, HEAT_STAMINA_K, LOAD_STAMINA_K,
  OASIS_DEFS, OASIS_DRY_THRESHOLD, OTHER_PARTY_DRAW_BASE, OTHER_PARTY_DRAW_VAR,
  PACE_SPEED_FACTOR, PACE_STAMINA_FACTOR, PACE_WATER_FACTOR,
  HUNKER_WATER_FACTOR, HUNKER_STAMINA_FACTOR, REST_WATER_FACTOR,
  PERSON_HUNKER_FACTOR,
  PERSON_RATION_PER_SLOT, PERSON_STAMINA_HUNGER, PERSON_STAMINA_LOSS_COLD,
  PERSON_STAMINA_LOSS_HOT, PERSON_STAMINA_RECOVER, PERSON_STAMINA_THIRST,
  PERSON_WATER_PER_SLOT, RATION_PRICE_PER_JIN, ROUTES, SEASON_DRY,
  SEASON_LENGTH_DAYS, SEASON_ORDER, SLOTS_PER_DAY, START_CAMEL_PRICE, START_SILVER,
  STAMINA_REST_RECOVER, HUNKER_STAMINA_RECOVER, STORM_CHANCE_BASE,
  STORM_HUNKER_LOSS_WATER, STORM_MARCH_CAMEL_LOSE, STORM_MARCH_LOSS_RATIONS,
  STORM_MARCH_LOSS_WATER, STORM_MAX_SLOTS, STORM_MIN_SLOTS,
  WATER_PRICE_PER_JIN,
  WIND_SPEED_FACTOR, WIND_WATER_FACTOR,
  PERSON_STAMINA_LOSS_BASE, PERSON_HUNKER_RECOVER,
} from './constants';
import {
  aliveCamels, camelLoad, camelLoadRatio, camelSpeed, camelWaterDemand,
  currentHeat, distanceToNextStop, isNight, refreshLedgerRemainings, round2,
  terrainAt, totalFreeCapacity, totalRations, totalWaterInSkins,
} from './helpers';
import { Rng } from './rng';
import type {
  ActionKind, Camel, CityDef, GameEvent, GameState, GoodKind, OasisState,
  Pace, RouteDef, Season,
} from './types';

const CAMEL_NAMES = ['长河', '落日', '孤烟', '大漠', '流沙', '鸣沙', '望月', '踏雪',
  '追风', '黄风', '铁铃', '青云', '白水', '横山', '远钟', '星火'];

/**
 * 确定性测试钩子：置为 true 后，行进结算不再随机变天（保持当前天气），
 * 也不会随机走散骆驼。仅用于单元测试隔离随机变量；游戏运行时保持 false。
 */
export let DETERMINISTIC_WEATHER = false;
export function setDeterministicWeather(on: boolean): void {
  DETERMINISTIC_WEATHER = on;
}

export interface OutfitParams {
  camelCount: number;
  partyMembers: number;
  goods: Record<GoodKind, number>;
  waterTotal: number;   // 备水总量（含出城时骆驼喝饱的体内水）
  rations: number;
}

export interface AdvanceAction {
  kind: ActionKind;
  pace?: Pace;
}

export interface CheckResult {
  ok: boolean;
  reason?: string;
}

// ——————————————————— 建局 ———————————————————

export function createGame(seed: number, routeId: string, season: Season,
  carriedSilver?: number): GameState {
  const route = ROUTES.find((r) => r.id === routeId) ?? ROUTES[0];
  const startCity = CITIES.dunhuang;
  const rng = new Rng(seed);
  const state: GameState = {
    rngState: rng.snapshot,
    screen: 'outfit',
    status: 'outfitting',
    season,
    day: 1,
    slotIndex: 0,
    block: 0,
    route,
    camels: [],
    party: { members: 3, stamina: 100, rations: 0, waterInSkins: 0 },
    oases: [],
    weather: 'clear',
    stormBlocksLeft: 0,
    position: 0,
    silver: carriedSilver ?? START_SILVER,
    ledger: {
      initialWater: 0, oasisDrawn: 0, drunkByCamels: 0, drunkByPeople: 0,
      lossWater: 0, remaining: 0,
    },
    rationsLedger: { initialRations: 0, eaten: 0, lossRations: 0, remaining: 0 },
    goodsLedger: {
      bought: { silk: 0, tea: 0, spice: 0 },
      sold: { silk: 0, tea: 0, spice: 0 },
      lost: 0, onHand: { silk: 0, tea: 0, spice: 0 },
    },
    events: [],
    arrivalCity: CITIES.shanshan,
    startCity,
    failReason: '',
    deaths: 0,
    autoMode: false,
    oasisPrompt: null,
    visitedOasisIds: [],
  };
  state.oases = makeOasisStates(route, season, rng);
  pushEvent(state, '商队在敦煌城外扎营备货，西出阳关便是大漠。', 'info');
  return state;
}

function makeOasisStates(route: RouteDef, season: Season, rng: Rng): OasisState[] {
  return route.oases.map((o) => {
    const def = OASIS_DEFS[o.id];
    const dry = SEASON_DRY[season];
    const capacity = Math.round(def.fullCapacity * (1 - dry * (0.7 + 0.6 * rng.next())));
    const otherDraw = Math.round(capacity * (OTHER_PARTY_DRAW_BASE
      + OTHER_PARTY_DRAW_VAR * rng.next()));
    const remaining = Math.max(0, capacity - otherDraw);
    return {
      id: o.id, name: o.name, position: o.position, capacity, remaining,
      otherDraw, visited: false,
      seasonDried: remaining < def.fullCapacity * OASIS_DRY_THRESHOLD,
    };
  });
}

// ——————————————————— 出城备货 ———————————————————

export function outfitCost(s: GameState, p: OutfitParams): number {
  const city = s.startCity;
  const goodsCost = p.goods.silk * city.prices.silk
    + p.goods.tea * city.prices.tea + p.goods.spice * city.prices.spice;
  return round2(p.camelCount * START_CAMEL_PRICE
    + p.waterTotal * WATER_PRICE_PER_JIN
    + p.rations * RATION_PRICE_PER_JIN + goodsCost);
}

export function checkOutfit(s: GameState, p: OutfitParams): CheckResult {
  if (p.camelCount < 1 || p.camelCount > 12) return { ok: false, reason: '骆驼要在 1~12 峰之间' };
  if (p.partyMembers < 2 || p.partyMembers > 8) return { ok: false, reason: '驼工要在 2~8 人之间' };
  const bodyFill = p.camelCount * CAMEL_MAX_BODY_WATER;
  if (p.waterTotal < bodyFill) {
    return { ok: false, reason: `至少要备 ${bodyFill} 斤水让 ${p.camelCount} 峰骆驼出城喝饱` };
  }
  const skinsWater = p.waterTotal - bodyFill;
  const goodsWeight = p.goods.silk + p.goods.tea + p.goods.spice;
  const totalLoad = skinsWater + p.rations + goodsWeight;
  if (totalLoad > p.camelCount * CAMEL_CAPACITY) {
    return {
      ok: false,
      reason: `总驮重 ${Math.round(totalLoad)} 斤超过 ${p.camelCount} 峰骆驼的驮量 ${p.camelCount * CAMEL_CAPACITY} 斤`,
    };
  }
  const cost = outfitCost(s, p);
  if (cost > s.silver) return { ok: false, reason: `银两不足：需要 ${cost} 两，只有 ${round2(s.silver)} 两` };
  return { ok: true };
}

/** 把一类物资轮流摊到各峰骆驼上，尽量让负重均衡 */
function allocate(camels: Camel[], amount: number,
  put: (c: Camel, take: number) => void): void {
  let rest = amount;
  while (rest > 0.001) {
    const c = camels
      .filter((x) => x.alive && camelLoad(x) < x.capacity - 0.01)
      .sort((a, b) => camelLoad(a) / a.capacity - camelLoad(b) / b.capacity)[0];
    if (!c) break;
    const take = Math.min(rest, c.capacity - camelLoad(c));
    put(c, round2(take));
    rest = round2(rest - take);
  }
}

export function applyOutfit(s: GameState, p: OutfitParams): CheckResult {
  const check = checkOutfit(s, p);
  if (!check.ok) return check;
  const cost = outfitCost(s, p);
  s.silver = round2(s.silver - cost);

  s.camels = Array.from({ length: p.camelCount }, (_, i): Camel => ({
    id: i + 1,
    name: CAMEL_NAMES[i % CAMEL_NAMES.length],
    capacity: CAMEL_CAPACITY,
    loadWater: 0,
    loadRations: 0,
    goods: { silk: 0, tea: 0, spice: 0 },
    bodyWater: 0,
    maxBodyWater: CAMEL_MAX_BODY_WATER,
    stamina: 100,
    alive: true,
    lost: false,
  }));
  s.party.members = p.partyMembers;
  s.party.stamina = 100;

  // 先让骆驼在城井水边喝饱（体内水），剩余的水装水袋
  let skinsWater = p.waterTotal - p.camelCount * CAMEL_MAX_BODY_WATER;
  for (const c of s.camels) c.bodyWater = CAMEL_MAX_BODY_WATER;
  allocate(s.camels, skinsWater, (c, t) => { c.loadWater = round2(c.loadWater + t); });
  allocate(s.camels, p.rations, (c, t) => { c.loadRations = round2(c.loadRations + t); });
  (Object.keys(p.goods) as GoodKind[]).forEach((g) => {
    allocate(s.camels, p.goods[g], (c, t) => { c.goods[g] = round2(c.goods[g] + t); });
    s.goodsLedger.bought[g] = p.goods[g];
  });

  s.ledger.initialWater = p.waterTotal;
  s.rationsLedger.initialRations = p.rations;
  refreshLedgerRemainings(s);
  s.screen = 'travel';
  s.status = 'traveling';
  s.day = 1;
  s.slotIndex = 0;
  s.block = 0;
  pushEvent(s, `出城！${p.camelCount} 峰骆驼、${p.partyMembers} 名驼工踏上${s.route.name}。`, 'good');
  return { ok: true };
}

// ——————————————————— 行进结算（每个时辰段一次） ———————————————————

function rngOf(s: GameState): Rng {
  const rng = new Rng(s.rngState);
  return rng;
}
function saveRng(s: GameState, rng: Rng): void {
  s.rngState = rng.snapshot;
}

function pushEvent(s: GameState, text: string, kind: GameEvent['kind']): void {
  s.events.unshift({ block: s.block, day: s.day, slotIndex: s.slotIndex, text, kind });
  if (s.events.length > 80) s.events.length = 80;
}

function takeFromSkins(s: GameState, amount: number): number {
  let need = amount;
  for (const c of aliveCamels(s)) {
    if (need <= 0.001) break;
    const take = Math.min(c.loadWater, need);
    c.loadWater = round2(c.loadWater - take);
    need = round2(need - take);
  }
  return round2(amount - need);
}

function takeRations(s: GameState, amount: number): number {
  let need = amount;
  for (const c of aliveCamels(s)) {
    if (need <= 0.001) break;
    const take = Math.min(c.loadRations, need);
    c.loadRations = round2(c.loadRations - take);
    need = round2(need - take);
  }
  return round2(amount - need);
}

function removeCamel(s: GameState, c: Camel, reason: string, kind: GameEvent['kind']): void {
  c.alive = false;
  s.deaths += 1;
  s.ledger.lossWater = round2(s.ledger.lossWater + c.loadWater + c.bodyWater);
  s.rationsLedger.lossRations = round2(s.rationsLedger.lossRations + c.loadRations);
  const g = c.goods.silk + c.goods.tea + c.goods.spice;
  s.goodsLedger.lost = round2(s.goodsLedger.lost + g);
  pushEvent(s, `「${c.name}」${reason}，身上的水、干粮与货物全部损失。`, kind);
  c.loadWater = 0; c.loadRations = 0; c.bodyWater = 0;
  c.goods = { silk: 0, tea: 0, spice: 0 };
}

function rollWeather(s: GameState, rng: Rng): void {
  const chance = STORM_CHANCE_BASE[s.season];
  const r = rng.next();
  if (r < chance) {
    s.weather = 'warning';
    pushEvent(s, '天色忽然转成昏黄，日头无光——老驼工说，沙暴要来了！', 'warn');
  } else if (r < chance + 0.12) {
    s.weather = 'windy';
    pushEvent(s, '起风了，流沙打在包袱上沙沙作响，队伍放慢了脚步。', 'info');
  } else {
    s.weather = 'clear';
  }
}

function rollSeason(s: GameState, rng: Rng): void {
  const idx = SEASON_ORDER.indexOf(s.season);
  s.season = SEASON_ORDER[(idx + 1) % SEASON_ORDER.length];
  s.day = 1;
  // 季节更替，绿洲水量重新生成
  s.oases = makeOasisStates(s.route, s.season, rng);
  const dryNames = s.oases.filter((o) => o.seasonDried).map((o) => o.name).join('、');
  pushEvent(s, `季节转入${s.season === 'spring' ? '春' : s.season === 'summer' ? '夏'
    : s.season === 'autumn' ? '秋' : '冬'}季，各处绿洲水位重新涨落。`
    + (dryNames ? `听说 ${dryNames} 的水眼这一季干了。` : ''), 'warn');
}

export function advance(s: GameState, action: AdvanceAction): GameEvent[] {
  const events: GameEvent[] = [];
  if (s.status !== 'traveling' || s.oasisPrompt) return events;
  const rng = rngOf(s);
  const pace: Pace = action.pace ?? 'normal';

  // 1) 时间推进
  s.block += 1;
  s.slotIndex += 1;
  if (s.slotIndex >= SLOTS_PER_DAY) {
    s.slotIndex = 0;
    s.day += 1;
    if (s.day > SEASON_LENGTH_DAYS) rollSeason(s, rng);
  }

  // 2) 天气推演
  if (s.weather === 'warning') {
    s.weather = 'storm';
    s.stormBlocksLeft = rng.int(STORM_MIN_SLOTS, STORM_MAX_SLOTS);
    pushEvent(s, `沙暴铺天盖地压下来，预计还要肆虐 ${s.stormBlocksLeft} 个时辰段。`, 'bad');
  } else if (s.weather === 'storm') {
    s.stormBlocksLeft -= 1;
    if (s.stormBlocksLeft <= 0) {
      s.weather = 'clear';
      pushEvent(s, '沙暴过去了，沙脊上露出浅浅的日光，队伍清点人马。', 'good');
    }
  } else if (!DETERMINISTIC_WEATHER) {
    rollWeather(s, rng);
  }

  const heat = currentHeat(s);
  const night = isNight(s);
  const terrain = terrainAt(s);
  const slotName = DAY_SLOTS[s.slotIndex].name;
  const inStorm = s.weather === 'storm';
  const windy = s.weather === 'windy';
  const march = action.kind === 'march';
  const hunker = action.kind === 'hunker';

  // 3) 骆驼逐峰结算
  for (const c of aliveCamels(s)) {
    const ratio = camelLoadRatio(c);
    let waterMul = 1;
    let staminaMul = 1;
    if (march) {
      waterMul = PACE_WATER_FACTOR[pace];
      staminaMul = PACE_STAMINA_FACTOR[pace];
    } else if (hunker) {
      waterMul = HUNKER_WATER_FACTOR;
      staminaMul = HUNKER_STAMINA_FACTOR;
    } else {
      waterMul = REST_WATER_FACTOR;
      staminaMul = 0;
    }
    if (windy) waterMul *= WIND_WATER_FACTOR;
    if (inStorm && march) waterMul *= 1.5;

    // 耗水：先耗体内，不够再喝驼上的水袋
    const demand = camelWaterDemand(c, heat, terrain) * waterMul;
    const fromBody = Math.min(c.bodyWater, demand);
    c.bodyWater = round2(c.bodyWater - fromBody);
    const fromSkins = takeFromSkins(s, round2(demand - fromBody));
    const actual = round2(fromBody + fromSkins);
    s.ledger.drunkByCamels = round2(s.ledger.drunkByCamels + actual);

    // 体力
    if (action.kind === 'rest') {
      c.stamina = Math.min(100, round2(c.stamina + STAMINA_REST_RECOVER));
    } else if (hunker) {
      c.stamina = Math.min(100, round2(c.stamina + HUNKER_STAMINA_RECOVER));
    } else {
      let loss = BASE_STAMINA_PER_SLOT
        * (1 + ratio * LOAD_STAMINA_K + heat * HEAT_STAMINA_K) * staminaMul;
      if (s.season === 'winter' && march) loss += 1.5;
      if (c.bodyWater <= 0.001) {
        loss += DEHYD_STAMINA_PER_SLOT;
      }
      c.stamina = round2(Math.max(0, c.stamina - loss));
    }

    if (c.bodyWater <= 0.001 && c.stamina <= 0) {
      removeCamel(s, c, '体内的水早已耗光，体力耗尽倒在沙海里', 'bad');
    }
  }

  // 4) 驼工（人）结算
  const peopleWaterBase = s.party.members * PERSON_WATER_PER_SLOT * (night ? 0.5 : 1);
  const peopleRationBase = s.party.members * PERSON_RATION_PER_SLOT * (night ? 0.5 : 1);
  let peopleMul = 1;
  if (hunker) peopleMul = PERSON_HUNKER_FACTOR;
  else if (action.kind === 'rest') peopleMul = 0.6;
  if (inStorm && march) peopleMul *= 1.3;
  const peopleWater = takeFromSkins(s, round2(peopleWaterBase * peopleMul));
  s.ledger.drunkByPeople = round2(s.ledger.drunkByPeople + peopleWater);
  const peopleRation = takeRations(s, round2(peopleRationBase * peopleMul));
  s.rationsLedger.eaten = round2(s.rationsLedger.eaten + peopleRation);

  if (action.kind === 'rest') {
    s.party.stamina = Math.min(100, round2(s.party.stamina + PERSON_STAMINA_RECOVER));
  } else if (hunker) {
    s.party.stamina = Math.min(100, round2(s.party.stamina + PERSON_HUNKER_RECOVER));
  } else {
    let pLoss = march
      ? (s.season === 'winter' ? PERSON_STAMINA_LOSS_COLD
        : heat * PERSON_STAMINA_LOSS_HOT + PERSON_STAMINA_LOSS_BASE)
      : 0.6;
    if (peopleWater < peopleWaterBase * peopleMul - 0.01) {
      pLoss += PERSON_STAMINA_THIRST;
      pushEvent(s, '水袋见底，驼工们干得嘴唇开裂。', 'bad');
    }
    if (peopleRation < peopleRationBase * peopleMul - 0.01) {
      pLoss += PERSON_STAMINA_HUNGER;
      pushEvent(s, '干粮断绝，队伍饿着肚子赶路。', 'warn');
    }
    s.party.stamina = round2(Math.max(0, s.party.stamina - pLoss));
  }

  // 5) 沙暴后果
  if (inStorm) {
    if (march) {
      const skins = totalWaterInSkins(s);
      const wLoss = round2(skins * STORM_MARCH_LOSS_WATER);
      takeFromSkins(s, wLoss);
      s.ledger.lossWater = round2(s.ledger.lossWater + wLoss);
      const rLoss = round2(totalRations(s) * STORM_MARCH_LOSS_RATIONS);
      takeRations(s, rLoss);
      s.rationsLedger.lossRations = round2(s.rationsLedger.lossRations + rLoss);
      pushEvent(s, '硬顶沙暴前行，水袋被飞石打破、干粮吹散一路。', 'bad');
      const living = aliveCamels(s);
      if (living.length > 1 && !DETERMINISTIC_WEATHER && rng.chance(STORM_MARCH_CAMEL_LOSE)) {
        const victim = living[rng.int(0, living.length - 1)];
        victim.lost = true;
        removeCamel(s, victim, '在昏天黑地的沙暴中走散，再也没追上队伍', 'bad');
      }
    } else {
      const skins = totalWaterInSkins(s);
      const wLoss = round2(skins * STORM_HUNKER_LOSS_WATER);
      takeFromSkins(s, wLoss);
      s.ledger.lossWater = round2(s.ledger.lossWater + wLoss);
      if (hunker) pushEvent(s, '骆驼挨着骆驼卧倒，脊背挡住风沙，只损失了少量水。', 'info');
    }
  }

  // 6) 移动
  if (march && aliveCamels(s).length > 0) {
    const slowest = Math.min(...aliveCamels(s).map((c) => camelSpeed(c, heat, terrain)));
    let v = slowest * PACE_SPEED_FACTOR[pace];
    if (windy) v *= WIND_SPEED_FACTOR;
    if (inStorm) v *= 0.5;
    v = round2(v);
    const remain = distanceToNextStop(s);
    const moved = round2(Math.min(v, remain));
    s.position = round2(s.position + moved);
    if (!inStorm) {
      pushEvent(s, `${slotName}${night ? '趁凉' : '顶着日头'}${pace === 'fast' ? '疾行'
        : pace === 'slow' ? '缓行' : '赶路'} ${moved} 里（${terrain === 'dune' ? '沙丘'
        : terrain === 'saltflat' ? '盐渍地' : '戈壁'}）。`, 'info');
    }
    // 抵达绿洲（一步可能越过坐标点，用“到达或越过”判定，每处只停靠一次）
    const oasis = s.route.oases.find(
      (o) => s.position + 0.01 >= o.position && !s.visitedOasisIds.includes(o.id),
    );
    if (oasis) {
      s.visitedOasisIds.push(oasis.id);
      const os = s.oases.find((x) => x.id === oasis.id)!;
      os.visited = true;
      s.oasisPrompt = os;
      if (os.seasonDried || os.remaining <= 0) {
        pushEvent(s, `抵达${os.name}——水眼这一季干了，井底只剩湿沙！`, 'bad');
      } else {
        pushEvent(s, `抵达${os.name}，泉边还剩约 ${Math.round(os.remaining)} 斤水，`
          + `先到的商队已打走 ${Math.round(os.otherDraw)} 斤。`, 'good');
      }
    }
    // 抵达终点
    if (s.position >= s.route.totalDistance) {
      s.status = 'arrived';
      s.screen = 'market';
      pushEvent(s, `走完 ${s.route.totalDistance} 里大漠，${s.arrivalCity?.name} 的城墙出现在地平线上！`, 'good');
    }
  } else if (!march) {
    pushEvent(s, hunker
      ? (inStorm ? '全队原地卧倒，静待沙暴过去。' : '队伍就地歇息，骆驼反刍着肚里的水。')
      : '扎营休整，人和骆驼都在恢复体力。', 'info');
  }

  // 7) 失败判定
  if (aliveCamels(s).length === 0 && s.status === 'traveling') {
    s.status = 'failed';
    s.failReason = '所有骆驼都倒下或走散了，商队困死在大漠之中。';
    pushEvent(s, s.failReason, 'bad');
  }
  if (s.party.stamina <= 0 && s.status === 'traveling') {
    s.status = 'failed';
    s.failReason = '驼工们接连渴倒饿倒，再也没人能领着骆驼往前走。';
    pushEvent(s, s.failReason, 'bad');
  }

  refreshLedgerRemainings(s);
  saveRng(s, rng);
  return s.events.filter((e) => e.block === s.block);
}

// ——————————————————— 绿洲取水 ———————————————————

export function oasisCapacityForSkins(s: GameState): number {
  return round2(totalFreeCapacity(s));
}

export function oasisCapacityForBody(s: GameState): number {
  return round2(aliveCamels(s).reduce((sum, c) => sum + (c.maxBodyWater - c.bodyWater), 0));
}

export function drawOasis(s: GameState, amount: number, target: 'skins' | 'body'): CheckResult {
  const os = s.oasisPrompt;
  if (!os) return { ok: false, reason: '当前不在绿洲' };
  let take = Math.min(amount, os.remaining);
  if (target === 'skins') take = Math.min(take, oasisCapacityForSkins(s));
  else take = Math.min(take, oasisCapacityForBody(s));
  take = round2(Math.max(0, take));
  if (take <= 0) return { ok: false, reason: '取不到水（泉已干或驮量/体内已满）' };

  if (target === 'skins') {
    allocate(aliveCamels(s), take, (c, t) => { c.loadWater = round2(c.loadWater + t); });
  } else {
    let rest = take;
    for (const c of aliveCamels(s)) {
      const t = Math.min(rest, c.maxBodyWater - c.bodyWater);
      c.bodyWater = round2(c.bodyWater + t);
      rest = round2(rest - t);
    }
  }
  os.remaining = round2(os.remaining - take);
  s.ledger.oasisDrawn = round2(s.ledger.oasisDrawn + take);
  refreshLedgerRemainings(s);
  pushEvent(s, `从${os.name}取水 ${Math.round(take)} 斤${target === 'body' ? '，骆驼当场喝饱' : '装入水袋'}。`, 'good');
  return { ok: true };
}

/** 让骆驼在绿洲喝到饱（一键），返回实际喝的量 */
export function drinkFillAtOasis(s: GameState): number {
  const os = s.oasisPrompt;
  if (!os) return 0;
  const need = oasisCapacityForBody(s);
  const before = os.remaining;
  drawOasis(s, need, 'body');
  return round2(before - os.remaining);
}

export function dismissOasis(s: GameState): void {
  if (s.oasisPrompt) {
    pushEvent(s, `离开${s.oasisPrompt.name}，继续西行。`, 'info');
    s.oasisPrompt = null;
  }
}

// ——————————————————— 到城交易 ———————————————————

export function marketQuotes(city: CityDef) {
  return (Object.keys(city.prices) as GoodKind[]).map((good) => ({
    good,
    buyPrice: city.prices[good],
    sellPrice: city.favored.includes(good)
      ? round2(city.prices[good] * 1.9)
      : round2(city.prices[good] * 1.15),
  }));
}

export function sellGoods(s: GameState, good: GoodKind, jin: number): CheckResult {
  if (s.screen !== 'market') return { ok: false, reason: '只有到城才能交易' };
  const onHand = s.camels.reduce((sum, c) => sum + c.goods[good], 0);
  const amount = Math.min(jin, onHand);
  if (amount <= 0) return { ok: false, reason: '没有这种货可卖' };
  let rest = amount;
  for (const c of s.camels) {
    const t = Math.min(rest, c.goods[good]);
    c.goods[good] = round2(c.goods[good] - t);
    rest = round2(rest - t);
  }
  const quote = marketQuotes(s.arrivalCity!).find((q) => q.good === good)!;
  const gain = round2(amount * quote.sellPrice);
  s.silver = round2(s.silver + gain);
  s.goodsLedger.sold[good] = round2(s.goodsLedger.sold[good] + amount);
  pushEvent(s, `卖出${GOOD_LABEL[good]} ${Math.round(amount)} 斤，得银 ${gain} 两。`, 'good');
  return { ok: true };
}

export function buyGoods(s: GameState, good: GoodKind, jin: number): CheckResult {
  if (s.screen !== 'market') return { ok: false, reason: '只有到城才能交易' };
  const quote = marketQuotes(s.arrivalCity!).find((q) => q.good === good)!;
  const cost = round2(jin * quote.buyPrice);
  if (cost > s.silver) return { ok: false, reason: '银两不足' };
  if (jin > totalFreeCapacity(s)) return { ok: false, reason: '骆驼驮量不足' };
  allocate(aliveCamels(s), jin, (c, t) => { c.goods[good] = round2(c.goods[good] + t); });
  s.silver = round2(s.silver - cost);
  s.goodsLedger.bought[good] = round2(s.goodsLedger.bought[good] + jin);
  pushEvent(s, `买入${GOOD_LABEL[good]} ${Math.round(jin)} 斤，花银 ${cost} 两。`, 'info');
  return { ok: true };
}

/** 结算后带着银两重新组队（新的一程） */
export function restartCarried(s: GameState, seed: number, routeId: string, season: Season): GameState {
  return createGame(seed, routeId, season, s.silver);
}
