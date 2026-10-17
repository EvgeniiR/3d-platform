import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radMul, radSub } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { fixed } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { semanticPlaneCue } from '../claim/planeCue';
import type { Claim } from '../claim/types';
import { projectionDivision } from '../rules/projectionDivision';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { createProjectionDivisionTemplate, projectionDivisionNoteProfile, projectionDivisionProfile } from './projectionDivision';

afterEach(() => setAppLocale('ru'));
function fixture(share: string, reversed = false, identity = false) {
  const t = q(share),
    x = radMul(q('4'), t);
  const points = {
    A: identity ? fixed(0, 0, 0) : fixed(0, 0, 2),
    B: fixed(4, 0, 2),
    A0: fixed(0, 0, 0),
    B0: fixed(4, 0, 0),
    Z: fixed(0, 1, 0),
    P: { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3(x, q('0'), identity ? radMul(q('2'), t) : q('2')) } },
    F: { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3(x, q('0'), q('0')) } },
  };
  const base = freezeSnapshot({ points, planes: { base: { triple: ['A0', 'B0', 'Z'] } }, sources: {}, reservedNames: [] });
  const binding = {
    kind: 'projection.division',
    point: 'P',
    a: 'A',
    b: 'B',
    foot: 'F',
    firstFoot: identity ? 'A' : 'A0',
    secondFoot: 'B0',
    plane: 'base',
  } as const;
  const inputs: Claim[] = [
    { kind: 'division', point: 'P', a: reversed ? 'B' : 'A', b: reversed ? 'A' : 'B', t: reversed ? radSub(RAD_ONE, t) : t },
    identity ? { kind: 'in-plane', point: 'A', plane: 'base' } : { kind: 'foot-plane', point: 'A', foot: 'A0', plane: 'base' },
    { kind: 'foot-plane', point: 'B', foot: 'B0', plane: 'base' },
    { kind: 'foot-plane', point: 'P', foot: 'F', plane: 'base' },
  ];
  return fragmentFixture(base, inputs, binding, projectionDivision);
}
describe('checked signed projection-division fragments', () => {
  it.each([
    { share: '1/3', reversed: false, identity: false },
    { share: '-1/2', reversed: true, identity: false },
    { share: '0', reversed: false, identity: true },
    { share: '1', reversed: true, identity: false },
    { share: 'sqrt(2)+sqrt(3)+sqrt(5)', reversed: true, identity: false },
  ])('renders all retained projections and share $share, reversed=$reversed, identity=$identity', ({ share, reversed, identity }) => {
    const f = fixture(share, reversed, identity),
      render = createProjectionDivisionTemplate(f.snapshot, f.proof, f.math);
    const outputs = (['ru', 'en'] as const).map((locale) => {
      setAppLocale(locale);
      const used: string[] = [],
        fragment = render(f.root, { ...f.context, onUse: (point) => used.push(point) })!;
      const rows = fragment.lines.flatMap((line) => line.replace(/\\begin\{aligned\}|\\end\{aligned\}/g, '').split('\\\\'));
      expect(rows.length).toBeLessThanOrEqual(projectionDivisionProfile(f.root, new Map())!);
      expect(rows.length).toBeLessThanOrEqual(9);
      for (const row of rows) {
        const expression = row.slice(row.lastIndexOf('=') + 1).replace(/^[{}&+\s-]+/, '');
        expect((expression.match(/[+-]/g) ?? []).length).toBeLessThanOrEqual(1);
      }
      fragment.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
      expect(fragment.lines.filter((line) => line.includes('\\operatorname{pr}'))).toHaveLength(3);
      if (identity) expect(fragment.lines[0]).toMatch(/A=A$/);
      if (reversed) expect(fragment.lines.some((line) => line.includes('=1-'))).toBe(true);
      expect(fragment.planes).toEqual(['base']);
      expect(new Set(used)).toEqual(new Set(fragment.uses));
      expect(fragment.uses).toEqual(expect.arrayContaining(['A', 'B', 'P', 'F', 'A0', 'B0', 'Z']));
      expect(fragment.segments).toContainEqual(['P', 'F']);
      expect(semanticPlaneCue(f.snapshot, f.context.naming, 'base')).toBeDefined();
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(projectionDivisionNoteProfile(f.root)!);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      return fragment;
    });
    expect(outputs[0].lines).toEqual(outputs[1].lines);
    expect(() => render({ ...f.root }, f.context)).toThrow('outside its checked proof');
    const source = f.proof.applications.find((app) => app.rule === 'source.admit')!;
    expect(render(source, f.context)).toBeNull();
    expect(projectionDivisionNoteProfile(source)).toBeNull();
  });
});
