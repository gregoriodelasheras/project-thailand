import assert from 'node:assert/strict';
import { test } from 'node:test';
import { directionTo, findPath, findShore, neighbors } from '../src/navigation.ts';
import { isBlocked, terrainAt, westExit } from '../src/map.ts';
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

test('approaches choose a reachable neighboring tile, and scenery is outside the walkable map', () => {
  const door = [5, 5];
  const doorstep = [5, 6];
  assert.deepEqual(findPath([5, 7], neighbors(door), {}), [doorstep]);
  assert.deepEqual(findPath(doorstep, neighbors(door), {}), []);
  assert.equal(findPath(doorstep, [door], {}), undefined);
  assert.equal(findPath([0, 7], [[-2, 7]], {}), undefined);
  assert.deepEqual(findPath([0, 7], [westExit.cell], {}), [westExit.cell]);
});

test('a shore must touch the same reachable stretch of water within three steps', () => {
  const from = [14, 8];
  assert.equal(findShore(from, [19, 0], {}, 'fishable'), undefined);
  assert.equal(findShore(from, [18, 6], {}, 'refillsWater'), undefined, 'fence tiles are not water');
  assert.deepEqual(findShore(from, [17, 8], {}, 'fishable').cell, [17, 8]);

  const alternate = findShore(from, [19, 6], {}, 'refillsWater');
  assert.deepEqual(alternate.cell, [17, 7]);
  assert.ok(directionTo(alternate.path.at(-1), alternate.cell));
  for (const bank of alternate.path) assert.notEqual(terrainAt(bank), 'river');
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
