import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds, resolvePoint } from '../claim/truth';
import type { Application, Claim, EvidenceRef, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { parallelogramCentreDiagonals } from './faceCentres';
import { definitionGeneralBase, definitionGeneralExtrusion, definitionGeneralHeight, GENERAL_DEFINITION_RULES } from './generalDefinitions';
import { incidenceAffine, incidenceDefinition } from './pilotIncidence';
import { constructionMidpoint } from './pilotSquarePyramid';
import { sourceAdmit } from './pilotSources';
import { sectionDiagonalMidpoints } from './sectionShapes';

const context = { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false } as const;
const rules = [
  sourceAdmit,
  constructionMidpoint,
  incidenceDefinition,
  incidenceAffine,
  sectionDiagonalMidpoints,
  parallelogramCentreDiagonals,
  ...GENERAL_DEFINITION_RULES,
];
const baseBinding = { kind: 'definition.general-base', source: 'figure' } as const;
const extrusionBinding = { kind: 'definition.general-extrusion', source: 'figure' } as const;
function fixture(kind: string, angle = '60', mode = 'sas', centre: 'none' | 'auxiliary' | 'authored' = 'none') {
  const scene = templateScene(kind, {
    a: '5',
    b: '7',
    c: '8',
    angle,
    baseMode: mode,
    h: '3',
    foot: kind === 'parallelogram-pyramid' ? 'center' : 'A',
  });
  const definition = { kind: 'midpoint', a: 'A', b: 'C' } as const;
  const foot = centre === 'auxiliary' ? auxiliaryId(definition) : centre === 'authored' ? 'O' : 'A';
  if (centre === 'authored')
    scene.points.push({
      id: foot,
      name: 'TeacherO',
      role: 'aux',
      def: { kind: 'face-center', refs: ['A', 'B', 'C', 'D'], definition: 'parallelogram-diagonals' },
    });
  const snapshot = createFigureSnapshot(
    scene,
    centre === 'authored' ? [foot] : [],
    { base: { triple: ['A', 'B', 'C'] }, coincident: { triple: ['A', 'C', 'B'] } },
    centre === 'auxiliary' ? { [foot]: { origin: 'auxiliary', definition, preferredName: 'O' } } : {},
  )!;
  if (!snapshot || (snapshot.figure?.kind !== 'general-prism' && snapshot.figure?.kind !== 'general-pyramid'))
    throw new Error('Actual general source required');
  const source = snapshot.figure;
  const binding = {
    kind: 'definition.general-height',
    apex: source.kind === 'general-prism' ? source.top[0] : source.apex,
    foot,
    base: source.basePlane,
  } as const;
  return { scene, snapshot, source, foot, binding };
}
function chain(snapshot: ProofSnapshot) {
  const apps: Application[] = [];
  const add = (rule: RuleSpec, binding: RuleBinding, premises: EvidenceRef[] = []) => {
    const claims = premises.map((p) => apps.find((app) => app.id === p.app)!.outputs[p.output]);
    const answer = rule.check(snapshot, binding, claims);
    if (!answer) throw new Error(`Rejected fixture theorem ${binding.kind}`);
    const app = application(snapshot, binding, premises, answer.outputs, answer.introduces);
    apps.push(app);
    return app;
  };
  return { apps, add };
}
function heightChain(kind: string, centre: 'none' | 'auxiliary' | 'authored' = 'none', angle = '60', mode = 'sas') {
  const f = fixture(kind, angle, mode, centre),
    { apps, add } = chain(f.snapshot);
  const member = (point: string) =>
    add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: f.binding.base } });
  let premises: EvidenceRef[];
  if (centre === 'none') premises = [ref(member(f.foot))];
  else {
    const shape = add(definitionGeneralBase, baseBinding);
    let ac: EvidenceRef, bd: EvidenceRef;
    if (centre === 'auxiliary') {
      ac = ref(add(constructionMidpoint, { kind: 'construction.midpoint', point: f.foot, a: 'A', b: 'C' }));
      bd = ref(
        add(sectionDiagonalMidpoints, { kind: 'section.diagonal-midpoints', cycle: ['A', 'B', 'C', 'D'], point: f.foot }, [ref(shape), ac]),
      );
    } else {
      const source = add(sourceAdmit, { kind: 'source.admit', source: `definition.${f.foot}` });
      const diagonals = add(
        parallelogramCentreDiagonals,
        { kind: 'centre.parallelogram-diagonals', centre: f.foot, cycle: ['A', 'B', 'C', 'D'] },
        [ref(source)],
      );
      ac = ref(diagonals);
      bd = ref(diagonals, 1);
    }
    const a = member('A'),
      c = member('C');
    const incidence = add(incidenceAffine, { kind: 'incidence.affine', point: f.foot, carrier: { kind: 'plane', plane: f.binding.base } }, [
      ac,
      ref(a),
      ref(c),
    ]);
    premises = [ref(shape), ac, bd, ref(incidence)];
  }
  const leaf = add(definitionGeneralHeight, f.binding, premises),
    graph = candidate(apps);
  return {
    ...f,
    apps,
    leaf,
    graph,
    checked: replay(f.snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context }),
  };
}
function proposals(rule: RuleSpec, snapshot: ProofSnapshot, claims: readonly Claim[], binding?: RuleBinding, cap = Infinity) {
  let paid = 0,
    stopped = false;
  const view = {
    snapshot,
    facts: claims.map((claim) => ({ claim, key: factKey(claim) })),
    spend() {
      if (stopped || paid >= cap) {
        stopped = true;
        return false;
      }
      paid++;
      return true;
    },
  };
  return { proposals: [...(binding ? rule.boundDiscovery!.propose(view, binding) : rule.propose(view))], paid, stopped };
}

