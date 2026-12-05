import { BAG_SLOTS, CROPS, HOTBAR_SLOTS, ITEMS, MAX_ENERGY, cellKey, type Farm } from './farm.ts';
import { isBlocked, TERRAIN, terrainAt, type Cell } from './map.ts';
import type { Direction } from './controls.ts';

export const SAVE_KEY = 'suruyin-moon.checkpoint';
const SAVE_VERSION = 1;

export type Checkpoint = { farm: Farm; cell: Cell; direction: Direction };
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

function validSlot(value: unknown): boolean {
  if (value === null) return true;
  if (!record(value) || typeof value.item !== 'string' || !Object.hasOwn(ITEMS, value.item)) return false;
  const item = ITEMS[value.item as keyof typeof ITEMS];
  switch (item.kind) {
    case 'hoe': return !Object.hasOwn(value, 'count') && !Object.hasOwn(value, 'water');
    case 'watering-can': return integer(value.water, 0, item.capacity) && !Object.hasOwn(value, 'count');
    case 'seed':
    case 'produce': return integer(value.count, 1);
  }
}

function validSoil(value: unknown): boolean {
  if (!record(value)) return false;
  return Object.entries(value).every(([key, soil]) => {
    const coords = key.split(',').map(Number);
    if (coords.length !== 2 || !integer(coords[0], 0) || !integer(coords[1], 0)) return false;
    const cell = [coords[0], coords[1]] as const;
    if (cellKey(cell) !== key || !TERRAIN[terrainAt(cell)].tillable ||
        !record(soil) || typeof soil.watered !== 'boolean') return false;
    if (soil.crop === undefined) return true;
    const crop = soil.crop;
    return record(crop) && typeof crop.kind === 'string' && Object.hasOwn(CROPS, crop.kind) &&
      integer(crop.growth, 0, CROPS[crop.kind as keyof typeof CROPS].wateredNights);
  });
}

function validCheckpoint(value: unknown): value is Checkpoint {
  if (!record(value) || !record(value.farm)) return false;
  const { farm, cell, direction } = value;
  if (!Array.isArray(cell) || cell.length !== 2 || !integer(cell[0], 0) || !integer(cell[1], 0) ||
      isBlocked([cell[0], cell[1]]) ||
      (direction !== 'up' && direction !== 'left' && direction !== 'down' && direction !== 'right')) return false;

  if (!integer(farm.day, 1) || !integer(farm.coins, 0) || !integer(farm.energy, 0, MAX_ENERGY) ||
      !integer(farm.selectedSlot, 0, HOTBAR_SLOTS - 1) ||
      !Array.isArray(farm.inventory) || farm.inventory.length !== BAG_SLOTS || !farm.inventory.every(validSlot) ||
      !Array.isArray(farm.deposits) || farm.deposits.length !== 0 || !validSoil(farm.soil)) return false;

  const stacks = farm.inventory.filter((slot) => slot && 'count' in slot).map((slot) => slot.item);
  return new Set(stacks).size === stacks.length;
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
        if (record(saved) && saved.version === SAVE_VERSION && validCheckpoint(saved.value)) {
          return { kind: 'saved', value: saved.value };
        }
      } catch {
        return { kind: 'invalid' };
      }
      return { kind: 'invalid' };
    },
    save(value: Checkpoint): boolean {
      try {
        storage().setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, value }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
