/** Broad structural grids are kept separate from the narrow local acceptance checks. */
import { describe, expect, it } from 'vitest';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { RAD_ONE, radEq, radFromInt, radFromRat, radMul, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { v3, vAdd, vEq, vScale, vSub, type V3 } from '../math/vec3';
import { polygonAreaVector } from '../geometry/section';
import { polygonStructure } from './polygonStructure';
import { coordinateVolumePartition } from './coordinateVolumePartition';
import { CoordinateOperations, replayCoordinateOperations } from './coordinateOperations';
import type { Pt } from './types';

const vector = (x: number, y: number, z: number) => v3(radFromInt(x), radFromInt(y), radFromInt(z));
const point = (id: string, position: V3): Pt => ({ id, name: id, position });

describe('structural coordinate measure grids', () => {
  it('preserves complete regular contours across exact scales, origins, rotations and winding', () => {
    for (const n of [6, 8, 12])
      for (const a of ['1', '3', 'sqrt(2)'])
        for (const origin of ['vertex', 'center']) {
          const scene = templateScene('prism', { n: String(n), a, h: '2', origin });
          const input = assembleSolveInput({ scene, taskKind: 'solid-volume', slots: {} });
          const face = input.faces!.find((face) => face.length === n)!;
          for (const scale of [rat(1n, 3n), rat(1n), rat(5n, 2n)])
            for (const reverse of [false, true]) {
              const positions = face.map((p) => vAdd(vScale(v3(p.z, p.x, p.y), radFromRat(scale)), vector(7, -3, 2)));
              if (reverse) positions.reverse();
              for (let start = 0; start < n; start++) {
                const polygon = positions.map((_, i) => positions[(start + i) % n]);
                const structure = polygonStructure(polygon);
                expect(structure?.kind).toBe('equal-central-triangles');
                expect(vEq(structure!.sum, polygonAreaVector(polygon))).toBe(true);
                const points = polygon.map((p, i) => point(`P${i}`, p));
                const operations = new CoordinateOperations({ allPoints: points });
                expect(operations.areaStructure(points, 'area')).not.toBeNull();
                expect(operations.evidence().operations).toHaveLength(1);
                expect(operations.evidence().areaStructures![0].contour).toHaveLength(n);
                expect(replayCoordinateOperations(operations.evidence(), ['area'])).toBe(true);
              }
            }
        }
  });

  it('factors arbitrary strict edge shares of affine tetrahedra and rejects a moved cut', () => {
    const whole = [vector(0, 0, 0), vector(4, 1, 0), vector(1, 3, 1), vector(0, 2, 5)];
    const shares = [rat(1n, 5n), rat(1n, 2n), rat(4n, 5n)].map(radFromRat);
    for (const first of shares)
      for (const second of shares)
        for (const third of shares)
          for (const scale of [radFromRat(rat(1n, 3n)), radFromInt(1), radFromInt(4)]) {
            const vertices = whole.map((p, i) => point(`A${i}`, vAdd(vScale(p, scale), vector(3, -5, 2))));
            const weights = [first, second, third];
            const cut = vertices
              .slice(1)
              .map((p, i) => point(`P${i}`, vAdd(vertices[0].position, vScale(vSub(p.position, vertices[0].position), weights[i]))));
            const small = [vertices[0], ...cut],
              remainder = [...vertices.slice(1), ...cut];
            for (const [a, b] of [
              [small, remainder],
              [remainder, small],
            ]) {
              const partition = coordinateVolumePartition(a, b);
              expect(partition).not.toBeNull();
              expect(radEq(partition!.fraction, weights.reduce(radMul, RAD_ONE))).toBe(true);
              const operations = new CoordinateOperations({ allPoints: [...vertices, ...cut] });
              operations.volumePartition(partition!, 'ratio');
              expect(replayCoordinateOperations(operations.evidence(), ['ratio'])).toBe(true);
              expect(radEq(radSub(RAD_ONE, partition!.fraction), radSub(RAD_ONE, weights.reduce(radMul, RAD_ONE)))).toBe(true);
            }
            const wrong = [...small.slice(0, -1), { ...cut[2], position: vAdd(cut[2].position, vector(1, 0, 0)) }];
            expect(coordinateVolumePartition(wrong, remainder)).toBeNull();
          }
  });
});
