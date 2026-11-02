import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { application, q, ref, world } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof, auditSemanticPublication } from '../claim/semanticPublication';
import type { Application, Claim, ReplayedProof } from '../claim/types';
import { resolvePoint } from '../claim/truth';
import { SKEW_RULES } from './registry';
import { SKEW_RENDER_POLICY } from './renderPolicy';

/** Isolated presentation boundary: three exact right triangles, with no search or admission assertions. */
function calculations(longNames = false) {
  const base = world();
  const snapshot = freezeSnapshot({
    ...base,
    points: Object.fromEntries(
      Object.entries(base.points).map(([id, point]) => [id, { ...point, name: longNames ? `${id}1234567890` : id }]),
    ),
  });
  const source = application(
    snapshot,
    { kind: 'source.admit', source: 'edge' },
    [],
    ['B', 'C', 'D'].map((p): Claim => ({ kind: 'length-sq', segment: ['A', p], value: q('1') })),
  );
  const computations = [
    ['B', 'C'],
    ['B', 'D'],
    ['C', 'D'],
  ].map(([a, b]) =>
    application(
      snapshot,
      { kind: 'metric.pythagoras', at: 'A', a, b },
      [ref(source, ['B', 'C', 'D'].indexOf(a)), ref(source, ['B', 'C', 'D'].indexOf(b))],
      [{ kind: 'length-sq', segment: [a, b], value: q('2') }],
    ),
  );
  const area = application(
    snapshot,
    { kind: 'area.equilateral', triangle: ['B', 'C', 'D'] },
    computations.map((computation) => ref(computation)),
    [{ kind: 'triangle-area-sq', triangle: ['B', 'C', 'D'], value: q('3/4') }],
  );
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    applications: [source, ...computations, area],
    root: ref(area),
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false },
    cost: [source, ...computations, area].reduce(
      (cost, application) => cost + SKEW_RULES.find((rule) => rule.id === application.rule)!.cost,
      0,
    ),
  };
  return { snapshot, proof, source, computations, area };
}
const physical = (lines: readonly string[]) => lines.reduce((sum, line) => sum + line.split('\\\\').length, 0);
afterEach(() => setAppLocale('ru'));

describe('shared semantic presentation of skew-family calculations', () => {
  it.each(['ru', 'en'] as const)('preserves equal Pythagorean results and ordered theorem ownership in %s', (locale) => {
    setAppLocale(locale);
    const { snapshot, proof } = calculations();
    const plan = buildRenderPlan(snapshot, proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY });
    const result = renderSemanticProof(snapshot, proof, plan).rendered;
    expect(auditSemanticPublication(snapshot, proof, result, result.steps)?.gaps).toEqual([]);
    expect(result.steps.every((step) => physical(step.lines) <= 9)).toBe(true);
    for (const computation of proof.applications.slice(1))
      expect(
        result.semanticExplanation!.nodes.flatMap((node) => node.inferences).some((inference) => inference.owner === computation.id),
      ).toBe(true);
    expect(result.steps[0].note!.length).toBeLessThanOrEqual(340);
    expect(result.steps[0].cues.length).toBeGreaterThan(0);
    expect(Object.values(result.diagnostics).flat().sort()).toEqual(proof.applications.map((a) => a.id).sort());
    for (const line of result.steps[0].lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
  });
  it('bounds the real wrapped chain for long authored labels without changing the partition', () => {
    const f = calculations(true),
      short = calculations();
    const plan = buildRenderPlan(f.snapshot, f.proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY });
    expect(plan.blocks.length).toBe(buildRenderPlan(short.snapshot, short.proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY }).blocks.length);
    const rendered = renderSemanticProof(f.snapshot, f.proof, plan).rendered;
    expect(auditSemanticPublication(f.snapshot, f.proof, rendered, rendered.steps)?.gaps).toEqual([]);
    expect(rendered.steps.every((step) => physical(step.lines) <= 9 && step.note!.length <= 340)).toBe(true);
    const labels = rendered.steps.flatMap((step) => step.cues.flatMap((cue) => (cue.kind === 'point' ? [cue.label] : [])));
    for (const name of [rendered.names.A, rendered.names.C, rendered.names.D])
      expect(labels).toContain(name.replace(/([0-9])/g, (c) => '₀₁₂₃₄₅₆₇₈₉'[Number(c)]));
  });
  it('retains actual standalone givens and counts the given-length lines of an inline dimension', () => {
    const f = calculations();
    const proof = { ...f.proof, applications: [f.source], root: ref(f.source), cost: 0 };
    const plan = buildRenderPlan(f.snapshot, proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY });
    const result = renderSemanticProof(f.snapshot, proof, plan).rendered;
    expect(result.steps[0].lines).toEqual(['AB=1']);
  });
  it('rejects a changed arithmetic output that no longer matches its proof evidence', () => {
    const f = calculations();
    const changed: Application = { ...f.computations[2], outputs: [{ kind: 'length-sq', segment: ['C', 'D'], value: q('3') }] };
    const proof = { ...f.proof, applications: [f.source, ...f.computations.slice(0, 2), changed, f.area] };
    expect(() => {
      const plan = buildRenderPlan(f.snapshot, proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY });
      renderSemanticProof(f.snapshot, proof, plan);
    }).toThrow(/Foreign teaching premise|foreign conclusion evidence/);
  });
});
