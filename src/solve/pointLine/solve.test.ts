import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { SYMBOL_SCALE } from '../../math/dimension';
import { radDiv, radEq, radSub, radSquare } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { setAppLocale } from '../../i18n/locale';
import { replay, searchLimits } from '../claim/replay';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import * as ordinary from '../claim/ordinaryFamily';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Application, Claim, SearchLimits } from '../claim/types';
import { NOTE_BUDGET, type SolveInput } from '../types';
import { preparePointLine } from './prepare';
import { POINT_LINE_RULES } from './registry';
import { pointLineGoalPolicy, solvePointLine, solvePreparedPointLine, type PointLineOutcome } from './solve';
import { POINT_LINE_RENDER_POLICY } from './renderPolicy';
import * as templates from './templates';

function input(point: string, line: string[] = ['B', 'C'], edge = '4'): SolveInput {
  return {
    ...assembleSolveInput({ scene: templateScene('cube', { a: edge }), slots: { point: [point], line } }),
    method: 'synthetic',
    scale: SYMBOL_SCALE,
  };
}
function proved(result: PointLineOutcome) {
  if (result.status !== 'proved')
    throw new Error(
      JSON.stringify({
        status: result.status,
        reason: 'reason' in result ? result.reason : undefined,
        error: 'error' in result ? result.error : undefined,
        stats: 'stats' in result ? result.stats : undefined,
      }),
    );
  return result;
}
function ready(value: SolveInput) {
  const task = preparePointLine(value);
  if (task.status !== 'ready') throw new Error(JSON.stringify(task));
  return task;
}
function squaredDistance(value: SolveInput) {
  const [a, b] = value.slots.line,
    displacement = vSub(value.slots.point[0].position, a.position),
    direction = vSub(b.position, a.position);
  return radSub(vDot(displacement, displacement), radDiv(radSquare(vDot(displacement, direction)), vDot(direction, direction))!);
}

