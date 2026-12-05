export const BALANCE = {
  bagSlots: 12,
  hotbarSlots: 4,
  maxEnergy: 100,
  starterSeeds: 6,
  hoeEnergy: 4,
  wateringEnergy: 2,
  wateringCapacity: 6,
  waterCost: 1,
  turnipNights: 2,
  turnipPrice: 10,
  daysPerSeason: 28,
  dayDurationMs: 14 * 60_000,
  minutesPerTick: 10,
  dawn: 6 * 60,
  cutoff: 26 * 60,
  obstacles: {
    branch: { tool: 'axe', hits: 1, energy: 2, item: 'wood', count: 1 },
    log: { tool: 'axe', hits: 2, energy: 3, item: 'wood', count: 3 },
    tree: { tool: 'axe', hits: 3, energy: 4, item: 'wood', count: 5 },
    'small-rock': { tool: 'hammer', hits: 1, energy: 4, item: 'stone', count: 2 },
    'large-rock': { tool: 'hammer', hits: 2, energy: 4, item: 'stone', count: 4 },
  },
  fishing: {
    energy: 3,
    waitMinMs: 2_000,
    waitMaxMs: 5_000,
    reactionMs: 1_800,
  },
} as const;

export const FISH = {
  'golden-carp': { kind: 'fish', name: 'Carpa dorada', price: 14, start: BALANCE.dawn, end: 12 * 60 },
  'river-perch': { kind: 'fish', name: 'Perca de río', price: 20, start: 12 * 60, end: 18 * 60 },
  'moon-catfish': { kind: 'fish', name: 'Bagre lunar', price: 28, start: 18 * 60, end: BALANCE.cutoff },
} as const;
