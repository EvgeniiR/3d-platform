/** Public methods share checked trace constructions without sharing a coordinate fallback. */
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE } from '../math/dimension';
import { radEq, radFromInt } from '../math/rad';
import { solve } from './solvers';
import * as continuation from './traceSchoolContinuation';
import { noSearchDiagnostics } from './searchDiagnostics';
import { reviewedTraceInput } from './traceOptimization.testSupport';
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

it('exposes the same source-bound prism ratio through both public school entry points', () => {
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const { task, input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk');
    const geometric = solve(task.kind, { ...input, method: 'synthetic' });
    const traced = solve(task.kind, input);
    if (!geometric.ok || !traced.ok || geometric.diagnostics?.kind !== 'semantic-proof' || traced.diagnostics?.kind !== 'semantic-proof')
      throw Error('Expected both checked arguments');
    expect(geometric.diagnostics?.kind).toBe('semantic-proof');
    expect(geometric.diagnostics?.proof.applications).toEqual(traced.diagnostics?.proof.applications);
    expect(geometric.diagnostics?.proof.context.method).toBe('synthetic');
    expect(traced.diagnostics?.proof.context.method).toBe('traces');
    expect(geometric.solution.steps).toEqual(traced.solution.steps);
    const explanations = geometric.solution.steps.map(({ note, lines }) => JSON.stringify([note, lines]));
    expect(new Set(explanations).size).toBe(explanations.length);
    expect(geometric.solution.steps).toHaveLength(4);
    const lines = geometric.solution.steps.flatMap((step) => step.lines).join('\n');
    expect(lines).toContain('(B, M \\parallel NK)');
    expect(lines).not.toContain('∥');
    expect(geometric.solution.answerTex).toBe('AL:LC = 1:1');
    expect(geometric.solution.method).toBe('synthetic');
    expect(geometric.solution.argument).toBe('school');
    expect(geometric.search?.outcome).toBe('checked');
    if (locale === 'en') expect(geometric.solution.steps.every((step) => !/[А-Яа-яЁё]/.test(step.note!))).toBe(true);
  }
});

it('requires a checked whole-segment length and restores symbolic units on a public length question', () => {
  const { input } = reviewedTraceInput('supplement1-box-plane-cm-b1d');
  const result = solve('segment-plane-length', { ...input, method: 'synthetic', scale: SYMBOL_SCALE });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked length');
  const proof = result.diagnostics.proof;
  const root = proof.applications.find((app) => app.id === proof.root.app)!;
  expect(root.binding.kind).toBe('measure.trace-meeting');
  expect(root.premises.some((ref) => proof.applications.find((app) => app.id === ref.app)!.outputs[ref.output].kind === 'length-sq')).toBe(
    true,
  );
  expect(result.solution.steps.at(-1)!.id).toBe('scale-restore');
  expect(result.solution.answerTex).toContain('a');
});

it('retains failed school attempts and refuses synthetic dispatch while traces identify the coordinate continuation', () => {
  const { task, input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk');
  const failed = noSearchDiagnostics('trace-measure', 'outside-framework', 'measure-share');
  vi.spyOn(continuation, 'schoolSegmentPlaneContinuation').mockReturnValue({ ok: false, error: 'unsupported', search: failed });
  const geometric = solve(task.kind, { ...input, method: 'synthetic' });
  expect(geometric.ok).toBe(false);
  expect(geometric.search?.schoolAttempts).toContainEqual(failed);
  const traced = solve(task.kind, input);
  if (!traced.ok) throw Error(traced.error);
  expect(traced.solution.argument).toBe('traces-coordinate');
  expect(traced.search?.schoolAttempts).toContainEqual(failed);
  expect(traced.diagnostics?.kind).not.toBe('semantic-proof');
});

it('preserves explicitly saved trace routes and rejects changed source point definitions', () => {
  const { task, input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk');
  const first = solve(task.kind, { ...input, method: 'synthetic' });
  if (!first.ok || first.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked proof');
  const saved = solve(task.kind, { ...input, method: 'synthetic', route: first.solution.route });
  expect(saved.ok && saved.solution.answerTex).toBe(first.solution.answerTex);
  expect(saved.ok && saved.diagnostics?.proof).toEqual(first.diagnostics?.proof);
  const forged = structuredClone(input.scene!);
  forged.points.find((p) => p.id === 'M')!.def = { kind: 'on-line', a: 'A', b: 'A1', t: '1/3' };
  expect(solve(task.kind, { ...input, scene: forged, method: 'synthetic' }).ok).toBe(false);
  const proof = first.diagnostics!.proof;
  const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  expect(root.kind === 'length-ratio-sq' && radEq(root.value, radFromInt(1))).toBe(true);
});
