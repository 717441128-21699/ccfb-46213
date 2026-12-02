// 丝路驼队 —— PixiJS 沙漠场景渲染
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { DAY_SLOTS, TERRAIN_LABEL } from '../sim/constants';
import { terrainAt } from '../sim/helpers';
import type { Camel, GameState, Weather } from '../sim/types';

interface Dune {
  x: number;
  y: number;
  r: number;
  color: number;
}

const SKY_BY_SLOT = [
  { top: 0x2c3e6b, bottom: 0x9a6c5e }, // 凌晨：深蓝转鱼肚白
  { top: 0x6fb6e8, bottom: 0xe8d5a8 }, // 上午：晴蓝
  { top: 0x4fa3e0, bottom: 0xf2c14e }, // 午后：烈日黄沙
  { top: 0x141c33, bottom: 0x3a3550 }, // 夜里：墨蓝星空
];

export class GameScene {
  readonly view = new Container();
  private sky = new Graphics();
  private ground = new Graphics();
  private dunesBack: Dune[] = [];
  private dunesFront: Dune[] = [];
  private stars: Array<{ x: number; y: number; r: number; tw: number }> = [];
  private celestial = new Graphics();
  private stormLayer = new Graphics();
  private camelsLayer = new Container();
  private labelsLayer = new Container();
  private width: number;
  private height: number;
  private groundY: number;
  private time = 0;

  constructor(width = 880, height = 420) {
    this.width = width;
    this.height = height;
    this.groundY = height * 0.62;
    this.view.addChild(this.sky, this.ground, this.stormLayer, this.camelsLayer, this.labelsLayer);
    this.buildScenery();
  }

  private buildScenery(): void {
    // 固定的沙丘与星空（不随帧随机，避免抖动）
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (let i = 0; i < 9; i += 1) {
      this.dunesBack.push({
        x: rand() * this.width, y: this.groundY + 30 + rand() * 40,
        r: 90 + rand() * 120, color: 0xc99a5e,
      });
    }
    for (let i = 0; i < 7; i += 1) {
      this.dunesFront.push({
        x: rand() * this.width, y: this.groundY + 90 + rand() * 60,
        r: 60 + rand() * 90, color: 0xb9824a,
      });
    }
    for (let i = 0; i < 60; i += 1) {
      this.stars.push({
        x: rand() * this.width, y: rand() * this.groundY * 0.8,
        r: 0.6 + rand() * 1.4, tw: rand() * Math.PI * 2,
      });
    }
  }

  /** 主渲染入口：按当前游戏状态重绘 */
  render(s: GameState): void {
    this.drawSky(s);
    this.drawGround(s);
    this.drawStorm(s);
    this.drawCamels(s);
    this.drawLabels(s);
  }

  /** 供 Ticker 调用的轻微动画（星空闪烁、沙暴流动、驼铃起伏），不改游戏状态 */
  animate(s: GameState, deltaMS: number): void {
    this.time += deltaMS / 1000;
    this.render(s);
  }
  private drawSky(s: GameState): void {
    const g = this.sky;
    g.clear();
    const pal = SKY_BY_SLOT[s.slotIndex];
    const bands = 24;
    for (let i = 0; i < bands; i += 1) {
      const t = i / bands;
      g.beginFill(lerpColor(pal.top, pal.bottom, t));
      g.drawRect(0, (this.groundY / bands) * i, this.width, this.groundY / bands + 1);
      g.endFill();
    }
    // 夜里画星星
    if (DAY_SLOTS[s.slotIndex].isNight) {
      for (const st of this.stars) {
        const alpha = 0.4 + 0.6 * Math.abs(Math.sin(this.time * 1.5 + st.tw));
        g.beginFill(0xffffff, alpha);
        g.drawCircle(st.x, st.y, st.r);
        g.endFill();
      }
    }
    // 日/月：随一天的时段划过天空
    this.celestial.clear();
    const dayProgress = (s.slotIndex + 0.5) / DAY_SLOTS.length;
    const cx = this.width * (0.1 + 0.8 * dayProgress);
    const cy = this.groundY * 0.35 - Math.sin(dayProgress * Math.PI) * this.groundY * 0.22;
    const night = DAY_SLOTS[s.slotIndex].isNight;
    this.celestial.beginFill(night ? 0xf2f0e0 : 0xffe08a);
    this.celestial.drawCircle(cx, cy, night ? 16 : 22);
    this.celestial.endFill();
    if (!night) {
      this.celestial.beginFill(0xfff3c4, 0.35);
      this.celestial.drawCircle(cx, cy, 34);
      this.celestial.endFill();
    }
    if (!this.view.children.includes(this.celestial)) {
      this.view.addChildAt(this.celestial, 1);
    }
  }

