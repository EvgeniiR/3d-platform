import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { sourceAdmit } from '../rules/pilotSources';
import { definitionNativeRectangle } from '../rules/nativeSolidProperties';
import { sectionAreaRectangle } from '../rules/sectionAreas';
import { areaNativeCongruentFaces, solidSurfaceSum } from '../rules/solidMeasures';
import { FIGURE_AUTHORITY, createFigureSnapshot } from '../rules/figureSources';
import { figureFaces, figureVertices } from './sectionTruth';
import { application, candidate, ref } from './core.testSupport';
import { replay } from './replay';
import { renderSolidSolution } from '../solids/templates';
import { createSolidRenderPolicy } from '../solids/renderPolicy';
import { finalizePresentation } from './presentationFinalize';
import { checkSemanticExplanation } from './semanticExplanation';
import { stableKey } from './identity';
import { solveInverseVolume } from '../inverseVolume/solve';
import { preparePerpendicular } from '../perpendicular/prepare';
import { solvePreparedPerpendicular } from '../perpendicular/solve';
import { PERPENDICULAR_RULES } from '../perpendicular/registry';
import { inverseVolumeFixture } from '../solids/inverseVolume.testSupport';
import { solvePartVolume } from '../parts/solve';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import type { Application, EvidenceRef, RuleBinding, RuleSpec, Square } from './types';

afterEach(() => setAppLocale('ru'));

it('keeps intrinsic inradius and apothem symbols distinct from displayed and inactive teacher names', () => {
  let { scene } = inverseVolumeFixture(4);
  scene.points.find((point) => point.id === 'A')!.name = 'ρ';
  scene.points.find((point) => point.id === 'B')!.name = 'ℓ';
  scene.points.push(
    { id: 'unused-rho', name: 'ρ1', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
    { id: 'unused-ell', name: 'ℓ1', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '2/3' } },
  );
  const body = ['S', 'A', 'B', 'C', 'D'];
  scene = withPolyhedron(scene, body);
  const result = solvePartVolume('solid-volume', { scene, slots: {}, method: 'synthetic', targetSlots: { body: polyhedronId(body) } });
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.derivation.gaps).toEqual([]);
  const rows = result.solution.steps.flatMap((step) => step.lines).join('\n');
  expect(rows).toContain('\\rho_{2}^{2}');
  expect(rows).toContain('\\ell_{2}^{2}');
});

it.each([
  { slots: { line: ['A', 'C'], plane: ['S', 'D', 'B'] }, ceiling: 4 },
  { slots: { line: ['B', 'D'], plane: ['C', 'S', 'A'] }, ceiling: 4 },
])('keeps a renamed square-pyramid normal argument within its checked paragraph envelope: $slots', ({ slots, ceiling }) => {
  const scene = templateScene('pyramid', { n: '4', a: '1/3', h: '1/5' });
  scene.points.reverse();
  scene.points.forEach((point) => (point.name = `Teacher${point.id}LongName`));
  const task = preparePerpendicular('prove-line-plane-perpendicular', {
    ...assembleSolveInput({ scene, slots }),
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.status);
  const result = solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES });
  if (result.status !== 'proved') throw Error(stableKey(result));
  expect(
    result.solution.steps.length,
    JSON.stringify(
      result.solution.steps.map((step) => ({
        lines: step.lines,
        note: step.note,
      })),
    ),
  ).toBeLessThanOrEqual(ceiling);
});

