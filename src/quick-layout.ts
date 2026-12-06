const SLOT_GAP = 2;
const STRIP_EDGES = 24;
const MIN_SLOT = 34;
const PREFERRED_SLOT = 40;
const MAX_SLOT = 44;

export function quickLayout(height: number, slots: number) {
  const available = Math.max(1, height - STRIP_EDGES);
  const countAt = (size: number) => Math.floor((available + SLOT_GAP) / (size + SLOT_GAP));
  const preferred = Math.max(8, Math.min(10, countAt(PREFERRED_SLOT)));
  const count = Math.max(1, Math.min(preferred, countAt(MIN_SLOT), slots));
  const size = Math.max(1, Math.min(MAX_SLOT, Math.floor((available - (count - 1) * SLOT_GAP) / count)));
  return { count, size };
}

// Align the last page with the end of the bag so all visible slots are usable.
export function quickPages(slots: number, count: number): number[] {
  const end = Math.max(0, slots - count);
  const starts = [0];
  for (let start = count; start < slots; start += count) starts.push(Math.min(start, end));
  return starts;
}

export function revealPage(starts: number[], page: number, count: number, slot: number): number {
  if (slot >= starts[page] && slot < starts[page] + count) return page;
  return Math.max(0, starts.findIndex((start) => slot >= start && slot < start + count));
}