  private drawGround(s: GameState): void {
    const g = this.ground;
    g.clear();
    const terrain = terrainAt(s);
    const base = terrain === 'dune' ? 0xd8b079
      : terrain === 'saltflat' ? 0xe6e2d6
      : 0xd9b98a;
    g.beginFill(base);
    g.drawRect(0, this.groundY, this.width, this.height - this.groundY);
    g.endFill();
    // 远景沙丘
    for (const d of this.dunesBack) {
      g.beginFill(d.color, 0.55);
      g.drawEllipse(d.x, d.y, d.r, d.r * 0.34);
      g.endFill();
    }
    // 近景沙丘
    for (const d of this.dunesFront) {
      g.beginFill(d.color, 0.85);
      g.drawEllipse(d.x, d.y, d.r, d.r * 0.32);
      g.endFill();
    }
    // 盐渍地白斑
    if (terrain === 'saltflat') {
      g.beginFill(0xffffff, 0.4);
      for (let i = 0; i < 14; i += 1) {
        const x = (i * 97) % this.width;
        const y = this.groundY + 30 + ((i * 53) % (this.height - this.groundY - 20));
        g.drawEllipse(x, y, 26, 7);
      }
      g.endFill();
    }
  }

  private drawStorm(s: GameState): void {
    const g = this.stormLayer;
    g.clear();
    const w: Weather = s.weather;
    if (w === 'clear') return;
    if (w === 'warning') {
      // 天色昏黄：压一层半透明土黄
      g.beginFill(0x9c7a3c, 0.28);
      g.drawRect(0, 0, this.width, this.height);
      g.endFill();
      return;
    }
    if (w === 'windy') {
      g.beginFill(0xc2a06a, 0.12);
      g.drawRect(0, 0, this.width, this.height);
      g.endFill();
      this.drawWindStreaks(g, 0.4);
      return;
    }
    // storm：厚重翻滚的沙尘
    g.beginFill(0x7a5a34, 0.72);
    g.drawRect(0, 0, this.width, this.height);
    g.endFill();
    for (let i = 0; i < 26; i += 1) {
      const x = (i * 130 + this.time * 260) % (this.width + 160) - 80;
      const y = (i * 67) % this.height;
      g.beginFill(0x8d6a40, 0.5);
      g.drawEllipse(x, y, 70, 26);
      g.endFill();
    }
    this.drawWindStreaks(g, 0.9);
  }

  private drawWindStreaks(g: Graphics, alpha: number): void {
    g.beginFill(0xe8d3a8, alpha);
    for (let i = 0; i < 18; i += 1) {
      const x = (i * 173 + this.time * 320) % (this.width + 100) - 50;
      const y = this.groundY + ((i * 41) % (this.height - this.groundY));
      g.drawRect(x, y, 34, 2);
    }
    g.endFill();
  }

  private drawCamels(s: GameState): void {
    const layer = this.camelsLayer;
    layer.removeChildren();
    const living = s.camels.filter((c) => c.alive && !c.lost);
    const progress = s.route.totalDistance > 0 ? s.position / s.route.totalDistance : 0;
    const baseX = 70 + progress * (this.width - 180);
    const bob = Math.sin(this.time * 2.2) * 3;
    living.forEach((c, i) => {
      const camel = this.makeCamel(c, i, bob);
      camel.x = baseX + i * 46;
      camel.y = this.groundY + 26 + (i % 2) * 8;
      layer.addChild(camel);
    });
    // 领队（人）走在最前
    const leader = this.makeLeader(bob);
    leader.x = baseX - 34;
    leader.y = this.groundY + 30;
    layer.addChild(leader);
  }