describe('frozen source-authorized general definitions', () => {
  it('exports frozen revision-one zero-cost inline definitions in the polyhedra chapter', () => {
    expect(Object.isFrozen(GENERAL_DEFINITION_RULES)).toBe(true);
    for (const rule of GENERAL_DEFINITION_RULES) {
      expect(Object.isFrozen(rule)).toBe(true);
      expect(rule).toMatchObject({ revision: 1, family: 'definition', chapter: 'polyhedra', cost: 0, print: 'inline' });
      expect(rule.boundDiscovery?.version).toBe(1);
    }
  });
  it('preserves the complete ordered parallelogram outputs across both templates and angles', () => {
    for (const kind of ['parallelepiped', 'parallelogram-pyramid'])
      for (const angle of ['60', '90']) {
        const { snapshot } = fixture(kind, angle);
        const checked = definitionGeneralBase.check(snapshot, baseBinding, [])!;
        expect(checked).toEqual({
          introduces: [],
          outputs: [
            { kind: 'shape', cycle: ['A', 'B', 'C', 'D'], property: 'parallelogram' },
            { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] },
            { kind: 'parallel-directions', first: ['A', 'B'], second: ['D', 'C'] },
            { kind: 'equal-directed-segments', first: ['A', 'D'], second: ['B', 'C'] },
            { kind: 'parallel-directions', first: ['A', 'D'], second: ['B', 'C'] },
          ],
        });
        const app = application(snapshot, baseBinding, [], checked.outputs),
          graph = candidate([app]);
        expect(replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(true);
        for (const first of [
          ['B', 'A'],
          ['A', 'C'],
        ] as const) {
          const altered = [...checked.outputs];
          altered[1] = { kind: 'equal-directed-segments', first, second: ['D', 'C'] };
          const falseApp = application(snapshot, baseBinding, [], altered),
            falseGraph = candidate([falseApp]);
          expect(replay(snapshot, falseGraph.candidate, falseGraph.store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
        }
        expect(definitionGeneralBase.check(snapshot, baseBinding, [checked.outputs[0]])).toBeNull();
        expect(proposals(definitionGeneralBase, snapshot, []).proposals).toEqual([{ binding: baseBinding, premises: [] }]);
      }
  });
  it('returns precisely the directed extrusion pairs including diagonals for triangular SAS/SSS and quadrilateral prisms', () => {
    for (const [kind, mode] of [
      ['general-prism', 'sas'],
      ['general-prism', 'sss'],
      ['parallelepiped', 'sas'],
    ])
      for (const angle of ['60', '90']) {
        const { snapshot, source } = fixture(kind, angle, mode);
        if (source.kind !== 'general-prism') throw new Error('Prism required');
        const checked = definitionGeneralExtrusion.check(snapshot, extrusionBinding, [])!;
        const expected: Claim[] = [],
          b = source.base.cycle,
          t = source.top;
        const pair = (first: readonly [string, string], second: readonly [string, string]) =>
          expected.push({ kind: 'equal-directed-segments', first, second }, { kind: 'parallel-directions', first, second });
        for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) pair([b[i], t[i]], [b[j], t[j]]);
        for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) pair([b[i], b[j]], [t[i], t[j]]);
        expect(checked).toEqual({ outputs: expected, introduces: [] });
        expect(new Set(checked.outputs.map(factKey)).size).toBe(checked.outputs.length);
        checked.outputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
        const app = application(snapshot, extrusionBinding, [], checked.outputs),
          graph = candidate([app]);
        expect(replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(true);
        expect(definitionGeneralExtrusion.check(snapshot, extrusionBinding, [checked.outputs[0]])).toBeNull();
        expect(proposals(definitionGeneralExtrusion, snapshot, []).proposals).toEqual([{ binding: extrusionBinding, premises: [] }]);
      }
  });
  it('rejects triangle bases, pyramid extrusion, legacy sources and wrong selectors', () => {
    for (const kind of ['general-prism', 'general-tetrahedron'])
      expect(definitionGeneralBase.check(fixture(kind).snapshot, baseBinding, [])).toBeNull();
    for (const kind of ['general-tetrahedron', 'parallelogram-pyramid'])
      expect(definitionGeneralExtrusion.check(fixture(kind).snapshot, extrusionBinding, [])).toBeNull();
    const legacy = createFigureSnapshot(templateScene('box', { a: '3', b: '4', c: '5' }), [], {}, {})!;
    for (const [rule, binding] of [
      [definitionGeneralBase, baseBinding],
      [definitionGeneralExtrusion, extrusionBinding],
    ] as const) {
      expect(rule.check(legacy, binding, [])).toBeNull();
      const wrong = structuredClone(binding);
      Reflect.set(wrong, 'source', 'selected');
      expect(rule.check(fixture('parallelepiped').snapshot, wrong, [])).toBeNull();
      expect(proposals(rule, fixture('parallelepiped').snapshot, [], wrong).proposals).toEqual([]);
    }
  });
  it('replays all native vertex heights with one actual incidence premise and no introduced points', () => {
    for (const kind of ['parallelepiped', 'general-prism', 'general-tetrahedron'])
      for (const angle of ['60', '90'])
        for (const mode of kind === 'parallelepiped' ? ['sas'] : ['sas', 'sss']) {
          const f = heightChain(kind, 'none', angle, mode);
          expect(f.checked.ok).toBe(true);
          expect(f.leaf.outputs).toEqual([
            { kind: 'line-perp-plane', line: ['A', f.binding.apex], plane: f.binding.base },
            { kind: 'length-sq', segment: ['A', f.binding.apex], value: q('9') },
          ]);
          expect(f.leaf.introduces).toEqual([]);
          if (f.checked.ok) expect(f.checked.proof.cost).toBe(0);
          const premises = f.leaf.premises.map((p) => f.graph.store[p.app].outputs[p.output]);
          expect(premises).toHaveLength(1);
          expect(definitionGeneralHeight.check(f.snapshot, f.binding, [])).toBeNull();
          for (const binding of [
            { ...f.binding, foot: 'B' },
            { ...f.binding, apex: f.source.kind === 'general-prism' ? f.source.top[1] : 'B' },
            { ...f.binding, base: 'coincident' },
            { ...f.binding, apex: f.foot },
          ])
            expect(definitionGeneralHeight.check(f.snapshot, binding, premises)).toBeNull();
          expect(proposals(definitionGeneralHeight, f.snapshot, premises).proposals).toEqual([
            { binding: f.binding, premises: premises.map(factKey) },
          ]);
        }
  });
  it('requires both actual diagonal midpoint witnesses and ordinary centre introduction ancestry', () => {
    for (const centre of ['auxiliary', 'authored'] as const)
      for (const angle of ['60', '90']) {
        const f = heightChain('parallelogram-pyramid', centre, angle);
        expect(f.checked.ok).toBe(true);
        const premises = f.leaf.premises.map((p) => f.graph.store[p.app].outputs[p.output]);
        expect(premises.map((c) => c.kind)).toEqual(['shape', 'division', 'division', 'in-plane']);
        expect(f.leaf.outputs[1]).toEqual({ kind: 'length-sq', segment: [f.foot, 'S'].sort(), value: radSquare(q('3')) });
        expect(f.leaf.introduces).toEqual([]);
        if (f.checked.ok) {
          expect(f.checked.proof.cost).toBe(3 - Number(centre === 'authored') * 2);
          expect(f.checked.proof.applications.filter((a) => a.introduces.length)).toHaveLength(centre === 'auxiliary' ? 1 : 0);
        }
        for (let i = 0; i < premises.length; i++)
          expect(
            definitionGeneralHeight.check(
              f.snapshot,
              f.binding,
              premises.filter((_, at) => at !== i),
            ),
          ).toBeNull();
        expect(definitionGeneralHeight.check(f.snapshot, f.binding, [premises[0], premises[2], premises[1], premises[3]])).toBeNull();
        expect(definitionGeneralHeight.check(f.snapshot, f.binding, [...premises, premises[0]])).toBeNull();
        const reversed = premises.map((p) => (p.kind === 'division' ? { ...p, a: p.b, b: p.a } : p));
        expect(definitionGeneralHeight.check(f.snapshot, f.binding, reversed)).toEqual({ outputs: f.leaf.outputs, introduces: [] });
        expect(proposals(definitionGeneralHeight, f.snapshot, premises, f.binding).proposals).toEqual([
          { binding: f.binding, premises: premises.map(factKey) },
        ]);
        for (const app of f.apps.filter((a) => a.id !== f.leaf.id)) {
          const store = { ...f.graph.store };
          delete store[app.id];
          expect(replay(f.snapshot, f.graph.candidate, store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
        }
        if (centre === 'auxiliary') {
          const omitted = f.apps.filter((a) => a.rule !== 'construction.midpoint');
          const graph = candidate(omitted);
          expect(replay(f.snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
        }
      }
  });
  it('blocks stale scenes, height modes, native pairing and descriptors without coordinate-derived premises', () => {
    const f = heightChain('parallelepiped');
    const { id: _id, ...input } = f.snapshot;
    const premises = f.leaf.premises.map((p) => f.graph.store[p.app].outputs[p.output]);
    const changed = structuredClone(input.admission!);
    changed.scene.template!.params.h = '11';
    const altered = structuredClone(f.source);
    Reflect.set(altered.vertical, 'mode', 'lateral-edge');
    const wrongHeight = { ...f.source, vertical: { ...f.source.vertical, value: q('11') } };
    const swapped = structuredClone(f.source);
    if (swapped.kind === 'general-prism') Reflect.set(swapped, 'top', [...swapped.top].reverse());
    for (const data of [
      { ...input, admission: changed },
      { ...input, figure: altered },
      { ...input, figure: wrongHeight },
      { ...input, figure: swapped },
      { ...input, figure: undefined },
      { ...input, sources: {} },
    ]) {
      const snapshot = freezeSnapshot(data);
      expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(false);
      expect(definitionGeneralHeight.check(snapshot, f.binding, premises)).toBeNull();
      expect(definitionGeneralBase.check(snapshot, baseBinding, [])).toBeNull();
      expect(definitionGeneralExtrusion.check(snapshot, extrusionBinding, [])).toBeNull();
    }
    const centre = fixture('parallelogram-pyramid', '60', 'sas', 'auxiliary');
    expect(definitionGeneralHeight.check(centre.snapshot, centre.binding, [])).toBeNull();
    expect(proposals(definitionGeneralHeight, centre.snapshot, []).proposals).toEqual([]);
  });
  it('does not reuse witnesses for a different foot at the same exact position', () => {
    const f = heightChain('parallelogram-pyramid', 'auxiliary');
    const scene = structuredClone(f.scene);
    scene.points.push({ id: 'Alias', name: 'TeacherAlias', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const snapshot = createFigureSnapshot(scene, ['Alias'], f.snapshot.planes, { [f.foot]: f.snapshot.points[f.foot] })!;
    expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
    expect(resolvePoint(snapshot, 'Alias')).toEqual(resolvePoint(snapshot, f.foot));
    const premises = f.leaf.premises.map((p) => f.graph.store[p.app].outputs[p.output]);
    const wrong = { ...f.binding, foot: 'Alias' };
    expect(definitionGeneralHeight.check(snapshot, wrong, premises)).toBeNull();
    expect(proposals(definitionGeneralHeight, snapshot, premises, wrong).proposals).toEqual([]);
    expect(definitionGeneralHeight.check(snapshot, f.binding, premises)?.outputs).toEqual(f.leaf.outputs);
  });
  it('keeps certified lists under local restriction and pays rejected candidates and interruption', () => {
    const f = heightChain('parallelogram-pyramid', 'auxiliary');
    const claims = f.leaf.premises.map((p) => f.graph.store[p.app].outputs[p.output]);
    const noise: Claim = { kind: 'division', point: 'B', a: 'A', b: 'C', t: q('1/3') };
    const full = proposals(definitionGeneralHeight, f.snapshot, [noise, ...claims], f.binding);
    expect(full.proposals).toEqual(proposals(definitionGeneralHeight, f.snapshot, claims, f.binding).proposals);
    for (let i = 0; i < claims.length; i++)
      expect(
        proposals(
          definitionGeneralHeight,
          f.snapshot,
          claims.filter((_, at) => at !== i),
          f.binding,
        ).proposals,
      ).toEqual([]);
    for (let cap = 0; cap < full.paid; cap++)
      expect(proposals(definitionGeneralHeight, f.snapshot, [noise, ...claims], f.binding, cap).proposals).toEqual([]);
    expect(proposals(definitionGeneralHeight, f.snapshot, [noise, ...claims]).paid).toBeGreaterThan(claims.length);
  });
});
