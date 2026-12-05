import { BAG_SLOTS, CROPS, HOTBAR_SLOTS, ITEMS, MAX_ENERGY, cellKey, type Farm } from './farm.ts';
import { BALANCE } from './balance.ts';
import { fieldCells, isBlocked, obstacles, spawn, TERRAIN, terrainAt, type Cell, type Damage, type Location } from './map.ts';
import { legacyTerrain } from './legacy-farm.ts';

export const SAVE_KEY = 'suruyin-moon.checkpoint';
const SAVE_VERSION = 3;
const LEGACY_ITEMS = ['hoe', 'watering-can', 'turnip-seed', 'turnip'];

export type Checkpoint = Location & { farm: Farm };
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
type LoadResult =
  | { kind: 'saved'; value: Checkpoint }
  | { kind: 'new' | 'invalid' | 'incompatible' | 'unavailable' };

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
    case 'hoe':
    case 'hammer':
    case 'axe':
    case 'rod': return !Object.hasOwn(value, 'count') && !Object.hasOwn(value, 'water');
    case 'watering-can': return integer(value.water, 0, item.capacity) && !Object.hasOwn(value, 'count');
    case 'seed':
    case 'produce':
    case 'material':
    case 'fish': return integer(value.count, 1);
  }
}

function validDamage(value: unknown): value is Damage {
  return record(value) && Object.entries(value).every(([id, count]) => {
    const object = obstacles.find((entry) => entry.id === id);
    return !!object && integer(count, 1, BALANCE.obstacles[object.kind].hits);
  });
}

function validSoil(value: unknown, damage: Damage, legacy: boolean): boolean {
  if (!record(value)) return false;
  return Object.entries(value).every(([key, soil]) => {
    const coords = key.split(',').map(Number);
    if (coords.length !== 2 || !integer(coords[0], 0) || !integer(coords[1], 0)) return false;
    const cell = [coords[0], coords[1]] as const;
    const cultivable = legacy ? legacyTerrain(cell, damage) === 'grass' : TERRAIN[terrainAt(cell, damage)].tillable;
    if (cellKey(cell) !== key || !cultivable ||
        !record(soil) || typeof soil.watered !== 'boolean') return false;
    if (soil.crop === undefined) return true;
    const crop = soil.crop;
    return record(crop) && typeof crop.kind === 'string' && Object.hasOwn(CROPS, crop.kind) &&
      integer(crop.growth, 0, CROPS[crop.kind as keyof typeof CROPS].wateredNights);
  });
}

function validCheckpoint(value: unknown, legacy = false): value is Checkpoint {
  if (!record(value) || !record(value.farm)) return false;
  const { farm, map, cell, direction } = value;
  if (map !== 'farm' && map !== 'cabin') return false;
  if (!Array.isArray(cell) || cell.length !== 2 || !integer(cell[0], -1) || !integer(cell[1], 0) ||
      !validDamage(farm.damage) ||
      (legacy ? legacyTerrain([cell[0], cell[1]], farm.damage) === 'blocked' : isBlocked([cell[0], cell[1]], farm.damage, map)) ||
      (direction !== 'up' && direction !== 'left' && direction !== 'down' && direction !== 'right')) return false;

  if (!integer(farm.day, 1) || !integer(farm.coins, 0) || !integer(farm.energy, 0, MAX_ENERGY) ||
      !integer(farm.selectedSlot, 0, HOTBAR_SLOTS - 1) ||
      !Array.isArray(farm.inventory) || farm.inventory.length !== BAG_SLOTS || !farm.inventory.every(validSlot) ||
      !Array.isArray(farm.deposits) || farm.deposits.length !== 0 || !validSoil(farm.soil, farm.damage, legacy) ||
      (farm.playerName !== undefined && typeof farm.playerName !== 'string')) return false;

  const stacks = farm.inventory.filter((slot) => slot && 'count' in slot).map((slot) => slot.item);
  return new Set(stacks).size === stacks.length;
}

function migrateV1(value: unknown): unknown {
  if (!record(value) || !record(value.farm) || !Array.isArray(value.cell) ||
      !integer(value.cell[0], 0) || !Array.isArray(value.farm.inventory) || value.farm.inventory.length !== 8 ||
      !value.farm.inventory.every((slot) => slot === null ||
        (record(slot) && typeof slot.item === 'string' && LEGACY_ITEMS.includes(slot.item) && validSlot(slot)))) return;
  const inventory = [...value.farm.inventory, { item: 'hammer' }, { item: 'axe' }, { item: 'rod' }, null];
  return { ...value, farm: { ...value.farm, inventory, damage: {} } };
}

function migrateField(checkpoint: Checkpoint): Checkpoint | undefined {
  const { farm } = checkpoint;
  const soil: Farm['soil'] = {};
  const relocated: NonNullable<Farm['soil'][string]>[] = [];
  const cells = Object.keys(farm.soil).map((key): Cell => {
    const [column, row] = key.split(',').map(Number);
    return [column, row];
  });
  cells.sort((a, b) => a[1] - b[1] || a[0] - b[0]);

  for (const cell of cells) {
    const key = cellKey(cell);
    const patch = farm.soil[key];
    if (TERRAIN[terrainAt(cell, farm.damage)].tillable) soil[key] = patch;
    else if (patch?.crop) relocated.push(patch);
  }
  const available = fieldCells.map(cellKey).filter((key) => !soil[key]?.crop);
  if (relocated.length > available.length) return;
  relocated.forEach((patch, index) => { soil[available[index]] = patch; });

  const location = isBlocked(checkpoint.cell, farm.damage) ? spawn : checkpoint;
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
        if (record(saved)) {
          if (saved.version === SAVE_VERSION && validCheckpoint(saved.value)) {
            return { kind: 'saved', value: saved.value };
          }
          const previous = saved.version === 1 ? migrateV1(saved.value) : saved.version === 2 ? saved.value : undefined;
          if (record(previous)) {
            const exterior = { ...previous, map: 'farm' };
            if (validCheckpoint(exterior, true)) {
              const value = migrateField(exterior);
              return value ? { kind: 'saved', value } : { kind: 'incompatible' };
            }
          }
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
