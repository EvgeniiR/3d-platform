import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { createFigureSnapshot } from '../rules/figureSources';
import { application, ref } from '../claim/core.testSupport';
import { resolvePoint } from '../claim/truth';
import type { ReplayedProof } from '../claim/types';
import { regularSurfaceWitnesses, volumeComparisonWitnesses, regularityWitnesses } from './focusedWitnesses';

function fixture() {
  const scene = templateScene('prism', { n: '12', a: '2', h: '3' });
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'G' } });
  const snapshot = createFigureSnapshot(scene, ['O'], {}, {})!;
  const app = application(
    snapshot,
    { kind: 'area.regular-fan', cycle: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'], centre: 'O' },
    [],
    [{ kind: 'polygon-area-sq', cycle: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'], value: q('1008+576sqrt(3)') }],
  );
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    applications: [app],
    root: ref(app),
    cost: 0,
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
  };
  return { snapshot, app, proof };
}
it('shows one central triangle and a supporting outline for a proved regular fan multiplicity', () => {
  const { app, proof } = fixture();
  const drawing = regularSurfaceWitnesses([app], proof)!;
  expect(drawing.polygons).toEqual([
    { cycle: app.binding.kind === 'area.regular-fan' ? app.binding.cycle : [], color: 'aux' },
    { cycle: ['O', 'A', 'B'], color: 'a', filled: true },
  ]);
  expect(drawing.segments ?? []).toHaveLength(0);
  expect(regularSurfaceWitnesses([], proof)).toBeNull();
});
it('keeps distinct ordered body roles even on shared edges', () => {
  const snapshot = createFigureSnapshot(templateScene('cube', { a: '2' }), [], {}, {})!;
  const app = application(
    snapshot,
    { kind: 'source.admit', source: 'fixture' },
    [],
    [
      {
        kind: 'volume-ratio',
        numerator: ['A', 'B', 'D', 'A1'],
        denominator: ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'],
        value: q('1/6'),
      },
    ],
  );
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    applications: [app],
    root: ref(app),
    cost: 0,
    context: { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false },
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
  };
  const drawing = volumeComparisonWitnesses([app], proof)!;
  const shared = drawing.segments!.filter(({ line }) => line.includes('A') && line.includes('B'));
  expect(new Set(shared.map((s) => s.color))).toEqual(new Set(['a', 'b']));
  expect(regularityWitnesses([app], proof)).toBeNull();
});
