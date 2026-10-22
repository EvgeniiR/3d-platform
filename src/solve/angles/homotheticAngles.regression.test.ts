/**
 * The angle of a line with a plane through points that divide the rays of one vertex at the same share equals its angle
 * with the plane through the ray ends, whichever way the statement writes the shares. Expected values come from the
 * resolved coordinates, never from the solver.
 */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radDiv, radEq, radFromInt, radMul, radSub, type Rad } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub, type V3 } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { sweepSize } from '../../test/deep.testSupport';
import { AUTHORINGS, FRAMES, authored, rootClaim, type Frame } from '../authoredCorner.testSupport';
import { solve } from '../solvers';

afterEach(() => setAppLocale('ru'));

/** cos² of the angle between the line through `a`, `b` and the plane through the three resolved points. */
function cosSquared(a: V3, b: V3, plane: readonly [V3, V3, V3]): Rad {
  const normal = vCross(vSub(plane[1], plane[0]), vSub(plane[2], plane[0]));
  const along = vDot(normal, vSub(b, a));
  const sinSquared = radDiv(radMul(along, along), radMul(vLenSq(normal), vLenSq(vSub(b, a))))!;
  return radSub(radFromInt(1), sinSquared);
}

function build(frame: Frame, extras: LibraryTask['extras'], line: readonly [string, string]) {
  const task: LibraryTask = {
    id: `p07/angle/${frame.id}/${line.join('')}`,
    title: 'homothetic plane angle',
    statement: 'x',
    template: frame.template,
    extras,
    kind: 'angle-line-plane',
    slots: { line: [...line], plane: ['M', 'N', 'K'] },
    methods: ['synthetic'],
  };
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const scene = loaded.loaded.scene;
  const resolved = resolveScene(scene);
  const position = (name: string) => resolved.byId.get(scene.points.find((point) => point.name === name)!.id)!.position!;
  const input = { ...assembleSolveInput({ scene, taskKind: task.kind, slots: loaded.loaded.slots }), method: 'synthetic' as const };
  const expected = cosSquared(position(line[0]), position(line[1]), [position('M'), position('N'), position('K')]);
  return { input, expected };
}

/** The corner rays of A: toward the next vertex, the previous one and the lifted one (or the apex). */
const rays = (frame: Frame): [string, string, string] => [frame.ring[1], frame.ring[frame.ring.length - 1], frame.top?.[0] ?? frame.apex!];
const corner = (frame: Frame, p: number, q: number, how: string): LibraryTask['extras'] =>
  rays(frame).map((end, at) => ({ name: 'MNK'[at], def: authored('A', end, p, q, how) }));
/** A line through the vertex along a ray, and a line of the plane of the ray ends. */
const lines = (frame: Frame): readonly (readonly [string, string])[] => [
  ['A', rays(frame)[0]],
  [rays(frame)[0], rays(frame)[2]],
];

const SHARES: readonly [number, number][] = sweepSize(
  [[1, 3]],
  [
    [1, 3],
    [2, 5],
    [3, 4],
  ],
);
const HOW = sweepSize<readonly string[]>([AUTHORINGS[0], AUTHORINGS[3]], AUTHORINGS);

const transported = (result: ReturnType<typeof solve>): boolean =>
  result.ok &&
  result.diagnostics?.kind === 'semantic-proof' &&
  result.diagnostics.proof.applications.some((app) => app.rule === 'angle.line-plane-parallel-plane');

for (const frame of FRAMES)
  for (const [p, q] of SHARES)
    it(`measures a line's angle with a corner plane through the plane of the ray ends: ${frame.id}, share ${p}/${q}`, () => {
      for (const how of HOW)
        for (const line of lines(frame)) {
          const { input, expected } = build(frame, corner(frame, p, q, how), line);
          const result = solve('angle-line-plane', input);
          const label = `${frame.id} ${p}/${q} ${how} ${line.join('')}: ${result.ok ? '' : result.error}`;
          expect(result.ok, label).toBe(true);
          if (!result.ok) continue;
          const { claim } = rootClaim(result);
          expect(claim.kind, label).toBe('angle');
          if (claim.kind === 'angle') expect(radEq(claim.value.cosSquared, expected), label).toBe(true);
          expect(
            result.solution.steps.every((step) => !!step.note && step.cues.length > 0),
            label,
          ).toBe(true);
        }
    });

it('never transports a line angle to a plane whose points do not divide the rays of one vertex at one share', () => {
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
    for (const [name, extras] of mutations)
      for (const line of lines(frame)) {
        const { input, expected } = build(frame, extras, line);
        const label = `${frame.id} ${name} ${line.join('')}`;
        const result = solve('angle-line-plane', input);
        expect(transported(result), label).toBe(false);
        // Another route may still prove the task; whatever is proved must be the true angle.
        if (result.ok && result.diagnostics?.kind === 'semantic-proof') {
          const { claim } = rootClaim(result);
          expect(claim.kind === 'angle' && radEq(claim.value.cosSquared, expected), label).toBe(true);
        }
      }
  }
});

it('does not take a plane that contains the vertex for a homothetic image', () => {
  const frame = FRAMES[0];
  const extras = [
    { name: 'M', def: authored('A', 'B', 1, 3, 'ratio') },
    { name: 'N', def: authored('A', 'D', 1, 3, 'ratio') },
    { name: 'K', def: authored('A', 'C', 1, 3, 'ratio') },
  ] satisfies LibraryTask['extras'];
  for (const line of [
    ['A', 'A1'],
    ['B', 'D1'],
  ] as const) {
    const { input, expected } = build(frame, extras, line);
    const result = solve('angle-line-plane', input);
    expect(transported(result), line.join('')).toBe(false);
    if (result.ok && result.diagnostics?.kind === 'semantic-proof') {
      const { claim } = rootClaim(result);
      expect(claim.kind === 'angle' && radEq(claim.value.cosSquared, expected), line.join('')).toBe(true);
    }
  }
});
