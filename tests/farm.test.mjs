import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BAG_SLOTS, ITEMS, MAX_ENERGY, cycleHotbar, deposit, harvest, isMature, itemCount, newFarm,
  recoverEnergy, salesTotal, selectHotbar, sleep, swapSlots, useSelected,
} from '../src/farm.ts';
import { isBlocked, terrainAt } from '../src/map.ts';

const plot = [7, 9];
const river = [17, 7];

function use(farm, slot, cell = plot) {
  return useSelected(selectHotbar(farm, slot), cell).farm;
}

test('only the designated field allows tilling while the lawn and boards remain walkable', () => {
  const farm = newFarm();
  for (const cell of [plot, [9, 11], [14, 12]]) {
    assert.equal(terrainAt(cell), 'field');
    assert.equal(isBlocked(cell), false);
    assert.equal(use(farm, 0, cell).energy, MAX_ENERGY - ITEMS.hoe.energy);
  }
  for (const cell of [[4, 7], [5, 5], [5, 6], [11, 8], [1, 3], [9, 3], [17, 10], river, [-1, 5], [20, 7]]) {
    assert.equal(useSelected(farm, cell).farm, farm);
  }
  assert.equal(isBlocked([4, 7]), false);
  assert.equal(isBlocked([17, 10]), false);
  assert.equal(useSelected(farm, plot, 0, 'cabin').farm, farm);
});

test('only valid uses consume supplies and recovery is bounded', () => {
  let farm = newFarm();
  for (const slot of [1, 2, 3]) {
    const selected = selectHotbar(farm, slot);
    assert.equal(useSelected(selected, plot).farm, selected);
  }
  const tired = { ...farm, energy: ITEMS.hoe.energy - 1 };
  assert.equal(useSelected(tired, plot).farm, tired);

  farm = use(farm, 0);
  assert.equal(useSelected(farm, plot).farm, farm);
  farm = use(farm, 1);
  assert.equal(farm.energy, MAX_ENERGY - ITEMS.hoe.energy - ITEMS['watering-can'].energy);
  assert.equal(farm.inventory[1].water, ITEMS['watering-can'].capacity - 1);
  assert.equal(useSelected(farm, plot).farm, farm);
  farm = use(farm, 2);
  assert.equal(farm.soil['7,9'].watered, true);
  assert.equal(itemCount(farm, 'turnip-seed'), 5);
  assert.equal(useSelected(farm, plot).farm, farm);
  assert.equal(recoverEnergy(farm, 200).energy, MAX_ENERGY);
  assert.equal(recoverEnergy(farm, NaN), farm);
});

test('water stays at dawn, refills without energy, and cannot be spent when empty', () => {
  let farm = use(newFarm(), 0);
  farm = use(farm, 1);
  farm = sleep(farm, 1);
  assert.equal(farm.soil['7,9'].watered, false);
  assert.equal(farm.inventory[1].water, 5);
  assert.equal(farm.energy, MAX_ENERGY);
  const empty = { ...farm, inventory: farm.inventory.map((entry, index) =>
    index === 1 ? { item: 'watering-can', water: 0 } : entry) };
  assert.equal(useSelected(empty, plot).farm, empty);
  const tired = { ...empty, energy: 0 };
  const refilled = useSelected(tired, river).farm;
  assert.equal(refilled.inventory[1].water, 6);
  assert.equal(refilled.energy, 0);
  assert.equal(useSelected(refilled, river).farm, refilled);
  assert.equal(useSelected(refilled, plot).farm, refilled);
});

test('wet nights advance the crop and harvest preserves soil, sale and stack rules', () => {
  let farm = use(use(newFarm(), 0), 2);
  farm = sleep(use(farm, 1), 1);
  farm = sleep(farm, 2);
  assert.equal(farm.soil['7,9'].crop.growth, 1);
  farm = sleep(use(farm, 1), 3);
  assert.equal(isMature(farm.soil['7,9']), true);
  assert.equal(useSelected(farm, plot).farm, farm);

  const full = { ...farm, inventory: Array.from({ length: BAG_SLOTS }, () => ({ item: 'hoe' })) };
  assert.equal(harvest(full, plot).farm, full);
  const withStack = { ...full, inventory: [{ item: 'turnip', count: 2 }, ...full.inventory.slice(1)] };
  assert.equal(itemCount(harvest(withStack, plot).farm, 'turnip'), 3);
  farm = harvest(farm, plot).farm;
  assert.deepEqual(farm.soil['7,9'], { watered: false });
  assert.equal(itemCount(farm, 'turnip'), 1);
  assert.equal(deposit(farm, 'hoe', 1), farm);
  farm = deposit(farm, 'turnip', 1);
  assert.equal(farm.coins, 0);
  assert.equal(salesTotal(farm), 10);
  const dawn = sleep(farm, 4);
  assert.equal(dawn.coins, 10);
  assert.deepEqual(dawn.deposits, []);
  assert.equal(sleep(dawn, 4), dawn);
});

test('the quick bar shares every slot, skips empty slots when cycled, and removes spent seeds', () => {
  let farm = newFarm();
  assert.equal(cycleHotbar(farm, -1).selectedSlot, 5);
  farm = swapSlots(farm, 0, 6);
  assert.equal(farm.inventory[0], null);
  assert.deepEqual(farm.inventory[6], { item: 'hoe' });
  assert.equal(cycleHotbar(farm, 1).selectedSlot, 1);
  farm = swapSlots(farm, 6, 0);

  for (const cell of [[7, 9], [8, 9], [9, 9], [10, 9], [11, 9], [12, 9]]) {
    farm = use(use(farm, 0, cell), 2, cell);
  }
  assert.equal(farm.inventory[2], null);
  assert.equal(itemCount(farm, 'turnip-seed'), 0);
  assert.equal(cycleHotbar(farm, 1).selectedSlot, 3);
  assert.equal(selectHotbar(farm, 11).selectedSlot, 11);
  assert.equal(selectHotbar(farm, 12), farm);
  farm = { ...farm, inventory: [...farm.inventory, null] };
  farm = swapSlots(farm, 0, 12);
  assert.equal(cycleHotbar(selectHotbar(farm, 0), -1).selectedSlot, 12);
  assert.equal(selectHotbar(farm, 12).inventory[12].item, 'hoe');
});
