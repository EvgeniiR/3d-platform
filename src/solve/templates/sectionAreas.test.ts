import { vEq } from '../../math/vec3';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { displayName } from '../../math/format';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import type { Claim, ProofSnapshot, RuleBinding, Square } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { SECTION_AREA_RULES } from '../rules/sectionAreas';
import { checkSemanticExplanation, proposeSemanticExplanation } from '../claim/semanticExplanation';
import { renderSemanticExplanationNode } from '../claim/semanticExplanationRender';
import { physicalRows } from '../claim/stepRows';
import { fragmentFixture as replayedFragmentFixture } from './dihedralRealization.testSupport';
import { SCHOOL_RENDER_POLICY } from '../claim/schoolRenderPolicy';
import { renderSemanticProof } from '../claim/semanticPublication';

const square: Square = ['A', 'B', 'C', 'D'];
const convex = (cycle: readonly string[]): Claim => ({ kind: 'convex-polygon', cycle });
const metric = (cycle: readonly string[], value: string): Claim => ({ kind: 'polygon-area-sq', cycle, value: q(value) });
const triangle = (triangle: readonly [string, string, string], value: string): Claim => ({
  kind: 'triangle-area-sq',
  triangle,
  value: q(value),
});
function world() {
  const scene = templateScene('cube', { a: '6' });
  for (const [id, a, b, t] of [
    ['K', 'A', 'A1', '1/3'],
    ['P', 'A', 'B', '1/3'],
    ['Q', 'B', 'C', '2/3'],
    ['R', 'C', 'C1', '1/3'],
    ['U', 'D1', 'C1', '1/3'],
    ['V', 'A1', 'D1', '2/3'],
    ['U0', 'D', 'C', '1/3'],
    ['V0', 'A', 'D', '2/3'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } });
  const snapshot = createFigureSnapshot(
    scene,
    ['K', 'P', 'Q', 'R', 'U', 'V', 'U0', 'V0'],
    {
      base: { triple: ['A', 'B', 'C'] },
      cut: { triple: ['K', 'P', 'Q'] },
    },
    {},
  )!;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  return snapshot;
}
const cycle = ['K', 'P', 'Q', 'R', 'U', 'V'],
  projected = ['A', 'P', 'Q', 'C', 'U0', 'V0'];
const corners: Extract<RuleBinding, { kind: 'section.area-corner-cuts' }> = {
  kind: 'section.area-corner-cuts',
  rectangle: square,
  outline: projected,
  cuts: [
    { corner: 1, incoming: 'P', outgoing: 'Q' },
    { corner: 3, incoming: 'U0', outgoing: 'V0' },
  ],
};
const cornerInputs: Claim[] = [
  { kind: 'square', cycle: square },
  metric(square, '1296'),
  { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('1/3') },
  { kind: 'division', point: 'Q', a: 'B', b: 'C', t: q('2/3') },
  { kind: 'division', point: 'U0', a: 'C', b: 'D', t: q('2/3') },
  { kind: 'division', point: 'V0', a: 'D', b: 'A', t: q('1/3') },
  triangle(['P', 'B', 'Q'], '64'),
  triangle(['U0', 'D', 'V0'], '4'),
];

