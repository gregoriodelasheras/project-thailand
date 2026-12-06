import { mapFrame, maps, TILE_SIZE } from './map.ts';

const farm = maps.farm;
const frame = mapFrame('farm');
const bounds = {
  left: farm.left * TILE_SIZE,
  top: farm.top * TILE_SIZE,
  width: farm.width * TILE_SIZE,
  height: farm.height * TILE_SIZE,
};

export function farmCanvas(width: number, height: number) {
  const scale = Math.min(width / (frame.width * TILE_SIZE), height / (frame.height * TILE_SIZE));
  return {
    scale,
    width: Math.min(bounds.width, Math.floor(width / scale + 1e-9)),
    height: Math.min(bounds.height, Math.floor(height / scale + 1e-9)),
  };
}

export function farmCameraScroll(width: number, height: number, targetX: number, targetY: number) {
  const clamp = (start: number, length: number, visible: number, target: number) =>
    Math.max(start, Math.min(start + Math.max(0, length - visible), Math.round(target - visible / 2)));
  return {
    x: clamp(bounds.left, bounds.width, width, targetX),
    y: clamp(bounds.top, bounds.height, height, targetY),
  };
}
