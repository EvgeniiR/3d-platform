import { afterEach, describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, RuleBinding, RuleSpec } from '../claim/types';
import type { DistanceQuestion } from '../planning/distanceTypes';
import { definitionBox } from '../rules/definitionBoxPrism';
import { distanceToLine, projectionFootLine } from '../rules/distanceReadings';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { incidenceDefinition } from '../rules/pilotIncidence';
import { distancePerpendicular } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { NOTE_BUDGET } from '../types';
import { consumedSlots } from './math';
import { distanceFormulaProfile, renderDistanceSolution } from './distanceMath';

/** Actual rule applications are replayed once; composition tests need no search or invented theorem. */
function fixture(plane = false, zero = false) {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '4' }), ['A1', 'A', 'B'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
  const apps: Application[] = [],
    registered = new Map<string, RuleSpec>();
  const append = (rule: RuleSpec, binding: RuleBinding, premises: EvidenceRef[] = []) => {
    const claims = premises.map((premise) => apps.find((app) => app.id === premise.app)!.outputs[premise.output]);
    const checked = rule.check(snapshot, binding, claims);
    if (!checked) throw new Error(`Rejected real distance rendering fixture ${rule.id}`);
    const app = application(snapshot, binding, premises, checked.outputs, checked.introduces);
    apps.push(app);
    registered.set(rule.id, rule);
    return app;
  };
  const evidence = (app: Application, claim: Claim) => {
    const at = app.outputs.findIndex((output) => factKey(output) === factKey(claim));
    if (at < 0) throw new Error('Fixture needs an actual checked output');
    return ref(app, at);
  };
  let question: DistanceQuestion;
  if (zero) {
    const membership = append(incidenceDefinition, {
      kind: 'incidence.definition',
      point: 'A',
      carrier: { kind: 'line', line: ['A', 'B'] },
    });
    append(distanceToLine, { kind: 'distance.to-line', point: 'A', line: ['A', 'B'], foot: 'A' }, [ref(membership)]);
    question = { kind: 'distance-point-line', point: 'A', line: ['A', 'B'] };
  } else {
    const definition = append(definitionBox, { kind: 'definition.box', source: 'figure' });
    const source = Object.entries(snapshot.sources).find(
      ([, value]) => value.claim.kind === 'length-sq' && value.claim.segment.includes('A') && value.claim.segment.includes('A1'),
    )![0];
    const metric = append(sourceAdmit, { kind: 'source.admit', source });
    if (plane) {
      const membership = append(incidenceDefinition, {
        kind: 'incidence.definition',
        point: 'A',
        carrier: { kind: 'plane', plane: 'base' },
      });
      append(distancePerpendicular, { kind: 'distance.perpendicular', point: 'A1', foot: 'A', plane: 'base' }, [
        ref(membership),
        evidence(definition, { kind: 'line-perp-plane', line: ['A', 'A1'], plane: 'base' }),
        ref(metric),
      ]);
      question = { kind: 'distance-point-plane', point: 'A1', plane: 'base' };
    } else {
      const membership = append(incidenceDefinition, {
        kind: 'incidence.definition',
        point: 'A',
        carrier: { kind: 'line', line: ['A', 'B'] },
      });
      const foot = append(projectionFootLine, { kind: 'projection.foot-line', point: 'A1', line: ['A', 'B'], foot: 'A' }, [
        ref(membership),
        evidence(definition, { kind: 'orthogonal-directions', first: ['A', 'A1'], second: ['A', 'B'] }),
      ]);
      append(distanceToLine, { kind: 'distance.to-line', point: 'A1', line: ['A', 'B'], foot: 'A' }, [ref(foot), ref(metric)]);
      question = { kind: 'distance-point-line', point: 'A1', line: ['A', 'B'] };
    }
  }
  const input = candidate(apps),
    rules = [...registered.values()];
  const checked = replay(snapshot, input.candidate, input.store, rules, undefined, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
  });
  if (!checked.ok) throw new Error(checked.error);
  return { snapshot, proof: checked.proof, rules, question };
}

/** Replay the school arguments from their native givens, including every incidence premise. */

/** Fixed public certificates; recompute all outputs with real rules instead of searching. */

/** These positive-length school formulas have at most two terms in every physical row. */

afterEach(() => setAppLocale('ru'));

describe('shared checked distance presentation', () => {

  it('composes the same fragment and row policy for line, plane and source-free zero certificates', () => {
    for (const f of [fixture(), fixture(true), fixture(false, true)]) {
      const result = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
      const consumed = consumedSlots(f.proof);
      for (const block of result.plan.blocks) {
        const step = result.solution.steps.find((step) => step.id === block.id)!;
        expect(step.lines.length).toBeLessThanOrEqual(9);
        expect(step.lines.length).toBeLessThanOrEqual(
          block.applications.reduce((total, app) => total + distanceFormulaProfile(app, consumed), 0),
        );
        expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.cues.length).toBeGreaterThan(0);
        for (const formula of step.lines) expect(() => katex.renderToString(formula, { throwOnError: true })).not.toThrow();
        expect(step.view).toBeUndefined();
      }
      expect(result.solution.answerTex).not.toContain('\\,a');
      expect(result.rendered.names.A1).toBe('A1');
      expect(result.plan.cost).toBe(f.proof.cost);
    }
  });

  it('uses locale only at presentation and preserves plan identities and semantic labels', () => {
    const f = fixture();
    setAppLocale('ru');
    const ru = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
    setAppLocale('en');
    const en = renderDistanceSolution(f.snapshot, f.proof, f.rules, f.question);
    expect(en.plan).toEqual(ru.plan);
    expect(en.rendered.names).toEqual(ru.rendered.names);
    expect(en.solution.question).toMatch(/^Distance/);
    expect(en.solution.steps.map((step) => step.id)).toEqual(ru.solution.steps.map((step) => step.id));
  });

  it('rejects another target before rendering and accepts the reversed semantic line', () => {
    const f = fixture();
    expect(() =>
      renderDistanceSolution(f.snapshot, f.proof, f.rules, { kind: 'distance-point-line', point: 'D1', line: ['A', 'B'] }),
    ).toThrow('semantic question');
    expect(() =>
      renderDistanceSolution(f.snapshot, f.proof, f.rules, { kind: 'distance-point-line', point: 'A1', line: ['A', 'D'] }),
    ).toThrow('semantic question');
    expect(() =>
      renderDistanceSolution(f.snapshot, f.proof, f.rules, { kind: 'distance-point-line', point: 'A1', line: ['B', 'A'] }),
    ).not.toThrow();
  });
});
