import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { chromium, devices } from 'playwright';
import { farmCameraScroll } from '../../src/farm-viewport.ts';

const url = process.env.FARM_URL ?? 'http://localhost:4173/project-thailand/';
const baseline = process.env.FARM_BASELINE_URL;
const captures = process.env.FARM_SHOTS;
const key = 'suruyin-moon.checkpoint';
const sizes = [[480, 320], [640, 360], [844, 390], [390, 844], [1280, 720]];
const fixture = { value: {
  map: 'farm', cell: [8, 7], direction: 'up',
  farm: {
    day: 3, coins: 42, energy: 100, selectedSlot: 0, deposits: [],
    damage: { 'tree@15,3': 3, 'log@6,13': 1 },
    soil: { '7,9': { watered: false, crop: { kind: 'turnip', growth: 1 } } },
    inventory: [
      { item: 'hoe' }, { item: 'watering-can', water: 5 }, { item: 'turnip-seed', count: 4 },
      { item: 'rod' }, { item: 'hammer' }, { item: 'axe' }, null, null, null, null, null, null,
    ],
  },
} };

async function capture(page, name) {
  if (!captures) return;
  await mkdir(captures, { recursive: true });
  await page.screenshot({ path: resolve(captures, name + '.png') });
}

function click(page, mobile, selector) {
  const locator = page.locator(selector);
  return mobile ? locator.tap() : locator.click();
}

function checkText(page, selector, expected) {
  return page.waitForFunction(([selector, expected]) =>
    document.querySelector(selector)?.textContent.trim() === expected, [selector, expected]);
}

function waitMap(page, map) {
  return page.waitForFunction(map =>
    document.querySelector('#game-stage[data-playing]')?.dataset.map === map &&
    !document.querySelector('#game').hasAttribute('aria-busy'), map);
}

async function readSave(page) {
  return page.evaluate(key => localStorage.getItem(key), key);
}

async function open(browser, address, viewport) {
  const mobile = viewport.width < 1000;
  const page = await browser.newPage({ ...(mobile ? devices['Pixel 7'] : {}), viewport, deviceScaleFactor: 1 });
  try {
    page.setDefaultTimeout(12000);
    await page.addInitScript(({ key, fixture }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(fixture));
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
        value: () => Promise.reject(new Error('Checking the CSS viewport fallback')),
      });
    }, { key, fixture });
    await page.goto(address);
    await click(page, mobile, '#continue-game');
    await waitMap(page, 'farm');
    await checkText(page, '#farm-clock', '06:00');
    return page;
  } catch (error) {
    await page.close();
    throw error;
  }
}

async function worldTap(page, mobile, cameraCell, destination) {
  const size = await page.locator('#game canvas').evaluate(canvas => [canvas.width, canvas.height]);
  const scroll = farmCameraScroll(...size, (cameraCell[0] + .5) * 16, (cameraCell[1] + 1) * 16 - 14);
  const point = await page.evaluate(({ scroll, destination }) => {
    const canvas = document.querySelector('#game canvas');
    const rect = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    const matrix = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#game-stage')).transform);
    const x = ((destination[0] + .5) * 16 - scroll.x - canvas.width / 2) * parseFloat(style.width) / canvas.width;
    const y = ((destination[1] + .5) * 16 - scroll.y - canvas.height / 2) * parseFloat(style.height) / canvas.height;
    const clientX = rect.left + rect.width / 2 + matrix.a * x + matrix.c * y;
    const clientY = rect.top + rect.height / 2 + matrix.b * x + matrix.d * y;
    return { x: clientX, y: clientY, onCanvas: document.elementFromPoint(clientX, clientY) === canvas };
  }, { scroll, destination });
  assert.ok(point.onCanvas, 'Expected a visible canvas tile at ' + destination.join(','));
  if (mobile) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.click(point.x, point.y);
}

async function inspectGeometry(page, viewport) {
  const geometry = await page.evaluate(() => {
    const stage = document.querySelector('#game-stage');
    const game = document.querySelector('#game');
    const rail = document.querySelector('#quick-access');
    const slot = rail.querySelector('button:not([hidden])');
    const canvas = game.querySelector('canvas');
    const css = getComputedStyle(canvas);
    return {
      usable: [game.clientWidth, game.clientHeight],
      canvas: [canvas.width, canvas.height],
      drawn: [parseFloat(css.width), parseFloat(css.height)],
      slot: [slot.offsetWidth, slot.offsetHeight],
      rail: [rail.offsetLeft, rail.offsetWidth, game.offsetLeft],
      rotated: Math.abs(new DOMMatrixReadOnly(getComputedStyle(stage).transform).b) > .9,
    };
  });
  const { usable, canvas, drawn, slot, rail, rotated } = geometry;
  assert.ok(canvas[0] <= 560 && canvas[1] <= 272);
  const scale = Math.min(usable[0] / 352, usable[1] / 272);
  for (const [index, length] of drawn.entries()) {
    assert.ok(length <= usable[index]);
    assert.ok(Math.abs(length / canvas[index] - scale) < .001);
  }
  assert.equal(slot[0], slot[1]);
  assert.equal(rail[1], slot[0]);
  assert.equal(rail[2], rail[0] + rail[1] + 2);
  assert.equal(rotated, viewport.height > viewport.width);
  return geometry;
}

