import { BALANCE } from './balance.ts';
import { cellKey, isMature, ITEMS, type Farm, type ItemId } from './farm.ts';
import { isShop, noticeBoard, villagerCell } from './village.ts';
import { chest, henIndexAt, inMap, isBed, obstacleAt, portalAt, sameCell, terrainAt, TERRAIN, type Cell, type MapId } from './map.ts';

export type ToolOrder = { slot: number; item: ItemId; obstacleId?: string; automatic?: boolean };
export type WorldOrder =
  | { kind: 'walk'; cell: Cell }
  | { kind: 'interact'; cell: Cell }
  | { kind: 'tool' | 'confirm' | 'shore'; cell: Cell; tool: ToolOrder }
  | { kind: 'reject'; cell: Cell; message: string }
  | { kind: 'ignore' };

function autoTool(farm: Farm, cell: Cell, item: ItemId, obstacleId?: string): WorldOrder {
  const slot = farm.inventory.findIndex((entry) => entry?.item === item);
  if (slot < 0) return { kind: 'reject', cell, message: 'Necesitas: ' + ITEMS[item].name + '.' };
  return { kind: 'tool', cell, tool: { slot, item, automatic: true, obstacleId } };
}

export function resolvePoint(farm: Farm, cell: Cell, map: MapId = 'farm'): WorldOrder {
  if (!inMap(cell, map)) return { kind: 'ignore' };
  if (portalAt(map, cell, farm)) return { kind: 'interact', cell };
  if (map !== 'farm') {
    const entity = (map === 'cabin' && isBed(cell)) || (map === 'hall' && sameCell(cell, noticeBoard)) ||
      (map === 'coop' && henIndexAt(cell, farm) !== -1) || (isShop(map) && sameCell(cell, villagerCell(map)));
    return { kind: entity ? 'interact' : 'walk', cell };
  }
  if (sameCell(cell, chest)) return { kind: 'interact', cell };
  const obstacle = obstacleAt(cell, farm.damage);
  if (obstacle) return autoTool(farm, cell, BALANCE.obstacles[obstacle.kind].tool, obstacle.id);

  const soil = farm.soil[cellKey(cell)];
  if (isMature(soil)) return { kind: 'interact', cell };
  if (soil?.crop && !soil.watered) return autoTool(farm, cell, 'watering-can');

  const terrain = TERRAIN[terrainAt(cell, farm.damage, map, farm)];
  const slot = farm.selectedSlot;
  const item = farm.inventory[slot]?.item;
  if (terrain.fishable || terrain.refillsWater) {
    return item === 'rod' || item === 'watering-can' ? { kind: 'shore', cell, tool: { slot, item } } : { kind: 'ignore' };
  }

  if (!item) return { kind: 'walk', cell };
  if ((item === 'hoe' && terrain.tillable && !soil) ||
      (ITEMS[item].kind === 'seed' && soil && !soil.crop) ||
      (item === 'watering-can' && soil && !soil.crop && !soil.watered)) {
    return { kind: 'confirm', cell, tool: { slot, item } };
  }

  return { kind: 'walk', cell };
}
