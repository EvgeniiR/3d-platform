/** Typed trace defaults and saved coordinate routes retain independent mathematical arguments. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../test/scenes';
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
  it('keeps the default replayed school proof without running the legacy construction', () => {
    const legacy = vi.spyOn(traces, 'traceConstruction');
    const continuation = vi.spyOn(traces, 'solveTraces');
    const outcome = schoolTraceMeasurement('section', input());
    if (!outcome?.ok) throw Error(outcome ? outcome.error : 'Expected admitted school trace proof');
    expect(outcome.solution.argument).toBe('school');
    expect(outcome.finish).toBe('semantic-proof');
    expect(legacy).not.toHaveBeenCalled();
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
});
