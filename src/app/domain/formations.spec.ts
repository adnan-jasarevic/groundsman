import {
  buildFormation,
  cellPosition,
  formationById,
  formationCells,
  FORMATIONS,
  GRID_COLS,
  GRID_ROWS,
  OUTFIELD,
  slotLabel,
} from './formations';

describe('presets', () => {
  it('all have one goalkeeper and ten outfield slots with unique ids', () => {
    for (const f of FORMATIONS) {
      expect(f.slots.filter((s) => s.position === 'GK').length).toBe(1);
      expect(f.slots.length).toBe(OUTFIELD + 1);
      expect(new Set(f.slots.map((s) => s.id)).size).toBe(f.slots.length);
    }
  });
});

describe('the tactics grid', () => {
  it('maps edge cells to wide positions and the middle to central ones', () => {
    expect(cellPosition('d', 0)).toBe('DL');
    expect(cellPosition('d', 2)).toBe('DC');
    expect(cellPosition('dm', 4)).toBe('WBR');
    expect(cellPosition('am', 1)).toBe('AMC');
    expect(cellPosition('st', 0)).toBe('ST');
  });

  it('turns a preset into ten cells that build the same positions', () => {
    for (const preset of FORMATIONS) {
      const cells = formationCells(preset);
      expect(cells.length).toBe(OUTFIELD);
      const built = buildFormation({ id: 'c', name: 'Copy', cells });
      const positions = (f: typeof preset) => f.slots.map((s) => s.position).sort();
      expect(positions(built)).toEqual(positions(preset));
    }
  });

  it('builds lopsided formations, left to right and top to bottom, with a goalkeeper last', () => {
    const f = buildFormation({
      id: 'c',
      name: 'Three up the left',
      cells: ['st-0', 'st-1', 'st-2', 'am-0', 'am-4', 'dm-1', 'dm-3', 'd-0', 'd-1', 'd-3'],
    });
    expect(f.custom).toBe(true);
    expect(f.slots.map((s) => s.position)).toEqual([
      'ST',
      'ST',
      'ST',
      'AML',
      'AMR',
      'DM',
      'DM',
      'DL',
      'DC',
      'DC',
      'GK',
    ]);
    expect(f.slots.at(-1)!.y).toBeGreaterThan(f.slots[7].y);
    // Neighbouring strikers get narrower cards than the lone wingers.
    expect(f.slots[0].span).toBeLessThan(25);
    expect(f.slots[3].span).toBe(25);
  });

  it('ignores cells it cannot read', () => {
    expect(
      buildFormation({ id: 'c', name: 'x', cells: ['zz-1', 'st-9', 'st-2'] }).slots.length,
    ).toBe(2);
  });

  it('still finds presets by id', () => {
    expect(formationById('343').name).toBe('3-4-3');
  });
});

describe('what positions are called', () => {
  const names = (f: ReturnType<typeof formationById>) => f.slots.map((s) => slotLabel(f, s));

  it('gives the side only where the position has one or shares it', () => {
    // prettier-ignore
    expect(names(formationById('4231w'))).toEqual([
      'ST', 'AM (L)', 'AM (C)', 'AM (R)', 'DM (L)', 'DM (R)',
      'D (L)', 'D (CL)', 'D (CR)', 'D (R)', 'GK',
    ]);
    expect(names(formationById('352'))).toEqual(
      expect.arrayContaining(['ST (L)', 'ST (R)', 'DM', 'D (CL)', 'D (C)', 'D (CR)']),
    );
  });

  it('never gives two positions in a formation the same name', () => {
    const full = GRID_ROWS.map((row) =>
      buildFormation({
        id: row,
        name: row,
        cells: Array.from({ length: GRID_COLS }, (_, col) => `${row}-${col}`),
      }),
    );
    expect(names(full[0])).toEqual(['ST (L)', 'ST (CL)', 'ST (C)', 'ST (CR)', 'ST (R)', 'GK']);
    for (const f of [...FORMATIONS, ...full]) expect(new Set(names(f)).size).toBe(f.slots.length);
  });
});