test('farm layout, camera and legacy save across five real browser viewport configurations', { timeout: 210000 }, async (suite) => {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const browser = await chromium.launch({ executablePath });
  try {
    for (const [width, height] of sizes) {
      await suite.test(width + '×' + height, async () => {
        const viewport = { width, height };
        const mobile = width < 1000;
        const suffix = width + 'x' + height;
        if (baseline) {
          const old = await open(browser, baseline, viewport);
          try { await capture(old, 'before-' + suffix); } finally { await old.close(); }
        }

        const page = await open(browser, url, viewport);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        try {
          await inspectGeometry(page, viewport);
          await capture(page, 'after-' + suffix);
          if (height > width) {
            await page.locator('#game-stage').evaluate(stage => stage.style.setProperty('--safe-left', '31px'));
            await page.waitForFunction(() => document.querySelector('#game canvas').width === 534);
            const { rail } = await inspectGeometry(page, viewport);
            assert.deepEqual(rail, [31, 44, 77]);
            await page.locator('#game-stage').evaluate(stage => stage.style.removeProperty('--safe-left'));
            await page.waitForFunction(() => document.querySelector('#game canvas').width === 556);
          }
          const original = await readSave(page);
          await checkText(page, '#farm-date', 'Primavera · Día 3 · Año 1');
          await checkText(page, '#coins', '42');

          await worldTap(page, mobile, [8, 7], [5, 6]);
          await checkText(page, '#menu-title', 'Baúl de ventas');
          await click(page, mobile, '#menu-close');
          if (mobile) {
            await worldTap(page, mobile, [8, 7], [0, 7]);
            await page.waitForTimeout(1700);
            await worldTap(page, mobile, [0, 7], [-8, 7]);
            await page.waitForTimeout(2000);
          } else {
            await page.locator('#game').focus();
            await page.keyboard.down('ArrowLeft');
            await page.waitForTimeout(3300);
            await page.keyboard.up('ArrowLeft');
          }
          await waitMap(page, 'farm');
          await capture(page, 'west-' + suffix);
          await worldTap(page, mobile, [-8, 7], [-8, 5]);
          await checkText(page, '#feedback', 'Destino inaccesible.');

          await worldTap(page, mobile, [-8, 7], [8, 6]);
          await waitMap(page, 'cabin');
          // The cabin's existing fixed camera centers a 10×8 tile interior.
          const door = await page.locator('#game canvas').evaluate(canvas => {
            const rect = canvas.getBoundingClientRect();
            const style = getComputedStyle(canvas);
            const axes = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#game-stage')).transform);
            const x = 8 * parseFloat(style.width) / canvas.width;
            const y = 56 * parseFloat(style.height) / canvas.height;
            return [rect.left + rect.width / 2 + axes.a * x + axes.c * y,
              rect.top + rect.height / 2 + axes.b * x + axes.d * y];
          });
          if (mobile) await page.touchscreen.tap(...door);
          else await page.mouse.click(...door);
          await waitMap(page, 'farm');

          await worldTap(page, mobile, [8, 7], [18, 8]);
          await page.waitForTimeout(2400);
          await click(page, mobile, '[data-hotbar-slot="4"]');
          await worldTap(page, mobile, [18, 8], [25, 10]);
          await checkText(page, '#feedback', 'Sedal lanzado. Espera la picada.');
          await capture(page, 'pier-' + suffix);
          await click(page, mobile, '#inventory-toggle');
          await click(page, mobile, '#menu-exit');
          await click(page, mobile, '#menu-confirm');
          assert.equal(await readSave(page), original);
          await click(page, mobile, '#continue-game');
          await waitMap(page, 'farm');
          await checkText(page, '#farm-clock', '06:00');
          assert.equal(await readSave(page), original);
          assert.deepEqual(errors, []);
        } finally {
          await page.close();
        }
      });
    }
    await suite.test('a neutral margin on an extra-wide display cannot capture world input', async () => {
      const viewport = { width: 1400, height: 390 };
      const page = await open(browser, url, viewport);
      try {
        const geometry = await inspectGeometry(page, viewport);
        assert.equal(geometry.canvas[0], 560);
        const game = await page.locator('#game').boundingBox();
        const canvas = await page.locator('#game canvas').boundingBox();
        assert.ok(canvas.x - game.x > 200);
        await page.mouse.move((game.x + canvas.x) / 2, canvas.y + canvas.height / 2);
        await page.mouse.down();
        assert.equal(await page.locator('#game').evaluate(game => game.hasPointerCapture(1)), false);
        await page.mouse.up();
      } finally {
        await page.close();
      }
    });
  } finally {
    await browser.close();
  }
});
