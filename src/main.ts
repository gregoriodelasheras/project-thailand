import type Phaser from 'phaser';
import { Controls } from './controls';
import { HARVEST_GOAL } from './farm';
import type { FarmScene, FarmView } from './farm-scene';
import { MAP_HEIGHT, MAP_WIDTH, TILE_SIZE } from './map';
import turnipUrl from './assets/turnip.png';

type LockableOrientation = ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };

const MAP_PIXEL_WIDTH = MAP_WIDTH * TILE_SIZE;
const MAP_PIXEL_HEIGHT = MAP_HEIGHT * TILE_SIZE;

const shell = document.querySelector<HTMLElement>('#game-shell')!;
const stage = document.querySelector<HTMLDivElement>('#game-stage')!;
const gameParent = document.querySelector<HTMLDivElement>('#game')!;
const gameInterface = document.querySelector<HTMLDivElement>('#game-interface')!;
const touch = document.querySelector<HTMLDivElement>('#touch-controls')!;
const action = document.querySelector<HTMLButtonElement>('#touch-action')!;
const launch = document.querySelector<HTMLDivElement>('#launch')!;
const start = document.querySelector<HTMLButtonElement>('#start')!;
const result = document.querySelector<HTMLDivElement>('#result')!;
const replay = document.querySelector<HTMLButtonElement>('#replay')!;
const fullscreen = document.querySelector<HTMLButtonElement>('#fullscreen')!;
const day = document.querySelector<HTMLElement>('#day')!;
const seeds = document.querySelector<HTMLElement>('#seeds')!;
const harvest = document.querySelector<HTMLElement>('#harvest')!;
const prompt = document.querySelector<HTMLElement>('#prompt')!;
const feedback = document.querySelector<HTMLElement>('#feedback')!;
document.querySelector<HTMLImageElement>('#result-crop')!.src = turnipUrl;

const mobile = window.matchMedia('(pointer: coarse) and (hover: none)');
const portrait = window.matchMedia('(orientation: portrait)');
const orientation = screen.orientation as LockableOrientation | undefined;
const controls = new Controls(touch, action);
let game: Phaser.Game | undefined;
let scene: FarmScene | undefined;
let startRequested = false;
let sceneReady = false;
let loadFailed = false;
let completed = false;
let lockedOrientation = false;
let stageWidth = 0;
let stageHeight = 0;

function refreshDialogs(): void {
  result.hidden = !completed;
  const playing = stage.hasAttribute('data-playing') && !completed;
  gameParent.inert = !playing;
  gameInterface.inert = !playing;
  controls.setEnabled(playing);
}

function updateView({ farm, prompt: hint, action: availableAction, announcement }: FarmView): void {
  day.textContent = String(farm.day);
  seeds.textContent = String(farm.seeds);
  harvest.textContent = String(farm.harvested);
  prompt.textContent = hint;
  action.textContent = availableAction ?? 'Acción';
  if (announcement) feedback.textContent = announcement;

  const reachedGoal = farm.harvested >= HARVEST_GOAL;
  if (reachedGoal === completed) return;
  completed = reachedGoal;
  refreshDialogs();
  if (completed) replay.focus({ preventScroll: true });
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

function restart(): void {
  scene?.reset();
  gameParent.focus({ preventScroll: true });
}

start.addEventListener('click', () => {
  if (loadFailed) {
    window.location.reload();
    return;
  }
  if (mobile.matches) void enterFullscreen();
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
    if (stage.hasAttribute('data-playing') && !completed) {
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

document.querySelector<HTMLButtonElement>('#reset')!.addEventListener('click', restart);
replay.addEventListener('click', restart);
result.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') {
    event.preventDefault();
    replay.focus();
  }
});

refreshDialogs();
updateFullscreen();
stage.hidden = false;
start.disabled = false;
new ResizeObserver(resizeGame).observe(stage);
resizeGame();

void Promise.all([import('phaser'), import('./farm-scene')]).then(([{ default: Phaser }, { FarmScene }]) => {
  scene = new FarmScene(controls, updateView, () => {
    sceneReady = true;
    showGameWhenReady();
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
