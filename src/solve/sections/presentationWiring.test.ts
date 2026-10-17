import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot } from '../rules/figureSources';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { regularCentralAngle, regularCentralAngleClaim, regularChord } from '../rules/regularPolygon';
import { setAppLocale } from '../../i18n/locale';
import { application, fixed, q, ref } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, NamingContext, ProofSnapshot, ReplayedProof, RuleBinding, RuleSpec } from '../claim/types';
import { incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { projectionDivision } from '../rules/projectionDivision';
import { areaTrianglePolygon, areaRegularFan } from '../rules/solidMeasures';
import { sectionAreaHomothety } from '../rules/sectionAreaRelations';
import { sourceAdmit } from '../rules/pilotSources';
import { positionNativeOutside, positionDivisionOutside } from '../rules/positions';
import { SECTION_AREA_RULES } from '../rules/sectionAreas';
import { holds, resolvePoint } from '../claim/truth';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { applicationCost } from '../claim/policy';
import { consumedSlots } from '../templates/math';
import { rebuild, sectionBase, sectionInput } from './prepare.testSupport';
import { SECTION_RULES, pyramidSectionAreaPlanner } from './registry';
import { createSectionRenderPolicy, sectionNoteEnvelope } from './renderPolicy';
import { createSectionMathTemplate, sectionFormulaProfile } from './templates';

afterEach(() => setAppLocale('ru'));

/** Actual checked theorem with isolated premise records; no complete section/root-policy replay is claimed. */
function fragmentFixture(snapshot: ProofSnapshot, inputs: readonly Claim[], binding: RuleBinding, rule: RuleSpec) {
  inputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
  const parents = inputs.map((claim, i) => application(snapshot, { kind: 'source.admit', source: `fixture:${i}` }, [], [claim]));
  const checked = rule.check(snapshot, binding, inputs);
  if (!checked) throw Error('Section lemma fixture failed its actual theorem check');
  checked.outputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
  const root = application(
    snapshot,
    binding,
    parents.map((app) => ref(app)),
    checked.outputs,
    checked.introduces,
  );
  const context = { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false } as const;
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context,
    root: ref(root),
    applications: [...parents, root],
    cost: applicationCost(rule, root, context),
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
  };
  const point = (id: string) => ({ id, name: snapshot.points[id].name ?? id, position: proof.points[id] });
  const naming: NamingContext = {
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, point(id).name])),
    point,
    planeRef: (id) => planeReference(snapshot.planes[id]),
    plane: (id) => requirePlaneTriple(snapshot, id).map(point),
    forApplication: () => {
      throw Error('Single-fragment fixture');
    },
  };
  return { snapshot, proof, root, context: { naming } };
}

