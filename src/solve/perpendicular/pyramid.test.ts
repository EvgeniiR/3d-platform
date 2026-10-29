import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vIsZero, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { resolvePlane, resolvePoint } from '../claim/truth';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { perpendicularOutcome, PERPENDICULAR_ACTIVATION_ENABLED } from '../perpendicularPublic';
import { preparePerpendicular } from './prepare';
import { PERPENDICULAR_RULES } from './registry';
import { perpendicularGoalPolicy, solvePreparedPerpendicular } from './solve';
import type { PerpendicularKind } from './types';

// Independent school references fixed before search tuning: the centre bisects the diagonals;
// the height is normal to the base; two intersecting perpendicular directions give a normal.
// A plane containing that normal is perpendicular to the target plane.
const references: { kind: PerpendicularKind; slots: Record<string, string[]>; ceiling: number }[] = [
  { kind: 'prove-lines-perpendicular', slots: { l1: ['A', 'C'], l2: ['B', 'D'] }, ceiling: 3 },
  { kind: 'prove-line-plane-perpendicular', slots: { line: ['A', 'C'], plane: ['S', 'B', 'D'] }, ceiling: 4 },
  { kind: 'prove-line-plane-perpendicular', slots: { line: ['B', 'D'], plane: ['S', 'A', 'C'] }, ceiling: 4 },
  { kind: 'prove-planes-perpendicular', slots: { plane1: ['S', 'A', 'C'], plane2: ['A', 'B', 'C'] }, ceiling: 4 },
  { kind: 'prove-planes-perpendicular', slots: { plane1: ['S', 'B', 'D'], plane2: ['A', 'B', 'C'] }, ceiling: 4 },
  { kind: 'prove-planes-perpendicular', slots: { plane1: ['S', 'A', 'C'], plane2: ['S', 'B', 'D'] }, ceiling: 5 },
];
afterEach(() => setAppLocale('ru'));

describe('source-derived perpendicular square-pyramid criteria', () => {
  it.each(references)('searches, independently replays and prints $kind $slots', (reference) => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '9' });
    const input = { ...assembleSolveInput({ scene, slots: reference.slots }), method: 'synthetic' as const };
    const prepared = preparePerpendicular(reference.kind, input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(stableKey(prepared));
    const outcome = solvePreparedPerpendicular(prepared, { rules: PERPENDICULAR_RULES });
    expect(
      outcome.status,
      stableKey(
        outcome.status !== 'proved'
          ? { status: outcome.status, error: 'error' in outcome ? outcome.error : '', reason: 'reason' in outcome ? outcome.reason : '' }
          : { stats: outcome.stats },
      ),
    ).toBe('proved');
    if (outcome.status !== 'proved') throw Error(stableKey(outcome));
    expect(outcome.stats.proposals).toBeGreaterThan(0);
    expect(outcome.stats.expansions).toBeGreaterThan(0);
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: perpendicularGoalPolicy(outcome.snapshot, prepared.question),
      }),
    ).toMatchObject({ ok: true });
    const introductions = outcome.proof.applications.flatMap((a) => a.introduces);
    expect(introductions.length).toBeLessThanOrEqual(1);
    if (!introductions.length) {
      // The original square-diagonals theorem can directly prove the two native diagonals perpendicular.
      expect(reference.kind).toBe('prove-lines-perpendicular');
      expect(['square.diagonals', 'square.diagonal-directions']).toContain(
        outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)?.rule,
      );
    }
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(reference.ceiling);
    // The exact oracle is consulted only after source admission, search and fresh replay succeed.
    const direction = (line: readonly string[]) => vSub(resolvePoint(outcome.snapshot, line[1])!, resolvePoint(outcome.snapshot, line[0])!);
    const q = prepared.question;
    if (q.kind === 'prove-lines-perpendicular') expect(radIsZero(vDot(direction(q.first), direction(q.second)))).toBe(true);
    else if (q.kind === 'prove-line-plane-perpendicular')
      expect(vIsZero(vCross(direction(q.line), resolvePlane(outcome.snapshot, q.plane)!.normal))).toBe(true);
    else
      expect(radIsZero(vDot(resolvePlane(outcome.snapshot, q.first)!.normal, resolvePlane(outcome.snapshot, q.second)!.normal))).toBe(true);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const publicResult = perpendicularOutcome(reference.kind, input);
      expect(publicResult?.ok).toBe(true);
      if (!publicResult?.ok) throw Error(stableKey(publicResult));
      expect(publicResult.solution.steps.length).toBeLessThanOrEqual(reference.ceiling);
      for (const step of publicResult.solution.steps) {
        expect(step.note!.length).toBeGreaterThan(0);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.cues.length).toBeGreaterThan(0);
        expect(step.lines.reduce((n, row) => n + row.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
        if (locale === 'en') expect([step.title, step.note].join(' ')).not.toMatch(/[А-Яа-я]/);
      }
    }
    expect(PERPENDICULAR_ACTIVATION_ENABLED).toBe(true);
  });
});

