import Phaser from 'phaser';
import { Controls } from './controls';
import { HARVEST_GOAL } from './farm';
import { FarmScene } from './farm-scene';
import { MAP_HEIGHT, MAP_WIDTH, TILE_SIZE } from './map';
import turnipUrl from './assets/turnip.png';
import './style.css';

const gameParent = document.querySelector<HTMLDivElement>('#game')!;
const touch = document.querySelector<HTMLDivElement>('#touch-controls')!;
const action = document.querySelector<HTMLButtonElement>('#touch-action')!;
const result = document.querySelector<HTMLDivElement>('#result')!;
const replay = document.querySelector<HTMLButtonElement>('#replay')!;
const panel = document.querySelector<HTMLElement>('.farm-panel')!;
const day = document.querySelector<HTMLElement>('#day')!;
const seeds = document.querySelector<HTMLElement>('#seeds')!;
const harvest = document.querySelector<HTMLElement>('#harvest')!;
const prompt = document.querySelector<HTMLElement>('#prompt')!;
const feedback = document.querySelector<HTMLElement>('#feedback')!;
document.querySelector<HTMLImageElement>('#result-crop')!.src = turnipUrl;

const controls = new Controls(touch, action);
const scene = new FarmScene(controls, ({ farm, prompt: hint, action: availableAction, announcement }) => {
  day.textContent = String(farm.day);
  seeds.textContent = String(farm.seeds);
  harvest.textContent = String(farm.harvested);
  prompt.textContent = hint;
  action.textContent = availableAction ?? 'Acción';
  if (announcement) feedback.textContent = announcement;

  const completed = farm.harvested >= HARVEST_GOAL;
  if (result.hidden === !completed) return;
  result.hidden = !completed;
  gameParent.inert = completed;
  touch.inert = completed;
  panel.inert = completed;
  if (completed) {
    controls.clear();
    replay.focus();
  }
});

function restart(): void {
  scene.reset();
  gameParent.focus({ preventScroll: true });
}

document.querySelector<HTMLButtonElement>('#reset')!.addEventListener('click', restart);
replay.addEventListener('click', restart);
result.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') {
    event.preventDefault();
    replay.focus();
  }
});

new Phaser.Game({
  type: Phaser.AUTO,
  parent: gameParent,
  width: MAP_WIDTH * TILE_SIZE,
  height: MAP_HEIGHT * TILE_SIZE,
  scale: { mode: Phaser.Scale.NONE },
  pixelArt: true,
  backgroundColor: '#6f9c53',
  scene,
});
