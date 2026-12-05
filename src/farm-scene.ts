import Phaser from 'phaser';
import { BALANCE } from './balance';
import { FarmClock, farmLight, formatDate } from './farm-time';
import { advanceLine, castLine, reelLine, type Line } from './fishing';
import { itemArt } from './item-art';
import { resolvePoint, type ToolOrder, type WorldOrder } from './interaction';
import { directionTo, findPath, findShore, neighbors } from './navigation';
import { Controls, steps, type Direction } from './controls';
import {
  cellKey, cycleHotbar, deposit, harvest, isMature, newFarm, selectHotbar, sleep, swapSlots, useSelected,
  ITEMS, type Farm, type FarmEffect, type Soil, type Stack,
} from './farm';
import type { Checkpoint } from './checkpoint';
import { playFarmSound } from './farm-audio';
import {
  TILE_SIZE, MAP_HEIGHT, MAP_WIDTH, Tile, chest, decorations, door, fences, groundTile, house,
  doorstep, isBlocked, obstacleAt, obstacles, perimeter, sameCell, spawn, westExit, type Cell,
} from './map';
import tilesUrl from './assets/tiles.png';
import protagonistUrl from './assets/protagonist.png';
import houseUrl from './assets/farmhouse.png';
import oakUrl from './assets/oak.png';
import pineUrl from './assets/pine.png';
import chestUrl from './assets/shipping-chest.png';
import branchUrl from './assets/branch.png';
import logUrl from './assets/log.png';
import smallRockUrl from './assets/small-rock.png';
import largeRockUrl from './assets/large-rock.png';
import horizontalFenceUrl from './assets/fence-horizontal.png';
import verticalFenceUrl from './assets/fence-vertical.png';
import fencePostUrl from './assets/fence-post.png';

const frames: Record<Direction, number> = { down: 0, left: 3, right: 6, up: 9 };
const artForSoil = (soil: Soil): Tile => {
  if (!soil.crop) return Tile.Tilled;
  if (isMature(soil)) return Tile.Turnip;
  if (soil.crop.growth > 0) return soil.watered ? Tile.WetSprout : Tile.Sprout;
  return soil.watered ? Tile.WetSeeds : Tile.Seeds;
};

export type FarmMenu = 'world' | 'inventory' | 'stats' | 'shipping' | 'sleep' | 'night' | 'reset';
export type FarmView = {
  farm: Farm; menu: FarmMenu; minute: number; activeSlot: number; announcement?: string; forcedSleep: boolean;
};
type Lifecycle = {
  initial?: Checkpoint;
  ready: () => void;
  checkpoint: (value: Checkpoint, replacing: boolean) => void;
};

type NavigableOrder = Exclude<WorldOrder, { kind: 'ignore' | 'reject' }>;
type Destination = { order: NavigableOrder; target: Cell; path: Cell[]; damage: Farm['damage'] };
type Marker = { cell: Cell; style: 'path' | 'confirm' | 'blocked'; until?: number };

export class FarmScene extends Phaser.Scene {
  private farm = newFarm();
  private readonly clock = new FarmClock();
  private started = false;
  private night?: { day: number; forced: boolean };
  private line?: Line;
  private queuedReel?: number;
  private destination?: Destination;
  private confirmation?: { cell: Cell; tool: ToolOrder };
  private followCell?: Cell;
  private activeTool?: ToolOrder;
  private equippedUntil = 0;
  private targetMarker?: Marker;
  private fishingArt!: Phaser.GameObjects.Graphics;
  private shade!: Phaser.GameObjects.Rectangle;
  private obstacleSprites = new Map<string, Phaser.GameObjects.Image>();
  private renderedDamage?: Farm['damage'];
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
    for (const [id, art] of Object.entries(itemArt)) this.load.image(id, art);
    this.load.image('chest', chestUrl);
    this.load.image('branch', branchUrl);
    this.load.image('log', logUrl);
    this.load.image('small-rock', smallRockUrl);
    this.load.image('large-rock', largeRockUrl);
    this.load.image('fence-horizontal', horizontalFenceUrl);
    this.load.image('fence-vertical', verticalFenceUrl);
    this.load.image('fence-post', fencePostUrl);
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

