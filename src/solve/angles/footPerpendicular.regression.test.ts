/**
 * Angles read at the foot of a known perpendicular, over every body and relabelling they cover: the angle between a plane
 * through the foot of a perpendicular and the plane it stands on (a regular pyramid over its centre, a prism or box over a
 * point of a lateral edge) and the angle between a lateral edge of a regular pyramid and a base line.
 * Each case is solved by the geometric and the coordinate method: they give one answer, and the geometric proof stays
 * within the step bar of its group.
 */
import { describe, expect, it } from 'vitest';
import type { LibraryTask } from '../../tasks/library';
import { librarySolve } from '../../tasks/libraryCorpus.testSupport';

const LETTERS = 'ABCDEF';

type Slots = Record<string, string[]>;
interface Case {
  readonly label: string;
  readonly kind: LibraryTask['kind'];
  readonly template: string;
  readonly params: Record<string, string>;
  readonly slots: Slots;
  readonly extras?: LibraryTask['extras'];
  /** The most steps the geometric proof may take. */
  readonly bar: number;
}

function task(c: Case): LibraryTask {
  return {
    id: `foot-perpendicular-${c.label}`,
    title: c.label,
    statement: 'Find the angle {figure}.',
    template: { id: c.template, params: c.params },
    kind: c.kind,
    slots: c.slots,
    ...(c.extras ? { extras: c.extras } : {}),
  };
}

function check(cases: readonly Case[]) {
  for (const c of cases) {
    const entry = task(c);
    const synthetic = librarySolve(entry, 'synthetic'),
      coordinate = librarySolve(entry, 'coordinate');
    expect(synthetic.ok, `${c.label}: the geometric method answers`).toBe(true);
    expect(coordinate.ok, `${c.label}: the coordinate method answers`).toBe(true);
    if (!synthetic.ok || !coordinate.ok) continue;
    expect(synthetic.solution.answerTex, `${c.label}: one answer by both methods`).toBe(coordinate.solution.answerTex);
    expect(synthetic.solution.steps.length, `${c.label}: steps`).toBeLessThanOrEqual(c.bar);
  }
}

const DIMENSIONS: Record<number, readonly { a: string; h: string }[]> = {
  3: [
    { a: '6', h: '4' },
    { a: '2', h: '3' },
  ],
  4: [
    { a: '6', h: '4' },
    { a: '2', h: '3' },
  ],
  6: [
    { a: '2', h: '3' },
    { a: '4', h: '5' },
  ],
};
const pyramid = (n: number, extra: Record<string, string>) => ({ n: String(n), origin: 'center', ...extra });

