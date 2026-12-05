import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BAG_SLOTS, ITEMS, MAX_ENERGY, cycleHotbar, deposit, harvest, isMature, itemCount, newFarm,
  recoverEnergy, salesTotal, selectHotbar, sleep, swapSlots, useSelected,
} from '../src/farm.ts';
import { isBlocked, terrainAt } from '../src/map.ts';

const plot = [4, 7];
const river = [17, 7];

function use(farm, slot, cell = plot) {
  return useSelected(selectHotbar(farm, slot), cell).farm;
}

test('farmable grass is independent of walkability and old fixed plots', () => {
  assert.equal(terrainAt([9, 7]), 'grass');
  for (const cell of [plot, [9, 7], [14, 11]]) {
    assert.equal(terrainAt(cell), 'grass');
    assert.equal(isBlocked(cell), false);
    assert.equal(use(newFarm(), 0, cell).energy, MAX_ENERGY - ITEMS.hoe.energy);
    assert.equal(isBlocked(cell), false);
  }

  const farm = newFarm();
  for (const cell of [[6, 8], [5, 5], [8, 5], [1, 3], [9, 3], river, [-1, 5], [20, 7]]) {
    assert.equal(useSelected(farm, cell).farm, farm);
  }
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
  assert.equal(farm.soil['4,7'].watered, true);
  assert.equal(itemCount(farm, 'turnip-seed'), 5);
  assert.equal(useSelected(farm, plot).farm, farm);
  assert.equal(recoverEnergy(farm, 200).energy, MAX_ENERGY);
  assert.equal(recoverEnergy(farm, NaN), farm);
});

test('water stays at dawn, refills without energy, and cannot be spent when empty', () => {
  let farm = use(newFarm(), 0);
  farm = use(farm, 1);
  farm = sleep(farm, 1);
  assert.equal(farm.soil['4,7'].watered, false);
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
  assert.equal(farm.soil['4,7'].crop.growth, 1);
  farm = sleep(use(farm, 1), 3);
  assert.equal(isMature(farm.soil['4,7']), true);
  assert.equal(useSelected(farm, plot).farm, farm);

  const full = { ...farm, inventory: Array.from({ length: BAG_SLOTS }, () => ({ item: 'hoe' })) };
  assert.equal(harvest(full, plot).farm, full);
  const withStack = { ...full, inventory: [{ item: 'turnip', count: 2 }, ...full.inventory.slice(1)] };
  assert.equal(itemCount(harvest(withStack, plot).farm, 'turnip'), 3);
  farm = harvest(farm, plot).farm;
  assert.deepEqual(farm.soil['4,7'], { watered: false });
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

test('hotbar shares the first four slots, skips empty slots when cycled, and removes spent seeds', () => {
  let farm = newFarm();
  assert.equal(cycleHotbar(farm, -1).selectedSlot, 3);
  farm = swapSlots(farm, 0, 6);
  assert.equal(farm.inventory[0], null);
  assert.deepEqual(farm.inventory[6], { item: 'hoe' });
  assert.equal(cycleHotbar(farm, 1).selectedSlot, 1);
  farm = swapSlots(farm, 6, 0);

  for (const cell of [[4, 7], [9, 7], [10, 7], [11, 7], [12, 7], [13, 7]]) {
    farm = use(use(farm, 0, cell), 2, cell);
  }
  assert.equal(farm.inventory[2], null);
  assert.equal(itemCount(farm, 'turnip-seed'), 0);
  assert.equal(cycleHotbar(farm, 1).selectedSlot, 3);
  assert.equal(selectHotbar(farm, 4), farm);
});
