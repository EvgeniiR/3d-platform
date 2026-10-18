import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { displayName } from '../../math/format';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { replay } from '../claim/replay';
import { buildRenderPlan, renderProof } from '../claim/render';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, NamingContext, ProofSnapshot, ReplayedProof, RuleBinding, Square } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { SECTION_AREA_RULES } from '../rules/sectionAreas';
import { createMathTemplate } from './math';
import { createSectionAreaTemplate, sectionAreaProfile } from './sectionAreas';
import { fragmentFixture as replayedFragmentFixture } from './dihedralRealization.testSupport';
import { genericSectionPartitions } from '../sections/genericPresentation';
import { createSectionMathTemplate } from '../sections/templates';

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
/** Fragment unit inputs are checked by the real rule; provenance replay is tested in rules/sectionAreas.test.ts. */
function fragmentFixture(snapshot: ProofSnapshot, binding: RuleBinding, inputs: readonly Claim[]) {
  expect(inputs.every((c) => holds(snapshot, c))).toBe(true);
  const rule = SECTION_AREA_RULES.find((r) => r.id === binding.kind)!;
  const checked = rule.check(snapshot, binding, inputs);
  if (!checked) throw new Error('Rejected area fragment theorem fixture');
  const app = application(snapshot, binding, [], checked.outputs);
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    root: ref(app),
    applications: [app],
    cost: rule.cost,
    context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
  };
  const naming: NamingContext = {
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(snapshot, id).map((p) => ({ id: p, name: p, position: proof.points[p] })),
    forApplication: () => {
      throw new Error('Area fixture has no grouped introductions');
    },
  };
  // No synthetic source entries or unregistered theorem producers are inserted into the snapshot.
  const math = { ...createMathTemplate(snapshot, proof), premises: () => [...inputs] };
  const render = createSectionAreaTemplate(snapshot, proof, math);
  const context = { block: { id: 'area-fixture', applications: [app], dependsOn: [] }, naming };
  return { app, render, context, fragment: () => render(app, context)! };
}
function rows(lines: readonly string[]) {
  return lines.reduce((n, s) => n + s.split('\\\\').length, 0);
}
afterEach(() => setAppLocale('ru'));

