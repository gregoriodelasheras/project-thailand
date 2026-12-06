import type { Cell } from './map.ts';

type RoomObject = { art: string; cell: Cell; width?: number };

type Shop = {
  label: string;
  origin: Cell;
  size: Cell;
  hours: readonly [number, number];
  npc: string;
  role: string;
  lines: readonly [string, string];
  furnishings: readonly RoomObject[];
};

export const shops = {
  restaurant: {
    label: 'Restaurante', origin: [2, 2], size: [12, 9], hours: [10, 22],
    npc: 'Luz', role: 'Cocinera',
    lines: ['Qué gusto verte. Descansemos un momento.', 'El pan y la infusión te devuelven energía para el camino.'],
    furnishings: [{ art: 'cabin-kitchen', cell: [2, 1], width: 2 }, { art: 'cabin-hearth', cell: [8, 1] },
      { art: 'cabin-table', cell: [3, 5] }, { art: 'cabin-table', cell: [8, 5] },
      { art: 'cabin-chair-left', cell: [2, 5] }, { art: 'cabin-chair-right', cell: [9, 5] }],
  },
  hall: {
    label: 'Ayuntamiento', origin: [10, 2], size: [12, 9], hours: [9, 16],
    npc: 'Mara', role: 'Alcaldesa',
    lines: ['Bienvenida. La plaza es nuestro lugar de encuentro.', 'Aquí puedes consultar el calendario y los avisos del pueblo.'],
    furnishings: [{ art: 'books', cell: [2, 1] }, { art: 'books', cell: [3, 1] }, { art: 'bulletin', cell: [9, 4] },
      { art: 'plant', cell: [9, 1] }, { art: 'cabin-chair-left', cell: [3, 5] }],
  },
  seeds: {
    label: 'Tienda de semillas', origin: [19, 2], size: [10, 8], hours: [8, 17],
    npc: 'Inés', role: 'Comerciante de semillas',
    lines: ['¿Qué brotará en tu granja esta temporada?', 'En los estantes encontrarás semillas aptas para la estación.'],
    furnishings: [{ art: 'seed-shelf', cell: [2, 1] }, { art: 'seed-shelf', cell: [7, 1] },
      { art: 'plant', cell: [2, 4] }, { art: 'plant', cell: [7, 5] }],
  },
  smith: {
    label: 'Herrería', origin: [2, 10], size: [10, 8], hours: [9, 17],
    npc: 'Vera', role: 'Herrera',
    lines: ['Deja que el hierro haga el trabajo pesado.', 'Te diré qué cambia en cada herramienta antes de mejorarla.'],
    furnishings: [{ art: 'forge', cell: [2, 1] }, { art: 'tools', cell: [7, 1] },
      { art: 'anvil', cell: [2, 5] }],
  },
  carpenter: {
    label: 'Carpintería', origin: [10, 10], size: [10, 8], hours: [8, 17],
    npc: 'Elías', role: 'Carpintero',
    lines: ['Una buena construcción empieza por medir el terreno.', 'Podemos usar el solar al noroeste de tu granja para el gallinero.'],
    furnishings: [{ art: 'workbench', cell: [2, 1] }, { art: 'tools', cell: [7, 1] },
      { art: 'log', cell: [2, 5] }, { art: 'plans', cell: [7, 4] }],
  },
  animals: {
    label: 'Tienda de animales', origin: [19, 10], size: [10, 8], hours: [8, 17],
    npc: 'Tomás', role: 'Ganadero',
    lines: ['Saluda a tus gallinas cada mañana y acuérdate de alimentarlas.', 'Una gallina necesita una plaza libre en el gallinero y una ración diaria.'],
    furnishings: [{ art: 'sack', cell: [2, 1] }, { art: 'sack', cell: [3, 1] },
      { art: 'egg-crate', cell: [7, 1] }, { art: 'sack', cell: [7, 5] }],
  },
} as const satisfies Record<string, Shop>;

export type ShopId = keyof typeof shops;
export const shopIds = Object.keys(shops) as ShopId[];
export const townSize = [25, 16] as const;
export const townGate: Cell = [24, 8];
export const townApproach: Cell = [23, 8];
export const noticeBoard: Cell = [9, 4];

export function isShop(id: string): id is ShopId {
  return Object.hasOwn(shops, id);
}

export function shopIsOpen(id: ShopId, minute: number): boolean {
  const [start, end] = shops[id].hours;
  return minute >= start * 60 && minute < end * 60;
}

export function shopDoor(id: ShopId): Cell {
  const [x, y] = shops[id].origin;
  return [x + 1, y + 3];
}

export function shopApproach(id: ShopId): Cell {
  const [x, y] = shopDoor(id);
  return [x, y + 1];
}

export function roomExit([width, height]: Cell): Cell {
  return [Math.floor(width / 2), height - 1];
}

export function roomApproach(size: Cell): Cell {
  const [x, y] = roomExit(size);
  return [x, y - 1];
}

export function villagerCell(id: ShopId): Cell {
  return [Math.floor(shops[id].size[0] / 2), 3];
}

export function shopFurniture(id: ShopId): readonly RoomObject[] {
  const [x] = villagerCell(id);
  const art = id === 'hall' ? 'desk' : 'counter';
  return [...shops[id].furnishings, { art, cell: [x - 2, 3], width: 2 },
    { art, cell: [x + 1, 3], width: 2 }];
}

export function isTownPath([x, y]: Cell): boolean {
  return (y === 8 && x >= 1 && x <= townGate[0]) || (y === 14 && x >= 1 && x <= 23) ||
    ((x === 1 || x === 15 || x === 23) && y >= 8 && y <= 14) ||
    ((x === 3 || x === 11 || x === 20) && y >= 6 && y <= 7) ||
    (x >= 9 && x <= 15 && y >= 7 && y <= 9);
}

export const fountain: Cell = [12, 7];
export const townFlowers: readonly Cell[] = [[6, 6], [8, 3], [16, 5], [18, 7], [6, 12], [8, 10], [16, 12], [22, 9]];
export const townTrees: readonly Cell[] = [[7, 4], [16, 4], [7, 12], [17, 12]];

export const coop = {
  origin: [-6, 1] as Cell, upperRight: [-3, 3] as Cell, door: [-4, 3] as Cell, approach: [-4, 4] as Cell,
  size: [10, 8] as Cell, nests: [[2, 2], [4, 2], [6, 2], [7, 2]] as readonly Cell[],
  furnishings: [{ art: 'sack', cell: [1, 4] }, { art: 'sack', cell: [8, 4] }] as readonly RoomObject[],
};

export const animals = {
  chicken: { label: 'Gallina', feed: 'feed', product: 'egg', building: 'coop', art: 'chicken' },
} as const;

export type Hen = { fed: boolean; egg: boolean };
export type WorldProgress = { coopLevel?: 1 | 2; hens?: readonly Hen[] };

export function coopCapacity(progress: WorldProgress): number {
  return (progress.coopLevel ?? 0) * 2;
}

export function inCoopFootprint([x, y]: Cell): boolean {
  return x >= coop.origin[0] && x <= coop.upperRight[0] && y >= coop.origin[1] && y <= coop.upperRight[1];
}