describe('standalone point-line assembly', () => {
  let positive: ReturnType<typeof proved>, zero: ReturnType<typeof proved>;
  let diagnostics: ordinary.OrdinaryFamilyDiagnostics;
  beforeAll(() => {
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily');
    try {
      positive = proved(solvePointLine(input('A1'), { rules: POINT_LINE_RULES }));
      const checked = execute.mock.results[0];
      if (checked.type !== 'return') throw Error('The common executor did not return');
      diagnostics = checked.value.ordinary;
      zero = proved(solvePointLine(input('A', ['A', 'B']), { rules: POINT_LINE_RULES }));
    } finally {
      execute.mockRestore();
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
    setAppLocale('ru');
  });

  it('returns an independently replayable target certificate and unscaled, unviewed semantic output', () => {
    const task = ready(input('A1'));
    expect(radEq(positive.value, squaredDistance(input('A1')))).toBe(true);
    expect(positive.finish).toBe('semantic-proof');
    expect(positive.solution.method).toBe('synthetic');
    expect(positive.solution.answerTex).not.toContain('\\,a');
    expect(positive.solution.steps.every((step) => !step.view)).toBe(true);
    expect(positive.proofBlocks).toBe(positive.visibleSteps);
    const checked = replay(positive.snapshot, positive.candidate, positive.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: pointLineGoalPolicy(positive.snapshot, task.question),
    });
    expect(checked.ok).toBe(true);
    const root = positive.proof.applications.find((app) => app.id === positive.proof.root.app)!.outputs[positive.proof.root.output];
    expect(root).toMatchObject({ kind: 'distance-to-line-sq', point: 'A1', line: ['B', 'C'] });
    const seen = new Set<string>();
    for (const step of positive.solution.steps) {
      expect(step.title.trim()).toBeTruthy();
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      expect(step.cues.length).toBeGreaterThan(0);
      expect(step.lines.length).toBeLessThanOrEqual(9);
      expect(step.dependsOn!.every((id) => seen.has(id))).toBe(true);
      seen.add(step.id);
    }
  });

  it('keeps source authority mandatory for an incidence-only zero proof', () => {
    expect(zero.proof.applications.some((app) => app.rule === 'distance.to-line')).toBe(true);
    expect(zero.proof.applications.every((app) => !app.rule.startsWith('metric.'))).toBe(true);
    const source = structuredClone(zero.snapshot);
    source.admission!.scene.template!.params.a = '9';
    const tampered = freezeSnapshot(source);
    expect(FIGURE_AUTHORITY.validate(tampered)).toBe(false);
    // Rebind the actual incidence-only rules to this snapshot, so stale application IDs
    // cannot be the reason the independent admission boundary rejects the certificate.
    const mapped = new Map<string, Application>();
    for (const app of zero.proof.applications) {
      const premises = app.premises.map((premise) => ref(mapped.get(premise.app)!, premise.output));
      const claims = app.premises.map((premise) => mapped.get(premise.app)!.outputs[premise.output]);
      const rule = POINT_LINE_RULES.find((rule) => rule.id === app.rule)!;
      const checked = rule.check(tampered, app.binding, claims);
      expect(checked).not.toBeNull();
      mapped.set(app.id, application(tampered, app.binding, premises, checked!.outputs, checked!.introduces));
    }
    const rebound = candidate([...mapped.values()], mapped.get(zero.proof.root.app)!);
    const task = ready(input('A', ['A', 'B']));
    expect(
      replay(tampered, rebound.candidate, rebound.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
        goalPolicy: pointLineGoalPolicy(tampered, task.question),
      }).ok,
    ).toBe(false);
  });

  it('audits the semantic target identity, accepts line reversal and rejects another point or carrier', () => {
    const task = ready(input('A1')),
      snapshot = positive.snapshot,
      proof = positive.proof;
    expect(pointLineGoalPolicy(snapshot, task.question).accept(snapshot, proof)).toBe(true);
    expect(pointLineGoalPolicy(snapshot, { ...task.question, line: ['C', 'B'] }).accept(snapshot, proof)).toBe(true);
    expect(pointLineGoalPolicy(snapshot, { ...task.question, point: 'D1' }).accept(snapshot, proof)).toBe(false);
    expect(pointLineGoalPolicy(snapshot, { ...task.question, line: ['A', 'D'] }).accept(snapshot, proof)).toBe(false);
    const root = proof.applications.find((app) => app.id === proof.root.app)!;
    const output: Claim = { kind: 'distance-to-line-sq', point: 'D1', line: ['B', 'C'], value: positive.value };
    const forged = {
      ...proof,
      root: { ...proof.root, fact: factKey(output) },
      applications: proof.applications.map((app) =>
        app === root ? { ...app, outputs: app.outputs.map((claim, index) => (index === proof.root.output ? output : claim)) } : app,
      ),
    };
    expect(pointLineGoalPolicy(snapshot, task.question).accept(snapshot, forged)).toBe(false);
  });

  it('passes the same policy, explicit context, original authority and exact identity reader to the one executor', () => {
    const task = ready(input('A1'));
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily');
    solvePreparedPointLine(task, { rules: POINT_LINE_RULES });
    expect(execute).toHaveBeenCalledOnce();
    const request = execute.mock.calls[0][0];
    expect(request.authority).toBe(FIGURE_AUTHORITY);
    expect(request.task).toBe(task.ordinary);
    expect(request.task.context).toBe(task.context);
    expect(request.task.owner).toBe('ordinary.point-line.v1');
    expect(request.goalPolicy(positive.snapshot).accept(positive.snapshot, positive.proof)).toBe(true);
    expect(request.renderPolicy(positive.snapshot)).toBe(POINT_LINE_RENDER_POLICY);
    const root = positive.proof.applications.find((app) => app.id === positive.proof.root.app)!.outputs[positive.proof.root.output];
    expect(request.readValue(root)).toEqual(positive.value);
    if (root.kind !== 'distance-to-line-sq') throw new Error('Expected checked line distance');
    expect(request.readValue({ ...root, point: 'D1' })).toBeNull();
    expect(request.readValue({ ...root, line: ['A', 'B'] })).toBeNull();
  });

  it('retains checked attempts when all final presentations fail', () => {
    vi.spyOn(ordinary, 'solveOrdinaryFamily').mockImplementation((request) => {
      try {
        return {
          ...positive,
          ordinary: diagnostics,
          finalized: request.finalize(positive.snapshot, positive.proof, positive.renderPlan),
        };
      } catch (error) {
        return {
          status: 'not-found',
          reason: 'presentation',
          attempts: positive.attempts,
          stats: positive.stats,
          ordinary: diagnostics,
          finalizationRejected: [{ plan: request.task.owner, root: positive.proof.root, error: String(error) }],
        };
      }
    });
    vi.spyOn(templates, 'renderPointLineSolution').mockImplementation(() => {
      throw new Error('Injected presentation failure');
    });
    const result = solvePreparedPointLine(ready(input('A1')), { rules: POINT_LINE_RULES });
    expect(result).toMatchObject({ status: 'not-found', reason: 'presentation' });
    if (result.status !== 'not-found') throw Error(result.status);
    expect(result.attempts).toBe(positive.attempts);
    expect(result.finalizationRejected?.[0].error).toContain('Injected presentation failure');
  });

  it('retains a bounded failure and the executor quota allocation without a second search', () => {
    const task = ready(input('A1', ['B', 'C'], '5')),
      limits: Partial<SearchLimits> = { proposals: 0 };
    const execute = vi.spyOn(ordinary, 'solveOrdinaryFamily');
    const result = solvePreparedPointLine(task, { rules: POINT_LINE_RULES, limits });
    expect(result.status).toBe('not-found');
    if (result.status !== 'not-found') throw new Error(result.status);
    expect(result.reason).toBe('budget');
    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0][0].limits).toBe(limits);
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0].id).toBe(task.ordinary.owner);
    expect(result.attempts[0].allocatedLimits.auxiliaries).toBe(searchLimits().auxiliaries);
    expect(result.attempts.reduce((total, attempt) => total + attempt.allocatedLimits.proposals, 0)).toBe(0);
    expect(result.stats.caps).toContain('proposals');
  });

  it.each(['-1/2', '1/3', '1/2', '2/3', '3/2'])('uses the full right-triangle altitude at an authored share %s', (t) => {
    const scene = addPoint(templateScene('box', { a: '3', b: '4', c: '12' }), {
      name: 'K',
      role: 'aux',
      def: { kind: 'on-line', a: 'A', b: 'C1', t },
    }).scene;
    const task = {
      ...assembleSolveInput({ scene, taskKind: 'distance-point-line', slots: { point: ['B'], line: ['K', 'A'] } }),
      method: 'synthetic' as const,
    };
    const result = proved(solvePointLine(task, { rules: POINT_LINE_RULES }));
    expect(radEq(result.squared, squaredDistance(task))).toBe(true);
    const applications = result.proof.applications;
    const altitude = applications.find(({ rule }) => rule === 'metric.right-triangle-altitude');
    expect(altitude?.binding).toMatchObject({ at: 'B', a: 'A', b: 'C1' });
    const root = applications.find(({ id }) => id === result.proof.root.app)!;
    expect(root.binding).toMatchObject({ kind: 'distance.to-line', line: ['A', 'K'] });
    expect(root.premises.map(({ app, output }) => applications.find(({ id }) => id === app)!.outputs[output])).toEqual(
      expect.arrayContaining([{ kind: 'on-line', point: 'K', line: ['A', 'C1'] }]),
    );
    expect(applications.some(({ rule }) => ['metric.division-length', 'area.edge-scale'].includes(rule))).toBe(false);
    expect(result.solution.steps.at(-1)?.note).toContain('AK — та же прямая');
    expect(result.solution.steps.at(-1)?.cues).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'segment', label: 'BH' })]));
    expect(result.derivation.gaps).toEqual([]);
  });

  it('uses authored incidence for distinct coincident endpoint IDs without zero-ray constructions', () => {
    let scene = templateScene('cube', { a: '4' });
    scene = addPoint(scene, { name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1' } }).scene;
    const value = proved(
      solvePointLine(assembleSolveInput({ scene, slots: { point: ['P'], line: ['A', 'B'] } }), { rules: POINT_LINE_RULES }),
    );
    expect(value.snapshot.points.P.origin).toBe('given');
    const root = value.proof.applications.find((app) => app.id === value.proof.root.app)!.outputs[value.proof.root.output];
    expect(root).toMatchObject({ kind: 'distance-to-line-sq', point: 'P' });
    expect(
      value.proof.applications.every((app) => !['construction.foot-line', 'projection.foot-line', 'metric.pythagoras'].includes(app.rule)),
    ).toBe(true);
    expect(value.rendered.names.P).toBe('P');
  });
});
