import { measurePlanId, measureRuleDemands } from '../measures/ruleDemands';
import { writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radAdd, radMul, RAD_ONE } from '../../math/rad';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { auditPublishedSolution, finalizePresentation } from '../claim/presentationFinalize';
import { replay } from '../claim/replay';
import { checkedTeachingQuality, scoreTeachingQuality, TEACHING_WEIGHTS } from '../claim/teachingQuality';
import type { LineRef, ProofSnapshot } from '../claim/types';
import { prepareMeasure } from '../measures/prepare';
import { measureOutcome } from '../measures/publicAdapter';
import { MEASURE_RULES } from '../measures/registry';
import { solvePreparedMeasure } from '../measures/solve';
import { renderMeasureSolution } from '../measures/templates';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import {
  compileTetraDivisionLength,
  reconstructTetraDivisionProof,
  tetraDivisionLengthRecipe,
  TETRA_DIVISION_RULES,
} from './tetraDivisionCompiler';
import { certifyTetraDivisionLength, checkTetraGramCertificate } from './tetraGramCertificate';

const target: LineRef = ['M', 'N'];
function fixture(t = '1/2', s = '1/2', reverse = false) {
  const scene = templateScene('general-tetrahedron', {
    baseMode: 'six-edges',
    a: '3',
    b: '4',
    c: '5',
    d: '12',
    e: 'sqrt(153)',
    f: 'sqrt(160)',
  });
  scene.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: reverse ? 'B' : 'A', b: reverse ? 'A' : 'B', t } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'D', t: s } },
  );
  const snapshot = createFigureSnapshot(scene, target, {}, {});
  if (!snapshot) throw Error('Invalid tetrahedron fixture');
  return { scene, snapshot };
}
function compiled(snapshot: ProofSnapshot, segment = target) {
  const result = compileTetraDivisionLength(snapshot, segment, PILOT_PROOF_CONTEXT);
  if (result.status !== 'compiled') throw Error(JSON.stringify(result));
  return result.result;
}
afterEach(() => setAppLocale('ru'));

