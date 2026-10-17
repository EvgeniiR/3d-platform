import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radSub } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { fixed } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import type { Claim } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { sectionAreaHomothety, sectionAreaParallelBases } from '../rules/sectionAreaRelations';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { createSectionAreaRelationsTemplate, sectionAreaRelationsNoteProfile, sectionAreaRelationsProfile } from './sectionAreaRelations';

afterEach(() => setAppLocale('ru'));
function verify(f: ReturnType<typeof fragmentFixture>) {
  const render = createSectionAreaRelationsTemplate(f.snapshot, f.proof, f.math);
  let first: readonly string[] | undefined;
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const used: string[] = [],
      fragment = render(f.root, { ...f.context, onUse: (point) => used.push(point) })!;
    const physical = fragment.lines.flatMap((row) => row.split('\\\\'));
    expect(physical.length).toBeLessThanOrEqual(sectionAreaRelationsProfile(f.root, new Map())!);
    expect(physical.length).toBeLessThanOrEqual(9);
    fragment.lines.forEach((row) => expect(() => renderToString(row, { throwOnError: true })).not.toThrow());
    for (const row of physical) expect((row.match(/[+-]/g) ?? []).length).toBeLessThanOrEqual(2);
    expect(fragment.lines.join(' ')).not.toMatch(/\\(?:d)?frac\{[^}]*\\(?:d)?frac/);
    expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(sectionAreaRelationsNoteProfile(f.root)!);
    expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
    expect(new Set(used)).toEqual(new Set(fragment.uses));
    expect(fragment.segments.length).toBeGreaterThanOrEqual(3);
    if (locale === 'en') {
      expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      expect(fragment.lines).toEqual(first);
    } else first = fragment.lines;
  }
  expect(() => render({ ...f.root }, f.context)).toThrow('outside its checked proof');
  const source = f.proof.applications.find((app) => app.rule === 'source.admit')!;
  expect(render(source, f.context)).toBeNull();
  expect(sectionAreaRelationsProfile(source, new Map())).toBeNull();
  expect(sectionAreaRelationsNoteProfile(source)).toBeNull();
  return render(f.root, f.context)!;
}
describe('area relation fragments from closed actual typed hypotheses', () => {
  it.each([
    [3, '1/3'],
    [4, '-1/2'],
    [6, '3/2'],
  ] as const)('renders all %i corresponding vertices at signed scale %s', (n, share) => {
    const scene = templateScene('pyramid', { n: String(n), a: '6', h: '6' });
    const native = createFigureSnapshot(scene, [], {}, {})!;
    if (native.figure?.kind !== 'regular-pyramid') throw Error('Pyramid required');
    const second = native.figure.base,
      first = second.map((_, i) => `J${i}`),
      t = q(share);
    first.forEach((id, i) =>
      scene.points.push({
        id,
        name: id,
        role: 'aux',
        def: { kind: 'on-line', a: i % 2 ? 'S' : second[i], b: i % 2 ? second[i] : 'S', t: i % 2 ? share : `1-(${share})` },
      }),
    );
    const snapshot = createFigureSnapshot(scene, first, {}, {})!;
    const area = n === 3 ? '243' : n === 4 ? '1296' : '8748';
    const inputs: Claim[] = [
      { kind: 'convex-polygon', cycle: first },
      { kind: 'convex-polygon', cycle: [...second].reverse() },
      { kind: 'polygon-area-sq', cycle: second, value: q(area) },
      ...first.map((point, i): Claim => ({
        kind: 'division',
        point,
        a: i % 2 ? 'S' : second[i],
        b: i % 2 ? second[i] : 'S',
        t: i % 2 ? t : radSub(RAD_ONE, t),
      })),
    ];
    const f = fragmentFixture(snapshot, inputs, { kind: 'section.area-homothety', apex: 'S', first, second }, sectionAreaHomothety),
      fragment = verify(f);
    expect(f.root.premises.map((ref) => ref.fact)).toEqual(inputs.map(factKey));
    expect(fragment.lines[0]).toMatch(/^u=/);
    expect(fragment.lines[1]).toMatch(/^t=1-u=/);
    expect(fragment.lines.join(' ')).toContain('t^{4}');
    for (const point of [...first, ...second, 'S']) expect(fragment.uses).toContain(point);
    expect(fragment.lines.filter((row) => row.includes('\\overline')).length).toBe(Math.ceil(n / 2));
  });
  it.each([
    [1, 2],
    [6, 2],
    [0, 4],
  ])('renders the height at x=%s with second base length %s', (offset, width) => {
    const snapshot = freezeSnapshot({
      points: { A: fixed(0, 0, 0), B: fixed(4, 0, 0), C: fixed(offset + width, 3, 0), D: fixed(offset, 3, 0), H: fixed(offset, 0, 0) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const binding = {
      kind: 'section.area-parallel-bases',
      cycle: ['A', 'B', 'C', 'D'],
      bases: [
        ['B', 'A'],
        ['D', 'C'],
      ],
      vertex: 'D',
      foot: 'H',
    } as const;
    const inputs: Claim[] = [
      { kind: 'convex-polygon', cycle: binding.cycle },
      { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] },
      { kind: 'on-line', point: 'H', line: ['A', 'B'] },
      { kind: 'orthogonal-directions', first: ['H', 'D'], second: ['B', 'A'] },
      { kind: 'length-sq', segment: ['A', 'B'], value: q('16') },
      { kind: 'length-sq', segment: ['C', 'D'], value: q(String(width * width)) },
      { kind: 'length-sq', segment: ['D', 'H'], value: q('9') },
    ];
    const f = fragmentFixture(snapshot, inputs, binding, sectionAreaParallelBases),
      fragment = verify(f);
    expect(fragment.lines).toHaveLength(9);
    expect(fragment.lines[1]).toBe('H\\in (AB)');
    expect(fragment.lines[2]).toBe('DH\\perp BA');
    expect(fragment.lines.at(-1)).toBe(`S_{ABCD}=${((4 + width) * 3) / 2}`);
    if (width === 4) expect(fragment.lines[7]).not.toContain('4+4');
    expect(fragment.uses).toContain('H');
    expect(f.root.premises.map((ref) => ref.fact)).toEqual(inputs.map(factKey));
  });
});
