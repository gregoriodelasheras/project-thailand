export type Direction = 'up' | 'left' | 'down' | 'right';

const movement = new Map<string, Direction>([
  ['ArrowUp', 'up'], ['KeyW', 'up'],
  ['ArrowLeft', 'left'], ['KeyA', 'left'],
  ['ArrowDown', 'down'], ['KeyS', 'down'],
  ['ArrowRight', 'right'], ['KeyD', 'right'],
]);

export const steps: Record<Direction, readonly [number, number]> = {
  up: [0, -1],
  left: [-1, 0],
  down: [0, 1],
  right: [1, 0],
};

export class Controls {
  private enabled = true;
  private held = new Map<string | number, Direction>();
  private pendingDirection?: Direction;
  private pendingAction = false;
  private directionButtons = new Map<HTMLButtonElement, Direction>();

  constructor(touch: HTMLElement, action: HTMLButtonElement) {
    for (const button of touch.querySelectorAll<HTMLButtonElement>('[data-direction]')) {
      const direction = button.dataset.direction as Direction;
      this.directionButtons.set(button, direction);

      button.addEventListener('pointerdown', (event) => {
        if (!this.enabled || event.button !== 0) return;
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        this.press(event.pointerId, direction);
      });

      for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(eventName, (event) => {
          this.release((event as PointerEvent).pointerId);
        });
      }

      button.addEventListener('click', (event) => {
        if (this.enabled && event.detail === 0) this.pendingDirection = direction;
      });
      button.addEventListener('contextmenu', (event) => event.preventDefault());
    }

    action.addEventListener('pointerdown', (event) => {
      if (!this.enabled || event.button !== 0) return;
      event.preventDefault();
      this.pendingAction = true;
    });
    action.addEventListener('click', (event) => {
      if (this.enabled && event.detail === 0) this.pendingAction = true;
    });
    action.addEventListener('contextmenu', (event) => event.preventDefault());

    window.addEventListener('keydown', (event) => {
      if (!this.enabled) return;
      const target = event.target;
      if ((target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable]')) ||
          event.ctrlKey || event.altKey || event.metaKey) return;

      const direction = movement.get(event.code);
      if (direction) {
        event.preventDefault();
        if (!event.repeat) this.press(event.code, direction);
      }
      if (event.code === 'Space' && !(target instanceof HTMLElement && target.matches('button, a'))) {
        event.preventDefault();
        if (!event.repeat) this.pendingAction = true;
      }
    });

    window.addEventListener('keyup', (event) => this.release(event.code));
    window.addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear();
    });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.clear();
  }

  takeDirection(): Direction | undefined {
    const direction = this.pendingDirection ?? Array.from(this.held.values()).at(-1);
    this.pendingDirection = undefined;
    return direction;
  }

  takeAction(): boolean {
    const action = this.pendingAction;
    this.pendingAction = false;
    return action;
  }

  clear(): void {
    this.held.clear();
    this.pendingDirection = undefined;
    this.pendingAction = false;
    this.updateButtons();
  }

  private press(id: string | number, direction: Direction): void {
    this.held.set(id, direction);
    this.pendingDirection = direction;
    this.updateButtons();
  }

  private release(id: string | number): void {
    if (this.held.delete(id)) this.updateButtons();
  }

  private updateButtons(): void {
    const held = new Set(this.held.values());
    for (const [button, direction] of this.directionButtons) {
      button.classList.toggle('is-pressed', held.has(direction));
    }
  }
}
