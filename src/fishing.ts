import { BALANCE, FISH } from './balance.ts';
import { addStack, ITEMS, type Farm } from './farm.ts';
import { elapsedAtMinute, farmMinute } from './farm-time.ts';
import type { Cell } from './map.ts';

export type FishId = keyof typeof FISH;
export type Line =
  | { phase: 'waiting'; cell: Cell; biteAt: number }
  | { phase: 'bite'; cell: Cell; fish: FishId; expiresAt: number };

export function castLine(cell: Cell, elapsed: number, random = Math.random): Line {
  const { waitMinMs, waitMaxMs } = BALANCE.fishing;
  return { phase: 'waiting', cell, biteAt: elapsed + waitMinMs + random() * (waitMaxMs - waitMinMs) };
}

export function advanceLine(line: Line, elapsed: number): Line | undefined {
  if (line.phase === 'bite') return elapsed < line.expiresAt ? line : undefined;
  if (elapsed < line.biteAt) return line;
  const minute = farmMinute(line.biteAt);
  const fish = (Object.keys(FISH) as FishId[]).find((id) => minute >= FISH[id].start && minute < FISH[id].end);
  if (!fish) return;
  const expiresAt = Math.min(line.biteAt + BALANCE.fishing.reactionMs, elapsedAtMinute(FISH[fish].end));
  if (elapsed < expiresAt) return { phase: 'bite', cell: line.cell, fish, expiresAt };
}

export function reelLine(farm: Farm, line: Line, elapsed: number) {
  if (line.phase === 'waiting') return { farm, message: 'Recogiste el sedal antes de la picada.' };
  if (elapsed >= line.expiresAt) return { farm, message: 'El pez se escapó.' };
  const inventory = addStack(farm, line.fish, 1);
  if (!inventory) return { farm, message: 'Mochila llena. El pez se escapó.' };
  return { farm: { ...farm, inventory }, message: 'Capturaste: ' + ITEMS[line.fish].name + '.', fish: line.fish };
}