describe('checked section area fragments', () => {
  it('prints named perpendicular diagonals and the area formula in six bilingual rows without an intersection point', () => {
    for (const [scale, pcSquared, mnSquared, answer] of [
      ['6', '48', '18', '6\\sqrt{6}'],
      ['1', '4/3', '1/2', '\\dfrac{\\sqrt{6}}{6}'],
    ]) {
      const scene = templateScene('pyramid', { n: '4', a: scale, h: scale });
      for (const [id, b, t] of [
        ['P', 'A', '1/3'],
        ['M', 'B', '1/2'],
        ['N', 'D', '1/2'],
      ])
        scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'S', b, t } });
      const snapshot = createFigureSnapshot(scene, ['P', 'M', 'N'], {}, {})!;
      const cycle: Square = ['P', 'M', 'C', 'N'];
      const f = fragmentFixture(snapshot, { kind: 'section.area-perpendicular-diagonals', cycle }, [
        convex(cycle),
        { kind: 'orthogonal-directions', first: ['P', 'C'], second: ['M', 'N'] },
        { kind: 'length-sq', segment: ['P', 'C'], value: q(pcSquared) },
        { kind: 'length-sq', segment: ['M', 'N'], value: q(mnSquared) },
      ]);
      setAppLocale('ru');
      const ru = f.fragment();
      setAppLocale('en');
      const en = f.fragment();
      expect(en.lines).toEqual(ru.lines);
      expect(en.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      expect(en.title).not.toMatch(/[А-Яа-яЁё]/);
      expect(en.notes.join(' ')).toContain('diagonal lengths');
      for (const fragment of [ru, en]) {
        expect(fragment.lines.slice(0, 3)).toEqual([
          'PC\\perp MN',
          'S_{PMCN}=\\dfrac{PC\\cdot MN}{2}',
          'S_{PMCN}^{2}=\\dfrac{PC^{2}\\cdot MN^{2}}{4}',
        ]);
        expect(fragment.lines.at(-1)).toBe(`S_{PMCN}=${answer}`);
        expect(rows(fragment.lines)).toBe(6);
        expect(rows(fragment.lines)).toBe(sectionAreaProfile(f.app, new Map()));
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
        // Adjacent fractional factors are legal; the shared formatter uses colon division, not a stacked fraction.
        expect(fragment.lines[3]).toBe(
          scale === '6' ? 'S_{PMCN}^{2}=\\dfrac{48\\cdot 18}{4}' : 'S_{PMCN}^{2}=\\dfrac{4}{3}\\cdot \\dfrac{1}{2} : 4',
        );
        expect(fragment.lines[4]).toBe(scale === '6' ? 'S_{PMCN}^{2}=216' : 'S_{PMCN}^{2}=\\dfrac{1}{6}');
        expect(fragment.lines.every((line) => line.split(/[+-]/).length <= 2)).toBe(true);
        expect(fragment.segments).toEqual([
          ['P', 'M'],
          ['M', 'C'],
          ['C', 'N'],
          ['N', 'P'],
          ['P', 'C'],
          ['M', 'N'],
        ]);
        expect([...fragment.uses].sort()).toEqual([...cycle].sort());
        expect(fragment.planes).toEqual([]);
      }
      expect(() => f.render({ ...f.app }, f.context)).toThrow('outside its checked proof');
    }
  });
  it('composes with the shared renderer from an independently replayed native-source proof', () => {
    const snapshot = createFigureSnapshot(templateScene('pyramid', { n: '4', a: '3', h: '5' }), ['A'], {}, {})!;
    const keys = ['template.square', 'template.side.0', 'template.side.1'];
    const sources = keys.map((source) => {
      const binding: RuleBinding = { kind: 'source.admit', source };
      const result = sourceAdmit.check(snapshot, binding, [])!;
      return application(snapshot, binding, [], result.outputs);
    });
    const rule = SECTION_AREA_RULES.find((r) => r.id === 'section.area-rectangle')!;
    const binding: RuleBinding = { kind: 'section.area-rectangle', cycle: square };
    const result = rule.check(
      snapshot,
      binding,
      sources.flatMap((a) => a.outputs),
    )!;
    const app = application(
      snapshot,
      binding,
      sources.map((a) => ref(a)),
      result.outputs,
    );
    const graph = candidate([...sources, app]),
      rules = [sourceAdmit, ...SECTION_AREA_RULES];
    const checked = replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, {
      context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
    });
    if (!checked.ok) throw new Error(checked.error);
    const proof = checked.proof,
      render = createSectionAreaTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
    const plan = buildRenderPlan(snapshot, proof, rules);
    expect(plan.blocks).toHaveLength(1);
    const output = renderProof(snapshot, proof, plan, (block, naming) => {
      const checkedApp = proof.applications.find((entry) => entry.id === app.id)!;
      const fragment = render(checkedApp, { block, naming })!;
      return {
        title: fragment.title,
        lines: fragment.lines,
        note: fragment.notes.join(' '),
        uses: fragment.uses,
        cues: fragment.segments.map(([a, b]) => ({
          kind: 'segment' as const,
          from: naming.point(a).position,
          to: naming.point(b).position,
          color: 'result' as const,
        })),
      };
    });
    expect(output.steps[0].lines).toEqual(['S_{ABCD}=AB\\cdot BC', 'S_{ABCD}=3\\cdot 3', 'S_{ABCD}=9']);
    expect(Object.values(output.diagnostics).flat()).toEqual(expect.arrayContaining([...sources, app].map((a) => a.id)));
  });
  it('writes rectangle, partition, projection and goal formulas from checked inputs within the physical envelope', () => {
    const snapshot = world();
    const rectangleInputs: Claim[] = [
      { kind: 'square', cycle: square },
      { kind: 'length-sq', segment: ['A', 'B'], value: q('36') },
      { kind: 'length-sq', segment: ['B', 'C'], value: q('36') },
    ];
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
      fragmentFixture(snapshot, { kind: 'section.area-rectangle', cycle: square }, rectangleInputs),
      fragmentFixture(snapshot, corners, cornerInputs),
      fragmentFixture(snapshot, { kind: 'section.area-projection', cycle, projected, first: 'cut', second: 'base' }, projectionInputs),
      fragmentFixture(snapshot, { kind: 'section.area-goal', plane: 'cut', cycle }, [
        { kind: 'section-boundary', plane: 'cut', cycle },
        metric(cycle, '2028'),
      ]),
    ];
    for (const f of fixtures) {
      const fragment = f.fragment();
      expect(fragment.title).not.toBe('');
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
      expect(rows(fragment.lines)).toBeLessThanOrEqual(sectionAreaProfile(f.app, new Map())!);
      expect(rows(fragment.lines)).toBeLessThanOrEqual(9);
      expect(fragment.segments.length).toBeGreaterThan(0);
      expect(fragment.uses).toEqual(expect.arrayContaining([...new Set(fragment.segments.flat())]));
      expect(fragment.lines.join('\n')).not.toMatch(/\\dfrac\{[^\n]*\\dfrac/);
      expect(() => f.render({ ...f.app }, f.context)).toThrow('outside its checked proof');
      expect(() => f.render({ ...f.app, snapshot: 'foreign' }, f.context)).toThrow('outside its checked proof');
    }
    expect(fixtures[3].fragment().lines).toEqual(['S_{KPQRUV}=26\\sqrt{3}']);
    expect(sectionAreaProfile(fixtures[3].app, new Map())).toBe(1);
    const projectedFragment = fixtures[2].fragment();
    expect(projectedFragment.notes.join(' ')).toContain('Каждая вершина ортогонально спроектирована');
    expect(projectedFragment.planes).toEqual(['cut', 'base']);
    expect(projectedFragment.segments).toEqual(
      expect.arrayContaining([
        ['K', 'A'],
        ['R', 'C'],
        ['U', 'U0'],
        ['V', 'V0'],
      ]),
    );
    expect(projectedFragment.lines.join('\n')).toContain('26\\sqrt{3}');
    expect(fixtures[1].fragment().lines.join('\n')).toContain('36-10=26');
    const replayed = replayedFragmentFixture(
      snapshot,
      projectionInputs,
      { kind: 'section.area-projection', cycle, projected, first: 'cut', second: 'base' },
      SECTION_AREA_RULES.find((rule) => rule.id === 'section.area-projection')!,
    );
    const diagram = createSectionMathTemplate(replayed.snapshot, replayed.proof)(
      { id: 'projection-comparison', applications: [replayed.root], dependsOn: [] },
      replayed.context.naming,
    );
    expect(diagram.cues.filter((cue) => cue.kind === 'polygon')).toHaveLength(2);
    expect(diagram.cues.some((cue) => cue.kind === 'plane' || cue.kind === 'segment')).toBe(false);
    expect(new Set(diagram.cues.flatMap((cue) => (cue.kind === 'point' ? [cue.label] : [])))).toEqual(
      new Set([...cycle, ...projected].map(displayName)),
    );
  });
  it('writes the pyramid two-triangle sum and keeps its shared diagonal in the cues', () => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '6' });
    for (const [id, b, t] of [
      ['P', 'A', '1/3'],
      ['M', 'B', '1/2'],
      ['N', 'D', '1/2'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: 'S', b, t } });
    const snapshot = createFigureSnapshot(scene, ['P', 'M', 'N'], {}, {})!;
    const f = fragmentFixture(
      snapshot,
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
    const fragment = f.fragment();
    expect(fragment.lines.join('\n')).toContain('6\\sqrt{6}');
    expect(fragment.segments).toEqual(
      expect.arrayContaining([
        ['N', 'M'],
        ['M', 'N'],
      ]),
    );
    expect(fragment.notes.join(' ')).toContain('без перекрытий и пропусков');
    expect(rows(fragment.lines)).toBeLessThanOrEqual(sectionAreaProfile(f.app, new Map())!);
  });
  it('carries an already proved triangular area without inventing a diagonal partition', () => {
    const f = fragmentFixture(world(), { kind: 'section.area-fan', cycle: ['A', 'B', 'C'], triangles: [['A', 'B', 'C']] }, [
      convex(['A', 'B', 'C']),
      triangle(['A', 'B', 'C'], '324'),
    ]);
    expect(f.fragment().lines).toEqual(['S_{ABC}=18']);
    expect(f.fragment().notes.join(' ')).not.toContain('Диагонали');
  });
  it('collects equal proved triangle areas and reports larger partitions without hiding rows', () => {
    const snapshot = world();
    const f = fragmentFixture(
      snapshot,
      {
        kind: 'section.area-fan',
        cycle: square,
        triangles: [
          ['A', 'B', 'C'],
          ['A', 'C', 'D'],
        ],
      },
      [convex(square), triangle(['A', 'B', 'C'], '324'), triangle(['A', 'C', 'D'], '324')],
    );
    expect(f.fragment().lines.join('\n')).toContain('2\\cdot 18');
    const large = {
      ...f.app,
      binding: { kind: 'section.area-fan' as const, cycle: square, triangles: Array.from({ length: 12 }, () => ['A', 'B', 'C'] as const) },
    };
    expect(sectionAreaProfile(large, new Map())).toBeGreaterThan(9);
    const unrelated = { ...f.app, binding: { kind: 'metric.pythagoras' as const, at: 'A', a: 'B', b: 'D' } };
    expect(sectionAreaProfile(unrelated, new Map())).toBeNull();
    expect(f.render(unrelated, f.context)).toBeNull();
  });
  it('preserves mathematical formulas and cue identities across locale selection', () => {
    const snapshot = world(),
      f = fragmentFixture(snapshot, corners, cornerInputs);
    setAppLocale('ru');
    const ru = f.fragment();
    setAppLocale('en');
    const en = f.fragment();
    expect(en.lines).toEqual(ru.lines);
    expect(en.segments).toEqual(ru.segments);
    expect(en.uses).toEqual(ru.uses);
    expect(en.notes.join(' ').length).toBeLessThanOrEqual(340);
    // New English messages are handed to the catalog owner; this lane never edits catalogs.
  });
});

