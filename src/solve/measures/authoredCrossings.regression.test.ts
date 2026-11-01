/**
 * Any authored crossing other than the diagonals of a native face or the medians of a native triangle is not a premise:
 * whatever is proved is the true length, and no centre theorem is used. Expected values come from the resolved
 * coordinates, never from the solver.
 */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import type { LibraryTask } from '../../tasks/library';
import { FRAMES, authored, prepare, rootClaim, type Frame } from '../authoredCorner.testSupport';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

const target = (frame: Frame): string => frame.top?.[0] ?? frame.apex!;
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