/** Truthful isolated presentation fixtures, not native-source complete section proofs or search gates. */
function examples(): { base: ProofSnapshot; inputs: Claim[]; binding: RuleBinding; rule: RuleSpec }[] {
  const native = sectionBase();
  const base = rebuild(native, { planes: { ...native.planes, base: { triple: ['A', 'B', 'C'] } } });
  const projection = freezeSnapshot({
    points: {
      A: fixed(0, 0, 2),
      B: fixed(6, 0, 2),
      P: fixed(2, 0, 2),
      A0: fixed(0, 0, 0),
      B0: fixed(6, 0, 0),
      F: fixed(2, 0, 0),
      Z: fixed(0, 1, 0),
    },
    planes: { base: { triple: ['A0', 'B0', 'Z'] } },
    sources: {},
    reservedNames: [],
    section: { kind: 'section', plane: 'base', goalCorners: [] },
  });
  const diagonal = SECTION_AREA_RULES.find((r) => r.id === 'section.area-perpendicular-diagonals')!;
  return [
    {
      base,
      inputs: [],
      binding: { kind: 'position.native-outside', point: 'A1', plane: 'base', face: ['A', 'B', 'C', 'D'] },
      rule: positionNativeOutside,
    },
    {
      base,
      inputs: [
        { kind: 'division', point: 'K', a: 'A', b: 'A1', t: q('1/3') },
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'not-in-plane', point: 'A1', plane: 'base' },
      ],
      binding: { kind: 'position.division-outside', point: 'K', a: 'A', b: 'A1', plane: 'base' },
      rule: positionDivisionOutside,
    },
    {
      base,
      inputs: [
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'in-plane', point: 'B', plane: 'base' },
        { kind: 'not-in-plane', point: 'K', plane: 'base' },
      ],
      binding: { kind: 'incidence.noncollinear-plane', triangle: ['A', 'B', 'K'], plane: 'base' },
      rule: incidenceNoncollinearPlane,
    },
    {
      base: projection,
      inputs: [
        { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('1/3') },
        { kind: 'foot-plane', point: 'A', foot: 'A0', plane: 'base' },
        { kind: 'foot-plane', point: 'B', foot: 'B0', plane: 'base' },
        { kind: 'foot-plane', point: 'P', foot: 'F', plane: 'base' },
      ],
      binding: { kind: 'projection.division', point: 'P', a: 'A', b: 'B', foot: 'F', firstFoot: 'A0', secondFoot: 'B0', plane: 'base' },
      rule: projectionDivision,
    },
    {
      base,
      inputs: [
        { kind: 'convex-polygon', cycle: ['A', 'B', 'C', 'D'] },
        { kind: 'orthogonal-directions', first: ['A', 'C'], second: ['B', 'D'] },
        { kind: 'length-sq', segment: ['A', 'C'], value: q('72') },
        { kind: 'length-sq', segment: ['B', 'D'], value: q('72') },
      ],
      binding: { kind: 'section.area-perpendicular-diagonals', cycle: ['A', 'B', 'C', 'D'] },
      rule: diagonal,
    },
  ];
}

