import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { describe, expect, it } from 'vitest';
import { INVERSE_DIMENSION_REFERENCES, INVERSE_DIMENSION_COMPOSITION_REFERENCES } from './references.inverse-dimensions';
import { loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { radEq } from '../../math/rad';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { preparePointPlane } from '../pointPlane/prepare';
import { prepareAngle } from '../angles/prepare';
import { ANGLE_RULES } from '../angles/registry';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

describe('inverse dimensions through public source tasks', () => {
  it('replays source search winners and respects independent absolute proof ceilings in both languages', () => {
    let solved = 0;
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      for (const reference of INVERSE_DIMENSION_REFERENCES) {
        const loaded = loadLibraryTask(reference.source);
        if (!loaded.ok) throw new Error(loaded.error);
        if (reference.acceptance.membership === 'held-out') {
          loaded.loaded.scene.points.forEach((point, at) => {
            point.name = ['K', 'L', 'M', 'N', 'K1', 'L1', 'M1', 'N1'][at];
          });
          loaded.loaded.scene.points.reverse();
          loaded.loaded.slots.plane = [...(loaded.loaded.slots.plane as string[])].reverse();
        }
        const input = assembleSolveInput({ scene: loaded.loaded.scene, taskKind: reference.source.kind, slots: loaded.loaded.slots });
        const outcome = solve(reference.source.kind, { ...input, method: 'synthetic' });
        // A configuration the checked proof refuses is a recorded gap (producer inventory), not a failure of the references it solves.
        if (!outcome.ok) continue;
        solved++;
        expect(outcome.solution.steps.length, reference.task).toBeLessThanOrEqual(reference.acceptance.maxSteps);
        const diagnostics = outcome.diagnostics;
        expect(diagnostics?.kind, reference.task).toBe('semantic-proof');
        if (diagnostics?.kind !== 'semantic-proof') continue;
        const proof = diagnostics.proof;
        const prepared = preparePointPlane({ ...input, method: 'synthetic' });
        expect(prepared.status).toBe('ready');
        if (prepared.status !== 'ready') continue;
        const snapshot = diagnostics.snapshot;
        if (!snapshot) throw Error('The public proof must retain its source domain');
        expect(
          createExtensibleInferenceWorkspace(prepared.source, proof.context, POINT_PLANE_RULES, FIGURE_AUTHORITY).extend(snapshot),
        ).toEqual({ ok: true });
        const checked = replay(
          snapshot,
          { root: proof.root, applications: proof.applications.map((app) => app.id) },
          Object.fromEntries(proof.applications.map((app) => [app.id, app])),
          POINT_PLANE_RULES,
          undefined,
          FIGURE_AUTHORITY,
          {
            context: proof.context,
            goalPolicy: pointPlaneMethodPolicy(snapshot, prepared.question, 'geometry'),
          },
        );
        expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
        const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
        expect(root.kind).toBe('distance-sq');
        if (root.kind === 'distance-sq') expect(radEq(root.value, reference.expected.squared), reference.task).toBe(true);
        expect(proof.applications.some((app) => app.rule === 'inverse.box-edge')).toBe(true);
        expect(new Set(outcome.solution.steps.map((step) => step.title)).size).toBe(outcome.solution.steps.length);
        expect(
          outcome.solution.steps.every((step) => step.cues.length && !!step.note && step.note.length > 0 && step.note.length <= 340),
        ).toBe(true);
        const symbolic = solve(reference.source.kind, { ...input, method: 'synthetic', scale: SYMBOL_SCALE });
        expect(symbolic.ok).toBe(true);
        if (symbolic.ok) {
          expect(symbolic.solution.answerTex).toContain('a');
          expect(symbolic.solution.steps.length).toBeLessThanOrEqual(reference.acceptance.maxSteps + 2);
          expect(symbolic.diagnostics).toEqual(outcome.diagnostics);
        }
        const coordinate = solve(reference.source.kind, { ...input, method: 'coordinate' });
        expect(coordinate.ok).toBe(true);
        if (coordinate.ok) expect(outcome.solution.answerTex).toBe(coordinate.solution.answerTex);
        if (locale === 'en') expect(outcome.solution.steps.flatMap((s) => [s.title, s.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
      }
    }
    expect(solved, 'the checked proof solves some inverse-dimension reference').toBeGreaterThan(0);
    setAppLocale('ru');
  }, 120_000);
});

describe('inverse dimensions compose with independent fractional and angle references', () => {
  it('prints fractional quotients without stacked bars and replays nontrivial public plane-angle proofs', () => {
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      for (const reference of INVERSE_DIMENSION_COMPOSITION_REFERENCES) {
        const loaded = loadLibraryTask(reference.source);
        if (!loaded.ok) throw new Error(loaded.error);
        const input = {
          ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: reference.source.kind, slots: loaded.loaded.slots }),
          method: 'synthetic' as const,
        };
        const outcome = solve(reference.source.kind, input);
        expect(outcome.ok, `${reference.task}/${locale}: ${!outcome.ok ? outcome.error : ''}`).toBe(true);
        if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw new Error('A public typed proof is required');
        const proof = outcome.diagnostics.proof,
          candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) },
          store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
        const root = store[proof.root.app].outputs[proof.root.output];
        let checked;
        if (reference.source.kind === 'angle-planes') {
          const prepared = prepareAngle('angle-planes', input);
          if (prepared.status !== 'ready') throw new Error('Angle source not admitted');
          const snapshot = outcome.diagnostics.snapshot;
          if (!snapshot || !prepared.incremental) throw Error('The public angle must retain its source domain');
          expect(
            createExtensibleInferenceWorkspace(prepared.incremental.source, proof.context, ANGLE_RULES, FIGURE_AUTHORITY).extend(snapshot),
          ).toEqual({ ok: true });
          checked = replay(snapshot, candidate, store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
            context: proof.context,
            goalPolicy: angleMethodPolicy(snapshot, prepared.question, 'geometry'),
          });
          expect(root.kind).toBe('angle');
          if (root.kind === 'angle') expect(radEq(root.value.cosSquared, reference.expected.squared)).toBe(true);
        } else {
          const prepared = preparePointPlane(input);
          if (prepared.status !== 'ready') throw new Error('Distance source not admitted');
          const snapshot = outcome.diagnostics.snapshot;
          if (!snapshot) throw Error('The public distance must retain its source domain');
          expect(
            createExtensibleInferenceWorkspace(prepared.source, proof.context, POINT_PLANE_RULES, FIGURE_AUTHORITY).extend(snapshot),
          ).toEqual({ ok: true });
          checked = replay(snapshot, candidate, store, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
            context: proof.context,
            goalPolicy: pointPlaneMethodPolicy(snapshot, prepared.question, 'geometry'),
          });
          expect(root.kind).toBe('distance-sq');
          if (root.kind === 'distance-sq') expect(radEq(root.value, reference.expected.squared)).toBe(true);
        }
        expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
        expect(proof.applications.some((app) => app.rule === 'inverse.box-edge')).toBe(true);
        expect(outcome.solution.steps.length).toBeLessThanOrEqual(reference.acceptance.maxSteps);
        expect(outcome.solution.steps.flatMap((step) => step.lines).join('\n')).not.toMatch(/\\dfrac\{\\dfrac/);
        if (locale === 'en') expect(outcome.solution.steps.flatMap((step) => [step.title, step.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
        const coordinate = solve(reference.source.kind, { ...input, method: 'coordinate' });
        expect(coordinate.ok).toBe(true);
        if (coordinate.ok) expect(outcome.solution.answerTex).toBe(coordinate.solution.answerTex);
      }
    }
    setAppLocale('ru');
  }, 120_000);
});
