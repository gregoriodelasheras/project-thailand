import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALANCE } from '../src/balance.ts';
import { BAG_SLOTS, deposit, itemCount, newFarm, sleep, useSelected } from '../src/farm.ts';
import { isBlocked, obstacles, perimeter, terrainAt, westExit } from '../src/map.ts';

test('the correct tool charges each hit and the last hit clears collision and stacks material', () => {
  for (const object of obstacles) {
    const { tool, hits, energy, item, count } = BALANCE.obstacles[object.kind];
    let farm = newFarm();
    farm.inventory[0] = { item: tool === 'axe' ? 'hammer' : 'axe' };
    assert.equal(useSelected(farm, object.cell).farm, farm);
    farm.inventory[0] = { item: tool };
    farm.inventory[6] = { item, count: 2 };
    for (let hit = 1; hit <= hits; hit++) {
      assert.equal(isBlocked(object.cell, farm.damage), true);
      const tired = { ...farm, energy: energy - 1 };
      assert.equal(useSelected(tired, object.cell).farm, tired);
      farm = useSelected(farm, object.cell).farm;
      assert.equal(farm.damage[object.id], hit);
      assert.equal(farm.energy, BALANCE.maxEnergy - energy * hit);
    }
    assert.equal(isBlocked(object.cell, farm.damage), false);
    assert.equal(itemCount(farm, item), count + 2);
    assert.equal(useSelected(farm, object.cell).farm, farm);
    assert.equal(deposit(farm, item, 1), farm);
    farm = sleep(farm, 1);
    farm.inventory[0] = { item: 'hoe' };
    assert.equal(useSelected(farm, object.cell).farm, farm);
  }
});

test('a full bag without a matching stack leaves the final strike and its cost unapplied', () => {
  const cell = [1, 3];
  let farm = { ...newFarm(), inventory: Array.from({ length: BAG_SLOTS }, () => ({ item: 'axe' })) };
  farm = useSelected(useSelected(farm, cell).farm, cell).farm;
  assert.equal(isBlocked(cell, farm.damage), true);
  assert.equal(useSelected(farm, cell).farm, farm);
  farm.inventory[6] = { item: 'wood', count: 5 };
  const cleared = useSelected(farm, cell).farm;
  assert.equal(itemCount(cleared, 'wood'), 10);
  assert.equal(isBlocked(cell, cleared.damage), false);
});

test('the perimeter blocks travel with a single land opening and an exposed riverbank', () => {
  for (const { cell } of perimeter) {
    assert.equal(isBlocked(cell), true);
    assert.ok(cell[1] === -1 || cell[1] === 15);
  }
  assert.equal(isBlocked(westExit.cell), false);
  assert.equal(isBlocked([-2, westExit.cell[1]]), true);
  assert.equal(terrainAt([17, 8]), 'river');
  assert.equal(terrainAt([18, 6]), 'river');
});
