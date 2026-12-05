import Phaser from 'phaser';
import { Controls, steps, type Direction } from './controls';
import {
  cellKey, cycleHotbar, deposit, harvest, isMature, newFarm, previewUse, selectHotbar, sleep, swapSlots, useSelected,
  type Farm, type FarmEffect, type Soil, type Stack,
} from './farm';
import type { Checkpoint } from './checkpoint';
import { playFarmSound } from './farm-audio';
import {
  TILE_SIZE, MAP_HEIGHT, MAP_WIDTH, Tile, chest, decorations, door, fences, groundTile, house,
  isBlocked, sameCell, spawn, terrainAt, trees, type Cell,
} from './map';
import tilesUrl from './assets/tiles.png';
import protagonistUrl from './assets/protagonist.png';
import houseUrl from './assets/farmhouse.png';
import oakUrl from './assets/oak.png';
import pineUrl from './assets/pine.png';
import turnipUrl from './assets/turnip.png';
import chestUrl from './assets/shipping-chest.png';
import hoeUrl from './assets/hoe.png';
import canUrl from './assets/watering-can.png';

const frames: Record<Direction, number> = { down: 0, left: 3, right: 6, up: 9 };
const artForSoil = (soil: Soil): Tile => {
  if (!soil.crop) return Tile.Tilled;
  if (isMature(soil)) return Tile.Turnip;
  if (soil.crop.growth > 0) return soil.watered ? Tile.WetSprout : Tile.Sprout;
  return soil.watered ? Tile.WetSeeds : Tile.Seeds;
};

