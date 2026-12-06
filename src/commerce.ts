import { addStack, cropInSeason, CROPS, ITEMS, itemCount, removeStack, type Farm, type ItemId, type Stack, type ToolId } from './farm.ts';
import { doorstep, farmApproach, isBlocked } from './map.ts';
import { findPath } from './navigation.ts';
import { animals, coop, coopCapacity, shopIsOpen, type ShopId } from './village.ts';

type Cost = { coins: number; wood?: number; stone?: number };
type Service = { id: string; label: string; art: string; description: string } & Cost & (
  { kind: 'goods'; item: Stack['item'] } | { kind: 'tool'; item: ToolId } | { kind: 'build'; level: 1 | 2 } | { kind: 'animal' }
);

function goods(item: Stack['item'], coins: number, description: string): Service {
  return { id: item, kind: 'goods', item, label: ITEMS[item].name, art: item, coins, description };
}

function upgrade(item: ToolId, cost: Cost, description: string): Service {
  return { id: item, kind: 'tool', item, label: 'Mejorar ' + ITEMS[item].name.toLowerCase(), art: item, description, ...cost };
}

function seed(item: 'turnip-seed' | 'tomato-seed' | 'pumpkin-seed', coins: number): Service {
  const crop = CROPS[ITEMS[item].crop];
  return goods(item, coins, (crop.season ?? 'Todo el año') + ' · ' + crop.wateredNights +
    ' noches de riego · Venta de la cosecha: ' + ITEMS[crop.harvest].price + ' monedas.');
}

export const catalog: Record<ShopId, readonly Service[]> = {
  seeds: [seed('turnip-seed', 4), seed('tomato-seed', 8), seed('pumpkin-seed', 12)],
  restaurant: [goods('bread', 8, 'Recupera ' + ITEMS.bread.recovery + ' de energía.'),
    goods('tea', 6, 'Recupera ' + ITEMS.tea.recovery + ' de energía.')],
  smith: [
    upgrade('hoe', { coins: 25, wood: 2 }, 'Gasta 3 de energía al labrar.'),
    upgrade('watering-can', { coins: 35, wood: 2, stone: 1 }, 'Aumenta la capacidad a 10 cargas.'),
    upgrade('hammer', { coins: 30, stone: 1 }, 'Gasta 3 de energía por golpe.'),
    upgrade('axe', { coins: 30, wood: 2, stone: 1 }, 'Ahorra 1 de energía por golpe.'),
    upgrade('rod', { coins: 30, wood: 2 }, 'Gasta 2 de energía al lanzar.'),
  ],
  carpenter: [
    { id: 'coop', kind: 'build', level: 1, label: 'Construir gallinero', art: 'coop-icon', coins: 120, wood: 10, stone: 2,
      description: 'Dos plazas. Se construye en el solar noroeste de la granja.' },
    { id: 'coop-extension', kind: 'build', level: 2, label: 'Ampliar gallinero', art: 'coop-icon', coins: 180, wood: 6, stone: 1,
      description: 'Requiere un gallinero. Amplía la capacidad de dos a cuatro gallinas.' },
  ],
  animals: [
    { id: 'chicken', kind: 'animal', label: animals.chicken.label, art: animals.chicken.art, coins: 25,
      description: 'Necesita una plaza libre. Con una ración al día puede poner un huevo.' },
    goods('feed', 3, 'Una ración para alimentar a una gallina.'),
  ],
  hall: [],
};

export function offers(shop: ShopId, farm: Farm): readonly Service[] {
  return catalog[shop].filter(offer => {
    if (offer.kind !== 'goods') return true;
    const item = ITEMS[offer.item];
    return item.kind !== 'seed' || cropInSeason(item.crop, farm.day);
  });
}

export function offerIcon(offer: Service): ItemId | 'coop-icon' | 'chicken' {
  return offer.kind === 'build' ? 'coop-icon' : offer.kind === 'animal' ? 'chicken' : offer.item;
}