    for (const rail of perimeter) {
      this.add.image(rail.cell[0] * TILE_SIZE, rail.cell[1] * TILE_SIZE, 'fence-' + rail.art)
        .setOrigin(0).setDepth(this.feet(rail.cell));
    }

    for (const object of obstacles) {
      const [column] = object.cell;
      const sprite = this.add.image((column + .5) * TILE_SIZE, this.feet(object.cell) + 2, object.art)
        .setOrigin(.5, 1).setDepth(this.feet(object.cell));
      this.obstacleSprites.set(object.id, sprite);
    }

    this.fishingArt = this.add.graphics().setDepth(270);
    this.shade = this.add.rectangle(0, 0, 1, 1).setOrigin(0).setScrollFactor(0).setDepth(280);
    this.marker = this.add.graphics();
    this.player = this.add.sprite(0, 0, 'protagonist', frames.down).setOrigin(0.5, 1);
    this.frameWorld();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.frameWorld, this);
    const onVisibility = () => this.clock.pause();
    document.addEventListener('visibilitychange', onVisibility);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.frameWorld, this);
      document.removeEventListener('visibilitychange', onVisibility);
    });
    this.restore(this.lifecycle.initial ?? { farm: this.farm, cell: spawn, direction: 'down' });
    this.lifecycle.ready();
  }

  startClock(): void {
    this.started = true;
  }

  update(time: number): void {
    if (!this.started || this.menu !== 'world' || document.hidden) return;
    if (time < this.dawnUntil) {
      this.controls.clear();
      return;
    }

    const minute = this.clock.minute;
    this.clock.update(performance.now());
    this.updateLight();
    if (this.clock.minute >= BALANCE.cutoff) {
      this.beginNight(true);
      return;
    }
    if (this.queuedReel !== undefined) {
      const at = this.queuedReel;
      this.queuedReel = undefined;
      this.reel(at);
      return;
    }
    if (this.line && this.updateLine()) return;
    if (this.activeTool && !this.destination && time >= this.equippedUntil) {
      this.activeTool = undefined;
      this.publishView();
    }
    if (this.targetMarker?.until !== undefined && time >= this.targetMarker.until) {
      this.targetMarker = undefined;
      this.drawMarker();
    }
    if (minute !== this.clock.minute) this.publishView();

    if (time < this.nextMoveAt && !this.line) return;
    const action = this.controls.takeAction();
    if (action) {
      this.clearNavigation();
      this.act(action);
    }
    if (this.menu !== 'world' || time < this.nextMoveAt) return;

    const direction = this.controls.takeDirection();
    if (direction) {
      this.clearNavigation();
      const canceled = this.clearLine();
      this.move(direction, time, canceled ? 'Recogiste el sedal.' : undefined);
    } else if (this.destination && !this.line) {
      this.advanceDestination(time);
    }
  }

  pointerStart(): 'navigate' | 'consumed' | undefined {
    if (!this.started || this.menu !== 'world' || this.time.now < this.dawnUntil) return;
    if (this.line) {
      this.queuedReel ??= this.clock.elapsedAt(performance.now());
      return 'consumed';
    }

    this.controls.clear();
    // A second touch can confirm the same ground action, even during the approach.
    this.clearNavigation(true);
    this.refresh();
    return 'navigate';
  }

  tapWorld(x: number, y: number): void {
    if (this.menu !== 'world' || this.line) return;
    const cell = this.targetAt(x, y);
    let order = resolvePoint(this.farm, cell);
    if (order.kind === 'confirm' && this.confirmation && sameCell(cell, this.confirmation.cell) &&
        order.tool.slot === this.confirmation.tool.slot && order.tool.item === this.confirmation.tool.item) {
      order = { ...order, kind: 'tool' };
    }
    this.clearNavigation();
    if (order.kind === 'ignore') {
      this.refresh();
    } else if (order.kind === 'reject') {
      this.rejectDestination(cell, order.message);
    } else {
      this.requestDestination(order);
    }
  }

  followWorld(point?: { x: number; y: number }): void {
    if (!point || this.menu !== 'world' || this.line) {
      this.cancelNavigation();
      return;
    }
    const cell: Cell = [Math.floor(point.x / TILE_SIZE), Math.floor(point.y / TILE_SIZE)];
    if (this.followCell && sameCell(this.followCell, cell)) return;
    this.clearNavigation();
    this.followCell = cell;
    this.requestDestination({ kind: 'walk', cell });
  }

  cancelNavigation(): boolean {
    const changed = this.clearNavigation();
    if (changed) this.refresh();
    return changed;
  }

  private clearNavigation(keepConfirmation = false): boolean {
    const changed = !!(this.destination || this.targetMarker || this.activeTool || this.confirmation);
    this.destination = undefined;
    this.followCell = undefined;
    this.activeTool = undefined;
    this.targetMarker = keepConfirmation && this.confirmation ? { cell: this.confirmation.cell, style: 'confirm' } : undefined;
    if (!keepConfirmation) this.confirmation = undefined;
    return changed;
  }

  private targetAt(x: number, y: number): Cell {
    const ground: Cell = [Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE)];
    if (sameCell(ground, door) || sameCell(ground, chest)) return ground;

    let top: { cell: Cell; depth: number } | undefined;
    for (const object of obstacles) {
      const sprite = this.obstacleSprites.get(object.id);
      if (!sprite?.visible || (top && sprite.depth < top.depth)) continue;
      const bounds = sprite.getBounds();
      if (!bounds.contains(x, y)) continue;
      const alpha = this.textures.getPixelAlpha(Math.floor(x - bounds.x), Math.floor(y - bounds.y), object.art);
      if (alpha > 0) top = { cell: object.cell, depth: sprite.depth };
    }
    return top?.cell ?? ground;
  }

  private planDestination(order: NavigableOrder): Destination | undefined {
    if (order.kind === 'shore') {
      const purpose = order.tool.item === 'rod' ? 'fishable' : 'refillsWater';
      const shore = findShore(this.cell, order.cell, this.farm.damage, purpose);
      if (shore) return { order, target: shore.cell, path: shore.path, damage: this.farm.damage };
      return;
    }
    const path = findPath(this.cell, order.kind === 'walk' ? [order.cell] : neighbors(order.cell), this.farm.damage);
    if (path) return { order, target: order.cell, path, damage: this.farm.damage };
  }

  private requestDestination(order: NavigableOrder): void {
    const destination = this.planDestination(order);
    if (!destination) {
      this.rejectDestination(order.cell);
      return;
    }
    if (order.kind === 'confirm') this.confirmation = { cell: order.cell, tool: order.tool };
    this.destination = destination;
    this.targetMarker = { cell: destination.target, style: order.kind === 'confirm' ? 'confirm' : 'path' };
    if ('tool' in order && order.tool.automatic) this.activeTool = order.tool;
    this.refresh();
  }

  private rejectDestination(cell: Cell, message = 'Destino inaccesible.'): void {
    this.destination = undefined;
    this.confirmation = undefined;
    this.activeTool = undefined;
    this.targetMarker = { cell, style: 'blocked', until: this.time.now + 700 };
    this.refresh(message);
  }

  private advanceDestination(time: number): void {
    let destination = this.destination!;
    if (destination.damage !== this.farm.damage || (destination.path[0] && isBlocked(destination.path[0], this.farm.damage))) {
      const replanned = this.planDestination(destination.order);
      if (!replanned) {
        this.rejectDestination(destination.order.cell);
        return;
      }
      destination = this.destination = replanned;
      if (this.targetMarker) this.targetMarker.cell = replanned.target;
    }

    const next = destination.path.shift();
    const { order, target } = destination;
    if (next) {
      const direction = directionTo(this.cell, next);
      if (direction) this.move(direction, time);
      else this.rejectDestination(order.cell);
      return;
    }

    if (order.kind === 'walk') {
      this.destination = undefined;
      this.targetMarker = undefined;
      this.refresh(!this.followCell && sameCell(target, westExit.cell) ? 'Camino al pueblo.' : undefined);
      return;
    }

    const direction = directionTo(this.cell, target);
    if (!direction) {
      this.rejectDestination(order.cell);
      return;
    }
    this.direction = direction;
    this.player.setFrame(frames[direction]);
    if (order.kind === 'confirm') {
      this.destination = undefined;
      this.refresh('Toca otra vez para usar ' + ITEMS[order.tool.item].name + '.');
      return;
    }

    if (order.kind === 'interact') {
      this.destination = undefined;
      this.targetMarker = undefined;
      this.interact(target);
      return;
    }

    const { slot, item, obstacleId } = order.tool;
    if (this.farm.inventory[slot]?.item !== item ||
        (obstacleId && obstacleAt(target, this.farm.damage)?.id !== obstacleId)) {
      this.rejectDestination(target, 'La acción ya no está disponible.');
      return;
    }
    const success = this.useTool(target, slot);
    if (success && obstacleId && obstacleAt(target, this.farm.damage)?.id === obstacleId) return;
    this.destination = undefined;
    this.targetMarker = undefined;
    this.equippedUntil = time + (success ? 300 : 0);
    this.drawMarker();
  }

  private updateLight(): void {
    const { color, alpha } = farmLight(this.clock.elapsed);
    this.shade.setFillStyle(color, alpha);
  }

  cancelFishing(): boolean {
    if (this.menu !== 'world' || !this.clearLine()) return false;
    this.refresh('Recogiste el sedal.');
    return true;
  }

  private clearLine(): boolean {
    if (!this.line) return false;
    this.line = undefined;
    this.queuedReel = undefined;
    this.fishingArt.clear();
    return true;
  }

  private updateLine(): boolean {
    const previous = this.line!;
    this.line = advanceLine(previous, this.clock.elapsed);
    if (!this.line) {
      this.controls.takeAction();
      this.fishingArt.clear();
      playFarmSound('escape');
      this.refresh('El pez se escapó.');
      return true;
    }
    this.drawLine(this.line);
    if (this.line !== previous) {
      playFarmSound('bite');
      this.refresh('¡Picó!');
    }
    return false;
  }

  private drawLine(line: Line): void {
    const [column, row] = line.cell;
    const x = (column + .5) * TILE_SIZE;
    const bob = Math.floor(this.clock.elapsed / (line.phase === 'bite' ? 90 : 240)) % 2;
    const y = (row + .5) * TILE_SIZE + bob;
    this.fishingArt.clear().lineStyle(1, 0xf8e7b6, .95);
    this.fishingArt.lineBetween((this.cell[0] + .5) * TILE_SIZE, this.feet(this.cell) - 11, x, y);
    this.fishingArt.fillStyle(0xef846a).fillRect(x - 2, y - 2, 4, 3);
    this.fishingArt.fillStyle(0xffeac0).fillRect(x - 2, y + 1, 4, 2);
    if (line.phase === 'bite') {
      this.fishingArt.lineStyle(1, 0xbff8f4).strokeCircle(x, y, 5 + bob * 2);
      this.fishingArt.fillStyle(0x4e3142).fillRect(x - 3, y - 15, 6, 11);
      this.fishingArt.fillStyle(0xffec8d).fillRect(x - 1, y - 13, 2, 4).fillRect(x - 1, y - 7, 2, 2);
    }
  }

  requestReset(): void {
    if (this.menu === 'stats') this.openMenu('reset');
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
    this.clearNavigation();
    this.clearLine();
    this.clock.reset();
    this.updateLight();
    this.night = undefined;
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
    if (this.menu === 'world' && this.time.now >= this.dawnUntil) this.openMenu('inventory');
    else if (this.menu === 'inventory' || this.menu === 'stats') this.closeMenu();
  }

  changeStartTab(menu: 'inventory' | 'stats'): void {
    if (this.menu === 'inventory' || this.menu === 'stats') this.openMenu(menu);
  }

  closeMenu(): void {
    if (this.menu === 'reset') this.openMenu('stats');
    else if (this.menu !== 'world' && this.menu !== 'night') this.openMenu('world');
  }

  selectInventory(index: number): boolean {
    if (this.menu !== 'world' && this.menu !== 'inventory') return false;
    const canceled = this.clearNavigation();
    this.changeInventory(selectHotbar(this.farm, index), canceled);
    return true;
  }

  cycleInventory(direction: 1 | -1): boolean {
    if (this.menu !== 'world') return false;
    const canceled = this.clearNavigation();
    this.changeInventory(cycleHotbar(this.farm, direction), canceled);
    return true;
  }

  moveInventory(from: number, to: number): void {
    if (this.menu !== 'inventory') return;
    this.changeInventory(swapSlots(this.farm, from, to));
  }

  private changeInventory(updated: Farm, refresh = false): void {
    if (updated === this.farm) {
      if (refresh) this.refresh();
      return;
    }
    const canceled = (updated.selectedSlot !== this.farm.selectedSlot ||
      updated.inventory[updated.selectedSlot]?.item !== 'rod') && this.clearLine();
    this.farm = updated;
    this.refresh(canceled ? 'Recogiste el sedal.' : undefined);
  }

  ship(item: Stack['item'], quantity: number): void {
    if (this.menu !== 'shipping') return;
    const updated = deposit(this.farm, item, quantity);
    if (updated === this.farm) return;
    this.farm = updated;
    this.refresh(quantity === 1 ? 'Depositaste un producto.' : 'Depositaste ' + quantity + ' productos.');
  }

  confirmSleep(): void {
    if (this.menu === 'sleep') this.beginNight(false);
  }

  private beginNight(forced: boolean): void {
    this.clearLine();
    this.night = { day: this.farm.day, forced };
    this.openMenu('night');
  }

  wakeUp(): void {
    if (this.menu !== 'night' || !this.night) return;
    const { day, forced } = this.night;
    const previousCoins = this.farm.coins;
    this.farm = sleep(this.farm, day);
    this.night = undefined;
    this.clock.reset();
    this.updateLight();
    this.tweens.killTweensOf(this.player);
    if (forced) {
      this.cell = doorstep;
      this.direction = 'down';
    }
    this.player.setPosition((this.cell[0] + .5) * TILE_SIZE, this.feet(this.cell))
      .setDepth(this.feet(this.cell)).setFrame(frames[this.direction]);
    this.saveCheckpoint();
    this.nextMoveAt = 0;
    this.dawnUntil = this.time.now + 280;
    this.cameras.main.fadeIn(280, 24, 46, 57);
    const received = this.farm.coins - previousCoins;
    const date = formatDate(this.farm.day) + '.';
    this.openMenu('world', received ? date + ' Recibiste ' + received + ' monedas.' : date);
  }

  private openMenu(menu: FarmMenu, announcement?: string): void {
    this.clearNavigation();
    this.queuedReel = undefined;
    this.menu = menu;
    this.clock.pause();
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
    this.shade.setDisplaySize(width, height);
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

  private move(direction: Direction, time: number, announcement?: string): void {
    this.direction = direction;
    const next = this.ahead();
    this.nextMoveAt = time + 138;

    if (isBlocked(next, this.farm.damage)) {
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

    this.refresh(announcement);
  }

  private act(command: 'a' | 'y'): void {
    if (this.line) {
      if (command === 'y') this.reel(this.clock.elapsed);
      return;
    }
    const cell = this.ahead();
    if (command === 'a') this.interact(cell);
    else this.useTool(cell);
  }

  private interact(cell: Cell): void {
    if (this.atWestExit()) this.refresh('Camino al pueblo.');
    else if (sameCell(cell, door)) this.openMenu('sleep');
    else if (sameCell(cell, chest)) this.openMenu('shipping');
    else {
      const result = harvest(this.farm, cell);
      this.farm = result.farm;
      if (result.effect) this.showEffect(result.effect, cell);
      this.refresh(result.message);
    }
  }

  private useTool(cell: Cell, slot?: number): boolean {
    const result = useSelected(this.farm, cell, slot);
    this.farm = result.farm;
    if (result.effect === 'cast') this.line = castLine(cell, this.clock.elapsed);
    if (result.effect) this.showEffect(result.effect, cell);
    this.refresh(result.message);
    return result.effect !== undefined;
  }

  private reel(at: number): void {
    if (!this.line) return;
    const { cell: [column, row] } = this.line;
    const line = advanceLine(this.line, at);
    const result = line ? reelLine(this.farm, line, at) : { farm: this.farm, message: 'El pez se escapó.' };
    this.clearLine();
    this.farm = result.farm;
    playFarmSound(result.fish ? 'catch' : 'escape');
    if (result.fish) {
      this.fadeEffect(this.add.image((column + .5) * TILE_SIZE, (row + .5) * TILE_SIZE, result.fish)
        .setDepth(272), 470);
    }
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

    const water = effect === 'water' || effect === 'refill';
    if (effect !== 'plant') {
      const art = water ? 'watering-can' : effect === 'cast' ? 'rod' : effect;
      const icon = this.add.image(x, y - 4, art).setDepth(260);
      const [dx] = steps[this.direction];
      icon.setFlipX(dx < 0).setAngle(water ? 15 : -40);
      this.tweens.add({ targets: icon, angle: water ? 55 : 25, duration: 160 });
      this.fadeEffect(icon, 230);
      this.nextMoveAt = this.time.now + 170;
    }

    const color = water || effect === 'cast' ? 0x8de0f0 : effect === 'hammer' ? 0xc4d0c4 : 0xffd985;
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

  private atWestExit(): boolean {
    return this.direction === westExit.direction && sameCell(this.cell, westExit.cell);
  }

  private renderObstacles(): void {
    if (this.renderedDamage === this.farm.damage) return;
    for (const object of obstacles) {
      const damage = this.farm.damage[object.id] ?? 0;
      this.obstacleSprites.get(object.id)?.setVisible(damage < BALANCE.obstacles[object.kind].hits);
    }
    this.renderedDamage = this.farm.damage;
  }

  private publishView(announcement?: string): void {
    this.updateView({
      farm: this.farm, menu: this.menu, minute: this.clock.minute,
      activeSlot: this.activeTool?.slot ?? this.farm.selectedSlot, announcement,
      forcedSleep: this.night?.forced ?? false,
    });
  }

  private drawMarker(): void {
    this.marker.clear();
    if (!this.targetMarker || this.line) return;
    const { cell: [column, row], style } = this.targetMarker;
    const x = column * TILE_SIZE + 2;
    const y = row * TILE_SIZE + 2;
    const size = TILE_SIZE - 4;
    const color = style === 'blocked' ? 0xff8479 : style === 'confirm' ? 0xffdc91 : 0xe6edc3;
    this.marker.setDepth(269).lineStyle(1, color, .93).strokeRect(x, y, size, size);
    if (style === 'blocked') {
      this.marker.lineBetween(x + 3, y + 3, x + size - 3, y + size - 3);
      this.marker.lineBetween(x + size - 3, y + 3, x + 3, y + size - 3);
    } else if (style === 'confirm') {
      this.marker.fillStyle(color).fillRect(x + 4, y + size - 3, 4, 1);
    }
  }

  private refresh(announcement?: string): void {
    this.renderSoil();
    this.renderObstacles();
    this.drawMarker();
    this.publishView(announcement);
  }
}