describe('the plane through the foot of a perpendicular and the plane it stands on', () => {
  it('reads every lateral face against the base of a regular pyramid, in either order of the planes', () => {
    const cases: Case[] = [];
    for (const n of [3, 4, 6])
      for (const d of DIMENSIONS[n])
        for (let i = 0; i < n; i++) {
          const params = pyramid(n, { heightMode: 'height', ...d });
          const face = ['S', LETTERS[i], LETTERS[(i + 1) % n]];
          cases.push({
            label: `pyramid${n}-${d.a}-${d.h}-${face.join('')}`,
            kind: 'angle-planes',
            template: 'pyramid',
            params,
            slots: { plane1: face, plane2: ['A', 'B', 'C'] },
            bar: 6,
          });
          if (i === 0)
            cases.push({
              label: `pyramid${n}-${d.a}-${d.h}-base-first`,
              kind: 'angle-planes',
              template: 'pyramid',
              params,
              slots: { plane1: ['A', 'B', 'C'], plane2: face },
              bar: 6,
            });
        }
    check(cases);
  });

  it('reads a pyramid given by its lateral edge or its apothem', () => {
    const edge = { 3: '5', 4: '5', 6: '4' } as const,
      apothem = { 3: '4', 4: '5', 6: '3' } as const;
    const cases: Case[] = [];
    for (const n of [3, 4, 6]) {
      const a = n === 6 ? '2' : '6';
      for (const i of [0, 1]) {
        const face = ['S', LETTERS[i], LETTERS[i + 1]];
        cases.push({
          label: `pyramid${n}-lateral-edge-${face.join('')}`,
          kind: 'angle-planes',
          template: 'pyramid',
          params: pyramid(n, { heightMode: 'lateral-edge', lateralEdge: edge[n as 3 | 4 | 6], a }),
          slots: { plane1: face, plane2: ['A', 'B', 'C'] },
          bar: 8,
        });
      }
      // The apothem stands on the first side of the base.
      cases.push({
        label: `pyramid${n}-apothem-SAB`,
        kind: 'angle-planes',
        template: 'pyramid',
        params: pyramid(n, { heightMode: 'apothem', apothem: apothem[n as 3 | 4 | 6], a }),
        slots: { plane1: ['S', 'A', 'B'], plane2: ['A', 'B', 'C'] },
        // The triangular pyramid takes 7 cards at least: two midpoints are introduced one to a card, and larger merges overflow a complete note.
        bar: n === 3 ? 7 : 6,
      });
    }
    check(cases);
  });

  it('reads a plane through a point of a vertical edge of a cube or a box against the base', () => {
    const cases: Case[] = [];
    // The point M on a vertical edge and the diagonal of the base that does not pass through its foot.
    const edges = [
      ['D', 'D1', 'A', 'C'],
      ['B', 'B1', 'A', 'C'],
      ['A', 'A1', 'B', 'D'],
      ['C', 'C1', 'B', 'D'],
    ] as const;
    const points = [
      { label: 'midpoint', def: { kind: 'midpoint' as const } },
      { label: 'ratio12', def: { kind: 'ratio' as const, m: '1', n: '2' } },
      { label: 'ratio13', def: { kind: 'ratio' as const, m: '1', n: '3' } },
    ];
    for (const [low, high, first, second] of edges)
      for (const point of points)
        cases.push({
          label: `cube-${low}${high}-${point.label}`,
          kind: 'angle-planes',
          template: 'cube',
          params: { a: '6' },
          extras: [{ name: 'M', def: { ...point.def, a: low, b: high } }],
          slots: { plane1: [first, 'M', second], plane2: ['A', 'B', 'C'] },
          bar: 6,
        });
    for (const dimensions of [
      { a: '4', b: '6', c: '8' },
      { a: '3', b: '5', c: '4' },
    ])
      for (const [low, high, first, second] of [edges[0], edges[2]])
        cases.push({
          label: `box-${dimensions.a}-${dimensions.b}-${dimensions.c}-${low}${high}`,
          kind: 'angle-planes',
          template: 'box',
          params: dimensions,
          extras: [{ name: 'M', def: { kind: 'midpoint', a: low, b: high } }],
          slots: { plane1: [first, 'M', second], plane2: ['A', 'B', 'C'] },
          bar: 6,
        });
    check(cases);
  });

  it('reads the plane through a lateral edge and a base side of a regular prism against the base', () => {
    const cases: Case[] = [];
    const bar: Record<number, number> = { 3: 5, 4: 4, 6: 6 };
    for (const n of [3, 4, 6])
      for (const d of [
        { a: '6', h: '4' },
        { a: '2', h: '3' },
      ])
        for (let i = 0; i < n; i++)
          cases.push({
            label: `prism${n}-${d.a}-${d.h}-${LETTERS[i]}${LETTERS[(i + 1) % n]}`,
            kind: 'angle-planes',
            template: 'prism',
            params: { n: String(n), origin: 'vertex', ...d },
            slots: { plane1: [LETTERS[i], LETTERS[(i + 1) % n], `${LETTERS[(i + 2) % n]}1`], plane2: ['A', 'B', 'C'] },
            bar: bar[n],
          });
    check(cases);
  });

  it('keeps the short proofs of the cube', () => {
    const cube = (label: string, kind: Case['kind'], slots: Slots, bar: number): Case => ({
      label: `cube-${label}`,
      kind,
      template: 'cube',
      params: { a: '6' },
      slots,
      bar,
    });
    check([
      // Three cards is the minimum for complete notes: merging the last two would need a 371-character (ru) note against NOTE_BUDGET.
      cube('ABC1', 'angle-planes', { plane1: ['A', 'B', 'C1'], plane2: ['A', 'B', 'C'] }, 3),
      cube('BDC1', 'angle-planes', { plane1: ['B', 'D', 'C1'], plane2: ['A', 'B', 'C'] }, 4),
      cube('AB1D1', 'angle-planes', { plane1: ['A', 'B1', 'D1'], plane2: ['A', 'B', 'C'] }, 5),
      cube('AB1-BC1', 'angle-lines', { l1: ['A', 'B1'], l2: ['B', 'C1'] }, 5),
    ]);
  });
});

describe('a lateral edge of a regular pyramid and a line of its base', () => {
  const bars: Record<number, number> = { 3: 8, 4: 8, 6: 7 };
  it.each([3, 4, 6])('reads every lateral edge against every base side that does not pass through its foot, %i-gon base', (n) => {
    const cases: Case[] = [];
    for (const [index, d] of DIMENSIONS[n].entries())
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          if (j === i || (j + 1) % n === i) continue;
          // The second dimension set of the hexagon checks one lateral edge only: its sides are the same cases up to symmetry.
          if (n === 6 && index > 0 && i > 0) continue;
          cases.push({
            label: `pyramid${n}-${d.a}-${d.h}-S${LETTERS[i]}-${LETTERS[j]}${LETTERS[(j + 1) % n]}`,
            kind: 'angle-lines',
            template: 'pyramid',
            params: pyramid(n, { heightMode: 'height', ...d }),
            slots: { l1: ['S', LETTERS[i]], l2: [LETTERS[j], LETTERS[(j + 1) % n]] },
            bar: bars[n],
          });
        }
    check(cases);
  });

  it('answers a right angle between a lateral edge and the diagonal of a square base in a few steps', () => {
    const cases: Case[] = [];
    for (const d of DIMENSIONS[4])
      for (let i = 0; i < 4; i++)
        cases.push({
          label: `pyramid4-${d.a}-${d.h}-S${LETTERS[i]}-diagonal`,
          kind: 'angle-lines',
          template: 'pyramid',
          params: pyramid(4, { heightMode: 'height', ...d }),
          slots: { l1: ['S', LETTERS[i]], l2: [LETTERS[(i + 1) % 4], LETTERS[(i + 3) % 4]] },
          bar: 4,
        });
    check(cases);
  });

  it('keeps the three steps of the opposite edges of a regular tetrahedron', () => {
    check(
      [
        [
          ['A', 'B'],
          ['C', 'D'],
        ],
        [
          ['A', 'C'],
          ['B', 'D'],
        ],
        [
          ['A', 'D'],
          ['B', 'C'],
        ],
      ].map(([l1, l2]) => ({
        label: `tetrahedron-${l1.join('')}-${l2.join('')}`,
        kind: 'angle-lines' as const,
        template: 'tetrahedron',
        params: { a: '6' },
        slots: { l1, l2 },
        bar: 3,
      })),
    );
  });
});