describe('independent section area conclusion', () => {
  it('renders a nonempty final block when long parent annotations prevent contraction', () => {
    const rule = SECTION_AREA_RULES.find((entry) => entry.id === 'section.area-goal')!;
    const f = replayedFragmentFixture(
      world(),
      [{ kind: 'section-boundary', plane: 'cut', cycle }, metric(cycle, '2028')],
      { kind: 'section.area-goal', plane: 'cut', cycle },
      rule,
    );
    const groups = genericSectionPartitions(
      f.snapshot,
      f.proof,
      (app) => (app.id === f.root.id ? sectionAreaProfile(app, new Map())! : 1),
      (app) => (app.id === f.root.id ? 108 : 330),
    );
    expect(groups).toContainEqual([f.root.id]);
    const plan = buildRenderPlan(f.snapshot, f.proof, [sourceAdmit, rule], {
      policy: { id: 'long-parent-annotations', partition: () => groups, split: (block) => [block.applications.map((app) => app.id)] },
    });
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const render = createSectionAreaTemplate(f.snapshot, f.proof, f.math);
      const result = renderProof(f.snapshot, f.proof, plan, (block, naming) => {
        const app = block.applications[0];
        const applicationNaming = block.grouped ? naming.forApplication(app.id) : naming;
        const cues = [{ kind: 'polygon' as const, points: cycle.map((point) => f.proof.points[point]), color: 'a' as const }];
        if (app.id === f.root.id) {
          const fragment = render(app, { block, naming: applicationNaming })!;
          return { title: fragment.title, lines: fragment.lines, note: fragment.notes.join(' '), uses: fragment.uses, cues };
        }
        // Isolate the annotation budget from the source formula's mathematical content.
        const claim = app.outputs[0];
        const polygon = cycle.map((point) => applicationNaming.point(point).name).join('');
        return {
          title: 'Retained premise',
          lines: [claim.kind === 'section-boundary' ? `\\Sigma=${polygon}` : `S_{${polygon}}=26\\sqrt{3}`],
          note: 'Retained premise explanation. '.padEnd(330, '.'),
          uses: cycle,
          cues,
        };
      });
      expect(result.steps.at(-1)!.lines).toEqual(['S_{KPQRUV}=26\\sqrt{3}']);
      expect(result.steps.every((step) => step.lines.length > 0 && step.note!.length <= 340)).toBe(true);
      expect(result.diagnostics[result.steps.at(-1)!.id]).toEqual([f.root.id]);
      if (locale === 'en') expect(result.steps.at(-1)!.note).not.toMatch(/[А-Яа-яЁё]/);
    }
  });
});
