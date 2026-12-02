// 丝路驼队 —— 世界设定与消耗推算常量
// 单位约定：重量=斤，里程=里，时间=时辰段（每天 4 段，每段 6 个时辰），
// 热量 0（严寒）..1（极热），体力 0..100。
import type { CityDef, RouteDef, Season } from './types';

export const SLOTS_PER_DAY = 4;
export const SEASON_LENGTH_DAYS = 24;          // 一个季节 24 天，过完换季节
export const SEASON_ORDER: Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const SEASON_LABEL: Record<Season, string> = {
  spring: '春', summer: '夏', autumn: '秋', winter: '冬',
};

// 一天四个时辰段：凌晨 / 上午 / 午后（正午最热）/ 夜里
export interface SlotDef {
  index: number;
  name: string;
  heat: number;      // 季节基准之外的时段热度修正
  isNight: boolean;
}
export const DAY_SLOTS: SlotDef[] = [
  { index: 0, name: '凌晨', heat: -0.25, isNight: true },
  { index: 1, name: '上午', heat:  0.10, isNight: false },
  { index: 2, name: '午后', heat:  0.35, isNight: false }, // 正午，最热最耗水
  { index: 3, name: '夜里', heat: -0.30, isNight: true },
];

// 季节基准热度与干燥度（干燥让绿洲容量缩水）
export const SEASON_HEAT: Record<Season, number> = {
  spring: 0.45,
  summer: 0.85,
  autumn: 0.40,
  winter: 0.10,
};
export const SEASON_DRY: Record<Season, number> = {
  spring: 0.25,
  summer: 0.75,
  autumn: 0.30,
  winter: 0.05,
};
export const SEASON_LABEL_FULL: Record<Season, string> = {
  spring: '春季（温和，风沙渐多）',
  summer: '夏季（酷热，耗水翻倍，绿洲常干涸）',
  autumn: '秋季（凉爽，赶路的黄金季）',
  winter: '冬季（严寒，省水但驼工体力流失快）',
};

// —— 骆驼参数 ——
export const CAMEL_CAPACITY = 300;            // 每峰驮量上限（斤）
export const CAMEL_MAX_BODY_WATER = 60;      // 体内储水上限（斤）
export const CAMEL_SURVIVE_DAYS = 7;         // 喝够一次理论上可撑 7 天（=28 个时段）
// 行进耗水（斤/峰/时段）= BASE_WATER * (1 + 负重率*LOAD_WATER_K + 热度*HEAT_WATER_K)
// 热度 = 季节热度 + 时段修正，夹在 [0,1]
export const BASE_WATER_PER_SLOT = CAMEL_MAX_BODY_WATER / (CAMEL_SURVIVE_DAYS * SLOTS_PER_DAY); // ≈0.214
export const LOAD_WATER_K = 0.7;
export const HEAT_WATER_K = 1.3;
// 体力消耗（点/峰/时段）
export const BASE_STAMINA_PER_SLOT = 0.7;
export const LOAD_STAMINA_K = 0.9;
export const HEAT_STAMINA_K = 0.7;
export const DEHYD_STAMINA_PER_SLOT = 9;     // 体内水耗光后，每时段额外掉的体力
export const STAMINA_REST_RECOVER = 7;       // 休整每时段恢复
export const HUNKER_STAMINA_RECOVER = 2.5;   // 卧倒等待也算歇息，缓慢恢复
export const STAMINA_LOW_THRESHOLD = 25;     // 体力低于此值开始掉速度
// 行进速度（里/峰/时段），受负重、热度、体力影响
export const BASE_SPEED = 22;                // 空载凉夜一个时段约走 22 里
export const LOAD_SPEED_K = 0.4;
export const HEAT_SPEED_K = 0.3;
export const HUNKER_WATER_FACTOR = 0.35;     // 卧倒等待时耗水降为 35%
export const HUNKER_STAMINA_FACTOR = 0.25;
export const REST_WATER_FACTOR = 0.5;

