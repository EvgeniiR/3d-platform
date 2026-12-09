import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radDiv, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, PlaneRecord, ProofSnapshot, RuleBinding, RuleSpec, Square } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { definitionOctahedron } from './definitionOctahedron';
import { constructionMidpoint } from './pilotSquarePyramid';
import { sourceAdmit } from './pilotSources';
import { sectionNativeFaces, sectionPlaneDefinition } from './sectionIncidence';
import { regularRadius } from './regularMetric';
import { definitionNativeRectangle, octahedronCentralAxes, NATIVE_SOLID_PROPERTY_RULES } from './nativeSolidProperties';

type Axes = Extract<RuleBinding, { kind: 'octahedron.central-axes' }>;
const context = { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false } as const;
const orientations = (cycle: readonly string[]): Square[] =>
  [cycle, [...cycle].reverse()].flatMap((order) =>
    order.map((_, i): Square => [order[i], order[(i + 1) % 4], order[(i + 2) % 4], order[(i + 3) % 4]]),
  );
function octa(scale = '3', partition = 0, renamed = false, authored = false, semantic = false) {
  const scene = templateScene('octahedron', { a: scale });
  if (renamed)
    scene.points.forEach((point, i) => {
      point.id = `native-${i}`;
      point.name = `Teacher ${i}`;
    });
  const initial = createFigureSnapshot(scene, [], {}, {})!,
    figure = initial.figure!;
  if (figure.kind !== 'regular-octahedron') throw Error('Expected octahedron');
  const [a, b, c, d] = figure.equator,
    [s, t] = figure.poles;
  const equators: Square[] = [figure.equator, [s, a, t, c], [s, b, t, d]],
    poles = [figure.poles, [b, d] as const, [a, c] as const][partition],
    equator = equators[partition];
  const definition = { kind: 'midpoint' as const, a: equator[2], b: equator[0] },
    centre = authored ? 'TeacherO' : auxiliaryId(definition);
  if (authored)
    scene.points.push({ id: centre, name: 'Teacher O', role: 'aux', def: { kind: 'on-line', a: equator[2], b: equator[0], t: '1/2' } });
  if (semantic)
    equator
      .slice(0, 3)
      .forEach((point, i) =>
        scene.points.push({ id: `H${i}`, name: `H${i}`, role: 'aux', def: { kind: 'midpoint', a: poles[0], b: point } }),
      );
  const plane: PlaneRecord = semantic
    ? { definition: { form: 'parallel-plane', point: equator[0], reference: ['H0', 'H1', 'H2'] } }
    : { triple: [equator[0], equator[1], equator[2]] };
  const snapshot = createFigureSnapshot(
    scene,
    [...(authored ? [centre] : []), ...(semantic ? ['H0', 'H1', 'H2'] : [])],
    { equator: plane },
    authored ? {} : { [centre]: { origin: 'auxiliary', definition, preferredName: 'O' } },
  )!;
  const binding: Axes = { kind: 'octahedron.central-axes', equator, poles, centre, plane: 'equator' };
  return { snapshot, binding, definition, scene };
}
/** Explicit typed hypotheses for leaf checking; production ancestry is exercised separately below. */
function inputs(b: Axes): Claim[] {
  const [a, b0, c, d] = b.equator,
    [s, t] = b.poles;
  return [
    { kind: 'square', cycle: b.equator },
    { kind: 'square', cycle: [s, a, t, c] },
    { kind: 'square', cycle: [s, b0, t, d] },
    { kind: 'division', point: b.centre, a: c, b: a, t: q('1/2') },
    ...b.equator.map((point): Claim => ({ kind: 'in-plane', point, plane: b.plane })),
  ];
}
function proofBuilder(snapshot: ProofSnapshot) {
  const apps: Application[] = [],
    evidence = new Map<string, EvidenceRef>();
  const add = (rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[] = []) => {
    const checked = rule.check(snapshot, binding, premises);
    if (!checked) throw Error(`Rejected ${binding.kind}`);
    const refs = premises.map((claim) => {
      const found = evidence.get(factKey(claim));
      if (!found) throw Error(`Missing real producer for ${claim.kind}`);
      return found;
    });
    const app = application(snapshot, binding, refs, checked.outputs, checked.introduces);
    apps.push(app);
    app.outputs.forEach((claim, slot) => evidence.set(factKey(claim), ref(app, slot)));
    return app;
  };
  return { apps, add };
}

