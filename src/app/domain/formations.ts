import { CustomFormation, Formation, FormationSlot, POSITION_LABEL, PositionCode } from './models';

// Anchors are mirrored across the pitch's centre line (x = 50).
const GK = { id: 'gk', position: 'GK', x: 50, y: 77.5, line: 'goal' } as const;

export const FORMATIONS: Formation[] = [
  {
    id: '4231w',
    name: '4-2-3-1 Wide',
    slots: [
      { id: 'st', position: 'ST', x: 50, y: 5.5, line: 'attack' },
      { id: 'aml', position: 'AML', x: 14, y: 23, line: 'attack' },
      { id: 'amc', position: 'AMC', x: 50, y: 23, line: 'attack' },
      { id: 'amr', position: 'AMR', x: 86, y: 23, line: 'attack' },
      { id: 'dml', position: 'DM', x: 29, y: 41.1, line: 'midfield' },
      { id: 'dmr', position: 'DM', x: 71, y: 41.1, line: 'midfield' },
      { id: 'dl', position: 'DL', x: 12.5, y: 59, line: 'defence' },
      { id: 'dcl', position: 'DC', x: 37.5, y: 59, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 62.5, y: 59, line: 'defence' },
      { id: 'dr', position: 'DR', x: 87.5, y: 59, line: 'defence' },
      GK,
    ],
  },
  {
    id: '433dm',
    name: '4-3-3 DM Wide',
    slots: [
      { id: 'aml', position: 'AML', x: 15, y: 8.3, line: 'attack' },
      { id: 'st', position: 'ST', x: 50, y: 5.5, line: 'attack' },
      { id: 'amr', position: 'AMR', x: 85, y: 8.3, line: 'attack' },
      { id: 'mcl', position: 'MC', x: 32, y: 25.8, line: 'midfield' },
      { id: 'mcr', position: 'MC', x: 68, y: 25.8, line: 'midfield' },
      { id: 'dm', position: 'DM', x: 50, y: 42.4, line: 'midfield' },
      { id: 'dl', position: 'DL', x: 12.5, y: 59, line: 'defence' },
      { id: 'dcl', position: 'DC', x: 37.5, y: 59, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 62.5, y: 59, line: 'defence' },
      { id: 'dr', position: 'DR', x: 87.5, y: 59, line: 'defence' },
      GK,
    ],
  },
  {
    id: '442',
    name: '4-4-2',
    slots: [
      { id: 'stl', position: 'ST', x: 36, y: 5.5, line: 'attack' },
      { id: 'str', position: 'ST', x: 64, y: 5.5, line: 'attack' },
      { id: 'ml', position: 'ML', x: 13, y: 28.6, line: 'midfield' },
      { id: 'mcl', position: 'MC', x: 37.5, y: 31.3, line: 'midfield' },
      { id: 'mcr', position: 'MC', x: 62.5, y: 31.3, line: 'midfield' },
      { id: 'mr', position: 'MR', x: 87, y: 28.6, line: 'midfield' },
      { id: 'dl', position: 'DL', x: 12.5, y: 57.2, line: 'defence' },
      { id: 'dcl', position: 'DC', x: 37.5, y: 57.2, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 62.5, y: 57.2, line: 'defence' },
      { id: 'dr', position: 'DR', x: 87.5, y: 57.2, line: 'defence' },
      GK,
    ],
  },
  {
    id: '352',
    name: '3-5-2',
    slots: [
      { id: 'stl', position: 'ST', x: 36, y: 5.5, line: 'attack' },
      { id: 'str', position: 'ST', x: 64, y: 5.5, line: 'attack' },
      { id: 'mcl', position: 'MC', x: 32, y: 23.3, line: 'midfield' },
      { id: 'mcr', position: 'MC', x: 68, y: 23.3, line: 'midfield' },
      { id: 'wbl', position: 'WBL', x: 13, y: 41.1, line: 'midfield' },
      { id: 'dm', position: 'DM', x: 50, y: 41.1, line: 'midfield' },
      { id: 'wbr', position: 'WBR', x: 87, y: 41.1, line: 'midfield' },
      { id: 'dcl', position: 'DC', x: 22, y: 59, line: 'defence' },
      { id: 'dc', position: 'DC', x: 50, y: 59, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 78, y: 59, line: 'defence' },
      GK,
    ],
  },
  {
    id: '4141',
    name: '4-1-4-1 DM Wide',
    slots: [
      { id: 'st', position: 'ST', x: 50, y: 5.5, line: 'attack' },
      { id: 'ml', position: 'ML', x: 12.5, y: 24, line: 'midfield' },
      { id: 'mcl', position: 'MC', x: 37.5, y: 25.5, line: 'midfield' },
      { id: 'mcr', position: 'MC', x: 62.5, y: 25.5, line: 'midfield' },
      { id: 'mr', position: 'MR', x: 87.5, y: 24, line: 'midfield' },
      { id: 'dm', position: 'DM', x: 50, y: 42.4, line: 'midfield' },
      { id: 'dl', position: 'DL', x: 12.5, y: 59, line: 'defence' },
      { id: 'dcl', position: 'DC', x: 37.5, y: 59, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 62.5, y: 59, line: 'defence' },
      { id: 'dr', position: 'DR', x: 87.5, y: 59, line: 'defence' },
      GK,
    ],
  },
  {
    id: '41212',
    name: '4-1-2-1-2 Narrow',
    slots: [
      { id: 'stl', position: 'ST', x: 25, y: 5.5, line: 'attack' },
      { id: 'str', position: 'ST', x: 75, y: 5.5, line: 'attack' },
      { id: 'amc', position: 'AMC', x: 50, y: 16, line: 'attack' },
      { id: 'mcl', position: 'MC', x: 22, y: 30, line: 'midfield' },
      { id: 'mcr', position: 'MC', x: 78, y: 30, line: 'midfield' },
      { id: 'dm', position: 'DM', x: 50, y: 42.4, line: 'midfield' },
      { id: 'dl', position: 'DL', x: 12.5, y: 59, line: 'defence' },
      { id: 'dcl', position: 'DC', x: 37.5, y: 59, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 62.5, y: 59, line: 'defence' },
      { id: 'dr', position: 'DR', x: 87.5, y: 59, line: 'defence' },
      GK,
    ],
  },
  {
    id: '433',
    name: '4-3-3 Wide',
    slots: [
      { id: 'aml', position: 'AML', x: 15, y: 8.3, line: 'attack' },
      { id: 'st', position: 'ST', x: 50, y: 5.5, line: 'attack' },
      { id: 'amr', position: 'AMR', x: 85, y: 8.3, line: 'attack' },
      { id: 'mcl', position: 'MC', x: 22, y: 32, line: 'midfield' },
      { id: 'mc', position: 'MC', x: 50, y: 34, line: 'midfield' },
      { id: 'mcr', position: 'MC', x: 78, y: 32, line: 'midfield' },
      { id: 'dl', position: 'DL', x: 12.5, y: 59, line: 'defence' },
      { id: 'dcl', position: 'DC', x: 37.5, y: 59, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 62.5, y: 59, line: 'defence' },
      { id: 'dr', position: 'DR', x: 87.5, y: 59, line: 'defence' },
      GK,
    ],
  },
  {
    id: '343',
    name: '3-4-3',
    slots: [
      { id: 'aml', position: 'AML', x: 15, y: 8.3, line: 'attack' },
      { id: 'st', position: 'ST', x: 50, y: 5.5, line: 'attack' },
      { id: 'amr', position: 'AMR', x: 85, y: 8.3, line: 'attack' },
      { id: 'ml', position: 'ML', x: 12.5, y: 31, line: 'midfield' },
      { id: 'mcl', position: 'MC', x: 37.5, y: 33, line: 'midfield' },
      { id: 'mcr', position: 'MC', x: 62.5, y: 33, line: 'midfield' },
      { id: 'mr', position: 'MR', x: 87.5, y: 31, line: 'midfield' },
      { id: 'dcl', position: 'DC', x: 22, y: 59, line: 'defence' },
      { id: 'dc', position: 'DC', x: 50, y: 59, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 78, y: 59, line: 'defence' },
      GK,
    ],
  },
  {
    id: '532wb',
    name: '5-3-2 WB',
    slots: [
      { id: 'stl', position: 'ST', x: 36, y: 5.5, line: 'attack' },
      { id: 'str', position: 'ST', x: 64, y: 5.5, line: 'attack' },
      { id: 'mcl', position: 'MC', x: 22, y: 24, line: 'midfield' },
      { id: 'mc', position: 'MC', x: 50, y: 26, line: 'midfield' },
      { id: 'mcr', position: 'MC', x: 78, y: 24, line: 'midfield' },
      { id: 'wbl', position: 'WBL', x: 12.5, y: 42.4, line: 'midfield' },
      { id: 'wbr', position: 'WBR', x: 87.5, y: 42.4, line: 'midfield' },
      { id: 'dcl', position: 'DC', x: 22, y: 59, line: 'defence' },
      { id: 'dc', position: 'DC', x: 50, y: 59, line: 'defence' },
      { id: 'dcr', position: 'DC', x: 78, y: 59, line: 'defence' },
      GK,
    ],
  },
];