// 速度档位
export const PACE_SPEED_FACTOR = { slow: 0.75, normal: 1, fast: 1.3 } as const;
export const PACE_WATER_FACTOR = { slow: 0.85, normal: 1, fast: 1.25 } as const;
export const PACE_STAMINA_FACTOR = { slow: 0.8, normal: 1, fast: 1.35 } as const;
export const PACE_LABEL = { slow: '缓行', normal: '常速', fast: '疾行' } as const;

// —— 人（驼工）参数 ——
export const PERSON_WATER_PER_SLOT = 0.45;   // 每人每时段饮水（斤）；夜里减半
export const PERSON_RATION_PER_SLOT = 0.6;   // 每人每时段干粮（斤）；夜里减半
export const PERSON_HUNKER_FACTOR = 0.5;
export const PERSON_STAMINA_LOSS_HOT = 1.2;  // 热天行进体力流失（乘以热度）
export const PERSON_STAMINA_LOSS_BASE = 0.3; // 行进基础流失
export const PERSON_STAMINA_LOSS_COLD = 2.0; // 冬天行进体力流失（冻伤）
export const PERSON_STAMINA_RECOVER = 6;
export const PERSON_HUNKER_RECOVER = 3;      // 卧倒歇息恢复
export const PERSON_STAMINA_THIRST = 10;     // 断水后每时段额外掉体力
export const PERSON_STAMINA_HUNGER = 6;      // 断粮后每时段额外掉体力

// —— 沙暴 ——
export const STORM_CHANCE_BASE: Record<Season, number> = {
  spring: 0.05, summer: 0.07, autumn: 0.04, winter: 0.06,
};
export const STORM_MIN_SLOTS = 2;
export const STORM_MAX_SLOTS = 4;
export const STORM_WARNING_SLOTS = 1;        // 天色变暗预警 1 个时段
export const STORM_MARCH_LOSS_WATER = 0.12;  // 硬走：损失 12% 水袋
export const STORM_MARCH_LOSS_RATIONS = 0.10;
export const STORM_MARCH_CAMEL_LOSE = 0.25;  // 硬走每时段 25% 概率走散一峰
export const STORM_HUNKER_LOSS_WATER = 0.02; // 卧倒：仅 2% 损耗
export const WIND_SPEED_FACTOR = 0.8;
export const WIND_WATER_FACTOR = 1.15;

// —— 绿洲 ——
// 满额容量（斤）受季节干燥度折减；其他商队也会取水（人多不够分）
export const OTHER_PARTY_DRAW_BASE = 0.18;   // 每季节有相当于容量 18% 的水被别的商队取走
export const OTHER_PARTY_DRAW_VAR = 0.14;    // 再随机 0..14%
export const OASIS_DRY_THRESHOLD = 0.12;     // 剩余不足满额 12% 视为干涸
export interface OasisDef {
  id: string;
  name: string;
  fullCapacity: number;
}

// —— 三条商路 ——
// 里程与绿洲分布自己编出；戈壁/沙丘/盐渍地三种地形影响速度与耗水
export const TERRAIN_SPEED_FACTOR: Record<string, number> = {
  gobi: 1.0, dune: 0.8, saltflat: 0.9, oasis: 1.0, city: 1.0,
};
export const TERRAIN_WATER_FACTOR: Record<string, number> = {
  gobi: 1.0, dune: 1.15, saltflat: 1.05, oasis: 1.0, city: 1.0,
};
export const TERRAIN_LABEL: Record<string, string> = {
  gobi: '戈壁', dune: '沙丘', saltflat: '盐渍地', oasis: '绿洲', city: '城郭',
};

