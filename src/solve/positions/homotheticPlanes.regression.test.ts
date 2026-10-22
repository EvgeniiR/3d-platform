/**
 * A plane through points that divide the rays of one vertex at the same share is parallel to the plane through the ray
 * ends, whichever way the statement writes the shares. Expected facts come from the resolved coordinates, never from the
 * solver; a destroyed equivalence must never produce the proof.
 */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { sweepSize } from '../../test/deep.testSupport';
import type { LibraryTask } from '../../tasks/library';
import { AUTHORINGS, FRAMES, authored, prepare, rootClaim, type Frame } from '../authoredCorner.testSupport';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

const rays = (frame: Frame): [string, string, string] => [frame.ring[1], frame.ring[frame.ring.length - 1], frame.top?.[0] ?? frame.apex!];

function build(frame: Frame, extras: LibraryTask['extras'], ends: readonly string[], tag: string): LibraryTask {
  return {
    id: `p07/planes/${frame.id}/${tag}`,
    title: 'homothetic planes',
    statement: 'x',
    template: frame.template,
    extras,
    kind: 'prove-planes-parallel',
    slots: { plane1: ['M', 'N', 'K'], plane2: [...ends] },
    methods: ['synthetic', 'coordinate'],
  };
}
const corner = (frame: Frame, p: number, q: number, how: string, ends = rays(frame)): LibraryTask['extras'] =>
  ends.map((end, at) => ({ name: 'MNK'[at], def: authored('A', end, p, q, how) }));

// Sampled in the default tier (one share, two authorings); DEEP=1 runs three shares and every authoring.
const SHARES: readonly [number, number][] = sweepSize(
  [[1, 3]],
  [
    [1, 3],
    [2, 5],
    [3, 4],
  ],
);
const HOW = sweepSize<readonly string[]>([AUTHORINGS[0], AUTHORINGS[3]], AUTHORINGS);

const usesRule = (result: ReturnType<typeof solve>, rule: string): boolean =>
  result.ok && result.diagnostics?.kind === 'semantic-proof' && result.diagnostics.proof.applications.some((app) => app.rule === rule);

for (const frame of FRAMES)
  for (const [p, q] of SHARES)
    it(`proves a corner plane parallel to the plane of the ray ends: ${frame.id}, share ${p}/${q}`, () => {
      for (const how of HOW) {
        const { input } = prepare(build(frame, corner(frame, p, q, how), rays(frame), `${p}-${q}/${how}`));
        const result = solve('prove-planes-parallel', input);
        const label = `${frame.id} ${p}/${q} ${how}: ${result.ok ? '' : result.error}`;
        expect(result.ok, label).toBe(true);
        if (!result.ok) continue;
        expect(result.diagnostics?.kind, label).toBe('semantic-proof');
        expect(rootClaim(result).claim.kind, label).toBe('planes-parallel');
        expect(usesRule(result, 'position.parallel-planes'), label).toBe(true);
        expect(usesRule(result, 'section.thales-converse'), label).toBe(true);
        expect(
          result.solution.steps.every((step) => !!step.note && step.cues.length > 0),
          label,
        ).toBe(true);
      }
    });

// A ray may run along a diagonal of a face: the cube's corner A with the rays to B, to C and to A1.
for (const frame of FRAMES.filter((entry) => ['cube', 'box', 'prism-4'].includes(entry.id) || (entry.top && entry.ring.length === 4)))
  it(`proves a corner plane with a ray along the base diagonal parallel to its reference plane: ${frame.id}`, () => {
    const ends: [string, string, string] = [frame.ring[1], frame.ring[2], frame.top![0]];
    for (const how of HOW) {
      const { input } = prepare(build(frame, corner(frame, 1, 2, how, ends), ends, `diagonal/${how}`));
      const result = solve('prove-planes-parallel', input);
      const label = `${frame.id} ${how}: ${result.ok ? '' : result.error}`;
      expect(result.ok, label).toBe(true);
      if (result.ok) expect(usesRule(result, 'position.parallel-planes'), label).toBe(true);
    }
  });

it('never proves planes parallel when the shares differ, run from the other end, or have no common vertex', () => {
  for (const frame of FRAMES) {
    const [x, y, z] = rays(frame);
    const mutations: [string, LibraryTask['extras']][] = [
      [
        'unequal share',
        [
          { name: 'M', def: authored('A', x, 1, 3, 'ratio') },
          { name: 'N', def: authored('A', y, 1, 3, 'ratio') },
          { name: 'K', def: authored('A', z, 2, 5, 'ratio') },
        ],
      ],
      [
        'one ray from the other end',
        [
          { name: 'M', def: authored('A', x, 1, 3, 'ratio') },
          { name: 'N', def: authored('A', y, 1, 3, 'ratio') },
          { name: 'K', def: authored(z, 'A', 1, 3, 'ratio') },
        ],
      ],
      [
        'no common vertex',
        [
          { name: 'M', def: authored('A', x, 1, 3, 'ratio') },
          { name: 'N', def: authored(x, y, 1, 3, 'ratio') },
          { name: 'K', def: authored('A', z, 1, 3, 'ratio') },
        ],
      ],
    ];
    for (const [tag, extras] of mutations) {
      const { input } = prepare(build(frame, extras, [x, y, z], tag));
      const result = solve('prove-planes-parallel', input);
      // The planes are not parallel: any proof the synthetic method returns would be false.
      expect(usesRule(result, 'position.parallel-planes'), `${frame.id} ${tag}`).toBe(false);
    }
  }
});
