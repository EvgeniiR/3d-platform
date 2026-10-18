import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vIsZero, vSub } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { resolvePlane, resolvePoint } from '../claim/truth';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { perpendicularOutcome } from '../perpendicularPublic';
import { preparePerpendicular } from './prepare';
import { PERPENDICULAR_RULES } from './registry';
import { perpendicularGoalPolicy, solvePreparedPerpendicular } from './solve';
import type { PerpendicularKind } from './types';

afterEach(() => setAppLocale('ru'));

function checked(kind: PerpendicularKind, input: ReturnType<typeof assembleSolveInput>) {
  const task = preparePerpendicular(kind, { ...input, method: 'synthetic' });
  expect(
    task.status,
    JSON.stringify({
      result: task.status === 'ready' ? 'ready' : task,
      template: input.scene?.template,
      fields: Object.fromEntries(Object.entries(input.slots).map(([key, points]) => [key, points.map((p) => p.id)])),
    }),
  ).toBe('ready');
  if (task.status !== 'ready') throw Error(JSON.stringify(task));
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
  for (const step of result.solution.steps) {
    expect(step.note!.length).toBeGreaterThan(0);
    expect(step.note!.length).toBeLessThanOrEqual(340);
    expect(step.cues.length).toBeGreaterThan(0);
  }
  return result;
}

describe('source-derived normal subcarriers', () => {
  it('proves native normals perpendicular to face diagonals, and preserves authored midpoint and ratio premises', () => {
    for (const a of ['1/3', 'sqrt(2)', '7'])
      for (const share of ['-1/3', '0', '1/5', '1/2', '4/3']) {
        const scene = templateScene('box', { a, b: '5', c: 'sqrt(3)' });
        scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: share } });
        scene.points.push({ id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
        scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
        scene.points.push({ id: 'L', name: 'L', role: 'aux', def: { kind: 'midpoint', a: 'N', b: 'K' } });
        for (const slots of [
          { l1: ['A', 'A1'], l2: ['A', 'C'] },
          { l1: ['M', 'A1'], l2: ['B', 'N'] },
          { l1: ['M', 'A1'], l2: ['B', 'L'] },
        ]) {
          const result = checked('prove-lines-perpendicular', assembleSolveInput({ scene, slots }));
          expect(result.proof.applications.some((app) => app.rule === 'perpendicular.plane-direction')).toBe(true);
        }
        const result = checked(
          'prove-line-plane-perpendicular',
          assembleSolveInput({ scene, slots: { line: ['M', 'A1'], plane: ['A', 'C', 'D'] } }),
        );
        expect(result.proof.applications.some((app) => app.rule === 'perpendicular.parallel-normal')).toBe(true);
        expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).not.toContain('\\parallel');
        expect(
          result.proof.applications.some(
            (app) => app.binding.kind === 'source.admit' && result.snapshot.sources[app.binding.source].origin.kind === 'point-definition',
          ),
        ).toBe(true);
      }
  });

  it('proves right regular prism normals and lateral faces against either base across the supported base sizes', () => {
    for (const n of ['3', '4', '6', '8', '12']) {
      const scene = templateScene('prism', { n, a: 'sqrt(2)', h: '7/3' });
      scene.points.push({ id: 'HalfHeight', name: 'T', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } });
      for (const [kind, slots] of [
        ['prove-lines-perpendicular', { l1: ['A', 'A1'], l2: ['B', 'C'] }],
        ['prove-lines-perpendicular', { l1: ['HalfHeight', 'A1'], l2: ['A', 'C'] }],
        ['prove-line-plane-perpendicular', { line: ['HalfHeight', 'A1'], plane: ['A1', 'B1', 'C1'] }],
        ['prove-planes-perpendicular', { plane1: ['A', 'B', 'B1'], plane2: ['A', 'B', 'C'] }],
      ] as [PerpendicularKind, Record<string, string[]>][])
        checked(kind, assembleSolveInput({ scene, slots }));
    }
  });

  it('keeps both localized school explanations and refuses false or fabricated affine premises', () => {
    const scene = templateScene('box', { a: '3', b: '5', c: '7' });
    scene.points.push({ id: 'M', name: 'Teacher M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } });
    const input = assembleSolveInput({ scene, slots: { line: ['A', 'M'], plane: ['A', 'B', 'C'] } });
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const result = perpendicularOutcome('prove-line-plane-perpendicular', { ...input, method: 'synthetic' });
      expect(result?.ok).toBe(true);
      if (result?.ok && locale === 'en')
        for (const step of result.solution.steps) expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-я]/);
    }
    expect(
      preparePerpendicular('prove-lines-perpendicular', assembleSolveInput({ scene, slots: { l1: ['A', 'M'], l2: ['A', 'C1'] } })).status,
    ).toBe('outside-framework');
    scene.points.find((p) => p.id === 'M')!.def = { kind: 'coords', x: '0', y: '0', z: '7/2' };
    expect(
      preparePerpendicular(
        'prove-line-plane-perpendicular',
        assembleSolveInput({ scene, slots: { line: ['A', 'M'], plane: ['A', 'B', 'C'] } }),
      ),
    ).toMatchObject({ status: 'outside-framework', reason: 'closure' });
  });
});