describe('section quality lemma assembly', () => {
  it('bounds the actual English literal-source note at 47 characters', () => {
    const base = sectionBase();
    setAppLocale('en');
    let maximum = 0;
    for (const source of Object.keys(base.sources)) {
      const f = fragmentFixture(base, [], { kind: 'source.admit', source }, sourceAdmit);
      const block = { id: 'source', applications: [f.root], dependsOn: [] };
      const rendered = createSectionMathTemplate(f.snapshot, f.proof)(block, f.context.naming);
      const bound = sectionNoteEnvelope(f.root, f.snapshot, f.proof);
      expect(rendered.note.length).toBeLessThanOrEqual(bound);
      if (f.root.outputs[0].kind !== 'division') {
        maximum = Math.max(maximum, rendered.note.length);
        expect(bound).toBe(47);
      }
    }
    expect(maximum).toBe(47);
  });

  it('bounds octahedral consumed-square labels and twelve-gon central-angle notes in both languages', () => {
    // Actual theorem checks with isolated truthful premises; these are not section-root replays.
    const octa = templateScene('octahedron', { a: '3' });
    octa.points.find((point) => point.id === 'A')!.name = 'Authored vertex';
    const base = createFigureSnapshot(octa, [], { equator: { triple: ['A', 'B', 'C'] } }, {})!;
    const f = fragmentFixture(base, [], { kind: 'definition.octahedron', source: 'figure' }, definitionOctahedron);
    const scene = templateScene('prism', { n: '12', a: '2', h: '3' });
    const cycle = scene.points.slice(0, 12).map((point) => point.id);
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: cycle[0], b: cycle[6] } });
    const regular = createFigureSnapshot(scene, ['O'], {}, {})!;
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const [output, claim] of f.root.outputs.entries()) {
        if (claim.kind !== 'square') continue;
        const proof = { ...f.proof, root: ref(f.root, output) };
        const rendered = createSectionMathTemplate(base, proof)(
          { id: 'central-square', applications: [f.root], dependsOn: [] },
          f.context.naming,
        );
        expect(rendered.note.length).toBeLessThanOrEqual(sectionNoteEnvelope(f.root, base, proof));
        expect(rendered.note.length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect(rendered.note).not.toMatch(/[А-Яа-яЁё]/);
      }
      for (let gap = 1; gap <= 6; gap++) {
        const g = fragmentFixture(
          regular,
          [
            { kind: 'regular-polygon', cycle },
            { kind: 'polygon-centre', point: 'O', cycle },
          ],
          { kind: 'regular.central-angle', cycle, centre: 'O', first: cycle[0], second: cycle[gap] },
          regularCentralAngle,
        );
        const rendered = createSectionMathTemplate(regular, g.proof)(
          { id: 'central-angle', applications: [g.root], dependsOn: [] },
          g.context.naming,
        );
        expect(rendered.note.length).toBeLessThanOrEqual(sectionNoteEnvelope(g.root, regular, g.proof));
        expect(rendered.lines.length).toBe(sectionFormulaProfile(g.root, consumedSlots(g.proof)));
        if (locale === 'en') expect(rendered.note).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
  });

  it('bounds both chord explanation branches from their actual signed central-angle premise', () => {
    // Isolated truthful theorem fixtures; full native section replay is checked separately.
    const scene = templateScene('prism', { n: '6', a: '2', h: '3' });
    const cycle = ['A', 'B', 'C', 'D', 'E', 'F'];
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
    const base = createFigureSnapshot(scene, ['O'], {}, {})!;
    for (const second of ['B', 'C', 'D']) {
      const angle = regularCentralAngleClaim(cycle, 'O', 'A', second)!;
      const f = fragmentFixture(
        base,
        [
          { kind: 'regular-polygon', cycle },
          { kind: 'polygon-centre', point: 'O', cycle },
          angle,
          { kind: 'length-sq', segment: ['O', 'A'], value: q('4') },
        ],
        { kind: 'regular.chord', cycle, centre: 'O', first: 'A', second },
        regularChord,
      );
      expect(sectionNoteEnvelope(f.root, base, f.proof)).toBe(second === 'D' ? 77 : 123);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = createSectionMathTemplate(base, f.proof)({ id: 'chord', applications: [f.root], dependsOn: [] }, f.context.naming);
        expect(rendered.note.length).toBeLessThanOrEqual(sectionNoteEnvelope(f.root, base, f.proof));
        expect(rendered.lines.length).toBeLessThanOrEqual(sectionFormulaProfile(f.root, consumedSlots(f.proof)));
        rendered.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
        if (locale === 'en') expect(rendered.note).not.toMatch(/[А-Яа-яЁё]/);
      }
      const incomplete = { ...f.proof, applications: [f.root] };
      expect(() => sectionNoteEnvelope(f.root, base, incomplete)).toThrow('checked central angle');
    }
  });

  it('wires B2 and S1 checked fragments and their bilingual formula and note envelopes', () => {
    // Truthful isolated theorem fixtures; full H root replay uses the frozen native caches.
    const base = freezeSnapshot({
      points: {
        S: fixed(0, 0, 0),
        A: fixed(3, 0, 0),
        B: fixed(0, 3, 0),
        C: fixed(0, 0, 3),
        P: fixed(1, 0, 0),
        Q: fixed(0, 1, 0),
        R: fixed(0, 0, 1),
      },
      planes: { cut: { triple: ['P', 'Q', 'R'] } },
      sources: {},
      reservedNames: [],
      section: { kind: 'section', plane: 'cut', goalCorners: [] },
    });
    const homothety = fragmentFixture(
      base,
      [
        { kind: 'convex-polygon', cycle: ['P', 'Q', 'R'] },
        { kind: 'convex-polygon', cycle: ['A', 'B', 'C'] },
        { kind: 'polygon-area-sq', cycle: ['A', 'B', 'C'], value: q('243/4') },
        ...(['P', 'Q', 'R'] as const).map((point, i): Claim => ({ kind: 'division', point, a: 'S', b: ['A', 'B', 'C'][i], t: q('1/3') })),
      ],
      { kind: 'section.area-homothety', apex: 'S', first: ['P', 'Q', 'R'], second: ['A', 'B', 'C'] },
      sectionAreaHomothety,
    );
    const triangle = fragmentFixture(
      base,
      [{ kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('243/4') }],
      { kind: 'area.triangle-polygon', cycle: ['A', 'B', 'C'] },
      areaTrianglePolygon,
    );
    const scene = templateScene('pyramid', { n: '6', a: '2', h: '3' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
    const hex = createFigureSnapshot(scene, ['O'], {}, {})!;
    const cycle = ['A', 'B', 'C', 'D', 'E', 'F'];
    const fan = fragmentFixture(
      hex,
      [
        { kind: 'regular-polygon', cycle },
        { kind: 'polygon-centre', cycle, point: 'O' },
        { kind: 'triangle-area-sq', triangle: ['O', 'A', 'B'], value: q('3') },
      ],
      { kind: 'area.regular-fan', cycle, centre: 'O' },
      areaRegularFan,
    );
    for (const f of [homothety, triangle, fan])
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const block = { id: 'H-fragment', applications: [f.root], dependsOn: [] };
        const out = createSectionMathTemplate(f.snapshot, f.proof)(block, f.context.naming);
        expect(out.lines.length).toBeLessThanOrEqual(sectionFormulaProfile(f.root, consumedSlots(f.proof)));
        expect(out.note.length).toBeLessThanOrEqual(sectionNoteEnvelope(f.root, f.snapshot, f.proof));
        expect(out.lines.length).toBeLessThanOrEqual(9);
        out.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
        if (locale === 'en') expect(out.title + out.note).not.toMatch(/[А-Яа-яЁё]/);
      }
  });

  it('declares both complete pyramid area competitors over the same corner inventory', () => {
    const base = sectionBase(sectionInput('pyramid'));
    const recipes = pyramidSectionAreaPlanner({
      base,
      question: base.section!,
      context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false },
    });
    expect(recipes).toHaveLength(2);
    expect(recipes[0].ruleIds).toContain('section.area-fan');
    expect(recipes[1].ruleIds).toContain('section.area-perpendicular-diagonals');
    expect(recipes[0].cycle).toEqual(recipes[1].cycle);
    expect(recipes[0].auxiliaries).toEqual(recipes[1].auxiliaries);
    expect(recipes[0].goalCorners).toEqual(recipes[1].goalCorners);
    expect(recipes.every((r) => r.ruleIds.every((id) => SECTION_RULES.some((rule) => rule.id === id)))).toBe(true);
  });

  it('retains the shared rule objects without admitting unrelated position rules', () => {
    for (const { rule } of examples()) expect(SECTION_RULES.find((r) => r.id === rule.id)).toBe(rule);
    expect(SECTION_RULES.some((r) => r.id === 'position.skew')).toBe(false);
  });
  it('passes every new checked lemma through the actual section policy and bilingual section template', () => {
    for (const { base, inputs, binding, rule } of examples()) {
      const f = fragmentFixture(base, inputs, binding, rule);
      // Only this lemma block is rendered; fixture-premise admissions are not a claimed school proof.
      const block = { id: 'checked-lemma', applications: [f.root], dependsOn: [] };
      const policy = createSectionRenderPolicy([f.snapshot]);
      expect(policy.split(block, f.proof)).toEqual([[f.root.id]]);
      const refs = JSON.stringify(f.root.premises);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = createSectionMathTemplate(f.snapshot, f.proof)(block, f.context.naming);
        const rows = rendered.lines.reduce((sum, line) => sum + (line.match(/\\\\/g)?.length ?? 0) + 1, 0);
        expect(rows).toBeGreaterThan(0);
        expect(rows).toBeLessThanOrEqual(sectionFormulaProfile(f.root, consumedSlots(f.proof)));
        expect(rows).toBeLessThanOrEqual(9);
        expect(rendered.note!.length).toBeLessThanOrEqual(sectionNoteEnvelope(f.root, f.snapshot, f.proof));
        expect(rendered.note!.length).toBeLessThanOrEqual(340);
        expect(rendered.cues.length).toBeGreaterThan(0);
        rendered.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
        if (locale === 'en') expect(rendered.note).not.toMatch(/[А-Яа-яЁё]/);
      }
      expect(JSON.stringify(f.root.premises)).toBe(refs);
    }
  });
});