export type FarmMenu = 'world' | 'inventory' | 'shipping' | 'night' | 'reset';
export type FarmView = { farm: Farm; menu: FarmMenu; prompt: string; announcement?: string };
type Lifecycle = {
  initial?: Checkpoint;
  ready: () => void;
  checkpoint: (value: Checkpoint, replacing: boolean) => void;
};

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
  private soilSprites = new Map<string, Phaser.GameObjects.Image>();
  private renderedSoil?: Farm['soil'];
  private effects = new Set<Phaser.GameObjects.GameObject>();

  constructor(
    private controls: Controls,
    private updateView: (view: FarmView) => void,
    private lifecycle: Lifecycle,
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
    this.load.image('hoe', hoeUrl);
    this.load.image('watering-can', canUrl);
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
    this.restore(this.lifecycle.initial ?? { farm: this.farm, cell: spawn, direction: 'down' });
    this.lifecycle.ready();
  }

  update(time: number): void {
    if (this.menu !== 'world') return;
    if (time < this.dawnUntil) {
      this.controls.takeAction();
      return;
    }
    if (time < this.nextMoveAt) return;

    const action = this.controls.takeAction();
    if (action) this.act(action);
    if (this.menu !== 'world' || time < this.nextMoveAt) return;

    const direction = this.controls.takeDirection();
    if (direction) this.move(direction, time);
  }

  requestReset(): void {
    if (this.player && this.menu === 'world') this.openMenu('reset');
  }

  reset(): void {
    if (this.menu !== 'reset') return;
    this.restore({ farm: newFarm(), cell: spawn, direction: 'down' });
    this.saveCheckpoint(true);
  }

  saveCheckpoint(replacing = false): void {
    this.lifecycle.checkpoint({ farm: this.farm, cell: this.cell, direction: this.direction }, replacing);
  }

  private restore(checkpoint: Checkpoint): void {
    this.controls.clear();
    this.farm = checkpoint.farm;
    this.menu = 'world';
    this.cell = checkpoint.cell;
    this.direction = checkpoint.direction;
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
    this.player.setPosition(this.cell[0] * TILE_SIZE + TILE_SIZE / 2, this.feet(this.cell))
      .setDepth(this.feet(this.cell)).setFrame(frames[this.direction]);
    this.refresh();
  }

  toggleInventory(): void {
    if (this.menu === 'world') this.openMenu('inventory');
    else if (this.menu === 'inventory') this.closeMenu();
  }

  closeMenu(): void {
    if (this.menu === 'inventory' || this.menu === 'shipping' || this.menu === 'reset') this.openMenu('world');
  }

  selectInventory(index: number): boolean {
    if (this.menu !== 'world' && this.menu !== 'inventory') return false;
    const updated = selectHotbar(this.farm, index);
    if (updated !== this.farm) {
      this.farm = updated;
      this.refresh();
    }
    return true;
  }

  cycleInventory(direction: 1 | -1): boolean {
    if (this.menu !== 'world') return false;
    const updated = cycleHotbar(this.farm, direction);
    if (updated !== this.farm) {
      this.farm = updated;
      this.refresh();
    }
    return true;
  }

  moveInventory(from: number, to: number): void {
    if (this.menu !== 'inventory') return;
    this.farm = swapSlots(this.farm, from, to);
    this.refresh();
  }

  ship(item: Stack['item'], quantity: number): void {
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
    this.saveCheckpoint();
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

  private act(command: 'a' | 'y'): void {
    const cell = this.ahead();
    if (command === 'a') {
      if (sameCell(cell, door)) {
        this.openMenu('night');
        return;
      }
      if (sameCell(cell, chest)) {
        this.openMenu('shipping');
        return;
      }
    }

    const result = command === 'a' ? harvest(this.farm, cell) : useSelected(this.farm, cell);
    this.farm = result.farm;
    if (result.effect) this.showEffect(result.effect, cell);
    this.refresh(result.message);
  }

  private showEffect(effect: FarmEffect, [column, row]: Cell): void {
    playFarmSound(effect);
    const x = (column + 0.5) * TILE_SIZE;
    const y = (row + 0.5) * TILE_SIZE;
    if (effect === 'harvest') {
      this.fadeEffect(this.add.image(x, y, 'turnip').setDepth(260), 330);
      return;
    }

    if (effect !== 'plant') {
      const isHoe = effect === 'hoe';
      const icon = this.add.image(x, y - 4, isHoe ? 'hoe' : 'watering-can').setDepth(260);
      const [dx] = steps[this.direction];
      icon.setFlipX(dx < 0).setAngle(isHoe ? -40 : 15);
      this.tweens.add({ targets: icon, angle: isHoe ? 25 : 55, duration: 160 });
      this.fadeEffect(icon, 230);
      this.nextMoveAt = this.time.now + 170;
    }

    const color = effect === 'water' || effect === 'refill' ? 0x8de0f0 : 0xffd985;
    for (let i = -1; i <= 1; i += 1) {
      const particle = this.add.rectangle(x + i * 4, y + 2, 2, 2, color).setDepth(260);
      this.fadeEffect(particle, 235 + Math.abs(i) * 40);
    }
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

  private renderSoil(): void {
    if (this.renderedSoil === this.farm.soil) return;
    for (const [key, sprite] of this.soilSprites) {
      if (this.farm.soil[key]) continue;
      sprite.destroy();
      this.soilSprites.delete(key);
    }
    for (const [key, soil] of Object.entries(this.farm.soil)) {
      if (!soil || this.renderedSoil?.[key] === soil) continue;
      const frame = artForSoil(soil);
      const [column, row] = key.split(',').map(Number);
      const sprite = this.soilSprites.get(key) ?? this.addTile([column, row], frame).setDepth(1);
      sprite.setFrame(frame);
      if (soil.watered && !soil.crop) sprite.setTint(0x91a6bf);
      else sprite.clearTint();
      this.soilSprites.set(key, sprite);
    }
    this.renderedSoil = this.farm.soil;
  }

  private refresh(announcement?: string): void {
    this.renderSoil();
    this.marker.clear();

    const cell = this.ahead();
    const [column, row] = cell;
    const use = previewUse(this.farm, cell);
    let interact: string | undefined;
    if (sameCell(cell, door)) interact = 'Dormir';
    else if (sameCell(cell, chest)) interact = 'Abrir baúl de ventas';
    else if (isMature(this.farm.soil[cellKey(cell)])) interact = 'Cosechar';

    if (terrainAt(cell) !== 'outside') {
      const x = column * TILE_SIZE + 1.5;
      const y = row * TILE_SIZE + 1.5;
      this.marker.setDepth(this.feet(cell) + 0.5);
      this.marker.lineStyle(1, interact || use.ok ? 0xffec8d : 0xd4e3c2)
        .strokeRect(x, y, TILE_SIZE - 3, TILE_SIZE - 3);
    }

    const prompt = interact ? 'A · ' + interact : use.ok ? 'Y · ' + use.label : use.message;
    this.updateView({ farm: this.farm, menu: this.menu, prompt, announcement });
  }
}
