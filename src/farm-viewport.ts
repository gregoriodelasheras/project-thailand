import { mapFrame, maps, TILE_SIZE, type MapId } from './map.ts';

const frame = mapFrame('farm');

function pixelBounds(map: MapId) {
  const { left, top, width, height } = maps[map];
  return { left: left * TILE_SIZE, top: top * TILE_SIZE, width: width * TILE_SIZE, height: height * TILE_SIZE };
}

export function farmCanvas(width: number, height: number, map: MapId = 'farm') {
  const bounds = pixelBounds(map);
  const scale = Math.min(width / (frame.width * TILE_SIZE), height / (frame.height * TILE_SIZE));
  return {
    scale,
    width: Math.min(bounds.width, Math.floor(width / scale + 1e-9)),
    height: Math.min(bounds.height, Math.floor(height / scale + 1e-9)),
  };
}

export function farmCameraScroll(width: number, height: number, targetX: number, targetY: number, map: MapId = 'farm') {
  const bounds = pixelBounds(map);
  const clamp = (start: number, length: number, visible: number, target: number) =>
    Math.max(start, Math.min(start + Math.max(0, length - visible), Math.round(target - visible / 2)));
  return {
    x: clamp(bounds.left, bounds.width, width, targetX),
    y: clamp(bounds.top, bounds.height, height, targetY),
  };
}
