import { afterEach, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { setAppLocale } from '../../i18n/locale';
import { fixed } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { auditSemanticPublication, renderSemanticProof } from '../claim/semanticPublication';
import { sectionParallelogram } from '../rules/sectionShapes';
import { fragmentFixture } from './dihedralRealization.testSupport';

afterEach(() => setAppLocale('ru'));
it('prints the original checked parallelogram conclusion instead of its point inventory', () => {
  const snapshot = freezeSnapshot({
    points: {
      B: { ...fixed(4, 0, 0), name: 'B' },
      C: { ...fixed(4, 4, 0), name: 'C' },
      D1: { ...fixed(0, 4, 4), name: 'D1' },
      A1: { ...fixed(0, 0, 4), name: 'A1' },
    },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const f = fragmentFixture(
    snapshot,
    [{ kind: 'equal-directed-segments', first: ['B', 'C'], second: ['A1', 'D1'] }],
    { kind: 'section.parallelogram', cycle: ['B', 'C', 'D1', 'A1'] },
    sectionParallelogram,
    1,
  );
  expect(f.root.outputs[1]).toMatchObject({ kind: 'shape', property: 'parallelogram' });
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, f.rules)).rendered;
    expect(auditSemanticPublication(f.snapshot, f.proof, rendered, rendered.steps)?.gaps).toEqual([]);
    const root = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(f.root.id))!;
    expect(root.lines.some((line) => line.includes('\\text{') && line.includes(locale === 'ru' ? 'параллелограмм' : 'parallelogram'))).toBe(
      true,
    );
    expect(root.lines.some((line) => line.startsWith('\\{') && line.endsWith('\\}'))).toBe(false);
    expect(root.note).toContain(locale === 'ru' ? 'равны и параллельны' : 'equal and parallel');
  }
});

it('states a checked square source conclusion instead of a bare list of its vertices', () => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {})!;
  const binding = { kind: 'definition.box' as const, source: 'figure' as const };
  const bundle = definitionBox.check(snapshot, binding, []);
  expect(bundle).not.toBeNull();
  const output = bundle!.outputs.findIndex((claim) => claim.kind === 'square');
  expect(output).toBeGreaterThanOrEqual(0);
  const f = fragmentFixture(snapshot, [], binding, definitionBox, output);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, f.rules)).rendered;
    const root = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(f.root.id))!;
    expect(root.lines.some((line) => line.includes('\\text{') && line.includes(locale === 'ru' ? 'квадрат' : 'square'))).toBe(true);
    expect(auditSemanticPublication(f.snapshot, f.proof, rendered, rendered.steps)?.gaps).toEqual([]);
  }
});
