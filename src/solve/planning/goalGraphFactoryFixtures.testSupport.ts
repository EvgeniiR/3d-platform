/** Fixed trace inputs captured before extracting the original eager factory loops. */
import { SYMBOL_SCALE } from '../../math/dimension';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { world } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { polygonFans } from '../claim/polygonFans';
import { polygonChordPartitions } from '../claim/polygonPartitions';
import type { BackwardObligation, ClaimPattern } from '../claim/types';
import { pythagorasBackward, triangleAreaBackward } from '../rules/backwardMetric';
import { incidenceLineInPlane } from '../rules/pilotIncidence';
import { canonicalFaces } from '../solveInputFaces';
import type { SolveInput } from '../types';
import type { SectionAreaGoalGraphRequest } from '../sections/areaGoalGraph';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { prepareSectionSource } from '../sections/prepare';
import { SECTION_RULES } from '../sections/registry';
import { sourceTraceSectionBoundaries } from '../sections/sourceTraceSectionStrategies';
import { freezeConstructorCatalogue } from './constructorCatalogue';

export interface FactoryTraceCase {
  readonly id: string;
  run(spend: () => boolean): Iterable<unknown>;
}
export type TraceTopology = (
  request: SectionAreaGoalGraphRequest,
  goal: ClaimPattern,
  spend: () => boolean,
) => Iterable<BackwardObligation>;
function sectionRequest(input: SolveInput, expansionDepth: number): SectionAreaGoalGraphRequest {
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error('Expected original admitted section');
  const construction = sourceTraceSectionBoundaries(
    { base: source.base, context: source.context, question: source.question },
    { maxPlans: 1 },
  ).plans[0];
  if (!construction) throw Error('Expected original native construction');
  const catalogue = freezeConstructorCatalogue(source.base, construction.auxiliaries, construction.goalCorners);
  if (!catalogue.ok) throw Error(catalogue.reason);
  const { id: _, ...data } = source.base;
  const snapshot = freezeSnapshot({
    ...data,
    points: { ...data.points, ...construction.auxiliaries },
    planes: { ...construction.planes, ...data.planes },
    section: { ...source.question, goalCorners: construction.goalCorners },
    constructors: catalogue.catalogue,
  });
  return {
    snapshot,
    context: source.context,
    cycle: construction.cycle,
    construction: construction.demands,
    publisher: {
      id: 'section-area-goal-graph-v1',
      goalPolicy: sectionGoalPolicy(snapshot, source.context).id,
      presentation: 'section-current-profile',
      requiredChapters: [],
    },
    registry: SECTION_RULES,
    expansionDepth,
    limits: { work: 10000, goals: 512, alternatives: 1024 },
  };
}
export function factoryTraceCases(topology: TraceTopology): readonly FactoryTraceCase[] {
  const { id: _, ...base } = world();
  const snapshot = freezeSnapshot({
    ...base,
    points: { ...base.points, F: { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'C', line: ['A', 'B'] } } },
  });
  const points = ['A', 'B', 'C', 'D', 'F'];
  const square = ['A', 'B', 'C', 'D'];
  const result: FactoryTraceCase[] = [
    { id: 'fans-square', run: (spend) => polygonFans(square, spend) },
    { id: 'fans-triangle', run: (spend) => polygonFans(['A', 'B', 'C'], spend) },
    { id: 'fans-invalid', run: (spend) => polygonFans(['A', 'A', 'C'], spend) },
    { id: 'chords-square', run: (spend) => polygonChordPartitions(square, spend) },
    { id: 'chords-pentagon', run: (spend) => polygonChordPartitions([...square, 'F'], spend) },
  ];
  for (const kind of ['metric.pythagoras', 'metric.pythagoras-leg'] as const) {
    const backward = pythagorasBackward(kind);
    result.push({ id: kind, run: (spend) => backward({ snapshot, points, goal: { kind: 'length-sq', segment: ['A', 'B'] }, spend }) });
  }
  for (const kind of ['area.right-triangle', 'area.base-altitude', 'area.equilateral', 'area.heron'] as const) {
    const backward = triangleAreaBackward(kind);
    result.push({
      id: kind,
      run: (spend) => backward({ snapshot, points, goal: { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'] }, spend }),
    });
  }
  result.push({
    id: 'incidence.line-in-plane',
    run: (spend) =>
      incidenceLineInPlane.backward!({ snapshot, points, goal: { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' }, spend }),
  });
  const library = LIBRARY.find((task) => task.id === 'school-box-diagonal-section')!;
  const loaded = loadLibraryTask(library);
  if (!loaded.ok) throw Error(loaded.error);
  const diagonal = canonicalFaces({
    ...assembleSolveInput({
      scene: loaded.loaded.scene,
      taskKind: library.kind,
      slots: loaded.loaded.slots,
      statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: library.id } },
    }),
    method: 'synthetic',
  });
  const triangle = {
    ...assembleSolveInput({
      scene: templateScene('box', { a: '3', b: '4', c: '12' }),
      taskKind: 'section',
      slots: { target: ['figure'], plane: ['B', 'D', 'A1'] },
    }),
    method: 'synthetic' as const,
    scale: SYMBOL_SCALE,
  };
  for (const [id, input, depth] of [
    ['diagonal', diagonal, 5],
    ['triangle', triangle, 4],
  ] as const) {
    const request = sectionRequest(input, depth),
      cycle = request.cycle,
      plane = request.snapshot.section!.plane;
    const quad = cycle.length === 4 ? cycle : square;
    const goals: ClaimPattern[] = [
      { kind: 'section-area-sq', plane, cycle },
      { kind: 'polygon-area-sq', cycle },
      { kind: 'shape', cycle: quad, property: 'rectangle' },
      { kind: 'shape', cycle: quad, property: 'parallelogram' },
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] },
      { kind: 'in-plane', point: cycle[0], plane },
    ];
    const partition = [...polygonChordPartitions(cycle)][0];
    if (partition) goals.push({ kind: 'polygon-partition', ...partition });
    goals.forEach((goal, i) => result.push({ id: `topology-${id}-${i}-${goal.kind}`, run: (spend) => topology(request, goal, spend) }));
  }
  return result;
}
export function factoryTrace(item: FactoryTraceCase, allowance: number) {
  const trace: unknown[] = [];
  let calls = 0;
  for (const value of item.run(() => {
    const allowed = calls++ < allowance;
    trace.push({ kind: 'spend', allowed });
    return allowed;
  }))
    trace.push({ kind: 'value', value });
  return { calls, trace };
}
