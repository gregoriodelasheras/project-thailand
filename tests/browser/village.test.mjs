import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { chromium, devices } from 'playwright';
import { elapsedAtMinute } from '../../src/farm-time.ts';
import { farmCameraScroll } from '../../src/farm-viewport.ts';
import { newFarm } from '../../src/farm.ts';
import { coop, roomApproach, roomExit, shopApproach, shopDoor, shops, townApproach, townGate, villagerCell } from '../../src/village.ts';

const url = process.env.FARM_URL ?? 'http://localhost:4173/project-thailand/';
const output = process.env.VILLAGE_SHOTS;
const key = 'suruyin-moon.checkpoint';
const sizes = process.env.VILLAGE_SIZE ? [process.env.VILLAGE_SIZE.split('x').map(Number)] :
  [[480, 320], [640, 360], [844, 390], [390, 844], [1280, 720]];

function fixture() {
  const farm = { ...newFarm(), day: 3, energy: 76, coins: 1000 };
  farm.inventory[6] = { item: 'wood', count: 20 };
  farm.inventory[7] = { item: 'stone', count: 6 };
  farm.damage = { 'tree@5,13': 3 };
  farm.soil = { '7,9': { watered: false, crop: { kind: 'turnip', growth: 1 } } };
  return { value: { map: 'farm', cell: [-7, 7], direction: 'left', farm } };
}

function checks(page, mobile, suffix) {
  const press = locator => mobile ? locator.tap() : locator.click();
  const select = selector => press(page.locator(selector));
  const button = name => press(page.getByRole('button', { name, exact: true }));
  const text = (selector, copy) => page.waitForFunction(([selector, copy]) =>
    document.querySelector(selector)?.textContent.includes(copy), [selector, copy]);
  const waitMap = map => page.waitForFunction(map =>
    document.querySelector('#game-stage[data-playing]')?.dataset.map === map &&
    !document.querySelector('#game').hasAttribute('aria-busy'), map);
  const shot = async name => {
    if (!output) return;
    await mkdir(output, { recursive: true });
    await page.screenshot({ path: resolve(output, name + '-' + suffix + '.png') });
  };
  const save = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).value, key);
  const tap = async (map, origin, destination) => {
    const [width, height] = await page.locator('#game canvas').evaluate(canvas => [canvas.width, canvas.height]);
    const scroll = map === 'cabin' ? { x: 80 - width / 2, y: 64 - height / 2 } :
      farmCameraScroll(width, height, (origin[0] + .5) * 16, (origin[1] + 1) * 16 - 14, map);
    const point = await page.evaluate(({ scroll, destination }) => {
      const canvas = document.querySelector('#game canvas');
      const rect = canvas.getBoundingClientRect();
      const style = getComputedStyle(canvas);
      const matrix = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#game-stage')).transform);
      const x = ((destination[0] + .5) * 16 - scroll.x - canvas.width / 2) * parseFloat(style.width) / canvas.width;
      const y = ((destination[1] + .5) * 16 - scroll.y - canvas.height / 2) * parseFloat(style.height) / canvas.height;
      const clientX = rect.left + rect.width / 2 + matrix.a * x + matrix.c * y;
      const clientY = rect.top + rect.height / 2 + matrix.b * x + matrix.d * y;
      return { x: clientX, y: clientY, canvas: document.elementFromPoint(clientX, clientY) === canvas };
    }, { scroll, destination });
    assert.ok(point.canvas, map + ' ' + destination.join(','));
    if (mobile) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
  };
  const advance = async minute => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const clock = await page.locator('#farm-clock').textContent();
    const [hour, mins] = clock.split(':').map(Number);
    const current = (hour < 6 ? hour + 24 : hour) * 60 + mins;
    assert.ok(minute >= current, 'The browser test moves time forward');
    await page.evaluate(ms => window.advanceVillageClock(ms), elapsedAtMinute(minute) - elapsedAtMinute(current));
  };
  const buy = async (id, count = 1, repeated = false) => {
    await select('[data-market-offer="' + id + '"]');
    for (let i = 1; i < count; i++) await button('Aumentar cantidad');
    await button('Revisar operación');
    if (repeated) {
      await page.getByRole('button', { name: 'Confirmar operación', exact: true }).evaluate(button => {
        button.click();
        button.click();
      });
    } else {
      await button('Confirmar operación');
    }
    await text('#village-result', 'Se guardará al amanecer.');
  };
  return { select, button, text, waitMap, shot, save, tap, advance, buy };
}

