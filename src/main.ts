import type Phaser from 'phaser';
import { calendarDate, formatHour } from './farm-time';
import { bindWorldPointer } from './world-pointer';
import { canvasPoint } from './pointer-coordinates';
import { bindQuickScroll, revealSlot } from './quick-scroll';
import { Controls } from './controls';
import { ITEMS, MAX_ENERGY, type Farm } from './farm';
import { createCheckpointStore, type Checkpoint } from './checkpoint';
import { enableFarmAudio } from './farm-audio';
import { createFarmMenus } from './farm-menus';
import { createSlotList } from './inventory-slot';
import type { FarmScene, FarmView } from './farm-scene';
import { maps, TILE_SIZE, type MapId } from './map';

type LockableOrientation = ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };

const FARM_PIXEL_WIDTH = (maps.farm.width + maps.farm.margin) * TILE_SIZE;
const FARM_PIXEL_HEIGHT = (maps.farm.height + maps.farm.margin) * TILE_SIZE;

const shell = document.querySelector<HTMLElement>('#game-shell')!;
const stage = document.querySelector<HTMLDivElement>('#game-stage')!;
const gameParent = document.querySelector<HTMLDivElement>('#game')!;
const gameInterface = document.querySelector<HTMLDivElement>('#game-interface')!;
const launch = document.querySelector<HTMLDivElement>('#launch')!;
const start = document.querySelector<HTMLButtonElement>('#start')!;
const dialog = document.querySelector<HTMLDivElement>('#farm-dialog')!;
const inventoryToggle = document.querySelector<HTMLButtonElement>('#inventory-toggle')!;
const launchStatus = document.querySelector<HTMLElement>('#launch-status')!;
const season = document.querySelector<HTMLElement>('#farm-season')!;
const calendar = document.querySelector<HTMLElement>('#farm-calendar')!;
const clock = document.querySelector<HTMLElement>('#farm-clock')!;
const coins = document.querySelector<HTMLElement>('#coins')!;
const feedback = document.querySelector<HTMLElement>('#feedback')!;
const energy = document.querySelector<HTMLMeterElement>('#energy')!;
const energyValue = document.querySelector<HTMLElement>('#energy-value')!;
const waterResource = document.querySelector<HTMLElement>('#water-resource')!;
const water = document.querySelector<HTMLMeterElement>('#water')!;
const waterValue = document.querySelector<HTMLElement>('#water-value')!;
const saveStatus = document.querySelector<HTMLElement>('#save-status')!;
const hotbarGrid = document.querySelector<HTMLElement>('#hotbar-slots')!;
const checkpointStore = createCheckpointStore(() => window.localStorage);
const loaded = checkpointStore.load();
let renderedFarm: Farm | undefined;
let activeMap: MapId = 'farm';
let renderedMinute: number | undefined;
let renderedActiveSlot: number | undefined;
let feedbackTimer: number | undefined;

const mobile = window.matchMedia('(pointer: coarse) and (hover: none)');
const portrait = window.matchMedia('(orientation: portrait)');
const orientation = screen.orientation as LockableOrientation | undefined;
let game: Phaser.Game | undefined;
let scene: FarmScene | undefined;
const menus = createFarmMenus(dialog, {
  toggleInventory: () => scene?.toggleInventory(),
  close: () => scene?.closeMenu(),
  changeTab: (menu) => scene?.changeStartTab(menu),
  ship: (item, quantity) => scene?.ship(item, quantity),
  wakeUp: () => scene?.wakeUp(),
  select: (index) => scene?.selectInventory(index),
  move: (from, to) => scene?.moveInventory(from, to),
  requestReset: () => scene?.requestReset(),
  reset: () => scene?.reset(),
  sleep: () => scene?.confirmSleep(),
});
const controls = new Controls(
  (command) => menus.command(command) || (command === 'x' && !!scene?.cycleInventory(1)) ||
    (command === 'b' && (!!scene?.cancelFishing() || !!scene?.cancelNavigation())),
  menus.navigate,
  (index) => !!scene?.selectInventory(index),
);
const hotbar = createSlotList(hotbarGrid, (index) => {
  if (scene?.selectInventory(index)) gameParent.focus({ preventScroll: true });
}, true);
bindQuickScroll(hotbarGrid, stage);

function worldPoint(client: { x: number; y: number }) {
  if (!game || !scene) return;
  const canvas = game.canvas;
  const bounds = canvas.getBoundingClientRect();
  if (!canvas.clientWidth || !canvas.clientHeight) return;
  const transform = getComputedStyle(stage).transform;
  const axes = transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
  const screen = canvasPoint(client,
    { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 },
    { width: canvas.clientWidth, height: canvas.clientHeight }, game.scale.gameSize, axes);
  return scene.cameras.main.getWorldPoint(screen.x, screen.y);
}

