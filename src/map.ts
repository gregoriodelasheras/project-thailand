import { BALANCE } from './balance.ts';

export const TILE_SIZE = 16;
export const MAP_WIDTH = 20;
export const MAP_HEIGHT = 15;

export type Cell = readonly [column: number, row: number];

export enum Tile {
  Grass, GrassTuft, GrassFlowers, GrassFleck,
  Path, PathEdge, Fallow, Tilled,
  Seeds, WetSeeds, Sprout, WetSprout,
  Turnip, Water, Ripples, Bank,
  Reeds, Fence, FencePost, Stone,
  Shrub, PathVertical, PathHorizontal, Flowers,
  BankReeds, PathFoot,
}

export const spawn: Cell = [5, 7];
export const door: Cell = [5, 5];
export const doorstep: Cell = [5, 6];
export const westExit = { cell: [-1, Math.floor(MAP_HEIGHT / 2)] as Cell, direction: 'left', target: 'town' } as const;
export const chest: Cell = [8, 5];
export const waterStarts = [16, 16, 17, 17, 17, 18, 18, 17, 17, 16, 16, 17, 17, 16, 16];

export const house: Cell = [3, 2];

export const trees: { cell: Cell; kind: 'oak' | 'pine' }[] = [
  { cell: [1, 3], kind: 'oak' },
  { cell: [8, 2], kind: 'pine' },
  { cell: [12, 2], kind: 'oak' },
  { cell: [15, 3], kind: 'oak' },
  { cell: [1, 8], kind: 'pine' },
  { cell: [2, 11], kind: 'oak' },
  { cell: [5, 13], kind: 'oak' },
  { cell: [14, 13], kind: 'pine' },
  { cell: [16, 12], kind: 'oak' },
];

export const decorations: { cell: Cell; tile: Tile; solid?: boolean }[] = [
  { cell: [1, 5], tile: Tile.Shrub, solid: true },
  { cell: [9, 3], tile: Tile.Flowers },
  { cell: [17, 6], tile: Tile.Reeds },
  { cell: [15, 9], tile: Tile.Reeds },
  { cell: [3, 13], tile: Tile.Flowers },
  { cell: [11, 13], tile: Tile.Flowers },
];

export const fences: { cell: Cell; tile: Tile }[] = [
  { cell: [1, 1], tile: Tile.FencePost },
  { cell: [2, 1], tile: Tile.Fence },
  { cell: [3, 1], tile: Tile.Fence },
  { cell: [4, 1], tile: Tile.Fence },
  { cell: [5, 1], tile: Tile.Fence },
  { cell: [6, 1], tile: Tile.Fence },
  { cell: [7, 1], tile: Tile.Fence },
  { cell: [8, 1], tile: Tile.FencePost },
  { cell: [8, 12], tile: Tile.FencePost },
  { cell: [9, 12], tile: Tile.Fence },
  { cell: [10, 12], tile: Tile.Fence },
  { cell: [11, 12], tile: Tile.Fence },
  { cell: [12, 12], tile: Tile.Fence },
  { cell: [13, 12], tile: Tile.FencePost },
];

export type ObstacleKind = keyof typeof BALANCE.obstacles;
export type Obstacle = { id: string; cell: Cell; kind: ObstacleKind; art: 'oak' | 'pine' | Exclude<ObstacleKind, 'tree'> };
export type Damage = Partial<Record<string, number>>;

const otherObstacles: Omit<Obstacle, 'id'>[] = [
  { cell: [2, 5], kind: 'branch', art: 'branch' },
  { cell: [13, 13], kind: 'branch', art: 'branch' },
  { cell: [1, 12], kind: 'log', art: 'log' },
  { cell: [6, 13], kind: 'log', art: 'log' },
  { cell: [14, 4], kind: 'small-rock', art: 'small-rock' },
  { cell: [6, 11], kind: 'large-rock', art: 'large-rock' },
];

export const obstacles: Obstacle[] = [
  ...trees.map(({ cell, kind }): Omit<Obstacle, 'id'> => ({ cell, kind: 'tree', art: kind })),
  ...otherObstacles,
].map((entry) => ({ ...entry, id: entry.kind + '@' + entry.cell.join(',') }));

export function obstacleAt(cell: Cell, damage: Damage): Obstacle | undefined {
  const object = obstacles.find((entry) => sameCell(entry.cell, cell));
  return object && (damage[object.id] ?? 0) < BALANCE.obstacles[object.kind].hits ? object : undefined;
}

