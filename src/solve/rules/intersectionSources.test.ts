import { describe, expect, it } from 'vitest';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { templateScene } from '../../test/scenes';
import { resolveScene } from '../../model/resolveScene';
import type { PointDef } from '../../model/types';
import { parseExact } from '../../math/parse';
import { freezeSnapshot } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import { application, candidate } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { sourceAdmit } from './pilotSources';
import { FIGURE_AUTHORITY, createFigureSnapshot } from './figureSources';

function source() {
  const result = loadLibraryTask(findLibraryTask('supplement1-tetrahedron-pq-parallel-cm')!);
  if (!result.ok) throw Error(result.error);
  return result.loaded.scene;
}
const selected = ['P', 'Q', 'C', 'M'];

describe('authored tetrahedron intersection source authority', () => {
  it('retains definition trees and admits incidence and direction only', () => {
    const scene = source(),
      snapshot = createFigureSnapshot(scene, selected, {}, {});
    expect(snapshot).not.toBeNull();
    if (!snapshot) throw Error('Missing intersection source');
    for (const id of ['P', 'Q']) {
      expect(snapshot.points[id].definition).toEqual({
        kind: 'authored-intersection',
        definition: scene.points.find((point) => point.id === id)!.def,
      });
      expect(resolvePoint(snapshot, id)).toEqual(resolveScene(scene).byId.get(id)!.position);
      const sources = Object.values(snapshot.sources).filter(
        (source) => source.origin.kind === 'point-definition' && source.origin.point === id,
      );
      expect(sources.length).toBeGreaterThan(0);
      expect(sources.every((source) => ['on-line', 'in-plane', 'parallel-directions'].includes(source.claim.kind))).toBe(true);
      expect(sources.every((source) => holds(snapshot, source.claim))).toBe(true);
    }
    for (const [source, record] of Object.entries(snapshot.sources).filter(([, source]) => source.origin.kind === 'point-definition')) {
      const app = application(snapshot, { kind: 'source.admit', source }, [], [record.claim]);
      const graph = candidate([app]);
      const checked = replay(structuredClone(snapshot), graph.candidate, graph.store, [sourceAdmit], undefined, FIGURE_AUTHORITY, {
        context: { method: 'synthetic', chapter: 'parallelism', allowBeyondSyllabus: false },
      });
      expect(checked.ok, checked.ok ? source : checked.error).toBe(true);
    }
    expect(
      Object.values(snapshot.sources).some((source) => source.claim.kind === 'division' && ['P', 'Q'].includes(source.claim.point)),
    ).toBe(false);
  });

  it('admits only the finite unshifted source forms within the regular tetrahedron boundary', () => {
    const forms: PointDef[] = [
      { kind: 'cross-lines', a: 'A', b: 'B', c: 'C', d: 'M' },
      { kind: 'cross-plane', a: 'A', b: 'D', refs: ['A', 'B', 'C'] },
      { kind: 'cross-plane', a: 'D', along: ['C', 'D'], refs: ['A', 'B', 'C'] },
      { kind: 'cross-plane', a: 'A', b: 'C', refs: ['A', 'B', 'C', 'D'], form: 'parallel-line' },
      { kind: 'cross-plane', a: 'A', b: 'D', refs: ['D', 'A', 'B', 'A', 'C'], form: 'parallel-lines' },
      { kind: 'cross-plane', a: 'A', b: 'D', refs: ['M', 'B', 'C', 'D'], form: 'parallel-plane' },
    ];
    for (const def of forms) {
      const scene = source();
      scene.points.push({ id: 'X', name: 'X', role: 'aux', def });
      const snapshot = createFigureSnapshot(scene, ['X'], {}, {});
      expect(snapshot, def.kind === 'cross-plane' ? def.form : def.kind).not.toBeNull();
      expect(snapshot && FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      expect(
        snapshot &&
          Object.values(snapshot.sources)
            .filter((source) => source.origin.kind === 'point-definition' && source.origin.point === 'X')
            .every((source) => source.claim.kind !== 'division'),
      ).toBe(true);
    }
    const cube = templateScene('cube', { a: '2' });
    cube.points.push({ id: 'X', name: 'X', role: 'aux', def: { kind: 'cross-lines', a: 'A', b: 'C', c: 'B', d: 'D' } });
    expect(createFigureSnapshot(cube, ['X'], {}, {})).toBeNull();
  });

  it.each([
    { kind: 'cross-lines', a: 'A', b: 'B', c: 'C', d: 'D' },
    { kind: 'cross-lines', a: 'A', b: 'B', c: 'A', d: 'B' },
    { kind: 'cross-lines', a: 'C', along: ['A', 'B'], c: 'A', d: 'B' },
    { kind: 'cross-plane', a: 'A', b: 'B', refs: ['A', 'B', 'C'] },
    { kind: 'cross-plane', a: 'D', along: ['A', 'B'], refs: ['A', 'B', 'C'] },
    { kind: 'cross-plane', a: 'A', b: 'D', refs: ['A', 'A', 'C'] },
    { kind: 'cross-plane', a: 'A', b: 'D', refs: ['A', 'B', 'C'], shift: '0' },
    { kind: 'cross-lines', a: 'missing', b: 'B', c: 'C', d: 'D' },
    { kind: 'cross-lines', a: 'Q', b: 'B', c: 'C', d: 'D' },
  ] satisfies PointDef[])('rejects missing, cyclic, shifted, invalid or nonunique intersections %#', (definition) => {
    const scene = source();
    scene.points.find((point) => point.id === 'P')!.def = definition;
    expect(createFigureSnapshot(scene, selected, {}, {})).toBeNull();
  });

  it('rejects source substitutions, changed parallel directions and reconstructed carrier tampering', () => {
    const scene = source(),
      snapshot = createFigureSnapshot(scene, selected, {}, {})!;
    const mutated = structuredClone(scene);
    const q = mutated.points.find((point) => point.id === 'Q')!.def;
    if (q.kind !== 'cross-lines') throw Error('Wrong fixture');
    q.along = ['A', 'B'];
    q.b = undefined;
    const changed = freezeSnapshot({ ...snapshot, admission: { scene: mutated, selected } });
    expect(FIGURE_AUTHORITY.validate(changed)).toBe(false);
    const fixed = freezeSnapshot({
      ...snapshot,
      points: {
        ...snapshot.points,
        P: { origin: 'given', name: 'P', definition: { kind: 'fixed', position: resolvePoint(snapshot, 'P')! } },
      },
    });
    expect(FIGURE_AUTHORITY.validate(fixed)).toBe(false);
    const injectedDivision = freezeSnapshot({
      ...snapshot,
      points: {
        ...snapshot.points,
        P: { origin: 'given', name: 'P', definition: { kind: 'division', a: 'A', b: 'K', t: parseExact('4/5') } },
      },
    });
    expect(resolvePoint(injectedDivision, 'P')).toEqual(resolvePoint(snapshot, 'P'));
    expect(FIGURE_AUTHORITY.validate(injectedDivision)).toBe(false);
    const plane = Object.keys(snapshot.planes).find((id) => id.startsWith('authored-plane:'))!;
    const carrier = freezeSnapshot({ ...snapshot, planes: { ...snapshot.planes, [plane]: { triple: ['A', 'B', 'C'] } } });
    expect(FIGURE_AUTHORITY.validate(carrier)).toBe(false);
    const copiedSources = { ...structuredClone(snapshot.sources) };
    copiedSources['definition.Q.parallel'] = {
      ...copiedSources['definition.Q.parallel'],
      claim: { kind: 'parallel-directions', first: ['P', 'Q'], second: ['A', 'B'] },
    };
    expect(FIGURE_AUTHORITY.validate(freezeSnapshot({ ...snapshot, sources: copiedSources }))).toBe(false);
  });
});
