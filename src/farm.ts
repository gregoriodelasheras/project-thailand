import { TERRAIN, terrainAt, type Cell } from './map.ts';

export const BAG_SLOTS = 8;
export const HOTBAR_SLOTS = 4;
export const MAX_ENERGY = 100;

export const ITEMS = {
  hoe: { name: 'Azadón', kind: 'hoe', energy: 4, price: 0 },
  'watering-can': { name: 'Regadera', kind: 'watering-can', energy: 2, capacity: 6, waterCost: 1, price: 0 },
  'turnip-seed': { name: 'Semillas de nabo', kind: 'seed', crop: 'turnip', price: 0 },
  turnip: { name: 'Nabos', kind: 'produce', price: 10 },
} as const;

export const CROPS = {
  turnip: { name: 'nabo', wateredNights: 2, harvest: 'turnip' },
} as const;

export type ItemId = keyof typeof ITEMS;
type IdOfKind<T> = { [I in ItemId]: (typeof ITEMS)[I]['kind'] extends T ? I : never }[ItemId];
export type Stack = { item: IdOfKind<'seed' | 'produce'>; count: number };
export type InventoryItem = Stack | { item: IdOfKind<'hoe'> } | { item: IdOfKind<'watering-can'>; water: number };
export type CropId = keyof typeof CROPS;
export type Soil = { watered: boolean; crop?: { kind: CropId; growth: number } };
export type Farm = {
  day: number;
  coins: number;
  energy: number;
  selectedSlot: number;
  inventory: (InventoryItem | null)[];
  deposits: Stack[];
  soil: Partial<Record<string, Soil>>;
};

export function newFarm(): Farm {
  const inventory = Array<InventoryItem | null>(BAG_SLOTS).fill(null);
  inventory[0] = { item: 'hoe' };
  inventory[1] = { item: 'watering-can', water: ITEMS['watering-can'].capacity };
  inventory[2] = { item: 'turnip-seed', count: 6 };
  return { day: 1, coins: 0, energy: MAX_ENERGY, selectedSlot: 0, inventory, deposits: [], soil: {} };
}

export function cellKey([column, row]: Cell): string {
  return column + ',' + row;
}

export function itemCount(farm: Farm, item: Stack['item']): number {
  const slot = farm.inventory.find((entry) => entry?.item === item);
  return slot && 'count' in slot ? slot.count : 0;
}

export function isSellable(slot: InventoryItem | null | undefined): slot is Stack {
  return !!slot && 'count' in slot && ITEMS[slot.item].price > 0;
}

function replaceSlot(farm: Farm, index: number, slot: InventoryItem | null): Farm['inventory'] {
  const inventory = farm.inventory.slice();
  inventory[index] = slot;
  return inventory;
}

function selectSlot(farm: Farm, index: number): Farm {
  return farm.selectedSlot === index ? farm : { ...farm, selectedSlot: index };
}

export function selectHotbar(farm: Farm, index: number): Farm {
  return Number.isInteger(index) && index >= 0 && index < HOTBAR_SLOTS ? selectSlot(farm, index) : farm;
}

export function cycleHotbar(farm: Farm, direction: 1 | -1): Farm {
  for (let step = 1; step <= HOTBAR_SLOTS; step++) {
    const index = (farm.selectedSlot + direction * step + HOTBAR_SLOTS) % HOTBAR_SLOTS;
    if (farm.inventory[index]) return selectSlot(farm, index);
  }
  return farm;
}

export function swapSlots(farm: Farm, from: number, to: number): Farm {
  if (![from, to].every((index) => Number.isInteger(index) && index >= 0 && index < BAG_SLOTS) ||
      from === to || !farm.inventory[from]) return farm;
  const inventory = farm.inventory.slice();
  [inventory[from], inventory[to]] = [inventory[to], inventory[from]];
  return { ...farm, inventory };
}

export function recoverEnergy(farm: Farm, amount: number): Farm {
  if (!Number.isFinite(amount) || amount <= 0) return farm;
  const energy = Math.min(MAX_ENERGY, farm.energy + amount);
  return farm.energy === energy ? farm : { ...farm, energy };
}

export function isMature(soil: Soil | undefined): boolean {
  return !!soil?.crop && soil.crop.growth >= CROPS[soil.crop.kind].wateredNights;
}

export type FarmEffect = 'hoe' | 'water' | 'refill' | 'plant' | 'harvest';
type PlannedUse = {
  ok: true;
  effect: Exclude<FarmEffect, 'harvest'>;
  label: string;
  message: string;
  energy: number;
  soil?: Soil;
  slot?: InventoryItem | null;
};
type Rejected = { ok: false; message: string };

const reject = (message: string): Rejected => ({ ok: false, message });

