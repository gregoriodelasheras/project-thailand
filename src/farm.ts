import { BALANCE, FISH } from './balance.ts';
import { obstacleAt, TERRAIN, terrainAt, type Cell, type Damage, type MapId } from './map.ts';

export const BAG_SLOTS = BALANCE.bagSlots;
export const HOTBAR_SLOTS = BALANCE.hotbarSlots;
export const MAX_ENERGY = BALANCE.maxEnergy;

export const ITEMS = {
  hoe: { name: 'Azadón', kind: 'hoe', energy: BALANCE.hoeEnergy, price: 0 },
  'watering-can': { name: 'Regadera', kind: 'watering-can', energy: BALANCE.wateringEnergy, capacity: BALANCE.wateringCapacity, waterCost: BALANCE.waterCost, price: 0 },
  'turnip-seed': { name: 'Semillas de nabo', kind: 'seed', crop: 'turnip', price: 0 },
  turnip: { name: 'Nabos', kind: 'produce', price: BALANCE.turnipPrice },
  hammer: { name: 'Martillo', kind: 'hammer', price: 0 },
  axe: { name: 'Hacha', kind: 'axe', price: 0 },
  rod: { name: 'Caña de pescar', kind: 'rod', price: 0 },
  wood: { name: 'Madera', kind: 'material', price: 0 },
  stone: { name: 'Piedra', kind: 'material', price: 0 },
  ...FISH,
} as const;

export const CROPS = {
  turnip: { name: 'nabo', wateredNights: BALANCE.turnipNights, harvest: 'turnip' },
} as const;

export type ItemId = keyof typeof ITEMS;
type IdOfKind<T> = { [I in ItemId]: (typeof ITEMS)[I]['kind'] extends T ? I : never }[ItemId];
export type Stack = { item: IdOfKind<'seed' | 'produce' | 'material' | 'fish'>; count: number };
export type InventoryItem = Stack | { item: IdOfKind<'hoe' | 'hammer' | 'axe' | 'rod'> } | { item: IdOfKind<'watering-can'>; water: number };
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
  damage: Damage;
  playerName?: string;
};

