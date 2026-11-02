import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { fixed } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import type { Claim } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { sectionAreaHomothety, sectionAreaParallelBases } from '../rules/sectionAreaRelations';
import { fragmentFixture } from './dihedralRealization.testSupport';
import { checkSemanticExplanation, proposeSemanticExplanation } from '../claim/semanticExplanation';
import { renderSemanticExplanationNode } from '../claim/semanticExplanationRender';
import { mathematicalNoteParts } from '../claim/semanticPublication';
import { physicalRows } from '../claim/stepRows';

afterEach(() => setAppLocale('ru'));
function verify(f: ReturnType<typeof fragmentFixture>) {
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
  let first: readonly string[] | undefined;
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const fragments = semantic.nodes.map((node) => renderSemanticExplanationNode(semantic, node.id, f.context.naming, false, f.proof.root));
    for (const text of fragments) {
      expect(physicalRows(text.lines)).toBeLessThanOrEqual(9);
      text.lines.forEach((row) => expect(() => renderToString(row, { throwOnError: true })).not.toThrow());
      expect(text.lines.join(' ')).not.toMatch(/\\(?:d)?frac\{[^}]*\\(?:d)?frac/);
      expect(mathematicalNoteParts(text)?.join(' ').length).toBeLessThanOrEqual(340);
      expect(text.obligations).toEqual([]);
      if (locale === 'en')
        expect([...text.notes, ...text.justifications.map((part) => part.explanation ?? part.text)].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    }
    const lines = fragments.flatMap((text) => text.lines);
    if (locale === 'en') expect(lines).toEqual(first);
    else first = lines;
  }
  expect(() => renderSemanticExplanationNode({ ...semantic }, f.root.id, f.context.naming)).toThrow(/not been independently checked/);
  return {
    root: renderSemanticExplanationNode(semantic, f.root.id, f.context.naming, false, f.proof.root),
    fragments: semantic.nodes.map((node) => renderSemanticExplanationNode(semantic, node.id, f.context.naming, false, f.proof.root)),
  };
}
describe('area relation publication from replayed original hypotheses', () => {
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
    expect(fragment.root.lines.join(' ')).toContain('^2');
    const output = f.root.outputs[0];
    expect(output.kind === 'polygon-area-sq' && radEq(output.value, radMul(q(area), radSquare(radSquare(t))))).toBe(true);
    const uses = fragment.fragments.flatMap((text) => text.uses);
    for (const point of [...first, ...second, 'S']) expect(uses).toContain(point);
    expect(f.root.premises).toHaveLength(3 + n);
    for (let index = 0; index < inputs.length; index++)
      expect(
        sectionAreaHomothety.check(
          f.snapshot,
          f.root.binding,
          inputs.filter((_claim, at) => at !== index),
        ),
      ).toBeNull();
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
    const lines = fragment.fragments.flatMap((text) => text.lines).join(' ');
    expect(lines).toContain('H\\in AB');
    expect(lines).toMatch(/(?:DH|HD)\\perp BA/);
    expect(fragment.root.lines.at(-1)).toContain(String(((4 + width) * 3) / 2));
    expect(fragment.fragments.flatMap((text) => text.uses)).toContain('H');
    for (let index = 0; index < inputs.length; index++)
      expect(
        sectionAreaParallelBases.check(
          f.snapshot,
          binding,
          inputs.filter((_claim, at) => at !== index),
        ),
      ).toBeNull();
    for (const value of ['0', '-3'])
      expect(
        sectionAreaParallelBases.check(
          f.snapshot,
          binding,
          inputs.map((claim) => (claim.kind === 'length-sq' && claim.segment.includes('H') ? { ...claim, value: q(value) } : claim)),
        ),
      ).toBeNull();
    expect(f.root.premises.map((ref) => ref.fact)).toEqual(inputs.map(factKey));
  });
  it('uses the positive radical trapezoid product and rejects degenerate squared lengths', () => {
    const at = (x: string, y: string) => ({
      origin: 'given' as const,
      definition: { kind: 'fixed' as const, position: { x: q(x), y: q(y), z: q('0') } },
    });
    const snapshot = freezeSnapshot({
      points: { A: at('0', '0'), B: at('sqrt(2)', '0'), C: at('sqrt(8)', 'sqrt(3)'), D: at('0', 'sqrt(3)'), H: at('0', '0') },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const binding = {
      kind: 'section.area-parallel-bases',
      cycle: ['A', 'B', 'C', 'D'],
      bases: [
        ['A', 'B'],
        ['D', 'C'],
      ],
      vertex: 'D',
      foot: 'H',
    } as const;
    const inputs: Claim[] = [
      { kind: 'convex-polygon', cycle: binding.cycle },
      { kind: 'parallel-directions', first: ['A', 'B'], second: ['C', 'D'] },
      { kind: 'on-line', point: 'H', line: ['A', 'B'] },
      { kind: 'orthogonal-directions', first: ['H', 'D'], second: ['A', 'B'] },
      { kind: 'length-sq', segment: ['A', 'B'], value: q('2') },
      { kind: 'length-sq', segment: ['C', 'D'], value: q('8') },
      { kind: 'length-sq', segment: ['D', 'H'], value: q('3') },
    ];
    const f = fragmentFixture(snapshot, inputs, binding, sectionAreaParallelBases),
      published = verify(f);
    expect(published.root.lines.join(' ')).not.toContain('S_{ABCD}^{2}');
    expect(f.root.outputs[0]).toMatchObject({ kind: 'polygon-area-sq', value: q('27/2') });
    for (const [segment, value] of [
      [['A', 'B'], '0'],
      [['D', 'H'], '-3'],
    ] as const)
      expect(
        sectionAreaParallelBases.check(
          f.snapshot,
          binding,
          inputs.map((claim) =>
            claim.kind === 'length-sq' && claim.segment.join() === segment.join() ? { ...claim, value: q(value) } : claim,
          ),
        ),
      ).toBeNull();
  });
});
