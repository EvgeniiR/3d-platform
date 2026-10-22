import { areaNativeCongruentFaces } from './solidMeasures';
import type { Claim } from '../claim/types';
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { checkedFigureSource, createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { figureCapabilities } from './figureCapabilities';
import { recognizeRegularTetrahedron, definitionRegularBase, pyramidHeightDirection } from './definitionRegular';
import { sourceAdmit } from './pilotSources';
import { application, candidate } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { factKey, freezeSnapshot } from '../claim/identity';
import { replayedTetrahedronRegularity } from '../figureProperties';
import { radEq, radSquare } from '../../math/rad';
import { parseExact } from '../../math/parse';
function six(edge = '2') {
  return templateScene('general-tetrahedron', { baseMode: 'six-edges', a: edge, b: edge, c: edge, d: edge, e: edge, f: edge });
}

it('retains authored six-edge sources over exact length grids and derives regularity only from six premises', () => {
  for (const edge of ['1/3', '2', '7/2', '√2', '2√3', '1+√2']) {
    const scene = six(edge);
    const snapshot = createFigureSnapshot(scene, [], {}, {})!;
    expect(snapshot.figure?.kind).toBe('six-edge-tetrahedron');
    expect(snapshot.admission!.scene).toEqual(scene);
    expect(Object.values(snapshot.sources)).toHaveLength(6);
    const f = snapshot.figure!;
    if (f.kind !== 'six-edge-tetrahedron') throw Error('source');
    expect(figureCapabilities(f)?.kind).toBe('regular-tetrahedron');
    const apps = Object.entries(snapshot.sources).map(([source, record]) =>
      application(snapshot, { kind: 'source.admit', source }, [], [record.claim]),
    );
    const facts = apps.map((a) => a.outputs[0]);
    const binding = { kind: 'recognition.regular-tetrahedron' as const, vertices: f.vertices };
    const checked = recognizeRegularTetrahedron.check(snapshot, binding, facts)!;
    expect(checked).not.toBeNull();
    expect(recognizeRegularTetrahedron.check(snapshot, binding, facts.slice(1))).toBeNull();
    const refs = apps.map((a) => ({ app: a.id, output: 0, fact: factKey(a.outputs[0]) }));
    const recog = application(snapshot, binding, refs, checked.outputs);
    const graph = candidate([...apps, recog]);
    expect(
      replay(snapshot, graph.candidate, graph.store, [sourceAdmit, recognizeRegularTetrahedron], undefined, FIGURE_AUTHORITY, {
        context: { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false },
      }).ok,
    ).toBe(true);
    const face = { kind: 'definition.regular-base' as const, source: 'figure' as const, cycle: f.vertices.slice(0, 3) };
    expect(definitionRegularBase.check(snapshot, face, [])).toBeNull();
    expect(definitionRegularBase.check(snapshot, face, checked.outputs)).not.toBeNull();
    const { id, ...data } = snapshot;
    expect(
      FIGURE_AUTHORITY.validate(
        freezeSnapshot({
          ...data,
          sources: { ...snapshot.sources, invented: { claim: checked.outputs[0], origin: { kind: 'template', clause: 'regular' } } },
        }),
      ),
    ).toBe(false);
  }
});
it('admits unequal six-edge metrics without regular properties and rejects stale source authority', () => {
  const scene = templateScene('general-tetrahedron', { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '2', e: '√13', f: '2√5' });
  const snapshot = createFigureSnapshot(scene, [], {}, {})!;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  const ids = Object.fromEntries(scene.points.map((point) => [point.name, point.id]));
  for (const [a, b, value] of [
    ['A', 'B', '3'],
    ['A', 'C', '4'],
    ['B', 'C', '5'],
    ['A', 'D', '2'],
    ['B', 'D', '√13'],
    ['C', 'D', '2√5'],
  ]) {
    const source = Object.values(snapshot.sources).find(
      (source) => source.claim.kind === 'length-sq' && source.claim.segment.includes(ids[a]) && source.claim.segment.includes(ids[b]),
    );
    expect(source?.claim.kind).toBe('length-sq');
    if (source?.claim.kind === 'length-sq') expect(radEq(source.claim.value, radSquare(parseExact(value)))).toBe(true);
  }
  expect(figureCapabilities(snapshot.figure)?.kind).toBe('six-edge-tetrahedron');
  const source = snapshot.figure!;
  if (source.kind !== 'six-edge-tetrahedron') throw Error('source');
  expect(
    recognizeRegularTetrahedron.check(
      snapshot,
      { kind: 'recognition.regular-tetrahedron', vertices: source.vertices },
      Object.values(snapshot.sources).map((s) => s.claim),
    ),
  ).toBeNull();
  const changed = structuredClone(scene);
  changed.template!.params.a = '4';
  expect(checkedFigureSource(changed)).toBeNull();
  const { id, ...data } = snapshot;
  expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...data, admission: { scene: changed, selected: [] } }))).toBe(false);
});
it('rejects missing regularity provenance and does not acquire midpoint claims by position', () => {
  const scene = six();
  const bridge = replayedTetrahedronRegularity(scene)!;
  const apps = bridge.proof.applications;
  const regular = apps.at(-1)!;
  const graph = candidate(apps);
  const store = { ...graph.store };
  delete store[regular.premises[0].app];
  expect(
    replay(bridge.snapshot, graph.candidate, store, [sourceAdmit, recognizeRegularTetrahedron], undefined, FIGURE_AUTHORITY, {
      context: bridge.proof.context,
    }).ok,
  ).toBe(false);
  const perturbed = templateScene('general-tetrahedron', { baseMode: 'six-edges', a: '2', b: '2', c: '2', d: '2', e: '2', f: '√5' });
  expect(checkedFigureSource(perturbed)?.kind).toBe('six-edge-tetrahedron');
  expect(replayedTetrahedronRegularity(perturbed)).toBeNull();
  for (const d of ['0', '-1', 'garbage']) {
    const malformed = structuredClone(scene);
    malformed.template!.params.d = d;
    expect(checkedFigureSource(malformed)).toBeNull();
  }
  const [a, b] = scene.points.slice(0, 2).map((p) => p.id);
  for (const def of [
    { kind: 'midpoint' as const, a, b },
    { kind: 'ratio' as const, a: b, b: a, m: '1', n: '1' },
    { kind: 'on-line' as const, a, b, t: '1/2' },
  ]) {
    const copy = structuredClone(scene);
    copy.points.push({ id: 'M', name: 'M', role: 'aux', def });
    const snap = createFigureSnapshot(copy, ['M'], {}, {})!;
    expect(
      Object.values(snap.sources).some((s) => s.claim.kind === 'division' && s.claim.point === 'M' && radEq(s.claim.t, parseExact('1/2'))),
    ).toBe(true);
    expect(snap.admission!.scene.points.at(-1)!.def).toEqual(def);
  }
  const copy = structuredClone(scene);
  copy.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a, b, m: '1', n: '2' } });
  const different = createFigureSnapshot(copy, ['M'], {}, {})!;
  expect(
    Object.values(different.sources).some(
      (s) => s.claim.kind === 'division' && s.claim.point === 'M' && radEq(s.claim.t, parseExact('1/2')),
    ),
  ).toBe(false);
  const coincident = structuredClone(scene);
  coincident.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'coords', x: '1', y: '0', z: '0' } });
  const fixed = createFigureSnapshot(coincident, ['M'], {}, {})!;
  expect(Object.values(fixed.sources).some((s) => s.claim.kind === 'division' && s.claim.point === 'M')).toBe(false);
});
it('keeps freshly replayed property evidence bound to the authored source rather than a regular-template substitute', () => {
  const scene = six('3/2');
  const evidence = replayedTetrahedronRegularity(scene)!;
  const independentlyRebuilt = replayedTetrahedronRegularity(structuredClone(scene))!;
  expect(independentlyRebuilt.proof).toEqual(evidence.proof);
  expect(independentlyRebuilt.proof).not.toBe(evidence.proof);
  expect(evidence.source).toBe(evidence.snapshot.figure);
  const { id: _id, ...data } = evidence.snapshot;
  const projected = figureCapabilities(evidence.source)!;
  expect(projected.kind).toBe('regular-tetrahedron');
  expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...data, figure: projected }))).toBe(false);
  const substituted = structuredClone(scene);
  substituted.template = { id: 'tetrahedron', params: { a: '3/2' } };
  expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...data, admission: { scene: substituted, selected: [] } }))).toBe(false);
  const omitted = evidence.proof.applications.filter((app) => app.rule !== 'recognition.regular-tetrahedron');
  const store = Object.fromEntries(omitted.map((app) => [app.id, app]));
  expect(
    replay(
      evidence.snapshot,
      { root: evidence.proof.root, applications: omitted.map((app) => app.id) },
      store,
      [sourceAdmit, recognizeRegularTetrahedron],
      undefined,
      FIGURE_AUTHORITY,
      { context: evidence.proof.context },
    ).ok,
  ).toBe(false);
});

