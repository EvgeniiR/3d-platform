import { finalizePresentation } from '../claim/presentationFinalize';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput, taskSolveInput } from '../../tasks/taskSolveInput';
import { enrolledObjective } from '../claim/teachingEnrollment';
import { factKey, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay, searchLimits } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Candidate } from '../claim/types';
import * as ordinaryFamily from '../claim/ordinaryFamily';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { SolveInput } from '../types';
import { preparePosition } from './prepare';
import { POSITION_ADAPTER_RULES } from './registry';
import { positionRenderPolicy } from './renderPolicy';
import { positionGoalPolicy, solvePosition, solvePreparedPosition, type PositionOutcome } from './solve';
import { renderPositionSolution } from './templates';
import * as templates from './templates';
import { requestedPosition, type PositionKind } from './types';
import { divisionParallelProof } from './divisionParallelPresentation';

function ready(kind: PositionKind, input: SolveInput) {
  const task = preparePosition(kind, input);
  if (task.status !== 'ready') throw new Error(JSON.stringify(task));
  return task;
}
function book(id: string) {
  const task = findLibraryTask(id)!,
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  const value = taskSolveInput({
    scene,
    slots,
    taskKind: task.kind,
    scale: { kind: 'plain' },
    statement: { mode: 'scene', nodes: statement, edited: false, generator: { kind: 'library', taskId: id } },
  });
  if (!value) throw new Error('Missing book input');
  return { kind: task.kind as PositionKind, input: { ...value, method: 'synthetic' as const } };
}
function certify(id: string, kind: PositionKind, input: SolveInput, auxiliaryCount = 0, blocks = 2) {
  const prepared = ready(kind, input),
    directory = process.env.POSITION_CERTIFICATES;
  const cached = process.env.POSITION_REPLAY_CERTIFICATES && directory ? deserialize(readFileSync(join(directory, `${id}.bin`))) : null;
  if (cached) expect(stableKey(cached.prepared)).toBe(stableKey(prepared));
  const outcome: PositionOutcome = cached?.outcome ?? solvePreparedPosition(prepared, { rules: POSITION_ADAPTER_RULES });
  const save = (goals: unknown = [], presented?: PositionOutcome) => {
    if (!directory) return;
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, `${id}.bin`), serialize({ id, kind, input, prepared, outcome, goals, presented }));
  };
  save();
  expect(['proved', 'render-error'], JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toContain(outcome.status);
  if (outcome.status !== 'proved' && outcome.status !== 'render-error') throw new Error(outcome.status);
  // A checked winner can coexist with the fixed per-fact alternatives cap; retain that bounded diagnostic.
  expect(outcome.stats.caps.filter((cap) => cap !== 'alternatives')).toEqual([]);
  expect(outcome.proof.context).toEqual(prepared.context);
  expect(outcome.proof.applications.flatMap((app) => app.introduces)).toHaveLength(auxiliaryCount);
  const root = outcome.store[outcome.proof.root.app];
  if (kind === 'prove-planes-parallel' && id === 'scaled-prism-bases') expect(root.binding.kind).toBe('position.prism-base-planes');
  if (
    kind === 'lines-position' &&
    auxiliaryCount === 0 &&
    !outcome.proof.applications.some((app) => app.rule === 'position.native-outside')
  ) {
    expect(root.binding).toMatchObject({ kind: 'position.parallel-lines', witness: { kind: 'noncollinear' } });
    expect(root.premises.some((ref) => outcome.store[ref.app].outputs[ref.output].kind === 'noncollinear')).toBe(true);
  }
  expect(
    outcome.proof.applications
      .filter((app) => app.rule === 'source.admit')
      .every((app) => app.outputs.every((claim) => claim.kind === 'in-plane' || claim.kind === 'division')),
  ).toBe(true);
  // The retained ordinary owner receives one unchanged search envelope; the work of all attempts stays inside the stated allowances.
  expect(outcome.attempts.reduce((sum, attempt) => sum + attempt.found.stats.proposals, 0)).toBeLessThanOrEqual(
    ordinaryFamily.ORDINARY_WORK + ordinaryFamily.RIVAL_WORK + ordinaryFamily.REPAIR_WORK,
  );
  for (const cap of ['combinations', 'expansions', 'goals'] as const)
    expect(outcome.attempts.reduce((sum, attempt) => sum + attempt.found.stats[cap], 0)).toBeLessThanOrEqual(searchLimits()[cap]);
  for (const attempt of outcome.attempts)
    for (const cap of ['facts', 'applications'] as const) expect(attempt.allocatedLimits[cap]).toBe(searchLimits()[cap]);
  expect(outcome.attempts.every((attempt) => attempt.allocatedLimits.auxiliaries === 3)).toBe(true);
  const options = { context: prepared.context, goalPolicy: positionGoalPolicy(outcome.snapshot, prepared.question) };
  expect(replay(outcome.snapshot, outcome.candidate, outcome.store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(
    true,
  );
  expect(holds(outcome.snapshot, outcome.value)).toBe(true);
  expect(
    replay(outcome.snapshot, outcome.candidate, outcome.store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, {
      ...options,
      context: { ...prepared.context, method: 'volume' },
    }).ok,
  ).toBe(false);
  for (const app of outcome.proof.applications) {
    const { [app.id]: _removed, ...remaining } = outcome.store;
    expect(replay(outcome.snapshot, outcome.candidate, remaining, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(
      false,
    );
    if (!app.rule.startsWith('position.')) continue;
    const rule = POSITION_ADAPTER_RULES.find((rule) => rule.id === app.rule)!,
      premises = app.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
    for (let i = 0; i < premises.length; i++)
      expect(
        rule.check(
          outcome.snapshot,
          app.binding,
          premises.filter((_, at) => at !== i),
        ),
      ).toBeNull();
  }
  expect(
    replay(
      outcome.snapshot,
      outcome.candidate,
      outcome.store,
      POSITION_ADAPTER_RULES,
      undefined,
      { ...FIGURE_AUTHORITY, validate: () => false },
      options,
    ).ok,
  ).toBe(false);
  const stale = structuredClone(outcome.snapshot);
  stale.admission!.scene.template!.params.a = '19';
  expect(FIGURE_AUTHORITY.validate(stale)).toBe(false);
  const goals = [];
  for (const attempt of outcome.attempts) {
    const snapshot = outcome.snapshot,
      store = attempt.found.store;
    for (const app of Object.values(store))
      for (let output = 0; output < app.outputs.length; output++) {
        if (!requestedPosition(prepared.question, app.outputs[output])) continue;
        const ids = new Set<string>();
        const visit = (id: string) => {
          if (ids.has(id)) return;
          ids.add(id);
          store[id].premises.forEach((ref) => visit(ref.app));
        };
        visit(app.id);
        const candidate: Candidate = { root: { app: app.id, output, fact: factKey(app.outputs[output]) }, applications: [...ids] };
        const checked = replay(snapshot, candidate, store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy: positionGoalPolicy(snapshot, prepared.question),
        });
        expect(checked.ok).toBe(true);
        if (!checked.ok) throw new Error(checked.error);
        const plan = buildRenderPlan(snapshot, checked.proof, POSITION_ADAPTER_RULES, { policy: positionRenderPolicy(snapshot) });
        const locales = [];
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const rendered = renderPositionSolution(snapshot, checked.proof, POSITION_ADAPTER_RULES, prepared.question, plan);
          expect(rendered.solution.method).toBe('synthetic');
          expect(new Set(rendered.solution.steps.map((step) => step.title)).size).toBe(rendered.solution.steps.length);
          for (const step of rendered.solution.steps) {
            expect(step.cues.length).toBeGreaterThan(0);
            expect(step.note!.length).toBeGreaterThan(0);
            expect(step.note!.length).toBeLessThanOrEqual(340);
            expect(step.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
            expect(step.view).toBeUndefined();
            if (locale === 'en' && divisionParallelProof(checked.proof)) expect(step.note).not.toMatch(/[А-Яа-я]/);
          }
          locales.push({ locale, solution: rendered.solution });
        }
        goals.push({ planId: attempt.id, candidate, proof: checked.proof, renderPlan: plan, locales });
      }
  }
  save(goals);
  expect(goals.length).toBeGreaterThan(0);
  // Each diagnostic store retains one backpointer per application; the selected live extraction can use a
  // different concrete support. These retained rivals are a projection, not the complete candidate pool.
  const winner = replay(outcome.snapshot, outcome.candidate, outcome.store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options);
  if (!winner.ok) throw new Error(winner.error);
  expect(winner.proof.quality!.cost).toBe(outcome.proof.quality!.cost);
  if (outcome.selection?.mode === 'teaching' && outcome.selection.measurement?.ranking !== 'control-fallback') {
    const objectivePlan = { id: 'retained-position-comparison', snapshot: outcome.snapshot, goalPolicy: options.goalPolicy };
    const objective = enrolledObjective('position', {
      context: prepared.context,
      registry: POSITION_ADAPTER_RULES,
      plans: [objectivePlan],
    });
    if (!objective) throw Error('Expected the production enrolled position objective');
    const winnerRating = objective.rank(objectivePlan, winner.proof, POSITION_ADAPTER_RULES);
    if ('rejected' in winnerRating) throw Error(winnerRating.rejected);
    expect(winnerRating.cost).toBe(outcome.selection.score);
    for (const rival of goals) {
      const rating = objective.rank(objectivePlan, rival.proof, POSITION_ADAPTER_RULES);
      if ('rejected' in rating) throw Error(rating.rejected);
      expect(winnerRating.cost).toBeLessThanOrEqual(rating.cost);
    }
  } else {
    for (const rival of goals) expect(winner.proof.quality!.cost).toBeLessThanOrEqual(rival.proof.quality!.cost);
  }
  const execute = vi.spyOn(ordinaryFamily, 'solveOrdinaryFamily');
  const publish = () => {
    const published = finalizePresentation(
      renderPositionSolution(outcome.snapshot, outcome.proof, POSITION_ADAPTER_RULES, prepared.question, outcome.renderPlan),
      outcome.proof,
      outcome.snapshot,
    );
    expect(published.derivation.gaps).toEqual([]);
    return {
      ...outcome,
      ...published,
      status: 'proved' as const,
      finish: 'semantic-proof' as const,
      renderPlan: published.plan,
      proofBlocks: published.plan.blocks.length,
      visibleSteps: published.solution.steps.length,
    };
  };
  const presented = publish();
  expect(presented.status).toBe('proved');
  if (presented.status !== 'proved') throw new Error(JSON.stringify(presented));
  expect(presented.proofBlocks).toBeLessThanOrEqual(blocks);
  if (kind === 'prove-line-plane-parallel') {
    expect(presented.derivation.semantics.contract).toBe('semantic-explanation-v1');
    expect(presented.derivation.gaps).toEqual([]);
    expect(presented.proof.quality).toEqual(outcome.proof.quality);
  }
  expect(execute).not.toHaveBeenCalled();
  save(goals, presented);
  execute.mockClear();
  const render = vi.spyOn(templates, 'renderPositionSolution').mockImplementation(() => {
    throw new Error('Presentation boundary fixture');
  });
  try {
    expect(() =>
      finalizePresentation(
        templates.renderPositionSolution(outcome.snapshot, outcome.proof, POSITION_ADAPTER_RULES, prepared.question, outcome.renderPlan),
        outcome.proof,
        outcome.snapshot,
      ),
    ).toThrow('Presentation boundary fixture');
    const failed = solvePreparedPosition(prepared, { rules: POSITION_ADAPTER_RULES });
    expect(failed.status).toBe('not-found');
    if (failed.status !== 'not-found') throw new Error(failed.status);
    expect(failed.reason).toBe('presentation');
    expect(failed.finalizationRejected?.[0].error).toContain('Presentation boundary fixture');
    expect(failed.finalizationRejected?.some((rejected) => rejected.root.fact === outcome.proof.root.fact)).toBe(true);
    expect(execute).toHaveBeenCalledOnce();
  } finally {
    render.mockRestore();
    execute.mockRestore();
  }
  return { prepared, outcome, goals };
}

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
describe('native strict-position certificates', () => {
  it('locates the transversal on a side of the opposite face for two unequal divisions', () => {
    const scene = templateScene('tetrahedron', { a: '7/2' });
    scene.points.push(
      { id: 'N', name: 'N', role: 'aux', def: { kind: 'ratio', a: 'D', b: 'B', m: '2', n: '3' } },
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '3', n: '1' } },
    );
    const input = { ...assembleSolveInput({ scene, slots: { l1: ['A', 'N'], l2: ['D', 'M'] } }), method: 'synthetic' as const };
    const result = solvePosition('prove-lines-skew', input, { rules: POSITION_ADAPTER_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw new Error(result.status);
    const note = result.solution.steps.map((step) => step.note).join(' ');
    expect(note).toContain('DM пересекает BD только в D');
    expect(note).toContain('N ∉ DM');
    expect(note).toContain('AN пересекает (BCD) только в N');
  });
  it.each([
    ['supplement1-tetrahedron-proof-skew-an-dm', 0, 3],
    ['supplement1-cube-diagonals-meet', 1, 3],
    ['supplement1-pyramid-proof-mn-cd', 0, 4],
  ] as const)('proves the finite P1 pattern %s', (id, auxiliaryCount, blocks) => {
    const { kind, input } = book(id);
    certify(id, kind, input, auxiliaryCount, blocks);
  });
  it('passes each original chapter and explicit quota envelope to competition without rewriting them', () => {
    const { kind, input } = book('supplement1-box-proof-aa1-dd1c1'),
      execute = vi.spyOn(ordinaryFamily, 'solveOrdinaryFamily').mockImplementation(() => {
        throw new Error('Competition boundary fixture');
      });
    for (const chapter of ['parallelism', 'perpendicularity', 'volumes'] as const) {
      const task = ready(kind, { ...input, chapter }),
        limits = { proposals: 37, combinations: 11 };
      expect(() => solvePreparedPosition(task, { rules: POSITION_ADAPTER_RULES, limits })).toThrow('Competition boundary fixture');
      const request = execute.mock.calls.at(-1)![0];
      expect(request.task.context).toBe(task.context);
      expect(request.task.context.chapter).toBe(chapter);
      expect(request.task.context.method).toBe('synthetic');
      expect(request.limits).toEqual(limits);
      expect(request.task.source).toBe(task.source);
      expect(request.task.owner).toBe('ordinary.position.v1');
    }
    expect(execute).toHaveBeenCalledTimes(3);
  });
  it.each(['supplement1-box-proof-aa1-dd1c1', 'supplement1-cube-proof-planes-add1-bcc1'])(
    'proves and caches the complete native book orbit %s',
    (id) => {
      const { kind, input } = book(id);
      certify(id, kind, input, 0, id.includes('planes-add1') ? 3 : 2);
    },
  );
  it.each([
    [
      'rotated-box-line-plane',
      'box',
      { a: '2/3', b: '7', c: 'sqrt(2)' },
      'prove-line-plane-parallel',
      { line: ['B1', 'B'], plane: ['D1', 'A', 'D'] },
    ],
    [
      'scaled-prism-bases',
      'prism',
      { n: '3', a: '5', h: '1/3' },
      'prove-planes-parallel',
      { plane1: ['B1', 'A1', 'C1'], plane2: ['C', 'A', 'B'] },
    ],
    ['strict-native-lines', 'box', { a: '3/2', b: '2', c: '9' }, 'lines-position', { l1: ['C1', 'C'], l2: ['A', 'A1'] }],
  ] as const)('replays the dimension and role variant %s', (id, shape, dimensions, kind, slots) => {
    const scene = templateScene(shape, dimensions);
    scene.points.reverse();
    scene.points.forEach((point, i) => {
      point.name = `Teacher${i}`;
    });
    certify(
      id,
      kind,
      {
        ...assembleSolveInput({ scene, slots: Object.fromEntries(Object.entries(slots).map(([key, points]) => [key, [...points]])) }),
        method: 'synthetic',
      },
      0,
      id === 'scaled-prism-bases' ? 1 : id === 'rotated-box-line-plane' ? 3 : 2,
    );
  });
  it('retains bounded failure, original context and explicit quotas without retry', () => {
    const { kind, input } = book('supplement1-box-proof-aa1-dd1c1'),
      task = ready(kind, { ...input, chapter: 'parallelism' });
    const execute = vi.spyOn(ordinaryFamily, 'solveOrdinaryFamily');
    const result = solvePreparedPosition(task, { rules: POSITION_ADAPTER_RULES, limits: { proposals: 0 } });
    expect(result.status).toBe('not-found');
    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0][0].task.context).toBe(task.context);
    expect(execute.mock.calls[0][0].authority).toBe(FIGURE_AUTHORITY);
    if (result.status !== 'not-found') throw new Error(result.status);
    expect(result.reason).toBe('budget');
    expect(result.stats.caps).toContain('proposals');
    const outside = solvePosition(
      'lines-position',
      // Opposite faces of a hexagonal prism: the translated diagonal does not land on vertices.
      assembleSolveInput({ scene: templateScene('prism', { n: '6', a: '4', h: '8' }), slots: { l1: ['A', 'B1'], l2: ['D', 'E1'] } }),
      { rules: POSITION_ADAPTER_RULES },
    );
    expect(outside.status).toBe('not-found');
    expect(execute).toHaveBeenCalledTimes(2);
  });
});
