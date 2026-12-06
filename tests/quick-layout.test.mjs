import assert from 'node:assert/strict';
import test from 'node:test';
import { quickLayout, quickPages, revealPage } from '../src/quick-layout.ts';

test('the strip fits eight to ten square slots in standard heights', () => {
  for (const [height, expected] of [[320, 8], [360, 8], [390, 8], [412, 9], [720, 10]]) {
    const { count, size } = quickLayout(height, 12);
    assert.equal(count, expected);
    assert.ok(size >= 34 && size <= 44);
    assert.ok(count * size + (count - 1) * 2 + 24 <= height);
  }
  const safeHeight = quickLayout(360 - 22, 12);
  assert.equal(safeHeight.count, 8);
  assert.ok(safeHeight.size >= 34);
});

test('an unusually short viewport shows fewer comfortable slots', () => {
  const { count, size } = quickLayout(252, 12);
  assert.equal(count, 6);
  assert.ok(size >= 34);
});

test('the last page stays full, and selection reveals the correct page', () => {
  const starts = quickPages(12, 8);
  assert.deepEqual(starts, [0, 4]);
  assert.equal(revealPage(starts, 0, 8, 11), 1);
  assert.equal(revealPage(starts, 1, 8, 1), 0);
  assert.equal(revealPage(starts, 1, 8, 5), 1);
  assert.deepEqual(quickPages(30, 8), [0, 8, 16, 22]);
  assert.deepEqual(quickPages(7, 7), [0]);
});
