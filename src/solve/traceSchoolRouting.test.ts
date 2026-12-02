/** Typed trace defaults and saved coordinate routes retain independent mathematical arguments. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../test/scenes';
import { addPoint } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { sectionInput } from './sections/prepare.testSupport';
import { schoolTraceMeasurement } from './traceSchoolMeasurement';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { routeKey, routeLabels } from './routes';
import * as traces from './traces';

const input = () => ({
  ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), taskKind: 'section', slots: { plane: ['B', 'D', 'A1'] } }),
  method: 'traces' as const,
});
afterEach(() => vi.restoreAllMocks());

describe('independent trace argument routing', () => {
  it('keeps the default replayed school proof without running the coordinate continuation', () => {
    const continuation = vi.spyOn(traces, 'solveTraces');
    const outcome = schoolTraceMeasurement('section', input());
    if (!outcome?.ok) throw Error(outcome ? outcome.error : 'Expected admitted school trace proof');
    expect(outcome.solution.argument).toBe('school');
    expect(outcome.finish).toBe('semantic-proof');
    expect(continuation).not.toHaveBeenCalled();
    expect(outcome.solution.route).toEqual({ kind: 'traces', sections: [] });
    expect(outcome.solution.routeLabel).toBe(routeLabels.tracesFaces());
    const definitions = outcome.solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
    expect(new Set(definitions).size).toBe(definitions.length);
  });

  it('preserves an explicitly saved legacy construction and identifies its coordinate continuation', () => {
    const original = { ...sectionInput('pyramid'), method: 'traces' as const };
    const construction = traces.traceConstruction(original);
    if (!construction.ok) throw Error(construction.error);
    const route = construction.routes.find((candidate) => candidate.code.kind === 'traces' && candidate.code.sections.length === 0);
    if (!route) throw Error('Fixture needs the legacy face trace construction');
    const direct = traces.solveTraces('section', { ...original, route: route.code }, measureTraceSection, proveTraceVertices);
    if (!direct.ok) throw Error(direct.error);
    const outcome = schoolTraceMeasurement('section', { ...original, route: route.code });
    if (!outcome?.ok) throw Error(outcome ? outcome.error : 'Expected admitted legacy route');
    expect(routeKey(outcome.solution.route!)).toBe(routeKey(route.code));
    expect(outcome.solution.argument).toBe('traces-coordinate');
    expect(outcome.solution.answerTex).toBe(direct.solution.answerTex);
    expect(outcome.diagnostics).toBeUndefined();
  });

  it('uses the trace ratios for direct projection when a school projection needs general metric tools', () => {
    let scene = templateScene('prism', { n: '3', a: '6', h: '5', origin: 'vertex' });
    scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '1' } }).scene;
    scene = addPoint(scene, { name: 'L', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }).scene;
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'ratio', a: 'C', b: 'C1', m: '2', n: '3' } }).scene;
    const source = { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['K', 'L', 'M'] } }), method: 'traces' as const };
    const result = schoolTraceMeasurement('section', source);
    if (!result?.ok) throw Error(result ? result.error : 'Expected a supported trace section');
    expect(result.solution.argument).toBe('traces-coordinate');
    expect(result.solution.answerTex?.split(' \\approx')[0]).toBe('S = \\dfrac{17\\sqrt{354}}{22}');
    const projection = result.solution.steps.find(({ id }) => id === 'traces-section-projected-area');
    expect(projection?.lines).toContain('\\pi(L)=A,\\quad \\pi(M)=C');
    expect(projection?.lines).toContain('S_{xy}=S_{ABC}-S_{BKP_{1}}=\\dfrac{17}{22}S_{ABC}');
    expect(result.solution.steps.filter(({ id }) => id.startsWith('traces-coordinate-'))).toHaveLength(0);
    expect(result.search?.schoolAttempts).toContainEqual(expect.objectContaining({ reason: 'direct-projection' }));
  });
});
