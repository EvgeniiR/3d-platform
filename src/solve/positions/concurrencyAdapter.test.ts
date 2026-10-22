/** Explicit theorem certificates exercise the private boundary without invoking common search. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { application, candidate, ref } from '../claim/core.testSupport';
import * as competition from '../claim/competition';
import { factKey, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, RuleBinding, SearchStats } from '../claim/types';
import type { RuleDemand } from '../planning/demandTypes';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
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
function explicitCertificate() {
  const input = book(),
    prepared = preparePosition('prove-segments-concurrent', input);
  if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
  const { snapshot, recipe } = prepared.plans[0],
    apps: Application[] = [],
    refs = new Map<string, EvidenceRef>();
  if (process.env.POSITION_REPLAY_EXPLICIT && process.env.POSITION_EXPLICIT_CERTIFICATES) {
    const cached = deserialize(readFileSync(join(process.env.POSITION_EXPLICIT_CERTIFICATES, 'bimedians-explicit.bin')));
    if (stableKey(cached.prepared) !== stableKey(prepared)) throw new Error('Cached bimedian preparation differs');
    const options = { context: prepared.context, goalPolicy: positionGoalPolicy(snapshot, prepared.question) };
    const checked = replay(snapshot, cached.candidate, cached.store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options);
    if (!checked.ok) throw new Error(checked.error);
    return {
      input,
      prepared,
      snapshot,
      recipe,
      candidate: cached.candidate as import('../claim/types').Candidate,
      store: cached.store as import('../claim/types').ApplicationStore,
      proof: checked.proof,
      options,
      root: checked.proof.applications.find((app) => app.id === checked.proof.root.app)!,
    };
  }
  const point = recipe.witnesses[0];
  const add = (demand: RuleDemand, facts = demand.facts) => {
    // All patterns in this explicit affine certificate are exact except the optional line length demand.
    const binding = demand.binding;
    if (binding.kind === 'section.collinear-directions')
      facts = [...new Set([...binding.first, ...binding.second])].map((point) => ({ kind: 'on-line', point, line: binding.carrier }));
    const premises = facts
      .filter((f) => f.kind !== 'length-sq')
      .map((f) => {
        const actual = refs.get(factKey(f as Claim));
        if (!actual) throw new Error(`Missing explicit premise ${JSON.stringify(f)} for ${demand.binding.kind}`);
        return actual;
      });
    const rule = POSITION_ADAPTER_RULES.find((r) => r.id === demand.binding.kind)!;
    const claims = premises.map((p) => apps.find((app) => app.id === p.app)!.outputs[p.output]);
    const checked = rule.check(snapshot, demand.binding, claims);
    if (!checked) throw new Error(`Rejected explicit application ${JSON.stringify(demand.binding)} with ${JSON.stringify(claims)}`);
    const app = application(snapshot, demand.binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    app.outputs.forEach((claim, i) => {
      if (!refs.has(factKey(claim))) refs.set(factKey(claim), ref(app, i));
    });
    return app;
  };
  const all = (kind: RuleBinding['kind']) => recipe.demands.filter((d) => d.binding.kind === kind);
  const one = (kind: RuleBinding['kind'], select: (d: RuleDemand) => boolean = () => true) => {
    const demand = all(kind).find(select);
    if (!demand) throw new Error(`Missing requested binding ${kind}`);
    return demand;
  };
  // This is a fixed human-written theorem sequence, not a proposal enumerator or closure search.
  all('source.admit').forEach((d) => add(d));
  all('section.native-face').forEach((d) => add(d));
  all('section.noncollinear')
    .filter((d) => d.binding.kind === 'section.noncollinear' && d.binding.cycle.length === 3)
    .forEach((d) => add(d));
  all('section.thales-converse').forEach((d) => add(d));
  all('section.scale-compose').forEach((d) => add(d));
  all('section.parallelogram').forEach((d) => add(d));
  add(one('construction.midpoint'));
  all('section.diagonal-midpoints').forEach((d) => add(d));
  add(one('section.noncollinear', (d) => d.binding.kind === 'section.noncollinear' && d.binding.cycle.length === 4));
  all('incidence.definition').forEach((d) => add(d));
  all('incidence.affine').forEach((d) => add(d));
  all('section.collinear-directions').forEach((d) => add(d));
  add(
    one(
      'section.noncollinear-transfer',
      (d) => d.binding.kind === 'section.noncollinear-transfer' && stableKey(d.binding.triangle) === stableKey(['K', 'M', point]),
    ),
  );
  add(
    one(
      'section.nonparallel',
      (d) => d.binding.kind === 'section.nonparallel' && stableKey(d.binding.triangle) === stableKey(['K', 'M', point]),
    ),
  );
  add(one('section.nonparallel-transfer'));
  const root = add(one('position.concurrent'));
  const used = new Set<string>();
  const visit = (app: Application) => {
    if (used.has(app.id)) return;
    used.add(app.id);
    app.premises.forEach((p) => visit(apps.find((a) => a.id === p.app)!));
  };
  visit(root);
  const certificate = candidate(
    apps.filter((app) => used.has(app.id)),
    root,
  );
  const options = { context: prepared.context, goalPolicy: positionGoalPolicy(snapshot, prepared.question) };
  const checked = replay(snapshot, certificate.candidate, certificate.store, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, options);
  if (!checked.ok) throw new Error(checked.error);
  return { input, prepared, snapshot, recipe, ...certificate, proof: checked.proof, options, root };
}

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
describe('private concurrency adapter with explicit retained certificates', () => {
  it('replays actual source and theorem ancestry, renders both locales, and retains failures without common search', () => {
    const execute = vi.spyOn(competition, 'compete').mockImplementation(() => {
      throw new Error('Unexpected common search');
    });
    const c = explicitCertificate();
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
        serialize({ validation: 'explicit-certificate-no-search', ...c, options: undefined, renderPlan, locales }),
      );
      writeFileSync(
        join(directory, 'bimedians-explicit.json'),
        JSON.stringify(
          {
            validation: 'explicit-certificate-no-search',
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
    expect(c.proof.applications.flatMap((a) => a.introduces)).toEqual(c.recipe.witnesses);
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
    // Zero statistics are mock boundary data, never reported as actual search coverage.
    const stats: SearchStats = {
      proposals: 0,
      combinations: 0,
      expansions: 0,
      goals: 0,
      applications: 0,
      facts: 0,
      discarded: 0,
      caps: [],
      pruned: [],
    };
    const result = {
      status: 'proved' as const,
      planId: c.recipe.id,
      snapshot: c.snapshot,
      candidate: c.candidate,
      store: c.store,
      proof: c.proof,
      renderPlan,
      value: requestedPosition(question, c.root.outputs[0])!,
      attempts: [],
      stats,
      search: 'exhausted' as const,
    };
    execute.mockImplementation((request) => ({
      ...result,
      finalized: request.finalize!(request.plans[0], c.proof, renderPlan),
    }));
    const limits = { proposals: 37, combinations: 11 };
    const presented = solvePreparedPosition(c.prepared, { rules: POSITION_ADAPTER_RULES, limits });
    expect(presented.status).toBe('proved');
    expect(execute).toHaveBeenCalledOnce();
    const request = execute.mock.calls[0][0];
    expect(request.context).toBe(c.prepared.context);
    expect(request.limits).toEqual({ ...limits, auxiliaries: 3 });
    expect(request.plans).toHaveLength(c.prepared.plans.length);
    expect(request.plans[0].auxiliaryAllowance).toBeUndefined();
    expect(request.authority).toBe(FIGURE_AUTHORITY);
    expect(request.plans[0].goal(c.root.outputs[0])).toBe(true);
    const render = vi.spyOn(templates, 'renderPositionSolution').mockImplementation(() => {
      throw new Error('Cached presentation fixture');
    });
    expect(() => request.finalize!(request.plans[0], c.proof, renderPlan)).toThrow('Cached presentation fixture');
    const rejection = {
      status: 'not-found' as const,
      reason: 'presentation' as const,
      attempts: [],
      stats,
      finalizationRejected: [{ plan: c.recipe.id, root: c.proof.root, error: 'Cached presentation fixture' }],
    };
    execute.mockReturnValue(rejection);
    const failed = solvePreparedPosition(c.prepared, { rules: POSITION_ADAPTER_RULES });
    expect(failed.status).toBe('not-found');
    if (failed.status !== 'not-found') throw new Error(failed.status);
    expect(failed.reason).toBe('presentation');
    expect(failed.finalizationRejected).toBe(rejection.finalizationRejected);
    expect(failed.finalizationRejected?.[0].root).toBe(c.proof.root);
    expect(failed.finalizationRejected?.[0].error).toContain('Cached presentation fixture');
    render.mockRestore();
    execute.mockReturnValue({ status: 'not-found', reason: 'budget', attempts: [], stats: { ...stats, caps: ['proposals'] } });
    expect(solvePreparedPosition(c.prepared, { rules: POSITION_ADAPTER_RULES })).toMatchObject({ status: 'not-found', reason: 'budget' });
    expect(execute).toHaveBeenCalledTimes(3);
  });
  it('keeps unsupported triples outside before invoking competition and preserves actual chapters', () => {
    const execute = vi.spyOn(competition, 'compete').mockImplementation(() => {
      throw new Error('Boundary only');
    });
    const input = book();
    for (const chapter of ['parallelism', 'perpendicularity', 'volumes'] as const) {
      const prepared = preparePosition('prove-segments-concurrent', { ...input, chapter });
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw new Error(prepared.status);
      expect(prepared.context.chapter).toBe(chapter);
      expect(() => solvePreparedPosition(prepared, { rules: POSITION_ADAPTER_RULES })).toThrow('Boundary only');
      expect(execute.mock.calls.at(-1)![0].context).toBe(prepared.context);
    }
    execute.mockClear();
    for (const changed of [
      { ...input, method: 'volume' as const },
      { ...input, slots: { ...input.slots, s3: input.slots.s1 } },
      { ...input, slots: { ...input.slots, s1: [input.slots.s1[0], input.slots.s2[0]] } },
    ])
      expect(solvePosition('prove-segments-concurrent', changed, { rules: POSITION_ADAPTER_RULES }).status).toBe('outside-framework');
    expect(execute).not.toHaveBeenCalled();
  });
});