function searched(kind: PerpendicularKind, input: ReturnType<typeof assembleSolveInput>) {
  const task = preparePerpendicular(kind, { ...input, method: 'synthetic' });
  expect(task.status).toBe('ready');
  if (task.status !== 'ready') throw Error(stableKey(task));
  const result = solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES });
  expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(
    replay(result.snapshot, result.candidate, result.store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: perpendicularGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
  const d = (line: readonly string[]) => vSub(resolvePoint(result.snapshot, line[1])!, resolvePoint(result.snapshot, line[0])!);
  const q = task.question;
  if (q.kind === 'prove-lines-perpendicular') expect(radIsZero(vDot(d(q.first), d(q.second)))).toBe(true);
  else if (q.kind === 'prove-line-plane-perpendicular')
    expect(vIsZero(vCross(d(q.line), resolvePlane(result.snapshot, q.plane)!.normal))).toBe(true);
  else expect(radIsZero(vDot(resolvePlane(result.snapshot, q.first)!.normal, resolvePlane(result.snapshot, q.second)!.normal))).toBe(true);
  for (const attempt of result.attempts) expect(attempt.found.stats.proposals).toBeLessThanOrEqual(attempt.allocatedLimits.proposals);
  return { task, result };
}

describe('square-pyramid source scope and exact invariants', () => {
  it('sweeps positive dimensions, cyclic field rotations, reversed face order and teacher names', () => {
    for (const a of ['1/3', 'sqrt(2)', '6', '13'])
      for (const h of ['1/5', 'sqrt(3)', '9']) {
        for (const [index, reference] of references.entries()) {
          const scene = templateScene('pyramid', { n: '4', a, h });
          scene.points.reverse();
          scene.points.forEach((p) => (p.name = `Teacher${p.id}LongName`));
          const slots = Object.fromEntries(
            Object.entries(reference.slots).map(([field, ids]) => {
              const rotated = [...ids.slice(index % ids.length), ...ids.slice(0, index % ids.length)];
              return [field, index % 2 ? rotated.reverse() : rotated];
            }),
          );
          const input = assembleSolveInput({ scene, slots });
          input.faces?.reverse();
          const { result } = searched(reference.kind, input);
          expect(result.visibleSteps).toBeLessThanOrEqual(reference.ceiling);
          expect(result.solution.answerText).toContain('Teacher');
          expect(new Set(result.solution.steps.map((s) => s.title)).size).toBe(result.visibleSteps);
        }
      }
  });

  it('preserves exchanged plane fields, bounds fresh work and reuses checked evidence', () => {
    for (const reference of references.filter((r) => r.kind === 'prove-planes-perpendicular')) {
      const scene = templateScene('pyramid', { n: '4', a: 'sqrt(2)', h: '11/3' });
      const slots = { plane1: [...reference.slots.plane2].reverse(), plane2: [...reference.slots.plane1].reverse() };
      const input = assembleSolveInput({ scene, slots });
      const fresh = preparePerpendicular(reference.kind, { ...input, method: 'synthetic' });
      if (fresh.status !== 'ready') throw Error(fresh.status);
      expect(solvePreparedPerpendicular(fresh, { rules: PERPENDICULAR_RULES, limits: { proposals: 1 } }).status).toBe('not-found');
      const { task, result } = searched(reference.kind, input);
      expect(result.visibleSteps).toBeLessThanOrEqual(reference.ceiling);
      expect(solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES, limits: { proposals: 1 } }).status).toBe('proved');
    }
  });

  it('uses either authored diagonal midpoint as the height foot, with no paid construction', () => {
    for (const [a, b] of [
      ['A', 'C'],
      ['D', 'B'],
    ]) {
      const scene = templateScene('pyramid', { n: '4', a: '7/3', h: 'sqrt(5)' });
      scene.points.push({ id: 'O', name: 'Teacher centre', role: 'aux', def: { kind: 'on-line', a, b, t: '1/2' } });
      for (const reference of [
        { kind: 'prove-line-plane-perpendicular', slots: { line: ['S', 'O'], plane: ['D', 'C', 'B'] } },
        ...['A', 'B', 'C', 'D'].map((p) => ({ kind: 'prove-lines-perpendicular', slots: { l1: ['O', 'S'], l2: ['O', p] } })),
      ] as { kind: PerpendicularKind; slots: Record<string, string[]> }[]) {
        const input = assembleSolveInput({ scene, slots: reference.slots });
        const { result } = searched(reference.kind, input);
        expect(result.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
        expect(result.proof.applications.some((app) => app.rule === 'regular.centre')).toBe(true);
        expect(
          result.proof.applications.some(
            (app) => app.binding.kind === 'source.admit' && result.snapshot.sources[app.binding.source].origin.kind === 'point-definition',
          ),
        ).toBe(true);
        const o = resolvePoint(result.snapshot, 'O')!,
          s = resolvePoint(result.snapshot, 'S')!;
        if (reference.kind === 'prove-line-plane-perpendicular') {
          const root = result.value;
          if (root.kind !== 'line-perp-plane') throw Error(root.kind);
          expect(vIsZero(vCross(vSub(s, o), resolvePlane(result.snapshot, root.plane)!.normal))).toBe(true);
        } else {
          const root = result.value;
          if (root.kind !== 'orthogonal-directions') throw Error(root.kind);
          const d = (line: readonly string[]) => vSub(resolvePoint(result.snapshot, line[1])!, resolvePoint(result.snapshot, line[0])!);
          expect(radIsZero(vDot(d(root.first), d(root.second)))).toBe(true);
        }
        expect(result.visibleSteps).toBeLessThanOrEqual(3);
        expect(result.solution.steps.every((s) => s.defines === undefined)).toBe(true);
      }
    }
  });

  it('rejects false claims, unrelated carriers, non-square sources and fabricated centre coordinates', () => {
    for (const [kind, slots] of [
      ['prove-lines-perpendicular', { l1: ['A', 'C'], l2: ['A', 'B'] }],
      ['prove-line-plane-perpendicular', { line: ['A', 'C'], plane: ['S', 'A', 'B'] }],
      ['prove-planes-perpendicular', { plane1: ['S', 'A', 'B'], plane2: ['A', 'B', 'C'] }],
      ['prove-planes-perpendicular', { plane1: ['A', 'B', 'C'], plane2: ['A', 'C', 'D'] }],
    ] as const) {
      const input = {
        ...assembleSolveInput({
          scene: templateScene('pyramid', { n: '4', a: '6', h: '9' }),
          slots: Object.fromEntries(Object.entries(slots).map(([field, ids]) => [field, [...ids]])),
        }),
        method: 'synthetic' as const,
      };
      expect(preparePerpendicular(kind, input)).toMatchObject({ status: 'outside-framework', reason: 'configuration' });
      expect(perpendicularOutcome(kind, input)?.ok).toBe(false);
    }
    const reference = references[0];
    for (const scene of [
      templateScene('pyramid', { n: '3', a: '6', h: '9' }),
      templateScene('parallelogram-pyramid', { a: '6', b: '8', h: '9', angle: '90' }),
    ]) {
      const input = assembleSolveInput({ scene, slots: { line: ['A', 'B'], plane: ['A', 'B', 'C'] } });
      expect(preparePerpendicular('prove-line-plane-perpendicular', input).status).toBe('outside-framework');
    }
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '9' });
    scene.template!.params.a = '8';
    expect(preparePerpendicular(reference.kind, assembleSolveInput({ scene, slots: reference.slots })).status).toBe('outside-framework');
    const fake = templateScene('pyramid', { n: '4', a: '6', h: '9' });
    fake.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    expect(
      preparePerpendicular(
        'prove-line-plane-perpendicular',
        assembleSolveInput({ scene: fake, slots: { line: ['S', 'O'], plane: ['A', 'B', 'C'] } }),
      ),
    ).toMatchObject({ status: 'outside-framework', reason: 'closure' });
  });

  it('requires every searched proof application and refuses stale authored point data', () => {
    const reference = references[1],
      scene = templateScene('pyramid', { n: '4', a: '6', h: '9' });
    const input = assembleSolveInput({ scene, slots: reference.slots }),
      { task, result } = searched(reference.kind, input);
    for (const app of result.proof.applications) {
      const store = { ...result.store };
      delete store[app.id];
      expect(
        replay(result.snapshot, result.candidate, store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: perpendicularGoalPolicy(result.snapshot, task.question),
        }).ok,
      ).toBe(false);
    }
    input.slots.line[0] = { ...input.slots.line[0], name: 'Stale supplied name' };
    expect(preparePerpendicular(reference.kind, input)).toMatchObject({ status: 'invalid-input', reason: 'point-mismatch' });
  });
});
