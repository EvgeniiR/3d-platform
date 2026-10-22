/**
 * The crossing of two diagonals of a native face, or of two medians of a native triangle, is placed by a theorem, in
 * every way of writing the lines. Any other authored crossing is not a premise. Expected values come from the resolved
 * coordinates, never from the solver.
 */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { sweepSize } from '../../test/deep.testSupport';
import type { LibraryTask } from '../../tasks/library';
import { FRAMES, authored, prepare, rootClaim, type Def, type Frame } from '../authoredCorner.testSupport';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

const target = (frame: Frame): string => frame.top?.[0] ?? frame.apex!;
const rotations = <T>(items: readonly T[]): T[][] => items.map((_, start) => items.map((__, at) => items[(start + at) % items.length]));

function crossingTask(frame: Frame, extras: LibraryTask['extras'], to: string, tag: string): LibraryTask {
  return {
    id: `p07/crossing/${frame.id}/${tag}`,
    title: 'crossing',
    statement: 'x',
    template: frame.template,
    extras,
    kind: 'segment-length',
    slots: { segment: ['O', to] },
    methods: ['synthetic', 'coordinate'],
  };
}
const usesRule = (result: ReturnType<typeof solve>, rule: string): boolean =>
  result.ok && result.diagnostics?.kind === 'semantic-proof' && result.diagnostics.proof.applications.some((app) => app.rule === rule);

function expectMeasured(frame: Frame, extras: LibraryTask['extras'], to: string, tag: string, rule: string) {
  const { input, sceneLength } = prepare(crossingTask(frame, extras, to, tag));
  const result = solve('segment-length', input);
  const label = `${frame.id} ${tag}: ${result.ok ? '' : result.error}`;
  expect(result.ok, label).toBe(true);
  if (!result.ok) return;
  expect(result.diagnostics?.kind, label).toBe('semantic-proof');
  expect(usesRule(result, rule), label).toBe(true);
  const { claim } = rootClaim(result);
  expect(claim.kind, label).toBe('length-sq');
  if (claim.kind === 'length-sq') expect(radEq(claim.value, sceneLength('O', to)), label).toBe(true);
  expect(
    result.solution.steps.every((step) => !!step.note && step.cues.length > 0),
    label,
  ).toBe(true);
}

/** The diagonals of a face, each written from either end and in either order. */
const diagonalLines = (cycle: readonly string[]): [string, string, string, string][] => {
  const [a, b, c, d] = cycle;
  return [
    [a, c, b, d],
    [c, a, d, b],
    [b, d, a, c],
    [d, b, c, a],
  ];
};

// Sampled in the default tier (the first two writings of the base and one lateral face); DEEP=1 runs every one.
for (const frame of FRAMES.filter((entry) => entry.ring.length === 4 && ['cube', 'box', 'pyramid-4'].includes(entry.id)))
  it(`measures from the crossing of the base diagonals, in every writing: ${frame.id}`, () => {
    const writings = sweepSize(diagonalLines(frame.ring).slice(0, 2), rotations(frame.ring).flatMap(diagonalLines));
    for (const [a, b, c, d] of writings)
      expectMeasured(
        frame,
        [{ name: 'O', def: { kind: 'cross-lines', a, b, c, d } }],
        target(frame),
        `${a}${b}-${c}${d}`,
        'section.diagonal-midpoints',
      );
  });

for (const frame of FRAMES.filter((entry) => entry.top))
  it(`measures from the crossing of the diagonals of a lateral face: ${frame.id}`, () => {
    const lateral = [frame.ring[0], frame.ring[1], frame.top![1], frame.top![0]];
    const writings = sweepSize(diagonalLines(lateral).slice(0, 1), diagonalLines(lateral));
    const to = frame.ring[2];
    for (const [a, b, c, d] of writings)
      expectMeasured(
        frame,
        [{ name: 'O', def: { kind: 'cross-lines', a, b, c, d } }],
        to,
        `${a}${b}-${c}${d}`,
        'section.diagonal-midpoints',
      );
  });

/** The midpoint of `from → to`, written in each of the midpoint spellings. */
const MIDPOINTS: readonly ((from: string, to: string) => Def)[] = [
  (from, to) => authored(from, to, 1, 2, 'midpoint'),
  (from, to) => authored(from, to, 1, 2, 'ratio'),
  (from, to) => authored(from, to, 1, 2, 'on-line'),
];

