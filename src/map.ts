import { BALANCE } from './balance.ts';
import type { Direction } from './controls.ts';

export const TILE_SIZE = 16;
export const MAP_WIDTH = 34;
export const MAP_HEIGHT = 15;
const FARM_LEFT = -7;

export type Cell = readonly [column: number, row: number];
export type MapId = 'farm' | 'cabin';
export type Location = { map: MapId; cell: Cell; direction: Direction };
export type Portal = { cell: Cell; approach: Cell; arrival: Location };

export enum Tile {
  Grass, GrassTuft, GrassFlowers, GrassFleck,
  Path, PathEdge, Fallow, Tilled,
  Seeds, WetSeeds, Sprout, WetSprout,
  Turnip, Water, Ripples, Bank,
  Reeds, Fence, FencePost, Stone,
  Shrub, PathVertical, PathHorizontal, Flowers,
  BankReeds, PathFoot,
  Field, FieldFleck, DockBank, Dock, DockEnd,
}

type MapBounds = { left: number; top: number; width: number; height: number; label: string };
export const maps = {
  farm: { left: FARM_LEFT - 1, top: -1, width: MAP_WIDTH + 1, height: MAP_HEIGHT + 2, label: 'Mapa de la granja' },
  cabin: { left: 0, top: 0, width: 10, height: 8, label: 'Interior de la cabaña' },
} satisfies Record<MapId, MapBounds>;

// Retain the original on-screen scale as the farm grows horizontally.
export function mapFrame(map: MapId) {
  const width = map === 'farm' ? 20 : maps.cabin.width;
  const height = map === 'farm' ? MAP_HEIGHT : maps.cabin.height;
  return { width: width + 2, height: height + 2, centerX: width / 2, centerY: height / 2 };
}

export const doorstep: Cell = [8, 7];
export const door: Cell = [8, 6];
export const spawn = { map: 'farm', cell: doorstep, direction: 'up' } satisfies Location;
export const bedside = { map: 'cabin', cell: [2, 2], direction: 'down' } as const satisfies Location;
export const westExit = { cell: [maps.farm.left, doorstep[1]] as Cell, direction: 'left', target: 'town' } as const;
export const chest: Cell = [5, 6];
export const waterStarts = [23, 23, 24, 24, 24, 25, 25, 24, 24, 23, 23, 24, 24, 23, 23];
export const house: Cell = [6, 3];
export const field = { left: 7, right: 14, top: 9, bottom: 12 };
export const fieldCells: Cell[] = Array.from({ length: field.bottom - field.top + 1 }, (_, row) =>
  Array.from({ length: field.right - field.left + 1 }, (_, column): Cell => [field.left + column, field.top + row])).flat();

const cabinEntrance: Cell = [5, 6];
const cabinDoor: Cell = [5, 7];
const portals: Record<MapId, readonly Portal[]> = {
  farm: [{ cell: door, approach: doorstep, arrival: { map: 'cabin', cell: cabinEntrance, direction: 'up' } }],
  cabin: [{ cell: cabinDoor, approach: cabinEntrance, arrival: { map: 'farm', cell: doorstep, direction: 'down' } }],
};

export function portalAt(map: MapId, cell: Cell): Portal | undefined {
  return portals[map].find((portal) => sameCell(cell, portal.cell));
}

export const furnishings: { art: string; cell: Cell; tiles: readonly Cell[] }[] = [
  { art: 'bed', cell: [1, 1], tiles: [[1, 1], [1, 2]] },
  { art: 'kitchen', cell: [6, 1], tiles: [[6, 1], [7, 1]] },
  { art: 'hearth', cell: [8, 1], tiles: [[8, 1]] },
  { art: 'table', cell: [5, 3], tiles: [[5, 3]] },
  { art: 'chair-left', cell: [4, 3], tiles: [[4, 3]] },
  { art: 'chair-right', cell: [6, 3], tiles: [[6, 3]] },
];

export function isBed(cell: Cell): boolean {
  return furnishings[0].tiles.some((tile) => sameCell(cell, tile));
}

const dock: Cell[] = [[22, 10], [23, 10], [24, 10]];

const trees: { cell: Cell; kind: 'oak' | 'pine'; id?: string }[] = [
  { cell: [1, 3], kind: 'oak' },
  { cell: [8, 2], kind: 'pine' },
  { cell: [12, 2], kind: 'oak' },
  { cell: [20, 4], kind: 'oak', id: 'tree@15,3' },
  { cell: [1, 10], kind: 'pine', id: 'tree@1,8' },
  { cell: [2, 11], kind: 'oak' },
  { cell: [-5, 11], kind: 'oak', id: 'tree@5,13' },
  { cell: [14, 13], kind: 'pine' },
  { cell: [16, 12], kind: 'oak' },
];

