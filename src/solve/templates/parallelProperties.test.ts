import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radMul } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { fixed } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import type { Claim } from '../claim/types';
import { parallelTransitive, regularParallelChords } from '../rules/parallelProperties';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { createParallelPropertiesTemplate, parallelPropertiesNoteProfile, parallelPropertiesProfile } from './parallelProperties';

afterEach(() => setAppLocale('ru'));
function verify(f: ReturnType<typeof fragmentFixture>) {
  const render = createParallelPropertiesTemplate(f.snapshot, f.proof, f.math);
  let rows: readonly string[] | undefined;
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const used: string[] = [],
      fragment = render(f.root, { ...f.context, onUse: (id) => used.push(id) })!;
    const physical = fragment.lines.flatMap((line) => line.split('\\\\'));
    expect(physical.length).toBeLessThanOrEqual(parallelPropertiesProfile(f.root, new Map())!);
    expect(physical.length).toBeLessThanOrEqual(parallelPropertiesProfile(f.root, new Map(), f.math.premises(f.root))!);
    expect(physical.length).toBeLessThanOrEqual(9);
    for (const row of physical) expect((row.match(/[+-]/g) ?? []).length).toBeLessThanOrEqual(2);
    fragment.lines.forEach((row) => expect(() => renderToString(row, { throwOnError: true })).not.toThrow());
    expect(fragment.lines.join(' ')).not.toMatch(/\\(?:d)?frac\{[^}]*\\(?:d)?frac/);
    expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(parallelPropertiesNoteProfile(f.root)!);
    expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
    expect(new Set(used)).toEqual(new Set(fragment.uses));
    expect(fragment.segments.length).toBeGreaterThanOrEqual(2);
    if (locale === 'en') {
      expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      expect(fragment.lines).toEqual(rows);
    } else rows = fragment.lines;
  }
  expect(() => render({ ...f.root }, f.context)).toThrow('outside its checked proof');
  const source = f.proof.applications.find((app) => app.rule === 'source.admit')!;
  expect(render(source, f.context)).toBeNull();
  expect(parallelPropertiesProfile(source, new Map())).toBeNull();
  expect(parallelPropertiesNoteProfile(source)).toBeNull();
  return render(f.root, f.context)!;
}
describe('paired parallel-property fragments from checked typed hypotheses', () => {
  it('shows selected square chords and the consumed cycle, without a length theorem', () => {
    const cycle = ['A', 'B', 'C', 'D'] as const,
      snapshot = freezeSnapshot({
        points: { A: fixed(0, 0, 0), B: fixed(2, 0, 0), C: fixed(2, 2, 0), D: fixed(0, 2, 0) },
        planes: {},
        sources: {},
        reservedNames: [],
      });
    for (const kind of ['regular-polygon', 'square'] as const) {
      const f = fragmentFixture(
        snapshot,
        [{ kind, cycle }],
        { kind: 'regular.parallel-chords', cycle: ['C', 'B', 'A', 'D'], first: ['B', 'A'], second: ['C', 'D'] },
        regularParallelChords,
      );
      const fragment = verify(f);
      expect(fragment.lines).toEqual(['\\overrightarrow{BA}\\parallel\\overrightarrow{CD}']);
      expect(new Set(fragment.uses)).toEqual(new Set(cycle));
      expect(fragment.segments).toHaveLength(4);
      expect(f.root.premises.map((ref) => ref.fact)).toEqual([factKey({ kind, cycle })]);
    }
  });
  it('shows the actual ordered parallel legs in three rows', () => {
    const snapshot = freezeSnapshot({
      points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(0, 1, 0), D: fixed(1, 1, 0), E: fixed(0, 0, 1), F: fixed(1, 0, 1) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const binding = { kind: 'parallel.transitive', first: ['A', 'B'], via: ['C', 'D'], second: ['E', 'F'] } as const;
    const inputs: Claim[] = [
      { kind: 'parallel-directions', first: ['D', 'C'], second: ['B', 'A'] },
      { kind: 'parallel-directions', first: ['F', 'E'], second: ['C', 'D'] },
    ];
    const f = fragmentFixture(snapshot, inputs, binding, parallelTransitive),
      fragment = verify(f);
    expect(parallelPropertiesProfile(f.root, new Map(), f.math.premises(f.root))).toBe(3);
    expect(fragment.lines).toEqual([
      '\\overrightarrow{DC}\\parallel\\overrightarrow{BA}',
      '\\overrightarrow{FE}\\parallel\\overrightarrow{CD}',
      '\\overrightarrow{AB}\\parallel\\overrightarrow{EF}',
    ]);
    expect(f.root.premises.map((ref) => ref.fact)).toEqual(inputs.map(factKey));
  });
  it('renders exact signed coefficients over bounded physical rows and retains equality evidence', () => {
    const firstScale = q('-1-sqrt(2)-sqrt(3)-sqrt(6)'),
      secondScale = q('1+sqrt(2)+sqrt(3)+sqrt(6)');
    const snapshot = freezeSnapshot({
      points: {
        A: fixed(0, 0, 0),
        B: { origin: 'given', definition: { kind: 'fixed', position: v3(firstScale, q('0'), q('0')) } },
        C: fixed(0, 1, 0),
        D: fixed(1, 1, 0),
        E: fixed(0, 0, 1),
        F: { origin: 'given', definition: { kind: 'fixed', position: v3(radMul(firstScale, secondScale), q('0'), RAD_ONE) } },
      },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const binding = { kind: 'parallel.transitive', first: ['C', 'D'], via: ['A', 'B'], second: ['E', 'F'] } as const;
    const inputs: Claim[] = [
      { kind: 'directed-scale', first: ['A', 'B'], second: ['C', 'D'], scale: firstScale },
      { kind: 'directed-scale', first: ['E', 'F'], second: ['A', 'B'], scale: secondScale },
    ];
    const f = fragmentFixture(snapshot, inputs, binding, parallelTransitive),
      fragment = verify(f);
    // The coefficient is the ratio of lengths; its sign is the (opposite) direction of the segments.
    expect(fragment.lines.join(' ')).toContain('k_{1}');
    expect(fragment.lines.join(' ')).toMatch(/\\uparrow\\downarrow|\\parallel/);
    expect(fragment.lines.at(-1)).toBe('\\overrightarrow{CD}\\parallel\\overrightarrow{EF}');
    const equalSnapshot = freezeSnapshot({
      points: { A: fixed(0, 0, 0), B: fixed(1, 0, 0), C: fixed(0, 1, 0), D: fixed(1, 1, 0), E: fixed(0, 0, 1), F: fixed(1, 0, 1) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const equality: Claim[] = [
      { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['C', 'D'] },
      { kind: 'parallel-directions', first: ['A', 'B'], second: ['E', 'F'] },
    ];
    const equal = verify(fragmentFixture(equalSnapshot, equality, binding, parallelTransitive));
    expect(equal.lines[0]).toBe('AB\\parallel CD,\\quad AB=CD');
  });
});