export function formationById(id: string): Formation {
  return FORMATIONS.find((f) => f.id === id) ?? FORMATIONS[0];
}

/* ---------- What a position in a formation is called ---------- */

/**
 * A position in two parts, as it fits on a magnet or a shirt: "AM" over "L", "D" over "CR".
 * The side tells apart the ones that share a position.
 */
export function slotCode(
  formation: Formation,
  slot: FormationSlot,
): { main: string; side: string } {
  const [main, place = ''] = POSITION_LABEL[slot.position].replace(')', '').split(' (');
  const alike = formation.slots.filter((s) => s.position === slot.position);
  if (alike.length < 2) return { main, side: main === 'ST' ? '' : place };
  const side = formation.custom
    ? columnSide(slot.x)
    : presetSide(alike.indexOf(slot), alike.length);
  const outer = side === 'L' || side === 'R';
  return { main, side: place === 'C' && main !== 'ST' && outer ? `C${side}` : side };
}

/** What a position is called wherever it is written: "D (CR)", "DM (L)", or "D (C)" on its own. */
export function slotLabel(formation: Formation, slot: FormationSlot): string {
  const { main, side } = slotCode(formation, slot);
  return side ? `${main} (${side})` : main;
}

/** Presets list the ones that share a position from left to right. */
function presetSide(index: number, count: number): string {
  return index === 0 ? 'L' : index === count - 1 ? 'R' : 'C';
}

