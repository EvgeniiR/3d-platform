import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, PointRecord } from '../claim/types';
import { checkSemanticExplanation, proposeSemanticExplanation } from '../claim/semanticExplanation';
import { renderSemanticExplanationNode } from '../claim/semanticExplanationRender';
import { mathematicalNoteParts } from '../claim/semanticPublication';
import { physicalRows } from '../claim/stepRows';
import { sectionAreaParallelogram, sectionRhombusDiagonals } from '../rules/sectionParallelogramArea';
import { fragmentFixture } from './dihedralRealization.testSupport';

const at = (x: string, y: string): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: q(x), y: q(y), z: q('0') } },
});
const cycle = ['A', 'B', 'C', 'D'] as const;
afterEach(() => setAppLocale('ru'));
it.each([
  ['5', '3', '4'],
  ['1', '0', '1'],
  ['sqrt(2)', '1', '1'],
])('retains the rhombus and cosine-area school explanations for sides %s, shear %s and height %s', (width, shear, height) => {
  const snapshot = freezeSnapshot({
    points: { A: at('0', '0'), B: at(width, '0'), C: at(`(${width})+(${shear})`, height), D: at(shear, height) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  for (const rhombus of [true, false]) {
    const inputs: Claim[] = [
      { kind: 'convex-polygon', cycle },
      { kind: 'shape', cycle, property: rhombus ? 'rhombus' : 'parallelogram' },
      ...(!rhombus
        ? [
            { kind: 'length-sq' as const, segment: ['A', 'B'] as const, value: q(`(${width})^2`) },
            { kind: 'length-sq' as const, segment: ['B', 'C'] as const, value: q(`(${shear})^2+(${height})^2`) },
            { kind: 'length-sq' as const, segment: ['A', 'C'] as const, value: q(`((${width})+(${shear}))^2+(${height})^2`) },
          ]
        : []),
    ];
    const rule = rhombus ? sectionRhombusDiagonals : sectionAreaParallelogram;
    const binding = rhombus
      ? { kind: 'section.rhombus-diagonals' as const, cycle }
      : { kind: 'section.area-parallelogram' as const, cycle };
    const f = fragmentFixture(snapshot, inputs, binding, rule);
    const semantic = checkSemanticExplanation(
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
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const text = renderSemanticExplanationNode(semantic, f.root.id, f.context.naming, false, f.proof.root);
      const note = mathematicalNoteParts(text)!.join(' ');
      expect(text.obligations).toEqual([]);
      expect(physicalRows(text.lines)).toBeLessThanOrEqual(9);
      expect(note.length).toBeLessThanOrEqual(340);
      expect(note).toMatch(rhombus ? (locale === 'ru' ? /медиана.*высотой/ : /median.*altitude/) : /sin²θ=1−cos²θ/);
      if (rhombus) expect(text.lines.join(' ')).toContain('\\perp');
      else expect(text.lines.join(' ')).toContain('S_{ABCD}');
      if (locale === 'en') expect(note).not.toMatch(/[А-Яа-яЁё]/);
    }
  }
});
