import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALANCE, FISH } from '../src/balance.ts';
import { BAG_SLOTS, deposit, itemCount, newFarm, selectHotbar, sleep, useSelected } from '../src/farm.ts';
import { elapsedAtMinute } from '../src/farm-time.ts';
import { advanceLine, castLine, reelLine } from '../src/fishing.ts';

const water = [25, 10];

test('the cast charges once at a fishable tile and early reeling yields no catch', () => {
  const farm = selectHotbar(newFarm(), 3);
  assert.equal(useSelected(farm, [16, 8]).farm, farm);
  assert.equal(useSelected(farm, [24, 10]).farm, farm);
  const tired = { ...farm, energy: 2 };
  assert.equal(useSelected(tired, water).farm, tired);
  const cast = useSelected(farm, water);
  assert.equal(cast.effect, 'cast');
  assert.equal(cast.farm.energy, farm.energy - BALANCE.fishing.energy);
  const line = castLine(water, 0, () => .5);
  assert.equal(line.biteAt, 3_500);
  assert.equal(advanceLine(line, 3_499), line);
  assert.equal(reelLine(cast.farm, line, 3_499).farm, cast.farm);
});

test('exactly one fish is available in each time window, including after midnight', () => {
  let farm = newFarm();
  const schedule = [
    [BALANCE.dawn, 'golden-carp'],
    [12 * 60, 'river-perch'],
    [18 * 60, 'moon-catfish'],
    [25 * 60 + 50, 'moon-catfish'],
  ];
  for (const [minute, fish] of schedule) {
    const biteAt = elapsedAtMinute(minute);
    const line = advanceLine({ phase: 'waiting', cell: water, biteAt }, biteAt);
    assert.equal(line.fish, fish);
    const result = reelLine(farm, line, biteAt + 20);
    assert.equal(result.fish, fish);
    farm = result.farm;
    assert.equal(advanceLine(line, line.expiresAt), undefined);
    assert.equal(reelLine(farm, line, line.expiresAt).farm, farm);
  }
  assert.equal(itemCount(farm, 'moon-catfish'), 2);
  const sale = deposit(farm, 'moon-catfish', 2);
  assert.equal(sleep(sale, 1).coins, 2 * FISH['moon-catfish'].price);

  const noon = elapsedAtMinute(12 * 60);
  const earlyBite = advanceLine({ phase: 'waiting', cell: water, biteAt: noon - 1 }, noon - 1);
  assert.equal(earlyBite.fish, 'golden-carp');
  assert.equal(earlyBite.expiresAt, noon);
  assert.equal(advanceLine(earlyBite, noon), undefined);
  const cutoff = elapsedAtMinute(BALANCE.cutoff);
  assert.equal(advanceLine({ phase: 'waiting', cell: water, biteAt: cutoff }, cutoff), undefined);
});

test('a full bag still accepts a fish of an existing species', () => {
  const emptyOfFish = { ...newFarm(), inventory: Array.from({ length: BAG_SLOTS }, () => ({ item: 'hoe' })) };
  const line = advanceLine(castLine(water, 0, () => 0), 2_000);
  assert.equal(reelLine(emptyOfFish, line, 2_000).farm, emptyOfFish);
  emptyOfFish.inventory[11] = { item: 'golden-carp', count: 3 };
  assert.equal(itemCount(reelLine(emptyOfFish, line, 2_000).farm, 'golden-carp'), 4);
});
