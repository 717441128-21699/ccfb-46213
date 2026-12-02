// 丝路驼队 —— 应用入口：串联 PixiJS 画布与三个页面
import './ui/style.css';
import { Application } from 'pixi.js';
import { GameScene } from './ui/scene';
import { defaultSelections, renderOutfitPage, type OutfitSelections } from './ui/outfit-page';
import { renderTravelPage } from './ui/travel-page';
import { renderMarketPage } from './ui/market-page';
import { applyOutfit, createGame, restartCarried } from './sim/engine';
import type { GameState } from './sim/types';

const STAGE_W = 880;
const STAGE_H = 420;

class CaravanApp {
  private pixi: Application;
  private scene: GameScene;
  private state!: GameState;
  private sel: OutfitSelections = defaultSelections();
  private stageHost: HTMLElement;
  private pageHost: HTMLElement;
  private seed = 20261203;

  constructor() {
    const app = document.getElementById('app')!;
    app.innerHTML = `
      <header class="title">
        <h1>丝 路 驼 队</h1>
        <p>穿沙西行 · 老驼工的水账与天时</p>
      </header>
      <div id="stage"></div>
      <div id="page"></div>`;
    this.stageHost = app.querySelector('#stage')!;
    this.pageHost = app.querySelector('#page')!;

    this.pixi = new Application({
      width: STAGE_W,
      height: STAGE_H,
      antialias: true,
      background: 0x2a2118,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
    });
    this.stageHost.appendChild(this.pixi.view as HTMLCanvasElement);
    this.scene = new GameScene(STAGE_W, STAGE_H);
    this.pixi.stage.addChild(this.scene.view);

    this.newGame();
    this.pixi.ticker.add((deltaMS: number) => {
      if (this.state) this.scene.animate(this.state, deltaMS);
    });
  }

  private newGame(): void {
    this.state = createGame(this.seed, this.sel.routeId, this.sel.season);
    this.renderPage();
  }

  private renderPage(): void {
    this.pageHost.innerHTML = '';
    if (this.state.screen === 'outfit') {
      this.pageHost.appendChild(renderOutfitPage(
        this.state,
        this.sel,
        (p) => {
          const r = applyOutfit(this.state, p);
          if (r.ok) this.renderPage();
        },
        (routeId, season) => {
          // 换商路或季节要重建世界：路线里程、地形与各绿洲的季节水量都不同
          this.state = createGame(this.seed, routeId, season);
          this.renderPage();
        },
      ));
    } else if (this.state.screen === 'travel') {
      this.pageHost.appendChild(renderTravelPage(this.state, () => this.afterChange()));
      if (this.state.status === 'failed') this.showFailure();
    } else if (this.state.screen === 'market') {
      this.pageHost.appendChild(renderMarketPage(
        this.state,
        () => this.renderPage(),
        () => {
          // 带着银两重新组一局（季节/路线用当前选择）
          this.seed += 977;
          this.state = restartCarried(this.state, this.seed, this.sel.routeId, this.sel.season);
          this.renderPage();
        },
      ));
    }
  }

  private afterChange(): void {
    if (this.state.status === 'failed') {
      this.renderPage();
      this.showFailure();
    } else if (this.state.status === 'arrived') {
      this.renderPage();
    } else {
      this.renderPage();
    }
  }

  private showFailure(): void {
    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML = `
      <div class="modal center">
        <h3 style="color:var(--bad)">商队折戟大漠</h3>
        <p>${this.state.failReason}</p>
        <p class="muted">止步于第 ${this.state.day} 天、${this.state.position} 里处。
        老驼工说得对：水带多少、何时赶路，都得看天。</p>
        <button class="danger" id="btn-retry">重新备货再走一趟</button>
      </div>`;
    mask.querySelector('#btn-retry')!.addEventListener('click', () => {
      mask.remove();
      this.seed += 31;
      this.newGame();
    });
    document.body.appendChild(mask);
  }
}

// Pixi v7 应用初始化是异步的（v7 中 new Application 已自动 init，view 可直接挂载）
window.addEventListener('DOMContentLoaded', () => {
  new CaravanApp();
});