describe('source-bound tetrahedron division compiler', () => {
  it('replays the midpoint identity from six metric sources and two authored definitions', () => {
    const { snapshot } = fixture(),
      result = compiled(snapshot),
      certificate = result.certificate;
    expect(certificate.value).toEqual(q('169/4'));
    expect(certificate.scalePower).toBe(2);
    expect(checkTetraGramCertificate(snapshot, certificate)).toBe(true);
    expect(result.proof.applications.filter((app) => app.rule === 'source.admit')).toHaveLength(8);
    expect(result.proof.applications.filter((app) => app.rule === 'metric.affine-length')).toHaveLength(3);
    expect(result.proof.context).toEqual(PILOT_PROOF_CONTEXT);
    expect(result.demands.flatMap(({ facts }) => facts).some((fact) => fact.kind === 'length-sq' && 'value' in fact)).toBe(false);
    expect(
      replay(snapshot, result.candidate, result.store, TETRA_DIVISION_RULES, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT })
        .ok,
    ).toBe(true);
    for (const app of result.proof.applications) {
      const store = { ...result.store };
      delete store[app.id];
      expect(
        replay(snapshot, result.candidate, store, TETRA_DIVISION_RULES, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
      ).toBe(false);
    }
    const quality = checkedTeachingQuality(snapshot, result.proof, MEASURE_RULES);
    expect(quality.unknown).toEqual([]);
    expect(scoreTeachingQuality(quality, TEACHING_WEIGHTS)).not.toBeNull();
  });
  it('preserves internal and exterior shares across a small exact parameter grid', () => {
    for (const t of ['-1', '1/3', '1/2', '2/3', '3/2'])
      for (const s of ['-1', '1/3', '1/2', '2/3', '3/2']) {
        const { snapshot } = fixture(t, s),
          result = compiled(snapshot);
        expect(checkTetraGramCertificate(snapshot, result.certificate)).toBe(true);
        expect(result.proof.applications.at(-1)?.outputs[0]).toMatchObject({ kind: 'length-sq', value: result.certificate.value });
        const expected = radAdd(
          radAdd(radMul(q('9'), radMul(q(t), q(t))), radMul(q('16'), radMul(q(`1-(${s})`), q(`1-(${s})`)))),
          radMul(q('144'), radMul(q(s), q(s))),
        );
        expect(result.certificate.value).toEqual(expected);
      }
  });
  it('preserves target reversal and authored carrier orientation', () => {
    const direct = compiled(fixture('1/3').snapshot),
      reversed = compiled(fixture('2/3', '1/2', true).snapshot, ['N', 'M']);
    expect(direct.certificate.value).toEqual(reversed.certificate.value);
    expect(reversed.certificate.segment).toEqual(['M', 'N']);
    expect(
      reversed.proof.applications.some(
        (app) => app.binding.kind === 'metric.affine-length' && app.binding.a === 'B' && app.binding.b === 'A',
      ),
    ).toBe(true);
  });
  it('reconstructs every opposite-edge pairing while keeping the authored carrier directions', () => {
    for (const [a, b, c, d] of [
      ['A', 'B', 'C', 'D'],
      ['A', 'C', 'B', 'D'],
      ['A', 'D', 'B', 'C'],
    ]) {
      const { scene } = fixture();
      scene.points.find((point) => point.id === 'M')!.def = { kind: 'on-line', a: b, b: a, t: '1/3' };
      scene.points.find((point) => point.id === 'N')!.def = { kind: 'on-line', a: d, b: c, t: '2/3' };
      const snapshot = createFigureSnapshot(scene, target, {}, {})!,
        result = compiled(snapshot, ['N', 'M']);
      expect(checkTetraGramCertificate(snapshot, result.certificate)).toBe(true);
      expect(result.proof.applications.filter((app) => app.rule === 'metric.affine-length')).toHaveLength(3);
      const formatted = finalizePresentation(
        renderMeasureSolution(snapshot, result.proof, MEASURE_RULES, { kind: 'segment-length', segment: target }),
        result.proof,
        snapshot,
      );
      expect(formatted.derivation.gaps).toEqual([]);
    }
  });
  it('does not borrow omitted sources when the linear certificate is simpler than the reconstruction grammar', () => {
    const { snapshot } = fixture('0'),
      omitted = Object.entries(snapshot.sources).find(
        ([, source]) => source.claim.kind === 'length-sq' && source.claim.segment.join(',') === 'A,B',
      )![0],
      result = certifyTetraDivisionLength(
        snapshot,
        target,
        Object.keys(snapshot.sources).filter((source) => source !== omitted),
      );
    expect(result.status).toBe('certified');
    if (result.status !== 'certified') throw Error(result.status);
    expect(checkTetraGramCertificate(snapshot, result.certificate)).toBe(true);
    expect(reconstructTetraDivisionProof(snapshot, result.certificate, PILOT_PROOF_CONTEXT)).toEqual({
      status: 'unsupported',
      reason: 'reconstruction',
    });
  });
  it('rejects source, carrier, coefficient and output mutations instead of reading the realization', () => {
    const { snapshot } = fixture(),
      certificate = compiled(snapshot).certificate,
      withoutMetric = Object.keys(snapshot.sources).filter((id) => id !== certificate.metrics[0].source),
      withoutDefinition = Object.keys(snapshot.sources).filter((id) => id !== certificate.definitions[0]);
    expect(certifyTetraDivisionLength(snapshot, target, withoutMetric).status).toBe('underdetermined');
    expect(certifyTetraDivisionLength(snapshot, target, withoutDefinition)).toEqual({ status: 'unsupported', reason: 'division' });
    expect(checkTetraGramCertificate(snapshot, { ...certificate, value: radAdd(certificate.value, RAD_ONE) })).toBe(false);
    expect(
      checkTetraGramCertificate(snapshot, {
        ...certificate,
        metrics: certificate.metrics.map((entry, at) => (at ? entry : { ...entry, multiplier: radAdd(entry.multiplier, RAD_ONE) })),
      }),
    ).toBe(false);
    expect(checkTetraGramCertificate(snapshot, { ...certificate, segment: ['A', 'N'] })).toBe(false);
    expect(
      checkTetraGramCertificate(snapshot, { ...certificate, definitions: [certificate.definitions[1], certificate.definitions[0]] }),
    ).toBe(false);
    const { id: _id, ...data } = snapshot,
      changed = structuredClone(data),
      source = changed.sources[certificate.metrics[0].source];
    if (source.claim.kind !== 'length-sq') throw Error('Missing metric source');
    changed.sources = { ...changed.sources, [certificate.metrics[0].source]: { ...source, claim: { ...source.claim, value: q('999') } } };
    const altered = freezeSnapshot(changed);
    expect(certifyTetraDivisionLength(altered, target)).toEqual({ status: 'invalid-input', reason: 'authority' });
    expect(checkTetraGramCertificate(altered, { ...certificate, snapshot: altered.id })).toBe(false);
  });
  it('keeps equal realized positions, another method and missing curriculum outside this compiler', () => {
    const { scene, snapshot } = fixture();
    scene.points.find((point) => point.id === 'M')!.def = { kind: 'coords', x: '3/2', y: '0', z: '0' };
    const fixed = createFigureSnapshot(scene, target, {}, {})!;
    expect(certifyTetraDivisionLength(fixed, target)).toEqual({ status: 'unsupported', reason: 'division' });
    expect(compileTetraDivisionLength(snapshot, target, { ...PILOT_PROOF_CONTEXT, method: 'volume' })).toEqual({
      status: 'unsupported',
      reason: 'method',
    });
    expect(
      compileTetraDivisionLength(snapshot, target, {
        ...PILOT_PROOF_CONTEXT,
        curriculum: { provenance: 'explicit', chapters: ['foundations'] },
      }),
    ).toEqual({ status: 'unsupported', reason: 'curriculum' });
  });
});