/** Where a custom slot stands across the pitch, from its grid column. */
function columnSide(x: number): string {
  return x < 20 ? 'L' : x < 40 ? 'CL' : x < 60 ? 'C' : x < 80 ? 'CR' : 'R';
}

/* ---------- Custom formations on FM's tactics grid ---------- */

/** Grid rows from the striker line down to the back line. */
export const GRID_ROWS = ['st', 'am', 'm', 'dm', 'd'] as const;
export type GridRow = (typeof GRID_ROWS)[number];
export const GRID_COLS = 5;
/** Outfield slots in every formation, as in FM; the goalkeeper is always there. */
export const OUTFIELD = 10;

export const GRID_ROW_LABEL: Record<GridRow, string> = {
  st: 'Strikers',
  am: 'Attacking midfield',
  m: 'Midfield',
  dm: 'Defensive midfield and wing-backs',
  d: 'Defence',
};

/** Left edge, centre and right edge position for each row. */
const ROW_POSITIONS: Record<GridRow, [PositionCode, PositionCode, PositionCode]> = {
  st: ['ST', 'ST', 'ST'],
  am: ['AML', 'AMC', 'AMR'],
  m: ['ML', 'MC', 'MR'],
  dm: ['WBL', 'DM', 'WBR'],
  d: ['DL', 'DC', 'DR'],
};

