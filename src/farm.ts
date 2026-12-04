export const PLOT_COUNT = 6;
export const BAG_SLOTS = 8;
export const ITEMS = {
  'turnip-seed': { name: 'Semillas de nabo', price: 0 },
  turnip: { name: 'Nabos', price: 10 },
} as const;

export type ItemId = keyof typeof ITEMS;
export type Stack = { item: ItemId; count: number };

type Plot =
  | { kind: 'grass' | 'tilled' | 'ready' }
  | { kind: 'sown'; growth: 0 | 1; watered: boolean };

export type Farm = {
  day: number;
  coins: number;
  inventory: (Stack | null)[];
  deposits: Stack[];
  plots: Plot[];
};

export function newFarm(): Farm {
  const inventory = Array<Stack | null>(BAG_SLOTS).fill(null);
  inventory[0] = { item: 'turnip-seed', count: PLOT_COUNT };
  return {
    day: 1,
    coins: 0,
    inventory,
    deposits: [],
    plots: Array.from({ length: PLOT_COUNT }, () => ({ kind: 'grass' })),
  };
}

export function itemCount(farm: Farm, item: ItemId): number {
  return farm.inventory.find((stack) => stack?.item === item)?.count ?? 0;
}

function setSlot(
  inventory: Farm['inventory'], index: number, item: ItemId, count: number,
): Farm['inventory'] {
  const slots = inventory.slice();
  slots[index] = count > 0 ? { item, count } : null;
  return slots;
}

export function plotAction(farm: Farm, index: number): string {
  const plot = farm.plots[index];

  switch (plot.kind) {
    case 'grass':
      return 'Labrar tierra';
    case 'tilled':
      return itemCount(farm, 'turnip-seed') ? 'Sembrar nabo' : 'Semillas agotadas';
    case 'sown':
      return plot.watered ? 'Ya está regado' : 'Regar cultivo';
    case 'ready':
      return 'Cosechar nabo';
  }
}

export function workPlot(farm: Farm, index: number): { farm: Farm; message: string } {
  const plot = farm.plots[index];
  const plots = farm.plots.slice();

  switch (plot.kind) {
    case 'grass':
      plots[index] = { kind: 'tilled' };
      return { farm: { ...farm, plots }, message: 'Tierra preparada.' };
    case 'tilled': {
      const slot = farm.inventory.findIndex((stack) => stack?.item === 'turnip-seed');
      if (slot < 0) return { farm, message: 'Ya usaste todas las semillas.' };
      const seedStack = farm.inventory[slot]!;
      const inventory = setSlot(farm.inventory, slot, seedStack.item, seedStack.count - 1);
      plots[index] = { kind: 'sown', growth: 0, watered: false };
      return { farm: { ...farm, plots, inventory }, message: 'Nabo sembrado.' };
    }
    case 'sown':
      if (plot.watered) return { farm, message: 'Este cultivo ya está regado hoy.' };
      plots[index] = { ...plot, watered: true };
      return { farm: { ...farm, plots }, message: 'Cultivo regado.' };
    case 'ready': {
      const existingSlot = farm.inventory.findIndex((stack) => stack?.item === 'turnip');
      const slot = existingSlot >= 0 ? existingSlot : farm.inventory.indexOf(null);
      if (slot < 0) return { farm, message: 'Mochila llena. El nabo sigue listo para cosechar.' };

      const count = (farm.inventory[slot]?.count ?? 0) + 1;
      const inventory = setSlot(farm.inventory, slot, 'turnip', count);
      plots[index] = { kind: 'tilled' };
      return { farm: { ...farm, plots, inventory }, message: 'Nabo guardado en la mochila.' };
    }
  }
}

export function deposit(farm: Farm, item: ItemId, quantity: number): Farm {
  if (ITEMS[item].price === 0 || !Number.isInteger(quantity) || quantity < 1) return farm;
  const slot = farm.inventory.findIndex((stack) => stack?.item === item);
  const stack = farm.inventory[slot];
  if (!stack || quantity > stack.count) return farm;

  const inventory = setSlot(farm.inventory, slot, item, stack.count - quantity);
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

  return {
    ...farm,
    day: farm.day + 1,
    coins: farm.coins + salesTotal(farm),
    deposits: [],
    plots: farm.plots.map((plot) => {
      if (plot.kind !== 'sown' || !plot.watered) return plot;
      return plot.growth === 0
        ? { kind: 'sown', growth: 1, watered: false }
        : { kind: 'ready' };
    }),
  };
}
