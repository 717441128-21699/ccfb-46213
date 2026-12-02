// 可播种的确定性随机数（mulberry32），便于测试与复现
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max] 闭区间整数 */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** 按概率返回 true */
  chance(p: number): boolean {
    return this.next() < p;
  }

  get snapshot(): number {
    return this.state >>> 0;
  }

  set snapshot(v: number) {
    this.state = v >>> 0;
  }
}