export function describeCost(offer: Service, quantity: number): string {
  const parts = [offer.coins * quantity + ' monedas'];
  if (offer.wood) parts.push(offer.wood * quantity + ' madera');
  if (offer.stone) parts.push(offer.stone * quantity + ' piedra');
  return parts.join(' · ');
}

function canBuild(farm: Farm): boolean {
  for (let y = coop.origin[1]; y <= coop.upperRight[1]; y++) {
    for (let x = coop.origin[0]; x <= coop.upperRight[0]; x++) {
      if (farm.soil[x + ',' + y] || isBlocked([x, y], farm.damage, 'farm', farm)) return false;
    }
  }
  const proposed = { ...farm, coopLevel: 1 as const };
  return [coop.approach, farmApproach, [7, 9] as const, [24, 10] as const].every(cell =>
    !!findPath(doorstep, [cell], farm.damage, 'farm', proposed));
}

export function purchase(farm: Farm, shop: ShopId, id: string, quantity: number, minute: number): { farm: Farm; message: string } {
  const fail = (message: string) => ({ farm, message });
  if (!shopIsOpen(shop, minute)) return fail('El establecimiento está cerrado.');
  const offer = offers(shop, farm).find(offer => offer.id === id);
  if (!offer) return fail('El producto no está disponible en esta estación.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > (offer.kind === 'goods' || offer.kind === 'animal' ? 99 : 1)) {
    return fail('Cantidad no válida.');
  }
  if (offer.kind === 'tool') {
    if (farm.upgrades?.[offer.item]) return fail('Esta herramienta ya está mejorada.');
    if (!farm.inventory.some(slot => slot?.item === offer.item)) return fail('La herramienta no está en tu mochila.');
  }
  if (offer.kind === 'build') {
    if (offer.level === 1 && (farm.coopLevel || !canBuild(farm))) return fail('El gallinero ya existe o el solar está ocupado.');
    if (offer.level === 2 && farm.coopLevel !== 1) return fail('Necesitas un gallinero sin ampliar.');
  }
  if (offer.kind === 'animal') {
    if (!farm.coopLevel) return fail('Necesitas un gallinero.');
    if ((farm.hens?.length ?? 0) + quantity > coopCapacity(farm)) return fail('El gallinero no tiene suficientes plazas.');
  }
  if (farm.coins < offer.coins * quantity) return fail('No tienes suficientes monedas.');
  if (itemCount(farm, 'wood') < (offer.wood ?? 0) * quantity || itemCount(farm, 'stone') < (offer.stone ?? 0) * quantity) {
    return fail('No tienes suficientes materiales.');
  }
  let next: Farm = { ...farm, coins: farm.coins - offer.coins * quantity };
  next = { ...next, inventory: removeStack(next, 'wood', (offer.wood ?? 0) * quantity)! };
  next = { ...next, inventory: removeStack(next, 'stone', (offer.stone ?? 0) * quantity)! };
  if (offer.kind === 'goods') {
    if (!Number.isSafeInteger(itemCount(next, offer.item) + quantity)) return fail('La pila está llena.');
    const inventory = addStack(next, offer.item, quantity);
    if (!inventory) return fail('Mochila llena.');
    next.inventory = inventory;
  } else if (offer.kind === 'tool') {
    next.upgrades = { ...next.upgrades, [offer.item]: 1 };
  } else if (offer.kind === 'build') {
    next.coopLevel = offer.level;
  } else {
    next.hens = [...(farm.hens ?? []), ...Array.from({ length: quantity }, () => ({ fed: false, egg: false }))];
  }
  const completed = offer.kind === 'tool' ? 'Mejora aplicada.' : offer.kind === 'build' ? 'Obra terminada en la granja.' : 'Compra realizada.';
  return { farm: next, message: completed + ' Se guardará al amanecer.' };
}
