import { CROPS, ITEMS, MAX_ENERGY, cellKey, wateringCapacity, type Farm, type Soil } from './farm.ts';
import { BALANCE } from './balance.ts';
import { farmApproach, fieldCells, isBlocked, maps, sameCell, westExit, obstacles, spawn, terrainAt, TERRAIN, type Damage, type Location } from './map.ts';

export const SAVE_KEY = 'suruyin-moon.checkpoint';

export type Checkpoint = Location & { farm: Farm };
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
type LoadResult =
  | { kind: 'saved'; value: Checkpoint }
  | { kind: 'new' | 'invalid' | 'unavailable' };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function integer(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

function validSlot(value: unknown, capacity: number): boolean {
  if (value === null) return true;
  if (!record(value) || typeof value.item !== 'string' || !Object.hasOwn(ITEMS, value.item)) return false;
  const item = ITEMS[value.item as keyof typeof ITEMS];
  switch (item.kind) {
    case 'hoe':
    case 'hammer':
    case 'axe':
    case 'rod': return !Object.hasOwn(value, 'count') && !Object.hasOwn(value, 'water');
    case 'watering-can': return integer(value.water, 0, capacity) && !Object.hasOwn(value, 'count');
    case 'seed':
    case 'produce':
    case 'material':
    case 'food':
    case 'fish': return integer(value.count, 1);
  }
}

function validDamage(value: unknown): value is Damage {
  return record(value) && Object.entries(value).every(([id, count]) => {
    const object = obstacles.find((entry) => entry.id === id);
    return !!object && integer(count, 1, BALANCE.obstacles[object.kind].hits);
  });
}

function validPlot(value: unknown): value is Soil {
  if (!record(value) || typeof value.watered !== 'boolean') return false;
  if (value.crop === undefined) return true;
  const crop = value.crop;
  return record(crop) && typeof crop.kind === 'string' && Object.hasOwn(CROPS, crop.kind) &&
    integer(crop.growth, 0, CROPS[crop.kind as keyof typeof CROPS].wateredNights);
}

function validCheckpoint(value: unknown): value is Checkpoint {
  if (!record(value) || !record(value.farm)) return false;
  const { farm, map, cell, direction } = value;
  if (typeof map !== 'string' || !Object.hasOwn(maps, map)) return false;
  const upgrades = farm.upgrades;
  if (upgrades !== undefined && (!record(upgrades) || !Object.entries(upgrades).every(([id, level]) =>
    ['hoe', 'watering-can', 'hammer', 'axe', 'rod'].includes(id) && level === 1))) return false;
  if (farm.coopLevel !== undefined && farm.coopLevel !== 1 && farm.coopLevel !== 2) return false;
  if (farm.hens !== undefined && (!Array.isArray(farm.hens) || farm.hens.length > Number(farm.coopLevel ?? 0) * 2 ||
    !farm.hens.every(hen => record(hen) && typeof hen.fed === 'boolean' && typeof hen.egg === 'boolean'))) return false;
  const capacity = wateringCapacity({ upgrades: upgrades as Farm['upgrades'] });
  if (!Array.isArray(cell) || cell.length !== 2 || !integer(cell[0], maps[map as Location['map']].left) || !integer(cell[1], 0) ||
      !validDamage(farm.damage) ||
      (direction !== 'up' && direction !== 'left' && direction !== 'down' && direction !== 'right')) return false;

  if (!integer(farm.day, 1) || !integer(farm.coins, 0) || !integer(farm.energy, 0, MAX_ENERGY) ||
      !Array.isArray(farm.inventory) || !farm.inventory.every(slot => validSlot(slot, capacity)) ||
      !integer(farm.selectedSlot, 0, farm.inventory.length - 1) ||
      !Array.isArray(farm.deposits) || farm.deposits.length !== 0 || !record(farm.soil) ||
      (farm.playerName !== undefined && typeof farm.playerName !== 'string')) return false;

  const stacks = farm.inventory.filter((slot) => slot && 'count' in slot).map((slot) => slot.item);
  return new Set(stacks).size === stacks.length;
}

function currentFarm(checkpoint: Checkpoint): Checkpoint {
  const { farm, map, cell, direction } = checkpoint;
  const soil: Farm['soil'] = {};
  for (const cell of fieldCells) {
    const key = cellKey(cell);
    const patch = farm.soil[key];
    if (TERRAIN[terrainAt(cell, farm.damage)].tillable && validPlot(patch)) soil[key] = patch;
  }
  const previousGate = map === 'farm' && sameCell(cell, westExit.cell);
  const location = previousGate ? { map, cell: farmApproach, direction } :
    (map === 'coop' && !farm.coopLevel) || isBlocked(cell, farm.damage, map, farm) ? spawn : { map, cell, direction };
  return { ...location, farm: { ...farm, soil } };
}

export function createCheckpointStore(storage: () => StoragePort) {
  return {
    load(): LoadResult {
      let raw: string | null;
      try {
        raw = storage().getItem(SAVE_KEY);
      } catch {
        return { kind: 'unavailable' };
      }
      if (raw === null) return { kind: 'new' };
      try {
        const saved: unknown = JSON.parse(raw);
        if (record(saved) && validCheckpoint(saved.value)) {
          return { kind: 'saved', value: currentFarm(saved.value) };
        }
      } catch {
        return { kind: 'invalid' };
      }
      return { kind: 'invalid' };
    },
    save(value: Checkpoint): boolean {
      try {
        storage().setItem(SAVE_KEY, JSON.stringify({ value }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
