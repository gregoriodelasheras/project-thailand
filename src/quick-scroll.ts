// Use native scrolling in the usual orientation. The rotated viewport needs
// a drag measured along its own vertical axis rather than the screen's axis.
export function bindQuickScroll(list: HTMLElement, stage: HTMLElement): void {
  let drag: { id: number; xAxis: number; yAxis: number; start: number; top: number; moved: boolean } | undefined;
  let suppressClick = false;

  list.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    if (list.scrollHeight <= list.clientHeight) return;
    const transform = getComputedStyle(stage).transform;
    const axes = transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform);
    if (event.pointerType !== 'mouse' && Math.abs(axes.b) < .5) return;
    const xAxis = -axes.b;
    const yAxis = axes.a;
    drag = { id: event.pointerId, xAxis, yAxis,
      start: event.clientX * xAxis + event.clientY * yAxis, top: list.scrollTop, moved: false };
  });
  list.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const offset = event.clientX * drag.xAxis + event.clientY * drag.yAxis - drag.start;
    if (!drag.moved && Math.abs(offset) < 6) return;
    if (!drag.moved) list.setPointerCapture(event.pointerId);
    drag.moved = true;
    list.scrollTop = drag.top - offset;
  });
  const finish = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return;
    suppressClick = drag.moved;
    drag = undefined;
  };
  list.addEventListener('pointerup', finish);
  list.addEventListener('pointercancel', finish);
  list.addEventListener('lostpointercapture', (event) => {
    if (event.target === list) finish(event);
  });
  list.addEventListener('pointerleave', (event) => { if (!drag?.moved) finish(event); });
  list.addEventListener('click', (event) => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.stopPropagation();
  }, true);
}

export function revealSlot(list: HTMLElement, button?: HTMLElement): void {
  if (!button) return;
  const top = button.offsetTop;
  const bottom = top + button.offsetHeight;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
}
