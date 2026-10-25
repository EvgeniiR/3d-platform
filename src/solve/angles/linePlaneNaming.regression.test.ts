import { afterEach, describe, expect, it } from 'vitest';
import { DEEP, sweepSize, localesFor } from '../../test/deep.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { radToNumber } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { vEq } from '../../math/vec3';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import type { PointDefinition } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import type { SolveInput } from '../types';
import { angleMethodPolicy } from './methodPolicy';
import { prepareAngle } from './prepare';
import { ANGLE_RULES } from './registry';
import { solveAngle, solvePreparedAngle } from './solve';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

function source(a = '4', variant = 'native'): SolveInput {
  const task = LIBRARY.find((entry) => entry.id === 'cube-line-plane')!;
  const loaded = loadLibraryTask({ ...task, template: { ...task.template, params: { a } } });
  if (!loaded.ok) throw Error(loaded.error);
  const { scene } = loaded.loaded;
  if (variant === 'reserved')
    scene.points.push({ id: 'teacher-H', name: 'H', role: 'aux', def: { kind: 'coords', x: '11', y: '12', z: '13' } });
  if (variant === 'renamed') {
    scene.points.forEach((point, index) => {
      point.name = `T${index + 1}`;
    });
    scene.points.reverse();
  }
  return assembleSolveInput({
    ...loaded.loaded,
    taskKind: task.kind,
    statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
  });
}
afterEach(() => setAppLocale('ru'));

