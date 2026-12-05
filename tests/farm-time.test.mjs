import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALANCE } from '../src/balance.ts';
import { calendarDate, elapsedAtMinute, FarmClock, farmLight, formatHour, TICK_MS } from '../src/farm-time.ts';

test('the daylight clock reaches midnight and 02:00 across 120 ten-minute ticks', () => {
  const clock = new FarmClock();
  clock.update(0);
  assert.equal(TICK_MS, 7_000);
  assert.equal(formatHour(clock.minute), '06:00');
  for (let tick = 1; tick <= 120; tick++) {
    clock.update(TICK_MS * tick - 1);
    assert.equal(clock.minute, BALANCE.dawn + (tick - 1) * 10);
    clock.update(TICK_MS * tick);
    assert.equal(clock.minute, BALANCE.dawn + tick * 10);
  }
  assert.equal(formatHour(clock.minute), '02:00');
  assert.equal(formatHour(24 * 60), '00:00');
  clock.update(2 * BALANCE.dayDurationMs);
  assert.equal(clock.elapsed, BALANCE.dayDurationMs);
});

test('pause discards time away, reset starts a fresh dawn, and lighting blends through the day', () => {
  const clock = new FarmClock();
  clock.update(0);
  clock.update(6_500);
  clock.pause();
  clock.update(200_000);
  assert.equal(clock.elapsed, 6_500);
  clock.update(200_500);
  assert.equal(formatHour(clock.minute), '06:10');
  clock.reset();
  assert.equal(formatHour(clock.minute), '06:00');
  const sunset = elapsedAtMinute(18 * 60);
  assert.ok(farmLight(sunset - 100).alpha < farmLight(sunset).alpha);
  assert.ok(farmLight(sunset).alpha < farmLight(sunset + 100).alpha);
});

test('each season lasts 28 days and winter rolls into spring of the next year', () => {
  for (const [offset, season] of ['Primavera', 'Verano', 'Otoño', 'Invierno'].entries()) {
    assert.deepEqual(calendarDate(offset * 28 + 1), { season, day: 1, year: 1 });
    assert.deepEqual(calendarDate(offset * 28 + 28), { season, day: 28, year: 1 });
  }
  assert.deepEqual(calendarDate(113), { season: 'Primavera', day: 1, year: 2 });
});
