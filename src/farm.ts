export const HARVEST_GOAL = 3;
export const PLOT_COUNT = 6;

type Plot =
  | { kind: 'grass' | 'tilled' | 'ready' }
  | { kind: 'sown'; growth: 0 | 1; watered: boolean };

export type Farm = {
  day: number;
  seeds: number;
  harvested: number;
  plots: Plot[];
};

export function newFarm(): Farm {
  return {
    day: 1,
    seeds: PLOT_COUNT,
    harvested: 0,
    plots: Array.from({ length: PLOT_COUNT }, () => ({ kind: 'grass' })),
  };
}

export function plotAction(farm: Farm, index: number): string {
  const plot = farm.plots[index];

  switch (plot.kind) {
    case 'grass':
      return 'Labrar tierra';
    case 'tilled':
      return farm.seeds ? 'Sembrar nabo' : 'Semillas agotadas';
    case 'sown':
      return plot.watered ? 'Ya está regado' : 'Regar cultivo';
    case 'ready':
      return 'Cosechar nabo';
  }
}

export function workPlot(farm: Farm, index: number): { farm: Farm; message: string } {
  const plot = farm.plots[index];
  const plots = farm.plots.slice();

  switch (plot.kind) {
    case 'grass':
      plots[index] = { kind: 'tilled' };
      return { farm: { ...farm, plots }, message: 'Tierra preparada.' };
    case 'tilled':
      if (!farm.seeds) return { farm, message: 'Ya usaste todas las semillas.' };
      plots[index] = { kind: 'sown', growth: 0, watered: false };
      return { farm: { ...farm, plots, seeds: farm.seeds - 1 }, message: 'Nabo sembrado.' };
    case 'sown':
      if (plot.watered) return { farm, message: 'Este cultivo ya está regado hoy.' };
      plots[index] = { ...plot, watered: true };
      return { farm: { ...farm, plots }, message: 'Cultivo regado.' };
    case 'ready':
      plots[index] = { kind: 'tilled' };
      return { farm: { ...farm, plots, harvested: farm.harvested + 1 }, message: 'Nabo cosechado.' };
  }
}

export function sleep(farm: Farm): Farm {
  return {
    ...farm,
    day: farm.day + 1,
    plots: farm.plots.map((plot) => {
      if (plot.kind !== 'sown' || !plot.watered) return plot;
      return plot.growth === 0
        ? { kind: 'sown', growth: 1, watered: false }
        : { kind: 'ready' };
    }),
  };
}