export const decorations: { cell: Cell; tile: Tile; solid?: boolean }[] = [
  { cell: [1, 5], tile: Tile.Shrub, solid: true },
  { cell: [11, 3], tile: Tile.Flowers },
  { cell: [24, 6], tile: Tile.Reeds },
  { cell: [22, 9], tile: Tile.Reeds },
  { cell: [3, 13], tile: Tile.Flowers },
  { cell: [11, 13], tile: Tile.Flowers },
];

export type ObstacleKind = keyof typeof BALANCE.obstacles;
export type Obstacle = { id: string; cell: Cell; kind: ObstacleKind; art: 'oak' | 'pine' | Exclude<ObstacleKind, 'tree'> };
export type Damage = Partial<Record<string, number>>;

type ObstaclePlacement = Omit<Obstacle, 'id'> & { id?: string };
const otherObstacles: ObstaclePlacement[] = [
  { cell: [-4, 5], kind: 'branch', art: 'branch', id: 'branch@2,5' },
  { cell: [13, 13], kind: 'branch', art: 'branch' },
  { cell: [1, 12], kind: 'log', art: 'log' },
  { cell: [19, 12], kind: 'log', art: 'log', id: 'log@6,13' },
  { cell: [14, 4], kind: 'small-rock', art: 'small-rock' },
  { cell: [6, 11], kind: 'large-rock', art: 'large-rock' },
];

export const obstacles: Obstacle[] = [
  ...trees.map(({ cell, kind, id }): ObstaclePlacement => ({ cell, kind: 'tree', art: kind, id })),
  ...otherObstacles,
].map((entry) => ({ ...entry, id: entry.id ?? entry.kind + '@' + entry.cell.join(',') }));

export function obstacleAt(cell: Cell, damage: Damage): Obstacle | undefined {
  const object = obstacles.find((entry) => sameCell(entry.cell, cell));
  return object && (damage[object.id] ?? 0) < BALANCE.obstacles[object.kind].hits ? object : undefined;
}

type Rail = { cell: Cell; art: 'horizontal' | 'vertical' | 'corner-down' | 'corner-up' | 'end-down' | 'end-up' | 'end-left' };
export const perimeter: Rail[] = [];
for (const row of [-1, MAP_HEIGHT]) {
  const bank = waterStarts[row === -1 ? 0 : MAP_HEIGHT - 1];
  perimeter.push({ cell: [maps.farm.left, row], art: row === -1 ? 'corner-down' : 'corner-up' });
  for (let column = FARM_LEFT; column < bank; column++) {
    perimeter.push({ cell: [column, row], art: column === bank - 1 ? 'end-left' : 'horizontal' });
  }
}
for (let row = 0; row < MAP_HEIGHT; row++) {
  const gate = westExit.cell[1];
  if (row !== gate) {
    perimeter.push({ cell: [maps.farm.left, row], art: row === gate - 1 ? 'end-up' : row === gate + 1 ? 'end-down' : 'vertical' });
  }
}
const fenceCells = new Map(perimeter.map((rail) => [rail.cell.join(','), rail]));

export function sameCell([column, row]: Cell, [otherColumn, otherRow]: Cell): boolean {
  return column === otherColumn && row === otherRow;
}

export type TerrainKind = 'grass' | 'field' | 'path' | 'dock' | 'floor' | 'decoration' | 'obstacle' | 'portal' | 'river' | 'outside';
type MapTile = { kind: TerrainKind; ground?: Tile; flipGround?: boolean; decoration?: Tile; fence?: Rail['art'] };

function pathTile([column, row]: Cell): Tile | undefined {
  if (row === doorstep[1] && column < doorstep[0]) return Tile.PathHorizontal;
  if (column === doorstep[0]) {
    if (row === doorstep[1]) return Tile.Path;
    if (row === door[1]) return Tile.PathVertical;
  }
  const pierApproach = dock[0][0] - 1;
  if (row === 8 && column >= doorstep[0] && column <= pierApproach) {
    return column === doorstep[0] || column === pierApproach ? Tile.Path : Tile.PathHorizontal;
  }
  if (column === pierApproach && row === 9) return Tile.PathVertical;
  if (column === pierApproach && row === dock[0][1]) return Tile.Path;
}

