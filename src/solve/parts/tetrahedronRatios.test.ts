import { describe, expect, it } from 'vitest';
import { convexHullFaces } from '../../geometry/hull';
import { radDiv, radEq } from '../../math/rad';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { measuresOfPolyhedron } from '../../model/polyhedronMeasures';
import { resolveScene } from '../../model/resolveScene';
import { templateScene } from '../../test/scenes';
import { replay } from '../claim/replay';
import { partsOutcome } from '../partsPublic';
import { volumePartVertices } from '../rules/volumeParts';
import { partSourceAuthority } from './authority';
import { preparePartVolume } from './prepare';
import { PART_RULES } from './registry';
import { partGoalPolicy, solvePartVolume } from './solve';
import type { PartRole, Tetra, Triple } from '../claim/types';

const roles: PartRole[] = ['whole', 'small', 'remainder'];
describe('three-edge partitions of admitted tetrahedral figures', () => {
  it('recognizes the figure and its explicitly selected parent as the same body in either order', () => {
    for (const [id, params] of [
      ['tetrahedron', { a: '2' }],
      ['pyramid', { n: '4', a: '2', h: '3' }],
    ] as const) {
      let scene = templateScene(id, { ...params });
      const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
      scene = withPolyhedron(scene, vertices);
      for (const reverse of [false, true]) {
        const parent = polyhedronId(vertices),
          input = {
            scene,
            method: 'synthetic' as const,
            slots: {},
            targetSlots: {
              numerator: reverse ? parent : 'figure',
              denominator: reverse ? 'figure' : parent,
            },
          },
          out = solvePartVolume('solid-volume-ratio', input);
        expect(out.status).toBe('proved');
        if (out.status !== 'proved') throw Error(out.status);
        expect(out.proof.applications.map((app) => app.rule)).toEqual(['volume.ratio-identity']);
        expect(out.solution.answerTex).toMatch(/=1$/);
        expect(partsOutcome('volume-ratio', input)?.ok).toBe(true);
      }
    }
  });
  it('uses the three edges from any authored cut-off vertex, independently of native apex naming', () => {
    for (const id of ['tetrahedron', 'general-tetrahedron'])
      for (const apex of ['A', 'B', 'C', 'D']) {
        let scene = templateScene(id, { a: '3', b: '4', h: '5', angle: '90', foot: 'A' });
        const ends = ['A', 'B', 'C', 'D'].filter((vertex) => vertex !== apex),
          cut = ['P', 'Q', 'R'];
        cut.forEach((point, at) =>
          scene.points.push({
            id: point,
            name: point,
            role: 'aux',
            def: {
              kind: 'on-line',
              a: apex,
              b: ends[at],
              t: ['1/2', '1/3', '1/5'][at],
            },
          }),
        );
        scene = withPolyhedron(scene, [apex, ...cut]);
        const out = solvePartVolume('solid-volume-ratio', {
          scene,
          method: 'synthetic',
          slots: {},
          targetSlots: {
            numerator: polyhedronId([apex, ...cut]),
            denominator: 'figure',
          },
        });
        expect(out.status, `${id}/${apex}`).toBe('proved');
        if (out.status !== 'proved') throw Error(out.status);
        expect(out.solution.answerTex).toMatch(/=\\dfrac\{1\}\{30\}$/);
      }
  });
  it('proves every ordered part ratio against exact independent hull volumes without a stored parent', () => {
    for (const [id, params, tetra] of [
      ['tetrahedron', { a: '2' }, ['A', 'B', 'C', 'D']],
      ['general-tetrahedron', { a: '3', b: '4', angle: '90', h: '5', foot: 'A' }, ['D', 'A', 'B', 'C']],
      ['general-tetrahedron', { baseMode: 'sss', a: '3', b: '4', c: '5', h: '2', foot: 'A' }, ['D', 'A', 'B', 'C']],
    ] as const) {
      for (const shares of [
        ['1/2', '1/2', '1/2'],
        ['1/5', '2/3', '4/5'],
      ] as const) {
        let scene = templateScene(id, { ...params });
        const parent = tetra as Tetra,
          cut: Triple = ['P', 'Q', 'R'],
          vertices = volumePartVertices(parent, cut);
        cut.forEach((point, at) =>
          scene.points.push({
            id: point,
            name: point,
            role: 'aux',
            def: { kind: 'on-line', a: parent[0], b: parent[at + 1], t: shares[at] },
          }),
        );
        scene = withPolyhedron(withPolyhedron(scene, vertices.small), vertices.remainder);
        const resolved = resolveScene(scene);
        const volume = (role: PartRole) => {
          const points = vertices[role].map((id) => ({ id, position: resolved.byId.get(id)!.position! })),
            faces = convexHullFaces(points).faces,
            positions = new Map(points.map((point) => [point.id, point.position]));
          return measuresOfPolyhedron(faces.map((face) => face.map((id) => positions.get(id)!)))!.volume;
        };
        for (const numerator of roles)
          for (const denominator of roles) {
            const target = (role: PartRole) => (role === 'whole' ? 'figure' : polyhedronId(vertices[role])),
              input = {
                scene,
                method: 'synthetic' as const,
                slots: {},
                targetSlots: { numerator: target(numerator), denominator: target(denominator) },
              },
              task = preparePartVolume('solid-volume-ratio', input),
              out = solvePartVolume('solid-volume-ratio', input);
            expect(out.status, `${id}/${shares}/${numerator}/${denominator}`).toBe('proved');
            if (out.status !== 'proved' || task.status !== 'ready') throw Error(out.status);
            expect('ratio' in out.value && radEq(out.value.ratio, radDiv(volume(numerator), volume(denominator))!)).toBe(true);
            expect(out.proof.applications.every((app) => app.rule !== 'volume.trirectangular')).toBe(true);
            expect(out.proof.applications.flatMap((app) => app.introduces)).toHaveLength(0);
            const fresh = replay(out.snapshot, out.candidate, out.store, PART_RULES, undefined, partSourceAuthority(task.question), {
              context: out.proof.context,
              goalPolicy: partGoalPolicy(out.snapshot, task.question),
            });
            expect(fresh.ok).toBe(true);
            expect(partsOutcome('volume-ratio', input)?.ok).toBe(true);
            const stale = structuredClone(out.snapshot);
            stale.admission!.scene.points.find((point) => point.id === 'P')!.def = { kind: 'on-line', a: parent[0], b: parent[1], t: '1' };
            expect(partSourceAuthority(task.question).validate(stale)).toBe(numerator === 'whole' && denominator === 'whole');
          }
      }
    }
  });
});
