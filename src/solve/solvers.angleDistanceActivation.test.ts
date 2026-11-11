import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE } from '../math/dimension';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import * as anglePreparation from './angles/prepare';
import * as angles from './angles/solve';
import * as linePreparation from './pointLine/prepare';
import * as pointLine from './pointLine/solve';
import * as pointPlane from './pointPlane/solve';
import * as coordinate from './coordinate';
import * as lettering from './cueLabels';
import * as views from './stepViews';
import * as questions from './question';
import * as dimensions from './dimensions';
import { solve, solveAmong } from './solvers';
import { expectMeasurementStepsEqual } from './measurementSteps.testSupport';
import { callsForMethod } from './refusalProbe.testSupport';
import type { SearchStats } from './claim/types';
import { VOLUME_IDEA_ID } from './templates/volumeIntro';
import type { SolutionMethod, SolveInput } from './types';

const activation = vi.hoisted(() => ({ angles: false, pointLine: false, productionAngles: false, productionPointLine: false }));
vi.mock('./angles/registry', async (original) => {
  const actual = await original<typeof import('./angles/registry')>();
  activation.productionAngles = actual.ANGLE_ACTIVATION_ENABLED;
  return {
    ...actual,
    get ANGLE_ACTIVATION_ENABLED() {
      return activation.angles;
    },
  };
});
vi.mock('./pointLine/registry', async (original) => {
  const actual = await original<typeof import('./pointLine/registry')>();
  activation.productionPointLine = actual.POINT_LINE_ACTIVATION_ENABLED;
  return {
    ...actual,
    get POINT_LINE_ACTIVATION_ENABLED() {
      return activation.pointLine;
    },
  };
});

