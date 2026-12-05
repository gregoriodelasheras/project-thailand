import type Phaser from 'phaser';
import { formatDate, formatHour } from './farm-time';
import { Controls } from './controls';
import { HOTBAR_SLOTS, ITEMS, MAX_ENERGY, itemCount, type Farm } from './farm';
import { createCheckpointStore, type Checkpoint } from './checkpoint';
import { enableFarmAudio } from './farm-audio';
import { createFarmMenus } from './farm-menus';
import { createInventorySlot } from './inventory-slot';
import type { FarmScene, FarmView } from './farm-scene';
import { MAP_HEIGHT, MAP_WIDTH, TILE_SIZE } from './map';

type LockableOrientation = ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };

const MAP_PIXEL_WIDTH = (MAP_WIDTH + 2) * TILE_SIZE;
const MAP_PIXEL_HEIGHT = (MAP_HEIGHT + 2) * TILE_SIZE;

const shell = document.querySelector<HTMLElement>('#game-shell')!;
const stage = document.querySelector<HTMLDivElement>('#game-stage')!;
const gameParent = document.querySelector<HTMLDivElement>('#game')!;
const gameInterface = document.querySelector<HTMLDivElement>('#game-interface')!;
const touch = document.querySelector<HTMLDivElement>('#touch-controls')!;
const launch = document.querySelector<HTMLDivElement>('#launch')!;
const start = document.querySelector<HTMLButtonElement>('#start')!;
const dialog = document.querySelector<HTMLDivElement>('#farm-dialog')!;
const inventoryToggle = document.querySelector<HTMLButtonElement>('#inventory-toggle')!;
const fullscreen = document.querySelector<HTMLButtonElement>('#fullscreen')!;
const date = document.querySelector<HTMLElement>('#farm-date')!;
const clock = document.querySelector<HTMLElement>('#farm-clock')!;
const seeds = document.querySelector<HTMLElement>('#seeds')!;
const coins = document.querySelector<HTMLElement>('#coins')!;
const prompt = document.querySelector<HTMLElement>('#prompt')!;
const feedback = document.querySelector<HTMLElement>('#feedback')!;
const energy = document.querySelector<HTMLMeterElement>('#energy')!;
const energyValue = document.querySelector<HTMLElement>('#energy-value')!;
const waterResource = document.querySelector<HTMLElement>('#water-resource')!;
const water = document.querySelector<HTMLMeterElement>('#water')!;
const waterValue = document.querySelector<HTMLElement>('#water-value')!;
const saveStatus = document.querySelector<HTMLElement>('#save-status')!;
const hotbarGrid = document.querySelector<HTMLElement>('#hotbar-slots')!;
const hotbarSelection = document.querySelector<HTMLElement>('#hotbar-selection')!;
const checkpointStore = createCheckpointStore(() => window.localStorage);
const loaded = checkpointStore.load();
let unreadableSave = loaded.kind === 'invalid';
let renderedFarm: Farm | undefined;
let renderedMinute: number | undefined;
let currentPrompt = '';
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
  reset: () => scene?.reset(),
});
const controls = new Controls(
  touch,
  (command) => menus.command(command) || (command === 'x' && !!scene?.cycleInventory(1)) ||
    (command === 'b' && !!scene?.cancelFishing()),
  menus.navigate,
  (index) => !!scene?.selectInventory(index),
);
const hotbar = Array.from({ length: HOTBAR_SLOTS }, (_, index) => {
  const slot = createInventorySlot(index, true);
  hotbarGrid.append(slot.button);
  slot.button.addEventListener('click', () => {
    if (scene?.selectInventory(index)) gameParent.focus({ preventScroll: true });
  });
  return slot;
});
let startRequested = false;
let sceneReady = false;
let loadFailed = false;
let lockedOrientation = false;
let stageWidth = 0;
let stageHeight = 0;

function refreshDialogs(): void {
  const playing = stage.hasAttribute('data-playing');
  gameParent.inert = !playing || !dialog.hidden;
  gameInterface.inert = gameParent.inert;
  controls.setEnabled(playing);
}

function updateView({ farm, menu, minute, prompt: hint, announcement, forcedSleep }: FarmView): void {
  if (minute !== renderedMinute) {
    clock.textContent = formatHour(minute);
    renderedMinute = minute;
  }
  if (farm !== renderedFarm) {
    if (farm.day !== renderedFarm?.day) date.textContent = formatDate(farm.day);
    seeds.textContent = String(itemCount(farm, 'turnip-seed'));
    coins.textContent = String(farm.coins);
    energy.max = MAX_ENERGY;
    energy.value = farm.energy;
    energyValue.textContent = farm.energy + '/' + MAX_ENERGY;
    const slot = farm.inventory[farm.selectedSlot];
    waterResource.hidden = !slot || !('water' in slot);
    if (slot && 'water' in slot) {
      water.max = ITEMS[slot.item].capacity;
      water.value = slot.water;
      waterValue.textContent = slot.water + '/' + water.max;
    }
    if (farm.inventory !== renderedFarm?.inventory || farm.selectedSlot !== renderedFarm.selectedSlot) {
      hotbar.forEach((button, index) => button.render(farm.inventory[index], index === farm.selectedSlot));
      hotbarSelection.textContent = slot ? ITEMS[slot.item].name : 'Espacio vacío';
    }
    renderedFarm = farm;
  }

  currentPrompt = hint;
  if (announcement) {
    feedback.textContent = announcement;
    prompt.textContent = announcement;
    window.clearTimeout(feedbackTimer);
    feedbackTimer = window.setTimeout(() => {
      feedbackTimer = undefined;
      prompt.textContent = currentPrompt;
    }, 1100);
  } else if (feedbackTimer === undefined) {
    prompt.textContent = hint;
  }

  const wasOpen = !dialog.hidden;
  menus.update(farm, menu, forcedSleep);
  inventoryToggle.setAttribute('aria-expanded', String(menu === 'inventory' || menu === 'stats'));
  refreshDialogs();
  if (wasOpen && menu === 'world') gameParent.focus({ preventScroll: true });
}

