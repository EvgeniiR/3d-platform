import { describe, expect, it } from 'vitest';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareAngle } from './prepare';
import { solveIncrementalAngle } from './incremental';
import { solvePreparedAngle } from './solve';
import { auditPublishedSolution, retainedEvidence, type Finalized } from '../claim/presentationFinalize';
import { renderAngleSolution } from './templates';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { displayName } from '../../math/format';
import { factKey, planeId } from '../claim/identity';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { AngleTarget, Claim, LineRef, ProofContext, ProofSnapshot, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import { ANGLE_RULES } from './registry';
import { angleMethodPolicy } from './methodPolicy';
import type { AngleQuestion } from './types';
type LinePlaneSource = { readonly base: ProofSnapshot; readonly question: AngleQuestion; readonly context: ProofContext };

const rules = ANGLE_RULES;
const context: ProofContext = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false };
function input(
  template = 'box',
  params: Record<string, string> = { a: '3', b: '4', c: '5' },
  line: LineRef = ['A', 'C1'],
  triple: Triple = ['A', 'B', 'C'],
  t?: string,
): LinePlaneSource {
  const scene = templateScene(template, params);
  if (t !== undefined) scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'C1', t } });
  const plane = planeId(triple),
    base = createFigureSnapshot(scene, [...line, ...triple], { [plane]: { triple } }, {})!;
  expect(base).not.toBeNull();
  return { base, question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line, plane } }, context };
}
const sameCarrier = (first: LineRef, second: LineRef) => first.every((point) => second.includes(point));
const targetKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: parseExact('0'), cosSign: 0 } });
function prepared(task: LinePlaneSource, argument: 'geometry' | 'volume') {
  const target = task.question.target;
  if (target.kind !== 'line-plane' || !task.base.admission) throw Error('Expected original line-plane source');
  const plane = task.base.planes[target.plane];
  if (!('triple' in plane) || !plane.triple) throw Error('Expected explicit plane');
  return prepareAngle('angle-line-plane', {
    ...assembleSolveInput({
      scene: task.base.admission.scene,
      taskKind: 'angle-line-plane',
      slots: { line: [...target.line], plane: [...plane.triple] },
    }),
    method: argument === 'volume' ? 'volume' : 'synthetic',
  });
}
function prove(task: LinePlaneSource, argument: 'geometry' | 'volume') {
  const source = prepared(task, argument);
  if (source.status !== 'ready') throw Error(`Source: ${source.status}:${source.reason}`);
  // This checks the original volume theorem independently of the product's circular-height guard.
  const found = solveIncrementalAngle(source, { rules });
  expect(
    found.status,
    JSON.stringify(
      {
        argument,
        state: found.ordinary.state,
        agenda: found.ordinary.agenda.work,
        extraction: found.ordinary.extraction.stats,
        retained: found.ordinary.storage,
        rejected: found.ordinary.replayRejected,
      },
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
    ),
  ).toBe('proved');
  if (found.status !== 'proved') throw Error(found.status);
  const snapshot = found.snapshot;
  const checked = replay(snapshot, found.candidate, found.store, rules, undefined, FIGURE_AUTHORITY, {
    context: source.context,
    goalPolicy: angleMethodPolicy(snapshot, source.question, argument),
  });
  expect(checked.ok).toBe(true);
  const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!.outputs[found.proof.root.output];
  expect(holds(snapshot, root)).toBe(true);
  expect(root.kind === 'angle' && targetKey(root.target)).toBe(targetKey(task.question.target));
  const rendered = found.finalized as Finalized<ReturnType<typeof renderAngleSolution>>;
  expect(auditPublishedSolution(rendered.solution, retainedEvidence(found.proof, rendered.rendered, snapshot)).gaps).toEqual([]);
  return { found, snapshot, root };
}
describe('ordinary original-source line-plane mathematics', () => {
  it.each([
    { plane: ['A', 'C', 'S'], cosineSquared: '31/40' },
    { plane: ['B', 'E', 'S'], cosineSquared: '1/4' },
  ])('preserves the proof of the base diagonal angle with $plane in a hexagonal pyramid', ({ plane, cosineSquared }) => {
    const scene = templateScene('pyramid', { n: '6', a: '2', h: '3', origin: 'center' });
    const request = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'D'], plane } });
    const outcome = solve('angle-line-plane', { ...request, method: 'synthetic' });
    if (!outcome.ok) throw Error(outcome.error);
    if (outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked proof');
    const { proof } = outcome.diagnostics;
    const conclusion = proof.applications.find(({ id }) => id === proof.root.app)?.outputs[proof.root.output];
    if (conclusion?.kind !== 'angle') throw Error('Expected an exact angle');
    expect(conclusion.value.cosSquared).toEqual(parseExact(cosineSquared));
  });

  it.each([
    { share: null, a: '3', b: '4', c: '12', cosine: '25/169' },
    { share: '2/5', a: '3', b: '4', c: '12', cosine: '25/169' },
    { share: '-2/3', a: '2', b: '3', c: '5', cosine: '13/38' },
  ])('reads the supported box diagonal from its native vertical and base projection ($share)', ({ share, a, b, c, cosine }) => {
    const scene = templateScene('box', { a, b, c });
    if (share) scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C1', t: share } });
    const prepared = prepareAngle('angle-line-plane', {
      ...assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: [share ? 'K' : 'C1', 'A'], plane: ['B', 'A', 'C'] } }),
      method: 'synthetic',
    });
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const found = solvePreparedAngle(prepared, { rules });
    if (found.status !== 'proved') throw Error(found.status);
    expect(found.value.cosSquared).toEqual(parseExact(cosine));
    expect(found.proof.applications.at(-1)?.binding).toMatchObject({ kind: 'angle.line-plane-projection', at: 'A', far: 'C1', foot: 'C' });
    const perpendicular = found.proof.applications.find(
      ({ binding }) =>
        binding.kind === 'perpendicular.plane-direction' &&
        sameCarrier(binding.normal, ['C', 'C1']) &&
        sameCarrier(binding.line, ['A', 'C']),
    );
    expect(perpendicular).toBeDefined();
    expect(found.proof.applications.some(({ rule }) => rule === 'perpendicular.three')).toBe(false);
    expect(found.derivation.gaps).toEqual([]);
  });
  it('uses the projection and both legs of a divided normal edge over a hexagon diameter', () => {
    const scene = templateScene('prism', { n: '6', a: '4', h: '3' });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'ratio', a: 'D', b: 'D1', m: '1', n: '2' } });
    const prepared = prepareAngle('angle-line-plane', {
      ...assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['A', 'K'], plane: ['A', 'B', 'C'] } }),
      method: 'synthetic',
    });
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const found = solvePreparedAngle(prepared, { rules });
    if (found.status !== 'proved') throw Error(found.status);
    expect(found.value.cosSquared).toEqual(parseExact('64/65'));
    expect(found.proof.applications.map((application) => application.rule)).toContain('regular.hexagon-diameter');
    expect(found.proof.applications.at(-1)?.rule).toBe('angle.line-plane-projection');
    const lines = found.solution.steps.flatMap(({ lines }) => lines);
    expect(lines).toContain('AD=2\\cdot AB=2\\cdot 4=8');
    expect(lines.some((line) => line.includes('=\\angle KAD'))).toBe(true);
    expect(lines.some((line) => line.includes('\\dfrac{DK}{AD}=\\dfrac{1}{8}'))).toBe(true);
    expect(lines.some((line) => line.startsWith('\\left(AK\\right)^2'))).toBe(false);
  });

  it('reads the inverse regular-pyramid angle from the projected midpoint and altitude', () => {
    const scene = templateScene('pyramid', { n: '4', a: '7/2', heightMode: 'lateral-edge', lateralEdge: '5' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '1' } });
    const source = prepareAngle('angle-line-plane', {
      ...assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['S', 'M'], plane: ['A', 'B', 'C'] } }),
      method: 'synthetic',
    });
    if (source.status !== 'ready') throw Error(source.status);
    const proof = solvePreparedAngle(source, { rules });
    if (proof.status !== 'proved') throw Error(proof.status);
    expect(proof.value.cosSquared).toEqual(parseExact('49/351'));
    const lines = proof.solution.steps.flatMap((step) => step.lines);
    expect(lines.some((line) => line.includes('=\\dfrac{AB}{2}') && line.endsWith('=\\dfrac{7}{4}'))).toBe(true);
    expect(lines.filter((line) => line.includes('\\operatorname{tg}'))).toHaveLength(1);
    expect(proof.proof.applications.some((app) => app.rule === 'angle.line-plane-distance')).toBe(false);
    expect(proof.proof.applications.some((app) => app.rule === 'angle.line-plane-projection')).toBe(true);
  });
  it('replays box projection and an independently measured lateral volume in the same proof', () => {
    const task = input(),
      geometry = prove(task, 'geometry'),
      volume = prove({ ...task, context: { ...context, method: 'volume' } }, 'volume');
    expect(geometry.root).toEqual(volume.root);
    expect(volume.found.proof.applications.some((app) => app.rule === 'volume.base-height')).toBe(true);
    expect(volume.found.proof.applications.some((app) => app.rule === 'distance.from-volume')).toBe(true);
    expect(volume.found.proof.applications.at(-1)!.rule).toBe('angle.line-plane-distance');
  });
  it('replays box geometry and lateral volume for every carrier order and reversed endpoints', () => {
    for (const triple of [
      ['A', 'B', 'C'],
      ['A', 'C', 'B'],
      ['B', 'A', 'C'],
      ['B', 'C', 'A'],
      ['C', 'A', 'B'],
      ['C', 'B', 'A'],
    ] as const)
      for (const pair of [
        ['A', 'C1'],
        ['C1', 'A'],
      ] as const) {
        const task = input('box', { a: '3', b: '4', c: '5' }, pair, triple);
        const geometry = prove(task, 'geometry'),
          volume = prove({ ...task, context: { ...context, method: 'volume' } }, 'volume');
        expect(geometry.root).toEqual(volume.root);
      }
  });
  it('replays a selected signed normal-edge point and retains point-definition authority', () => {
    const task = input('prism', { n: '3', a: '3', h: '4' }, ['A', 'M'], ['A', 'B', 'C'], '-1/2');
    const proof = prove(task, 'geometry');
    // The authored definition of M is retained either as the admitted source itself or as the division of CC1 it states (a tie in cost).
    expect(
      proof.found.proof.applications.some(
        (app) =>
          (app.binding.kind === 'source.admit' && app.binding.source === 'definition.M') ||
          (app.binding.kind === 'construction.division' && app.binding.point === 'M' && app.binding.a === 'C' && app.binding.b === 'C1'),
      ),
    ).toBe(true);
  });
  it('replays native tetrahedron and triangular-pyramid heights, side faces, and collapsed projections', () => {
    prove(input('tetrahedron', { a: '6' }, ['A', 'D']), 'geometry');
    prove(input('pyramid', { n: '3', a: '6', h: '4' }, ['A', 'S']), 'geometry');
    prove(input('box', { a: '3', b: '4', c: '5' }, ['A', 'C1'], ['A', 'B', 'B1']), 'geometry');
    for (const template of ['box', 'prism']) {
      const task = input(template, template === 'box' ? { a: '3', b: '4', c: '5' } : { n: '3', a: '3', h: '4' }, ['C', 'C1']);
      const proof = prove(task, 'geometry');
      expect(proof.root.kind === 'angle' && proof.root.value.cosSquared).toEqual(parseExact('0'));
    }
  });
  it('replays the same pyramid angle for every ordered base carrier and an alternate native triple', () => {
    let expected: Claim | undefined;
    for (const triple of [
      ['A', 'B', 'C'],
      ['A', 'C', 'B'],
      ['B', 'A', 'C'],
      ['B', 'C', 'A'],
      ['C', 'A', 'B'],
      ['C', 'B', 'A'],
      ['A', 'D', 'C'],
    ] as const) {
      const { root } = prove(input('pyramid', { n: '4', a: '6', h: '4' }, ['A', 'S'], triple), 'geometry');
      if (expected?.kind === 'angle' && root.kind === 'angle') expect(root.value).toEqual(expected.value);
      expected = root;
    }
  });
  it('keeps carrier orders, exact dimensions, polygon roles and signed normal-edge definitions', () => {
    for (const triple of [
      ['A', 'B', 'C'],
      ['A', 'C', 'B'],
      ['B', 'A', 'C'],
      ['B', 'C', 'A'],
      ['C', 'A', 'B'],
      ['C', 'B', 'A'],
    ] as const)
      for (const pair of [
        ['A', 'C1'],
        ['C1', 'A'],
      ] as const)
        expect(
          prove(input('box', { a: '1/7', b: 'sqrt(2)', c: '9' }, pair, triple), 'geometry').found.proof.quality!.auxiliaryPoints,
        ).toBeLessThanOrEqual(3);
    for (const n of ['3', '4', '6', '8', '12']) prove(input('pyramid', { n, a: '3', h: '7' }, ['A', 'S']), 'geometry');
    for (const t of ['-3', '-1/2', '1/3', '1', '2'])
      prove(input('box', { a: '3', b: '4', c: '5' }, ['A', 'M'], ['A', 'B', 'C'], t), 'geometry');
  });
  it('rejects explicit route pins before discovery and keeps the circular-height product guard', () => {
    const task = input(),
      target = task.question.target;
    if (target.kind !== 'line-plane') throw Error('Expected line-plane');
    const publicInput = assembleSolveInput({
      scene: task.base.admission!.scene,
      taskKind: 'angle-line-plane',
      slots: { line: [...target.line], plane: ['A', 'B', 'C'] },
    });
    expect(prepareAngle('angle-line-plane', { ...publicInput, method: 'synthetic', route: 'angle-lines.general' as never }).status).toBe(
      'outside-framework',
    );
    for (const source of [task, input('pyramid', { n: '4', a: '6', h: '4' }, ['A', 'S'])]) {
      const ready = prepared(source, 'volume');
      if (ready.status !== 'ready') throw Error(ready.status);
      expect(solvePreparedAngle(ready, { rules }).status).toBe('unsupported-method');
    }
  });
  it('does not coalesce authored coordinate points with the source projection witnesses', () => {
    const task = input(),
      scene = structuredClone(task.base.admission!.scene);
    scene.points.push({ id: 'X', name: 'X', role: 'aux', def: { kind: 'coords', x: '3', y: '4', z: '5' } });
    const question: AngleQuestion = {
      kind: 'angle-line-plane',
      target: { kind: 'line-plane', line: ['A', 'X'], plane: task.question.target.kind === 'line-plane' ? task.question.target.plane : '' },
    };
    const base = createFigureSnapshot(scene, ['A', 'X', 'B', 'C'], task.base.planes, {})!;
    expect(prepared({ ...task, base, question }, 'geometry').status).toBe('outside-framework');
  });
});

