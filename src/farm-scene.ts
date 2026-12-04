import Phaser from 'phaser';
import { Controls, steps, type Direction } from './controls';
import { HARVEST_GOAL, newFarm, plotAction, sleep, workPlot, type Farm } from './farm';
import {
  TILE_SIZE, MAP_HEIGHT, MAP_WIDTH, Tile, decorations, door, fences, groundTile, house,
  isBlocked, plotCells, sameCell, spawn, trees, type Cell,
} from './map';
import tilesUrl from './assets/tiles.png';
import farmerUrl from './assets/farmer.png';
import houseUrl from './assets/farmhouse.png';
import oakUrl from './assets/oak.png';
import pineUrl from './assets/pine.png';
import turnipUrl from './assets/turnip.png';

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

type FarmView = { farm: Farm; prompt: string; action?: string; announcement?: string };
type Target = { cell: Cell; type: 'door' } | { cell: Cell; type: 'plot'; index: number };

export class FarmScene extends Phaser.Scene {
  private farm = newFarm();
  private cell: Cell = spawn;
  private direction: Direction = 'down';
  private nextMoveAt = 0;
  private foot = 1;
  private player!: Phaser.GameObjects.Sprite;
  private marker!: Phaser.GameObjects.Graphics;
  private plotSprites: Phaser.GameObjects.Image[] = [];
  private effects = new Set<Phaser.GameObjects.GameObject>();

  constructor(private controls: Controls, private updateView: (view: FarmView) => void) {
    super('farm');
  }

  preload(): void {
    this.load.spritesheet('tiles', tilesUrl, { frameWidth: TILE_SIZE, frameHeight: TILE_SIZE });
    this.load.spritesheet('farmer', farmerUrl, { frameWidth: 16, frameHeight: 20 });
    this.load.image('house', houseUrl);
    this.load.image('oak', oakUrl);
    this.load.image('pine', pineUrl);
    this.load.image('turnip', turnipUrl);
  }

  create(): void {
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

    for (const tree of trees) {
      const [column] = tree.cell;
      this.add.image(column * TILE_SIZE + TILE_SIZE / 2, this.feet(tree.cell) + 2, tree.kind)
        .setOrigin(0.5, 1).setDepth(this.feet(tree.cell));
    }

    this.marker = this.add.graphics();
    this.player = this.add.sprite(0, 0, 'farmer', frames.down).setOrigin(0.5, 1);
    this.reset();
  }

  update(time: number): void {
    if (this.farm.harvested >= HARVEST_GOAL || time < this.nextMoveAt) return;

    if (this.controls.takeAction()) this.act(time);
    if (this.farm.harvested >= HARVEST_GOAL || time < this.nextMoveAt) return;

    const direction = this.controls.takeDirection();
    if (direction) this.move(direction, time);
  }

  reset(): void {
    if (!this.player) return;
    this.controls.clear();
    this.farm = newFarm();
    this.cell = spawn;
    this.direction = 'down';
    this.nextMoveAt = 0;
    this.foot = 1;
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

  private feet([, row]: Cell): number {
    return (row + 1) * TILE_SIZE - 2;
  }

  private addTile([column, row]: Cell, tile: Tile): Phaser.GameObjects.Image {
    return this.add.image(column * TILE_SIZE, row * TILE_SIZE, 'tiles', tile).setOrigin(0);
  }

  private ahead(): Cell {
    const [dx, dy] = steps[this.direction];
    return [this.cell[0] + dx, this.cell[1] + dy];
  }

  private target(): Target | undefined {
    const cell = this.ahead();
    if (sameCell(cell, door)) return { cell, type: 'door' };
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

  private act(time: number): void {
    const target = this.target();
    if (!target) {
      this.refresh('Ponte frente a una parcela o a la puerta de la casa.');
      return;
    }

    if (target.type === 'door') {
      this.farm = sleep(this.farm);
      this.nextMoveAt = time + 290;
      const night = this.add.rectangle(0, 0, MAP_WIDTH * TILE_SIZE, MAP_HEIGHT * TILE_SIZE, 0x182e39, 0.68)
        .setOrigin(0).setDepth(300);
      this.fadeEffect(night, 280, 0);
      this.refresh('Día ' + this.farm.day + '. Revisa tus cultivos.');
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

  private fadeEffect(
    effect: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle,
    duration: number,
    rise = 10,
  ): void {
    this.effects.add(effect);
    this.tweens.add({
      targets: effect,
      alpha: 0,
      y: effect.y - rise,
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
    let action: string | undefined;
    if (target) {
      const [column, row] = target.cell;
      const x = column * TILE_SIZE + 1;
      const y = row * TILE_SIZE + 1;
      this.marker.setDepth(this.feet(target.cell) + 0.5);
      this.marker.lineStyle(1, 0xffec8d).strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 3, TILE_SIZE - 3);
      action = target.type === 'door' ? 'Dormir' : plotAction(this.farm, target.index);
    }
    const prompt = action ?? (this.farm.harvested || this.farm.day > 1
      ? 'Acércate a una parcela o a la puerta.'
      : 'Acércate a una parcela.');

    this.updateView({ farm: this.farm, prompt, action, announcement });
  }
}