const O = {
  shajing:  { id: 'shajing',  name: '沙井子', fullCapacity: 900 } as OasisDef,
  yemazhou: { id: 'yemazhou', name: '野马洲', fullCapacity: 700 } as OasisDef,
  heishui:  { id: 'heishui',  name: '黑水泉', fullCapacity: 650 } as OasisDef,
  bailong:  { id: 'bailong',  name: '白龙堆', fullCapacity: 500 } as OasisDef,
  loulan:   { id: 'loulan',   name: '楼兰废井', fullCapacity: 420 } as OasisDef,
  xingxing: { id: 'xingxing', name: '星星峡泉', fullCapacity: 760 } as OasisDef,
  guazhou:  { id: 'guazhou',  name: '瓜州井', fullCapacity: 600 } as OasisDef,
};

export const OASIS_DEFS: Record<string, OasisDef> = O;

export const ROUTES: RouteDef[] = [
  {
    id: 'north',
    name: '北线 · 戈壁官道',
    description: '路远地平，绿洲多而稳，沿途商队也多，井水容易被先到的人打干。',
    totalDistance: 420,
    oases: [
      { id: O.shajing.id, name: O.shajing.name, position: 90 },
      { id: O.xingxing.id, name: O.xingxing.name, position: 210 },
      { id: O.guazhou.id, name: O.guazhou.name, position: 320 },
    ],
    segments: [
      { terrain: 'gobi', length: 90, toOasis: O.shajing.id },
      { terrain: 'gobi', length: 120, toOasis: O.xingxing.id },
      { terrain: 'saltflat', length: 110, toOasis: O.guazhou.id },
      { terrain: 'gobi', length: 100 },
    ],
  },
  {
    id: 'middle',
    name: '中线 · 黑水故道',
    description: '距离适中，要翻两段大沙丘；黑水泉夏季常干，成败全看这一眼泉。',
    totalDistance: 360,
    oases: [
      { id: O.yemazhou.id, name: O.yemazhou.name, position: 80 },
      { id: O.heishui.id, name: O.heishui.name, position: 200 },
      { id: O.bailong.id, name: O.bailong.name, position: 290 },
    ],
    segments: [
      { terrain: 'gobi', length: 80, toOasis: O.yemazhou.id },
      { terrain: 'dune', length: 120, toOasis: O.heishui.id },
      { terrain: 'dune', length: 90, toOasis: O.bailong.id },
      { terrain: 'gobi', length: 70 },
    ],
  },
  {
    id: 'south',
    name: '南线 · 白龙堆险路',
    description: '最近也最险，只有两眼泉，楼兰废井水量随季节大起大落，无人敢轻入。',
    totalDistance: 300,
    oases: [
      { id: O.loulan.id, name: O.loulan.name, position: 110 },
      { id: O.bailong.id, name: O.bailong.name, position: 220 },
    ],
    segments: [
      { terrain: 'dune', length: 110, toOasis: O.loulan.id },
      { terrain: 'saltflat', length: 110, toOasis: O.bailong.id },
      { terrain: 'dune', length: 80 },
    ],
  },
];

// —— 城郭与物价（两银/斤，自编） ——
export const CITIES: Record<string, CityDef> = {
  dunhuang: {
    id: 'dunhuang',
    name: '敦煌',
    prices: { silk: 8, tea: 5, spice: 14 },
    favored: ['spice'],
    flavor: '沙州敦煌，丝路咽喉。丝绸与茶叶在此置办便宜，西域香料在此能卖天价。',
  },
  shanshan: {
    id: 'shanshan',
    name: '鄯善',
    prices: { silk: 13, tea: 9, spice: 6 },
    favored: ['silk', 'tea'],
    flavor: '楼兰旧地鄯善国。中原丝茶贵逾黄金，当地香料反倒便宜，正是换货的好去处。',
  },
};

export const START_SILVER = 3000;          // 开局银两（够置办一支中等商队）
export const START_CAMEL_PRICE = 40;      // 每峰骆驼买价
export const WATER_PRICE_PER_JIN = 0.02;  // 出城买水每斤价
export const RATION_PRICE_PER_JIN = 0.05; // 干粮每斤价
export const GOOD_LABEL: Record<string, string> = {
  silk: '丝绸', tea: '茶叶', spice: '香料',
};
