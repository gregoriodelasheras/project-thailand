import Phaser from 'phaser';
import { BALANCE } from './balance';
import { purchase } from './commerce';
import { villageArt } from './village-art';
import {
  coop, coopCapacity, fountain, isShop, noticeBoard, shopApproach, shopDoor, shopFurniture, shopIds, shopIsOpen, shops, townTrees, villagerCell,
  type ShopId,
} from './village';
import { FarmClock, farmLight, formatDate, formatHour } from './farm-time';
import { advanceLine, castLine, reelLine, type Line } from './fishing';
import { farmCameraScroll } from './farm-viewport';
import { itemArt } from './item-art';
import { resolvePoint, type ToolOrder, type WorldOrder } from './interaction';
import { directionTo, findPath, findShore, neighbors } from './navigation';
import { Controls, steps, type Direction } from './controls';
import {
  careForHen, cellKey, consumeFood, cycleHotbar, deposit, harvest, isMature, newFarm, selectHotbar, sleep, swapSlots, useSelected,
  ITEMS, type Farm, type FarmEffect, type Soil, type Stack,
} from './farm';
import type { Checkpoint } from './checkpoint';
import { playFarmSound } from './farm-audio';
import {
  TILE_SIZE, Tile, bedside, chest, furnishings, house, inMap,
  henIndexAt, isBed, isBlocked, mapFrame, maps, obstacleAt, obstacles, portalAt, sameCell, spawn, tileAt,
  type Cell, type Location, type MapId, type Portal,
} from './map';
import tilesUrl from './assets/tiles.png';
import protagonistUrl from './assets/protagonist.png';
import houseUrl from './assets/farmhouse.png';
import layoutUrl from './assets/farm-layout.png';
import cabinUrl from './assets/cabin-room.png';
import bedUrl from './assets/cabin-bed.png';
import hearthUrl from './assets/cabin-hearth.png';
import kitchenUrl from './assets/cabin-kitchen.png';
import tableUrl from './assets/cabin-table.png';
import chairLeftUrl from './assets/cabin-chair-left.png';
import chairRightUrl from './assets/cabin-chair-right.png';
import oakUrl from './assets/oak.png';
import pineUrl from './assets/pine.png';
import chestUrl from './assets/shipping-chest.png';
import branchUrl from './assets/branch.png';
import logUrl from './assets/log.png';
import smallRockUrl from './assets/small-rock.png';
import largeRockUrl from './assets/large-rock.png';
import horizontalFenceUrl from './assets/fence-horizontal.png';
import verticalFenceUrl from './assets/fence-vertical.png';
import fenceJointsUrl from './assets/fence-joints.png';

const frames: Record<Direction, number> = { down: 0, left: 3, right: 6, up: 9 };
const artForSoil = (soil: Soil): Tile => {
  if (!soil.crop) return Tile.Tilled;
  if (isMature(soil)) return Tile.Turnip;
  if (soil.crop.growth > 0) return soil.watered ? Tile.WetSprout : Tile.Sprout;
  return soil.watered ? Tile.WetSeeds : Tile.Seeds;
};

export type FarmMenu = 'world' | 'inventory' | 'stats' | 'shipping' | 'sleep' | 'night' | 'exit' | 'visit';
export type Visit = { kind: 'shop'; shop: ShopId } | { kind: 'board' } | { kind: 'hen'; index: number };
export type FarmView = {
  map: MapId; transitioning: boolean; farm: Farm; menu: FarmMenu; minute: number; activeSlot: number; announcement?: string; forcedSleep: boolean; visit?: Visit;
};
type Lifecycle = {
  ready: () => void;
  checkpoint: (value: Checkpoint) => void;
};

