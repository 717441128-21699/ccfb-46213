// 丝路驼队 —— 模拟层公共类型定义
// 模拟层不依赖 PixiJS / DOM，可在 Node 下单测，并保证水账守恒可校验。

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Terrain = 'gobi' | 'dune' | 'saltflat' | 'oasis' | 'city';
export type Weather = 'clear' | 'windy' | 'warning' | 'storm';
export type ActionKind = 'march' | 'hunker' | 'rest';
export type Pace = 'slow' | 'normal' | 'fast';
export type GoodKind = 'silk' | 'tea' | 'spice';
export type ScreenKind = 'outfit' | 'travel' | 'market';

export interface Camel {
  id: number;
  name: string;
  capacity: number;       // 驮量上限（斤）
  loadWater: number;      // 驮着的水袋（斤）
  loadRations: number;    // 驮着的干粮（斤）
  goods: Record<GoodKind, number>; // 驮着的分品类货重（斤）
  bodyWater: number;      // 体内的水（斤），0 后体力快速流失
  maxBodyWater: number;   // 体内储水上限
  stamina: number;        // 体力 0..100
  alive: boolean;
  lost: boolean;          // 沙暴中走散（连驼带货一起丢）
}

export interface PartyState {
  members: number;        // 人数（含领队）
  stamina: number;        // 领队/全队体力 0..100
  rations: number;        // 全队共有的干粮（斤，等于各驼 loadRations 之和）
  waterInSkins: number;   // 全队水袋里的水（斤，等于各驼 loadWater 之和）
}

export interface OasisState {
  id: string;
  name: string;
  position: number;       // 距起点的里程（里）
  capacity: number;       // 本季节满额水量（斤）
  remaining: number;      // 本季节剩余可取水（斤）
  otherDraw: number;      // 本季节别的商队已取走的水（斤）
  visited: boolean;
  seasonDried: boolean;   // 本季节是否遭遇干涸（容量打折后剩余很少）
}

export interface RouteSegment {
  terrain: Terrain;
  length: number;         // 里
  toOasis?: string;       // 该段终点绿洲 id（最后一段终点为城）
}

export interface RouteDef {
  id: string;
  name: string;
  description: string;
  totalDistance: number;  // 里
  segments: RouteSegment[];
  oases: Array<{ id: string; name: string; position: number }>;
}

export interface CityDef {
  id: string;
  name: string;
  /** 每斤货物的基础价（两银），买入价 */
  prices: Record<GoodKind, number>;
  /** 此城不产、只收购的货，卖出价比基础价更高 */
  favored: GoodKind[];
  flavor: string;
}

export interface MarketQuote {
  good: GoodKind;
  buyPrice: number;   // 玩家在此城买入的每斤价
  sellPrice: number;  // 玩家在此城卖出的每斤价
}

export interface WaterLedger {
  initialWater: number;      // 出发带的水
  oasisDrawn: number;        // 在绿洲累计补的水
  drunkByCamels: number;     // 骆驼已代谢消耗的水
  drunkByPeople: number;     // 人已喝掉的水
  lossWater: number;         // 各类损失（沙暴洒漏、倒毙/走散带走）
  remaining: number;         // 当前水袋 + 骆驼体内的留存
}

export interface RationsLedger {
  initialRations: number;
  eaten: number;
  lossRations: number;
  remaining: number;
}

export interface GoodsLedger {
  bought: Record<GoodKind, number>;
  sold: Record<GoodKind, number>;
  lost: number;
  onHand: Record<GoodKind, number>;
}

export type GameStatus = 'outfitting' | 'traveling' | 'arrived' | 'failed';

export interface GameEvent {
  block: number;
  day: number;
  slotIndex: number;
  text: string;
  kind: 'info' | 'warn' | 'good' | 'bad';
}

export interface GameState {
  rngState: number;
  screen: ScreenKind;
  status: GameStatus;
  season: Season;
  day: number;                 // 本季节第几天，1..BLOCKS 相关
  slotIndex: number;           // 当天第几个时辰段 0..SLOTS_PER_DAY-1
  block: number;               // 从出发起累计经过的时辰段数
  route: RouteDef;
  camels: Camel[];
  party: PartyState;
  oases: OasisState[];
  weather: Weather;
  stormBlocksLeft: number;     // 沙暴剩余时段
  position: number;            // 已行进里程（里）
  silver: number;
  ledger: WaterLedger;
  rationsLedger: RationsLedger;
  goodsLedger: GoodsLedger;
  events: GameEvent[];
  arrivalCity: CityDef | null;
  startCity: CityDef;
  failReason: string;
  deaths: number;              // 累计倒下/走散的骆驼数
  autoMode: boolean;
  oasisPrompt: OasisState | null;  // 抵达绿洲时暂停，等待玩家决定取多少水
  visitedOasisIds: string[];       // 本程已经停靠过的绿洲（防止越过坐标后重复触发）
}
