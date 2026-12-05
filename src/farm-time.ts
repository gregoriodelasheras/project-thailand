import { BALANCE } from './balance.ts';

const seasons = ['Primavera', 'Verano', 'Otoño', 'Invierno'] as const;
const ticks = (BALANCE.cutoff - BALANCE.dawn) / BALANCE.minutesPerTick;
export const TICK_MS = BALANCE.dayDurationMs / ticks;

export function calendarDate(day: number) {
  const passed = day - 1;
  const seasonIndex = Math.floor(passed / BALANCE.daysPerSeason);
  return {
    season: seasons[seasonIndex % seasons.length],
    day: passed % BALANCE.daysPerSeason + 1,
    year: Math.floor(seasonIndex / seasons.length) + 1,
  };
}

export function farmMinute(elapsed: number): number {
  return BALANCE.dawn + Math.min(ticks, Math.floor(elapsed / TICK_MS)) * BALANCE.minutesPerTick;
}

export function elapsedAtMinute(minute: number): number {
  return (minute - BALANCE.dawn) / BALANCE.minutesPerTick * TICK_MS;
}

export function formatHour(minute: number): string {
  const hours = String(Math.floor(minute / 60) % 24).padStart(2, '0');
  return hours + ':' + String(minute % 60).padStart(2, '0');
}

export function formatDate(day: number): string {
  const date = calendarDate(day);
  return date.season + ' · Día ' + date.day + ' · Año ' + date.year;
}

export class FarmClock {
  elapsed = 0;
  private previous?: number;

  get minute(): number { return farmMinute(this.elapsed); }

  elapsedAt(now: number): number {
    const delta = this.previous === undefined ? 0 : Math.max(0, now - this.previous);
    return Math.min(BALANCE.dayDurationMs, this.elapsed + delta);
  }

  update(now: number): void {
    this.elapsed = this.elapsedAt(now);
    this.previous = now;
  }

  pause(): void { this.previous = undefined; }

  reset(): void {
    this.pause();
    this.elapsed = 0;
  }
}

const light = [
  { minute: BALANCE.dawn, rgb: [247, 168, 103], alpha: .14 },
  { minute: 10 * 60, rgb: [255, 239, 192], alpha: 0 },
  { minute: 16 * 60, rgb: [247, 206, 122], alpha: .05 },
  { minute: 18 * 60, rgb: [226, 123, 77], alpha: .24 },
  { minute: 21 * 60, rgb: [35, 45, 109], alpha: .39 },
  { minute: BALANCE.cutoff, rgb: [23, 33, 83], alpha: .51 },
];

export function farmLight(elapsed: number): { color: number; alpha: number } {
  const minute = BALANCE.dawn + elapsed / TICK_MS * BALANCE.minutesPerTick;
  const nextIndex = light.findIndex((point, index) => index > 0 && minute <= point.minute);
  const end = light[nextIndex === -1 ? light.length - 1 : nextIndex];
  const start = light[light.indexOf(end) - 1];
  const blend = (minute - start.minute) / (end.minute - start.minute);
  const color = start.rgb.reduce((rgb, channel, index) =>
    (rgb << 8) + Math.round(channel + (end.rgb[index] - channel) * blend), 0);
  return { color, alpha: start.alpha + (end.alpha - start.alpha) * blend };
}
