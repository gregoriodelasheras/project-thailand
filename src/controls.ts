export type Direction = 'up' | 'left' | 'down' | 'right';
export type Command = 'a' | 'b' | 'x' | 'y' | 'start';

const movement = new Map<string, Direction>([
  ['ArrowUp', 'up'], ['KeyW', 'up'],
  ['ArrowLeft', 'left'], ['KeyA', 'left'],
  ['ArrowDown', 'down'], ['KeyS', 'down'],
  ['ArrowRight', 'right'], ['KeyD', 'right'],
]);

const commands = new Map<string, Command>([
  ['Space', 'a'], ['Escape', 'b'], ['KeyX', 'x'], ['KeyY', 'y'], ['KeyI', 'start'],
]);

export const steps: Record<Direction, readonly [number, number]> = {
  up: [0, -1],
  left: [-1, 0],
  down: [0, 1],
  right: [1, 0],
};

export class Controls {
  private enabled = true;
  private held = new Map<string, Direction>();
  private pendingDirection?: Direction;
  private pendingAction?: 'a' | 'y';

  constructor(
    private onCommand: (command: Command) => boolean,
    private onMenuDirection: (direction: Direction) => boolean,
    private onHotbarSelect: (index: number) => boolean,
  ) {
    window.addEventListener('keydown', (event) => {
      if (!this.enabled) return;
      const target = event.target;
      if ((target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable]')) ||
          event.ctrlKey || event.altKey || event.metaKey) return;

      const direction = movement.get(event.code);
      if (direction) {
        event.preventDefault();
        if (!event.repeat) this.press(event.code, direction);
        return;
      }

      if (/^Digit[0-9]$/.test(event.code) && !event.repeat &&
          this.onHotbarSelect((Number(event.code.at(-1)) || 10) - 1)) {
        event.preventDefault();
        return;
      }

      const command = commands.get(event.code);
      const nativeAction = target instanceof HTMLElement && target.matches('button:not([data-slot]), a');
      if (command && !(command === 'a' && nativeAction)) {
        event.preventDefault();
        if (!event.repeat) this.command(command);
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

  takeAction(): 'a' | 'y' | undefined {
    const action = this.pendingAction;
    this.pendingAction = undefined;
    return action;
  }

  clear(): void {
    this.held.clear();
    this.pendingDirection = undefined;
    this.pendingAction = undefined;
  }

  private press(id: string, direction: Direction): void {
    if (this.onMenuDirection(direction)) return;
    this.held.set(id, direction);
    this.pendingDirection = direction;
  }

  private command(command: Command): void {
    if (!this.onCommand(command) && (command === 'a' || command === 'y')) this.pendingAction = command;
  }

  private release(id: string): void {
    this.held.delete(id);
  }
}
