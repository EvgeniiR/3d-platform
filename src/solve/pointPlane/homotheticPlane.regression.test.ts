/**
 * A plane through three points that divide the rays of one vertex at the same share is the homothetic image of the
 * plane through the ray ends: the distance to it from the vertex or from a ray end follows from volumes, whichever
 * way the statement writes the shares. Expected values come from the resolved coordinates, never from the solver.
 */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radDiv, radEq, radMul, type Rad } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub, type V3 } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { FRAMES, authored, rootClaim, type Frame } from '../authoredCorner.testSupport';
import { solve } from '../solvers';
import { preparePointPlane } from './prepare';

afterEach(() => setAppLocale('ru'));

type Method = 'synthetic' | 'volume';

/** The squared distance from `point` to the plane through the three resolved points, from the plane's normal. */
function distanceSq(point: V3, plane: readonly [V3, V3, V3]): Rad {
  const normal = vCross(vSub(plane[1], plane[0]), vSub(plane[2], plane[0]));
  const along = vDot(normal, vSub(point, plane[0]));
  return radDiv(radMul(along, along), vLenSq(normal))!;
}

function build(frame: Frame, extras: LibraryTask['extras'], target: string, method: Method) {
  const task: LibraryTask = {
    id: `p07/plane/${frame.id}/${target}/${method}`,
    title: 'homothetic plane',
    statement: 'x',
    template: frame.template,
    extras,
    kind: 'distance-point-plane',
    slots: { point: [target], plane: ['M', 'N', 'K'] },
    methods: [method],
  };
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const scene = loaded.loaded.scene;
  const resolved = resolveScene(scene);
  const position = (name: string) => resolved.byId.get(scene.points.find((point) => point.name === name)!.id)!.position!;
  const input = { ...assembleSolveInput({ scene, taskKind: task.kind, slots: loaded.loaded.slots }), method };
  return { input, expected: distanceSq(position(target), [position('M'), position('N'), position('K')]) };
}

/** The corner rays of A: toward the next vertex, the previous one and the lifted one (or the apex). */
const rays = (frame: Frame): [string, string, string] => [frame.ring[1], frame.ring[frame.ring.length - 1], frame.top?.[0] ?? frame.apex!];

// Sampled in the default tier (one share, two authorings, two targets, the synthetic method); DEEP=1 runs them all.

it('does not confuse independent directed shares with a homothetic-plane assumption', () => {
  // Every third frame: each unproved attempt runs to the search allowance, so all eight frames exceed the test timeout.
  for (const frame of FRAMES.filter((_, i) => i % 3 === 0)) {
    const [x, y, z] = rays(frame);
    const mutations: [string, LibraryTask['extras']][] = [
      // Unequal shares: the plane is not parallel to the plane of the ray ends.
      [
        'unequal share',
        [
          { name: 'M', def: authored('A', x, 1, 3, 'ratio') },
          { name: 'N', def: authored('A', y, 1, 3, 'ratio') },
          { name: 'K', def: authored('A', z, 2, 5, 'ratio') },
        ],
      ],
      // The same share measured from the other end of one ray is a different point.
      [
        'one ray from the other end',
        [
          { name: 'M', def: authored('A', x, 1, 3, 'ratio') },
          { name: 'N', def: authored('A', y, 1, 3, 'ratio') },
          { name: 'K', def: authored(z, 'A', 1, 3, 'ratio') },
        ],
      ],
      // Rays of different vertices have no common centre.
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
      for (const target of ['A', z]) {
        const { input, expected } = build(frame, extras, target, 'synthetic');
        const label = `${frame.id} ${name} ${target}`;
        const admitted = preparePointPlane(input);
        expect(admitted.status, label).toBe('ready');
        // Another route may still prove the task; whatever is proved must be the true distance.
        const result = solve('distance-point-plane', input);
        if (result.ok && result.diagnostics?.kind === 'semantic-proof') {
          const { claim } = rootClaim(result);
          expect(claim.kind === 'distance-sq' && radEq(claim.value, expected), label).toBe(true);
        }
      }
  }
});

it('does not take a plane that contains the vertex for a homothetic image', () => {
  // M, N, K at one share of A -> B, A -> D, A -> C all lie in the base plane through A.
  const frame = FRAMES[0];
  const extras = [
    { name: 'M', def: authored('A', 'B', 1, 3, 'ratio') },
    { name: 'N', def: authored('A', 'D', 1, 3, 'ratio') },
    { name: 'K', def: authored('A', 'C', 1, 3, 'ratio') },
  ] satisfies LibraryTask['extras'];
  for (const target of ['A1', 'C1']) {
    const { input, expected } = build(frame, extras, target, 'synthetic');
    const prepared = preparePointPlane(input);
    expect(prepared.status).toBe('ready');
    const result = solve('distance-point-plane', input);
    if (result.ok && result.diagnostics?.kind === 'semantic-proof') {
      const { claim } = rootClaim(result);
      expect(claim.kind === 'distance-sq' && radEq(claim.value, expected)).toBe(true);
    }
  }
});
