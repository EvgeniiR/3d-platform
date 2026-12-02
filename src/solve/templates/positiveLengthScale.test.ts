import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { schoolArithmeticExplanation } from '../claim/arithmeticWork';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { auditSemanticPublication, renderSemanticProof } from '../claim/semanticPublication';
import { sectionScaleCompose, sectionScaleLength, sectionThalesConverse } from '../rules/sectionRatios';
import { fragmentFixture } from './dihedralRealization.testSupport';

function midlineFixture() {
  const length = { kind: 'length-sq' as const, segment: ['B', 'C1'] as const, value: parseExact('32') };
  const opposite = { kind: 'directed-scale' as const, first: ['C1', 'B'] as const, second: ['B', 'C1'] as const, scale: parseExact('-1') };
  const snapshot = freezeSnapshot({
    points: {
      B: { ...fixed(0, 0, 0), name: 'B' },
      C: { ...fixed(4, 0, 0), name: 'C' },
      C1: { ...fixed(4, 4, 0), name: 'C1' },
      N: { ...fixed(2, 0, 0), name: 'N' },
      K: { ...fixed(4, 2, 0), name: 'K' },
    },
    planes: {},
    sources: {
      diagonal: { claim: length, origin: { kind: 'template', clause: 'isolated-render-fixture' } },
      opposite: { claim: opposite, origin: { kind: 'template', clause: 'isolated-render-fixture' } },
    },
    reservedNames: [],
  });
  const f = fragmentFixture(
    snapshot,
    [
      { kind: 'noncollinear', triangle: ['C', 'C1', 'B'] },
      { kind: 'division', point: 'K', a: 'C', b: 'C1', t: parseExact('1/2') },
      { kind: 'division', point: 'N', a: 'C', b: 'B', t: parseExact('1/2') },
    ],
    { kind: 'section.thales-converse', apex: 'C', first: ['C1', 'B'], second: ['K', 'N'] },
    sectionThalesConverse,
    2,
  );
  return { f, length, opposite };
}

afterEach(() => setAppLocale('ru'));
it.each(['ru', 'en'] as const)(
  'reads the original signed Thales factor as a positive length in %s without changing evidence or work',
  (locale) => {
    setAppLocale(locale);
    const { f, length } = midlineFixture();
    const source = application(f.snapshot, { kind: 'source.admit', source: 'diagonal' }, [], [length]);
    const binding = { kind: 'section.scale-length' as const, first: ['K', 'N'] as const, second: ['B', 'C1'] as const };
    const checked = sectionScaleLength.check(f.snapshot, binding, [f.root.outputs[2], length]);
    expect(checked).not.toBeNull();
    if (!checked) throw Error('Original length transfer rejected its signed producer');
    const root = application(f.snapshot, binding, [ref(f.root, 2), ref(source)], checked.outputs);
    const submitted = candidate([...f.proof.applications, source, root]),
      rules = [...f.rules, sectionScaleLength];
    const replayed = replay(
      f.snapshot,
      submitted.candidate,
      submitted.store,
      rules,
      {},
      { validate: () => true },
      { context: f.proof.context },
    );
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) throw Error(replayed.error);
    const before = stableKey([replayed.proof, schoolArithmeticExplanation(f.snapshot, replayed.proof.applications, replayed.proof.root)]);
    const rendered = renderSemanticProof(f.snapshot, replayed.proof, buildRenderPlan(f.snapshot, replayed.proof, rules)).rendered;
    const final = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(root.id))!;
    const row = final.lines.find((line) => line.startsWith('KN='));
    expect(row).toBeDefined();
    expect(row).toBe('KN=\\dfrac{BC_{1}}{2}=\\dfrac{4\\sqrt{2}}{2}=2\\sqrt{2}');
    expect(row).not.toContain('k_');
    expect(final.lines.join(' ')).not.toContain('k_');
    expect(final.lines.join(' ')).toContain('\\overrightarrow{KN}');
    expect(row).not.toContain('(-1)');
    expect(row).not.toContain('\\left|');
    expect(final.note).toContain(locale === 'ru' ? 'треугольнике C₁CB' : 'triangle C₁CB');
    expect(final.note).toContain('KN ∥ C₁B');
    expect(auditSemanticPublication(f.snapshot, replayed.proof, rendered, rendered.steps)?.gaps).toEqual([]);
    expect(stableKey([replayed.proof, schoolArithmeticExplanation(f.snapshot, replayed.proof.applications, replayed.proof.root)])).toBe(
      before,
    );
  },
);

it.each(['ru', 'en'] as const)('retains a requested or further-consumed midpoint scalar alias in %s', (locale) => {
  setAppLocale(locale);
  const { f, opposite } = midlineFixture();
  const requested = renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, f.rules)).rendered;
  expect(requested.steps.some((step) => step.lines.some((line) => line.includes('\\quad k_{KN,C')))).toBe(true);
  const source = application(f.snapshot, { kind: 'source.admit', source: 'opposite' }, [], [opposite]);
  const binding = {
    kind: 'section.scale-compose' as const,
    first: ['K', 'N'] as const,
    via: ['C1', 'B'] as const,
    second: ['B', 'C1'] as const,
  };
  const result = sectionScaleCompose.check(f.snapshot, binding, [f.root.outputs[2], opposite]);
  expect(result).not.toBeNull();
  if (!result) throw Error('Original scalar composition rejected its midpoint factor');
  const root = application(f.snapshot, binding, [ref(f.root, 2), ref(source)], result.outputs);
  const submitted = candidate([...f.proof.applications, source, root]),
    rules = [...f.rules, sectionScaleCompose];
  const replayed = replay(
    f.snapshot,
    submitted.candidate,
    submitted.store,
    rules,
    {},
    { validate: () => true },
    { context: f.proof.context },
  );
  expect(replayed.ok).toBe(true);
  if (!replayed.ok) throw Error(replayed.error);
  const rendered = renderSemanticProof(f.snapshot, replayed.proof, buildRenderPlan(f.snapshot, replayed.proof, rules)).rendered;
  expect(rendered.steps.some((step) => step.lines.some((line) => line.includes('\\quad k_{KN,C')))).toBe(true);
  expect(auditSemanticPublication(f.snapshot, replayed.proof, rendered, rendered.steps)?.gaps).toEqual([]);
});