it('requires replayable regularity for height direction and native congruent-face transfer', () => {
  const scene = six();
  const ids = Object.fromEntries(scene.points.map((point) => [point.name, point.id]));
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: ids.B, b: ids.C } });
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'ratio', a: ids.A, b: 'M', m: '2', n: '1' } });
  const cycle = [ids.A, ids.B, ids.C] as const;
  const snapshot = createFigureSnapshot(scene, ['O'], { base: { triple: cycle } }, {})!;
  const property: Claim = { kind: 'regular-tetrahedron', vertices: [ids.A, ids.B, ids.C, ids.D] };
  const centre: Claim = { kind: 'polygon-centre', point: 'O', cycle };
  const height = { kind: 'pyramid.height-direction' as const, apex: ids.D, centre: 'O', base: 'base' };
  expect(pyramidHeightDirection.check(snapshot, height, [centre])).toBeNull();
  expect(pyramidHeightDirection.check(snapshot, height, [centre, property])).not.toBeNull();
  const measured: Claim = { kind: 'polygon-area-sq', cycle, value: parseExact('3') };
  const transfer = { kind: 'area.native-congruent-faces' as const, representative: cycle, faces: [cycle, [ids.A, ids.B, ids.D]] };
  expect(areaNativeCongruentFaces.check(snapshot, transfer, [measured])).toBeNull();
  expect(areaNativeCongruentFaces.check(snapshot, transfer, [measured, property])).not.toBeNull();
});
