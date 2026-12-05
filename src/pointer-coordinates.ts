type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Axes = { a: number; b: number; c: number; d: number };

export function canvasPoint(client: Point, center: Point, css: Size, game: Size, axes: Axes): Point {
  // The canvas is centered in the stage. The center of its transformed bounds is
  // still the canvas center, even when the mobile fallback rotates the stage.
  const x = client.x - center.x;
  const y = client.y - center.y;
  const determinant = axes.a * axes.d - axes.b * axes.c;
  return {
    x: ((axes.d * x - axes.c * y) / determinant / css.width + .5) * game.width,
    y: ((axes.a * y - axes.b * x) / determinant / css.height + .5) * game.height,
  };
}
