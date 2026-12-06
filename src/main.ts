import type Phaser from 'phaser';
import { farmCanvas } from './farm-viewport';
import { formatDate, formatHour } from './farm-time';
import { bindWorldPointer } from './world-pointer';
import { canvasPoint } from './pointer-coordinates';
import { createQuickAccess } from './quick-access';
import { Controls } from './controls';
import { MAX_ENERGY, wateringCapacity, type Farm } from './farm';
import { createCheckpointStore, type Checkpoint } from './checkpoint';
import { enableFarmAudio } from './farm-audio';
import { createFarmMenus } from './farm-menus';
import type { FarmScene, FarmView } from './farm-scene';
import { mapFrame, maps, TILE_SIZE, type MapId } from './map';

type LockableOrientation = ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };

const farmFrame = mapFrame('farm');

const shell = document.querySelector<HTMLElement>('#game-shell')!;
const stage = document.querySelector<HTMLDivElement>('#game-stage')!;
const gameParent = document.querySelector<HTMLDivElement>('#game')!;
const gameInterface = document.querySelector<HTMLDivElement>('#game-interface')!;
const launch = document.querySelector<HTMLDivElement>('#launch')!;
const continueGame = document.querySelector<HTMLButtonElement>('#continue-game')!;
const newGame = document.querySelector<HTMLButtonElement>('#new-game')!;
const newGameDialog = document.querySelector<HTMLDialogElement>('#new-game-dialog')!;
const confirmNewGame = document.querySelector<HTMLButtonElement>('#confirm-new-game')!;
const dialog = document.querySelector<HTMLDivElement>('#farm-dialog')!;
const inventoryToggle = document.querySelector<HTMLButtonElement>('#inventory-toggle')!;
const launchStatus = document.querySelector<HTMLElement>('#launch-status')!;
const date = document.querySelector<HTMLElement>('#farm-date')!;
const clock = document.querySelector<HTMLElement>('#farm-clock')!;
const coins = document.querySelector<HTMLElement>('#coins')!;
const feedback = document.querySelector<HTMLElement>('#feedback')!;
const energy = document.querySelector<HTMLMeterElement>('#energy')!;
const energyValue = document.querySelector<HTMLElement>('#energy-value')!;
const waterResource = document.querySelector<HTMLElement>('#water-resource')!;
const water = document.querySelector<HTMLMeterElement>('#water')!;
const waterValue = document.querySelector<HTMLElement>('#water-value')!;
const saveStatus = document.querySelector<HTMLElement>('#save-status')!;
const quickAccess = document.querySelector<HTMLElement>('#quick-access')!;
const checkpointStore = createCheckpointStore(() => window.localStorage);
let renderedFarm: Farm | undefined;
let activeMap: MapId = 'farm';
let renderedMinute: number | undefined;
let renderedActiveSlot: number | undefined;
let feedbackTimer: number | undefined;
let saveStatusTimer: number | undefined;
let launchStatusTimer: number | undefined;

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
  requestExit: () => scene?.requestExit(),
  exit: exitToTitle,
  sleep: () => scene?.confirmSleep(),
  eat: (index) => scene?.eat(index),
  buy: (shop, id, count, token) => scene?.buy(shop, id, count, token) ?? 'El comercio no está disponible.',
  tendHen: (action) => scene?.tendHen(action) ?? 'La gallina no está disponible.',
});
const controls = new Controls(
  (command) => menus.command(command) || (command === 'x' && !!scene?.cycleInventory(1)) ||
    (command === 'b' && (!!scene?.cancelFishing() || !!scene?.cancelNavigation())),
  menus.navigate,
  (index) => !!scene?.selectInventory(index),
);
const hotbar = createQuickAccess(quickAccess, stage, (index) => {
  if (scene?.selectInventory(index)) gameParent.focus({ preventScroll: true });
});

function worldPoint(client: { x: number; y: number }) {
  if (!game || !scene) return;
  const canvas = game.canvas;
  const bounds = canvas.getBoundingClientRect();
  const style = getComputedStyle(canvas);
  const size = { width: parseFloat(style.width), height: parseFloat(style.height) };
  if (!size.width || !size.height) return;
  const transform = getComputedStyle(stage).transform;
  const axes = transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
  const screen = canvasPoint(client,
    { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 },
    size, game.scale.gameSize, axes);
  if (screen.x < 0 || screen.y < 0 || screen.x >= game.scale.width || screen.y >= game.scale.height) return;
  const camera = scene.cameras.main;
  return { x: screen.x + camera.scrollX, y: screen.y + camera.scrollY };
}

