import { BALANCE } from './balance.ts';
import { sameCell, westExit, type Cell, type Damage, type Obstacle } from './map.ts';

// Exterior from save versions 1 and 2. Grass (g), paths/decor (.), solid (#), resource (o).
const layout = [
  'gggggggggggggggg####',
  'g########ggggggg####',
  'ggg#####ogggogggg###',
  'gog#####g.gggggog###',
  'ggg#####ggggggogg###',
  'g#o######ggggggggg##',
  'ggggg..gggggggggg.##',
  'ggggg.ggggggggggg###',
  'goggg..........gg###',
  'ggggg.ggggggggg.####',
  'ggggg.gggggggggg####',
  'ggogggogggggggggg###',
  'gogggggg######ggo###',
  'ggg.googggg.goog####',
  'gggggggggggggggg####',
];

export function legacyTerrain(cell: Cell, damage: Damage): 'grass' | 'path' | 'blocked' {
  if (sameCell(cell, westExit.cell)) return 'path';
  const [column, row] = cell;
  const tile = layout[row]?.[column];
  if (tile === '.') return 'path';
  if (tile === 'g') return 'grass';
  if (tile === 'o') {
    // Historical IDs encode their original coordinate, even when the art moves.
    const suffix = '@' + cell.join(',');
    const id = Object.keys(damage).find((key) => key.endsWith(suffix));
    if (id) {
      const kind = id.slice(0, id.indexOf('@')) as Obstacle['kind'];
      if (damage[id] === BALANCE.obstacles[kind]?.hits) return 'grass';
    }
  }
  return 'blocked';
}