function dockTile(cell: Cell): Tile | undefined {
  const index = dock.findIndex((tile) => sameCell(tile, cell));
  return index < 0 ? undefined : Tile.DockBank + index;
}

function inField([column, row]: Cell): boolean {
  return column >= field.left && column <= field.right && row >= field.top && row <= field.bottom;
}

export function inMap([column, row]: Cell, map: MapId): boolean {
  const { left, top, width, height } = maps[map];
  return column >= left && column < left + width && row >= top && row < top + height;
}

export function tileAt(cell: Cell, damage: Damage = {}, map: MapId = 'farm'): MapTile {
  const [column, row] = cell;
  const bounds = maps[map];
  if (!inMap(cell, map)) return { kind: 'outside' };
  const portal = portalAt(map, cell);
  if (map === 'cabin') {
    if (portal) return { kind: 'portal' };
    const wall = column === 0 || row === 0 || column === bounds.width - 1 || row === bounds.height - 1;
    const furniture = furnishings.some((object) => object.tiles.some((tile) => sameCell(tile, cell)));
    return { kind: wall || furniture ? 'obstacle' : 'floor' };
  }
  if (sameCell(cell, westExit.cell)) return { kind: 'path', ground: Tile.PathEdge, flipGround: true };
  const path = pathTile(cell);
  if (portal) return { kind: 'portal', ground: path };
  const fence = fenceCells.get(cell.join(','));
  if (fence) return { kind: 'obstacle', ground: grassArt(cell), fence: fence.art };
  const boards = dockTile(cell);
  if (boards !== undefined) return { kind: 'dock', ground: boards };
  const water = coastArt(cell);
  if (water !== undefined) return { kind: 'river', ground: water };
  // The eaves overhang the grass. Only the middle three columns are the building footprint.
  const inHouse = column > house[0] && column < house[0] + 4 && row >= house[1] && row < house[1] + 4;
  const blocked = inHouse || sameCell(cell, chest) || obstacleAt(cell, damage) !== undefined;
  const prop = decorations.find((entry) => sameCell(entry.cell, cell));
  if (blocked || prop?.solid) return { kind: 'obstacle', ground: path ?? grassArt(cell), decoration: prop?.tile };
  if (path !== undefined) return { kind: 'path', ground: path };
  if (inField(cell)) return { kind: 'field', ground: speckleAt(cell) < 10 ? Tile.FieldFleck : Tile.Field };
  return { kind: prop ? 'decoration' : 'grass', ground: grassArt(cell), decoration: prop?.tile };
}

export function terrainAt(cell: Cell, damage: Damage = {}, map: MapId = 'farm'): TerrainKind {
  return tileAt(cell, damage, map).kind;
}

export const TERRAIN = {
  grass: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  field: { walkable: true, tillable: true, refillsWater: false, fishable: false },
  dock: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  floor: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  path: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  decoration: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  obstacle: { walkable: false, tillable: false, refillsWater: false, fishable: false },
  portal: { walkable: false, tillable: false, refillsWater: false, fishable: false },
  river: { walkable: false, tillable: false, refillsWater: true, fishable: true },
  outside: { walkable: false, tillable: false, refillsWater: false, fishable: false },
} satisfies Record<TerrainKind, { walkable: boolean; tillable: boolean; refillsWater: boolean; fishable: boolean }>;

export function isBlocked(cell: Cell, damage?: Damage, map?: MapId): boolean {
  return !TERRAIN[terrainAt(cell, damage, map)].walkable;
}

function speckleAt([column, row]: Cell): number {
  const hash = column * 19 + row * 31 + column * row * 11;
  return ((hash % 29) + 29) % 29;
}

function coastArt([column, row]: Cell): Tile | undefined {
  const edgeRow = Math.max(0, Math.min(row, MAP_HEIGHT - 1));
  const bank = waterStarts[edgeRow];
  if (column < bank) return;
  const ripple = speckleAt([column, row]) % 3 === 0;
  if (column === bank) return ripple ? Tile.BankReeds : Tile.Bank;
  return ripple ? Tile.Ripples : Tile.Water;
}

function grassArt(cell: Cell): Tile {
  const speckle = speckleAt(cell);
  if (speckle < 5) return Tile.GrassTuft;
  if (speckle < 8) return Tile.GrassFlowers;
  if (speckle < 14) return Tile.GrassFleck;
  return Tile.Grass;
}
