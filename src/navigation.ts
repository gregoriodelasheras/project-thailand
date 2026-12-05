import { steps, type Direction } from './controls.ts';
import { cellKey } from './farm.ts';
import { isBlocked, sameCell, terrainAt, TERRAIN, type Cell, type Damage } from './map.ts';

const directions = Object.entries(steps) as [Direction, Cell][];

export function neighbors([column, row]: Cell): Cell[] {
  return directions.map(([, [dx, dy]]) => [column + dx, row + dy]);
}

export function directionTo(from: Cell, to: Cell): Direction | undefined {
  return directions.find(([, [dx, dy]]) => from[0] + dx === to[0] && from[1] + dy === to[1])?.[0];
}

function distance(a: Cell, b: Cell): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

type Step = { cell: Cell; cost: number; score: number; previous?: Step };

// Returns the steps after the starting tile, or undefined when all goals are unreachable.
export function findPath(from: Cell, goals: readonly Cell[], damage: Damage): Cell[] | undefined {
  const openGoals = goals.filter((goal) => !isBlocked(goal, damage));
  if (openGoals.length === 0 || isBlocked(from, damage)) return;
  const heuristic = (cell: Cell) => Math.min(...openGoals.map((goal) => distance(cell, goal)));
  const open: Step[] = [{ cell: from, cost: 0, score: heuristic(from) }];
  const costs = new Map([[cellKey(from), 0]]);

  while (open.length > 0) {
    open.sort((a, b) => a.score - b.score || b.cost - a.cost);
    const current = open.shift()!;
    if (current.cost !== costs.get(cellKey(current.cell))) continue;
    if (openGoals.some((goal) => sameCell(current.cell, goal))) {
      const path: Cell[] = [];
      for (let step = current; step.previous; step = step.previous) path.push(step.cell);
      return path.reverse();
    }

    const cost = current.cost + 1;
    for (const cell of neighbors(current.cell)) {
      const key = cellKey(cell);
      if (isBlocked(cell, damage) || cost >= (costs.get(key) ?? Infinity)) continue;
      costs.set(key, cost);
      open.push({ cell, cost, score: cost + heuristic(cell), previous: current });
    }
  }
}

export function findShore(from: Cell, target: Cell, damage: Damage, purpose: 'refillsWater' | 'fishable') {
  const validWater = (cell: Cell) => TERRAIN[terrainAt(cell, damage)][purpose];
  if (!validWater(target)) return;
  const seen = new Set([cellKey(target)]);
  let band = [target];

  for (let distance = 0; distance <= 3 && band.length > 0; distance++) {
    let best: { cell: Cell; path: Cell[] } | undefined;
    for (const cell of band) {
      const path = findPath(from, neighbors(cell), damage);
      if (path && (!best || path.length < best.path.length)) best = { cell, path };
    }
    if (best) return best;

    band = band.flatMap(neighbors).filter((cell) => {
      const key = cellKey(cell);
      if (seen.has(key) || !validWater(cell)) return false;
      seen.add(key);
      return true;
    });
  }
}