export function previewUse(farm: Farm, cell: Cell): PlannedUse | Rejected {
  const slot = farm.inventory[farm.selectedSlot];
  if (!slot) return reject('Selecciona un objeto en la barra rápida.');

  const terrain = TERRAIN[terrainAt(cell)];
  const soil = farm.soil[cellKey(cell)];
  const definition = ITEMS[slot.item];

  switch (definition.kind) {
    case 'hoe':
      if (!terrain.tillable) return reject('No se puede labrar esta casilla.');
      if (soil) return reject('Esta casilla ya está labrada.');
      if (farm.energy < definition.energy) return reject('Energía insuficiente.');
      return { ok: true, effect: 'hoe', label: 'Labrar tierra', message: 'Tierra labrada.',
        energy: definition.energy, soil: { watered: false } };
    case 'watering-can': {
      if (!('water' in slot)) return reject('Selecciona la regadera.');
      if (terrain.refillsWater) {
        if (slot.water === definition.capacity) return reject('La regadera ya está llena.');
        return { ok: true, effect: 'refill', label: 'Rellenar regadera', message: 'Regadera llena.',
          energy: 0, slot: { ...slot, water: definition.capacity } };
      }
      if (!soil) return reject('Solo puedes regar tierra labrada.');
      if (isMature(soil)) return reject('Este cultivo ya se puede cosechar.');
      if (soil.watered) return reject('Esta casilla ya está regada.');
      if (slot.water < definition.waterCost) return reject('Regadera vacía. Rellénala en el río.');
      if (farm.energy < definition.energy) return reject('Energía insuficiente.');
      return { ok: true, effect: 'water', label: 'Regar', message: 'Tierra regada.', energy: definition.energy,
        soil: { ...soil, watered: true }, slot: { ...slot, water: slot.water - definition.waterCost } };
    }
    case 'seed':
      if (!soil) return reject('Labra la tierra antes de sembrar.');
      if (soil.crop) return reject('Ya hay un cultivo en esta casilla.');
      if (!('count' in slot)) return reject('Selecciona una pila de semillas.');
      return { ok: true, effect: 'plant', label: 'Sembrar ' + CROPS[definition.crop].name,
        message: 'Semilla sembrada.', energy: 0, soil: { ...soil, crop: { kind: definition.crop, growth: 0 } },
        slot: slot.count > 1 ? { ...slot, count: slot.count - 1 } : null };
    case 'produce':
      return reject('Deposita los productos en el baúl de ventas.');
  }
}

type ActionResult = { farm: Farm; message: string; effect?: FarmEffect };

export function useSelected(farm: Farm, cell: Cell): ActionResult {
  const action = previewUse(farm, cell);
  if (!action.ok) return { farm, message: action.message };

  return {
    farm: {
      ...farm,
      energy: farm.energy - action.energy,
      inventory: action.slot === undefined ? farm.inventory : replaceSlot(farm, farm.selectedSlot, action.slot),
      soil: action.soil ? { ...farm.soil, [cellKey(cell)]: action.soil } : farm.soil,
    },
    message: action.message,
    effect: action.effect,
  };
}

export function harvest(farm: Farm, cell: Cell): ActionResult {
  const key = cellKey(cell);
  const soil = farm.soil[key];
  if (!soil?.crop || !isMature(soil)) return { farm, message: 'Ponte frente a un cultivo maduro, la puerta o el baúl.' };

  const item = CROPS[soil.crop.kind].harvest;
  const existing = farm.inventory.findIndex((slot) => slot?.item === item);
  const index = existing >= 0 ? existing : farm.inventory.indexOf(null);
  if (index < 0) return { farm, message: 'Mochila llena. El cultivo sigue listo para cosechar.' };

  const inventory = replaceSlot(farm, index, { item, count: itemCount(farm, item) + 1 });
  return { farm: { ...farm, inventory, soil: { ...farm.soil, [key]: { watered: soil.watered } } },
    message: 'Cosecha guardada en la mochila.', effect: 'harvest' };
}

export function deposit(farm: Farm, item: Stack['item'], quantity: number): Farm {
  if (!Number.isInteger(quantity) || quantity < 1) return farm;
  const index = farm.inventory.findIndex((slot) => slot?.item === item);
  const stack = farm.inventory[index];
  if (!isSellable(stack) || quantity > stack.count) return farm;

  const inventory = replaceSlot(farm, index, stack.count === quantity ? null : { item, count: stack.count - quantity });
  const deposits = farm.deposits.slice();
  const existing = deposits.findIndex((entry) => entry.item === item);
  if (existing < 0) deposits.push({ item, count: quantity });
  else deposits[existing] = { item, count: deposits[existing].count + quantity };
  return { ...farm, inventory, deposits };
}

export function salesTotal(farm: Farm): number {
  return farm.deposits.reduce((total, { item, count }) => total + ITEMS[item].price * count, 0);
}

export function sleep(farm: Farm, settlingDay: number): Farm {
  if (farm.day !== settlingDay) return farm;
  const soil = { ...farm.soil };
  for (const [key, patch] of Object.entries(soil)) {
    if (!patch?.watered) continue;
    const crop = patch.crop && !isMature(patch) ? { ...patch.crop, growth: patch.crop.growth + 1 } : patch.crop;
    soil[key] = { watered: false, crop };
  }

  return recoverEnergy({ ...farm, day: farm.day + 1, coins: farm.coins + salesTotal(farm), deposits: [], soil }, MAX_ENERGY);
}
