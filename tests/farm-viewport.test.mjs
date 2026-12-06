import assert from 'node:assert/strict';
import { test } from 'node:test';
import { farmCanvas, farmCameraScroll } from '../src/farm-viewport.ts';
import { inMap, maps } from '../src/map.ts';

test('the farm viewport retains the original uniform scale and stops at the map rectangle', () => {
  assert.deepEqual(maps.farm, { left: -8, top: -1, width: 35, height: 17, label: 'Mapa de la granja' });
  const small = farmCanvas(443, 320);
  assert.equal(small.scale, 320 / 272);
  assert.deepEqual([small.width, small.height], [376, 272]);
  assert.deepEqual(farmCanvas(1600, 390), { scale: 390 / 272, width: 560, height: 272 });
  assert.equal(inMap([-8, -1], 'farm'), true);
  assert.equal(inMap([26, 15], 'farm'), true);
  assert.equal(inMap([27, 15], 'farm'), false);
});

test('following the sprite clamps both edges and centers a full-map viewport', () => {
  assert.deepEqual(farmCameraScroll(376, 272, -120, 120), { x: -128, y: -16 });
  assert.deepEqual(farmCameraScroll(376, 272, 136, 120), { x: -52, y: -16 });
  assert.deepEqual(farmCameraScroll(376, 272, 410, 160), { x: 56, y: -16 });
  assert.deepEqual(farmCameraScroll(560, 272, 410, 160), { x: -128, y: -16 });
});
