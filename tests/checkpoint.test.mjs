import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bedside, spawn } from '../src/map.ts';
import { createCheckpointStore, SAVE_KEY } from '../src/checkpoint.ts';
import { newFarm, selectHotbar, sleep, useSelected } from '../src/farm.ts';
import { FarmClock, formatHour } from '../src/farm-time.ts';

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
  const { store, data } = memoryStore();
  const initial = { ...spawn, farm: newFarm() };
  assert.deepEqual(store.load(), { kind: 'new' });
  assert.equal(store.save(initial), true);
  assert.deepEqual(JSON.parse(data.get(SAVE_KEY)), { value: initial });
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

test('a day-three save keeps its progress and position at the former west gate', () => {
  const { store, data } = memoryStore();
  const farm = { ...newFarm(), day: 3, coins: 42, damage: { 'tree@1,8': 3 }, soil: { '7,9': { watered: false } } };
  const checkpoint = { ...spawn, farm, cell: [-1, 7] };
  store.save(checkpoint);
  const raw = data.get(SAVE_KEY);
  const clock = new FarmClock();
  clock.update(0);
  clock.update(70_000);
  assert.notEqual(formatHour(clock.minute), '06:00');
  clock.reset();
  assert.equal(formatHour(clock.minute), '06:00');
  assert.deepEqual(store.load(), { kind: 'saved', value: checkpoint });
  assert.equal(data.get(SAVE_KEY), raw);
});

test('a save at the old active gate moves one tile inward and retains resources', () => {
  const { store } = memoryStore();
  const farm = { ...newFarm(), day: 3, damage: { 'tree@15,3': 3, 'branch@2,5': 1, 'log@6,13': 1, 'tree@5,13': 2 } };
  const checkpoint = { ...spawn, farm, cell: [-8, 7] };
  assert.equal(store.save(checkpoint), true);
  assert.deepEqual(store.load(), { kind: 'saved', value: { ...checkpoint, cell: [-7, 7] } });
});

test('corrupt or unsupported data survives reads, and unavailable storage is recoverable', () => {
  const { store, data } = memoryStore();
  data.set(SAVE_KEY, '{');
  assert.deepEqual(store.load(), { kind: 'invalid' });
  assert.equal(data.get(SAVE_KEY), '{');
  data.set(SAVE_KEY, '{"value":{}}');
  assert.equal(store.load().kind, 'invalid');
  store.save({ ...spawn, farm: newFarm() });
  assert.equal(store.load().kind, 'saved');

  const blocked = createCheckpointStore(() => { throw new Error('Storage denied'); });
  assert.deepEqual(blocked.load(), { kind: 'unavailable' });
  assert.equal(blocked.save({ ...spawn, farm: newFarm() }), false);
});

test('only cultivable plots survive loading and their growth stays in place', () => {
  const { store, data } = memoryStore();
  const farm = newFarm();
  const crop = { watered: true, crop: { kind: 'turnip', growth: 1 } };
  farm.soil = {
    '7,9': crop,
    '8,10': { watered: false },
    '6,9': crop,
    '8,6': crop,
    '9,9': { watered: 'yes' },
  };
  const raw = JSON.stringify({ value: { ...spawn, cell: [6, 7], farm } });
  data.set(SAVE_KEY, raw);
  assert.deepEqual(store.load(), { kind: 'saved', value: {
    ...spawn, cell: [6, 7], farm: { ...farm, soil: { '7,9': crop, '8,10': { watered: false } } },
  } });
  assert.equal(data.get(SAVE_KEY), raw);
});

test('blocked positions use the front entrance and preserve the expanded inventory', () => {
  const { store } = memoryStore();
  const farm = newFarm();
  farm.inventory.push(null, { item: 'moon-catfish', count: 2 });
  farm.selectedSlot = 13;
  farm.coins = 36;
  farm.damage = { 'tree@1,3': 3, 'log@1,12': 1 };
  store.save({ ...spawn, farm, cell: [8, 5] });
  assert.deepEqual(store.load(), { kind: 'saved', value: { ...spawn, farm } });
  farm.damage = { 'unknown@0,0': 1 };
  store.save({ ...spawn, farm });
  assert.equal(store.load().kind, 'invalid');
});
