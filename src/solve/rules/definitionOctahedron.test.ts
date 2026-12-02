import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { radMul } from '../../math/rad';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, ProofSnapshot } from '../claim/types';
import { definitionOctahedron } from './definitionOctahedron';
import { checkedFigureSource, createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { sourceAdmit } from './pilotSources';
import { metricPythagoras } from './pilotMetric';
import { orthogonal } from './pilotIncidence';

function sourceReplay(snapshot: ProofSnapshot, source: string, claim: Claim) {
  const app = application(snapshot, { kind: 'source.admit', source }, [], [claim]);
  const graph = candidate([app]);
  return replay(snapshot, graph.candidate, graph.store, [sourceAdmit], undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT });
}
describe('direct octahedron source and central squares', () => {
  it('declares all three central squares while leaving pole height and all diagonals to metric rules', () => {
    for (const a of ['1/3', '2', 'sqrt(3)']) {
      const snapshot = createFigureSnapshot(
        templateScene('octahedron', { a }),
        [],
        {
          equator: { triple: ['A', 'B', 'C'] },
          polarAC: { triple: ['S', 'A', 'S1'] },
          polarBD: { triple: ['S1', 'B', 'S'] },
          face: { triple: ['S', 'A', 'B'] },
        },
        {},
      )!;
      expect(snapshot.figure).toMatchObject({
        kind: 'regular-octahedron',
        equator: ['A', 'B', 'C', 'D'],
        poles: ['S', 'S1'],
        mode: 'edge',
      });
      const result = definitionOctahedron.check(snapshot, { kind: 'definition.octahedron', source: 'figure' }, [])!;
      expect(result).not.toBeNull();
      expect(result.outputs).toContainEqual({ kind: 'square', cycle: ['A', 'B', 'C', 'D'] });
      expect(result.outputs).toContainEqual({ kind: 'in-plane', point: 'D', plane: 'equator' });
      expect(result.outputs.filter((claim) => claim.kind === 'square' || claim.kind === 'regular-polygon')).toEqual(
        [
          ['A', 'B', 'C', 'D'],
          ['S', 'A', 'S1', 'C'],
          ['S', 'B', 'S1', 'D'],
        ].flatMap((cycle) => [
          { kind: 'square', cycle },
          { kind: 'regular-polygon', cycle },
        ]),
      );
      expect(result.outputs.filter((claim) => claim.kind === 'orthogonal-directions')).toHaveLength(12);
      // Opposite sides of each central square are equal and parallel, with their directions as written around the cycle.
      for (const cycle of [
        ['A', 'B', 'C', 'D'],
        ['S', 'A', 'S1', 'C'],
        ['S', 'B', 'S1', 'D'],
      ]) {
        const [p, q, r, t] = cycle;
        for (const [first, second] of [
          [
            [p, q],
            [t, r],
          ],
          [
            [p, t],
            [q, r],
          ],
        ])
          for (const kind of ['equal-directed-segments', 'parallel-directions'] as const)
            expect(result.outputs).toContainEqual({ kind, first, second });
      }
      expect(result.outputs.filter((claim) => claim.kind === 'in-plane')).toEqual([
        { kind: 'in-plane', point: 'D', plane: 'equator' },
        { kind: 'in-plane', point: 'C', plane: 'polarAC' },
        { kind: 'in-plane', point: 'D', plane: 'polarBD' },
      ]);
      expect(result.outputs.some((claim) => claim.kind === 'length-sq' || claim.kind === 'line-perp-plane')).toBe(false);
      result.outputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
      for (const [source, entry] of Object.entries(snapshot.sources)) {
        expect(entry.claim.kind).toBe('length-sq');
        if (entry.claim.kind !== 'length-sq') continue;
        expect([
          ['A', 'C'],
          ['B', 'D'],
          ['S', 'S1'],
        ]).not.toContainEqual(entry.claim.segment);
        expect(sourceReplay(snapshot, source, entry.claim).ok).toBe(true);
      }
    }
  });

  it('replays paid pole-diagonal Pythagoras in both pole orders and native or legacy identities', () => {
    for (const reverse of [false, true])
      for (const legacy of [false, true]) {
        const scene = templateScene('octahedron', { a: '2/3' });
        const ids = new Map(scene.points.map((point, at) => [point.id, legacy ? `native-${reverse ? 5 - at : at}` : point.id]));
        scene.points.forEach((point) => {
          point.id = ids.get(point.id)!;
          point.name = `Teacher${point.id}`;
        });
        scene.points.reverse();
        const snapshot = createFigureSnapshot(scene, [], {}, {})!;
        const source = snapshot.figure;
        if (source?.kind !== 'regular-octahedron') throw new Error('Expected admitted octahedron');
        const [first, second] = reverse ? [...source.poles].reverse() : source.poles;
        const at = source.equator[reverse ? 1 : 0];
        const declarationBinding = { kind: 'definition.octahedron', source: 'figure' } as const;
        const checked = definitionOctahedron.check(snapshot, declarationBinding, [])!;
        const declaration = application(snapshot, declarationBinding, [], checked.outputs);
        const right = checked.outputs.findIndex((claim) => factKey(claim) === factKey(orthogonal([at, first], [at, second])));
        expect(right).toBeGreaterThanOrEqual(0);
        const edges = [first, second].map((pole) => {
          const [key, entry] = Object.entries(snapshot.sources).find(
            ([, entry]) => entry.claim.kind === 'length-sq' && factKey(entry.claim) === factKey({ ...entry.claim, segment: [at, pole] }),
          )!;
          return application(snapshot, { kind: 'source.admit', source: key }, [], [entry.claim]);
        });
        const binding = { kind: 'metric.pythagoras' as const, at, a: first, b: second };
        const premises = [checked.outputs[right], ...edges.map((app) => app.outputs[0])];
        const result = metricPythagoras.check(snapshot, binding, premises)!;
        expect(result.outputs).toEqual([
          { kind: 'length-sq', segment: [first, second].sort(), value: radMul(q('2'), radMul(q('2/3'), q('2/3'))) },
        ]);
        for (let missing = 0; missing < premises.length; missing++)
          expect(
            metricPythagoras.check(
              snapshot,
              binding,
              premises.filter((_claim, at) => at !== missing),
            ),
          ).toBeNull();
        const metric = application(snapshot, binding, [ref(declaration, right), ...edges.map((app) => ref(app))], result.outputs);
        const graph = candidate([declaration, ...edges, metric]);
        const rules = [definitionOctahedron, sourceAdmit, metricPythagoras];
        const options = { context: PILOT_PROOF_CONTEXT };
        expect(replay(snapshot, graph.candidate, graph.store, rules, undefined, FIGURE_AUTHORITY, options).ok).toBe(true);
        expect(metricPythagoras.cost).toBe(1);
        const { [declaration.id]: _removed, ...withoutSquare } = graph.store;
        expect(replay(snapshot, graph.candidate, withoutSquare, rules, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
      }
  });

  it('rejects truth-certified derived heights and chords relabelled as literal source data', () => {
    for (const [kind, n] of [
      ['octahedron', '4'],
      ['prism', '8'],
      ['pyramid', '12'],
    ] as const) {
      const scene = templateScene(kind, { n, a: '2', h: '3' });
      const opposite = scene.points[Number(n) / 2].id;
      scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: opposite } });
      const snapshot = createFigureSnapshot(scene, ['O'], {}, {})!;
      const { id: _id, ...data } = snapshot;
      const value = kind === 'octahedron' ? '2' : kind === 'prism' ? '4+2*sqrt(2)' : '8+4*sqrt(3)';
      const claim: Claim = { kind: 'length-sq', segment: kind === 'octahedron' ? ['O', 'S'] : ['A', 'O'], value: q(value) };
      expect(holds(snapshot, claim)).toBe(true);
      const forged = freezeSnapshot({
        ...data,
        sources: { ...snapshot.sources, invented: { claim, origin: { kind: 'template', clause: 'stated-edge' } } },
      });
      expect(FIGURE_AUTHORITY.validate(forged)).toBe(false);
      expect(sourceReplay(forged, 'invented', claim).ok).toBe(false);
    }
  });

  it('withdraws declaration authority on raw pole, edge, role and selected-closure corruption', () => {
    const scene = templateScene('octahedron', { a: '2' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const snapshot = createFigureSnapshot(scene, ['O'], {}, {})!;
    for (const kind of ['pole', 'dimension', 'role', 'selected', 'definition'] as const) {
      const { id: _id, ...data } = snapshot;
      const admission = { ...structuredClone(snapshot.admission!), selected: kind === 'selected' ? [] : [...snapshot.admission!.selected] };
      const pole = admission.scene.points.find((point) => point.id === 'S')!;
      if (kind === 'pole' && pole.def.kind === 'coords') pole.def.z = `(${pole.def.z})+1/7`;
      if (kind === 'dimension') admission.scene.template!.params.a = '3';
      if (kind === 'role') pole.role = 'aux';
      if (kind === 'definition')
        admission.scene.points.find((point) => point.id === 'O')!.def = { kind: 'on-line', a: 'A', b: 'C', t: '1/3' };
      const forged = freezeSnapshot({ ...data, admission });
      expect(FIGURE_AUTHORITY.validate(forged), kind).toBe(false);
      expect(definitionOctahedron.check(forged, { kind: 'definition.octahedron', source: 'figure' }, [])).toBeNull();
    }
    // The caller's mutable scene cannot change the admitted original snapshot.
    scene.template!.params.a = '9';
    expect(checkedFigureSource(scene)).toBeNull();
    expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  });
});
