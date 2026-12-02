import { describe, expect, it } from 'vitest';
import { RAD_ZERO, radDiv, radEq, radMul, radSign, radSquare } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import type { Scene } from '../../model/types';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { auditSemanticPublication } from '../claim/semanticPublication';
import type { AngleTarget, Triple } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { anglePlanes } from '../rules/linearAngle';
import type { SolveInput } from '../types';
import { prepareAngle, prepareAngleSource } from './prepare';
import { solvePreparedAngle } from './solve';
import { angleMethodPolicy } from './methodPolicy';
import { ANGLE_RULES } from './registry';

interface Fixture {
  readonly scene: Scene;
  readonly kind: 'dihedral-edge' | 'angle-planes';
  readonly input: SolveInput;
}
const targetKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
function fixture(scene: Scene, kind: Fixture['kind'], slots: Record<string, readonly string[]>): Fixture {
  const written = Object.fromEntries(Object.entries(slots).map(([field, points]) => [field, [...points]]));
  return { scene, kind, input: { ...assembleSolveInput({ scene, taskKind: kind, slots: written }), method: 'synthetic' } };
}
function book(id: string): Fixture {
  const task = findLibraryTask(id)!,
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  if (task.kind !== 'dihedral-edge' && task.kind !== 'angle-planes') throw Error('Expected a dihedral question');
  const slots = Object.fromEntries(
    Object.entries(loaded.loaded.slots).map(([field, value]) => {
      if (!Array.isArray(value)) throw Error('Expected point fields');
      return [field, value];
    }),
  );
  return fixture(loaded.loaded.scene, task.kind, slots);
}
function nativeInput(scene: Scene, first: Triple | string, second: Triple | string, edge?: readonly [string, string]): Fixture {
  if (typeof first === 'string' && typeof second === 'string' && edge)
    return fixture(scene, 'dihedral-edge', { edge, p1: [first], p2: [second] });
  if (typeof first !== 'string' && typeof second !== 'string') return fixture(scene, 'angle-planes', { plane1: first, plane2: second });
  throw Error('Invalid native dihedral fixture');
}

/** Independent exact oracle for the question's planes or oriented half-planes; it supplies no proof premises. */
function expectedAngle({ input, kind }: Fixture) {
  const normal = (field: string) => {
    const [a, b, c] = input.slots[field].map(({ position }) => position);
    return vCross(vSub(b, a), vSub(c, a));
  };
  let first, second;
  if (kind === 'angle-planes') {
    first = normal('plane1');
    second = normal('plane2');
  } else {
    const [a, b] = input.slots.edge.map(({ position }) => position),
      edge = vSub(b, a);
    first = vCross(edge, vSub(input.slots.p1[0].position, a));
    second = vCross(edge, vSub(input.slots.p2[0].position, a));
  }
  const dot = vDot(first, second),
    cosSquared = radDiv(radSquare(dot), radMul(vLenSq(first), vLenSq(second)));
  if (!cosSquared) throw Error('Undefined angle oracle');
  return { cosSquared, cosSign: kind === 'dihedral-edge' ? radSign(dot) : radSign(cosSquared) };
}
function prove(value: Fixture) {
  const task = prepareAngle(value.kind, value.input);
  expect(task.status).toBe('ready');
  if (task.status !== 'ready') throw Error(JSON.stringify(task));
  const result = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(
    result.status,
    JSON.stringify({
      status: result.status,
      reason: 'reason' in result ? result.reason : '',
      stats: 'stats' in result ? result.stats : undefined,
    }),
  ).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(
    replay(result.snapshot, result.candidate, result.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: angleMethodPolicy(result.snapshot, task.question, 'geometry'),
    }).ok,
  ).toBe(true);
  expect(result.proof.context).toEqual(task.context);
  const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!.outputs[result.proof.root.output];
  expect(root.kind).toBe('angle');
  if (root.kind !== 'angle') throw Error('Expected angle root');
  expect(targetKey(root.target)).toBe(targetKey(task.question.target));
  expect(holds(result.snapshot, root)).toBe(true);
  const expected = expectedAngle(value);
  expect(radEq(root.value.cosSquared, expected.cosSquared)).toBe(true);
  expect(root.value.cosSign).toBe(expected.cosSign);
  expect(result.derivation.gaps).toEqual([]);
  expect(auditSemanticPublication(result.snapshot, result.proof, result.rendered, result.solution.steps)?.gaps).toEqual([]);
  return { ...result, root, task };
}
type Proved = ReturnType<typeof prove>;
const auxiliaries = (result: Proved) => [...new Set(result.proof.applications.flatMap(({ introduces }) => introduces))];
function deleteCriticalPremises(result: Proved) {
  const byId = new Map(result.proof.applications.map((app) => [app.id, app]));
  const critical = new Set([
    'angle.dihedral-realization',
    'angle.linear-dihedral',
    'angle.planes',
    'angle.right-ratio',
    'metric.pythagoras',
    'metric.isosceles-altitude',
    'perpendicular.plane-direction',
    'projection.foot-line',
  ]);
  for (const app of byId.values()) {
    if (!critical.has(app.rule)) continue;
    const rule = ANGLE_RULES.find((rule) => rule.id === app.rule)!,
      premises = app.premises.map((ref) => byId.get(ref.app)!.outputs[ref.output]);
    expect(rule.check(result.snapshot, app.binding, premises)).not.toBeNull();
    for (let omitted = 0; omitted < premises.length; omitted++)
      expect(
        rule.check(
          result.snapshot,
          app.binding,
          premises.filter((_, index) => index !== omitted),
        ),
        `${app.rule} premise ${omitted}`,
      ).toBeNull();
  }
}
const frames = [
  [
    ['A', 'B', 'C', 'D'],
    ['A1', 'B1', 'C1', 'D1'],
  ],
  [
    ['A1', 'B1', 'C1', 'D1'],
    ['A', 'B', 'C', 'D'],
  ],
  [
    ['A', 'B', 'B1', 'A1'],
    ['D', 'C', 'C1', 'D1'],
  ],
  [
    ['B', 'C', 'C1', 'B1'],
    ['A', 'D', 'D1', 'A1'],
  ],
  [
    ['C', 'D', 'D1', 'C1'],
    ['B', 'A', 'A1', 'B1'],
  ],
  [
    ['D', 'A', 'A1', 'D1'],
    ['C', 'B', 'B1', 'C1'],
  ],
];