const cancelPointer = bindWorldPointer(gameParent, {
  start: () => scene?.pointerStart(),
  tap: (client) => {
    const point = worldPoint(client);
    if (point) scene?.tapWorld(point.x, point.y);
  },
  follow: (client) => scene?.followWorld(client && worldPoint(client)),
  cancel: () => scene?.cancelNavigation(),
});

let startRequested = false;
let sceneReady = false;
let loadFailed = false;
let lockedOrientation = false;
let viewportWidth = 0;
let viewportHeight = 0;

function refreshDialogs(): void {
  const playing = stage.hasAttribute('data-playing');
  gameParent.inert = !playing || !dialog.hidden;
  gameInterface.inert = gameParent.inert;
  controls.setEnabled(playing);
  inventoryToggle.disabled = !playing || !dialog.hidden;
}

function updateView({ map, transitioning, farm, menu, minute, activeSlot, announcement, forcedSleep }: FarmView): void {
  if (map !== activeMap) {
    activeMap = map;
    cancelPointer();
    resizeGame();
  }
  if (transitioning) gameParent.setAttribute('aria-busy', 'true');
  else gameParent.removeAttribute('aria-busy');
  if (stage.dataset.map !== map) {
    stage.dataset.map = map;
    gameParent.setAttribute('aria-label', map === 'farm' ? 'Mapa de la granja' : 'Interior de la cabaña');
  }
  if (minute !== renderedMinute) {
    clock.textContent = formatHour(minute);
    clock.setAttribute('datetime', formatHour(minute));
    renderedMinute = minute;
  }
  if (farm !== renderedFarm) {
    if (farm.day !== renderedFarm?.day) {
      const date = calendarDate(farm.day);
      season.textContent = date.season;
      calendar.textContent = 'Día ' + date.day + ' · Año ' + date.year;
    }
    coins.textContent = String(farm.coins);
    energy.max = MAX_ENERGY;
    energy.value = farm.energy;
    energyValue.textContent = farm.energy + '/' + MAX_ENERGY;
  }
  if (farm.inventory !== renderedFarm?.inventory || activeSlot !== renderedActiveSlot) {
    const slot = farm.inventory[activeSlot];
    waterResource.hidden = !slot || !('water' in slot);
    if (slot && 'water' in slot) {
      water.max = ITEMS[slot.item].capacity;
      water.value = slot.water;
      waterValue.textContent = slot.water + '/' + water.max;
    }
    hotbar.resize(farm.inventory.length);
    hotbar.slots.forEach(({ render }, index) => render(farm.inventory[index], index === activeSlot));
    if (activeSlot !== renderedActiveSlot || farm.inventory.length !== renderedFarm?.inventory.length) {
      revealSlot(hotbarGrid, hotbar.slots[activeSlot]?.button);
    }
    renderedActiveSlot = activeSlot;
  }
  renderedFarm = farm;

  if (announcement) {
    feedback.textContent = announcement;
    feedback.className = 'action-feedback';
    window.clearTimeout(feedbackTimer);
    feedbackTimer = window.setTimeout(() => { feedback.className = 'sr-only'; }, 1350);
  }
  const wasOpen = !dialog.hidden;
  menus.update(farm, menu, forcedSleep);
  inventoryToggle.setAttribute('aria-expanded', String(menu === 'inventory' || menu === 'stats'));
  refreshDialogs();
  if (!wasOpen && !dialog.hidden) cancelPointer();
  if (wasOpen && menu === 'world') gameParent.focus({ preventScroll: true });
}

function showSaveStatus(message: string): void {
  saveStatus.hidden = message.length === 0;
  saveStatus.textContent = message;
}

function saveCheckpoint(value: Checkpoint): void {
  if (checkpointStore.save(value)) {
    showSaveStatus('');
  } else {
    showSaveStatus('El navegador no pudo guardar este amanecer.');
  }
}

function resizeGame(): void {
  const width = gameParent.clientWidth;
  const height = gameParent.clientHeight;
  if (width === 0 || height === 0) return;

  if (stage.hasAttribute('data-playing') && (width !== viewportWidth || height !== viewportHeight)) cancelPointer();
  viewportWidth = width;
  viewportHeight = height;

  const map = maps[activeMap];
  const zoom = Math.min(width / ((map.width + map.margin) * TILE_SIZE),
    height / ((map.height + map.margin) * TILE_SIZE));
  const canvasWidth = Math.ceil(width / zoom / 2) * 2;
  const canvasHeight = Math.ceil(height / zoom / 2) * 2;
  gameParent.style.setProperty('--canvas-width', canvasWidth * zoom + 'px');
  gameParent.style.setProperty('--canvas-height', canvasHeight * zoom + 'px');
  if (game && (game.scale.width !== canvasWidth || game.scale.height !== canvasHeight)) {
    game.scale.resize(canvasWidth, canvasHeight);
  }
}

