import { v3int } from '../../math/vec3';
import { describe, expect, it } from 'vitest';
import { application, q, ref, world } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import type { RenderedProof, ReplayedProof, RuleBinding } from '../claim/types';
import { assertSectionPresentation } from './presentationContract';

function fixture(binding: RuleBinding, derivation: string, t = '1/3') {
  const snapshot = freezeSnapshot(world());
  const app = application(snapshot, binding, [], [{ kind: 'division', point: 'P', a: 'A', b: 'B', t: q(t) }]);
  const proof = {
    snapshot: snapshot.id,
    applications: [app],
    root: ref(app),
    points: { A: v3int(0, 0, 0), B: v3int(3, 0, 0), P: v3int(1, 0, 0) },
  } as unknown as ReplayedProof;
  const result = '\\dfrac{\\overline{AP}}{\\overline{AB}}=\\dfrac{1}{3}';
  const rendered: RenderedProof = {
    names: { A: 'A', B: 'B', P: 'P' },
    diagnostics: { stage: [app.id] },
    steps: [
      {
        id: 'stage',
        title: 'Ratio',
        note: 'A checked ratio.',
        cues: Object.values(proof.points).map((at) => ({ kind: 'point' as const, at, color: 'a' as const })),
        lines: [derivation, result],
      },
    ],
  };
  return { proof, rendered };
}
describe('substantive displayed ratio contract', () => {
  it.each([
    [{ kind: 'section.menelaus', triangle: ['A', 'B', 'C'], first: 'M', second: 'N', target: 'P' }, '-1:(u\\cdot v)'],
    [
      { kind: 'section.parallelogram-trace-division', cycle: ['A', 'B', 'C', 'D'], first: 'M', second: 'N', point: 'P', mode: 'adjacent' },
      '\\dfrac{x}{q}=\\dfrac{p-1}{p}',
    ],
  ] as const)('rejects a missing conclusion and a missing law for $0.kind', (binding, law) => {
    const { proof, rendered } = fixture(binding, law);
    expect(() => assertSectionPresentation(proof, rendered)).not.toThrow();
    for (const removed of [0, 1]) {
      const changed = { ...rendered, steps: [{ ...rendered.steps[0], lines: rendered.steps[0].lines.filter((_, i) => i !== removed) }] };
      expect(() => assertSectionPresentation(proof, changed)).toThrow(/substantive ratio/);
    }
    const empty = { ...rendered, steps: [{ ...rendered.steps[0], lines: [] }] };
    expect(() => assertSectionPresentation(proof, empty)).toThrow('Empty');
  });
  it.each([
    { kind: 'section.menelaus', triangle: ['A', 'B', 'C'], first: 'M', second: 'N', target: 'P' },
    { kind: 'section.parallelogram-trace-division', cycle: ['A', 'B', 'C', 'D'], first: 'M', second: 'N', point: 'P', mode: 'adjacent' },
  ] as const)('accepts a ratio stated as an equality chain through its substituted law for $kind', (binding) => {
    const chain = '\\dfrac{\\overline{AP}}{\\overline{AB}}=\\dfrac{\\dfrac{1}{3}}{1}=\\dfrac{1}{3}';
    const { proof, rendered } = fixture(binding, chain);
    const unchained = { ...rendered, steps: [{ ...rendered.steps[0], lines: [chain.replace(/=\\dfrac\{\\dfrac\{1\}\{3\}\}\{1\}/, '')] }] };
    expect(() => assertSectionPresentation(proof, rendered)).not.toThrow();
    // Without the substituted middle member the chain is only a restated value, not the law at work.
    expect(() => assertSectionPresentation(proof, unchained)).toThrow(/substantive ratio/);
  });
  it('accepts unsigned exterior distance only with the derived length and the correct point between the other two', () => {
    const { proof, rendered } = fixture(
      { kind: 'section.parallelogram-trace-division', cycle: ['A', 'B', 'C', 'D'], first: 'M', second: 'N', point: 'P', mode: 'adjacent' },
      '',
      '-1/3',
    );
    const length = '\\dfrac{AP}{AB}=\\dfrac{1}{2}\\cdot\\dfrac{2}{3}=\\dfrac{1}{3}';
    const check =
      (...lines: string[]) =>
      () =>
        assertSectionPresentation(proof, { ...rendered, steps: [{ ...rendered.steps[0], lines }] });
    expect(check('A\\in [BP]', length)).not.toThrow();
    expect(check('B\\in [AP]', length)).toThrow(/substantive ratio/);
    expect(check(length)).toThrow(/substantive ratio/);
    expect(check('A\\in [BP]', '\\dfrac{AP}{AB}=\\dfrac{1}{3}')).toThrow(/substantive ratio/);
  });
  it('accepts an exterior vector scale only with its oriented witness and derived signed value', () => {
    const { proof, rendered } = fixture(
      { kind: 'section.parallelogram-trace-division', cycle: ['A', 'B', 'C', 'D'], first: 'M', second: 'N', point: 'P', mode: 'adjacent' },
      '',
      '-1/3',
    );
    const definition = '\\overrightarrow{AP}=k_{AP,AB}\\cdot \\overrightarrow{AB}';
    const calculation = 'k_{AP,AB}=\\dfrac{-1}{3}=-\\dfrac{1}{3}';
    const check =
      (...lines: string[]) =>
      () =>
        assertSectionPresentation(proof, { ...rendered, steps: [{ ...rendered.steps[0], lines }] });
    expect(check(definition, calculation)).not.toThrow();
    expect(check(definition.replace('{AB}', '{BA}'), calculation)).toThrow(/substantive ratio conclusion/);
    expect(check(calculation)).toThrow(/substantive ratio conclusion/);
    expect(check(definition, calculation.replace('=-\\dfrac{1}{3}', '=\\dfrac{1}{3}'))).toThrow(/substantive ratio conclusion/);
    expect(check(definition, 'k_{AP,AB}=-\\dfrac{1}{3}')).toThrow(/substantive ratio derivation/);
  });
  it('rejects application coverage without an actual displayed stage and absent dependencies', () => {
    const { proof, rendered } = fixture(
      { kind: 'section.menelaus', triangle: ['A', 'B', 'C'], first: 'M', second: 'N', target: 'P' },
      '-1:(u\\cdot v)',
    );
    expect(() => assertSectionPresentation(proof, { ...rendered, steps: [] })).toThrow('Missing theorem stage');
    expect(() => assertSectionPresentation(proof, { ...rendered, steps: [{ ...rendered.steps[0], dependsOn: ['absent'] }] })).toThrow(
      'dependency',
    );
  });
});
