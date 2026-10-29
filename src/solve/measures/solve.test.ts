import { measurePlanId } from './ruleDemands';
import { writeFileSync } from 'node:fs';
import { serialize } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { replay } from '../claim/replay';
import { stableKey } from '../claim/identity';
import { holds } from '../claim/truth';
import * as searchModule from '../claim/search';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { MEASURE_RULES } from './registry';
import { prepareMeasure } from './prepare';
import { measureGoal, measureGoalPolicy, solveMeasure, solvePreparedMeasure } from './solve';
import { renderMeasureSolution } from './templates';
import type { MeasureKind } from './types';
import { withTechniques } from '../planning/techniques/registry';

function book(id: string) {
  const task = findLibraryTask(id)!;
  const result = loadLibraryTask(task);
  if (!result.ok) throw Error(result.error);
  const input = {
    ...assembleSolveInput({
      ...result.loaded,
      taskKind: task.kind,
      statement: {
        mode: 'scene' as const,
        nodes: result.loaded.statement,
        edited: false,
        generator: { kind: 'library' as const, taskId: task.id },
      },
    }),
    method: 'synthetic' as const,
  };
  return { task, input, kind: task.kind as MeasureKind };
}
afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('native measure proof roots and shared presentation', () => {
  it.each([
    ['cube-tetra-volume', '1024/9', 2],
    ['school-box-oblique-triangle-area', '360', 2],
    ['school-box-corner-tetrahedron', '576', 3],
  ] as const)('proves and independently replays the actual %s target', (id, squared, maxBlocks) => {
    const { input, kind, task } = book(id),
      prepared = withTechniques([], () => prepareMeasure(kind, input));
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedMeasure(prepared);
    if (process.env.MEASURE_PROOF_CACHE)
      writeFileSync(`${process.env.MEASURE_PROOF_CACHE}/${id}.bin`, serialize({ input, task: prepared, outcome }));
    expect(outcome.status, 'error' in outcome ? outcome.error : JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toBe(
      'proved',
    );
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.value.squared).toEqual(parseExact(squared));
    expect(outcome.solution.answerTex).toBe(task.expected);
    expect(outcome.proof.context).toEqual({ chapter: input.chapter, method: 'synthetic', allowBeyondSyllabus: false });
    expect(outcome.proofBlocks).toBeLessThanOrEqual(maxBlocks);
    expect(outcome.attempts.length).toBeGreaterThan(0);
    expect(new Set([...outcome.attempts.map((attempt) => attempt.id), ...(outcome.candidates?.unsearchedPlanIds ?? [])])).toEqual(
      new Set(prepared.plans.map((plan) => measurePlanId(plan))),
    );
    for (const attempt of outcome.attempts) expect(attempt.allocatedLimits.auxiliaries).toBe(3);
    const goalPolicy = measureGoalPolicy(outcome.snapshot, prepared.question);
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy,
      }).ok,
    ).toBe(true);
    const root = outcome.store[outcome.candidate.root.app].outputs[outcome.candidate.root.output];
    expect(measureGoal(prepared.question)(root)).toBe(true);
    expect(holds(outcome.snapshot, root)).toBe(true);
    for (const app of outcome.proof.applications) {
      const archive = { ...outcome.store };
      delete archive[app.id];
      expect(
        replay(outcome.snapshot, outcome.candidate, archive, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy,
        }).ok,
      ).toBe(false);
      if (!['area.right-triangle', 'volume.trirectangular', 'volume.base-height'].includes(app.rule)) continue;
      const rule = MEASURE_RULES.find((rule) => rule.id === app.rule)!,
        premises = app.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
      for (let omitted = 0; omitted < premises.length; omitted++)
        expect(
          rule.check(
            outcome.snapshot,
            app.binding,
            premises.filter((_, at) => at !== omitted),
          ),
        ).toBeNull();
    }
    const before = stableKey([outcome.snapshot, outcome.proof]);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const rendered = renderMeasureSolution(outcome.snapshot, outcome.proof, MEASURE_RULES, prepared.question, outcome.renderPlan);
      expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(outcome.proof.applications.map((app) => app.id).sort());
      for (const step of rendered.solution.steps) {
        expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
      }
    }
    expect(stableKey([outcome.snapshot, outcome.proof])).toBe(before);
  });
  it('keeps unsupported method, routes, authored points outside search', () => {
    const { input, kind } = book('school-box-oblique-triangle-area'),
      search = vi.spyOn(searchModule, 'search');
    expect(solveMeasure(kind, { ...input, method: 'coordinate' }).status).toBe('outside-framework');
    expect(solveMeasure(kind, { ...input, method: 'volume' }).status).toBe('outside-framework');
    expect(solveMeasure(kind, { ...input, route: { kind: 'traces', sections: [] } }).status).toBe('outside-framework');
    const adHoc = prepareMeasure(kind, { ...input, chapter: undefined, method: undefined });
    expect(adHoc.status).toBe('ready');
    if (adHoc.status === 'ready')
      expect(adHoc.context).toEqual({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    const scene = structuredClone(input.scene!),
      selected = input.slots.tri[0];
    scene.points.push({ ...scene.points.find((point) => point.id === selected.id)!, id: 'authored', role: 'aux' });
    expect(solveMeasure(kind, { ...input, scene, slots: { tri: [{ ...selected, id: 'authored' }, ...input.slots.tri.slice(1)] } })).toEqual(
      { status: 'outside-framework', reason: 'closure' },
    );
    expect(search).not.toHaveBeenCalled();
  });
  it('preserves caller context and six fixed quotas without a postsearch fallback', () => {
    const { kind, input } = book('cube-tetra-volume'),
      prepared = prepareMeasure(kind, { ...input, chapter: 'foundations' });
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const search = vi.spyOn(searchModule, 'search'),
      outcome = solvePreparedMeasure(prepared, {
        limits: { facts: 2, applications: 2, proposals: 2, combinations: 2, expansions: 2, goals: 2 },
      });
    expect(outcome.status).toBe('not-found');
    if (outcome.status !== 'not-found') throw Error(outcome.status);
    expect(search).toHaveBeenCalledTimes(outcome.attempts.length);
    expect(outcome.attempts.length).toBeGreaterThan(0);
    expect(outcome.attempts.length).toBeLessThanOrEqual(prepared.plans.length);
    expect(new Set(outcome.attempts.map((attempt) => attempt.id)).size).toBe(outcome.attempts.length);
    for (const [request] of search.mock.calls) expect(request.context).toEqual(prepared.context);
    for (const quota of ['proposals', 'combinations', 'expansions', 'goals'] as const) expect(outcome.stats[quota]).toBeLessThanOrEqual(2);
    for (const attempt of outcome.attempts)
      for (const quota of ['facts', 'applications'] as const) expect(attempt.allocatedLimits[quota]).toBe(2);
    expect('solution' in outcome).toBe(false);
  });
});

