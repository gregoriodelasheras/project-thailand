import Phaser from 'phaser';
import { Controls, steps, type Direction } from './controls';
import { deposit, newFarm, plotAction, sleep, workPlot, type Farm, type ItemId } from './farm';
import {
  TILE_SIZE, MAP_HEIGHT, MAP_WIDTH, Tile, chest, decorations, door, fences, groundTile, house,
  isBlocked, plotCells, sameCell, spawn, trees, type Cell,
} from './map';
import tilesUrl from './assets/tiles.png';
import protagonistUrl from './assets/protagonist.png';
import houseUrl from './assets/farmhouse.png';
import oakUrl from './assets/oak.png';
import pineUrl from './assets/pine.png';
import turnipUrl from './assets/turnip.png';
import chestUrl from './assets/shipping-chest.png';

const frames: Record<Direction, number> = { down: 0, left: 3, right: 6, up: 9 };
const artForPlot = (plot: Farm['plots'][number]): Tile => {
  switch (plot.kind) {
    case 'grass': return Tile.Fallow;
    case 'tilled': return Tile.Tilled;
    case 'ready': return Tile.Turnip;
    case 'sown':
      if (plot.growth) return plot.watered ? Tile.WetSprout : Tile.Sprout;
      return plot.watered ? Tile.WetSeeds : Tile.Seeds;
  }
};

export type FarmMenu = 'world' | 'inventory' | 'shipping' | 'night';
export type FarmView = { farm: Farm; menu: FarmMenu; prompt: string; announcement?: string };
type Target =
  | { cell: Cell; type: 'door' }
  | { cell: Cell; type: 'chest' }
  | { cell: Cell; type: 'plot'; index: number };

export class FarmScene extends Phaser.Scene {
  private farm = newFarm();
  private menu: FarmMenu = 'world';
  private cell: Cell = spawn;
  private direction: Direction = 'down';
  private nextMoveAt = 0;
  private dawnUntil = 0;
  private foot = 1;
  private player!: Phaser.GameObjects.Sprite;
  private marker!: Phaser.GameObjects.Graphics;
  private scenery!: Phaser.GameObjects.Container;
  private sceneryColumns = -1;
  private sceneryRows = -1;
  private plotSprites: Phaser.GameObjects.Image[] = [];
  private effects = new Set<Phaser.GameObjects.GameObject>();

  constructor(
    private controls: Controls,
    private updateView: (view: FarmView) => void,
    private onReady: () => void,
  ) {
    super('farm');
  }

  preload(): void {
    this.load.spritesheet('tiles', tilesUrl, { frameWidth: TILE_SIZE, frameHeight: TILE_SIZE });
    this.load.spritesheet('protagonist', protagonistUrl, { frameWidth: 16, frameHeight: 24 });
    this.load.image('house', houseUrl);
    this.load.image('oak', oakUrl);
    this.load.image('pine', pineUrl);
    this.load.image('turnip', turnipUrl);
    this.load.image('chest', chestUrl);
  }