  private makeCamel(c: Camel, index: number, bob: number): Container {
    const cont = new Container();
    const body = new Graphics();
    const fur = c.stamina < 25 ? 0x9a7a55 : 0xb98a4f;
    // 身体
    body.beginFill(fur);
    body.drawEllipse(0, 0 + bob, 20, 11);
    body.endFill();
    // 驼峰
    body.beginFill(fur);
    body.drawEllipse(-6, -10 + bob, 7, 8);
    body.drawEllipse(5, -10 + bob, 7, 8);
    body.endFill();
    // 脖子与头
    body.beginFill(fur);
    body.drawRect(14, -14 + bob, 5, 16);
    body.drawEllipse(21, -15 + bob, 6, 5);
    body.endFill();
    // 腿（随时间摆动）
    const legSwing = Math.sin(this.time * 6 + index) * 4;
    body.beginFill(0x8a6238);
    body.drawRect(-12, 8 + bob, 3, 14 + legSwing);
    body.drawRect(8, 8 + bob, 3, 14 - legSwing);
    body.drawRect(-4, 8 + bob, 3, 14 - legSwing);
    body.drawRect(2, 8 + bob, 3, 14 + legSwing);
    body.endFill();
    // 驮包：水（蓝）/干粮（褐）/货（金），体积随负重
    const loadRatio = Math.min(1, (c.loadWater + c.loadRations
      + c.goods.silk + c.goods.tea + c.goods.spice) / c.capacity);
    if (loadRatio > 0.02) {
      body.beginFill(0x3f6d9c);
      body.drawRect(-12, -16 + bob, 8, 7 + loadRatio * 4);
      body.endFill();
      body.beginFill(0xd8b36a);
      body.drawRect(2, -16 + bob, 10, 7 + loadRatio * 4);
      body.endFill();
    }
    cont.addChild(body);
    // 名字与体力小条
    const name = new Text(c.name, new TextStyle({
      fontSize: 10, fill: 0x2c2418, fontFamily: 'serif',
    }));
    name.anchor.set(0.5, 1);
    name.x = 0;
    name.y = -24 + bob;
    cont.addChild(name);
    const barBg = new Graphics();
    barBg.beginFill(0x000000, 0.35);
    barBg.drawRect(-16, -22 + bob, 32, 3);
    barBg.endFill();
    const bar = new Graphics();
    const pct = c.stamina / 100;
    bar.beginFill(pct > 0.5 ? 0x6fbf6f : pct > 0.25 ? 0xe0b34e : 0xd9534f);
    bar.drawRect(-16, -22 + bob, 32 * pct, 3);
    bar.endFill();
    cont.addChild(barBg, bar);
    return cont;
  }

  private makeLeader(bob: number): Container {
    const cont = new Container();
    const g = new Graphics();
    g.beginFill(0x5a4632); // 长袍
    g.drawRoundedRect(-5, -6 + bob, 10, 18, 3);
    g.endFill();
    g.beginFill(0xd8b089); // 头
    g.drawCircle(0, -10 + bob, 4);
    g.endFill();
    g.beginFill(0x7a3b2e); // 头巾
    g.drawEllipse(0, -12 + bob, 5, 3);
    g.endFill();
    cont.addChild(g);
    return cont;
  }

  private drawLabels(s: GameState): void {
    const layer = this.labelsLayer;
    layer.removeChildren();
    const style = new TextStyle({ fontSize: 12, fill: 0xffffff, fontFamily: 'serif',
      stroke: 0x3a2c18, strokeThickness: 3 });
    // 沿途绿洲标记
    for (const o of s.route.oases) {
      const x = 70 + (o.position / s.route.totalDistance) * (this.width - 180);
      const state = s.oases.find((oo) => oo.id === o.id);
      const dot = new Graphics();
      const dry = state?.seasonDried || (state?.remaining ?? 1) <= 0;
      dot.beginFill(dry ? 0xb08968 : 0x4fa37a);
      dot.drawCircle(x, this.groundY - 6, 5);
      dot.endFill();
      layer.addChild(dot);
      const label = new Text(`${o.name}${dry ? '(干)' : ''}`, style);
      label.anchor.set(0.5, 1);
      label.x = x;
      label.y = this.groundY - 12;
      layer.addChild(label);
    }
    // 终点城
    const cityX = 70 + (this.width - 180);
    const city = new Graphics();
    city.beginFill(0x8a6f4d);
    city.drawRect(cityX - 14, this.groundY - 34, 28, 30);
    city.beginFill(0x6f5638);
    for (let i = -1; i <= 1; i += 1) city.drawRect(cityX - 14 + i * 10, this.groundY - 42, 6, 8);
    city.endFill();
    layer.addChild(city);
    const cityLabel = new Text(s.arrivalCity?.name ?? '鄯善', style);
    cityLabel.anchor.set(0.5, 1);
    cityLabel.x = cityX;
    cityLabel.y = this.groundY - 44;
    layer.addChild(cityLabel);
    // 地形名
    const terrainLabel = new Text(TERRAIN_LABEL[terrainAt(s)], new TextStyle({
      fontSize: 13, fill: 0x4a3a26, fontFamily: 'serif',
    }));
    terrainLabel.x = 12;
    terrainLabel.y = this.groundY + 8;
    layer.addChild(terrainLabel);
  }
}

function lerpColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}
