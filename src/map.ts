import { BALANCE } from './balance.ts';
import type { Direction } from './controls.ts';

export const TILE_SIZE = 16;
export const MAP_WIDTH = 20;
export const MAP_HEIGHT = 15;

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

export const maps = {
  farm: { width: MAP_WIDTH, height: MAP_HEIGHT, margin: 2 },
  cabin: { width: 10, height: 8, margin: 2 },
} satisfies Record<MapId, { width: number; height: number; margin: number }>;

export const doorstep: Cell = [8, 7];
export const door: Cell = [8, 6];
export const spawn: Location = { map: 'farm', cell: doorstep, direction: 'up' };
export const bedside: Location = { map: 'cabin', cell: [2, 2], direction: 'down' };
export const westExit = { cell: [-1, Math.floor(MAP_HEIGHT / 2)] as Cell, direction: 'left', target: 'town' } as const;
export const chest: Cell = [5, 6];
export const waterStarts = [16, 16, 17, 17, 17, 18, 18, 17, 17, 16, 16, 17, 17, 16, 16];
export const house: Cell = [6, 3];
export const field = { left: 7, right: 14, top: 9, bottom: 12 };
export const fieldCells: Cell[] = Array.from({ length: field.bottom - field.top + 1 }, (_, row) =>
  Array.from({ length: field.right - field.left + 1 }, (_, column): Cell => [field.left + column, field.top + row])).flat();

const cabinEntrance: Cell = [5, 6];
const cabinDoor: Cell = [5, 7];
const portals: Record<MapId, Portal> = {
  farm: { cell: door, approach: doorstep, arrival: { map: 'cabin', cell: cabinEntrance, direction: 'up' } },
  cabin: { cell: cabinDoor, approach: cabinEntrance, arrival: { map: 'farm', cell: doorstep, direction: 'down' } },
};