const { cancel: cancelPointer, refreshFollow } = bindWorldPointer(gameParent, {
  start: (client) => worldPoint(client) ? scene?.pointerStart() : undefined,
  tap: (client) => {
    const point = worldPoint(client);
    if (point) scene?.tapWorld(point.x, point.y);
  },
  follow: (client) => scene?.followWorld(client && worldPoint(client)),
  cancel: () => scene?.cancelNavigation(),
});

let startRequest: { checkpoint?: Checkpoint; prepared: boolean } | undefined;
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

function updateView({ map, transitioning, farm, menu, minute, activeSlot, announcement, forcedSleep, visit }: FarmView): void {
  if (map !== activeMap) {
    activeMap = map;
    cancelPointer();
    window.clearTimeout(feedbackTimer);
    feedback.textContent = '';
    feedback.className = 'sr-only';
    resizeGame();
  }
  if (transitioning) {
    if (!gameParent.hasAttribute('aria-busy')) cancelPointer();
    gameParent.setAttribute('aria-busy', 'true');
  }
  else gameParent.removeAttribute('aria-busy');
  if (stage.dataset.map !== map) {
    stage.dataset.map = map;
    gameParent.setAttribute('aria-label', maps[map].label);
  }
  if (minute !== renderedMinute) {
    clock.textContent = formatHour(minute);
    clock.setAttribute('datetime', formatHour(minute));
    renderedMinute = minute;
  }
  if (farm !== renderedFarm) {
    if (farm.day !== renderedFarm?.day) date.textContent = formatDate(farm.day);
    coins.textContent = String(farm.coins);
    energy.max = MAX_ENERGY;
    energy.value = farm.energy;
    energyValue.textContent = farm.energy + '/' + MAX_ENERGY;
  }
  if (farm.inventory !== renderedFarm?.inventory || farm.upgrades !== renderedFarm?.upgrades || activeSlot !== renderedActiveSlot) {
    const slot = farm.inventory[activeSlot];
    waterResource.hidden = !slot || !('water' in slot);
    if (slot && 'water' in slot) {
      water.max = wateringCapacity(farm);
      water.value = slot.water;
      waterValue.textContent = slot.water + '/' + water.max;
    }
    hotbar.update(farm.inventory, activeSlot);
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
  menus.update(farm, menu, forcedSleep, visit);
  inventoryToggle.setAttribute('aria-expanded', String(menu === 'inventory' || menu === 'stats'));
  refreshDialogs();
  if (!wasOpen && !dialog.hidden) cancelPointer();
  if (wasOpen && menu === 'world') gameParent.focus({ preventScroll: true });
}

function saveCheckpoint(value: Checkpoint): void {
  window.clearTimeout(saveStatusTimer);
  if (checkpointStore.save(value)) {
    saveStatus.className = 'sr-only';
    saveStatus.textContent = '';
  } else {
    saveStatus.textContent = 'El navegador no pudo guardar la partida.';
    saveStatus.className = 'action-feedback';
    saveStatusTimer = window.setTimeout(() => { saveStatus.className = 'sr-only'; }, 5000);
  }
}

function resizeGame(): void {
  hotbar.fit();
  const width = gameParent.clientWidth;
  const height = gameParent.clientHeight;
  if (width === 0 || height === 0) return;

  if (stage.hasAttribute('data-playing') && (width !== viewportWidth || height !== viewportHeight)) cancelPointer();
  viewportWidth = width;
  viewportHeight = height;

  const frame = mapFrame(activeMap);
  const cabinScale = Math.min(width / (frame.width * TILE_SIZE), height / (frame.height * TILE_SIZE));
  const layout = activeMap !== 'cabin' ? farmCanvas(width, height, activeMap) : {
    scale: cabinScale,
    width: Math.ceil(width / cabinScale / 2) * 2,
    height: Math.ceil(height / cabinScale / 2) * 2,
  };
  gameParent.style.setProperty('--canvas-width', layout.width * layout.scale + 'px');
  gameParent.style.setProperty('--canvas-height', layout.height * layout.scale + 'px');
  if (game && (game.scale.width !== layout.width || game.scale.height !== layout.height)) {
    game.scale.resize(layout.width, layout.height);
  }
}

function showGameWhenReady(): void {
  const request = startRequest;
  if (!request || request.prepared || !sceneReady || !game || !scene) return;

  request.prepared = true;
  scene.beginSession(request.checkpoint);
  showAfterRender(game, request);
}

function showAfterRender(instance: Phaser.Game, request: NonNullable<typeof startRequest>): void {
  resizeGame();
  instance.events.once('postrender', () => {
    if (startRequest !== request) return;
    // Wait for a frame at the new canvas size if fullscreen changed the layout.
    if (gameParent.clientWidth !== viewportWidth || gameParent.clientHeight !== viewportHeight) {
      showAfterRender(instance, request);
      return;
    }
    startRequest = undefined;
    stage.toggleAttribute('data-playing', true);
    stage.inert = false;
    launch.hidden = true;
    launch.removeAttribute('aria-busy');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#182822');
    refreshDialogs();
    if (!request.checkpoint) scene?.saveCheckpoint();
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

function updateTitle(): void {
  const saved = checkpointStore.load().kind === 'saved';
  continueGame.hidden = !saved;
  continueGame.disabled = !saved || !!startRequest;
  newGame.disabled = !!startRequest;
}

function startSession(checkpoint?: Checkpoint): void {
  if (startRequest || launch.hidden) return;
  startRequest = { checkpoint, prepared: false };
  if (mobile.matches) void enterFullscreen();
  enableFarmAudio();
  updateTitle();
  window.clearTimeout(launchStatusTimer);
  launchStatus.hidden = true;
  launch.setAttribute('aria-busy', 'true');
  if (loadFailed) void bootGame();
  else showGameWhenReady();
}

function exitToTitle(): void {
  if (!scene?.endSession()) return;
  cancelPointer();
  stage.removeAttribute('data-playing');
  stage.inert = true;
  dialog.hidden = true;
  inventoryToggle.setAttribute('aria-expanded', 'false');
  refreshDialogs();
  window.clearTimeout(feedbackTimer);
  window.clearTimeout(saveStatusTimer);
  feedback.className = saveStatus.className = 'sr-only';
  feedback.textContent = saveStatus.textContent = '';
  launch.hidden = false;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#73b9eb');
  updateTitle();
  (continueGame.hidden ? newGame : continueGame).focus({ preventScroll: true });
  if (lockedOrientation) {
    orientation?.unlock();
    lockedOrientation = false;
  }
  if (document.fullscreenElement === shell) void document.exitFullscreen().catch(() => {});
}

continueGame.addEventListener('click', () => {
  const loaded = checkpointStore.load();
  if (loaded.kind === 'saved') startSession(loaded.value);
  else {
    updateTitle();
    newGame.focus({ preventScroll: true });
  }
});

newGame.addEventListener('click', () => {
  if (checkpointStore.load().kind === 'saved') newGameDialog.showModal();
  else startSession();
});

confirmNewGame.addEventListener('click', () => {
  newGameDialog.close();
  startSession();
});

window.addEventListener('storage', () => { if (!launch.hidden) updateTitle(); });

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
stage.hidden = false;
updateTitle();
const gameResize = new ResizeObserver(resizeGame);
gameResize.observe(gameParent);
gameResize.observe(quickAccess);
resizeGame();

async function bootGame(): Promise<void> {
  loadFailed = false;
  try {
    const [{ default: Phaser }, { FarmScene }] = await Promise.all([import('phaser'), import('./farm-scene')]);
    scene = new FarmScene(controls, updateView, {
      ready: () => {
        sceneReady = true;
        showGameWhenReady();
      },
      checkpoint: saveCheckpoint,
    });

    new Phaser.Game({
      type: Phaser.AUTO,
      parent: gameParent,
      width: farmFrame.width * TILE_SIZE,
      height: farmFrame.height * TILE_SIZE,
      scale: { mode: Phaser.Scale.NONE },
      pixelArt: true,
      backgroundColor: '#81a758',
      callbacks: {
        postBoot: (instance) => {
          game = instance;
          let scrollX: number | undefined;
          let scrollY: number | undefined;
          instance.events.on('postrender', () => {
            const camera = scene?.cameras?.main;
            if (!camera || (scrollX === camera.scrollX && scrollY === camera.scrollY)) return;
            scrollX = camera.scrollX;
            scrollY = camera.scrollY;
            refreshFollow();
          });
          resizeGame();
        },
      },
      scene,
    });
  } catch (error) {
    console.error('Suruyin Moon could not load.', error);
    loadFailed = true;
    startRequest = undefined;
    launchStatus.textContent = 'No se pudo iniciar la granja.';
    launchStatus.hidden = false;
    launchStatusTimer = window.setTimeout(() => { launchStatus.hidden = true; }, 5000);
    updateTitle();
    launch.removeAttribute('aria-busy');
  }
}

void bootGame();