function showSaveStatus(message: string): void {
  saveStatus.hidden = message.length === 0;
  saveStatus.textContent = message;
}

function saveCheckpoint(value: Checkpoint, replacing: boolean): void {
  if (unreadableSave && !replacing) return;
  if (checkpointStore.save(value)) {
    unreadableSave = false;
    showSaveStatus('');
  } else {
    showSaveStatus('El navegador no pudo guardar este amanecer.');
  }
}

function resizeGame(): void {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (width === 0 || height === 0) return;

  stageWidth = width;
  stageHeight = height;

  // Fit the playable map, then extend the low-resolution canvas through the surrounding scenery.
  const zoom = Math.min(width / MAP_PIXEL_WIDTH, height / MAP_PIXEL_HEIGHT);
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
    if (stage.clientWidth !== stageWidth || stage.clientHeight !== stageHeight) {
      showGameWhenReady();
      return;
    }
    stage.toggleAttribute('data-playing', true);
    stage.inert = false;
    launch.hidden = true;
    launch.removeAttribute('aria-busy');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#182822');
    refreshDialogs();
    if (loaded.kind === 'new') scene?.saveCheckpoint();
    scene?.startClock();
    gameParent.focus({ preventScroll: true });
  });
}

async function enterFullscreen(): Promise<void> {
  if (fullscreen.hidden || document.fullscreenElement === shell) return;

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

function updateFullscreen(): void {
  const active = document.fullscreenElement === shell;
  const label = active ? 'Salir de pantalla completa' : 'Pantalla completa';
  fullscreen.hidden = !active && (!document.fullscreenEnabled || !shell.requestFullscreen);
  fullscreen.setAttribute('aria-label', label);
  fullscreen.title = label;
}

start.addEventListener('click', () => {
  if (loadFailed) {
    window.location.reload();
    return;
  }
  if (mobile.matches) void enterFullscreen();
  enableFarmAudio();
  startRequested = true;
  start.disabled = true;
  launch.setAttribute('aria-busy', 'true');
  showGameWhenReady();
});

fullscreen.addEventListener('click', () => {
  if (document.fullscreenElement === shell) {
    void document.exitFullscreen().catch(() => updateFullscreen());
  } else {
    void enterFullscreen();
  }
  gameParent.focus({ preventScroll: true });
});

document.addEventListener('fullscreenchange', () => {
  controls.clear();
  if (lockedOrientation && document.fullscreenElement !== shell) {
    orientation?.unlock();
    lockedOrientation = false;
  }
  updateFullscreen();
  resizeGame();
  requestAnimationFrame(() => {
    if (!gameParent.inert) {
      gameParent.focus({ preventScroll: true });
    }
  });
});

orientation?.addEventListener('change', () => {
  controls.clear();
  resizeGame();
});

portrait.addEventListener('change', () => controls.clear());

mobile.addEventListener('change', () => {
  controls.clear();
  resizeGame();
});

document.querySelector<HTMLButtonElement>('#reset')!.addEventListener('click', () => scene?.requestReset());
stage.addEventListener('wheel', (event) => {
  if (event.ctrlKey || event.metaKey || event.deltaY === 0 || gameParent.inert) return;
  if (scene?.cycleInventory(event.deltaY > 0 ? 1 : -1)) event.preventDefault();
}, { passive: false });

refreshDialogs();
updateFullscreen();
if (loaded.kind === 'saved') start.textContent = 'Continuar';
if (loaded.kind === 'invalid') showSaveStatus('Guardado ilegible. Reinicia la partida para reemplazarlo.');
if (loaded.kind === 'unavailable') showSaveStatus('El guardado local no está disponible.');
stage.hidden = false;
start.disabled = false;
new ResizeObserver(resizeGame).observe(stage);
resizeGame();

void Promise.all([import('phaser'), import('./farm-scene')]).then(([{ default: Phaser }, { FarmScene }]) => {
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
    width: MAP_PIXEL_WIDTH,
    height: MAP_PIXEL_HEIGHT,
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
}).catch((error: unknown) => {
  console.error('Suruyin Moon could not load.', error);
  loadFailed = true;
  start.textContent = 'Recargar';
  start.disabled = false;
  launch.removeAttribute('aria-busy');
});
