// 模拟层辅助函数与派生数据
import {
  BASE_SPEED, BASE_WATER_PER_SLOT, DAY_SLOTS, HEAT_SPEED_K,
  HEAT_WATER_K, LOAD_SPEED_K, LOAD_WATER_K, STAMINA_LOW_THRESHOLD,
  TERRAIN_SPEED_FACTOR, TERRAIN_WATER_FACTOR,
} from './constants';
import type { Camel, GameState, GoodKind, Terrain } from './types';

export const round2 = (x: number): number => Math.round(x * 100) / 100;

export function camelLoad(c: Camel): number {
  const goods = (Object.keys(c.goods) as GoodKind[]).reduce((s, k) => s + c.goods[k], 0);
  return c.loadWater + c.loadRations + goods;
}

export function camelLoadRatio(c: Camel): number {
  return Math.min(1, camelLoad(c) / c.capacity);
}

export function aliveCamels(s: GameState): Camel[] {
  return s.camels.filter((c) => c.alive && !c.lost);
}

export function totalGoods(s: GameState): Record<GoodKind, number> {
  const out: Record<GoodKind, number> = { silk: 0, tea: 0, spice: 0 };
  for (const c of aliveCamels(s)) {
    out.silk += c.goods.silk;
    out.tea += c.goods.tea;
    out.spice += c.goods.spice;
  }
  return out;
}

export function totalWaterInSkins(s: GameState): number {
  return aliveCamels(s).reduce((sum, c) => sum + c.loadWater, 0);
}

export function totalRations(s: GameState): number {
  return aliveCamels(s).reduce((sum, c) => sum + c.loadRations, 0);
}

export function totalBodyWater(s: GameState): number {
  return aliveCamels(s).reduce((sum, c) => sum + c.bodyWater, 0);
}

export function totalFreeCapacity(s: GameState): number {
  return aliveCamels(s).reduce((sum, c) => sum + Math.max(0, c.capacity - camelLoad(c)), 0);
}

/** 当前时段热度（夹在 0..1），冬季夜里可能为 0 */
export function currentHeat(s: GameState): number {
  const seasonHeat = s.season === 'spring' ? 0.45
    : s.season === 'summer' ? 0.85
    : s.season === 'autumn' ? 0.40 : 0.10;
  const slotHeat = DAY_SLOTS[s.slotIndex].heat;
  return Math.max(0, Math.min(1, seasonHeat + slotHeat));
}

export function isNight(s: GameState): boolean {
  return DAY_SLOTS[s.slotIndex].isNight;
}

export function terrainAt(s: GameState, position?: number): Terrain {
  const p = position ?? s.position;
  let acc = 0;
  for (const seg of s.route.segments) {
    acc += seg.length;
    if (p < acc - 0.001) return seg.terrain;
  }
  return 'city';
}

/** 到下一个绿洲（或终点城）还有多少里 */
export function distanceToNextStop(s: GameState): number {
  const stops = [...s.route.oases.map((o) => o.position), s.route.totalDistance];
  const next = stops.find((p) => p > s.position + 0.001);
  return next === undefined ? 0 : round2(next - s.position);
}

export function nextStopName(s: GameState): string {
  const nextOasis = s.route.oases.find((o) => o.position > s.position + 0.001);
  return nextOasis ? nextOasis.name : s.arrivalCity?.name ?? '鄯善';
}

/** 单峰驼在给定条件下的每时段耗水（斤） */
export function camelWaterDemand(c: Camel, heat: number, terrain: Terrain): number {
  const terrainF = TERRAIN_WATER_FACTOR[terrain] ?? 1;
  return round2(
    BASE_WATER_PER_SLOT * (1 + camelLoadRatio(c) * LOAD_WATER_K + heat * HEAT_WATER_K) * terrainF,
  );
}

/** 单峰驼在给定条件下的行进速度（里/时段），体力低时折减 */
export function camelSpeed(c: Camel, heat: number, terrain: Terrain): number {
  const terrainF = TERRAIN_SPEED_FACTOR[terrain] ?? 1;
  const staminaF = c.stamina <= STAMINA_LOW_THRESHOLD
    ? 0.5 + 0.5 * (c.stamina / STAMINA_LOW_THRESHOLD)
    : 1;
  const v = BASE_SPEED
    * (1 - camelLoadRatio(c) * LOAD_SPEED_K)
    * (1 - heat * HEAT_SPEED_K)
    * terrainF * staminaF;
  return Math.max(2, round2(v));
}

/** 水账守恒校验：初始水 + 绿洲补水 = 留存 + 已喝 + 损失 */
export function waterBalanceError(s: GameState): number {
  const lhs = s.ledger.initialWater + s.ledger.oasisDrawn;
  const rhs = s.ledger.remaining + s.ledger.drunkByCamels
    + s.ledger.drunkByPeople + s.ledger.lossWater;
  return round2(lhs - rhs);
}

export function rationsBalanceError(s: GameState): number {
  const lhs = s.rationsLedger.initialRations;
  const rhs = s.rationsLedger.remaining + s.rationsLedger.eaten + s.rationsLedger.lossRations;
  return round2(lhs - rhs);
}

export function goodsBalanceError(s: GameState): number {
  const bought = s.goodsLedger.bought.silk + s.goodsLedger.bought.tea + s.goodsLedger.bought.spice;
  const sold = s.goodsLedger.sold.silk + s.goodsLedger.sold.tea + s.goodsLedger.sold.spice;
  const onHand = (Object.keys(totalGoods(s)) as GoodKind[])
    .reduce((sum, k) => sum + totalGoods(s)[k], 0);
  return round2(bought - sold - s.goodsLedger.lost - onHand);
}

/** 按当前状态重算各 ledger 的 remaining（防御性，保证账实一致） */
export function refreshLedgerRemainings(s: GameState): void {
  s.ledger.remaining = round2(totalWaterInSkins(s) + totalBodyWater(s));
  s.rationsLedger.remaining = round2(totalRations(s));
}
