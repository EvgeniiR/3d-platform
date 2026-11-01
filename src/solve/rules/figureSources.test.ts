import { describe, expect, it } from 'vitest';
import { auxiliaryId, freezeSnapshot, planeId, stableKey } from '../claim/identity';
import type { Claim, FigureSource, ProofSnapshot, SnapshotInput } from '../claim/types';
import { holds, resolvePoint } from '../claim/truth';
import { figureFaces } from '../claim/sectionTruth';
import { facesOf, templateScene } from '../../test/scenes';
import type { PointDef, Scene } from '../../model/types';
import { parseExact } from '../../math/parse';
import { radSquare } from '../../math/rad';
import { radToPlain } from '../../math/format';
import { resolveScene } from '../../model/resolveScene';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { application, candidate } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { sourceAdmit } from './pilotSources';
import {
  authoredFaceCentre,
  checkedFigureSource,
  createFigureSnapshot,
  FIGURE_AUTHORITY,
  selectedDefinitionClosure,
} from './figureSources';

const cases: readonly [string, Record<string, string>, FigureSource['kind'], number][] = [
  ['cube', { a: '3' }, 'box', 12],
  ['box', { a: '3', b: '4', c: '5' }, 'box', 12],
  ['prism', { n: '3', a: '4', h: '5' }, 'regular-prism', 9],
  ['prism', { n: '4', a: '2', h: '3' }, 'regular-prism', 12],
  ['prism', { n: '8', a: '2', h: '3' }, 'regular-prism', 24],
  ['prism', { n: '12', a: '2', h: '3' }, 'regular-prism', 36],
  ['prism', { n: '6', a: '2', h: '3' }, 'regular-prism', 18],
  ['pyramid', { n: '3', a: '4', h: '5' }, 'regular-pyramid', 3],
  ['pyramid', { n: '4', a: '6', h: '4' }, 'regular-pyramid', 4],
  ['pyramid', { n: '6', a: '2', h: '3' }, 'regular-pyramid', 6],
  ['pyramid', { n: '8', a: '2', h: '3' }, 'regular-pyramid', 8],
  ['pyramid', { n: '12', a: '2', h: '3' }, 'regular-pyramid', 12],
  ['octahedron', { a: '4' }, 'regular-octahedron', 12],
  ['tetrahedron', { a: '4' }, 'regular-tetrahedron', 6],
];
function input(snapshot: ReturnType<typeof createFigureSnapshot>): SnapshotInput {
  if (!snapshot) throw new Error('Admitted snapshot required');
  const { id: _id, ...data } = snapshot;
  return data;
}
function addCentre(scene: Scene, refs: string[], definition: Extract<PointDef, { kind: 'face-center' }>['definition'], id = 'G') {
  scene.points.push({ id, name: `Teacher${id}`, role: 'aux', def: { kind: 'face-center', refs, definition } });
  return id;
}
function admittedCentre(scene: Scene, point: string) {
  const figure = checkedFigureSource(scene),
    closure = selectedDefinitionClosure(scene, [point]);
  return figure && closure ? authoredFaceCentre(scene, closure, figure, point) : null;
}
function replaySource(snapshot: ProofSnapshot, key: string) {
  const binding = { kind: 'source.admit' as const, source: key };
  const app = application(snapshot, binding, [], [snapshot.sources[key].claim]);
  const graph = candidate([app]);
  return replay(snapshot, graph.candidate, graph.store, [sourceAdmit], undefined, FIGURE_AUTHORITY, {
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
  });
}
describe('shared semantic figure admission', () => {
  it('admits actual book-authored centres as given definitions and replays their semantic sources', () => {
    for (const id of [
      'supplement1-tetrahedron-centroids',
      'supplement1-prism-proof-planes-side-centres',
      'supplement1-cube-polyhedron-kind-face-centres',
      'supplement1-box-polyhedron-kind-face-centres',
    ]) {
      const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === id)!);
      if (!loaded.ok) throw new Error(loaded.error);
      const scene = loaded.loaded.scene;
      const centres = scene.points.filter((point) => point.def.kind === 'face-center');
      expect(centres.length).toBeGreaterThan(0);
      const snapshot = createFigureSnapshot(
        scene,
        centres.map((point) => point.id),
        {},
        {},
      )!;
      expect(snapshot).not.toBeNull();
      for (const point of centres) {
        expect(snapshot.points[point.id]).toEqual({ origin: 'given', name: point.name, definition: point.def });
        const descriptor = admittedCentre(scene, point.id)!;
        expect(snapshot.sources[`definition.${point.id}`]).toEqual({
          claim: descriptor.claim,
          origin: { kind: 'point-definition', point: point.id },
        });
        expect('value' in descriptor.claim).toBe(false);
        expect(resolvePoint(snapshot, point.id)).toEqual(resolveScene(scene).byId.get(point.id)!.position);
        const checked = replaySource(snapshot, `definition.${point.id}`);
        expect(checked.ok).toBe(true);
        if (checked.ok) {
          expect(checked.proof.cost).toBe(0);
          expect(checked.proof.applications[0].introduces).toEqual([]);
          expect(checked.proof.applications[0].outputs).toEqual([descriptor.claim]);
        }
      }
    }
  });

  it('admits complete triangular and rectangular native faces across the existing direct figure families', () => {
    for (const [kind, params] of cases) {
      const scene = templateScene(kind, params);
      // The model hull is an independent face oracle; source admission uses literal native topology.
      const faces = facesOf(scene).filter((face) => face.ids.length === 3 || face.ids.length === 4);
      const ids = faces.map((face, at) =>
        addCentre(scene, face.ids, face.ids.length === 3 ? 'triangle-medians' : 'parallelogram-diagonals', `FaceCentre${at}`),
      );
      scene.points.reverse();
      const snapshot = createFigureSnapshot(scene, ids, {}, {})!;
      expect(snapshot, `${kind}/${JSON.stringify(params)}`).not.toBeNull();
      expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      expect(Object.keys(snapshot.sources).filter((key) => key.startsWith('definition.'))).toHaveLength(ids.length);
      ids.forEach((id, at) =>
        expect(snapshot.sources[`definition.${id}`].claim.kind).toBe(
          faces[at].ids.length === 3 ? 'triangle-centroid' : 'parallelogram-centre',
        ),
      );
    }
  });

  it('preserves every accepted face traversal without sorting or replacing authored definitions', () => {
    for (const [kind, params, refs] of [
      ['pyramid', { n: '4', a: '3', h: '7' }, ['S', 'A', 'B']],
      ['box', { a: '3', b: '4', c: '5' }, ['A', 'B', 'C', 'D']],
    ] as const) {
      const identities = new Set<string>();
      for (const reverse of [false, true])
        for (let shift = 0; shift < refs.length; shift++) {
          const scene = templateScene(kind, params),
            ordered = [...refs.slice(shift), ...refs.slice(0, shift)];
          if (reverse) ordered.reverse();
          addCentre(scene, ordered, refs.length === 3 ? 'triangle-medians' : 'parallelogram-diagonals');
          const descriptor = admittedCentre(scene, 'G')!;
          expect(descriptor.definition).toEqual(scene.points.at(-1)!.def);
          identities.add(stableKey(descriptor.definition));
          expect(FIGURE_AUTHORITY.validate(createFigureSnapshot(scene, ['G'], {}, {})!)).toBe(true);
        }
      expect(identities.size).toBe(2 * refs.length);
    }
  });

  it('retains selected descendants and all centre ancestors while omitting unrelated centres', () => {
    const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === 'supplement1-tetrahedron-centroids')!);
    if (!loaded.ok) throw new Error(loaded.error);
    const scene = loaded.loaded.scene,
      centres = scene.points.filter((point) => point.def.kind === 'face-center');
    scene.points.push({ id: 'Child', name: 'Child', role: 'aux', def: { kind: 'midpoint', a: centres[0].id, b: centres[1].id } });
    scene.points.push({ id: 'Descendant', name: 'Descendant', role: 'aux', def: { kind: 'ratio', a: 'Child', b: 'A', m: '2', n: '3' } });
    addCentre(scene, ['A', 'B', 'C'], 'triangle-medians', 'Unused');
    const snapshot = createFigureSnapshot(scene, ['Descendant'], {}, {})!;
    for (const point of [...centres.map((p) => p.id), 'Child', 'Descendant']) expect(snapshot.sources[`definition.${point}`]).toBeDefined();
    expect(snapshot.points.Unused).toBeUndefined();
    expect(snapshot.sources['definition.Unused']).toBeUndefined();
    expect(snapshot.reservedNames).toContain('TeacherUnused');
    expect(replaySource(snapshot, 'definition.Descendant').ok).toBe(true);
    const nativeOnly = createFigureSnapshot(scene, ['A'], {}, {})!;
    expect(Object.keys(nativeOnly.sources).some((key) => key.startsWith('definition.'))).toBe(false);
    expect(admittedCentre(scene, 'Descendant')).toBeNull();
    expect(authoredFaceCentre(scene, new Set(['A', 'B', 'C']), checkedFigureSource(scene)!, 'Unused')).toBeNull();
    expect(authoredFaceCentre(scene, new Set(['Unused']), checkedFigureSource(scene)!, 'Unused')).toBeNull();
  });

  it('rejects subsets, sections, crossed boundaries, wrong modes and same-position face impostors', () => {
    const invalid: readonly [string[], Extract<PointDef, { kind: 'face-center' }>['definition']][] = [
      [['A', 'B', 'C'], 'triangle-medians'],
      [['A', 'B', 'C', 'D'], 'triangle-medians'],
      [['A', 'B', 'C'], 'parallelogram-diagonals'],
      [['A', 'B', 'C', 'D'], 'regular-polygon-symmetry'],
      [['A', 'C', 'B', 'D'], 'parallelogram-diagonals'],
      [['A', 'B', 'C1', 'D1'], 'parallelogram-diagonals'],
      [['A', 'B', 'B', 'D'], 'parallelogram-diagonals'],
      [['A', 'B', 'C', 'Missing'], 'parallelogram-diagonals'],
      [['A', 'B', 'C', 'G'], 'parallelogram-diagonals'],
    ];
    for (const [refs, mode] of invalid) {
      const scene = templateScene('box', { a: '3', b: '4', c: '5' });
      addCentre(scene, refs, mode);
      expect(admittedCentre(scene, 'G')).toBeNull();
      expect(createFigureSnapshot(scene, ['G'], {}, {})).toBeNull();
    }
    const octahedron = templateScene('octahedron', { a: '4' });
    addCentre(octahedron, ['A', 'B', 'C', 'D'], 'parallelogram-diagonals');
    expect(createFigureSnapshot(octahedron, ['G'], {}, {})).toBeNull();
    const hexagon = templateScene('prism', { n: '6', a: '3', h: '4' });
    addCentre(hexagon, ['A', 'B', 'C', 'D', 'E', 'F'], 'regular-polygon-symmetry');
    expect(createFigureSnapshot(hexagon, ['G'], {}, {})).toBeNull();
    const scene = templateScene('tetrahedron', { a: '4' });
    scene.points.push({ ...structuredClone(scene.points.find((p) => p.id === 'A')!), id: 'Impostor', name: 'Impostor', role: 'aux' });
    addCentre(scene, ['Impostor', 'B', 'C'], 'triangle-medians');
    expect(createFigureSnapshot(scene, ['G'], {}, {})).toBeNull();
  });

  it('revalidates the original definition, every offered source and all given metadata', () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    addCentre(scene, ['A', 'B', 'C', 'D'], 'parallelogram-diagonals');
    addCentre(scene, ['A1', 'B1', 'C1', 'D1'], 'parallelogram-diagonals', 'Other');
    const snapshot = createFigureSnapshot(scene, ['G', 'Other'], {}, {})!,
      data = input(snapshot),
      record = snapshot.points.G;
    const tampered: SnapshotInput[] = [
      { ...data, points: { ...data.points, G: { ...record, name: 'Counterfeit' } } },
      { ...data, points: { ...data.points, G: { ...record, origin: 'auxiliary' } } },
      { ...data, points: { ...data.points, G: { ...record, definition: { kind: 'fixed', position: resolvePoint(snapshot, 'G')! } } } },
      {
        ...data,
        points: {
          ...data.points,
          G: { ...record, definition: { kind: 'face-center', definition: 'parallelogram-diagonals', refs: ['B', 'C', 'D', 'A'] } },
        },
      },
      {
        ...data,
        points: {
          ...data.points,
          G: { ...record, definition: { kind: 'face-center', definition: 'triangle-medians', refs: ['A', 'B', 'C'] } },
        },
      },
      {
        ...data,
        sources: {
          ...data.sources,
          'definition.Other': {
            ...data.sources['definition.Other'],
            claim: { kind: 'triangle-centroid', point: 'Other', triangle: ['A1', 'B1', 'C1'] },
          },
        },
      },
      {
        ...data,
        sources: {
          ...data.sources,
          'definition.Other': { ...data.sources['definition.Other'], origin: { kind: 'point-definition', point: 'G' } },
        },
      },
      {
        ...data,
        sources: {
          ...data.sources,
          'computed.diagonal': {
            claim: { kind: 'length-sq', segment: ['A', 'C'], value: parseExact('25') },
            origin: { kind: 'template', clause: 'unstated-diagonal' },
          },
        },
      },
      { ...data, points: { ...data.points, 'unbuilt-centre': { origin: 'auxiliary', definition: record.definition } } },
      { ...data, reservedNames: [...data.reservedNames, 'Unrecorded'] },
      { ...data, admission: { scene, selected: ['G'] } },
    ];
    for (const mutation of ['name', 'refs', 'mode', 'position', 'parent'] as const) {
      const changed = structuredClone(scene),
        point = changed.points.find((p) => p.id === 'G')!;
      if (mutation === 'name') point.name = 'Stale';
      if (mutation === 'refs' && point.def.kind === 'face-center') point.def.refs.reverse();
      if (mutation === 'mode' && point.def.kind === 'face-center') point.def.definition = 'regular-polygon-symmetry';
      if (mutation === 'position') point.def = { kind: 'coords', x: '99', y: '0', z: '0' };
      if (mutation === 'parent') changed.template!.params.a = '7';
      tampered.push({ ...data, admission: { scene: changed, selected: ['G', 'Other'] } });
    }
    for (const forged of tampered) {
      const changed = freezeSnapshot(forged);
      expect(FIGURE_AUTHORITY.validate(changed)).toBe(false);
      expect(replaySource(changed, 'definition.G').ok).toBe(false);
    }
    const { 'definition.Other': _unused, ...missingSource } = data.sources;
    expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...data, sources: missingSource }))).toBe(false);
    expect(createFigureSnapshot(scene, ['G'], {}, { 'unbuilt-centre': { origin: 'auxiliary', definition: record.definition } })).toBeNull();
  });

  it('does not promote a coordinate-equal fixed point or an unadmitted source mode into a centre source', () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    addCentre(scene, ['A', 'B', 'C', 'D'], 'parallelogram-diagonals');
    const at = resolveScene(scene).byId.get('G')!.position!;
    scene.points.push({
      id: 'EqualPosition',
      name: 'EqualPosition',
      role: 'aux',
      def: { kind: 'coords', x: radToPlain(at.x), y: radToPlain(at.y), z: radToPlain(at.z) },
    });
    const snapshot = createFigureSnapshot(scene, ['EqualPosition'], {}, {})!;
    expect(snapshot.sources['definition.EqualPosition']).toBeUndefined();
    expect(admittedCentre(scene, 'EqualPosition')).toBeNull();
    expect(
      FIGURE_AUTHORITY.validate(
        freezeSnapshot({
          ...input(snapshot),
          sources: {
            ...snapshot.sources,
            'definition.EqualPosition': {
              claim: { kind: 'parallelogram-centre', point: 'EqualPosition', cycle: ['A', 'B', 'C', 'D'] },
              origin: { kind: 'point-definition', point: 'EqualPosition' },
            },
          },
        }),
      ),
    ).toBe(false);
    for (const id of ['supplement1-prism-face-centres-triangle']) {
      const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === id)!);
      if (!loaded.ok) throw new Error(loaded.error);
      expect(checkedFigureSource(loaded.loaded.scene)).toBeNull();
      expect(
        createFigureSnapshot(
          loaded.loaded.scene,
          loaded.loaded.scene.points.filter((p) => p.def.kind === 'face-center').map((p) => p.id),
          {},
          {},
        ),
      ).toBeNull();
    }
    const inverse = templateScene('cube', { definition: 'face-diagonal', faceDiagonal: '4*sqrt(2)' });
    addCentre(inverse, ['A', 'B', 'C', 'D'], 'parallelogram-diagonals');
    expect(createFigureSnapshot(inverse, ['G'], {}, {})).not.toBeNull();
  });

  it('admits direct modes over exact dimension grids and only their literal native edge lengths', () => {
    for (const [kind, dimensions, expected, edgeCount] of cases)
      for (const scale of ['1/3', '1', 'sqrt(2)'])
        for (const origin of ['vertex', 'center']) {
          const params = Object.fromEntries(
            Object.entries(dimensions).map(([key, value]) => [key, key === 'n' ? value : `(${value})*(${scale})`]),
          );
          const scene = templateScene(kind, { ...params, origin });
          const source = checkedFigureSource(scene)!;
          expect(source.kind).toBe(expected);
          const snapshot = createFigureSnapshot(scene, [scene.points[0].id], {}, {})!;
          expect(snapshot).not.toBeNull();
          expect(snapshot.figure).toEqual(source);
          expect('template' in snapshot).toBe(false);
          expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
          const lengths = Object.values(snapshot.sources).filter((entry) => entry.claim.kind === 'length-sq');
          expect(lengths).toHaveLength(edgeCount);
          expect(Object.values(snapshot.sources).every((entry) => ['length-sq', 'square', 'in-plane'].includes(entry.claim.kind))).toBe(
            true,
          );
          if (source.kind === 'regular-tetrahedron' || source.kind === 'regular-octahedron') expect('height' in source).toBe(false);
        }
  });
  it('preserves semantic native roles across renamed, shuffled and legacy native point identities', () => {
    for (const [kind, params] of cases) {
      const scene = templateScene(kind, params),
        original = checkedFigureSource(scene);
      scene.points.reverse();
      scene.points.forEach((point, at) => {
        point.name = `Teacher${at}`;
      });
      expect(checkedFigureSource(scene)).toEqual(original);
      const legacy = templateScene(kind, params);
      legacy.points.forEach((point, at) => {
        point.id = `legacy-${at}`;
        point.name = `L${at}`;
      });
      expect(checkedFigureSource(legacy)?.kind).toBe(original!.kind);
      const selected = legacy.points.slice(0, 2).map((point) => point.id);
      expect(FIGURE_AUTHORITY.validate(createFigureSnapshot(legacy, selected, {}, {})!)).toBe(true);
    }
  });
  it('admits original inverse pyramid modes without promoting stale direct heights', () => {
    const admitted: Record<string, string>[] = [
      { n: '4', heightMode: 'apothem', apothem: '5' },
      { n: '3', heightMode: 'lateral-edge', lateralEdge: '5' },
    ];
    for (const params of admitted) {
      const scene = templateScene('pyramid', params);
      scene.template!.params.h = '999';
      const source = checkedFigureSource(scene);
      expect(source?.kind).toBe('regular-pyramid');
      if (source?.kind !== 'regular-pyramid') throw Error('Missing inverse pyramid authority');
      expect(source.mode).toBe(params.heightMode === 'apothem' ? 'side-apothem' : 'side-lateral-edge');
      expect('height' in source).toBe(false);
      if (source.mode === 'side-apothem') expect(source.apothem).toEqual(parseExact('5'));
      if (source.mode === 'side-lateral-edge') expect(source.lateralEdge).toEqual(parseExact('5'));
      const snapshot = createFigureSnapshot(scene, ['S'], {}, {})!;
      expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      for (const id of Object.keys(snapshot.sources)) expect(replaySource(snapshot, id).ok).toBe(true);
    }
  });
  it('rejects unsupported alternate modes even with stale direct fields present', () => {
    const alternatives: [string, Record<string, string>][] = [
      ['prism', { n: '3', baseMeasure: 'circumradius', baseCircumradius: '3' }],
      ['pyramid', { n: '6', baseMeasure: 'inradius', baseInradius: '3' }],
      ['pyramid', { n: '4', heightMode: 'face-inclination', faceInclination: '45' }],
      ['prism', { n: '8', baseMeasure: 'inradius', baseInradius: '3' }],
      ['prism', { n: '12', baseMeasure: 'circumradius', baseCircumradius: '3' }],
      ['pyramid', { n: '12', heightMode: 'face-inclination', faceInclination: '45' }],
    ];
    for (const [kind, params] of alternatives)
      expect(checkedFigureSource(templateScene(kind, params)), `${kind}/${JSON.stringify(params)}`).toBeNull();
  });
  it('withdraws every native source after mutation, role change, semantic redefinition or extra vertices', () => {
    for (const [kind, params] of cases)
      for (const mutation of ['position', 'role', 'definition', 'extra', 'duplicate'] as const) {
        const scene = templateScene(kind, params),
          point = scene.points[0];
        if (mutation === 'position' && point.def.kind === 'coords') point.def.x = `(${point.def.x})+1/7`;
        if (mutation === 'role') point.role = 'aux';
        if (mutation === 'definition') {
          scene.points.push({ ...structuredClone(point), id: 'Coincident', name: 'Coincident', role: 'aux' });
          point.def = { kind: 'midpoint', a: 'Coincident', b: 'Coincident' };
        }
        if (mutation === 'extra') scene.points.push({ ...structuredClone(point), id: 'Extra', name: 'Extra' });
        if (mutation === 'duplicate') scene.points.push(structuredClone(point));
        expect(checkedFigureSource(scene), `${kind}/${mutation}`).toBeNull();
      }
  });
  it('admits only selected definition closure and rejects pseudo-given auxiliaries in source-free proofs', () => {
    const scene = templateScene('tetrahedron', { a: '4' });
    scene.points.push({ id: 'M', name: 'Teacher midpoint', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } });
    scene.points.push({ id: 'Unrelated', name: 'Reserved', role: 'aux', def: { kind: 'coords', x: '99', y: '0', z: '0' } });
    const definition = { kind: 'midpoint' as const, a: 'B', b: 'C' },
      auxiliary = auxiliaryId(definition);
    const snapshot = createFigureSnapshot(scene, ['M'], {}, { [auxiliary]: { origin: 'auxiliary', definition } })!;
    expect(snapshot.points.Unrelated).toBeUndefined();
    expect(snapshot.reservedNames).toContain('Reserved');
    expect(snapshot.sources['definition.M'].claim).toMatchObject({ kind: 'division', point: 'M', a: 'A', b: 'D' });
    const forged = freezeSnapshot({
      ...input(snapshot),
      points: {
        ...snapshot.points,
        [auxiliary]: { origin: 'given', name: 'Fake', definition: { kind: 'fixed', position: resolvePoint(snapshot, auxiliary)! } },
      },
    });
    expect(FIGURE_AUTHORITY.validate(forged)).toBe(false);
    expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...input(snapshot), admission: { scene, selected: ['A'] } }))).toBe(false);
  });
  it('rejects forged literal edges, carrier display substitutions and auxiliary definition conflicts', () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    const snapshot = createFigureSnapshot(scene, ['A'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
    const source = Object.keys(snapshot.sources)[0],
      entry = snapshot.sources[source];
    expect(
      FIGURE_AUTHORITY.validate(
        freezeSnapshot({
          ...input(snapshot),
          sources: {
            ...snapshot.sources,
            [source]: { ...entry, claim: { kind: 'length-sq', segment: ['A', 'B'], value: parseExact('10') } },
          },
        }),
      ),
    ).toBe(false);
    expect(createFigureSnapshot(scene, ['A'], { base: { triple: ['A', 'B', 'C'], displayOrder: ['A', 'B', 'C1'] } }, {})).toBeNull();
    const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' };
    expect(createFigureSnapshot(scene, ['A'], {}, { fake: { origin: 'auxiliary', definition } })).toBeNull();
    const changed: Scene = structuredClone(scene);
    changed.template!.params.a = '7';
    expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...input(snapshot), admission: { scene: changed, selected: ['A'] } }))).toBe(false);
  });
});