export function newFarm(): Farm {
  const inventory = Array<InventoryItem | null>(BAG_SLOTS).fill(null);
  inventory[0] = { item: 'hoe' };
  inventory[1] = { item: 'watering-can', water: ITEMS['watering-can'].capacity };
  inventory[2] = { item: 'turnip-seed', count: BALANCE.starterSeeds };
  inventory[3] = { item: 'rod' };
  inventory[4] = { item: 'hammer' };
  inventory[5] = { item: 'axe' };
  return { day: 1, coins: 0, energy: MAX_ENERGY, selectedSlot: 0, inventory, deposits: [], soil: {}, damage: {} };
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

export function addStack(farm: Farm, item: Stack['item'], count: number): Farm['inventory'] | undefined {
  const existing = farm.inventory.findIndex((slot) => slot?.item === item);
  const index = existing >= 0 ? existing : farm.inventory.indexOf(null);
  if (index < 0) return;
  return replaceSlot(farm, index, { item, count: itemCount(farm, item) + count });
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

export type FarmEffect = 'hoe' | 'water' | 'refill' | 'plant' | 'harvest' | 'hammer' | 'axe' | 'cast';
type PlannedUse = {
  ok: true;
  effect: Exclude<FarmEffect, 'harvest'>;
  label: string;
  message: string;
  energy: number;
  soil?: Soil;
  slot?: InventoryItem | null;
  inventory?: Farm['inventory'];
  damage?: Damage;
};
type Rejected = { ok: false; message: string };

const reject = (message: string): Rejected => ({ ok: false, message });

export function previewUse(farm: Farm, cell: Cell, index = farm.selectedSlot, map: MapId = 'farm'): PlannedUse | Rejected {
  if (map !== 'farm') return reject('Usa las herramientas en la granja.');
  const slot = farm.inventory[index];
  if (!slot) return reject('Selecciona un objeto en la barra rápida.');

  const terrain = TERRAIN[terrainAt(cell, farm.damage)];
  const soil = farm.soil[cellKey(cell)];
  const definition = ITEMS[slot.item];

  switch (definition.kind) {
    case 'hoe':
      if (!terrain.tillable) return reject('Solo puedes labrar en el campo.');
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
      if (!terrain.tillable || !soil) return reject('Solo puedes regar tierra labrada.');
      if (isMature(soil)) return reject('Este cultivo ya se puede cosechar.');
      if (soil.watered) return reject('Esta casilla ya está regada.');
      if (slot.water < definition.waterCost) return reject('Regadera vacía. Rellénala en el río.');
      if (farm.energy < definition.energy) return reject('Energía insuficiente.');
      return { ok: true, effect: 'water', label: 'Regar', message: 'Tierra regada.', energy: definition.energy,
        soil: { ...soil, watered: true }, slot: { ...slot, water: slot.water - definition.waterCost } };
    }
    case 'seed':
      if (!terrain.tillable || !soil) return reject('Labra la tierra antes de sembrar.');
      if (soil.crop) return reject('Ya hay un cultivo en esta casilla.');
      if (!('count' in slot)) return reject('Selecciona una pila de semillas.');
      return { ok: true, effect: 'plant', label: 'Sembrar ' + CROPS[definition.crop].name,
        message: 'Semilla sembrada.', energy: 0, soil: { ...soil, crop: { kind: definition.crop, growth: 0 } },
        slot: slot.count > 1 ? { ...slot, count: slot.count - 1 } : null };
    case 'hammer':
    case 'axe': {
      const object = obstacleAt(cell, farm.damage);
      if (!object) return reject('Apunta a un objeto que puedas retirar.');
      const balance = BALANCE.obstacles[object.kind];
      if (balance.tool !== definition.kind) return reject(balance.tool === 'axe' ? 'Necesitas el hacha.' : 'Necesitas el martillo.');
      if (farm.energy < balance.energy) return reject('Energía insuficiente.');
      const strikes = (farm.damage[object.id] ?? 0) + 1;
      const finished = strikes === balance.hits;
      const inventory = finished ? addStack(farm, balance.item, balance.count) : undefined;
      if (finished && !inventory) return reject('Mochila llena. El objeto sigue en su sitio.');
      const material = balance.item === 'wood' ? 'madera' : 'piedra';
      return { ok: true, effect: balance.tool, label: balance.tool === 'axe' ? 'Cortar' : 'Romper',
        message: finished ? '+' + balance.count + ' de ' + material + '.' : 'Golpes restantes: ' + (balance.hits - strikes) + '.',
        energy: balance.energy, inventory, damage: { ...farm.damage, [object.id]: strikes } };
    }
    case 'rod':
      if (!terrain.fishable) return reject('Ponte frente al agua para pescar.');
      if (farm.energy < BALANCE.fishing.energy) return reject('Energía insuficiente.');
      return { ok: true, effect: 'cast', label: 'Lanzar el sedal', message: 'Sedal lanzado. Espera la picada.',
        energy: BALANCE.fishing.energy };
    case 'material':
      return reject('Material reservado para construcción.');
    case 'fish':
    case 'produce':
      return reject('Deposita los productos en el baúl de ventas.');
  }
}

type ActionResult = { farm: Farm; message: string; effect?: FarmEffect };

export function useSelected(farm: Farm, cell: Cell, index = farm.selectedSlot, map: MapId = 'farm'): ActionResult {
  const action = previewUse(farm, cell, index, map);
  if (!action.ok) return { farm, message: action.message };

  return {
    farm: {
      ...farm,
      energy: farm.energy - action.energy,
      inventory: action.inventory ?? (action.slot === undefined ? farm.inventory : replaceSlot(farm, index, action.slot)),
      damage: action.damage ?? farm.damage,
      soil: action.soil ? { ...farm.soil, [cellKey(cell)]: action.soil } : farm.soil,
    },
    message: action.message,
    effect: action.effect,
  };
}

export function harvest(farm: Farm, cell: Cell, map: MapId = 'farm'): ActionResult {
  const key = cellKey(cell);
  const soil = farm.soil[key];
  if (map !== 'farm' || !TERRAIN[terrainAt(cell, farm.damage)].tillable || !soil?.crop || !isMature(soil)) {
    return { farm, message: 'Ponte frente a un cultivo maduro.' };
  }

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