function surface(scale: string) {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: scale }), [], {}, {})!;
  const applications: Application[] = [];
  const add = (rule: RuleSpec, binding: RuleBinding, ports: readonly EvidenceRef[] = []) => {
    const checked = rule.check(
      snapshot,
      binding,
      ports.map((port) => applications.find((app) => app.id === port.app)!.outputs[port.output]),
    );
    if (!checked) throw Error(`Original checker refused ${binding.kind}`);
    const app = application(snapshot, binding, ports, checked.outputs, checked.introduces);
    applications.push(app);
    return app;
  };
  const givens = Object.keys(snapshot.sources).map((source) => add(sourceAdmit, { kind: 'source.admit', source }));
  const length = (a: string, b: string) => {
    for (const app of givens)
      for (let output = 0; output < app.outputs.length; output++) {
        const claim = app.outputs[output];
        if (claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b)) return ref(app, output);
      }
    throw Error('Missing original native edge');
  };
  const cycle: Square = ['B', 'A', 'D', 'C'];
  const rectangle = add(definitionNativeRectangle, { kind: 'definition.native-rectangle', cycle });
  const base = add(sectionAreaRectangle, { kind: 'section.area-rectangle', cycle }, [ref(rectangle), length('A', 'B'), length('A', 'D')]);
  const faces = figureFaces(snapshot.figure!);
  const transferred = add(areaNativeCongruentFaces, { kind: 'area.native-congruent-faces', representative: cycle, faces }, [
    ref(base),
    length('A', 'B'),
    length('A', 'D'),
    length('A', 'A1'),
  ]);
  add(solidSurfaceSum, { kind: 'solid.surface-sum', vertices: figureVertices(snapshot.figure!), faces }, [
    ref(base),
    ...transferred.outputs.map((_, output) => ref(transferred, output)),
  ]);
  const rules = [sourceAdmit, definitionNativeRectangle, sectionAreaRectangle, areaNativeCongruentFaces, solidSurfaceSum];
  const reachable = new Set<string>();
  const visit = (app: Application) => {
    if (reachable.has(app.id)) return;
    reachable.add(app.id);
    app.premises.forEach((port) => visit(applications.find((producer) => producer.id === port.app)!));
  };
  visit(applications.at(-1)!);
  const built = candidate(applications.filter((app) => reachable.has(app.id)));
  const checked = replay(snapshot, built.candidate, built.store, rules, {}, FIGURE_AUTHORITY, {
    context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
  });
  if (!checked.ok) throw Error(checked.error);
  const printed = finalizePresentation(
    renderSolidSolution(
      snapshot,
      checked.proof,
      rules,
      { kind: 'solid-surface-area', target: 'figure', vertices: figureVertices(snapshot.figure!) },
      createSolidRenderPolicy([snapshot]),
    ),
    checked.proof,
    snapshot,
  );
  return { snapshot, proof: checked.proof, printed };
}

it.each(['1/3', '2', 'sqrt(2)'])(
  'publishes the original exterior-face sum through exact checked semantic operands at scale %s',
  (scale) => {
    const { snapshot, proof, printed } = surface(scale);
    expect(printed.derivation.semantics.contract).toBe('semantic-explanation-v1');
    expect(printed.derivation.gaps).toEqual([]);
    expect(
      printed.rendered.semanticExplanation!.nodes.flatMap((node) => node.inferences).find((inference) => inference.surfaceSum)?.surfaceSum
        ?.operands,
    ).toHaveLength(6);
    const modified = structuredClone(printed.rendered.semanticExplanation!);
    const sum = modified.nodes.flatMap((node) => node.inferences).find((inference) => inference.surfaceSum)!.surfaceSum!;
    Object.assign(sum.operands[0], { evidence: sum.operands[1].evidence });
    expect(() => checkSemanticExplanation(snapshot, proof, modified)).toThrow(/surface-area operands/);
  },
);

it.each([
  ['cube', { volumeUnknown: 'a', volume: '27' }, ['A', 'B']],
  ['tetrahedron', { volumeUnknown: 'a', volume: '2*sqrt(2)/3' }, ['C', 'D']],
  ['box', { volumeUnknown: 'c', a: '2', b: '3', volume: '30' }, ['C', 'C1']],
] as const)('publishes inverse %s dimensions with original source ports and exact radical operations', (kind, params, segment) => {
  const scene = templateScene(kind, { ...params });
  const result = solveInverseVolume({ ...assembleSolveInput({ scene, slots: { segment: [...segment] } }), method: 'synthetic' });
  expect(result.status, 'error' in result ? String(result.error) : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.derivation.semantics.contract).toBe('semantic-explanation-v1');
  expect(result.derivation.gaps).toEqual([]);
  const explanation = result.rendered.semanticExplanation!;
  expect(explanation.expressions.some((expression) => expression.kind === 'operation')).toBe(true);
  const changed = structuredClone(explanation);
  const operation = changed.expressions.find((expression) => expression.kind === 'operation')!;
  Object.assign(operation, { value: parseExact('999') });
  expect(() => checkSemanticExplanation(result.snapshot, result.proof, changed)).toThrow(/arithmetic operation/);
});
