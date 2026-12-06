import type { InventoryItem } from './farm';
import { createSlotList } from './inventory-slot';
import { quickLayout, quickPages, revealPage } from './quick-layout';

export function createQuickAccess(root: HTMLElement, stage: HTMLElement, select: (index: number) => void) {
  const grid = root.querySelector<HTMLElement>('#hotbar-slots')!;
  const { slots, resize } = createSlotList(grid, select, true);
  let count = 8;
  let size = 36;
  let page = 0;
  let starts = [0];
  let equipped = 0;
  let drag: {
    id: number; x: number; y: number; a: number; b: number; moved: boolean;
  } | undefined;
  let suppressClick = false;
  let lastWheel = -Infinity;

  function showPage(index: number): void {
    page = Math.max(0, Math.min(index, starts.length - 1));
    const first = starts[page];
    const end = Math.min(first + count, slots.length);
    for (const [index, { button }] of slots.entries()) {
      const hidden = index < first || index >= end;
      if (hidden && button === document.activeElement) root.focus({ preventScroll: true });
      button.hidden = hidden;
    }
    root.toggleAttribute('data-prev', page > 0);
    root.toggleAttribute('data-next', page < starts.length - 1);
    if (slots.length > 0) {
      root.setAttribute('aria-label', 'Barra rápida, espacios ' + (first + 1) + ' a ' + end + ' de ' + slots.length);
    }
  }

  function fit(): void {
    if (!root.clientHeight) return;
    const layout = quickLayout(root.clientHeight, slots.length || 8);
    if (layout.size !== size) {
      size = layout.size;
      stage.style.setProperty('--slot-size', size + 'px');
    }
    if (layout.count === count) return;
    count = layout.count;
    starts = quickPages(slots.length, count);
    showPage(revealPage(starts, Math.min(page, starts.length - 1), count, equipped));
  }

  function update(inventory: readonly (InventoryItem | null)[], active: number): void {
    const changed = inventory.length !== slots.length;
    const reveal = active !== equipped || changed;
    equipped = active;
    resize(inventory.length);
    if (changed) {
      starts = quickPages(slots.length, count);
      fit();
    }
    slots.forEach(({ render }, index) => render(inventory[index], index === active));
    showPage(reveal ? revealPage(starts, Math.min(page, starts.length - 1), count, active) : page);
  }

  root.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    const transform = getComputedStyle(stage).transform;
    const axes = transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, a: axes.a, b: axes.b, moved: false };
  });

  root.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId || drag.moved) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
    drag.moved = true;
    root.setPointerCapture(event.pointerId);
  });

  root.addEventListener('pointerup', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const { x, y, a, b, moved } = drag;
    drag = undefined;
    const dx = event.clientX - x;
    const dy = event.clientY - y;
    const vertical = dy * a - dx * b;
    const horizontal = dx * a + dy * b;
    suppressClick = moved || Math.hypot(dx, dy) >= 6;
    if (Math.abs(vertical) >= 24 && Math.abs(vertical) > Math.abs(horizontal)) {
      showPage(page + (vertical < 0 ? 1 : -1));
    }
  });

  function cancel(event: PointerEvent): void {
    if (drag?.id === event.pointerId) {
      suppressClick = drag.moved;
      drag = undefined;
    }
  }
  root.addEventListener('pointercancel', cancel);
  root.addEventListener('pointerleave', (event) => { if (!drag?.moved) cancel(event); });
  root.addEventListener('lostpointercapture', (event) => { if (event.target === root) cancel(event); });
  root.addEventListener('click', (event) => {
    if (suppressClick && event.detail > 0) event.stopPropagation();
  }, true);

  root.addEventListener('wheel', (event) => {
    if (event.ctrlKey || event.metaKey || Math.abs(event.deltaY) < 4) return;
    event.preventDefault();
    if (event.timeStamp - lastWheel < 180) return;
    lastWheel = event.timeStamp;
    showPage(page + (event.deltaY > 0 ? 1 : -1));
  }, { passive: false });

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'PageUp' && event.key !== 'PageDown') return;
    event.preventDefault();
    showPage(page + (event.key === 'PageDown' ? 1 : -1));
  });

  return { update, fit };
}
