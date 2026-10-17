import katex from 'katex';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { application, q, ref, world } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { buildRenderPlan, renderProof } from '../claim/render';
import type { Application, Claim, ReplayedProof } from '../claim/types';
import { resolvePoint } from '../claim/truth';
import { createMathNames } from '../templates/math';
import { SKEW_RULES } from './registry';
import { SKEW_RENDER_POLICY, skewBlockProfile } from './renderPolicy';
import { createSkewTemplate } from './templates';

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
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    applications: [source, ...computations],
    root: ref(computations[2]),
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false },
    cost: 3,
  };
  return { snapshot, proof, source, computations };
}
const physical = (lines: readonly string[]) => lines.reduce((sum, line) => sum + line.split('\\\\').length, 0);
afterEach(() => setAppLocale('ru'));

describe('skew grouped mathematical fragments', () => {
  it.each(['ru', 'en'] as const)('shares equal Pythagorean arithmetic with ordered application visits in %s', (locale) => {
    setAppLocale(locale);
    const { snapshot, proof } = calculations();
    const plan = buildRenderPlan(snapshot, proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY });
    expect(plan.blocks).toHaveLength(1);
    const render = createSkewTemplate(snapshot, proof, { kind: 'distance-skew-lines', first: ['A', 'B'], second: ['C', 'D'] });
    const result = renderProof(snapshot, proof, plan, (block, naming) => {
      const text = render(block, naming);
      expect(physical(text.lines)).toBe(skewBlockProfile(block.applications, proof, createMathNames(naming).line));
      return text;
    });
    // The given length of the legs, then the shared substitution and the root.
    expect(physical(result.steps[0].lines)).toBe(4);
    expect(result.steps[0].lines.at(-1)!.split('=').slice(0, 3).sort()).toEqual(['BC', 'BD', 'CD']);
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
    const rendered = renderProof(
      f.snapshot,
      f.proof,
      plan,
      createSkewTemplate(f.snapshot, f.proof, { kind: 'distance-skew-lines', first: ['A', 'B'], second: ['C', 'D'] }),
    );
    expect(physical(rendered.steps[0].lines)).toBe(6);
    expect(physical(rendered.steps[0].lines)).toBeLessThanOrEqual(skewBlockProfile(plan.blocks[0].applications, f.proof));
    for (const name of Object.values(rendered.names))
      expect(rendered.steps[0].note).toContain(name.replace(/([0-9])/g, (c) => '₀₁₂₃₄₅₆₇₈₉'[Number(c)]));
  });
  it('retains actual standalone givens and counts the given-length lines of an inline dimension', () => {
    const f = calculations();
    const proof = { ...f.proof, applications: [f.source], root: ref(f.source), cost: 0 };
    const plan = buildRenderPlan(f.snapshot, proof, SKEW_RULES, { policy: SKEW_RENDER_POLICY });
    const result = renderProof(
      f.snapshot,
      proof,
      plan,
      createSkewTemplate(f.snapshot, proof, { kind: 'distance-skew-lines', first: ['A', 'B'], second: ['C', 'D'] }),
    );
    expect(result.steps[0].lines).toEqual(['AB=1']);
    expect(skewBlockProfile([f.source], proof)).toBe(1);
    expect(skewBlockProfile(f.proof.applications, f.proof)).toBe(6);
  });
  it('does not share calculations when a checked input or output differs', () => {
    const f = calculations();
    const changed: Application = { ...f.computations[2], outputs: [{ kind: 'length-sq', segment: ['C', 'D'], value: q('3') }] };
    const proof = { ...f.proof, applications: [f.source, ...f.computations.slice(0, 2), changed] };
    expect(skewBlockProfile(proof.applications, proof)).toBe(8);
  });
});
