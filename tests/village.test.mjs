import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCheckpointStore, SAVE_KEY } from '../src/checkpoint.ts';
import { catalog, offers, purchase } from '../src/commerce.ts';
import { careForHen, consumeFood, deposit, harvest, itemCount, newFarm, selectHotbar, sleep, useSelected, wateringCapacity } from '../src/farm.ts';
import { resolvePoint } from '../src/interaction.ts';
import { isBlocked, portalAt, spawn, terrainAt } from '../src/map.ts';
import { findPath, neighbors } from '../src/navigation.ts';
import {
  coop, roomApproach, roomExit, shopApproach, shopDoor, shopIds, shopIsOpen, shops, townApproach, townGate, villagerCell,
} from '../src/village.ts';

test('village portals round-trip and each NPC has a reachable interaction tile', () => {
  assert.deepEqual(portalAt('town', townGate).arrival, { map: 'farm', cell: [-7, 7], direction: 'right' });
  const routes = new Map();
  for (const id of shopIds) {
    const reach = findPath(townApproach, [shopApproach(id)], {}, 'town');
    assert.ok(reach, id);
    routes.set(id, reach.length);
    const portal = portalAt('town', shopDoor(id));
    assert.equal(portal.shop, id);
    assert.equal(portal.arrival.map, id);
    assert.deepEqual(portalAt(id, roomExit(shops[id].size)).arrival, { map: 'town', cell: shopApproach(id), direction: 'down' });
    const npc = villagerCell(id);
    assert.equal(isBlocked(npc, {}, id), true);
    assert.ok(findPath(roomApproach(shops[id].size), neighbors(npc), {}, id), id);
    assert.equal(resolvePoint(newFarm(), npc, id).kind, 'interact');
  }
  for (const id of ['hall', 'restaurant', 'smith', 'carpenter']) {
    assert.ok(routes.get('seeds') < routes.get(id) && routes.get('animals') < routes.get(id));
  }
  assert.equal(terrainAt([12, 8], {}, 'town'), 'obstacle');
  assert.equal(terrainAt([25, 8], {}, 'town'), 'outside');
});

test('shop hours include opening, exclude closing and repeat each day', () => {
  for (const id of shopIds) {
    const [start, end] = shops[id].hours;
    assert.equal(shopIsOpen(id, start * 60 - 1), false);
    assert.equal(shopIsOpen(id, start * 60), true);
    assert.equal(shopIsOpen(id, end * 60 - 1), true);
    assert.equal(shopIsOpen(id, end * 60), false);
    assert.equal(shopIsOpen(id, 26 * 60), false);
  }
});

test('commerce validates price, stock, hour, quantity and capacity before committing', () => {
  const start = { ...newFarm(), coins: 12, inventory: [{ item: 'turnip-seed', count: 2 }] };
  assert.equal(purchase(start, 'seeds', 'turnip-seed', 3, 420).farm, start);
  assert.equal(purchase(start, 'seeds', 'tomato-seed', 1, 480).farm, start);
  assert.equal(purchase(start, 'seeds', 'turnip-seed', 1.5, 480).farm, start);
  assert.equal(purchase(start, 'restaurant', 'tea', 1, 600).farm, start);
  assert.equal(purchase(start, 'seeds', 'turnip-seed', 4, 480).farm, start);
  const bought = purchase(start, 'seeds', 'turnip-seed', 3, 480).farm;
  assert.equal(bought.coins, 0);
  assert.equal(itemCount(bought, 'turnip-seed'), 5);
  assert.equal(itemCount(start, 'turnip-seed'), 2);
});

test('new seeds are available and plantable in their season and a planted crop survives the change', () => {
  for (const [day, crop, nights] of [[56, 'tomato', 4], [84, 'pumpkin', 5]]) {
    let farm = { ...newFarm(), day, coins: 25 };
    const id = crop + '-seed';
    assert.ok(offers('seeds', farm).find(offer => offer.id === id));
    farm = purchase(farm, 'seeds', id, 1, 480).farm;
    farm = { ...selectHotbar(farm, 6), soil: { '7,9': { watered: false } } };
    assert.equal(useSelected({ ...farm, day: day + 1 }, [7, 9]).effect, undefined);
    farm = useSelected(farm, [7, 9]).farm;
    for (let night = 0; night < nights; night++) {
      const patch = { ...farm.soil['7,9'], watered: true };
      farm = sleep({ ...farm, soil: { '7,9': patch } }, farm.day);
    }
    assert.equal(harvest(farm, [7, 9]).harvestItem, crop);
    assert.equal(itemCount(harvest(farm, [7, 9]).farm, crop), 1);
  }
});

test('both foods recover configured energy, consume once through a slot, and stay at maximum', () => {
  let farm = { ...newFarm(), coins: 20, energy: 90 };
  farm = purchase(farm, 'restaurant', 'bread', 1, 600).farm;
  farm = purchase(farm, 'restaurant', 'tea', 1, 600).farm;
  farm = useSelected(farm, [0, 0], 6, 'town').farm;
  assert.equal(farm.energy, 100);
  assert.equal(itemCount(farm, 'bread'), 0);
  assert.equal(consumeFood(farm, 7).farm, farm);
  assert.equal(consumeFood({ ...farm, energy: 60 }, 7).farm.energy, 68);
});

function stockedFarm() {
  const farm = { ...newFarm(), coins: 1000 };
  farm.inventory[6] = { item: 'wood', count: 30 };
  farm.inventory[7] = { item: 'stone', count: 6 };
  return farm;
}