describe('source-derived named line-plane sine argument', () => {
  it('keeps three unequal face-diagonal calculations complete within the existing step and row bounds', () => {
    // The default tier takes two values of `a`, one of `c`, and renders the authored names in Russian and the renamed ones in English.
    for (const a of sweepSize([2, 5], [2, 3, 5]))
      for (const b of [4, 7])
        for (const c of sweepSize([6], [6, 9]))
          for (const renamed of [false, true]) {
            const scene = templateScene('box', { a: String(a), b: String(b), c: String(c) });
            if (renamed) {
              scene.points.forEach((point, index) => {
                point.name = `M${index + 1}`;
              });
              scene.points.reverse();
            }
            const source = assembleSolveInput({
              scene,
              taskKind: 'angle-line-plane',
              slots: { line: ['B', 'B1'], plane: ['B', 'D', 'C1'] },
            });
            // For B=(a,0,0), D=(0,b,0), C1=(a,b,c), the normal is (bc,ac,-ab).
            const sineSquared = (a * a * b * b) / (b * b * c * c + a * a * c * c + a * a * b * b);
            for (const method of ['synthetic', 'volume'] as const)
              for (const locale of DEEP ? (['ru', 'en'] as const) : ([renamed ? 'en' : 'ru'] as const)) {
                setAppLocale(locale);
                const input = { ...source, method };
                const prepared = prepareAngle('angle-line-plane', input);
                if (prepared.status !== 'ready') throw Error(prepared.status);
                // Retain the named-foot volume rival even when the complete perpendicular-section proof is cheaper.
                const found = solvePreparedAngle(
                  { ...prepared, plans: prepared.plans.filter((plan) => plan.recipe.id === 'line-plane.box-lateral-volume') },
                  { rules: ANGLE_RULES },
                );
                expect(found.status, `${a}/${b}/${c}/${renamed}/${method}/${locale}`).toBe('proved');
                if (found.status !== 'proved') throw Error(found.status);
                expect(radToNumber(found.value.cosSquared)).toBeCloseTo(1 - sineSquared, 12);
                const result = solve('angle-line-plane', input);
                if (!result.ok) throw Error(result.error);
                expect(result.solution.steps.length).toBeLessThanOrEqual(16);
                const calculations = result.solution.steps.filter((step) => /\\cdot|\^2|\^\{2\}/.test(step.lines.join('')));
                expect(calculations.length).toBeGreaterThan(0);
                for (const step of result.solution.steps) {
                  expect(step.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
                  expect(step.note?.length ?? 0).toBeLessThanOrEqual(340);
                }
                // Given lengths and complete substitutions may occupy separate bounded paragraphs.
                expect(found.proof.applications.filter((app) => app.rule === 'metric.pythagoras')).toHaveLength(3);
              }
          }
  }, 60000);

  it('preserves H07/H08 answers and names the projected ray before taking its sine across scales and names', () => {
    for (const a of ['1/3', '1', '4', '17/2'])
      for (const variant of ['native', 'reserved', 'renamed'])
        for (const method of ['synthetic', 'volume'] as const)
          for (const locale of localesFor(localeTurn++)) {
            setAppLocale(locale);
            const input = { ...source(a, variant), method, scale: a === '1' ? SYMBOL_SCALE : null };
            const prepared = prepareAngle('angle-line-plane', input);
            if (prepared.status !== 'ready') throw Error(prepared.status);
            const found = solvePreparedAngle(
              { ...prepared, plans: prepared.plans.filter((plan) => plan.recipe.id === 'line-plane.box-lateral-volume') },
              { rules: ANGLE_RULES },
            );
            expect(found.status, `${a}/${variant}/${method}/${locale}: ${'error' in found ? found.error : found.status}`).toBe('proved');
            if (found.status !== 'proved') throw Error(found.status);
            expect(found.planId).toBe('line-plane.box-lateral-volume');
            const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!;
            if (root.binding.kind !== 'angle.line-plane-distance' || !root.binding.foot) throw Error('Missing named foot');
            const { far, foot, plane } = root.binding;
            expect(root.introduces).toEqual([foot]);
            expect(root.outputs).toContainEqual({ kind: 'foot-plane', point: far, foot, plane });
            expect(found.value.cosSquared).toEqual(parseExact('2/3'));
            // The retained rival may trade metadata cost for less complete mathematical work (D-100).
            expect(
              replay(found.snapshot, found.candidate, found.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
                context: found.proof.context,
                goalPolicy: angleMethodPolicy(found.snapshot, prepared.question, 'volume'),
              }).ok,
            ).toBe(true);
            const publicResult = solve('angle-line-plane', input);
            expect(publicResult.ok).toBe(true);
            if (!publicResult.ok) throw Error(publicResult.error);
            expect(publicResult.solution.answerTex).toBe(found.solution.answerTex);
            // The symbolic-scale convention prepends one normalization card that belongs to no proof.
            expect(publicResult.solution.steps.some((step) => step.id === 'scale-normalization')).toBe(a === '1');
            expect(
              publicResult.solution.steps.filter((step) => step.id !== 'scale-normalization').length,
              `${a}/${variant}/${method}/${locale}: ${JSON.stringify(publicResult.solution.steps.map(({ title, lines }) => ({ title, lines })))}`,
            ).toBeLessThanOrEqual(method === 'volume' ? 9 : 7);
            if (publicResult.diagnostics?.kind !== 'semantic-proof') throw Error('Missing public proof');
            const publicProof = publicResult.diagnostics.proof,
              publicRoot = publicProof.applications.find((app) => app.id === publicProof.root.app)!.binding;
            const ray =
              publicRoot.kind === 'angle.line-plane-section'
                ? { at: publicRoot.at, far: publicRoot.far, projected: publicRoot.along }
                : (publicRoot.kind === 'angle.line-plane-distance' || publicRoot.kind === 'angle.line-plane-projection') && publicRoot.foot
                  ? { at: publicRoot.at, far: publicRoot.far, projected: publicRoot.foot }
                  : null;
            if (!ray) throw Error('Missing named projected ray');
            const step = publicResult.solution.steps.at(-1)!;
            const footCue = step.cues.find((cue) => cue.kind === 'point' && vEq(cue.at, publicProof.points[ray.projected]));
            expect(footCue?.kind === 'point' && footCue.label).toBeTruthy();
            if (variant === 'reserved') expect(footCue?.kind === 'point' && footCue.label).not.toBe('H');
            expect(step.lines.findIndex((line) => line.includes('\\perp'))).toBeLessThan(
              // The ratio of the angle is its sine, or its tangent where the answer is written with arctg.
              step.lines.findIndex((line) => line.includes('\\sin') || line.includes('\\operatorname{tg}')),
            );
            expect(step.lines.some((line) => /\\varphi=\\angle [^(]/.test(line))).toBe(true);
            expect(found.solution.steps.at(-1)!.note).toMatch(
              locale === 'en' ? /projection of.*right triangle/ : /проекция.*прямоугольном треугольнике/,
            );
            expect(
              step.cues.some(
                (cue) =>
                  cue.kind === 'angle' &&
                  vEq(cue.at, publicProof.points[ray.at]) &&
                  vEq(cue.toward1, publicProof.points[ray.far]) &&
                  vEq(cue.toward2, publicProof.points[ray.projected]),
              ),
            ).toBe(true);
            for (const row of publicResult.solution.steps) {
              expect(row.note?.length ?? 0).toBeLessThanOrEqual(340);
              expect(row.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
              if (locale === 'en') expect(row.note).not.toMatch(/[\u0400-\u04ff]/);
            }
          }
  }, 60000);

  it('rejects forged feet, missing metric or incidence premises, and an unowned construction on fresh replay', () => {
    const input = { ...source(), method: 'volume' as const };
    const found = solveAngle('angle-line-plane', input, { rules: ANGLE_RULES });
    if (found.status !== 'proved') throw Error(found.status);
    const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!;
    if (root.binding.kind !== 'angle.line-plane-distance' || !root.binding.foot) throw Error('Missing named foot');
    const b = root.binding,
      foot = b.foot!,
      rule = ANGLE_RULES.find((item) => item.id === root.rule)!;
    const premises = root.premises.map((ref) => found.store[ref.app].outputs[ref.output]);
    for (let i = 0; i < premises.length; i++)
      expect(
        rule.check(
          found.snapshot,
          b,
          premises.filter((_, j) => i !== j),
        ),
      ).toBeNull();
    for (const wrong of [b.at, b.far, 'absent']) expect(rule.check(found.snapshot, { ...b, foot: wrong }, premises)).toBeNull();
    for (const definition of [
      { kind: 'foot-plane', point: b.at, plane: ['B', 'D', 'C1'] },
      { kind: 'foot-plane', point: b.far, plane: ['B', 'B', 'D'] },
      { kind: 'foot-line', point: b.far, line: ['B', 'D'] },
      { kind: 'fixed', position: found.proof.points[foot] },
    ] as PointDefinition[]) {
      const snapshot = freezeSnapshot({
        ...found.snapshot,
        points: { ...found.snapshot.points, [foot]: { ...found.snapshot.points[foot], definition } },
      });
      expect(rule.check(snapshot, b, premises)).toBeNull();
    }
    const orphan = application(found.snapshot, b, root.premises, root.outputs, []);
    const graph = candidate([...found.proof.applications.filter((app) => app.id !== root.id), orphan]);
    const prepared = prepareAngle('angle-line-plane', input);
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const options = { context: found.proof.context, goalPolicy: angleMethodPolicy(found.snapshot, prepared.question, 'volume') };
    const orphanReplay = replay(found.snapshot, graph.candidate, graph.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, options);
    expect(orphanReplay.ok).toBe(false);
    if (!orphanReplay.ok) expect(orphanReplay.error).toMatch(/absent from premise ancestry/);
    const duplicate = application(found.snapshot, b, [...root.premises, ref(root)], root.outputs, [foot]);
    const duplicateGraph = candidate([...found.proof.applications, duplicate]);
    const duplicateReplay = replay(
      found.snapshot,
      duplicateGraph.candidate,
      duplicateGraph.store,
      ANGLE_RULES,
      undefined,
      FIGURE_AUTHORITY,
      options,
    );
    expect(duplicateReplay.ok).toBe(false);
    if (!duplicateReplay.ok) expect(duplicateReplay.error).toMatch(/Conflicting construction ownership/);
    expect(auxiliaryId(found.snapshot.points[foot].definition)).toBe(foot);
    const tamperedScene = structuredClone(input.scene!);
    tamperedScene.points.find((point) => point.name === 'A1')!.def = { kind: 'coords', x: '0', y: '0', z: '5' };
    const stale = freezeSnapshot({ ...found.snapshot, admission: { ...found.snapshot.admission!, scene: tamperedScene } });
    expect(FIGURE_AUTHORITY.validate(stale)).toBe(false);
    expect(replay(stale, found.candidate, found.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
  });
});