const generalCases: readonly [string, Record<string, string>][] = [
  ['parallelogram-pyramid', { a: '6', b: '4', angle: '60', h: '6', foot: 'center' }],
  ['parallelepiped', { a: '4', b: '3', angle: '60', h: '4', foot: 'A' }],
  ['general-prism', { a: '5', b: '10', angle: '60', h: '4', foot: 'A' }],
  ['general-tetrahedron', { a: '6', b: '4', angle: '90', h: '9', foot: 'A' }],
];
function generalSource(source: FigureSource | null) {
  if (!source || (source.kind !== 'general-prism' && source.kind !== 'general-pyramid')) throw new Error('General source required');
  return source;
}

describe('direct general SAS and SSS source authority', () => {
  it('admits actual section and face-centre book data with only original base metrics', () => {
    for (const id of [
      'supplement1-parallelogram-pyramid-abk',
      'supplement1-parallelepiped-a1d1-midpoint',
      'supplement1-prism-kb1c1-oblique-base',
      'supplement1-tetrahedron-mnk',
      'supplement1-tetrahedron-face-centres-volume',
    ]) {
      const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === id)!);
      if (!loaded.ok) throw new Error(loaded.error);
      const scene = loaded.loaded.scene;
      const selected = scene.points.filter((point) => point.role !== 'vertex').map((point) => point.id);
      const snapshot = createFigureSnapshot(scene, selected, {}, {})!;
      expect(snapshot, id).not.toBeNull();
      const source = generalSource(snapshot.figure!);
      expect(source.templateId).toBe(scene.template!.id);
      expect(source.base.given).toEqual({
        mode: 'sas',
        a: parseExact(scene.template!.params.a),
        b: parseExact(scene.template!.params.b),
        angle: scene.template!.params.angle,
      });
      expect(source.vertical).toEqual({
        mode: 'height',
        value: parseExact(scene.template!.params.h),
        foot:
          source.templateId === 'parallelogram-pyramid'
            ? { kind: 'parallelogram-centre', cycle: ['A', 'B', 'C', 'D'] }
            : { kind: 'base-vertex', point: 'A' },
      });
      const metrics = Object.values(snapshot.sources)
        .map((entry) => entry.claim)
        .filter((claim) => claim.kind === 'length-sq');
      expect(metrics).toHaveLength(2);
      expect(metrics.map((claim) => claim.segment)).toEqual([
        ['A', 'B'],
        ['A', source.base.kind === 'triangle' ? 'C' : 'D'],
      ]);
      const angle = Object.values(snapshot.sources).find((entry) => entry.claim.kind === 'angle')!.claim;
      expect(angle).toMatchObject({
        kind: 'angle',
        target: { kind: 'rays', at: 'A', first: 'B', second: source.base.kind === 'triangle' ? 'C' : 'D' },
      });
      expect(Object.values(snapshot.sources).filter((entry) => entry.claim.kind === 'orthogonal-directions')).toHaveLength(
        scene.template!.params.angle === '90' ? 1 : 0,
      );
      for (const key of Object.keys(snapshot.sources)) expect(replaySource(snapshot, key).ok, `${id}/${key}`).toBe(true);
      expect(Object.keys(snapshot.points).sort()).toEqual(scene.points.map((point) => point.id).sort());
    }
  });

  it('checks both admitted angles over unequal exact dimensions against independent native hull topology', () => {
    const faceKey = (faces: readonly (readonly string[])[]) => faces.map((face) => [...face].sort().join(':')).sort();
    for (const [kind, params] of generalCases)
      for (const angle of ['60', '90'])
        for (const [a, b] of [
          ['2', '3'],
          ['5/2', '7/3'],
          ['sqrt(2)', '1+sqrt(3)'],
        ])
          for (const h of ['1/2', '7']) {
            const scene = templateScene(kind, { ...params, a, b, h, angle });
            const snapshot = createFigureSnapshot(scene, [], {}, {})!;
            expect(snapshot, `${kind}/${a}/${b}/${h}/${angle}`).not.toBeNull();
            const source = generalSource(snapshot.figure!);
            expect(source.base.given).toEqual({ mode: 'sas', a: parseExact(a), b: parseExact(b), angle });
            expect(source.vertical.value).toEqual(parseExact(h));
            expect(faceKey(figureFaces(source))).toEqual(faceKey(facesOf(scene).map((face) => face.ids)));
            expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
          }
  });

  it('uses model defaults and ignores inactive numeric poison while retaining authored mode authority', () => {
    for (const [kind, params] of generalCases) {
      const scene = templateScene(kind, params);
      const original = checkedFigureSource(scene);
      delete scene.template!.params.baseMode;
      delete scene.template!.params.verticalMode;
      Object.assign(scene.template!.params, { c: 'not a number', l: '-999', baseDiagonal: 'not a number', baseX: '999', apexX: '-999' });
      expect(checkedFigureSource(scene)).toEqual(original);
      delete scene.template!.params.foot;
      if (kind === 'parallelogram-pyramid') expect(checkedFigureSource(scene)).toEqual(original);
      else expect(checkedFigureSource(scene)).toBeNull();
    }
    for (const kind of ['general-prism', 'general-tetrahedron']) {
      const direct = { a: '3', b: '4', angle: '90', h: '5', foot: 'A' };
      const sas = templateScene(kind, direct);
      for (const alternative of [{ ...direct, verticalMode: 'lateral-edge', l: '5' }]) {
        const scene = templateScene(kind, alternative);
        expect(scene.points.map((point) => point.def)).toEqual(sas.points.map((point) => point.def));
        expect(checkedFigureSource(scene)).toBeNull();
      }
    }
    for (const [kind, params] of generalCases) {
      for (const change of [
        { angle: '45' },
        { angle: '120' },
        { angle: 'invalid' },
        { foot: 'mid-AB' },
        { baseMode: 'invalid' },
        { verticalMode: 'invalid' },
        { a: '0' },
        { b: '-1' },
        { h: '0' },
      ]) {
        const scene = templateScene(kind, params);
        Object.assign(scene.template!.params, change);
        expect(checkedFigureSource(scene), `${kind}/${JSON.stringify(change)}`).toBeNull();
      }
    }
    expect(
      checkedFigureSource(templateScene('parallelepiped', { a: '3', b: '4', baseMode: 'diagonal', baseDiagonal: '5', h: '5', foot: 'A' })),
    ).toBeNull();
    expect(
      checkedFigureSource(
        templateScene('general-tetrahedron', { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '12', e: 'sqrt(153)', f: 'sqrt(160)' }),
      ),
    ).toMatchObject({ kind: 'six-edge-tetrahedron', mode: 'six-edges' });
  });

  it('admits direct triangular SSS givens without deriving an angle or altitude metric', () => {
    for (const kind of ['general-prism', 'general-tetrahedron'])
      for (const [a, b, c] of [
        ['3', '4', '5'],
        ['4', '5', '6'],
        ['3/2', '2', '5/2'],
      ])
        for (const h of ['3', '6']) {
          const scene = templateScene(kind, { baseMode: 'sss', a, b, c, h, foot: 'A', angle: 'not an angle' });
          const snapshot = createFigureSnapshot(scene, [], {}, {})!;
          expect(snapshot, `${kind}/${a}/${b}/${c}/${h}`).not.toBeNull();
          const source = generalSource(snapshot.figure!);
          expect(source.base.given).toEqual({ mode: 'sss', a: parseExact(a), b: parseExact(b), c: parseExact(c) });
          expect(source.vertical.value).toEqual(parseExact(h));
          const claims = Object.values(snapshot.sources).map((entry) => entry.claim);
          expect(claims).toHaveLength(3);
          expect(claims).toEqual([
            { kind: 'length-sq', segment: ['A', 'B'], value: radSquare(parseExact(a)) },
            { kind: 'length-sq', segment: ['A', 'C'], value: radSquare(parseExact(b)) },
            { kind: 'length-sq', segment: ['B', 'C'], value: radSquare(parseExact(c)) },
          ]);
          for (const key of Object.keys(snapshot.sources)) expect(replaySource(snapshot, key).ok).toBe(true);
          const changed = structuredClone(scene);
          changed.template!.params.c = '7';
          expect(checkedFigureSource(changed)).toBeNull();
        }
  });

  it('keeps SAS and SSS authority distinct for identical geometry and rejects invalid SSS declarations', () => {
    for (const kind of ['general-prism', 'general-tetrahedron']) {
      const params = { a: '3', b: '4', c: '5', angle: '90', h: '6', foot: 'A' };
      const sas = templateScene(kind, params),
        sss = templateScene(kind, { ...params, baseMode: 'sss' });
      expect(sss.points.map((point) => point.def)).toEqual(sas.points.map((point) => point.def));
      const sasSnapshot = createFigureSnapshot(sas, [], {}, {})!,
        sssSnapshot = createFigureSnapshot(sss, [], {}, {})!;
      expect(sssSnapshot.figure).not.toEqual(sasSnapshot.figure);
      expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...input(sssSnapshot), sources: sasSnapshot.sources }))).toBe(false);
      for (const change of [
        { c: '0' },
        { c: '-1' },
        { c: '7' },
        { c: '1' },
        { c: '8' },
        { a: '0' },
        { b: '-4' },
        { h: '0' },
        { foot: 'mid-AB' },
        { verticalMode: 'lateral-edge', l: '6' },
      ]) {
        const changed = structuredClone(sss);
        Object.assign(changed.template!.params, change);
        expect(checkedFigureSource(changed), `${kind}/${JSON.stringify(change)}`).toBeNull();
      }
    }
  });

  it('preserves native roles under record and label changes and rejects stale or substituted vertices', () => {
    for (const [kind, params] of generalCases) {
      const scene = templateScene(kind, params);
      const original = checkedFigureSource(scene);
      scene.points.reverse();
      scene.points.forEach((point, at) => {
        point.name = `Teacher${at}`;
      });
      expect(checkedFigureSource(scene)).toEqual(original);
      const legacy = templateScene(kind, params);
      legacy.points.forEach((point, at) => {
        point.id = `legacy-${at}`;
        point.name = `L${at}`;
      });
      expect(FIGURE_AUTHORITY.validate(createFigureSnapshot(legacy, [], {}, {})!)).toBe(true);
      for (const mutation of ['position', 'missing', 'role', 'definition', 'extra', 'duplicate', 'pairing'] as const) {
        const changed = templateScene(kind, params);
        const point = changed.points[0];
        if (mutation === 'position' && point.def.kind === 'coords') point.def.x = `(${point.def.x})+1/7`;
        if (mutation === 'missing') changed.points.shift();
        if (mutation === 'role') point.role = 'aux';
        if (mutation === 'definition') {
          changed.points.push({ ...structuredClone(point), id: 'Alias', name: 'Alias', role: 'aux' });
          point.def = { kind: 'midpoint', a: 'Alias', b: 'Alias' };
        }
        if (mutation === 'extra') changed.points.push({ ...structuredClone(point), id: 'Extra', name: 'Extra' });
        if (mutation === 'duplicate') changed.points.push(structuredClone(point));
        if (mutation === 'pairing') {
          const last = changed.points.at(-1)!,
            previous = changed.points.at(-2)!;
          [last.def, previous.def] = [previous.def, last.def];
        }
        expect(checkedFigureSource(changed), `${kind}/${mutation}`).toBeNull();
      }
    }
  });

  it('retains actual authored centroid closure without authorizing a selected body or derived volume', () => {
    const loaded = loadLibraryTask(LIBRARY.find((task) => task.id === 'supplement1-tetrahedron-face-centres-volume')!);
    if (!loaded.ok) throw new Error(loaded.error);
    const scene = loaded.loaded.scene;
    scene.points.push({ id: 'Child', name: 'Child', role: 'aux', def: { kind: 'midpoint', a: 'K', b: 'L' } });
    addCentre(scene, ['A', 'B', 'C'], 'triangle-medians', 'Unrelated');
    const snapshot = createFigureSnapshot(scene, ['Child'], {}, {})!;
    expect(snapshot).not.toBeNull();
    for (const id of ['K', 'L']) {
      expect(snapshot.points[id].definition).toEqual(scene.points.find((point) => point.id === id)!.def);
      expect(snapshot.sources[`definition.${id}`].claim.kind).toBe('triangle-centroid');
      expect(replaySource(snapshot, `definition.${id}`).ok).toBe(true);
    }
    for (const id of ['M', 'N', 'Unrelated']) expect(snapshot.points[id]).toBeUndefined();
    expect(snapshot.reservedNames).toContain('TeacherUnrelated');
    expect(snapshot.sources['definition.Child'].claim.kind).toBe('division');
    expect(
      Object.values(snapshot.sources).some((entry) => entry.claim.kind === 'tetra-volume-sq' || entry.claim.kind === 'solid-volume-sq'),
    ).toBe(false);
    expect(createFigureSnapshot(scene, ['Missing'], {}, {})).toBeNull();
    const forged = input(snapshot);
    const position = resolvePoint(snapshot, 'K')!;
    expect(
      FIGURE_AUTHORITY.validate(
        freezeSnapshot({
          ...forged,
          points: { ...forged.points, K: { ...forged.points.K, definition: { kind: 'fixed', position } } },
        }),
      ),
    ).toBe(false);
    const changed = structuredClone(scene);
    changed.points.find((point) => point.id === 'K')!.def = { kind: 'face-center', refs: ['A', 'B', 'C'], definition: 'triangle-medians' };
    expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...forged, admission: { scene: changed, selected: ['Child'] } }))).toBe(false);
  });

  it('admits complete general native faces but refuses face subsets and diagonal-plane impostors', () => {
    for (const [kind, params] of generalCases) {
      const scene = templateScene(kind, params);
      const faces = facesOf(scene);
      const selected = faces.map((face, at) =>
        addCentre(scene, face.ids, face.ids.length === 3 ? 'triangle-medians' : 'parallelogram-diagonals', `Centre${at}`),
      );
      const snapshot = createFigureSnapshot(scene, selected, {}, {})!;
      expect(snapshot).not.toBeNull();
      for (const id of selected) expect(replaySource(snapshot, `definition.${id}`).ok).toBe(true);
    }
    for (const refs of [
      ['A', 'B', 'C'],
      ['A', 'C', 'B', 'D'],
      ['A', 'B', 'C1', 'D1'],
    ]) {
      const scene = templateScene('parallelepiped', { a: '4', b: '3', angle: '60', h: '4', foot: 'A' });
      addCentre(scene, refs, refs.length === 3 ? 'triangle-medians' : 'parallelogram-diagonals');
      expect(createFigureSnapshot(scene, ['G'], {}, {})).toBeNull();
    }
  });

  it('rejects source-table and descriptor tampering, including unused facts and unproved height metrics', () => {
    for (const [kind, params] of generalCases) {
      const scene = templateScene(kind, params);
      const snapshot = createFigureSnapshot(scene, [], {}, {})!;
      const data = input(snapshot),
        source = generalSource(snapshot.figure!);
      const angleKey = Object.keys(snapshot.sources).find((key) => key.startsWith('figure.angle.'))!;
      const withoutAngle = { ...snapshot.sources };
      delete withoutAngle[angleKey];
      const alteredScene = structuredClone(scene);
      alteredScene.template!.params.h = '17';
      for (const altered of [
        { ...data, sources: withoutAngle },
        { ...data, figure: { ...source, vertical: { ...source.vertical, value: parseExact('17') } } },
        { ...data, admission: { scene: alteredScene, selected: [] } },
        {
          ...data,
          sources: {
            ...snapshot.sources,
            invented: {
              claim: {
                kind: 'length-sq' as const,
                segment: ['A', source.kind === 'general-prism' ? source.top[0] : source.apex] as const,
                value: radSquare(parseExact(params.h)),
              },
              origin: { kind: 'template' as const, clause: 'stated-height' },
            },
          },
        },
      ])
        expect(FIGURE_AUTHORITY.validate(freezeSnapshot(altered))).toBe(false);
      scene.template!.params.h = '17';
      expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      expect(checkedFigureSource(scene)).toBeNull();
    }
  });

  it('refuses true derived metrics and right angles as source premises', () => {
    const examples: readonly [Record<string, string>, readonly Claim[]][] = [
      [
        { a: '5', b: '10', angle: '60', h: '4', foot: 'A' },
        [
          { kind: 'length-sq', segment: ['B', 'C'], value: parseExact('75') },
          { kind: 'length-sq', segment: ['A1', 'B1'], value: parseExact('25') },
        ],
      ],
      [
        { baseMode: 'sss', a: '3', b: '4', c: '5', h: '6', foot: 'A' },
        [
          { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] },
          {
            kind: 'angle',
            target: { kind: 'rays', at: 'A', first: 'B', second: 'C' },
            value: { cosSquared: parseExact('0'), cosSign: 0 },
          },
        ],
      ],
    ];
    for (const [params, claims] of examples) {
      const snapshot = createFigureSnapshot(templateScene('general-prism', params), [], {}, {})!;
      expect(snapshot).not.toBeNull();
      for (const claim of claims) {
        expect(holds(snapshot, claim)).toBe(true);
        const forged = freezeSnapshot({
          ...input(snapshot),
          sources: { ...snapshot.sources, derived: { claim, origin: { kind: 'template', clause: 'stated-base-edge' } } },
        });
        expect(FIGURE_AUTHORITY.validate(forged)).toBe(false);
        expect(replaySource(forged, 'derived').ok).toBe(false);
      }
    }
  });

  it('uses only explicit native base triples and rejects a conflicting canonical plane identity', () => {
    const scene = templateScene('parallelepiped', { a: '4', b: '3', angle: '60', h: '4', foot: 'A' });
    const snapshot = createFigureSnapshot(scene, [], { base: { triple: ['D', 'A', 'B'], displayOrder: ['B', 'D', 'A'] } }, {})!;
    expect(generalSource(snapshot.figure!).basePlane).toBe('plane:["A","B","C"]');
    expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
    const relative = { definition: { form: 'parallel-line' as const, points: ['A', 'B'] as const, line: ['A1', 'D1'] as const } };
    const relativeSnapshot = createFigureSnapshot(scene, [], { relative }, {})!;
    expect(relativeSnapshot).not.toBeNull();
    expect(generalSource(relativeSnapshot.figure!).basePlane).not.toBe('relative');
    const canonical = planeId(['A', 'B', 'C']);
    expect(createFigureSnapshot(scene, [], { [canonical]: { triple: ['A', 'B', 'A1'] } }, {})).toBeNull();
    expect(createFigureSnapshot(scene, [], { base: { triple: ['A', 'B', 'C'], displayOrder: ['A', 'B', 'A1'] } }, {})).toBeNull();
    const data = input(snapshot),
      planes = { ...snapshot.planes };
    delete planes[canonical];
    expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...data, planes }))).toBe(false);
  });
});
