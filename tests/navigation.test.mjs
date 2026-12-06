import assert from 'node:assert/strict';
import { test } from 'node:test';
import { directionTo, findPath, findShore, neighbors } from '../src/navigation.ts';
import { bedside, door, doorstep, farmApproach, furnishings, isBlocked, mapFrame, maps, portalAt, terrainAt, westExit } from '../src/map.ts';
import { coop, roomApproach, shopIds, shops, townApproach } from '../src/village.ts';
import { canvasPoint } from '../src/pointer-coordinates.ts';

test('A* takes the shortest cardinal route around an obstacle and reuses cleared ground', () => {
  const start = [5, 11];
  const end = [7, 11];
  const path = findPath(start, [end], {});
  assert.equal(path.length, 4);
  let previous = start;
  for (const cell of path) {
    assert.ok(directionTo(previous, cell));
    assert.equal(isBlocked(cell), false);
    previous = cell;
  }
  assert.deepEqual(path.at(-1), end);
  assert.deepEqual(findPath(start, [end], { 'large-rock@6,11': 2 }), [[6, 11], end]);
});

test('the west path reaches the hub portal and the cabin keeps its own approach', () => {
  const expected = Array.from({ length: 15 }, (_, column) => [column - 6, 7]);
  assert.deepEqual(findPath(farmApproach, [doorstep], {}), expected);
  assert.equal(directionTo(doorstep, door), 'up');
  assert.equal(findPath(doorstep, [door], {}), undefined);
  assert.equal(findPath(farmApproach, [[-9, 7]], {}), undefined);
  assert.equal(findPath(farmApproach, [westExit.cell], {}), undefined);
  assert.deepEqual(portalAt('farm', westExit.cell).arrival, { map: 'town', cell: townApproach, direction: 'left' });
  assert.deepEqual(portalAt('farm', door), {
    cell: door, approach: doorstep, arrival: { map: 'cabin', cell: [5, 6], direction: 'up' },
  });
});

test('every walkable cell is connected to its map entrance', () => {
  const starts = { farm: doorstep, cabin: bedside.cell, town: townApproach, coop: roomApproach(coop.size),
    ...Object.fromEntries(shopIds.map(id => [id, roomApproach(shops[id].size)])) };
  const progress = { coopLevel: 2, hens: Array.from({ length: 4 }, () => ({ egg: false, fed: false })) };
  const key = (cell) => cell.join(',');
  for (const [map, { left, top, width, height }] of Object.entries(maps)) {
    const visited = new Set();
    const queue = [starts[map]];
    for (const cell of queue) {
      if (visited.has(key(cell)) || isBlocked(cell, {}, map, progress)) continue;
      visited.add(key(cell));
      queue.push(...neighbors(cell));
    }
    for (let row = top; row < top + height; row++) {
      for (let col = left; col < left + width; col++) {
        const cell = [col, row];
        assert.equal(visited.has(key(cell)), !isBlocked(cell, {}, map, progress), map + ' ' + key(cell));
      }
    }
  }
});

test('the cabin has a route from the exit to the bed around solid furniture', () => {
  const exit = portalAt('cabin', [5, 7]);
  assert.deepEqual(exit.arrival, { map: 'farm', cell: doorstep, direction: 'down' });
  assert.equal(isBlocked(exit.cell, {}, 'cabin'), true);
  const path = findPath(exit.approach, [bedside.cell], {}, 'cabin');
  assert.deepEqual(path.at(-1), bedside.cell);
  for (const { tiles } of furnishings) {
    for (const cell of tiles) assert.equal(isBlocked(cell, {}, 'cabin'), true);
  }
});

test('the pier leads to its fishing tile and other reachable banks stay available', () => {
  const from = [14, 8];
  assert.equal(findShore(from, [24, 10], {}, 'refillsWater'), undefined, 'boards are not water');
  const pier = findShore(from, [25, 10], {}, 'fishable');
  assert.deepEqual(pier.cell, [25, 10]);
  assert.deepEqual(pier.path.at(-1), [24, 10]);
  assert.equal(directionTo(pier.path.at(-1), pier.cell), 'right');
  assert.deepEqual(findShore(from, [26, 0], {}, 'refillsWater').cell, [23, 0]);
  for (const bank of pier.path) assert.notEqual(terrainAt(bank), 'river');
  assert.equal(findShore([5, 6], [25, 10], {}, 'fishable', 'cabin'), undefined);
});

test('the path from the house to the pier stays clear of the cultivable field', () => {
  const route = [[8, 7], ...Array.from({ length: 14 }, (_, index) => [8 + index, 8]),
    [21, 9], [21, 10], [22, 10], [23, 10], [24, 10]];
  for (const [index, cell] of route.entries()) {
    assert.equal(terrainAt(cell), index < route.length - 3 ? 'path' : 'dock');
    if (index > 0) assert.ok(directionTo(route[index - 1], cell));
  }
});

test('every water tile offers a reachable adjacent shore for both water interactions', () => {
  const { left, top, width, height } = maps.farm;
  for (let y = top; y < top + height; y++) {
    for (let x = left; x < left + width; x++) {
      const cell = [x, y];
      if (terrainAt(cell) !== 'river') continue;
      for (const purpose of ['fishable', 'refillsWater']) {
        const shore = findShore(doorstep, cell, {}, purpose);
        assert.ok(shore, cell.join(','));
        assert.equal(terrainAt(shore.cell), 'river');
        assert.ok(directionTo(shore.path.at(-1) ?? doorstep, shore.cell));
      }
    }
  }
});

test('the original farm frame leaves room for the perimeter at the original scale', () => {
  assert.deepEqual(mapFrame('farm'), { width: 22, height: 17, centerX: 10, centerY: 7.5 });
  assert.deepEqual(mapFrame('cabin'), { width: 12, height: 10, centerX: 5, centerY: 4 });
});

test('pointer coordinates invert rotation and CSS scaling before applying the camera', () => {
  const center = { x: 245, y: 440 };
  const css = { width: 400, height: 300 };
  const game = { width: 320, height: 240 };
  assert.deepEqual(canvasPoint({ x: 145, y: 515 }, center, css, game, { a: 1, b: 0, c: 0, d: 1 }),
    { x: 80, y: 180 });
  assert.deepEqual(canvasPoint({ x: 170, y: 340 }, center, css, game, { a: 0, b: 1, c: -1, d: 0 }),
    { x: 80, y: 180 });
});
