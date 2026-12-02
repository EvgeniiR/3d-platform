import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { fixed } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { auditSemanticPublication, renderSemanticProof } from '../claim/semanticPublication';
import type { Claim } from '../claim/types';
import { sectionParallelogramBimedian } from '../rules/sectionShapes';
import { fragmentFixture } from './dihedralRealization.testSupport';

afterEach(() => setAppLocale('ru'));
it.each([0, 1])('explains the actual opposite-side midpoint symmetry for original bimedian output %s', (output) => {
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries({
        A: [0, 0],
        B: [4, 0],
        C: [4, 4],
        D: [0, 4],
        O: [2, 2],
        M: [2, 0],
        P: [2, 4],
      }).map(([name, [x, y]]) => [name, { ...fixed(x, y, 0), name }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const inputs: Claim[] = [
    { kind: 'shape', property: 'parallelogram', cycle: ['A', 'B', 'C', 'D'] },
    { kind: 'division', point: 'O', a: 'A', b: 'C', t: parseExact('1/2') },
    { kind: 'division', point: 'M', a: 'A', b: 'B', t: parseExact('1/2') },
    { kind: 'division', point: 'P', a: 'C', b: 'D', t: parseExact('1/2') },
  ];
  const f = fragmentFixture(
    snapshot,
    inputs,
    { kind: 'section.parallelogram-bimedian', cycle: ['A', 'B', 'C', 'D'], centre: 'O', first: 'M', second: 'P' },
    sectionParallelogramBimedian,
    output,
  );
  expect(f.root.outputs).toHaveLength(2);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const rendered = renderSemanticProof(f.snapshot, f.proof, buildRenderPlan(f.snapshot, f.proof, f.rules)).rendered;
    expect(auditSemanticPublication(f.snapshot, f.proof, rendered, rendered.steps)?.gaps).toEqual([]);
    const root = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(f.root.id))!;
    expect(root.note).toContain(locale === 'ru' ? 'Центральная симметрия' : 'Central symmetry');
    expect(root.note).toContain('AB');
    expect(root.note).toContain('CD');
    expect(root.note).toContain(locale === 'ru' ? 'одной прямой' : 'collinear');
    expect(root.note!.length).toBeLessThanOrEqual(340);
  }
});
