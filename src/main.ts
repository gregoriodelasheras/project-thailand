import Phaser from 'phaser';
import { Controls } from './controls';
import { HARVEST_GOAL } from './farm';
import { FarmScene } from './farm-scene';
import { MAP_HEIGHT, MAP_WIDTH, TILE_SIZE } from './map';
import turnipUrl from './assets/turnip.png';
import './style.css';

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
const orientation = screen.orientation as LockableOrientation | undefined;
const controls = new Controls(touch, action);
let started = !mobile.matches;
let completed = false;
let gameReady = false;
let lockedOrientation = false;
let stageWidth = 0;
let stageHeight = 0;

function refreshDialogs(): void {
  launch.hidden = started;
  result.hidden = !completed;
  const playing = started && !completed;
  gameParent.inert = !playing;
  gameInterface.inert = !playing;
  controls.setEnabled(playing);
}

const scene = new FarmScene(controls, ({ farm, prompt: hint, action: availableAction, announcement }) => {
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
});

function resizeGame(): void {
  const hostWidth = shell.clientWidth;
  const hostHeight = shell.clientHeight;
  if (hostWidth === 0 || hostHeight === 0) return;

  const rotated = mobile.matches && hostHeight > hostWidth;
  const width = rotated ? hostHeight : hostWidth;
  const height = rotated ? hostWidth : hostHeight;
  if (width !== stageWidth || height !== stageHeight || rotated !== shell.hasAttribute('data-rotated')) {
    controls.clear();
    stageWidth = width;
    stageHeight = height;
    stage.style.setProperty('--stage-width', width + 'px');
    stage.style.setProperty('--stage-height', height + 'px');
  }
  shell.toggleAttribute('data-mobile', mobile.matches);
  shell.toggleAttribute('data-rotated', rotated);

  // Fit the playable map, then extend the low-resolution canvas through the surrounding scenery.
  const zoom = Math.min(width / MAP_PIXEL_WIDTH, height / MAP_PIXEL_HEIGHT);
  const canvasWidth = Math.ceil(width / zoom / 2) * 2;
  const canvasHeight = Math.ceil(height / zoom / 2) * 2;
  gameParent.style.setProperty('--canvas-width', canvasWidth * zoom + 'px');
  gameParent.style.setProperty('--canvas-height', canvasHeight * zoom + 'px');
  if (gameReady && (game.scale.width !== canvasWidth || game.scale.height !== canvasHeight)) {
    game.scale.resize(canvasWidth, canvasHeight);
  }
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
  scene.reset();
  gameParent.focus({ preventScroll: true });
}

start.addEventListener('click', () => {
  void enterFullscreen();
  started = true;
  refreshDialogs();
  gameParent.focus({ preventScroll: true });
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
});

orientation?.addEventListener('change', () => {
  controls.clear();
  resizeGame();
});

mobile.addEventListener('change', () => {
  if (!mobile.matches && !started) {
    started = true;
    refreshDialogs();
  }
  controls.clear();
  resizeGame();
});

document.querySelector<HTMLButtonElement>('#reset')!.addEventListener('click', restart);
replay.addEventListener('click', restart);
for (const [dialog, button] of [[launch, start], [result, replay]] as const) {
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      button.focus();
    }
  });
}

refreshDialogs();
updateFullscreen();
if (!started) start.focus({ preventScroll: true });

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: gameParent,
  width: MAP_PIXEL_WIDTH,
  height: MAP_PIXEL_HEIGHT,
  scale: { mode: Phaser.Scale.NONE },
  pixelArt: true,
  backgroundColor: '#81a758',
  callbacks: {
    postBoot: () => {
      gameReady = true;
      requestAnimationFrame(resizeGame);
    },
  },
  scene,
});

new ResizeObserver(resizeGame).observe(shell);
resizeGame();
