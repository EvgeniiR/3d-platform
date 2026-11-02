import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { checkedSectionBoundary } from '../sections/boundary.testSupport';
import { buildRenderPlan } from './render';
import { renderSemanticProof, auditSemanticPublication } from './semanticPublication';
import { schoolArithmeticExplanation } from './arithmeticWork';
import { stableKey } from './identity';

afterEach(() => setAppLocale('ru'));
it('explains the exterior parallel intercept from its checked directed shares in both languages', () => {
  let scene = templateScene('cube', { a: '4' });
  for (const [name, a, b] of [
    ['E', 'A', 'B'],
    ['K', 'D', 'D1'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
  const checked = checkedSectionBoundary(
    assembleSolveInput({ scene, taskKind: 'section', slots: { plane: { form: 'parallel-plane', refs: ['D1', 'C', 'E', 'K'] } } }),
  );
  const app = checked.proof.applications.find((app) => app.rule === 'section.parallel-chord-intercept')!;
  expect(app).toBeDefined();
  expect(app.outputs[0]).toMatchObject({ kind: 'division', t: parseExact('3/2') });
  expect(app.outputs).toHaveLength(2);
  const explanation = schoolArithmeticExplanation(checked.snapshot, checked.proof.applications, checked.proof.root);
  expect(explanation.unsupported).not.toContain(app.rule);
  expect(explanation.applications.find((item) => item.owner === app.id)?.results[0].evidence.output).toBe(0);
  const before = stableKey([checked.snapshot, checked.proof]);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const { rendered } = renderSemanticProof(
      checked.snapshot,
      checked.proof,
      buildRenderPlan(checked.snapshot, checked.proof, checked.rules),
    );
    expect(auditSemanticPublication(checked.snapshot, checked.proof, rendered, rendered.steps)?.gaps).toEqual([]);
    const stage = rendered.steps.find((step) => rendered.diagnostics[step.id]?.includes(app.id))!;
    expect(stage.note).toContain(locale === 'ru' ? 'направленные отрезки' : 'directed segments');
    expect(stage.lines.join(' ')).toContain('\\overline');
    expect(stage.lines.join(' ')).toContain('\\dfrac{3}{2}');
  }
  expect(stableKey([checked.snapshot, checked.proof])).toBe(before);
});
