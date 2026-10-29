/** Retained original certificates exercise publication independently from discovery. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serialize } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import * as ordinaryFamily from '../claim/ordinaryFamily';
import { factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay, searchLimits } from '../claim/replay';
import { holds } from '../claim/truth';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withCompetitionScope } from '../claim/competitionScope';
import { preparePosition } from './prepare';
import { POSITION_ADAPTER_RULES } from './registry';
import { positionRenderPolicy } from './renderPolicy';
import { positionGoalPolicy, solvePosition, solvePreparedPosition } from './solve';
import { renderPositionSolution } from './templates';
import * as templates from './templates';
import { concurrencyPresentation } from './concurrencyPresentation';
import { requestedPosition } from './types';

function book() {
  const id = 'supplement1-tetrahedron-proof-bimedians',
    task = findLibraryTask(id)!,
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  const input = taskSolveInput({
    scene,
    slots,
    taskKind: task.kind,
    scale: { kind: 'plain' },
    statement: { mode: 'scene', nodes: statement, edited: false, generator: { kind: 'library', taskId: id } },
  });
  if (!input) throw new Error('Missing source input');
  return { ...input, method: 'synthetic' as const };
}
function retainedCertificate() {
  const input = book(),
    prepared = preparePosition('prove-segments-concurrent', input);
  if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
  expect(prepared.plans).toEqual([]);
  const result = solvePreparedPosition(prepared, { rules: POSITION_ADAPTER_RULES });
  if (result.status !== 'proved')
    throw new Error(JSON.stringify(result, (_key, value) => (typeof value === 'bigint' ? String(value) : value)));
  const { snapshot, candidate, store } = result;
  const options = { context: prepared.context, goalPolicy: positionGoalPolicy(snapshot, prepared.question) };
  const checked = replay(snapshot, candidate, store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options);
  if (!checked.ok) throw new Error(checked.error);
  return {
    input,
    prepared,
    snapshot,
    candidate,
    store,
    proof: checked.proof,
    options,
    root: checked.proof.applications.find((app) => app.id === checked.proof.root.app)!,
    witnesses: checked.proof.applications.flatMap((app) => app.introduces),
  };
}

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
describe('private concurrency adapter with retained original certificates', () => {
  it('replays actual source and theorem ancestry, renders both locales, and retains failures without rerunning discovery', () => {
    const c = retainedCertificate();
    const execute = vi.spyOn(ordinaryFamily, 'solveOrdinaryFamily');
    const renderPlan = buildRenderPlan(c.snapshot, c.proof, POSITION_ADAPTER_RULES, { policy: positionRenderPolicy(c.snapshot) });
    const locales = [];
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      locales.push({ locale, ...renderPositionSolution(c.snapshot, c.proof, POSITION_ADAPTER_RULES, c.prepared.question, renderPlan) });
    }
    // Persist the independently replayed certificate before presentation assertions; no search counters are asserted or invented.
    const directory = process.env.POSITION_EXPLICIT_CERTIFICATES;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      writeFileSync(
        join(directory, 'bimedians-explicit.bin'),
        serialize({ validation: 'original-replay-retained-certificate', ...c, options: undefined, renderPlan, locales }),
      );
      writeFileSync(
        join(directory, 'bimedians-explicit.json'),
        JSON.stringify(
          {
            validation: 'original-replay-retained-certificate',
            cost: c.proof.cost,
            applications: c.proof.applications.length,
            blocks: renderPlan.blocks.length,
            locales: locales.map(({ locale, solution }) => ({ locale, solution })),
          },
          (_key, value) => (typeof value === 'bigint' ? String(value) : value),
          2,
        ),
      );
    }
    expect(execute).not.toHaveBeenCalled();
    expect(renderPlan.blocks).toHaveLength(4);
    const grouped = renderPlan.blocks.flatMap((block) => block.applications.map((app) => app.id));
    expect(new Set(grouped).size).toBe(c.proof.applications.length);
    expect(grouped.length).toBe(c.proof.applications.length);
    expect([...grouped].sort()).toEqual([...c.candidate.applications].sort());
    const blockAt = new Map(renderPlan.blocks.flatMap((block, index) => block.applications.map((app) => [app.id, index] as const)));
    for (const app of c.proof.applications)
      for (const premise of app.premises) expect(blockAt.get(premise.app)!).toBeLessThanOrEqual(blockAt.get(app.id)!);
    const cyclic = structuredClone(c.proof),
      member = cyclic.applications.find((app) => app.rule === 'incidence.definition')!;
    const corrupt = { ...member, premises: [{ app: member.id, output: 0, fact: factKey(member.outputs[0]) }] };
    expect(() =>
      concurrencyPresentation({ ...cyclic, applications: cyclic.applications.map((app) => (app.id === member.id ? corrupt : app)) }),
    ).toThrow('Cyclic');
    expect(c.proof.applications.flatMap((a) => a.introduces)).toEqual(c.witnesses);
    expect(c.root.premises).toHaveLength(4);
    const terminal = POSITION_ADAPTER_RULES.find((rule) => rule.id === 'position.concurrent')!;
    const retained = c.root.premises.map((p) => c.store[p.app].outputs[p.output]);
    for (let index = 0; index < retained.length; index++)
      expect(
        terminal.check(
          c.snapshot,
          c.root.binding,
          retained.filter((_, at) => at !== index),
        ),
      ).toBeNull();
    expect(holds(c.snapshot, c.root.outputs[0])).toBe(true);
    expect(c.proof.context).toEqual(c.prepared.context);
    expect(c.proof.applications.filter((a) => a.rule === 'source.admit')).toHaveLength(6);
    for (const app of c.proof.applications) {
      const { [app.id]: _removed, ...store } = c.store;
      expect(replay(c.snapshot, c.candidate, store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, c.options).ok).toBe(false);
    }
    expect(
      replay(c.snapshot, c.candidate, c.store, POSITION_ADAPTER_RULES, undefined, { ...FIGURE_AUTHORITY, validate: () => false }, c.options)
        .ok,
    ).toBe(false);
    expect(
      replay(c.snapshot, c.candidate, c.store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, {
        ...c.options,
        context: { ...c.prepared.context, method: 'volume' },
      }).ok,
    ).toBe(false);
    const question = c.prepared.question;
    if (question.kind !== 'prove-segments-concurrent') throw new Error('Expected concurrency question');
    expect(
      requestedPosition({ ...question, segments: [question.segments[1], question.segments[0], question.segments[2]] }, c.root.outputs[0]),
    ).toBeNull();
    for (const { locale, solution } of locales) {
      expect(solution.answerText).toContain('1 : 1');
      expect(solution.method).toBe('synthetic');
      for (const step of solution.steps) {
        expect(step.note!.length).toBeGreaterThan(0);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.lines.reduce((n, line) => n + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
        expect(step.cues.length).toBeGreaterThan(0);
        expect(step.view).toBeUndefined();
        if (locale === 'en') expect(step.note).not.toMatch(/[А-Яа-я]/);
      }
    }
    const limits = { proposals: 37, combinations: 11 };
    const publish = () =>
      withCompetitionScope(
        {
          id: 'concurrency-retained-certificate',
          inject: () => ({
            plan: 'ordinary.position.v1',
            snapshot: c.snapshot,
            candidate: c.candidate,
            store: c.store,
            limits: searchLimits(limits),
          }),
        },
        () => solvePreparedPosition(c.prepared, { rules: POSITION_ADAPTER_RULES, limits }),
      );
    const presented = publish();
    expect(presented.status).toBe('proved');
    expect(execute).toHaveBeenCalledOnce();
    const request = execute.mock.calls[0][0];
    expect(request.task.context).toBe(c.prepared.context);
    expect(request.limits).toEqual(limits);
    expect(c.prepared.plans).toEqual([]);
    expect(request.task.source).toBe(c.prepared.source);
    expect(request.task.owner).toBe('ordinary.position.v1');
    expect(request.authority).toBe(FIGURE_AUTHORITY);
    expect(request.readValue(c.root.outputs[0])).not.toBeNull();
    const render = vi.spyOn(templates, 'renderPositionSolution').mockImplementation(() => {
      throw new Error('Cached presentation fixture');
    });
    expect(() => request.finalize(c.snapshot, c.proof, renderPlan)).toThrow('Cached presentation fixture');
    const failed = publish();
    expect(failed.status).toBe('not-found');
    if (failed.status !== 'not-found') throw new Error(failed.status);
    expect(failed.reason).toBe('presentation');
    expect(failed.finalizationRejected?.[0].root.fact).toBe(c.proof.root.fact);
    expect(failed.finalizationRejected?.[0].error).toContain('Cached presentation fixture');
    render.mockRestore();
    expect(solvePreparedPosition(c.prepared, { rules: POSITION_ADAPTER_RULES, candidateBudget: 0 })).toMatchObject({
      status: 'not-found',
      reason: 'budget',
    });
    expect(execute).toHaveBeenCalledTimes(3);
  });
  it('rejects repeated carriers before discovery, preserves actual chapters, and never proves a false triple', () => {
    const execute = vi.spyOn(ordinaryFamily, 'solveOrdinaryFamily').mockImplementation(() => {
      throw new Error('Boundary only');
    });
    const input = book();
    for (const chapter of ['parallelism', 'perpendicularity', 'volumes'] as const) {
      const prepared = preparePosition('prove-segments-concurrent', { ...input, chapter });
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw new Error(prepared.status);
      expect(prepared.context.chapter).toBe(chapter);
      expect(() => solvePreparedPosition(prepared, { rules: POSITION_ADAPTER_RULES })).toThrow('Boundary only');
      expect(execute.mock.calls.at(-1)![0].task.context).toBe(prepared.context);
    }
    execute.mockClear();
    expect(solvePosition('prove-segments-concurrent', { ...input, method: 'volume' }, { rules: POSITION_ADAPTER_RULES }).status).toBe(
      'outside-framework',
    );
    for (const s3 of [input.slots.s1, [...input.slots.s1].reverse()])
      expect(
        solvePosition('prove-segments-concurrent', { ...input, slots: { ...input.slots, s3 } }, { rules: POSITION_ADAPTER_RULES }),
      ).toMatchObject({
        status: 'invalid-input',
        reason: 'geometry',
      });
    expect(execute).not.toHaveBeenCalled();
    execute.mockRestore();
    const falseTriple = { ...input, slots: { ...input.slots, s1: [input.slots.s1[0], input.slots.s2[0]] } };
    expect(solvePosition('prove-segments-concurrent', falseTriple, { rules: POSITION_ADAPTER_RULES }).status).not.toBe('proved');
  });
});
