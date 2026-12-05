import assert from 'node:assert/strict';
import { test } from 'node:test';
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
  const initial = { farm: newFarm(), cell: [5, 7], direction: 'down' };
  assert.deepEqual(store.load(), { kind: 'new' });
  assert.equal(store.save(initial), true);
  const used = useSelected(initial.farm, [4, 7]).farm;
  const watered = useSelected(selectHotbar(used, 1), [4, 7]).farm;
  assert.deepEqual(store.load(), { kind: 'saved', value: initial });

  const dawn = { farm: sleep(watered, 1), cell: [5, 6], direction: 'up' };
  assert.equal(store.save(dawn), true);
  const loaded = store.load();
  assert.equal(loaded.kind, 'saved');
  assert.equal(loaded.value.farm.day, 2);
  assert.equal(loaded.value.farm.energy, 100);
  assert.equal(loaded.value.farm.inventory[1].water, 5);
  assert.deepEqual(loaded.value.farm.soil['4,7'], { watered: false });
  assert.deepEqual(loaded.value.cell, [5, 6]);
});

test('corrupt or unsupported data survives reads, and unavailable storage is recoverable', () => {
  const { store, data } = memoryStore();
  data.set(SAVE_KEY, '{');
  assert.deepEqual(store.load(), { kind: 'invalid' });
  assert.equal(data.get(SAVE_KEY), '{');
  data.set(SAVE_KEY, '{"version":2,"value":{}}');
  assert.equal(store.load().kind, 'invalid');
  store.save({ farm: { ...newFarm(), soil: { '5,5': { watered: true } } }, cell: [5, 6], direction: 'up' });
  assert.equal(store.load().kind, 'invalid');

  const blocked = createCheckpointStore(() => { throw new Error('Storage denied'); });
  assert.deepEqual(blocked.load(), { kind: 'unavailable' });
  assert.equal(blocked.save({ farm: newFarm(), cell: [5, 7], direction: 'down' }), false);
});

test('a v1 dawn adds tools in new slots and keeps all old positions and progress', () => {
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
  assert.deepEqual(loaded.value, { ...old, farm: {
    ...old.farm, inventory: [...inventory, { item: 'hammer' }, { item: 'axe' }, { item: 'rod' }, null], damage: {},
  } });
  assert.equal(data.get(SAVE_KEY), raw);
  store.save(loaded.value);
  assert.equal(JSON.parse(data.get(SAVE_KEY)).version, 2);
  assert.deepEqual(store.load(), loaded);
});

test('v2 keeps partial and completed damage, cleared soil and stacked resources', () => {
  const { store } = memoryStore();
  const farm = newFarm();
  farm.inventory[6] = { item: 'wood', count: 5 };
  farm.inventory[7] = { item: 'stone', count: 3 };
  farm.inventory[8] = { item: 'moon-catfish', count: 2 };
  farm.damage = { 'tree@1,3': 3, 'log@1,12': 1 };
  farm.soil['1,3'] = { watered: false };
  const value = { farm, cell: [1, 3], direction: 'down' };
  store.save(value);
  assert.deepEqual(store.load(), { kind: 'saved', value });
  farm.damage['tree@1,3'] = 2;
  store.save(value);
  assert.equal(store.load().kind, 'invalid');
  farm.damage = { 'unknown@0,0': 1 };
  store.save(value);
  assert.equal(store.load().kind, 'invalid');
});
