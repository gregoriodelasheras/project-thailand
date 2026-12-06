type Point = { x: number; y: number };
type Gesture = {
  id: number;
  start: Point;
  point: Point;
  mode: 'pending' | 'follow' | 'consumed';
  timer?: number;
};

type WorldPointerActions = {
  start: (point: Point) => 'navigate' | 'consumed' | undefined;
  tap: (point: Point) => void;
  follow: (point?: Point) => void;
  cancel: () => void;
};

export function bindWorldPointer(surface: HTMLElement, actions: WorldPointerActions) {
  let active: Gesture | undefined;
  const inside = ({ x, y }: Point) => surface.contains(document.elementFromPoint(x, y));
  const pointFor = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });

  function release(gesture: Gesture) {
    active = undefined;
    window.clearTimeout(gesture.timer);
    if (surface.hasPointerCapture(gesture.id)) surface.releasePointerCapture(gesture.id);
  }

  function cancel() {
    if (active) release(active);
    actions.cancel();
  }

  function follow(gesture: Gesture) {
    window.clearTimeout(gesture.timer);
    gesture.mode = 'follow';
    actions.follow(inside(gesture.point) ? gesture.point : undefined);
  }

  surface.addEventListener('pointerdown', (event) => {
    if (active || !event.isPrimary || event.button !== 0) return;
    const point = pointFor(event);
    const mode = actions.start(point);
    if (!mode) return;
    event.preventDefault();
    surface.focus({ preventScroll: true });
    surface.setPointerCapture(event.pointerId);
    const gesture: Gesture = { id: event.pointerId, start: point, point, mode: mode === 'navigate' ? 'pending' : 'consumed' };
    active = gesture;
    if (gesture.mode === 'pending') {
      gesture.timer = window.setTimeout(() => {
        if (active === gesture && gesture.mode === 'pending') follow(gesture);
      }, 250);
    }
  });

  surface.addEventListener('pointermove', (event) => {
    if (!active || active.id !== event.pointerId || active.mode === 'consumed') return;
    active.point = pointFor(event);
    if (active.mode === 'follow' || Math.hypot(active.point.x - active.start.x, active.point.y - active.start.y) > 8) {
      follow(active);
    }
  });

  surface.addEventListener('pointerup', (event) => {
    const gesture = active;
    if (!gesture || gesture.id !== event.pointerId) return;
    release(gesture);
    const point = pointFor(event);
    if (gesture.mode === 'pending' && inside(point)) actions.tap(point);
    else if (gesture.mode !== 'consumed') actions.cancel();
  });

  const interrupted = (event: PointerEvent) => { if (active?.id === event.pointerId) cancel(); };
  surface.addEventListener('pointercancel', interrupted);
  surface.addEventListener('lostpointercapture', interrupted);
  surface.addEventListener('contextmenu', (event) => event.preventDefault());
  return {
    cancel,
    refreshFollow: () => {
      if (active?.mode === 'follow') follow(active);
    },
  };
}