const ROW_LINE: Record<GridRow, FormationSlot['line']> = {
  st: 'attack',
  am: 'attack',
  m: 'midfield',
  dm: 'midfield',
  d: 'defence',
};

const COL_X = [12.5, 31.25, 50, 68.75, 87.5];

export function cellId(row: GridRow, col: number): string {
  return `${row}-${col}`;
}

export function parseCell(cell: string): { row: GridRow; col: number } | null {
  const [row, col] = cell.split('-');
  const c = Number(col);
  if (
    !(GRID_ROWS as readonly string[]).includes(row) ||
    !Number.isInteger(c) ||
    c < 0 ||
    c >= GRID_COLS
  )
    return null;
  return { row: row as GridRow, col: c };
}

/** The FM position a grid cell stands for: edges are wide positions, the middle three central. */
export function cellPosition(row: GridRow, col: number): PositionCode {
  const [left, centre, right] = ROW_POSITIONS[row];
  return col === 0 ? left : col === GRID_COLS - 1 ? right : centre;
}

/** Lays a custom formation out on the pitch, spacing its rows and cards to fit. */
export function buildFormation(custom: CustomFormation): Formation {
  const cells = custom.cells
    .map(parseCell)
    .filter((c): c is { row: GridRow; col: number } => c !== null)
    .sort((a, b) => GRID_ROWS.indexOf(a.row) - GRID_ROWS.indexOf(b.row) || a.col - b.col);
  const rows = GRID_ROWS.filter((r) => cells.some((c) => c.row === r));
  // Rows spread down the pitch with the goalkeeper last; more rows means closer rows.
  const step = Math.min(23, 92 / (rows.length + 1));
  const y = (i: number) => Math.round((5.5 + i * step) * 10) / 10;
  const slots: FormationSlot[] = cells.map((c) => ({
    id: cellId(c.row, c.col),
    position: cellPosition(c.row, c.col),
    x: COL_X[c.col],
    y: y(rows.indexOf(c.row)),
    line: ROW_LINE[c.row],
  }));
  // Each card is as wide as the gap to its nearest neighbour in the row allows.
  for (const slot of slots) {
    const gaps = slots
      .filter((o) => o !== slot && o.y === slot.y)
      .map((o) => Math.abs(o.x - slot.x));
    slot.span = Math.min(25, ...gaps);
  }
  slots.push({ ...GK, y: y(rows.length) });
  return {
    id: custom.id,
    name: custom.name,
    slots,
    custom: true,
    rowShare: Math.min(0.185, step / 100),
  };
}

const POSITION_ROW: Record<PositionCode, GridRow | null> = {
  GK: null,
  ST: 'st',
  AML: 'am',
  AMC: 'am',
  AMR: 'am',
  ML: 'm',
  MC: 'm',
  MR: 'm',
  WBL: 'dm',
  DM: 'dm',
  WBR: 'dm',
  DL: 'd',
  DC: 'd',
  DR: 'd',
};

/** A formation as grid cells, to start a custom one from: each slot goes to its nearest free cell. */
export function formationCells(formation: Formation): string[] {
  const taken = new Set<string>();
  for (const slot of [...formation.slots].sort((a, b) => a.x - b.x)) {
    const row = POSITION_ROW[slot.position];
    if (!row) continue;
    const [left, , right] = ROW_POSITIONS[row];
    const cols =
      slot.position === left && left !== right
        ? [0]
        : slot.position === right && left !== right
          ? [GRID_COLS - 1]
          : row === 'st'
            ? [0, 1, 2, 3, 4]
            : [1, 2, 3];
    const free = cols
      .filter((c) => !taken.has(cellId(row, c)))
      .sort((a, b) => Math.abs(COL_X[a] - slot.x) - Math.abs(COL_X[b] - slot.x));
    if (free.length) taken.add(cellId(row, free[0]));
  }
  return [...taken];
}