export function portalAt(map: MapId, cell: Cell): Portal | undefined {
  const portal = portals[map];
  if (sameCell(cell, portal.cell)) return portal;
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

const dock: Cell[] = [[15, 10], [16, 10], [17, 10]];

const trees: { cell: Cell; kind: 'oak' | 'pine'; id?: string }[] = [
  { cell: [1, 3], kind: 'oak' },
  { cell: [8, 2], kind: 'pine' },
  { cell: [12, 2], kind: 'oak' },
  { cell: [15, 3], kind: 'oak' },
  { cell: [1, 10], kind: 'pine', id: 'tree@1,8' },
  { cell: [2, 11], kind: 'oak' },
  { cell: [5, 13], kind: 'oak' },
  { cell: [14, 13], kind: 'pine' },
  { cell: [16, 12], kind: 'oak' },
];

export const decorations: { cell: Cell; tile: Tile; solid?: boolean }[] = [
  { cell: [1, 5], tile: Tile.Shrub, solid: true },
  { cell: [11, 3], tile: Tile.Flowers },
  { cell: [17, 6], tile: Tile.Reeds },
  { cell: [15, 9], tile: Tile.Reeds },
  { cell: [3, 13], tile: Tile.Flowers },
  { cell: [11, 13], tile: Tile.Flowers },
];

export type ObstacleKind = keyof typeof BALANCE.obstacles;
export type Obstacle = { id: string; cell: Cell; kind: ObstacleKind; art: 'oak' | 'pine' | Exclude<ObstacleKind, 'tree'> };
export type Damage = Partial<Record<string, number>>;

type ObstaclePlacement = Omit<Obstacle, 'id'> & { id?: string };
const otherObstacles: ObstaclePlacement[] = [
  { cell: [2, 5], kind: 'branch', art: 'branch' },
  { cell: [13, 13], kind: 'branch', art: 'branch' },
  { cell: [1, 12], kind: 'log', art: 'log' },
  { cell: [6, 13], kind: 'log', art: 'log' },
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

type Rail = { cell: Cell; art: 'horizontal' | 'post' };
export const perimeter: Rail[] = [];
for (const row of [-1, MAP_HEIGHT]) {
  const bank = waterStarts[row === -1 ? 0 : MAP_HEIGHT - 1];
  for (let column = 0; column < bank; column++) {
    perimeter.push({ cell: [column, row], art: column === 0 || column === bank - 1 ? 'post' : 'horizontal' });
  }
}

export function sameCell([column, row]: Cell, [otherColumn, otherRow]: Cell): boolean {
  return column === otherColumn && row === otherRow;
}

export type TerrainKind = 'grass' | 'field' | 'path' | 'dock' | 'floor' | 'decoration' | 'obstacle' | 'river' | 'outside';

function pathTile([column, row]: Cell): Tile | undefined {
  if (row === doorstep[1] && column < doorstep[0]) return Tile.PathHorizontal;
  if (column === doorstep[0]) {
    if (row === doorstep[1]) return Tile.Path;
    if (row === door[1]) return Tile.PathVertical;
  }
}

function dockTile(cell: Cell): Tile | undefined {
  const index = dock.findIndex((tile) => sameCell(tile, cell));
  return index < 0 ? undefined : Tile.DockBank + index;
}

function inField([column, row]: Cell): boolean {
  return column >= field.left && column <= field.right && row >= field.top && row <= field.bottom;
}

export function terrainAt(cell: Cell, damage: Damage = {}, map: MapId = 'farm'): TerrainKind {
  const [column, row] = cell;
  if (map === 'cabin') {
    const { width, height } = maps.cabin;
    if (column < 0 || row < 0 || column >= width || row >= height) return 'outside';
    if (column === 0 || row === 0 || column === width - 1 || row === height - 1 ||
        furnishings.some((object) => object.tiles.some((tile) => sameCell(tile, cell)))) return 'obstacle';
    return 'floor';
  }

  if (sameCell(cell, westExit.cell)) return 'path';
  if (perimeter.some((rail) => sameCell(cell, rail.cell))) return 'obstacle';
  if (row < 0 || row >= MAP_HEIGHT || column < 0 || column >= MAP_WIDTH) return 'outside';
  if (dockTile(cell) !== undefined) return 'dock';
  if (column >= waterStarts[row]) return 'river';
  if (column >= house[0] && column < house[0] + 5 && row >= house[1] && row < house[1] + 4) return 'obstacle';
  if (sameCell(cell, chest) || obstacleAt(cell, damage)) return 'obstacle';
  const prop = decorations.find((entry) => sameCell(cell, entry.cell));
  if (prop) return prop.solid ? 'obstacle' : 'decoration';
  if (pathTile(cell) !== undefined) return 'path';
  return inField(cell) ? 'field' : 'grass';
}

export const TERRAIN = {
  grass: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  field: { walkable: true, tillable: true, refillsWater: false, fishable: false },
  dock: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  floor: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  path: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  decoration: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  obstacle: { walkable: false, tillable: false, refillsWater: false, fishable: false },
  river: { walkable: false, tillable: false, refillsWater: true, fishable: true },
  outside: { walkable: false, tillable: false, refillsWater: false, fishable: false },
} satisfies Record<TerrainKind, { walkable: boolean; tillable: boolean; refillsWater: boolean; fishable: boolean }>;

export function isBlocked(cell: Cell, damage?: Damage, map?: MapId): boolean {
  return !TERRAIN[terrainAt(cell, damage, map)].walkable;
}

export function groundTile(column: number, row: number): Tile {
  const edgeRow = Math.max(0, Math.min(row, MAP_HEIGHT - 1));
  const bank = waterStarts[edgeRow];
  const hash = column * 19 + row * 31 + column * row * 11;
  const speckle = ((hash % 29) + 29) % 29;
  const boards = dockTile([column, row]);
  if (boards !== undefined) return boards;
  if (column === bank) return speckle % 3 === 0 ? Tile.BankReeds : Tile.Bank;
  if (column > bank) return speckle % 3 === 0 ? Tile.Ripples : Tile.Water;
  const path = pathTile([column, row]);
  if (path !== undefined) return path;
  if (inField([column, row])) return speckle < 10 ? Tile.FieldFleck : Tile.Field;
  if (speckle < 5) return Tile.GrassTuft;
  if (speckle < 8) return Tile.GrassFlowers;
  if (speckle < 14) return Tile.GrassFleck;
  return Tile.Grass;
}