function showGameWhenReady(): void {
  if (!startRequested || !sceneReady || !game) return;

  resizeGame();
  game.events.once('postrender', () => {
    // Wait for a frame at the new canvas size if fullscreen changed the layout.
    if (gameParent.clientWidth !== viewportWidth || gameParent.clientHeight !== viewportHeight) {
      showGameWhenReady();
      return;
    }
    stage.toggleAttribute('data-playing', true);
    stage.inert = false;
    launch.hidden = true;
    launch.removeAttribute('aria-busy');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#182822');
    refreshDialogs();
    revealSlot(hotbarGrid, hotbar.slots[renderedActiveSlot ?? 0]?.button);
    if (loaded.kind === 'new') scene?.saveCheckpoint();
    scene?.startClock();
    gameParent.focus({ preventScroll: true });
  });
}

async function enterFullscreen(): Promise<void> {
  if (!shell.requestFullscreen || document.fullscreenElement === shell) return;

  try {
    await shell.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    return;
  }

  if (!mobile.matches || document.fullscreenElement !== shell || !orientation?.lock) return;

  try {
    await orientation.lock('landscape');
    if (document.fullscreenElement === shell) lockedOrientation = true;
    else orientation.unlock();
  } catch {
    // The CSS layout already handles a viewport that stays in portrait.
  }
}

start.addEventListener('click', () => {
  if (mobile.matches) void enterFullscreen();
  enableFarmAudio();
  startRequested = true;
  start.disabled = true;
  launchStatus.hidden = true;
  launch.setAttribute('aria-busy', 'true');
  if (loadFailed) void bootGame();
  else showGameWhenReady();
});

inventoryToggle.addEventListener('click', () => scene?.toggleInventory());

document.addEventListener('fullscreenchange', () => {
  controls.clear();
  if (lockedOrientation && document.fullscreenElement !== shell) {
    orientation?.unlock();
    lockedOrientation = false;
  }
  cancelPointer();
  resizeGame();
  requestAnimationFrame(() => {
    if (!gameParent.inert) {
      gameParent.focus({ preventScroll: true });
    }
  });
});

orientation?.addEventListener('change', () => {
  cancelPointer();
  controls.clear();
  resizeGame();
});

portrait.addEventListener('change', () => {
  controls.clear();
  cancelPointer();
});
window.addEventListener('blur', cancelPointer);
document.addEventListener('visibilitychange', () => { if (document.hidden) cancelPointer(); });

mobile.addEventListener('change', () => {
  controls.clear();
  cancelPointer();
  resizeGame();
});

gameParent.addEventListener('wheel', (event) => {
  if (event.ctrlKey || event.metaKey || event.deltaY === 0 || gameParent.inert) return;
  if (scene?.cycleInventory(event.deltaY > 0 ? 1 : -1)) event.preventDefault();
}, { passive: false });

refreshDialogs();
if (loaded.kind === 'saved') start.textContent = 'Continuar';
if (loaded.kind === 'invalid') showSaveStatus('Guardado ilegible. Empezaste una partida nueva.');
if (loaded.kind === 'unavailable') showSaveStatus('El guardado local no está disponible.');
stage.hidden = false;
start.disabled = false;
new ResizeObserver(() => {
  resizeGame();
  revealSlot(hotbarGrid, hotbar.slots[renderedActiveSlot ?? 0]?.button);
}).observe(gameParent);
resizeGame();

async function bootGame(): Promise<void> {
  loadFailed = false;
  try {
    const [{ default: Phaser }, { FarmScene }] = await Promise.all([import('phaser'), import('./farm-scene')]);
    scene = new FarmScene(controls, updateView, {
      initial: loaded.kind === 'saved' ? loaded.value : undefined,
      ready: () => {
        sceneReady = true;
        showGameWhenReady();
      },
      checkpoint: saveCheckpoint,
    });

    new Phaser.Game({
      type: Phaser.AUTO,
      parent: gameParent,
      width: FARM_PIXEL_WIDTH,
      height: FARM_PIXEL_HEIGHT,
      scale: { mode: Phaser.Scale.NONE },
      pixelArt: true,
      backgroundColor: '#81a758',
      callbacks: {
        postBoot: (instance) => {
          game = instance;
          resizeGame();
        },
      },
      scene,
    });
  } catch (error) {
    console.error('Suruyin Moon could not load.', error);
    loadFailed = true;
    launchStatus.textContent = 'No se pudo iniciar la granja.';
    launchStatus.hidden = false;
    start.textContent = 'Reintentar';
    start.disabled = false;
    launch.removeAttribute('aria-busy');
  }
}

void bootGame();