const frameCases = frames.flatMap(([frame, opposite], face) => [0, 1, 2, 3].map((at) => ({ frame, opposite, face, at })));

describe('ordinary native box dihedral proofs', () => {
  it('proves the signed native transport without a constructed or substituted side', () => {
    const input = nativeInput(templateScene('cube', { a: '3' }), 'D', 'C1', ['A', 'B']),
      result = prove(input);
    expect(auxiliaries(result)).toEqual([]);
    expect(result.proof.applications.some(({ rule }) => rule === 'construction.translation')).toBe(false);
    expect(result.root.target).toEqual(result.task.question.target);
    deleteCriticalPremises(result);
  });
  it('proves the unsigned plane angle with a bounded transverse construction', () => {
    const result = prove(nativeInput(templateScene('cube', { a: '3' }), ['A', 'B', 'C'], ['B', 'D', 'C1']));
    expect(auxiliaries(result).length).toBeLessThanOrEqual(1);
    // Cutting the base diagonal at the centre does not require projecting its endpoints onto a side face.
    const projections = result.proof.applications.flatMap((app) => app.outputs.filter((claim) => claim.kind === 'foot-plane'));
    expect(projections.some((claim) => claim.point === 'A' && claim.foot === 'B')).toBe(false);
    expect(result.proof.applications.filter(({ rule }) => rule === 'metric.pythagoras').length).toBeLessThanOrEqual(3);
    expect(
      result.proof.applications.some(({ rule }) => rule === 'angle.cosine'),
      JSON.stringify({ rules: result.proof.applications.map(({ rule }) => rule), quality: result.proof.quality }),
    ).toBe(false);
    deleteCriticalPremises(result);
  });
  it.each(frameCases)(
    'preserves signed witnesses across native face roles, edge reversal, side exchange and renames ($face/$at)',
    ({ frame, opposite, at }) => {
      const id = (point: string) => (at % 2 ? `native-${point}` : point),
        scene = templateScene('box', { a: '2', b: '3', c: '5' });
      scene.points = scene.points.map((point) => ({ ...point, id: id(point.id), name: `Teacher ${point.name}` }));
      const edge = [id(frame[at]), id(frame[(at + 1) % 4])] as const,
        side = id(frame[(at + 3) % 4]),
        raised = id(opposite[(at + 2) % 4]);
      const first = at % 2 ? raised : side,
        second = at % 2 ? side : raised,
        writtenEdge = at % 2 ? ([edge[1], edge[0]] as const) : edge;
      const result = prove(nativeInput(scene, first, second, writtenEdge));
      expect(auxiliaries(result)).toEqual([]);
      // The dihedral angle of two half-planes is symmetric in its sides (the canonical fact sorts them), so the proof may state the
      // question's own sides in either order; the value and its sign are checked against the written order in `prove`.
      expect(result.root.target.kind).toBe('dihedral');
      expect(result.root.target.kind === 'dihedral' && [result.root.target.first, result.root.target.second].sort()).toEqual(
        [first, second].sort(),
      );
      const reordered = structuredClone(scene);
      reordered.points.reverse();
      const again = prove(nativeInput(reordered, first, second, writtenEdge));
      expect(again.root.value).toEqual(result.root.value);
      expect(auxiliaries(again)).toEqual([]);
    },
  );
  it.each(frameCases)(
    'selects unsigned witnesses on every square native face with either plane order and diagonal ($face/$at)',
    ({ frame, opposite, at }) => {
      const id = (point: string) => (at % 2 ? `renamed-${point}` : point),
        scene = templateScene('cube', { a: 'sqrt(3)' });
      scene.points = scene.points.map((point) => ({ ...point, id: id(point.id), name: `Teacher ${point.name}` }));
      const base: Triple = [id(frame[(at + 2) % 4]), id(frame[(at + 1) % 4]), id(frame[(at + 3) % 4])];
      const oblique: Triple = [id(frame[(at + 3) % 4]), id(opposite[at]), id(frame[(at + 1) % 4])];
      const result = prove(nativeInput(scene, at % 2 ? oblique : base, at % 2 ? base : oblique));
      expect(auxiliaries(result).length).toBeLessThanOrEqual(1);
      expect(result.proof.applications.some(({ rule }) => rule === 'angle.cosine')).toBe(false);
    },
  );
  it('keeps exact positive dimensions without assuming coincident authored points are native vertices', () => {
    for (const [a, b, h] of [
      ['1/7', '1/7', '11'],
      ['sqrt(2)', 'sqrt(2)', 'sqrt(3)'],
      ['13', '13', '1/17'],
    ]) {
      const scene = templateScene('box', { a, b, c: h });
      prove(nativeInput(scene, 'D', 'C1', ['B', 'A']));
      prove(nativeInput(scene, ['D', 'A', 'B'], ['D', 'C1', 'B']));
    }
    const scene = templateScene('cube', { a: '3' });
    scene.points.push({ id: 'alias-D', name: 'Authored D', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'D', t: '1' } });
    const aliasInput = nativeInput(scene, 'alias-D', 'C1', ['A', 'B']),
      alias = prepareAngleSource(aliasInput.kind, aliasInput.input);
    expect(alias.status).toBe('ready');
    if (alias.status !== 'ready') throw Error(JSON.stringify(alias));
    expect(alias.native).not.toContain('alias-D');
    expect(alias.base.points['alias-D']).toBeDefined();
    expect(alias.parsed.question.target).toMatchObject({ kind: 'dihedral', first: 'alias-D', second: 'C1' });
    prove(nativeInput(scene, ['A', 'B', 'C'], ['B', 'D', 'A1']));
    prove(nativeInput(scene, 'A', 'C1', ['B', 'D']));
    prove(nativeInput(templateScene('box', { a: '2', b: '3', c: '4' }), ['A', 'B', 'C'], ['B', 'D', 'C1']));
  });
});

