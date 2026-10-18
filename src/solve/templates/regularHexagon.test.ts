import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { regularHexagonDirections } from '../rules/regularHexagon';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { createRegularHexagonTemplate, regularHexagonNoteProfile, regularHexagonProfile } from './regularHexagon';

afterEach(() => setAppLocale('ru'));

describe('regular hexagon theorem presentation', () => {
  it('prints the consumed directed side, diameter scale and parallel relation precisely in both languages', () => {
    const base = createFigureSnapshot(templateScene('prism', { n: '6', a: 'sqrt(2)', h: '3' }), [], {}, {})!;
    if (base.figure?.kind !== 'regular-prism') throw Error('Expected regular prism');
    const cycle = base.figure.bottom;
    const f = fragmentFixture(
      base,
      [{ kind: 'regular-polygon', cycle }],
      { kind: 'regular.hexagon-directions', cycle },
      regularHexagonDirections,
    );
    for (const kind of ['equal-directed-segments', 'directed-scale', 'parallel-directions'] as const) {
      const at = f.root.outputs.findIndex((claim) => claim.kind === kind);
      const math = { ...f.math, neededOutputs: () => [f.root.outputs[at]] };
      const render = createRegularHexagonTemplate(f.snapshot, f.proof, math);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const text = render(f.root, f.context)!;
        expect(text.lines.length).toBeGreaterThan(0);
        expect(text.lines.flatMap((line) => line.split('\\\\')).length).toBeLessThanOrEqual(
          regularHexagonProfile(f.root, new Map([[f.root.id, new Set([at])]]))!,
        );
        expect(text.notes.join(' ').length).toBeLessThanOrEqual(regularHexagonNoteProfile(f.root)!);
        text.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
        if (locale === 'en') expect(`${text.title} ${text.notes.join(' ')}`).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
  });
});