/** Every displayed operand belongs to an original replayed premise, including isolated formatting fixtures. */
function fragmentFixture(snapshot: ProofSnapshot, binding: RuleBinding, inputs: readonly Claim[]) {
  const rule = SECTION_AREA_RULES.find((entry) => entry.id === binding.kind)!;
  const output = rule
    .check(snapshot, binding, inputs)!
    .outputs.findIndex((claim) => claim.kind === 'polygon-area-sq' || claim.kind === 'section-area-sq');
  const f = replayedFragmentFixture(snapshot, inputs, binding, rule, output);
  const checked = checkSemanticExplanation(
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
  const fragment = () => renderSemanticExplanationNode(checked, f.root.id, f.context.naming, false, f.proof.root);
  const rendered = () =>
    renderSemanticProof(
      f.snapshot,
      f.proof,
      buildRenderPlan(f.snapshot, f.proof, [sourceAdmit, ...SECTION_AREA_RULES], { policy: SCHOOL_RENDER_POLICY }),
      {},
      true,
    ).rendered;
  return { ...f, checked, fragment, rendered };
}
function bounded(f: ReturnType<typeof fragmentFixture>) {
  const result = f.rendered();
  for (const step of result.steps) {
    if (result.diagnostics[step.id].some((id) => f.proof.applications.find((app) => app.id === id)?.rule !== 'source.admit'))
      expect(step.lines.length).toBeGreaterThan(0);
    expect(physicalRows(step.lines)).toBeLessThanOrEqual(9);
    expect(step.note!.length).toBeLessThanOrEqual(340);
    expect(step.lines.join(' ')).not.toMatch(/\\dfrac\{[^}]*\\dfrac/);
  }
  expect(f.fragment().obligations).toEqual([]);
  expect(() => renderSemanticExplanationNode({ ...f.checked }, f.root.id, f.context.naming)).toThrow(/not been independently checked/);
  return result;
}
function pyramidFixture(scale = '6') {
  const scene = templateScene('pyramid', { n: '4', a: scale, h: scale });
  for (const [id, b, t] of [
    ['P', 'A', '1/3'],
    ['M', 'B', '1/2'],
    ['N', 'D', '1/2'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'S', b, t } });
  return createFigureSnapshot(scene, ['P', 'M', 'N'], {}, {})!;
}
afterEach(() => setAppLocale('ru'));

describe('checked section area semantic publication', () => {
  it('prints the perpendicular diagonal product in both languages without inventing an intersection', () => {
    for (const [scale, first, second, squared, answer] of [
      ['6', '48', '18', '216', '6\\sqrt{6}'],
      ['1', '4/3', '1/2', '1/6', '\\dfrac{\\sqrt{6}}{6}'],
    ]) {
      const f = fragmentFixture(pyramidFixture(scale), { kind: 'section.area-perpendicular-diagonals', cycle: ['P', 'M', 'C', 'N'] }, [
        convex(['P', 'M', 'C', 'N']),
        { kind: 'orthogonal-directions', first: ['P', 'C'], second: ['M', 'N'] },
        { kind: 'length-sq', segment: ['P', 'C'], value: q(first) },
        { kind: 'length-sq', segment: ['M', 'N'], value: q(second) },
      ]);
      expect(f.root.outputs[0]).toMatchObject({ kind: 'polygon-area-sq', value: q(squared) });
      let russian: readonly string[] | undefined;
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const result = bounded(f),
          lines = result.steps.flatMap((step) => step.lines);
        expect(lines.join(' ')).toContain('PC\\perp MN');
        expect(lines.join(' ')).toContain(answer);
        expect(f.fragment().lines.join(' ')).toContain('PC');
        expect(f.fragment().lines.join(' ')).toContain('MN');
        expect(Object.keys(result.names)).not.toContain('O');
        if (locale === 'ru') russian = lines;
        else {
          expect(lines).toEqual(russian);
          expect(result.steps.map((step) => step.note).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
        }
      }
    }
  });

  it('composes exact rectangle publication from an independently replayed native source proof', () => {
    const snapshot = createFigureSnapshot(templateScene('pyramid', { n: '4', a: '3', h: '5' }), ['A'], {}, {})!;
    const sources = ['template.square', 'template.side.0', 'template.side.1'].map((source) => {
      const binding: RuleBinding = { kind: 'source.admit', source };
      return application(snapshot, binding, [], sourceAdmit.check(snapshot, binding, [])!.outputs);
    });
    const rule = SECTION_AREA_RULES.find((entry) => entry.id === 'section.area-rectangle')!,
      binding: RuleBinding = { kind: 'section.area-rectangle', cycle: square };
    const app = application(
      snapshot,
      binding,
      sources.map((parent) => ref(parent)),
      rule.check(
        snapshot,
        binding,
        sources.flatMap((parent) => parent.outputs),
      )!.outputs,
    );
    const graph = candidate([...sources, app]),
      rules = [sourceAdmit, ...SECTION_AREA_RULES];
    const checked = replay(snapshot, graph.candidate, graph.store, rules, {}, FIGURE_AUTHORITY, {
      context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
    });
    if (!checked.ok) throw Error(checked.error);
    const result = renderSemanticProof(snapshot, checked.proof, buildRenderPlan(snapshot, checked.proof, rules)).rendered;
    expect(result.steps.flatMap((step) => step.lines).join(' ')).toContain('S_{ABCD}=AB\\cdot BC');
    expect(result.steps.flatMap((step) => step.lines).join(' ')).toContain('=9');
    expect(Object.values(result.diagnostics).flat()).toEqual(expect.arrayContaining([...sources, app].map((entry) => entry.id)));
  });

  it('retains rectangle, corner partition, projection and conclusion formulas with the checked cue identities', () => {
    const snapshot = world();
    const projectionInputs: Claim[] = [
      convex(cycle),
      convex(projected),
      ...cycle.flatMap((point, i): Claim[] => [
        { kind: 'in-plane', point, plane: 'cut' },
        { kind: 'in-plane', point: projected[i], plane: 'base' },
      ]),
      ...cycle.flatMap((point, i): Claim[] =>
        point === projected[i] ? [] : [{ kind: 'foot-plane', point, plane: 'base', foot: projected[i] }],
      ),
      metric(projected, '676'),
      { kind: 'angle', target: { kind: 'planes', first: 'cut', second: 'base' }, value: { cosSquared: q('1/3'), cosSign: 1 } },
    ];
    const fixtures = [
      fragmentFixture(snapshot, { kind: 'section.area-rectangle', cycle: square }, [
        { kind: 'square', cycle: square },
        { kind: 'length-sq', segment: ['A', 'B'], value: q('36') },
        { kind: 'length-sq', segment: ['B', 'C'], value: q('36') },
      ]),
      fragmentFixture(snapshot, corners, cornerInputs),
      fragmentFixture(snapshot, { kind: 'section.area-projection', cycle, projected, first: 'cut', second: 'base' }, projectionInputs),
      fragmentFixture(snapshot, { kind: 'section.area-goal', plane: 'cut', cycle }, [
        { kind: 'section-boundary', plane: 'cut', cycle },
        metric(cycle, '2028'),
      ]),
    ];
    for (const f of fixtures) {
      bounded(f);
      expect(f.fragment().uses.length).toBeGreaterThan(0);
    }
    expect(fixtures[0].root.outputs[0]).toMatchObject({ value: q('1296') });
    expect(fixtures[1].root.outputs.find((claim) => claim.kind === 'polygon-area-sq')).toMatchObject({ value: q('676') });
    expect(fixtures[2].root.outputs[0]).toMatchObject({ value: q('2028') });
    expect(fixtures[3].fragment().lines.join(' ')).toContain('26\\sqrt{3}');
    expect(fixtures[1].fragment().lines.join(' ')).toContain('26');
    const projectedFixture = fixtures[2],
      rendered = renderSemanticProof(
        projectedFixture.snapshot,
        projectedFixture.proof,
        buildRenderPlan(projectedFixture.snapshot, projectedFixture.proof, [sourceAdmit, ...SECTION_AREA_RULES]),
      ).rendered;
    const diagram = rendered.steps.find((step) => rendered.diagnostics[step.id].includes(projectedFixture.root.id))!;
    const polygons = diagram.cues.filter((cue) => cue.kind === 'polygon');
    expect(polygons).toHaveLength(2);
    expect(diagram.cues.some((cue) => cue.kind === 'plane')).toBe(false);
    const projections = cycle.flatMap((point, index) => (point === projected[index] ? [] : [[point, projected[index]] as const]));
    const segments = diagram.cues.filter((cue) => cue.kind === 'segment');
    expect(segments).toHaveLength(projections.length);
    for (const [source, foot] of projections) {
      const from = projectedFixture.proof.points[source];
      const to = projectedFixture.proof.points[foot];
      expect(segments.some((cue) => cue.dashed && cue.label && vEq(cue.from, from) && vEq(cue.to, to))).toBe(true);
    }
    expect(new Set(diagram.cues.flatMap((cue) => (cue.kind === 'point' ? [cue.label] : [])))).toEqual(
      new Set([...cycle, ...projected].map(displayName)),
    );
    for (const expected of [cycle, projected])
      expect(
        polygons.some(
          (cue) =>
            cue.points.length === expected.length &&
            expected.every((point) => cue.points.some((position) => vEq(position, projectedFixture.proof.points[point]))),
        ),
      ).toBe(true);
    for (let at = 0; at < projectionInputs.length; at++)
      expect(
        SECTION_AREA_RULES.find((rule) => rule.id === 'section.area-projection')!.check(
          projectedFixture.snapshot,
          projectedFixture.root.binding,
          projectionInputs.filter((_claim, index) => index !== at),
        ),
      ).toBeNull();
  });

  it('writes the pyramid two-triangle sum and retains its shared diagonal', () => {
    const f = fragmentFixture(
      pyramidFixture(),
      {
        kind: 'section.area-fan',
        cycle: ['P', 'M', 'C', 'N'],
        triangles: [
          ['M', 'C', 'N'],
          ['M', 'N', 'P'],
        ],
      },
      [convex(['P', 'M', 'C', 'N']), triangle(['M', 'C', 'N'], '243/2'), triangle(['M', 'N', 'P'], '27/2')],
    );
    const result = bounded(f);
    expect(result.steps.flatMap((step) => step.lines).join(' ')).toContain('6\\sqrt{6}');
    expect(f.root.outputs[0]).toMatchObject({ value: q('216') });
    const diagonal = [f.proof.points.M, f.proof.points.N];
    expect(
      result.steps
        .flatMap((step) => step.cues)
        .some((cue) => {
          const edges =
            cue.kind === 'segment'
              ? [[cue.from, cue.to]]
              : cue.kind === 'polygon'
                ? cue.points.map((point, at) => [point, cue.points[(at + 1) % cue.points.length]])
                : [];
          return edges.some((edge) => diagonal.every((point) => edge.some((end) => vEq(point, end))));
        }),
    ).toBe(true);
  });

  it('carries an already proved triangular area without inventing a diagonal partition', () => {
    const f = fragmentFixture(world(), { kind: 'section.area-fan', cycle: ['A', 'B', 'C'], triangles: [['A', 'B', 'C']] }, [
      convex(['A', 'B', 'C']),
      triangle(['A', 'B', 'C'], '324'),
    ]);
    const result = bounded(f);
    expect(f.fragment().lines.join(' ')).toContain('S_{ABC}=18');
    expect(result.steps.map((step) => step.note).join(' ')).not.toContain('Диагонали');
  });

  it('retains both equal proved triangle areas and rejects an invalid enlarged partition', () => {
    const inputs = [convex(square), triangle(['A', 'B', 'C'], '324'), triangle(['A', 'C', 'D'], '324')];
    const f = fragmentFixture(
      world(),
      {
        kind: 'section.area-fan',
        cycle: square,
        triangles: [
          ['A', 'B', 'C'],
          ['A', 'C', 'D'],
        ],
      },
      inputs,
    );
    bounded(f);
    expect(f.root.outputs[0]).toMatchObject({ value: q('1296') });
    expect(f.fragment().lines.join(' ')).toContain('18');
    const invalid = {
      kind: 'section.area-fan',
      cycle: square,
      triangles: Array.from({ length: 12 }, () => ['A', 'B', 'C'] as const),
    } as const;
    expect(SECTION_AREA_RULES.find((rule) => rule.id === 'section.area-fan')!.check(f.snapshot, invalid, inputs)).toBeNull();
  });

  it('preserves formulas and cue identities across locale selection', () => {
    const f = fragmentFixture(world(), corners, cornerInputs);
    setAppLocale('ru');
    const ru = bounded(f);
    setAppLocale('en');
    const en = bounded(f);
    expect(ru.steps.flatMap((step) => step.lines)).toContain('ABCD\\text{ — квадрат}');
    expect(en.steps.flatMap((step) => step.lines)).toContain('ABCD\\text{ — square}');
    expect(en.steps.map((step) => step.lines)).toEqual(
      ru.steps.map((step) => step.lines.map((line) => (line === 'ABCD\\text{ — квадрат}' ? 'ABCD\\text{ — square}' : line))),
    );
    expect(en.steps.map((step) => step.cues)).toEqual(ru.steps.map((step) => step.cues));
    expect(en.names).toEqual(ru.names);
    expect(en.steps.map((step) => step.note).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
  });
});

describe('independent section area conclusion', () => {
  it('retains a nonempty final paragraph when a checked root is kept separate', () => {
    const f = fragmentFixture(world(), { kind: 'section.area-goal', plane: 'cut', cycle }, [
      { kind: 'section-boundary', plane: 'cut', cycle },
      metric(cycle, '2028'),
    ]);
    const groups = SCHOOL_RENDER_POLICY.partition!(f.proof) ?? f.proof.applications.map((app) => [app.id]);
    expect(groups).toContainEqual([f.root.id]);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const result = bounded(f),
        last = result.steps.at(-1)!;
      expect(last.lines.join(' ')).toContain('S_{KPQRUV}=26\\sqrt{3}');
      expect(result.diagnostics[last.id]).toEqual([f.root.id]);
      if (locale === 'en') expect(last.note).not.toMatch(/[А-Яа-яЁё]/);
    }
  });
});