describe('validated native solid properties', () => {
  it('reads only native box faces and right-prism lateral faces across cyclic roles, scales and names', () => {
    for (const scale of ['1/3', 'sqrt(2)', '5'])
      for (const renamed of [false, true])
        for (const [kind, n] of [
          ['box', '4'],
          ['cube', '4'],
          ['prism', '3'],
          ['prism', '4'],
          ['prism', '6'],
          ['prism', '8'],
          ['prism', '12'],
        ]) {
          const scene = templateScene(kind, { n, a: scale, b: `2*(${scale})`, c: `3*(${scale})`, h: `4*(${scale})` });
          if (renamed)
            scene.points.forEach((point, i) => {
              point.id = `native-${i}`;
              point.name = `Teacher ${i}`;
            });
          const snapshot = createFigureSnapshot(scene, [], {}, {})!,
            before = stableKey(snapshot),
            faces = sectionNativeFaces(snapshot.figure!);
          expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
          for (const face of kind === 'prism' ? faces.slice(2) : faces)
            for (const cycle of orientations(face)) {
              expect(definitionNativeRectangle.check(snapshot, { kind: 'definition.native-rectangle', cycle }, [])).toEqual({
                outputs: [{ kind: 'shape', cycle, property: 'rectangle' }],
                introduces: [],
              });
            }
          if (kind === 'prism' && n === '4')
            expect(
              definitionNativeRectangle.check(snapshot, { kind: 'definition.native-rectangle', cycle: faces[0] as Square }, []),
            ).toBeNull();
          expect(stableKey(snapshot)).toBe(before);
        }
  });

  it('rejects bow ties, diagonal sections, repeated or aliased vertices, unsupported and stale declarations', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' }),
      snapshot = createFigureSnapshot(scene, [], {}, {})!;
    for (const cycle of [
      ['A', 'C', 'B', 'D'],
      ['A', 'B', 'C', 'A'],
      ['A', 'C', 'C1', 'A1'],
    ] as Square[])
      expect(definitionNativeRectangle.check(snapshot, { kind: 'definition.native-rectangle', cycle }, [])).toBeNull();
    const native = scene.points.find((point) => point.id === 'A')!;
    scene.points.push({ ...structuredClone(native), id: 'Alias', name: 'Alias', role: 'aux' });
    const alias = createFigureSnapshot(scene, ['Alias'], {}, {})!;
    expect(FIGURE_AUTHORITY.validate(alias)).toBe(true);
    expect(definitionNativeRectangle.check(alias, { kind: 'definition.native-rectangle', cycle: ['Alias', 'B', 'C', 'D'] }, [])).toBeNull();
    const { id: _, ...data } = snapshot;
    const unbacked = freezeSnapshot({ ...data, admission: undefined });
    expect(definitionNativeRectangle.check(unbacked, { kind: 'definition.native-rectangle', cycle: ['A', 'B', 'C', 'D'] }, [])).toBeNull();
    const changed = structuredClone(snapshot.admission!);
    changed.scene.template!.params.a = '7';
    expect(
      definitionNativeRectangle.check(
        freezeSnapshot({ ...data, admission: changed }),
        { kind: 'definition.native-rectangle', cycle: ['A', 'B', 'C', 'D'] },
        [],
      ),
    ).toBeNull();
    const pyramid = createFigureSnapshot(templateScene('pyramid', { n: '4', a: '2', h: '3' }), [], {}, {})!;
    expect(definitionNativeRectangle.check(pyramid, { kind: 'definition.native-rectangle', cycle: ['A', 'B', 'C', 'D'] }, [])).toBeNull();
  });

  it('preserves the seven geometric output slots for every native antipodal partition and direction', () => {
    for (const scale of ['1/3', '3', 'sqrt(2)'])
      for (const renamed of [false, true])
        for (const partition of [0, 1, 2]) {
          const f = octa(scale, partition, renamed),
            before = stableKey(f.snapshot);
          for (const equator of orientations(f.binding.equator))
            for (const poles of [f.binding.poles, [f.binding.poles[1], f.binding.poles[0]] as const]) {
              const binding: Axes = { ...f.binding, equator, poles },
                premises = inputs(binding),
                result = octahedronCentralAxes.check(f.snapshot, binding, premises);
              expect(premises.every((claim) => holds(f.snapshot, claim))).toBe(true);
              expect(result).not.toBeNull();
              const cycles = [equator, [poles[0], equator[0], poles[1], equator[2]], [poles[0], equator[1], poles[1], equator[3]]];
              expect(result!.outputs).toEqual([
                ...cycles.map((cycle) => ({ kind: 'polygon-centre', point: binding.centre, cycle })),
                { kind: 'on-line', point: binding.centre, line: poles },
                { kind: 'in-plane', point: binding.centre, plane: binding.plane },
                ...poles.map((pole) => ({ kind: 'line-perp-plane', line: [pole, binding.centre], plane: binding.plane })),
              ]);
              expect(result!.introduces).toEqual([]);
            }
          expect(stableKey(f.snapshot)).toBe(before);
        }
  });

  it('requires every real square, midpoint and semantic equator-incidence premise', () => {
    const f = octa(),
      premises = inputs(f.binding);
    for (let slot = 0; slot < premises.length; slot++)
      expect(
        octahedronCentralAxes.check(
          f.snapshot,
          f.binding,
          premises.filter((_, i) => i !== slot),
        ),
      ).toBeNull();
    const wrongSquare = [...premises];
    wrongSquare[1] = premises[0];
    expect(octahedronCentralAxes.check(f.snapshot, f.binding, wrongSquare)).toBeNull();
    for (const t of ['0', '1', '1/3', '-1/2']) {
      const wrongMidpoint = [...premises];
      wrongMidpoint[3] = { kind: 'division', point: f.binding.centre, a: 'A', b: 'C', t: q(t) };
      expect(octahedronCentralAxes.check(f.snapshot, f.binding, wrongMidpoint)).toBeNull();
    }
    for (const [a, b] of [
      ['B', 'D'],
      ['S', 'S1'],
    ]) {
      const otherAxis = [...premises];
      otherAxis[3] = { kind: 'division', point: f.binding.centre, a, b, t: q('1/2') };
      expect(octahedronCentralAxes.check(f.snapshot, f.binding, otherAxis)).toEqual(
        octahedronCentralAxes.check(f.snapshot, f.binding, premises),
      );
    }
    for (const binding of [
      { ...f.binding, poles: ['S', 'A'] as const },
      { ...f.binding, equator: ['A', 'C', 'B', 'D'] as Square },
      { ...f.binding, centre: 'A' },
      { ...f.binding, plane: 'missing' },
    ])
      expect(octahedronCentralAxes.check(f.snapshot, binding, inputs(binding))).toBeNull();
    const { id: _, ...data } = f.snapshot,
      wrongPlane = freezeSnapshot({ ...data, planes: { equator: { triple: ['A', 'B', 'S'] } } });
    expect(octahedronCentralAxes.check(wrongPlane, f.binding, premises)).toBeNull();
    const missingSource = freezeSnapshot({ ...data, admission: undefined });
    expect(octahedronCentralAxes.check(missingSource, f.binding, premises)).toBeNull();
    const stale = structuredClone(f.snapshot.admission!);
    stale.scene.template!.params.a = '9';
    expect(octahedronCentralAxes.check(freezeSnapshot({ ...data, admission: stale }), f.binding, premises)).toBeNull();
    // A semantic parallel-plane record is retained, with independently supplied typed memberships.
    const semantic = octa('3', 0, false, false, true);
    const actual = octahedronCentralAxes.check(semantic.snapshot, semantic.binding, inputs(semantic.binding));
    expect(actual?.outputs[4]).toEqual({ kind: 'in-plane', point: semantic.binding.centre, plane: 'equator' });
    expect(stableKey(semantic.snapshot.planes.equator)).toContain('parallel-plane');
  });

  it('replays original sources and a separate midpoint, retaining all eight refs and both subsequent radius derivations', () => {
    for (const authored of [false, true])
      for (const partition of [0, 1, 2]) {
        const f = octa('3', partition, true, authored),
          p = proofBuilder(f.snapshot),
          native = p.add(definitionOctahedron, { kind: 'definition.octahedron', source: 'figure' });
        const midpoint = authored
          ? p.add(sourceAdmit, { kind: 'source.admit', source: `definition.${f.binding.centre}` })
          : p.add(constructionMidpoint, { kind: 'construction.midpoint', point: f.binding.centre, a: f.definition.a, b: f.definition.b });
        p.add(sectionPlaneDefinition, { kind: 'section.plane-definition', plane: f.binding.plane });
        const axes = p.add(octahedronCentralAxes, f.binding, inputs(f.binding));
        expect(axes.premises).toHaveLength(8);
        expect(axes.premises[3]).toEqual(ref(midpoint));
        for (const slot of [0, 1, 2]) expect(axes.premises[slot].app).toBe(native.id);
        const rules = [
          definitionOctahedron,
          constructionMidpoint,
          sourceAdmit,
          sectionPlaneDefinition,
          regularRadius,
          ...NATIVE_SOLID_PROPERTY_RULES,
        ];
        const graph = candidate(p.apps),
          checked = replay(f.snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, { context });
        expect(checked.ok).toBe(true);
        if (!checked.ok) throw Error(checked.error);
        expect(checked.proof.cost).toBe(authored ? 2 : 4);
        for (const parent of [native, midpoint]) {
          const broken = { ...graph.store };
          delete broken[parent.id];
          expect(replay(f.snapshot, graph.candidate, broken, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(false);
        }
        const centre = axes.outputs[1];
        if (centre.kind !== 'polygon-centre') throw Error('Missing centre output');
        const regular = native.outputs.find((claim) => factKey(claim) === factKey({ kind: 'regular-polygon', cycle: centre.cycle }))!;
        const source = Object.entries(f.snapshot.sources).find(
          ([, value]) =>
            value.claim.kind === 'length-sq' &&
            factKey(value.claim) === factKey({ ...value.claim, segment: [centre.cycle[0], centre.cycle[1]] }),
        )![0];
        const side = p.add(sourceAdmit, { kind: 'source.admit', source }).outputs[0];
        for (const pole of f.binding.poles) {
          const prior = p.apps.length;
          const radius = p.add(regularRadius, { kind: 'regular.radius', cycle: centre.cycle, centre: f.binding.centre, vertex: pole }, [
            regular,
            centre,
            side,
          ]);
          expect(radius.premises[1]).toEqual(ref(axes, 1));
          expect(radius.outputs[0]).toMatchObject({ kind: 'length-sq', value: radDiv(radSquare(q('3')), q('2')) });
          const proof = candidate(p.apps);
          expect(replay(f.snapshot, proof.candidate, proof.store, rules, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(true);
          p.apps.splice(prior);
        }
      }
    const snapshot = createFigureSnapshot(templateScene('box', { a: '2', b: '3', c: '5' }), [], {}, {})!,
      p = proofBuilder(snapshot);
    p.add(definitionNativeRectangle, { kind: 'definition.native-rectangle', cycle: ['A', 'B', 'C', 'D'] });
    const graph = candidate(p.apps);
    expect(replay(snapshot, graph.candidate, graph.store, NATIVE_SOLID_PROPERTY_RULES, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(
      true,
    );
  });

  it('proposes only charged explicit demands and preserves actual curriculum prices', () => {
    const f = octa(),
      facts = inputs(f.binding).map((claim) => ({ claim, key: factKey(claim) }));
    const box = createFigureSnapshot(templateScene('box', { a: '2', b: '3', c: '5' }), [], {}, {})!;
    for (const [rule, snapshot, binding, entries] of [
      [octahedronCentralAxes, f.snapshot, f.binding, facts],
      [definitionNativeRectangle, box, { kind: 'definition.native-rectangle', cycle: ['A', 'B', 'C', 'D'] }, []],
    ] as const) {
      expect([...rule.propose({ snapshot, facts: entries, spend: () => true })]).toEqual([]);
      const view = { snapshot, facts: entries, requestedBindings: [binding, binding], spend: () => true };
      expect([...rule.propose(view)]).toHaveLength(1);
      expect([...rule.propose({ ...view, requestedBindings: [{ kind: 'source.admit', source: 'unrelated' }] })]).toEqual([]);
      expect([...rule.propose({ ...view, spend: () => false })]).toEqual([]);
      for (const limit of [1, 5, 20, 60]) {
        let spent = 0;
        [...rule.propose({ ...view, spend: () => ++spent <= limit })];
        expect(spent).toBeLessThanOrEqual(limit + 1);
      }
    }
    expect([
      ...octahedronCentralAxes.propose({ snapshot: f.snapshot, facts: facts.slice(1), requestedBindings: [f.binding], spend: () => true }),
    ]).toEqual([]);
    expect(applicationCost(definitionNativeRectangle, { introduces: [] }, { ...context, chapter: 'perpendicularity' })).toBe(1);
    expect(applicationCost(octahedronCentralAxes, { introduces: [] }, context)).toBe(2);
    expect(definitionNativeRectangle.family).toBe('definition');
    expect(definitionNativeRectangle.chapter).toBe('polyhedra');
    expect(octahedronCentralAxes.family).toBe('stereometry');
    expect(octahedronCentralAxes.chapter).toBe('perpendicularity');
  });
});