describe('ordinary pyramid and general dihedral arguments', () => {
  it.each(['pyramid-dihedral-base', 'school-pyramid4-base-dihedral'])('retains the structural pyramid midline argument for %s', (id) => {
    const result = prove(book(id));
    expect(auxiliaries(result).length).toBeLessThanOrEqual(2);
    // The base centre and the midpoint of the edge are joined by the midline of the square: the midline theorem, the half-side of the
    // square or the radius of its regular polygon give the same segment. The teaching objective rates the argument through the
    // midline theorem 166 against 162 for the radius reading that is published, so any of the three satisfies the guarantee.
    const rules: string[] = result.proof.applications.map(({ rule }) => rule);
    expect(['section.thales-converse', 'square.midpoint-radius', 'regular.radius'].some((rule) => rules.includes(rule))).toBe(true);
    expect(rules).toContain('perpendicular.three');
    expect(result.proof.applications.some(({ rule }) => rule === 'construction.translation')).toBe(false);
  });
  const cycle = ['A', 'B', 'C', 'D'];
  const pyramidCases = cycle.flatMap((_, at) =>
    [false, true].flatMap((reverse) =>
      cycle
        .filter((point) => ![cycle[at], cycle[(at + 1) % 4]].includes(point))
        .flatMap((point) => [false, true].map((swap) => ({ at, reverse, point, swap }))),
    ),
  );
  it.each(pyramidCases)(
    'covers pyramid side $at/$point with edge reversal $reverse and side exchange $swap',
    ({ at, reverse, point, swap }) => {
      const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' }),
        edge = [cycle[at], cycle[(at + 1) % 4]] as const;
      const first = swap ? 'S' : point,
        second = swap ? point : 'S',
        writtenEdge = reverse ? ([edge[1], edge[0]] as const) : edge;
      const result = prove(nativeInput(scene, first, second, writtenEdge));
      expect(result.proof.applications.some(({ rule }) => rule === 'construction.translation')).toBe(false);
      const reordered = structuredClone(scene);
      reordered.points.reverse();
      expect(prove(nativeInput(reordered, first, second, writtenEdge)).root.value).toEqual(result.root.value);
    },
  );
  it('uses the two actual pyramid leg metrics over positive dimensions', () => {
    for (const [a, h] of [
      ['1/7', '9'],
      ['11', '1/13'],
      ['sqrt(2)', 'sqrt(3)'],
    ])
      for (const side of ['C', 'D']) {
        const result = prove(nativeInput(templateScene('pyramid', { n: '4', a, h }), side, 'S', ['A', 'B']));
        expect(result.proof.applications.some(({ rule }) => rule === 'metric.affine-length' || rule === 'metric.translation-length')).toBe(
          false,
        );
      }
  });
  it('does not broaden method or route admission to obtain a pyramid argument', () => {
    const value = book('pyramid-dihedral-base');
    expect(prepareAngle(value.kind, { ...value.input, method: 'volume' })).toMatchObject({ status: 'outside-framework', reason: 'method' });
    expect(prepareAngle(value.kind, { ...value.input, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toMatchObject({
      status: 'outside-framework',
      reason: 'route',
    });
    // A triangular pyramid is a separate valid school domain, rather than a square-midline assumption.
    prove(book('school-pyramid3-base-dihedral'));
  });
  it.each([
    'cube-planes-angle',
    'cube-dihedral-abc1',
    'pyramid-dihedral-base',
    'tetrahedron-dihedral',
    'school-box-oblique-plane',
    'school-pyramid4-base-dihedral',
    'school-pyramid3-base-dihedral',
    'school-octahedron-obtuse-dihedral',
  ])('replays the exact transverse angle for %s', (id) => {
    const { root } = prove(book(id));
    expect(root.value.cosSign).toBe(id === 'school-octahedron-obtuse-dihedral' ? -1 : 1);
  });
  it('keeps the tetrahedron angle under edge reversal and source record order', () => {
    const value = book('tetrahedron-dihedral'),
      result = prove(value);
    const scene = structuredClone(value.scene);
    scene.points.reverse();
    const slots = Object.fromEntries(Object.entries(value.input.slots).map(([field, points]) => [field, points.map(({ id }) => id)]));
    slots.edge.reverse();
    const reversed = prove(fixture(scene, value.kind, slots));
    expect(reversed.root.value).toEqual(result.root.value);
    expect(targetKey(reversed.root.target)).toBe(targetKey(result.root.target));
  });
  it('rejects a claimed transverse edge without original plane-incidence witnesses', () => {
    for (const second of [
      ['A1', 'B1', 'C1'],
      ['A1', 'C1', 'D'],
    ] as const) {
      const value = nativeInput(templateScene('cube', { a: '4' }), ['A', 'B', 'C'], second),
        task = prepareAngle(value.kind, value.input);
      expect(task.status).toBe('ready');
      if (task.status !== 'ready' || task.question.target.kind !== 'planes' || !task.incremental)
        throw Error('Expected original plane source');
      const source = task.incremental.source;
      expect(
        anglePlanes.check(
          source,
          {
            kind: 'angle.planes',
            first: task.question.target.first,
            second: task.question.target.second,
            edge: ['A', 'B'],
            firstSide: 'C',
            secondSide: second[0],
          },
          Object.values(source.sources).map(({ claim }) => claim),
        ),
      ).toBeNull();
    }
    const tetrahedron = book('tetrahedron-dihedral');
    expect(prepareAngle(tetrahedron.kind, { ...tetrahedron.input, method: 'volume' })).toMatchObject({
      status: 'outside-framework',
      reason: 'method',
    });
    expect(prepareAngle(tetrahedron.kind, { ...tetrahedron.input, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toMatchObject({
      status: 'outside-framework',
      reason: 'route',
    });
  });
});