type Rail = { cell: Cell; art: 'horizontal' | 'vertical' | 'post' };
export const perimeter: Rail[] = [];
for (const row of [-1, MAP_HEIGHT]) {
  const bank = waterStarts[row === -1 ? 0 : MAP_HEIGHT - 1];
  for (let column = -1; column <= bank; column++) {
    perimeter.push({ cell: [column, row], art: column === -1 || column === bank ? 'post' : 'horizontal' });
  }
}
for (let row = 0; row < MAP_HEIGHT; row++) {
  if (row !== westExit.cell[1]) {
    perimeter.push({ cell: [-1, row], art: Math.abs(row - westExit.cell[1]) === 1 ? 'post' : 'vertical' });
  }
  // Leave a stretch of riverbank beside the main path for fishing and refills.
  if (row < 7 || row > 10) {
    const bank = waterStarts[row];
    const post = row === 6 || row === 11 || (row > 0 && bank !== waterStarts[row - 1]);
    perimeter.push({ cell: [bank, row], art: post ? 'post' : 'vertical' });
  }
}

export function sameCell([column, row]: Cell, [otherColumn, otherRow]: Cell): boolean {
  return column === otherColumn && row === otherRow;
}

export type TerrainKind = 'grass' | 'path' | 'decoration' | 'obstacle' | 'river' | 'outside';

function pathTile([column, row]: Cell): Tile | undefined {
  if (row === westExit.cell[1] && column < 0) return Tile.PathHorizontal;
  if (column === 5 && row >= 6 && row <= 10) return row === 8 ? Tile.Path : Tile.PathVertical;
  if (row === 8 && column >= 6 && column <= 14) return column === 14 ? Tile.PathFoot : Tile.PathHorizontal;
  if (row === 6 && column === 6) return Tile.PathEdge;
}

export function terrainAt(cell: Cell, damage: Damage = {}): TerrainKind {
  if (sameCell(cell, westExit.cell)) return 'path';
  if (perimeter.some((rail) => sameCell(cell, rail.cell))) return 'obstacle';
  const [column, row] = cell;
  if (row < 0 || row >= MAP_HEIGHT || column < 0 || column >= MAP_WIDTH) return 'outside';
  if (column >= waterStarts[row]) return 'river';
  if (column >= house[0] && column < house[0] + 5 && row >= house[1] && row < house[1] + 4) return 'obstacle';
  if (sameCell(cell, chest) || obstacleAt(cell, damage) ||
      fences.some((fence) => sameCell(cell, fence.cell))) return 'obstacle';
  const prop = decorations.find((entry) => sameCell(cell, entry.cell));
  if (prop) return prop.solid ? 'obstacle' : 'decoration';
  return pathTile(cell) === undefined ? 'grass' : 'path';
}

export const TERRAIN = {
  grass: { walkable: true, tillable: true, refillsWater: false, fishable: false },
  path: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  decoration: { walkable: true, tillable: false, refillsWater: false, fishable: false },
  obstacle: { walkable: false, tillable: false, refillsWater: false, fishable: false },
  river: { walkable: false, tillable: false, refillsWater: true, fishable: true },
  outside: { walkable: false, tillable: false, refillsWater: false, fishable: false },
} satisfies Record<TerrainKind, { walkable: boolean; tillable: boolean; refillsWater: boolean; fishable: boolean }>;

export function isBlocked(cell: Cell, damage?: Damage): boolean {
  return !TERRAIN[terrainAt(cell, damage)].walkable;
}

export function groundTile(column: number, row: number): Tile {
  const edgeRow = Math.max(0, Math.min(row, MAP_HEIGHT - 1));
  const bank = waterStarts[edgeRow];
  const hash = column * 19 + row * 31 + column * row * 11;
  const speckle = ((hash % 29) + 29) % 29;
  if (column === bank) return speckle % 3 === 0 ? Tile.BankReeds : Tile.Bank;
  if (column > bank) return speckle % 3 === 0 ? Tile.Ripples : Tile.Water;
  const path = pathTile([column, row]);
  if (path !== undefined) return path;
  if (speckle < 5) return Tile.GrassTuft;
  if (speckle < 8) return Tile.GrassFlowers;
  if (speckle < 14) return Tile.GrassFleck;
  return Tile.Grass;
}