function proveNative(task: LinePlaneSource) {
  const result = prove(task, task.context.method === 'volume' ? 'volume' : 'geometry');
  const found = result.found;
  const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!;
  return { ...found, root };
}

describe('ordinary native box carried line-plane arguments', () => {
  it('derives the oblique cube angle from the actual parallel edge and independent lateral volume', () => {
    const task = {
      ...input('cube', { a: '6' }, ['A', 'A1'], ['B', 'D', 'C1']),
      context: { ...context, method: 'volume' as const },
    };
    // The volume policy must consume the independently measured volume of this carried target.
    const found = proveNative(task),
      root = found.root;
    expect(root.binding).toMatchObject({
      kind: 'angle.line-plane-distance',
      line: ['A', 'A1'],
      plane: planeId(['B', 'D', 'C1']),
    });
    // The carried edge is a lateral edge of the plane's vertex, parallel to the asked one.
    const carried = root.binding as Extract<typeof root.binding, { kind: 'angle.line-plane-distance' }>;
    expect([`${carried.at}-${carried.far}`]).toSatisfy(([edge]: string[]) => ['B-B1', 'C1-C', 'D-D1'].includes(edge));
    const rendered = found.finalized as Finalized<ReturnType<typeof renderAngleSolution>>;
    const carrier = [carried.at, carried.far].map(displayName).join('');
    expect(rendered.solution.steps.at(-1)?.note).toContain(`Прямые AA₁ и ${carrier} имеют общее направление.`);
    expect(rendered.solution.steps.at(-1)?.lines.some((row) => row.startsWith('\\sin\\varphi=\\dfrac{d('))).toBe(true);
    expect(root.outputs[0].kind === 'angle' && root.outputs[0].value.cosSquared).toEqual(parseExact('2/3'));
    const claimFor = (ref: (typeof root.premises)[number]) => found.store[ref.app].outputs[ref.output];
    expect(root.premises.map(claimFor).some((claim) => claim.kind === 'parallel-directions')).toBe(true);
    const height = root.premises.find((ref) => claimFor(ref).kind === 'distance-sq')!;
    const distance = found.store[height.app];
    expect(distance.rule).toBe('distance.from-volume');
    const volume = distance.premises.find((ref) => claimFor(ref).kind === 'tetra-volume-sq')!;
    expect(['volume.base-height', 'volume.trirectangular']).toContain(found.store[volume.app].rule);
    expect(factKey(claimFor(volume))).toBe(
      factKey({ kind: 'tetra-volume-sq', tetra: [carried.far, 'B', 'D', 'C1'], value: parseExact('1296') }),
    );
    const area = distance.premises.find((ref) => claimFor(ref).kind === 'triangle-area-sq')!;
    // The area may use the equilateral formula directly or derive it from the square faces.
    expect(['area.equilateral', 'area.square-face-diagonals']).toContain(found.store[area.app].rule);
    expect(factKey(claimFor(area))).toBe(factKey({ kind: 'triangle-area-sq', triangle: ['B', 'D', 'C1'], value: parseExact('972') }));
    for (const app of [root, distance, found.store[volume.app], found.store[area.app]]) {
      const rule = rules.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((ref) => found.store[ref.app].outputs[ref.output]);
      premises.forEach((_claim, omitted) =>
        expect(
          rule.check(
            found.snapshot,
            app.binding,
            premises.filter((_claim, i) => i !== omitted),
          ),
        ).toBeNull(),
      );
      const archive = { ...found.store };
      delete archive[app.id];
      expect(
        replay(found.snapshot, found.candidate, archive, rules, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: angleMethodPolicy(found.snapshot, task.question, 'volume'),
        }).ok,
      ).toBe(false);
    }
  });
  it('reads the oblique cube angle directly in the perpendicular section through the base centre', () => {
    const found = proveNative(input('cube', { a: '6' }, ['A', 'A1'], ['B', 'D', 'C1']));
    expect(found.root.outputs[0].kind === 'angle' && found.root.outputs[0].value.cosSquared).toEqual(parseExact('2/3'));
    const binding = found.root.binding;
    expect(binding).toMatchObject({
      kind: 'angle.line-plane-section',
      at: 'C1',
      far: 'C',
    });
    if (binding.kind !== 'angle.line-plane-section') throw Error(binding.kind);
    expect(found.proof.applications.flatMap(({ introduces }) => introduces)).toEqual([binding.along]);
    const rendered = found.finalized as Finalized<ReturnType<typeof renderAngleSolution>>;
    const lines = rendered.solution.steps.flatMap((step) => step.lines);
    expect(lines.some((line) => line.includes('=\\angle CC_{1}O') || line.includes('=\\angle OC_{1}C'))).toBe(true);
    expect(lines.some((line) => line.includes('\\dfrac{CO}{CC_{1}}'))).toBe(true);
    expect(rendered.solution.steps.at(-1)?.note).toContain('Прямые AA₁ и C₁C имеют общее направление.');
    expect(found.proof.applications.every(({ rule }) => !rule.startsWith('distance.'))).toBe(true);
    expect(rendered.solution.steps.length).toBeLessThan(5);
  });
  it('checks the same section with a changed height and renamed and reordered vertices', () => {
    const scene = templateScene('box', { a: '6', b: '6', c: '3' });
    const renamed = new Map(scene.points.map((point, i) => [point.id, `vertex-${7 - i}`]));
    scene.points.forEach((point, i) => {
      point.id = renamed.get(point.id)!;
      point.name = `Teacher${i}`;
    });
    scene.points.reverse();
    const line = [renamed.get('A1')!, renamed.get('A')!] as const;
    const triple = [renamed.get('C1')!, renamed.get('D')!, renamed.get('B')!] as const;
    const plane = planeId(triple);
    const base = createFigureSnapshot(scene, [...line, ...triple], { [plane]: { triple } }, {})!;
    const found = proveNative({ base, question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line, plane } }, context });
    expect(found.root.outputs[0].kind === 'angle' && found.root.outputs[0].value.cosSquared).toEqual(parseExact('1/3'));
    expect(found.root.binding).toMatchObject({ kind: 'angle.line-plane-section', at: renamed.get('C1'), far: renamed.get('C') });
  });
  it('uses measured unequal face diagonals and Heron under the original public volume context', () => {
    const task = input('box', { a: '2', b: '3', c: '5' }, ['A', 'A1'], ['B', 'D', 'C1']);
    const found = proveNative({ ...task, context: { ...context, method: 'volume' } });
    expect(found.root.outputs[0].kind === 'angle' && found.root.outputs[0].value.cosSquared).toEqual(parseExact('325/361'));
    expect(found.proof.applications.some((app) => app.rule === 'area.heron')).toBe(true);
    expect(found.proof.applications.some((app) => app.rule === 'area.equilateral')).toBe(false);
  });
  it('proves a carried zero through an in-plane native edge and refuses the public volume route', () => {
    const task = input('box', { a: '2', b: '3', c: '5' }, ['A1', 'B1'], ['A', 'B', 'C']);
    const found = proveNative(task);
    expect(found.root.outputs[0].kind === 'angle' && found.root.outputs[0].value.cosSquared).toEqual(parseExact('1'));
    // A1B1 is parallel to the edge AB of the plane, so its direction lies in the plane and the angle is zero: two rules and objective
    // 4. The route through the zero distance of an in-plane point is longer, and either is a carried zero.
    expect(found.proof.applications.some((app) => app.rule === 'angle.line-plane-parallel' || app.rule === 'distance.zero')).toBe(true);
    const ready = prepared(task, 'volume');
    if (ready.status !== 'ready') throw Error(ready.status);
    expect(solvePreparedAngle(ready, { rules }).status).toBe('unsupported-method');
  });
  it('replays axis permutations, reflected carriers, reversal and renamed native roles', () => {
    const cases: readonly [LineRef, Triple][] = [
      [
        ['A', 'A1'],
        ['C1', 'D', 'B'],
      ],
      [
        ['B', 'A'],
        ['A1', 'D', 'C1'],
      ],
      [
        ['D', 'A'],
        ['B', 'A1', 'C1'],
      ],
      [
        ['B1', 'B'],
        ['A', 'C', 'D1'],
      ],
      [
        ['D', 'D1'],
        ['C', 'A', 'B1'],
      ],
      [
        ['A1', 'A'],
        ['B1', 'D1', 'C'],
      ],
    ];
    for (const [at, [carrier, triple]] of cases.entries()) {
      const scene = templateScene('box', at === 2 ? { a: '1/7', b: 'sqrt(2)', c: '9' } : { a: '2', b: '3', c: '5' });
      const renamed = new Map(scene.points.map((point, i) => [point.id, `vertex-${7 - i}`]));
      scene.points.forEach((point, i) => {
        point.id = renamed.get(point.id)!;
        point.name = `Teacher${i}`;
      });
      scene.points.reverse();
      const selected = carrier.map((id) => renamed.get(id)!) as unknown as LineRef,
        target = triple.map((id) => renamed.get(id)!) as unknown as Triple,
        plane = planeId(target),
        base = createFigureSnapshot(scene, [...selected, ...target], { [plane]: { triple: target } }, {})!;
      const task: LinePlaneSource = {
        base,
        question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line: selected, plane } },
        context: { ...context, method: at % 2 ? 'volume' : 'synthetic' },
      };
      const found = proveNative(task);
      expect(targetKey(found.root.outputs[0].kind === 'angle' ? found.root.outputs[0].target : task.question.target)).toBe(
        targetKey(task.question.target),
      );
    }
  });
  it('does not use a coordinate alias as an original source witness', () => {
    const task = input('box', { a: '2', b: '3', c: '5' }, ['A', 'A1'], ['B', 'D', 'C1']);
    const scene = structuredClone(task.base.admission!.scene);
    scene.points.push({ id: 'X', name: 'X', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    const base = createFigureSnapshot(scene, ['X', 'A1', 'B', 'D', 'C1'], task.base.planes, {})!;
    expect(
      prepared(
        {
          ...task,
          base,
          question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line: ['X', 'A1'], plane: planeId(['B', 'D', 'C1']) } },
        },
        'geometry',
      ).status,
    ).toBe('outside-framework');
  });
});