async function play(browser, [width, height]) {
  const mobile = width < 1000;
  const page = await browser.newPage({ ...(mobile ? devices['Pixel 7'] : {}), viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(14000);
  const { select, button, text, waitMap, shot, save, tap, advance, buy } = checks(page, mobile, width + 'x' + height);
  try {
    await page.addInitScript(({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
      const now = performance.now.bind(performance);
      let advance = 0;
      performance.now = () => now() + advance;
      window.advanceVillageClock = ms => { advance += ms; };
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
        value: () => Promise.reject(new Error('Testing the CSS viewport fallback')),
      });
    }, { key, value: fixture() });
    await page.goto(url);
    await select('#continue-game');
    await waitMap('farm');
    if (mobile) await tap('farm', [-7, 7], [-8, 7]);
    else await page.keyboard.press('ArrowLeft');
    await waitMap('town');
    await shot('pueblo');
    await tap('town', townApproach, shopDoor('seeds'));
    await text('#feedback', 'Cerrado · 08:00–17:00');
    await shot('cerrado');
    await advance(600);
    await text('#farm-clock', '10:00');

    let outdoor = shopApproach('seeds');
    const enter = async shop => {
      await tap('town', outdoor, shopDoor(shop));
      await waitMap(shop);
      await shot(shop);
      await tap(shop, roomApproach(shops[shop].size), villagerCell(shop));
      await text('#menu-title', shops[shop].npc);
      await shot(shop + '-dialogo');
    };
    const leave = async shop => {
      await select('#menu-close');
      await tap(shop, [Math.floor(shops[shop].size[0] / 2), 4], roomExit(shops[shop].size));
      await waitMap('town');
      outdoor = shopApproach(shop);
    };

    await enter('seeds');
    await button('Comprar semillas');
    await select('[data-market-offer="turnip-seed"]');
    await shot('semillas-catalogo');
    await buy('turnip-seed', 2, true);
    await text('#coins', '992');
    assert.equal((await save()).farm.coins, 1000);
    await leave('seeds');

    await enter('smith');
    await button('Ver mejoras');
    await buy('watering-can');
    await shot('mejora-confirmada');
    await leave('smith');
    await select('[data-hotbar-slot="2"]');
    await text('#water-value', '6/10');

    await enter('carpenter');
    await button('Ver construcciones');
    await buy('coop');
    await button('Volver al catálogo');
    await buy('coop-extension');
    await shot('gallinero-confirmado');
    await leave('carpenter');

    await enter('animals');
    await button('Gallinas y alimento');
    await buy('chicken');
    await button('Volver al catálogo');
    await buy('feed', 2);
    await shot('animales-confirmado');
    await leave('animals');

    await enter('restaurant');
    await button('Ver carta');
    await buy('bread');
    await select('#menu-close');
    await select('#inventory-toggle');
    await pressNamedSlot();
    await select('#menu-eat');
    await text('#energy-value', '88/100');
    await select('#menu-close');
    await shot('restaurante-energia');
    await tap('restaurant', [6, 4], roomExit(shops.restaurant.size));
    await waitMap('town');
    outdoor = shopApproach('restaurant');

    await enter('hall');
    await button('Calendario');
    await text('[aria-current=date]', '3');
    await shot('ayuntamiento-calendario');
    await button('Volver al diálogo');
    await button('Tablón de anuncios');
    await text('#village-menu', '10:00–22:00');
    await shot('ayuntamiento-tablon');
    await select('#menu-close');

    await advance(960);
    await waitMap('town');
    await text('#feedback', 'Cerramos por hoy');
    await shot('cierre-automatico');
    await tap('town', shopApproach('hall'), [21, 8]);
    await page.waitForTimeout(2600);
    await tap('town', [21, 8], townGate);
    await waitMap('farm');
    await tap('farm', [-7, 7], coop.door);
    await waitMap('coop');
    await shot('gallinero');
    await tap('coop', roomApproach(coop.size), coop.nests[0]);
    await text('#menu-title', 'Gallina 1');
    await button('Alimentar');
    await text('#village-result', 'Gallina alimentada.');
    await select('#menu-close');
    await advance(26 * 60);
    await text('#forced-sleep', 'Te dormiste a las 02:00.');
    await page.locator('#forced-sleep').waitFor();
    await select('#menu-confirm');
    await waitMap('cabin');
    await text('#farm-clock', '06:00');
    const checkpoint = await save();
    assert.equal(checkpoint.farm.day, 4);
    assert.equal(checkpoint.farm.coopLevel, 2);
    assert.deepEqual(checkpoint.farm.upgrades, { 'watering-can': 1 });
    assert.deepEqual(checkpoint.farm.hens, [{ fed: false, egg: true }]);
    assert.deepEqual(checkpoint.farm.soil['7,9'], fixture().value.farm.soil['7,9']);
    await talkAndSellEgg();
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot('error');
    throw error;
  } finally {
    await page.close();
  }

  async function pressNamedSlot() {
    const slot = page.getByRole('button', { name: /Espacio \d+: Pan/ });
    if (mobile) await slot.tap();
    else await slot.click();
  }

  async function talkAndSellEgg() {
    await page.waitForTimeout(330);
    await tap('cabin', [2, 2], [5, 7]);
    await waitMap('farm');
    await tap('farm', [8, 7], [0, 7]);
    await page.waitForTimeout(1600);
    await tap('farm', [0, 7], coop.door);
    await waitMap('coop');
    await tap('coop', roomApproach(coop.size), coop.nests[0]);
    await text('#menu-title', 'Gallina 1');
    await button('Recoger huevo');
    await text('#village-result', 'Huevo recogido.');
    await shot('huevo-recogido');
    await select('#menu-close');
    await tap('coop', [2, 3], roomExit(coop.size));
    await waitMap('farm');
    await tap('farm', coop.approach, [5, 6]);
    await text('#menu-title', 'Baúl de ventas');
    await text('#menu-confirm', 'Depositar');
    await select('#menu-confirm');
    await text('#sale-pending', '12 monedas');
    await shot('huevo-en-baul');
    const coins = (await save()).farm.coins;
    await select('#menu-close');
    await advance(26 * 60);
    await page.locator('#forced-sleep').waitFor();
    await text('#night-total', '12 monedas');
    await select('#menu-confirm');
    await waitMap('cabin');
    assert.equal((await save()).farm.coins, coins + 12);
  }
}

test('all shops, services and the hen-to-shipping loop on mobile and desktop', { timeout: 350000 }, async suite => {
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  try {
    for (const size of sizes) await suite.test(size.join('×'), () => play(browser, size));
  } finally {
    await browser.close();
  }
});