describe('bounded native measure expansion', () => {
  it.each([
    'triangle-area-section',
    'school-prism3-triangle-two-top-vertices',
    'school-pyramid4-diagonal-triangle',
    'school-octahedron-axial-triangle',
    'school-prism3-tetrahedron-third',
    'school-prism6-alternate-base-volume',
    'school-pyramid4-half-base-tetrahedron',
    'school-octahedron-quarter-volume',
  ])('keeps the actual %s measure and complete source evidence', (id) => {
    const { input, kind, task } = book(id),
      prepared = prepareMeasure(kind, input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedMeasure(prepared);
    if (process.env.MEASURE_PROOF_CACHE)
      writeFileSync(`${process.env.MEASURE_PROOF_CACHE}/${id}.bin`, serialize({ input, task: prepared, outcome }));
    expect(outcome.status, 'error' in outcome ? outcome.error : JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toBe(
      'proved',
    );
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.solution.answerTex).toBe(task.expected);
    expect(holds(outcome.snapshot, outcome.store[outcome.candidate.root.app].outputs[outcome.candidate.root.output])).toBe(true);
    expect(
      Object.keys(outcome.snapshot.points).filter((id) => outcome.snapshot.points[id].origin === 'auxiliary').length,
    ).toBeLessThanOrEqual(3);
    expect(outcome.attempts.length).toBeLessThanOrEqual(prepared.plans.length);
  });
  it('replays unequal native dimensions, target reversal and renamed source roles', () => {
    for (const [params, ids] of [
      [{ a: '2', b: '3', c: '5' }, ['C1', 'B', 'A']],
      [{ a: '1/7', b: 'sqrt(2)', c: '9' }, ['D1', 'A1', 'C']],
    ] as const) {
      const scene = templateScene('box', params),
        rename = new Map(scene.points.map((point, index) => [point.id, `native-${7 - index}`]));
      scene.points.forEach((point, index) => {
        point.id = rename.get(point.id)!;
        point.name = `Teacher${index}`;
      });
      scene.points.reverse();
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ids.map((id) => rename.get(id)!) } }),
        chapter: 'planimetry' as const,
        method: 'synthetic' as const,
      };
      const prepared = prepareMeasure('triangle-area', input);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      const outcome = solvePreparedMeasure(prepared);
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.proof.context).toEqual(prepared.context);
      expect(holds(outcome.snapshot, outcome.store[outcome.candidate.root.app].outputs[outcome.candidate.root.output])).toBe(true);
      expect(outcome.rendered.names).toMatchObject(
        Object.fromEntries(
          scene.points.filter((point) => ids.map((id) => rename.get(id)).includes(point.id)).map((point) => [point.id, point.name]),
        ),
      );
    }
  });
});