const cases = [
  ['cube-midpoint-angle', 'synthetic'],
  ['school-box-diagonal-base', 'synthetic'],
  ['cube-line-plane', 'volume'],
  ['cube-planes-angle', 'synthetic'],
  ['cube-dihedral-abc1', 'synthetic'],
  ['school-box-altitude-space-triangle', 'synthetic'],
] as const;
function fixture(id: string, method: SolutionMethod = 'synthetic') {
  const task = LIBRARY.find((entry) => entry.id === id)!;
  const loaded = libraryInput(task);
  return { kind: task.kind, input: { ...loaded.input, slots: { ...loaded.input.slots }, method } satisfies SolveInput };
}
const stats: SearchStats = {
  proposals: 0,
  combinations: 0,
  expansions: 0,
  goals: 0,
  applications: 0,
  facts: 0,
  discarded: 0,
  pruned: [],
  caps: [],
};
function boundedFailure(reason: 'budget' | 'pruned' | 'closure-exhausted') {
  return { status: 'not-found' as const, reason, stats, attempts: [] };
}
function adapters() {
  return {
    anglePrepare: vi.spyOn(anglePreparation, 'prepareAngle'),
    linePrepare: vi.spyOn(linePreparation, 'preparePointLine'),
    angleSearch: vi.spyOn(angles, 'solvePreparedAngle'),
    lineSearch: vi.spyOn(pointLine, 'solvePreparedPointLine'),
    coordinate: vi.spyOn(coordinate, 'solveCoordinate'),
  };
}
beforeEach(() => {
  activation.angles = true;
  activation.pointLine = true;
});
afterEach(() => {
  activation.angles = activation.productionAngles;
  activation.pointLine = activation.productionPointLine;
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('angle and point-line admission boundary', () => {
  it('enables both production gates while retaining admitted failure ownership', () => {
    expect(activation.productionAngles).toBe(true);
    expect(activation.productionPointLine).toBe(true);
    activation.angles = activation.productionAngles;
    activation.pointLine = activation.productionPointLine;
    const spies = adapters();
    spies.angleSearch.mockReturnValue(boundedFailure('budget'));
    spies.lineSearch.mockReturnValue(boundedFailure('budget'));
    for (const id of ['cube-midpoint-angle', 'school-box-altitude-space-triangle']) {
      const { kind, input } = fixture(id);
      expect(solve(kind, input).ok).toBe(false);
    }
    // A refusal also probes the other methods for its advice; only the calls made for the refused method count.
    expect(callsForMethod(spies.anglePrepare, 'synthetic')).toHaveLength(1);
    expect(callsForMethod(spies.linePrepare, 'synthetic')).toHaveLength(1);
    expect(callsForMethod(spies.angleSearch, 'synthetic')).toHaveLength(1);
    expect(callsForMethod(spies.lineSearch, 'synthetic')).toHaveLength(1);
    expect(callsForMethod(spies.coordinate, 'synthetic')).toHaveLength(0);
  });

  it.each(cases)('prepares once and never rescues an admitted %s %s search failure', (id, method) => {
    const { kind, input } = fixture(id, method);
    const spies = adapters();
    spies.angleSearch.mockReturnValue(boundedFailure('budget'));
    spies.lineSearch.mockReturnValue(boundedFailure('budget'));
    const result = solve(kind, input);
    expect(result.ok).toBe(false);
    if (result.ok) throw Error('An admitted bounded failure must refuse');
    expect(result.error).toContain(kind === 'distance-point-line' ? 'доказательство для расстояния' : 'доказательство для угла');
    expect(result.error).not.toMatch(/Поиск|бюджет|budget|prun/i);
    const prepare = kind === 'distance-point-line' ? spies.linePrepare : spies.anglePrepare;
    const search = kind === 'distance-point-line' ? spies.lineSearch : spies.angleSearch;
    const preparations = callsForMethod(prepare, method);
    expect(preparations).toHaveLength(1);
    const prepared = preparations[0].result;
    expect(prepared.status).toBe('ready');
    expect(prepared.context).toEqual({ chapter: input.chapter, method, allowBeyondSyllabus: false });
    const searches = callsForMethod(search, method);
    expect(searches).toHaveLength(1);
    expect(searches[0].args[0]).toBe(prepared);
    expect(solve(kind, { ...input })).toEqual(result);
    expect(callsForMethod(search, method)).toHaveLength(1);
    expect(callsForMethod(spies.coordinate, method)).toHaveLength(0);
  });

  it.each(['budget', 'pruned', 'closure-exhausted'] as const)('keeps %s details out of both mathematical refusals', (reason) => {
    const spies = adapters();
    spies.angleSearch.mockReturnValue(boundedFailure(reason));
    spies.lineSearch.mockReturnValue(boundedFailure(reason));
    for (const id of ['cube-midpoint-angle', 'school-box-altitude-space-triangle']) {
      const { kind, input } = fixture(id);
      const result = solve(kind, input);
      expect(result.ok).toBe(false);
      if (result.ok) throw Error('A missing proof must refuse');
      expect(result.error).toContain('полное школьное доказательство');
      expect(result).not.toHaveProperty('diagnostics');
    }
  });

  it.each(cases)('preserves the explicit outside-framework boundary for %s %s', (id, method) => {
    const { kind, input } = fixture(id, method);
    const spies = adapters();
    spies.anglePrepare.mockReturnValue({ status: 'outside-framework', reason: 'configuration' });
    spies.linePrepare.mockReturnValue({ status: 'outside-framework', reason: 'configuration' });
    const outcome = solve(kind, input);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) throw Error('A missing framework capability must refuse');
    expect(outcome.error).toContain(
      method === 'volume'
        ? 'независимо от искомой высоты'
        : kind === 'distance-point-line'
          ? 'построить перпендикуляр'
          : 'углу в обоснованном треугольнике',
    );
    expect(callsForMethod(spies.coordinate, method)).toHaveLength(0);
    expect(spies.angleSearch).not.toHaveBeenCalled();
    expect(spies.lineSearch).not.toHaveBeenCalled();
  });

  it('uses explicit ad-hoc curriculum context without enabling beyond-syllabus rules', () => {
    const spies = adapters();
    spies.angleSearch.mockReturnValue(boundedFailure('budget'));
    spies.lineSearch.mockReturnValue(boundedFailure('budget'));
    for (const id of ['cube-midpoint-angle', 'school-box-altitude-space-triangle']) {
      const { kind, input } = fixture(id);
      expect(solve(kind, { ...input, chapter: undefined }).ok).toBe(false);
    }
    for (const prepare of [spies.anglePrepare, spies.linePrepare]) {
      const prepared = prepare.mock.results[0].value;
      expect(prepared.status).toBe('ready');
      expect(prepared.context).toEqual({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    }
  });

  it('localizes mathematical refusals without exposing search reasons', () => {
    setAppLocale('en');
    const spies = adapters();
    spies.angleSearch.mockReturnValue(boundedFailure('pruned'));
    spies.lineSearch.mockReturnValue(boundedFailure('pruned'));
    for (const id of ['cube-midpoint-angle', 'school-box-altitude-space-triangle']) {
      const { kind, input } = fixture(id);
      const result = solve(kind, input);
      expect(result.ok).toBe(false);
      if (result.ok) throw Error('A missing proof must refuse');
      const sentence = result.error.split('. ')[0];
      expect(sentence).toContain(kind === 'distance-point-line' ? 'proof for the distance' : 'proof for the angle');
      expect(sentence).not.toMatch(/[А-Яа-яЁё]|search|budget|prun/);
    }
  });

  it('refuses both disabled slices without preparing sources', () => {
    activation.angles = false;
    activation.pointLine = false;
    const spies = adapters();
    for (const [id, method] of cases) {
      const { kind, input } = fixture(id, method);
      expect(solve(kind, input).ok).toBe(false);
    }
    for (const method of ['synthetic', 'volume'] as const) expect(callsForMethod(spies.coordinate, method)).toHaveLength(0);
    expect(spies.anglePrepare).not.toHaveBeenCalled();
    expect(spies.linePrepare).not.toHaveBeenCalled();
  });

  it('refuses broken source definitions before search without legacy repair', () => {
    const spies = adapters();
    spies.anglePrepare.mockReturnValue({ status: 'invalid-input', reason: 'definitions' });
    spies.linePrepare.mockReturnValue({ status: 'invalid-input', reason: 'point-mismatch' });
    for (const id of ['cube-midpoint-angle', 'school-box-altitude-space-triangle']) {
      const { kind, input } = fixture(id);
      expect(solve(kind, input).ok).toBe(false);
    }
    expect(spies.angleSearch).not.toHaveBeenCalled();
    expect(spies.lineSearch).not.toHaveBeenCalled();
  });

  it('never treats an outside-framework result after admission as permission to retry legacy', () => {
    const spies = adapters();
    spies.angleSearch.mockReturnValue({ status: 'outside-framework', reason: 'method' });
    spies.lineSearch.mockReturnValue({ status: 'outside-framework', reason: 'method' });
    for (const id of ['cube-midpoint-angle', 'school-box-altitude-space-triangle']) {
      const { kind, input } = fixture(id);
      expect(solve(kind, input).ok).toBe(false);
    }
  });

  it('keeps field, scope and incidence decisions before semantic preparation', () => {
    const spies = adapters();
    const angle = fixture('school-box-diagonal-base');
    expect(solve(angle.kind, { ...angle.input, slots: { ...angle.input.slots, line: [] } }).ok).toBe(false);
    const line = fixture('school-box-altitude-space-triangle');
    expect(solveAmong(line.kind, { ...line.input, method: 'volume' }, ['coordinate']).ok).toBe(false);
    const angleZero = solve(angle.kind, { ...angle.input, slots: { ...angle.input.slots, line: angle.input.slots.plane.slice(0, 2) } });
    const lineZero = solve(line.kind, { ...line.input, slots: { ...line.input.slots, point: [line.input.slots.line[0]] } });
    expect(angleZero.ok).toBe(true);
    expect(lineZero.ok && lineZero.solution.answerTex).toBe('d = 0');
    expect(angleZero).not.toHaveProperty('diagnostics');
    expect(lineZero).not.toHaveProperty('diagnostics');
    expect(spies.anglePrepare).not.toHaveBeenCalled();
    expect(spies.linePrepare).not.toHaveBeenCalled();
  });

  it.each(['school-box-diagonal-base', 'school-pyramid4-edge-base'])(
    'refuses the volume method for %s, whose derived distance is a perpendicular the figure gives',
    (id) => {
      const { kind, input } = fixture(id, 'volume');
      const result = solve(kind, input);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain('Чтобы вычислить объём, нужна высота');
      // The answer is still available by the method that does not derive the given.
      expect(solve(kind, { ...input, method: 'synthetic' }).ok).toBe(true);
    },
  );

  it('leaves coordinate explanations outside the semantic dispatch', () => {
    const spies = adapters();
    for (const id of ['cube-midpoint-angle', 'school-box-altitude-space-triangle']) {
      const { kind, input } = fixture(id, 'coordinate');
      expect(solve(kind, input).ok).toBe(true);
    }
    expect(spies.coordinate).toHaveBeenCalledTimes(2);
    expect(spies.anglePrepare).not.toHaveBeenCalled();
    expect(spies.linePrepare).not.toHaveBeenCalled();
  });
});

describe('real angle and point-line semantic finishing', () => {
  it.each(cases)('preserves the checked proof and semantic steps through one global finish for %s %s', (id, method) => {
    const { kind, input } = fixture(id, method);
    const spies = adapters();
    const letter = vi.spyOn(lettering, 'letterBuiltPoints');
    const view = vi.spyOn(views, 'withStepViews');
    const question = vi.spyOn(questions, 'solutionQuestion');
    const scale = vi.spyOn(dimensions, 'applyMeasureScale');
    const result = solve(kind, { ...input, scale: SYMBOL_SCALE });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) throw Error(result.error);
    const search = kind === 'distance-point-line' ? spies.lineSearch : spies.angleSearch;
    expect(search).toHaveBeenCalledTimes(1);
    const raw: angles.AngleOutcome | pointLine.PointLineOutcome = search.mock.results[0].value;
    expect(raw.status).toBe('proved');
    if (raw.status !== 'proved') throw Error(raw.status);
    expect(result.diagnostics?.proof).toBe(raw.proof);
    expect(result.diagnostics?.blocks).toBe(raw.rendered.diagnostics);
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected school proof diagnostics');
    expect(result.diagnostics.proof.context).toEqual({ chapter: input.chapter, method, allowBeyondSyllabus: false });
    const checked = new Set(raw.proof.applications.map((app) => app.id));
    expect(
      Object.values(raw.rendered.diagnostics)
        .flat()
        .every((app) => checked.has(app)),
    ).toBe(true);
    // The idea of the volume method stands behind no block of the plan.
    const semanticSteps = result.solution.steps.filter((step) => raw.rendered.diagnostics[step.id] || step.id === VOLUME_IDEA_ID);
    expectMeasurementStepsEqual(
      semanticSteps.map(({ id, defines, dependsOn, cues }) => ({ id, defines, dependsOn, cues })),
      SYMBOL_SCALE,
      raw.solution.steps.map(({ id, defines, dependsOn, cues }) => ({ id, defines, dependsOn, cues })),
      'raw',
    );
    expect(view).toHaveBeenCalledTimes(1);
    expect(question).toHaveBeenCalledTimes(1);
    expect(scale).toHaveBeenCalledTimes(1);
    expect(result.solution.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
    expect(result.solution.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(kind === 'distance-point-line' ? 1 : 0);
    expect(result.diagnostics!.blocks).not.toHaveProperty('scale-normalization');
    expect(result).not.toHaveProperty('finish');
    expect(spies.coordinate).not.toHaveBeenCalled();
    expect(letter).not.toHaveBeenCalled();
  });

  it('retains the active point-plane certificate shape through the shared proof helper', () => {
    const { kind, input } = fixture('school-pyramid4-centre-face-distance');
    const search = vi.spyOn(pointPlane, 'solvePreparedPointPlane');
    const result = solve(kind, input);
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    const raw = search.mock.results[0].value;
    expect(raw.status).toBe('proved');
    if (raw.status !== 'proved') throw Error(raw.status);
    expect(result.diagnostics?.proof).toBe(raw.checkedProof);
    expect(result.diagnostics?.blocks).toBe(raw.rendered.diagnostics);
  });
});