test('upgrade catalog consumes exactly the spare stone and affects all five actions', () => {
  let farm = stockedFarm();
  for (const offer of catalog.smith) {
    const result = purchase(farm, 'smith', offer.id, 1, 540);
    assert.notEqual(result.farm, farm);
    farm = result.farm;
    assert.equal(purchase(farm, 'smith', offer.id, 1, 540).farm, farm);
  }
  assert.equal(itemCount(farm, 'stone'), 3);
  assert.equal(farm.inventory[1].water, 6);
  assert.equal(wateringCapacity(farm), 10);
  assert.equal(useSelected(farm, [25, 10], 1).farm.inventory[1].water, 10);
  for (const [slot, cell, energy] of [[0, [7, 9], 3], [3, [25, 10], 2], [4, [14, 4], 3], [5, [1, 3], 3]]) {
    assert.equal(useSelected(farm, cell, slot).farm.energy, 100 - energy);
  }
});

test('chicken purchase requires a building and the nightly sale cycle preserves pending eggs', () => {
  let farm = stockedFarm();
  assert.equal(purchase(farm, 'animals', 'chicken', 1, 480).farm, farm);
  const blocked = { ...farm, soil: { '-6,1': { watered: false } } };
  assert.equal(purchase(blocked, 'carpenter', 'coop', 1, 480).farm, blocked);
  farm = purchase(farm, 'carpenter', 'coop', 1, 480).farm;
  assert.equal(farm.coopLevel, 1);
  assert.equal(terrainAt(coop.door, {}, 'farm', farm), 'portal');
  assert.ok(findPath(spawn.cell, [coop.approach], {}, 'farm', farm));
  assert.equal(purchase(farm, 'animals', 'chicken', 3, 480).farm, farm);
  farm = purchase(farm, 'animals', 'chicken', 2, 480).farm;
  farm = purchase(farm, 'animals', 'feed', 2, 480).farm;
  farm = careForHen(farm, 0, 'feed').farm;
  assert.equal(careForHen(farm, 0, 'feed').farm, farm);
  farm = sleep(farm, farm.day);
  assert.deepEqual(farm.hens, [{ fed: false, egg: true }, { fed: false, egg: false }]);
  const full = { ...farm, inventory: farm.inventory.map(slot => slot ?? { item: 'rod' }) };
  assert.equal(careForHen(full, 0, 'collect').farm, full);
  farm = sleep(farm, farm.day);
  assert.equal(farm.hens[0].egg, true);
  farm = careForHen(farm, 0, 'collect').farm;
  farm = deposit(farm, 'egg', 1);
  const money = farm.coins;
  farm = sleep(farm, farm.day);
  assert.equal(farm.coins, money + 12);
  farm = purchase(farm, 'carpenter', 'coop-extension', 1, 480).farm;
  assert.equal(farm.coopLevel, 2);
  assert.equal(purchase(farm, 'animals', 'chicken', 2, 480).farm.hens.length, 4);
});

test('dawn checkpoint round-trips upgrades, tool water, animals and inventory', () => {
  let raw;
  const store = createCheckpointStore(() => ({ getItem: () => raw, setItem: (key, value) => {
    assert.equal(key, SAVE_KEY);
    raw = value;
  } }));
  let farm = stockedFarm();
  farm = purchase(farm, 'smith', 'watering-can', 1, 540).farm;
  farm = useSelected(farm, [25, 10], 1).farm;
  farm = purchase(farm, 'carpenter', 'coop', 1, 480).farm;
  farm = purchase(farm, 'animals', 'chicken', 1, 480).farm;
  farm = purchase(farm, 'animals', 'feed', 1, 480).farm;
  farm = careForHen(farm, 0, 'feed').farm;
  farm = sleep(farm, farm.day);
  const value = { ...spawn, farm };
  assert.equal(store.save(value), true);
  assert.deepEqual(store.load(), { kind: 'saved', value });
});

test('a new farm can fund its first gallina from starter crops and sell the first egg', () => {
  let farm = newFarm();
  for (const cell of [[1, 3], [8, 2]]) {
    for (let hit = 0; hit < 3; hit++) farm = useSelected(farm, cell, 5).farm;
  }
  farm = useSelected(farm, [14, 4], 4).farm;
  assert.equal(itemCount(farm, 'wood'), 10);
  assert.equal(itemCount(farm, 'stone'), 2);
  const field = Array.from({ length: 6 }, (_, index) => [7 + index, 9]);
  for (let round = 0; round < 4; round++) {
    if (round > 0) farm = purchase(farm, 'seeds', 'turnip-seed', 6, 480).farm;
    const seeds = farm.inventory.findIndex(slot => slot?.item === 'turnip-seed');
    for (const cell of field) {
      if (round === 0) farm = useSelected(farm, cell, 0).farm;
      farm = useSelected(farm, cell, seeds).farm;
    }
    for (let night = 0; night < 2; night++) {
      farm = useSelected(farm, [25, 10], 1).farm;
      for (const cell of field) farm = useSelected(farm, cell, 1).farm;
      farm = sleep(farm, farm.day);
    }
    for (const cell of field) farm = harvest(farm, cell).farm;
    farm = deposit(farm, 'turnip', 6);
    farm = sleep(farm, farm.day);
  }
  assert.equal(farm.coins, 168);
  farm = purchase(farm, 'carpenter', 'coop', 1, 480).farm;
  farm = purchase(farm, 'animals', 'chicken', 1, 480).farm;
  farm = purchase(farm, 'animals', 'feed', 1, 480).farm;
  farm = careForHen(farm, 0, 'feed').farm;
  farm = sleep(farm, farm.day);
  farm = careForHen(farm, 0, 'collect').farm;
  farm = deposit(farm, 'egg', 1);
  assert.equal(sleep(farm, farm.day).coins, 32);
});