  create(): void {
    this.scenery = this.add.container().setDepth(-1);
    this.sceneryColumns = -1;
    this.sceneryRows = -1;
    const rippleTiles: Phaser.GameObjects.Image[] = [];
    for (let row = 0; row < MAP_HEIGHT; row += 1) {
      for (let column = 0; column < MAP_WIDTH; column += 1) {
        const tile = groundTile(column, row);
        const image = this.addTile([column, row], tile);
        if (tile === Tile.Ripples) rippleTiles.push(image);
      }
    }

    let showRipples = true;
    this.time.addEvent({
      delay: 940,
      loop: true,
      callback: () => {
        showRipples = !showRipples;
        for (const tile of rippleTiles) tile.setFrame(showRipples ? Tile.Ripples : Tile.Water);
      },
    });

    this.plotSprites = plotCells.map((cell) => this.addTile(cell, Tile.Fallow));
    for (const prop of [...decorations, ...fences]) {
      this.addTile(prop.cell, prop.tile).setDepth(this.feet(prop.cell) - 2);
    }

    this.add.image(house[0] * TILE_SIZE, house[1] * TILE_SIZE, 'house')
      .setOrigin(0).setDepth(this.feet(door));
    this.add.image(chest[0] * TILE_SIZE, chest[1] * TILE_SIZE, 'chest')
      .setOrigin(0).setDepth(this.feet(chest) - 1);

    for (const tree of trees) {
      const [column] = tree.cell;
      this.add.image(column * TILE_SIZE + TILE_SIZE / 2, this.feet(tree.cell) + 2, tree.kind)
        .setOrigin(0.5, 1).setDepth(this.feet(tree.cell));
    }

    this.marker = this.add.graphics();
    this.player = this.add.sprite(0, 0, 'protagonist', frames.down).setOrigin(0.5, 1);
    this.frameWorld();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.frameWorld, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.frameWorld, this);
    });
    this.reset();
    this.onReady();
  }

  update(time: number): void {
    if (this.menu !== 'world') return;
    if (time < this.dawnUntil) {
      this.controls.takeAction();
      return;
    }
    if (time < this.nextMoveAt) return;

    if (this.controls.takeAction()) this.act();
    if (this.menu !== 'world') return;

    const direction = this.controls.takeDirection();
    if (direction) this.move(direction, time);
  }

  reset(): void {
    if (!this.player) return;
    this.controls.clear();
    this.farm = newFarm();
    this.menu = 'world';
    this.cell = spawn;
    this.direction = 'down';
    this.nextMoveAt = 0;
    this.dawnUntil = 0;
    this.foot = 1;
    this.cameras.main.resetFX();
    this.tweens.killTweensOf(this.player);
    for (const effect of this.effects) {
      this.tweens.killTweensOf(effect);
      effect.destroy();
    }
    this.effects.clear();
    this.player.setPosition(spawn[0] * TILE_SIZE + TILE_SIZE / 2, this.feet(spawn))
      .setDepth(this.feet(spawn)).setFrame(frames.down);
    this.refresh('Día 1. Tienes seis semillas.');
  }

  toggleInventory(): void {
    if (this.menu === 'world') this.openMenu('inventory');
    else if (this.menu === 'inventory') this.closeMenu();
  }

  closeMenu(): void {
    if (this.menu === 'inventory' || this.menu === 'shipping') this.openMenu('world');
  }

  ship(item: ItemId, quantity: number): void {
    if (this.menu !== 'shipping') return;
    const updated = deposit(this.farm, item, quantity);
    if (updated === this.farm) return;
    this.farm = updated;
    this.refresh(quantity === 1 ? 'Depositaste un producto.' : 'Depositaste ' + quantity + ' productos.');
  }

  wakeUp(): void {
    if (this.menu !== 'night') return;
    const previousCoins = this.farm.coins;
    this.farm = sleep(this.farm, this.farm.day);
    this.dawnUntil = this.time.now + 280;
    this.cameras.main.fadeIn(280, 24, 46, 57);
    const received = this.farm.coins - previousCoins;
    const day = 'Día ' + this.farm.day + '.';
    this.openMenu('world', received ? day + ' Recibiste ' + received + ' monedas.' : day);
  }

  private openMenu(menu: FarmMenu, announcement?: string): void {
    this.menu = menu;
    this.controls.clear();
    this.refresh(announcement);
  }

  private feet([, row]: Cell): number {
    return (row + 1) * TILE_SIZE - 2;
  }

  private addTile([column, row]: Cell, tile: Tile): Phaser.GameObjects.Image {
    return this.add.image(column * TILE_SIZE, row * TILE_SIZE, 'tiles', tile).setOrigin(0);
  }

  private frameWorld(): void {
    const { width, height } = this.scale.gameSize;
    this.cameras.main.centerOn(MAP_WIDTH * TILE_SIZE / 2, MAP_HEIGHT * TILE_SIZE / 2);

    const columns = Math.max(0, Math.ceil((width / TILE_SIZE - MAP_WIDTH) / 2));
    const rows = Math.max(0, Math.ceil((height / TILE_SIZE - MAP_HEIGHT) / 2));
    if (columns === this.sceneryColumns && rows === this.sceneryRows) return;

    this.sceneryColumns = columns;
    this.sceneryRows = rows;
    this.scenery.removeAll(true);
    for (let row = -rows; row < MAP_HEIGHT + rows; row += 1) {
      for (let column = -columns; column < MAP_WIDTH + columns; column += 1) {
        if (column >= 0 && column < MAP_WIDTH && row >= 0 && row < MAP_HEIGHT) continue;
        const tile = groundTile(column, row);
        this.scenery.add(this.addTile([column, row], tile));
      }
    }

    for (let column = -2; column >= -columns; column -= 3) {
      for (let row = Math.abs(column) % 4; row < MAP_HEIGHT; row += 5) {
        const kind = (row - column) % 2 === 0 ? 'pine' : 'oak';
        const tree = this.add.image((column + 0.5) * TILE_SIZE, this.feet([column, row]) + 2, kind)
          .setOrigin(0.5, 1);
        this.scenery.add(tree);
      }
    }
  }

  private ahead(): Cell {
    const [dx, dy] = steps[this.direction];
    return [this.cell[0] + dx, this.cell[1] + dy];
  }

  private target(): Target | undefined {
    const cell = this.ahead();
    if (sameCell(cell, door)) return { cell, type: 'door' };
    if (sameCell(cell, chest)) return { cell, type: 'chest' };
    const index = plotCells.findIndex((plot) => sameCell(cell, plot));
    if (index >= 0) return { cell, type: 'plot', index };
  }

  private move(direction: Direction, time: number): void {
    this.direction = direction;
    const next = this.ahead();
    this.nextMoveAt = time + 138;

    if (isBlocked(next)) {
      this.player.setFrame(frames[direction]);
    } else {
      this.cell = next;
      this.player.setFrame(frames[direction] + this.foot);
      this.foot = 3 - this.foot;
      this.tweens.add({
        targets: this.player,
        x: next[0] * TILE_SIZE + TILE_SIZE / 2,
        y: this.feet(next),
        duration: 110,
        onUpdate: () => this.player.setDepth(this.player.y),
        onComplete: () => this.player.setFrame(frames[direction]),
      });
    }

    this.refresh();
  }

  private act(): void {
    const target = this.target();
    if (!target) {
      this.refresh('Ponte frente a una parcela, la puerta o el baúl de ventas.');
      return;
    }

    if (target.type === 'door') {
      this.openMenu('night');
      return;
    }

    if (target.type === 'chest') {
      this.openMenu('shipping');
      return;
    }

    const result = workPlot(this.farm, target.index);
    if (result.farm !== this.farm) {
      const prior = this.farm.plots[target.index].kind;
      const [column, row] = target.cell;
      const x = (column + 0.5) * TILE_SIZE;
      const y = (row + 0.5) * TILE_SIZE;
      if (prior === 'ready') {
        this.fadeEffect(this.add.image(x, y, 'turnip').setDepth(260), 330);
      } else {
        const color = prior === 'sown' ? 0x8de0f0 : 0xffd985;
        for (let i = -1; i <= 1; i += 1) {
          const particle = this.add.rectangle(x + i * 4, y, 2, 2, color).setDepth(260);
          this.fadeEffect(particle, 235 + Math.abs(i) * 40);
        }
      }
    }

    this.farm = result.farm;
    this.refresh(result.message);
  }

  private fadeEffect(effect: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle, duration: number): void {
    this.effects.add(effect);
    this.tweens.add({
      targets: effect,
      alpha: 0,
      y: effect.y - 10,
      duration,
      onComplete: () => {
        this.effects.delete(effect);
        effect.destroy();
      },
    });
  }

  private refresh(announcement?: string): void {
    this.farm.plots.forEach((plot, index) => this.plotSprites[index].setFrame(artForPlot(plot)));
    this.marker.clear();

    const target = this.target();
    let prompt = 'Acércate a una parcela o al baúl de ventas.';
    if (target) {
      const [column, row] = target.cell;
      const x = column * TILE_SIZE + 1;
      const y = row * TILE_SIZE + 1;
      this.marker.setDepth(this.feet(target.cell) + 0.5);
      this.marker.lineStyle(1, 0xffec8d).strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 3, TILE_SIZE - 3);
      switch (target.type) {
        case 'door': prompt = 'Dormir'; break;
        case 'chest': prompt = 'Abrir baúl de ventas'; break;
        case 'plot': prompt = plotAction(this.farm, target.index); break;
      }
    }

    this.updateView({ farm: this.farm, menu: this.menu, prompt, announcement });
  }
}
