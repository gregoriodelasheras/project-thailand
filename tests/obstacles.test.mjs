import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALANCE } from '../src/balance.ts';
import { BAG_SLOTS, deposit, itemCount, newFarm, sleep, useSelected } from '../src/farm.ts';
import { farmSceneryTile, isBlocked, MAP_HEIGHT, Tile, obstacles, perimeter, terrainAt, tileAt, waterStarts, westExit } from '../src/map.ts';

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

test('the complete land perimeter draws exactly the fence cells that block travel', () => {
  const gateRow = westExit.cell[1];
  for (let row = -1; row <= MAP_HEIGHT; row++) {
    assert.equal(!!tileAt([-1, row]).fence, row !== gateRow);
    assert.equal(terrainAt([-1, row]), row === gateRow ? 'path' : 'obstacle');
    if (row >= 0 && row < MAP_HEIGHT) assert.equal(terrainAt([0, row]) === 'outside', false);
  }
  for (const [row, shore] of [[-1, waterStarts[0]], [MAP_HEIGHT, waterStarts.at(-1)]]) {
    for (let col = 0; col < shore; col++) assert.ok(tileAt([col, row]).fence);
    assert.equal(tileAt([shore, row]).fence, undefined);
    assert.equal(terrainAt([shore, row]), 'river');
  }
  for (const { cell } of perimeter) {
    assert.equal(isBlocked(cell), true);
  }
  assert.equal(tileAt(westExit.cell).ground, Tile.PathEdge);
  assert.equal(terrainAt([-2, gateRow]), 'outside');
  assert.equal(farmSceneryTile([-2, gateRow]), Tile.Shrub);
  assert.equal(terrainAt([17, 8]), 'river');
  assert.equal(terrainAt([18, 6]), 'river');
});