for (const frame of FRAMES)
  it(`measures from the crossing of two medians of a triangle, for every vertex order and midpoint spelling: ${frame.id}`, () => {
    const triangle = frame.ring.slice(0, 3);
    const orders = sweepSize(rotations(triangle).slice(0, 2), rotations(triangle));
    const spellings = sweepSize(MIDPOINTS.slice(0, 2), MIDPOINTS);
    for (const [a, b, c] of orders)
      for (const midpoint of spellings) {
        const extras: LibraryTask['extras'] = [
          { name: 'H', def: midpoint(b, c) },
          { name: 'G', def: midpoint(a, c) },
          { name: 'O', def: { kind: 'cross-lines', a, b: 'H', c: b, d: 'G' } },
        ];
        expectMeasured(frame, extras, target(frame), `${a}${b}${c}`, 'centre.medians-cross');
        // The same medians written from the midpoint end, and swapped.
        expectMeasured(
          frame,
          [extras[0], extras[1], { name: 'O', def: { kind: 'cross-lines', a: 'G', b, c: 'H', d: a } }],
          target(frame),
          `${a}${b}${c}-swapped`,
          'centre.medians-cross',
        );
      }
  });

it('words the crossing theorems in English within the note envelope', () => {
  setAppLocale('en');
  for (const frame of FRAMES) {
    const [a, b, c] = frame.ring;
    const medians: LibraryTask['extras'] = [
      { name: 'H', def: authored(b, c, 1, 2, 'midpoint') },
      { name: 'G', def: authored(a, c, 1, 2, 'midpoint') },
      { name: 'O', def: { kind: 'cross-lines', a, b: 'H', c: b, d: 'G' } },
    ];
    const diagonals: LibraryTask['extras'] | null =
      frame.ring.length === 4 ? [{ name: 'O', def: { kind: 'cross-lines', a, b: frame.ring[2], c: b, d: frame.ring[3] } }] : null;
    for (const extras of [medians, diagonals]) {
      if (!extras) continue;
      const { input } = prepare(crossingTask(frame, extras, target(frame), 'english'));
      const result = solve('segment-length', input);
      expect(result.ok, frame.id).toBe(true);
      if (!result.ok) continue;
      expect(
        result.solution.steps.every((step) => !/[А-Яа-яЁё]/.test(`${step.title} ${step.note ?? ''}`) && (step.note ?? '').length <= 340),
        frame.id,
      ).toBe(true);
    }
  }
});

it('never takes any other crossing for a centre', () => {
  for (const frame of FRAMES) {
    const [a, b, c] = frame.ring;
    const cases: [string, LibraryTask['extras'], string][] = [
      // A median and a line that is not a median: G divides AC in 1:2.
      [
        'not a midpoint',
        [
          { name: 'H', def: authored(b, c, 1, 2, 'midpoint') },
          { name: 'G', def: authored(a, c, 1, 3, 'ratio') },
          { name: 'O', def: { kind: 'cross-lines', a, b: 'H', c: b, d: 'G' } },
        ],
        'section.diagonal-midpoints',
      ],
      // Both midpoints on one side: the second line is no median, and the lines meet at the midpoint itself.
      [
        'one side',
        [
          { name: 'H', def: authored(b, c, 1, 2, 'midpoint') },
          { name: 'G', def: authored(c, b, 1, 2, 'midpoint') },
          { name: 'O', def: { kind: 'cross-lines', a, b: 'H', c: b, d: 'G' } },
        ],
        'centre.medians-cross',
      ],
    ];
    for (const [tag, extras, rule] of cases) {
      const { input, sceneLength } = prepare(crossingTask(frame, extras, target(frame), tag));
      const result = solve('segment-length', input);
      const label = `${frame.id} ${tag}`;
      // Another route may still prove the length; whatever is proved must be the true one, and not by a centre theorem.
      expect(usesRule(result, rule), label).toBe(false);
      expect(usesRule(result, 'centre.medians-cross'), label).toBe(false);
      if (result.ok && result.diagnostics?.kind === 'semantic-proof') {
        const { claim } = rootClaim(result);
        expect(claim.kind === 'length-sq' && radEq(claim.value, sceneLength('O', target(frame))), label).toBe(true);
      }
    }
  }
});

it('never takes the crossing of the space diagonals of a box for the crossing of face diagonals', () => {
  for (const frame of FRAMES.filter((entry) => ['cube', 'box'].includes(entry.id))) {
    const a = frame.ring[0],
      b1 = frame.top![1];
    const extras: LibraryTask['extras'] = [{ name: 'O', def: { kind: 'cross-lines', a, b: frame.top![2], c: b1, d: frame.ring[3] } }];
    const { input, sceneLength } = prepare(crossingTask(frame, extras, frame.ring[1], 'space-diagonals'));
    const result = solve('segment-length', input);
    expect(usesRule(result, 'section.diagonal-midpoints'), frame.id).toBe(false);
    if (result.ok && result.diagnostics?.kind === 'semantic-proof') {
      const { claim } = rootClaim(result);
      expect(claim.kind === 'length-sq' && radEq(claim.value, sceneLength('O', frame.ring[1])), frame.id).toBe(true);
    }
  }
});
