import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolvePoint } from '../src/interaction.ts';
import { MAX_ENERGY, newFarm, selectHotbar, useSelected } from '../src/farm.ts';

test('tapping obstacles equips an available tool from the full inventory without reordering it', () => {
  let farm = newFarm();
  const tree = [1, 3];
  const rock = [6, 11];
  const axe = resolvePoint(farm, tree);
  assert.equal(axe.kind, 'tool');
  assert.deepEqual(axe.tool, { item: 'axe', slot: 5, obstacleId: 'tree@1,3', automatic: true });
  assert.equal(resolvePoint(farm, rock).tool.item, 'hammer');
  farm = useSelected(farm, tree, axe.tool.slot).farm;
  assert.equal(farm.damage['tree@1,3'], 1);
  assert.equal(farm.selectedSlot, 0);
  assert.equal(farm.inventory[5].item, 'axe');
  farm.inventory[5] = null;
  assert.equal(resolvePoint(farm, tree).kind, 'reject');
});

test('mature crops and other interactions take priority over the selected manual tool', () => {
  let farm = newFarm();
  const cell = [7, 9];
  assert.equal(resolvePoint(farm, cell).kind, 'confirm');
  assert.equal(farm.energy, MAX_ENERGY);
  assert.equal(resolvePoint(farm, [8, 6]).kind, 'interact');
  assert.equal(resolvePoint(farm, [5, 6]).kind, 'interact');
  farm = useSelected(farm, cell).farm;
  assert.equal(resolvePoint(selectHotbar(farm, 2), cell).kind, 'confirm');
  farm.soil['7,9'] = { watered: false, crop: { kind: 'turnip', growth: 1 } };
  const water = resolvePoint(farm, cell);
  assert.equal(water.tool.item, 'watering-can');
  farm = useSelected(farm, cell, water.tool.slot).farm;
  assert.equal(farm.inventory[1].water, 5);
  assert.equal(farm.selectedSlot, 0);
  assert.equal(resolvePoint(farm, cell).kind, 'walk');
  farm.soil['7,9'].crop.growth = 2;
  assert.equal(resolvePoint(farm, cell).kind, 'interact');
});

test('water only uses the manually selected can or rod', () => {
  const farm = newFarm();
  const water = [24, 8];
  assert.equal(resolvePoint(farm, water).kind, 'ignore');
  for (const [slot, item] of [[1, 'watering-can'], [3, 'rod']]) {
    assert.deepEqual(resolvePoint(selectHotbar(farm, slot), water),
      { kind: 'shore', cell: water, tool: { slot, item } });
  }
});


test('the cabin doorway and bed take precedence only within their respective maps', () => {
  const farm = newFarm();
  assert.equal(resolvePoint(farm, [5, 7], 'cabin').kind, 'interact');
  assert.equal(resolvePoint(farm, [5, 7]).kind, 'walk');
  assert.equal(resolvePoint(farm, [1, 2], 'cabin').kind, 'interact');
  assert.equal(resolvePoint(farm, [1, 2]).kind, 'walk');
  assert.equal(resolvePoint(farm, [5, 3], 'cabin').kind, 'walk');
});