type NavigableOrder = Exclude<WorldOrder, { kind: 'ignore' | 'reject' }>;
type Destination = { order: NavigableOrder; target: Cell; path: Cell[]; damage: Farm['damage'] };
type Marker = { cell: Cell; style: 'path' | 'confirm' | 'blocked'; until?: number };
const fenceJointFrames = { 'corner-down': 0, 'corner-up': 1, 'end-down': 2, 'end-up': 3, 'end-left': 4 };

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
  private visit?: Visit;
  private confirmedPurchase = 0;
  private actors: { cell: Cell; sprite: Phaser.GameObjects.Image }[] = [];
  private doors = new Map<ShopId, Phaser.GameObjects.Graphics>();
  private exitFrom: 'inventory' | 'stats' = 'inventory';
  private map: MapId = spawn.map;
  private cell: Cell = spawn.cell;
  private direction: Direction = spawn.direction;
  private transitioning = false;
  private mapObjects: Phaser.GameObjects.GameObject[] = [];
  private rippleTiles: Phaser.GameObjects.Image[] = [];
  private nextMoveAt = 0;
  private dawnUntil = 0;
  private foot = 1;
  private player!: Phaser.GameObjects.Sprite;
  private marker!: Phaser.GameObjects.Graphics;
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
    this.load.spritesheet('layout', layoutUrl, { frameWidth: TILE_SIZE, frameHeight: TILE_SIZE });
    this.load.image('cabin', cabinUrl);
    this.load.image('bed', bedUrl);
    this.load.image('hearth', hearthUrl);
    this.load.image('kitchen', kitchenUrl);
    this.load.image('table', tableUrl);
    this.load.image('chair-left', chairLeftUrl);
    this.load.image('chair-right', chairRightUrl);
    this.load.image('oak', oakUrl);
    this.load.image('pine', pineUrl);
    for (const [id, art] of Object.entries({ ...villageArt, ...itemArt })) this.load.image(id, art);
    this.load.image('chest', chestUrl);
    this.load.image('branch', branchUrl);
    this.load.image('log', logUrl);
    this.load.image('small-rock', smallRockUrl);
    this.load.image('large-rock', largeRockUrl);
    this.load.image('fence-horizontal', horizontalFenceUrl);
    this.load.image('fence-vertical', verticalFenceUrl);
    this.load.spritesheet('fence-joints', fenceJointsUrl, { frameWidth: TILE_SIZE, frameHeight: TILE_SIZE });
  }

  create(): void {
    this.fishingArt = this.add.graphics().setDepth(270);
    this.shade = this.add.rectangle(0, 0, 1, 1).setOrigin(0).setScrollFactor(0).setDepth(280);
    this.marker = this.add.graphics();
    this.player = this.add.sprite(0, 0, 'protagonist', frames.down).setOrigin(0.5, 1);

    let showRipples = true;
    this.time.addEvent({
      delay: 940,
      loop: true,
      callback: () => {
        showRipples = !showRipples;
        for (const tile of this.rippleTiles) tile.setFrame(showRipples ? Tile.Ripples : Tile.Water);
      },
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, this.frameWorld, this);
    const onVisibility = () => this.clock.pause();
    document.addEventListener('visibilitychange', onVisibility);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.frameWorld, this);
      document.removeEventListener('visibilitychange', onVisibility);
    });
    this.lifecycle.ready();
  }

  private renderMap(): void {
    for (const object of this.mapObjects) object.destroy();
    for (const sprite of this.soilSprites.values()) sprite.destroy();
    this.mapObjects = [];
    this.rippleTiles = [];
    this.soilSprites.clear();
    this.obstacleSprites.clear();
    this.actors = [];
    this.doors.clear();
    this.renderedSoil = undefined;
    this.renderedDamage = undefined;

    if (this.map === 'cabin') {
      this.mapObjects.push(this.add.image(0, 0, 'cabin').setOrigin(0));
      for (const furniture of furnishings) {
        const [column, row] = furniture.cell;
        const depth = Math.max(...furniture.tiles.map((tile) => this.feet(tile)));
        this.mapObjects.push(this.add.image(column * TILE_SIZE, row * TILE_SIZE, furniture.art)
          .setOrigin(0).setDepth(depth));
      }
    } else if (this.map === 'farm' || this.map === 'town') {
      this.renderGround(this.map);
      if (this.map === 'farm') this.renderFarmObjects();
      else this.renderTown();
    } else {
      this.renderVillageRoom(this.map);
    }
  }

  private renderGround(map: 'farm' | 'town'): void {
    const { left, top, width, height } = maps[map];
    for (let row = top; row < top + height; row++) {
      for (let column = left; column < left + width; column++) {
        const cell: Cell = [column, row];
        const { ground, flipGround, decoration, fence } = tileAt(cell, this.farm.damage, map, this.farm);
        if (ground !== undefined) {
          const image = this.addTile(cell, ground).setFlipX(!!flipGround);
          this.mapObjects.push(image);
          if (ground === Tile.Ripples) this.rippleTiles.push(image);
        }
        if (decoration !== undefined) {
          this.mapObjects.push(this.addTile(cell, decoration).setDepth(this.feet(cell) - 2));
        }
        if (fence) {
          const straight = fence === 'horizontal' || fence === 'vertical';
          const texture = straight ? 'fence-' + fence : 'fence-joints';
          const right = fence === 'corner-down-right' || fence === 'corner-up-right';
          const frame = straight ? undefined : fenceJointFrames[
            fence === 'corner-down-right' ? 'corner-down' : fence === 'corner-up-right' ? 'corner-up' : fence];
          this.mapObjects.push(this.add.image(column * TILE_SIZE, row * TILE_SIZE, texture, frame)
            .setOrigin(0).setFlipX(right).setDepth(Math.max(1, this.feet(cell))));
        }
      }
    }
  }

  private renderFarmObjects(): void {
    if (this.farm.coopLevel) {
      this.renderProp('facade-coop', coop.origin, this.feet(coop.door));
    }
    this.mapObjects.push(
      this.add.image(house[0] * TILE_SIZE, house[1] * TILE_SIZE, 'house')
        .setOrigin(0).setDepth(this.feet([house[0], house[1] + 3])),
      this.add.image(chest[0] * TILE_SIZE, chest[1] * TILE_SIZE, 'chest')
        .setOrigin(0).setDepth(this.feet(chest) - 1),
    );

    for (const object of obstacles) {
      const [column] = object.cell;
      const sprite = this.add.image((column + .5) * TILE_SIZE, this.feet(object.cell) + 2, object.art)
        .setOrigin(.5, 1).setDepth(this.feet(object.cell));
      this.obstacleSprites.set(object.id, sprite);
      this.mapObjects.push(sprite);
    }
  }

  private renderProp(art: string, cell: Cell, depth = this.feet(cell)): void {
    this.mapObjects.push(this.add.image(cell[0] * TILE_SIZE, cell[1] * TILE_SIZE, art).setOrigin(0).setDepth(depth));
  }

  private renderTown(): void {
    this.renderProp('fountain', fountain, this.feet([fountain[0], fountain[1] + 1]));
    for (const cell of townTrees) {
      this.mapObjects.push(this.add.image((cell[0] + .5) * TILE_SIZE, this.feet(cell), 'oak')
        .setOrigin(.5, 1).setDepth(this.feet(cell)));
    }
    for (const id of shopIds) {
      this.renderProp('facade-' + id, shops[id].origin, this.feet(shopDoor(id)));
      const graphic = this.add.graphics().setDepth(this.feet(shopDoor(id)) + .1);
      this.doors.set(id, graphic);
      this.mapObjects.push(graphic);
    }
    this.renderTownDoors();
  }

  private renderTownDoors(): void {
    for (const [id, graphic] of this.doors) {
      const [column, row] = shopDoor(id);
      const x = column * TILE_SIZE, y = row * TILE_SIZE;
      graphic.clear();
      if (shopIsOpen(id, this.clock.minute)) {
        graphic.fillStyle(0x49362f).fillRect(x + 4, y + 2, 9, 12);
        graphic.fillStyle(0xf3c987).fillRect(x + 5, y + 12, 7, 2);
      } else {
        graphic.fillStyle(0x654437).fillRect(x + 2, y + 6, 13, 3);
        graphic.fillStyle(0xcc9564).fillRect(x + 3, y + 6, 11, 1);
      }
    }
  }

  private renderVillageRoom(map: ShopId | 'coop'): void {
    this.renderProp('room-' + map, [0, 0], 0);
    const existing = { 'cabin-kitchen': 'kitchen', 'cabin-hearth': 'hearth', 'cabin-table': 'table',
      'cabin-chair-left': 'chair-left', 'cabin-chair-right': 'chair-right' };
    const props = map === 'coop' ? coop.furnishings : shopFurniture(map);
    for (const { art, cell } of props) this.renderProp(existing[art as keyof typeof existing] ?? art, cell);
    if (map === 'coop') {
      for (const [index, cell] of coop.nests.slice(0, coopCapacity(this.farm)).entries()) {
        this.renderProp('nest', cell, this.feet(cell) - 3);
        if (index < (this.farm.hens?.length ?? 0)) this.renderActor('chicken', cell);
      }
    } else {
      this.renderActor('npc-' + map, villagerCell(map));
    }
  }

  private renderActor(art: string, cell: Cell): void {
    const sprite = this.add.image((cell[0] + .5) * TILE_SIZE, this.feet(cell), art)
      .setOrigin(.5, 1).setDepth(this.feet(cell));
    this.actors.push({ cell, sprite });
    this.mapObjects.push(sprite);
  }

  startClock(): void {
    this.started = true;
  }

  update(time: number): void {
    if (!this.started || this.transitioning || this.menu !== 'world' || document.hidden) return;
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
    if (isShop(this.map) && !shopIsOpen(this.map, this.clock.minute)) {
      const shop = this.map;
      this.enterPortal({ map: 'town', cell: shopApproach(shop), direction: 'down' },
        shops[shop].npc + ': Cerramos por hoy. ¡Hasta mañana!');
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
    if (minute !== this.clock.minute) {
      this.renderTownDoors();
      this.publishView();
    }

    if (time < this.nextMoveAt && !this.line) return;
    const action = this.controls.takeAction();
    if (action) {
      this.clearNavigation();
      this.act(action);
    }
    if (this.transitioning || this.menu !== 'world' || time < this.nextMoveAt) return;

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
    if (!this.started || this.transitioning || this.menu !== 'world' || this.time.now < this.dawnUntil) return;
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
    if (this.transitioning || this.menu !== 'world' || this.line) return;
    const cell = this.targetAt(x, y);
    let order = resolvePoint(this.farm, cell, this.map);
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
    if (!point || this.transitioning || this.menu !== 'world' || this.line) {
      this.cancelNavigation();
      return;
    }
    const cell: Cell = [Math.floor(point.x / TILE_SIZE), Math.floor(point.y / TILE_SIZE)];
    if (this.followCell && sameCell(this.followCell, cell)) return;
    this.clearNavigation();
    if (!inMap(cell, this.map)) {
      this.refresh();
      return;
    }
    this.followCell = cell;
    this.requestDestination({ kind: portalAt(this.map, cell, this.farm) ? 'interact' : 'walk', cell });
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
    if (portalAt(this.map, ground, this.farm) || !inMap(ground, this.map)) return ground;
    if (this.map !== 'farm') {
      const actor = this.actors.find(({ sprite }) => sprite.getBounds().contains(x, y));
      return actor?.cell ?? ground;
    }
    if (sameCell(ground, chest)) return ground;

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
      const shore = findShore(this.cell, order.cell, this.farm.damage, purpose, this.map, this.farm);
      if (shore) return { order, target: shore.cell, path: shore.path, damage: this.farm.damage };
      return;
    }
    const portal = portalAt(this.map, order.cell, this.farm);
    const goals = portal ? [portal.approach] : order.kind === 'walk' ? [order.cell] : neighbors(order.cell);
    const path = findPath(this.cell, goals, this.farm.damage, this.map, this.farm);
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
    if (destination.damage !== this.farm.damage || (destination.path[0] && isBlocked(destination.path[0], this.farm.damage, this.map, this.farm))) {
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
      this.refresh();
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
    const { color, alpha } = this.isOutdoors() ? farmLight(this.clock.elapsed) : { color: 0xffc786, alpha: .09 };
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

  requestExit(): void {
    if (this.menu !== 'inventory' && this.menu !== 'stats') return;
    this.exitFrom = this.menu;
    this.openMenu('exit');
  }

  endSession(): boolean {
    if (this.menu !== 'exit') return false;
    this.started = false;
    this.clock.pause();
    this.controls.clear();
    this.clearNavigation();
    this.clearLine();
    return true;
  }

  saveCheckpoint(): void {
    this.lifecycle.checkpoint({ farm: this.farm, map: this.map, cell: this.cell, direction: this.direction });
  }

  beginSession(checkpoint: Checkpoint = { ...spawn, farm: newFarm() }): void {
    this.clock.reset();
    this.night = undefined;
    this.visit = undefined;
    this.farm = checkpoint.farm;
    this.menu = 'world';
    this.transitioning = false;
    this.dawnUntil = 0;
    this.cameras.main.resetFX();
    this.placeAt(checkpoint, true);
  }

  private placeAt(location: Location, rebuild = false): void {
    this.controls.clear();
    this.clearNavigation();
    this.clearLine();
    this.nextMoveAt = 0;
    this.foot = 1;
    this.tweens.killTweensOf(this.player);
    for (const effect of this.effects) {
      this.tweens.killTweensOf(effect);
      effect.destroy();
    }
    this.effects.clear();

    this.cell = location.cell;
    this.direction = location.direction;
    const changeMap = rebuild || this.map !== location.map || this.mapObjects.length === 0;
    this.map = location.map;
    if (changeMap) this.renderMap();
    this.player.setPosition((this.cell[0] + .5) * TILE_SIZE, this.feet(this.cell))
      .setDepth(this.feet(this.cell)).setFrame(frames[this.direction]);
    this.frameWorld();
    this.updateLight();
    this.refresh();
  }

  private enterPortal(location: Location, announcement?: string): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.clock.pause();
    this.controls.clear();
    this.clearNavigation();
    this.clearLine();
    this.drawMarker();
    this.publishView();
    const camera = this.cameras.main;
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.placeAt(location);
      camera.once(Phaser.Cameras.Scene2D.Events.FADE_IN_COMPLETE, () => {
        this.controls.clear();
        this.transitioning = false;
        this.clock.pause();
        this.publishView(announcement);
      });
      camera.fadeIn(150, 28, 30, 29);
    });
    camera.fadeOut(130, 28, 30, 29);
  }

  buy(shop: ShopId, id: string, count: number, token: number): string {
    if (this.menu !== 'visit' || this.visit?.kind !== 'shop' || this.visit.shop !== shop || this.map !== shop ||
      token <= this.confirmedPurchase) return 'La confirmación ya no está disponible.';
    this.confirmedPurchase = token;
    const result = purchase(this.farm, shop, id, count, this.clock.minute);
    this.farm = result.farm;
    this.refresh();
    return result.message;
  }

  tendHen(action: 'feed' | 'collect'): string {
    if (this.map !== 'coop' || this.menu !== 'visit' || this.visit?.kind !== 'hen') return 'La gallina no está disponible.';
    const result = careForHen(this.farm, this.visit.index, action);
    this.farm = result.farm;
    this.refresh();
    return result.message;
  }

  eat(index: number): void {
    if (this.menu !== 'inventory') return;
    const result = consumeFood(this.farm, index);
    this.farm = result.farm;
    this.refresh(result.message);
  }

  toggleInventory(): void {
    if (!this.transitioning && this.menu === 'world' && this.time.now >= this.dawnUntil) this.openMenu('inventory');
    else if (this.menu === 'inventory' || this.menu === 'stats') this.closeMenu();
  }

  changeStartTab(menu: 'inventory' | 'stats'): void {
    if (this.menu === 'inventory' || this.menu === 'stats') this.openMenu(menu);
  }

  closeMenu(): void {
    if (this.menu === 'exit') this.openMenu(this.exitFrom);
    else if (this.menu !== 'world' && this.menu !== 'night') this.openMenu('world');
  }

  selectInventory(index: number): boolean {
    if (this.transitioning || (this.menu !== 'world' && this.menu !== 'inventory')) return false;
    const canceled = this.clearNavigation();
    this.changeInventory(selectHotbar(this.farm, index), canceled);
    return true;
  }

  cycleInventory(direction: 1 | -1): boolean {
    if (this.transitioning || this.menu !== 'world') return false;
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
    const { day } = this.night;
    const previousCoins = this.farm.coins;
    this.farm = sleep(this.farm, day);
    this.night = undefined;
    this.clock.reset();
    this.placeAt(bedside);
    this.saveCheckpoint();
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
    if (menu !== 'visit') this.visit = undefined;
    this.clock.pause();
    this.controls.clear();
    this.refresh(announcement);
  }

  private feet([, row]: Cell): number {
    return (row + 1) * TILE_SIZE - 2;
  }

  private addTile([column, row]: Cell, tile: Tile): Phaser.GameObjects.Image {
    if (tile === Tile.Plaza) return this.add.image(column * TILE_SIZE, row * TILE_SIZE, 'plaza-ground').setOrigin(0);
    const layout = tile >= Tile.Field;
    return this.add.image(column * TILE_SIZE, row * TILE_SIZE, layout ? 'layout' : 'tiles',
      layout ? tile - Tile.Field : tile).setOrigin(0);
  }

  private frameWorld(): void {
    const { width, height } = this.scale.gameSize;
    this.shade.setDisplaySize(width, height);
    this.cameras.main.setBackgroundColor(this.isOutdoors() ? '#81a758' : '#242c2c');
    if (this.map !== 'cabin') {
      this.followPlayer();
    } else {
      const { centerX, centerY } = mapFrame('cabin');
      this.cameras.main.centerOn(centerX * TILE_SIZE, centerY * TILE_SIZE);
    }
  }

  private isOutdoors(): boolean { return this.map === 'farm' || this.map === 'town'; }

  private followPlayer(): void {
    const { width, height } = this.scale.gameSize;
    const { x, y } = farmCameraScroll(width, height, this.player.x, this.player.y - 12, this.map);
    this.cameras.main.setScroll(x, y);
  }

  private ahead(): Cell {
    const [dx, dy] = steps[this.direction];
    return [this.cell[0] + dx, this.cell[1] + dy];
  }

  private move(direction: Direction, time: number, announcement?: string): void {
    this.direction = direction;
    const next = this.ahead();
    this.nextMoveAt = time + 138;

    const portal = portalAt(this.map, next, this.farm);
    if (portal && sameCell(this.cell, portal.approach)) {
      this.player.setFrame(frames[direction]);
      this.tryPortal(portal);
      return;
    }

    if (isBlocked(next, this.farm.damage, this.map, this.farm)) {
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
        onUpdate: () => {
          this.player.setDepth(this.player.y);
          if (this.map !== 'cabin') this.followPlayer();
        },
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

  private tryPortal(portal: Portal): void {
    if (portal.shop && !shopIsOpen(portal.shop, this.clock.minute)) {
      const [start, end] = shops[portal.shop].hours;
      this.refresh('Cerrado · ' + formatHour(start * 60) + '–' + formatHour(end * 60) + '.');
      return;
    }
    this.enterPortal(portal.arrival);
  }

  private interact(cell: Cell): void {
    if (!inMap(cell, this.map)) return;
    const portal = portalAt(this.map, cell, this.farm);
    if (portal && sameCell(this.cell, portal.approach)) this.tryPortal(portal);
    else if (this.map === 'cabin' && isBed(cell)) this.openMenu('sleep');
    else if (this.map === 'farm' && sameCell(cell, chest)) this.openMenu('shipping');
    else if (this.map === 'hall' && sameCell(cell, noticeBoard)) {
      this.visit = { kind: 'board' };
      this.openMenu('visit');
    } else if (isShop(this.map) && sameCell(cell, villagerCell(this.map))) {
      this.visit = { kind: 'shop', shop: this.map };
      this.openMenu('visit');
    } else if (this.map === 'coop') {
      const index = henIndexAt(cell, this.farm);
      if (index !== -1) {
        this.visit = { kind: 'hen', index };
        this.openMenu('visit');
      }
    } else if (this.map === 'farm') {
      const result = harvest(this.farm, cell, this.map);
      this.farm = result.farm;
      if (result.effect) this.showEffect(result.effect, cell, result.harvestItem);
      this.refresh(result.message);
    }
  }

  private useTool(cell: Cell, slot?: number): boolean {
    const result = useSelected(this.farm, cell, slot, this.map);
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

  private showEffect(effect: FarmEffect, [column, row]: Cell, harvestItem = 'turnip'): void {
    playFarmSound(effect);
    const x = (column + 0.5) * TILE_SIZE;
    const y = (row + 0.5) * TILE_SIZE;
    if (effect === 'harvest') {
      this.fadeEffect(this.add.image(x, y, harvestItem).setDepth(260), 330);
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
    if (this.map !== 'farm' || this.renderedSoil === this.farm.soil) return;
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
      const crop = soil.crop?.kind;
      if (crop && crop !== 'turnip' && isMature(soil)) sprite.setTexture('soil-' + crop);
      else sprite.setTexture('tiles', frame);
      if (soil.watered && !soil.crop) sprite.setTint(0x91a6bf);
      else sprite.clearTint();
      this.soilSprites.set(key, sprite);
    }
    this.renderedSoil = this.farm.soil;
  }

  private renderObstacles(): void {
    if (this.map !== 'farm' || this.renderedDamage === this.farm.damage) return;
    for (const object of obstacles) {
      this.obstacleSprites.get(object.id)?.setVisible(obstacleAt(object.cell, this.farm.damage) === object);
    }
    this.renderedDamage = this.farm.damage;
  }

  private publishView(announcement?: string): void {
    this.updateView({
      map: this.map, transitioning: this.transitioning, farm: this.farm, menu: this.menu, minute: this.clock.minute,
      activeSlot: this.activeTool?.slot ?? this.farm.selectedSlot, announcement,
      forcedSleep: this.night?.forced ?? false, visit: this.visit,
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
