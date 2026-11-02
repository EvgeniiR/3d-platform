import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import type { Claim } from '../claim/types';
import { sectionScaleCompose, sectionThalesConverse } from '../rules/sectionRatios';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { checkSemanticExplanation, proposeSemanticExplanation } from '../claim/semanticExplanation';
import { renderSemanticExplanationNode } from '../claim/semanticExplanationRender';
import { mathematicalNoteParts } from '../claim/semanticPublication';
import { physicalRows } from '../claim/stepRows';
import { afterEach } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
afterEach(() => setAppLocale('ru'));
function semantic(f: ReturnType<typeof fragmentFixture>) {
  return checkSemanticExplanation(
    f.snapshot,
    f.proof,
    proposeSemanticExplanation(
      f.snapshot,
      f.proof,
      f.proof.applications.map((app) => ({
        id: app.id,
        applications: [app],
        dependsOn: [...new Set(app.premises.map((port) => port.app))],
      })),
    ),
  );
}

it.each([
  ['1/2', 3, true],
  ['1/3', 2, false],
] as const)('prints the checked Thales conclusion with share %s and identifies a midline only for halves', (share, offset, isMidline) => {
  const ids = ['A', 'B', 'C', 'P', 'Q'];
  const positions = [v3int(0, 0, 0), v3int(6, 0, 0), v3int(0, 6, 0), v3int(offset, 0, 0), v3int(0, offset, 0)];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      ids.map((id, i) => [id, { origin: 'given', name: id, definition: { kind: 'fixed', position: positions[i] } }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding = { kind: 'section.thales-converse', apex: 'A', first: ['B', 'C'], second: ['P', 'Q'] } as const;
  const inputs: Claim[] = [
    { kind: 'noncollinear', triangle: ['A', 'B', 'C'] },
    { kind: 'division', point: 'P', a: 'A', b: 'B', t: q(share) },
    { kind: 'division', point: 'Q', a: 'A', b: 'C', t: q(share) },
  ];
  const f = fragmentFixture(snapshot, inputs, binding, sectionThalesConverse),
    explanation = semantic(f);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const fragment = renderSemanticExplanationNode(explanation, f.root.id, f.context.naming, false, f.proof.root);
    expect(fragment.lines.join(' ')).toContain('PQ');
    expect(fragment.lines.join(' ')).toContain('BC');
    expect(fragment.lines.join(' ')).toContain('\\parallel');
    expect(physicalRows(fragment.lines)).toBeLessThanOrEqual(9);
    const notes = mathematicalNoteParts(fragment)!.join(' ');
    expect(notes.length).toBeGreaterThan(0);
    expect(notes.length).toBeLessThanOrEqual(340);
    expect(notes.includes(locale === 'ru' ? 'середины' : 'midpoint')).toBe(isMidline);
    if (locale === 'en') expect(notes).not.toMatch(/[А-Яа-яЁё]/);
    expect(fragment.obligations).toEqual([]);
  }
  for (let at = 0; at < inputs.length; at++)
    expect(
      sectionThalesConverse.check(
        f.snapshot,
        binding,
        inputs.filter((_claim, index) => index !== at),
      ),
    ).toBeNull();
});

it('retains nontrivial composed ratio arithmetic as scalar school notation', () => {
  const ids = ['A', 'B', 'C', 'D', 'E', 'F'];
  const positions = [v3int(0, 0, 0), v3int(2, 0, 0), v3int(0, 1, 0), v3int(6, 1, 0), v3int(0, 2, 0), v3int(10, 2, 0)];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      ids.map((id, at) => [id, { origin: 'given', name: id, definition: { kind: 'fixed', position: positions[at] } }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const f = fragmentFixture(
    snapshot,
    [
      { kind: 'directed-scale', first: ['A', 'B'], second: ['C', 'D'], scale: q('1/3') },
      { kind: 'directed-scale', first: ['C', 'D'], second: ['E', 'F'], scale: q('3/5') },
    ],
    { kind: 'section.scale-compose', first: ['A', 'B'], via: ['C', 'D'], second: ['E', 'F'] },
    sectionScaleCompose,
  );
  const explanation = semantic(f);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const fragment = renderSemanticExplanationNode(explanation, f.root.id, f.context.naming, false, f.proof.root);
    const formulas = fragment.lines.join(' ');
    for (const ratio of ['\\dfrac{1}{3}', '\\dfrac{3}{5}', '\\dfrac{1}{5}']) expect(formulas).toContain(ratio);
    expect(formulas).toContain('\\cdot');
    expect(physicalRows(fragment.lines)).toBeLessThanOrEqual(9);
    expect(fragment.obligations).toEqual([]);
    expect(mathematicalNoteParts(fragment)!.join(' ').length).toBeLessThanOrEqual(340);
  }
});
