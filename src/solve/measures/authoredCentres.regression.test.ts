/**
 * Equivalent authorings of the same point lead to the same measure proof: a midline cut by equal shares in any
 * of the four division spellings; a vertex list that is not a face of the figure is not a face centre. Expected values
 * come from the resolved coordinates, never from the solver.
 */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radDiv, radEq, type Rad } from '../../math/rad';
import { sweepSize } from '../../test/deep.testSupport';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { AUTHORINGS, FRAMES, authored, prepare, rootClaim, type Frame } from '../authoredCorner.testSupport';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

const rays = (frame: Frame): [string, string] => [frame.ring[1], frame.ring[frame.ring.length - 1]];

// Sampled in the default tier (one share); DEEP=1 runs three shares.
const SHARES: readonly [number, number][] = sweepSize<readonly [number, number][]>(
  [[1, 3]],
  [
    [1, 3],
    [2, 5],
    [3, 4],
  ],
);

function ratioTask(frame: Frame, p: number, q: number, kind: string, second: readonly [number, number] = [p, q]): LibraryTask {
  const [x, y] = rays(frame);
  return {
    id: `p07/midline/${frame.id}/${p}-${q}/${kind}`,
    title: 'midline',
    statement: 'x',
    template: frame.template,
    extras: [
      { name: 'M', def: authored('A', x, p, q, kind) },
      { name: 'N', def: authored('A', y, second[0], second[1], kind) },
    ],
    kind: 'segment-ratio',
    slots: { s1: ['M', 'N'], s2: [x, y] },
    methods: ['synthetic', 'coordinate'],
  };
}

for (const frame of FRAMES)
  for (const [p, q] of SHARES)
    it(`takes the midline of equal shares in every authoring as one ratio: ${frame.id}, share ${p}/${q}`, () => {
      const [x, y] = rays(frame);
      for (const kind of AUTHORINGS) {
        const { input, sceneLength } = prepare(ratioTask(frame, p, q, kind));
        const result = solve('segment-ratio', input);
        const label = `${frame.id} ${p}/${q} ${kind}: ${result.ok ? '' : result.error}`;
        expect(result.ok, label).toBe(true);
        if (!result.ok) continue;
        expect(result.diagnostics?.kind, label).toBe('semantic-proof');
        const { claim } = rootClaim(result);
        expect(claim.kind, label).toBe('length-ratio-sq');
        const expected = radDiv(sceneLength('M', 'N'), sceneLength(x, y))!;
        if (claim.kind === 'length-ratio-sq') expect(radEq(claim.value, expected), label).toBe(true);
        expect(
          result.solution.steps.every((step) => !!step.note && step.cues.length > 0),
          label,
        ).toBe(true);
      }
    });

it('never reads unequal shares as a midline', () => {
  for (const frame of FRAMES) {
    const [x, y] = rays(frame);
    for (const kind of AUTHORINGS) {
      const { input, sceneLength } = prepare(ratioTask(frame, 1, 3, kind, [2, 5]));
      const result = solve('segment-ratio', input);
      // The segments are not parallel to the ray ends' chord: a proof, if any, states the true ratio.
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') continue;
      const { claim } = rootClaim(result);
      const expected: Rad = radDiv(sceneLength('M', 'N'), sceneLength(x, y))!;
      expect(claim.kind === 'length-ratio-sq' && radEq(claim.value, expected), `${frame.id} ${kind}`).toBe(true);
    }
  }
});

function centreTask(frame: Frame, refs: readonly string[], to: string): LibraryTask {
  return {
    id: `p07/centre/${frame.id}/${refs.join('')}/${to}`,
    title: 'centre',
    statement: 'x',
    template: frame.template,
    extras: [{ name: 'O', def: { kind: 'face-center', refs: [...refs] } }],
    kind: 'segment-length',
    slots: { segment: ['O', to] },
    methods: ['synthetic', 'coordinate'],
  };
}

it('never takes a vertex list that is not a face of the figure for a face centre', () => {
  for (const frame of FRAMES.filter((entry) => entry.top && entry.ring.length === 4)) {
    // A, B, C1, D1 span a rectangle that is a section, not a face: it is no authored face centre.
    const refs = [frame.ring[0], frame.ring[1], frame.top![2], frame.top![3]];
    expect(loadLibraryTask(centreTask(frame, refs, frame.ring[2])).ok, frame.id).toBe(false);
  }
});