describe('ordinary measure competition and public explanation', () => {
  it('renders the compiled proof in both languages with actual theorem operands and measured coverage', () => {
    const { snapshot } = fixture(),
      result = compiled(snapshot),
      question = { kind: 'segment-length' as const, segment: target },
      before = stableKey(result);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const formatted = finalizePresentation(
        renderMeasureSolution(snapshot, result.proof, MEASURE_RULES, question),
        result.proof,
        snapshot,
      );
      expect(formatted.derivation.gaps).toEqual([]);
      expect(formatted.solution.answerTex).toContain('13');
      expect(Object.values(formatted.rendered.diagnostics).flat().sort()).toEqual(result.proof.applications.map((app) => app.id).sort());
      for (const step of formatted.solution.steps) {
        expect(step.cues.length).toBeGreaterThan(0);
        expect(step.note?.length ?? 0).toBeGreaterThan(0);
        if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
      }
      expect(formatted.solution.steps.flatMap((step) => step.lines).join('\n')).toMatch(/CM|MC/);
      expect(formatted.solution.steps.flatMap((step) => step.lines).join('\n')).toMatch(/DM|MD/);
    }
    expect(stableKey(result)).toBe(before);
  });
  it('explicitly compares a replayed and priced rival without enrolling it in default planning', () => {
    const { scene, snapshot } = fixture(),
      input = {
        ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: [...target] } }),
        method: 'synthetic' as const,
      },
      task = prepareMeasure('segment-length', input);
    if (task.status !== 'ready') throw Error(task.reason);
    expect(task.plans.some((plan) => measurePlanId(plan) === 'measure.length.affine-gram')).toBe(false);
    const recipe = tetraDivisionLengthRecipe(snapshot, target, task.context);
    if (!recipe) throw Error('Missing compiled measure adapter');
    const own = [{ recipe, snapshot }],
      prior = task.plans;
    expect(prior.length).toBeGreaterThan(0);
    const old = solvePreparedMeasure({ ...task, plans: prior }),
      added = solvePreparedMeasure({ ...task, plans: own }),
      combined = solvePreparedMeasure({ ...task, plans: [...task.plans, ...own] });
    for (const outcome of [old, added, combined]) {
      expect(outcome.status, 'error' in outcome ? outcome.error : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.value.squared).toEqual(q('169/4'));
      expect(outcome.selection?.mode).toBe('base');
      expect(outcome.selection?.unknownRules).toEqual([]);
      expect(outcome.derivation.gaps).toEqual([]);
    }
    if (old.status !== 'proved' || added.status !== 'proved' || combined.status !== 'proved') throw Error('Missing comparison');
    expect(combined.selection!.score).toBeLessThanOrEqual(old.selection!.score);
    if (process.env.R5_REPORT)
      writeFileSync(
        process.env.R5_REPORT,
        JSON.stringify(
          {
            base: '9f213cf53afcd79c92f5cb9484510174868545f4',
            prior: {
              plans: prior.map(measurePlanId),
              score: old.selection!.score,
              coverage: old.derivation.coverage,
              demands: prior.map((plan) => measureRuleDemands(plan).length),
              stats: old.stats,
              lines: old.solution.steps.map((step) => step.lines),
            },
            compiled: {
              score: added.selection!.score,
              coverage: added.derivation.coverage,
              steps: added.solution.steps.length,
              demands: own.map(({ recipe }) => recipe.demands.length),
              stats: added.stats,
              lines: added.solution.steps.map((step) => step.lines),
            },
            combined: { plan: combined.planId, score: combined.selection!.score, selection: combined.selection, stats: combined.stats },
          },
          null,
          2,
        ),
      );
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const outcome = measureOutcome('segment-length', input);
      expect(outcome?.ok).toBe(true);
      if (!outcome?.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Missing public proof');
      expect(auditPublishedSolution(outcome.solution, outcome.diagnostics).gaps).toEqual([]);
    }
  });
});
