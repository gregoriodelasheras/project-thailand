import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bedside, fieldCells, spawn } from '../src/map.ts';
import { legacyTerrain } from '../src/legacy-farm.ts';
import { createCheckpointStore, SAVE_KEY } from '../src/checkpoint.ts';
import { newFarm, selectHotbar, sleep, useSelected } from '../src/farm.ts';

function memoryStore() {
  const data = new Map();
  return {
    data,
    store: createCheckpointStore(() => ({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
    })),
  };
}

test('checkpoint restores the previous dawn and round-trips cultivated soil and remaining water', () => {
  const { store } = memoryStore();
  const initial = { ...spawn, farm: newFarm() };
  assert.deepEqual(store.load(), { kind: 'new' });
  assert.equal(store.save(initial), true);
  const used = useSelected(initial.farm, [7, 9]).farm;
  const watered = useSelected(selectHotbar(used, 1), [7, 9]).farm;
  assert.deepEqual(store.load(), { kind: 'saved', value: initial });

  const dawn = { ...bedside, farm: sleep(watered, 1) };
  assert.equal(store.save(dawn), true);
  const loaded = store.load();
  assert.equal(loaded.kind, 'saved');
  assert.equal(loaded.value.farm.day, 2);
  assert.equal(loaded.value.farm.energy, 100);
  assert.equal(loaded.value.farm.inventory[1].water, 5);
  assert.deepEqual(loaded.value.farm.soil['7,9'], { watered: false });
  assert.deepEqual(loaded.value.cell, bedside.cell);
  assert.equal(loaded.value.map, 'cabin');
});

test('corrupt or unsupported data survives reads, and unavailable storage is recoverable', () => {
  const { store, data } = memoryStore();
  data.set(SAVE_KEY, '{');
  assert.deepEqual(store.load(), { kind: 'invalid' });
  assert.equal(data.get(SAVE_KEY), '{');
  data.set(SAVE_KEY, '{"version":2,"value":{}}');
  assert.equal(store.load().kind, 'invalid');
  store.save({ ...spawn, farm: { ...newFarm(), soil: { '5,5': { watered: true } } } });
  assert.equal(store.load().kind, 'invalid');

  const blocked = createCheckpointStore(() => { throw new Error('Storage denied'); });
  assert.deepEqual(blocked.load(), { kind: 'unavailable' });
  assert.equal(blocked.save({ ...spawn, farm: newFarm() }), false);
});

test('a v1 dawn adds tools in new slots and relocates the existing crop', () => {
  const { data, store } = memoryStore();
  const inventory = [
    { item: 'turnip', count: 12 }, null, { item: 'watering-can', water: 3 }, { item: 'turnip-seed', count: 6 },
    null, { item: 'hoe' }, null, null,
  ];
  const old = { farm: {
    day: 85, coins: 40, energy: 96, selectedSlot: 2, inventory, deposits: [],
    soil: { '0,7': { watered: false, crop: { kind: 'turnip', growth: 1 } } },
  }, cell: [0, 7], direction: 'left' };
  const raw = JSON.stringify({ version: 1, value: old });
  data.set(SAVE_KEY, raw);
  const loaded = store.load();
  assert.equal(loaded.kind, 'saved');
  assert.deepEqual(loaded.value, { ...old, map: 'farm', farm: {
    ...old.farm, inventory: [...inventory, { item: 'hammer' }, { item: 'axe' }, { item: 'rod' }, null], damage: {},
    soil: { '7,9': old.farm.soil['0,7'] },
  } });
  assert.equal(data.get(SAVE_KEY), raw);
  store.save(loaded.value);
  assert.equal(JSON.parse(data.get(SAVE_KEY)).version, 3);
  assert.deepEqual(store.load(), loaded);
});

test('v3 keeps obstacle damage and stacked resources, and rejects blocked save positions', () => {
  const { store } = memoryStore();
  const farm = newFarm();
  farm.inventory[6] = { item: 'wood', count: 5 };
  farm.inventory[7] = { item: 'stone', count: 3 };
  farm.inventory[8] = { item: 'moon-catfish', count: 2 };
  farm.damage = { 'tree@1,3': 3, 'log@1,12': 1 };
  const value = { farm, map: 'farm', cell: [1, 3], direction: 'down' };
  store.save(value);
  assert.deepEqual(store.load(), { kind: 'saved', value });
  farm.damage['tree@1,3'] = 2;
  store.save(value);
  assert.equal(store.load().kind, 'invalid');
  farm.damage = { 'unknown@0,0': 1 };
  store.save(value);
  assert.equal(store.load().kind, 'invalid');
});


test('v2 moves crops under the new house, keeps occupied field plots, and uses a safe porch', () => {
  const { store, data } = memoryStore();
  const farm = newFarm();
  farm.soil = {
    '8,6': { watered: true, crop: { kind: 'turnip', growth: 1 } },
    '1,8': { watered: false, crop: { kind: 'turnip', growth: 2 } },
    '7,9': { watered: false, crop: { kind: 'turnip', growth: 0 } },
    '2,7': { watered: true },
  };
  farm.damage = { 'tree@1,8': 3, 'large-rock@6,11': 1 };
  const raw = JSON.stringify({ version: 2, value: { farm, cell: [5, 6], direction: 'up' } });
  data.set(SAVE_KEY, raw);
  const result = store.load();
  assert.deepEqual(result, { kind: 'saved', value: {
    ...spawn, farm: { ...farm, soil: { '7,9': farm.soil['7,9'], '8,9': farm.soil['8,6'], '9,9': farm.soil['1,8'] } },
  } });
  assert.equal(data.get(SAVE_KEY), raw);
});

test('an over-capacity v2 save is preserved for recovery', () => {
  const { store, data } = memoryStore();
  const farm = newFarm();
  for (let row = 0; row < 15; row++) {
    for (let column = 0; column < 20; column++) {
      const cell = [column, row];
      if (legacyTerrain(cell, {}) === 'grass' && Object.keys(farm.soil).length <= fieldCells.length) {
        farm.soil[cell.join(',')] = { watered: false, crop: { kind: 'turnip', growth: 1 } };
      }
    }
  }
  const raw = JSON.stringify({ version: 2, value: { farm, cell: [5, 7], direction: 'up' } });
  data.set(SAVE_KEY, raw);
  assert.equal(store.load().kind, 'incompatible');
  assert.equal(data.get(SAVE_KEY), raw);
});
