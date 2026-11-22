import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { RAD_ONE, radDiv, radEq, radIsZero, radSqrt } from '../math/rad';
import { type V3, v3, v3int, vAdd, vApprox, vDot, vEq, vLenSq, vScale, vSub } from '../math/vec3';
import { computeFigure } from './figure';
import { circleClickToPointDef, circlePointFrame, pointOnCircle, type CirclePointFrame } from './onCircle';
import { resolveScene } from './resolveScene';
import { addPoint, withCircle, withSegment, withoutCircle, withoutPoint } from './sceneObjects';
import { rebuildFromTemplate, sceneFromTemplate } from './sceneTemplate';
import type { FaceCircle, FaceCircleKind } from './types';
import { cubeScene } from '../test/scenes';

function frameFor(circle: FaceCircle, corners: V3[]): CirclePointFrame {
  const frame = circlePointFrame(circle, corners);
  if (typeof frame === 'string') throw new Error(frame);
  return frame;
}
function fixture(kind: FaceCircleKind = 'face-incircle') {
  const initial = cubeScene('4');
  const resolved = resolveScene(initial);
  const face = computeFigure(initial, resolved).faces[0];
  const scene = withCircle(initial, kind, face.ids);
  const circle = scene.circles[0];
  if (circle.kind !== 'face-incircle' && circle.kind !== 'face-circumcircle') throw new Error('Expected a face circle');
  const frame = frameFor(
    circle,
    circle.refs.map((id) => resolved.byId.get(id)!.position!),
  );
  return { scene, circle, frame };
}

function assertCirclePoint(frame: CirclePointFrame, point: V3) {
  const radial = vSub(point, frame.center);
  expect(radEq(vLenSq(radial), frame.radiusSq)).toBe(true);
  expect(radIsZero(vDot(radial, frame.normal))).toBe(true);
}

describe('exact face-circle points', () => {
  it('sweeps both charts on every cube face, preserving the exact plane and radius', () => {
    const scene = cubeScene('4');
    const resolved = resolveScene(scene);
    for (const face of computeFigure(scene, resolved).faces) {
      for (const kind of ['face-incircle', 'face-circumcircle'] as const) {
        const circle: FaceCircle = { id: 'circle', refs: face.ids, kind };
        const frame = frameFor(
          circle,
          face.ids.map((id) => resolved.byId.get(id)!.position!),
        );
        for (const chart of ['positive', 'negative'] as const) {
          for (let n = -12; n <= 12; n += 1) {
            const point = pointOnCircle(frame, { kind: 'on-circle', circleId: circle.id, chart, u: `${n}/8` });
            if (typeof point === 'string') throw new Error(point);
            assertCirclePoint(frame, point);
          }
        }
      }
    }
  });

  it('preserves exact membership over a grid of tilted planes and both chart branches', () => {
    const corners = [v3int(0, 0, 0), v3int(4, 0, 0), v3int(4, 4, 0), v3int(0, 4, 0)];
    for (let x = 0; x <= 2; x += 1)
      for (let y = 0; y <= 2; y += 1)
        for (let z = 0; z <= 2; z += 1) {
          if (x + y + z === 0) continue;
          const axis = v3int(x, y, z);
          const inverse = radDiv(RAD_ONE, vLenSq(axis))!;
          // A half-turn about every grid direction is an exact orthogonal transformation.
          const rotated = corners.map((point) =>
            vAdd(v3int(1, -2, 3), vSub(vScale(vScale(axis, vDot(axis, point)), parseExact('2')), vScale(point, vLenSq(axis)))),
          );
          const transformed = rotated.map((point) => vScale(point, inverse));
          for (const kind of ['face-incircle', 'face-circumcircle'] as const) {
            const circle: FaceCircle = { id: 'circle', kind, refs: ['a', 'b', 'c', 'd'] };
            const frame = frameFor(circle, transformed);
            for (const chart of ['positive', 'negative'] as const)
              for (let n = -4; n <= 4; n += 1) {
                const point = pointOnCircle(frame, { kind: 'on-circle', circleId: circle.id, chart, u: `${n}/4` });
                if (typeof point === 'string') throw new Error(point);
                assertCirclePoint(frame, point);
              }
          }
        }
  });

  it('converts valid clicks across figure scales without a fixed world-size cutoff', () => {
    for (const size of ['0.000000001', '0.0001', '1', '10000', '1000000000']) {
      const built = sceneFromTemplate('cube', { a: size });
      if (!built.ok) throw new Error(built.error);
      const circle: FaceCircle = { id: 'circle', kind: 'face-incircle', refs: ['A', 'B', 'C', 'D'] };
      const resolved = resolveScene(built.scene);
      const frame = frameFor(
        circle,
        circle.refs.map((ref) => resolved.byId.get(ref)!.position!),
      );
      const target = vApprox(vAdd(frame.center, frame.first));
      expect(circleClickToPointDef(circle.id, frame, target)).toEqual({
        kind: 'on-circle',
        circleId: circle.id,
        chart: 'positive',
        u: '0',
      });
    }
  });

  it('sweeps numeric directions and out-of-plane clicks without falling off the circle', () => {
    const { frame, circle } = fixture('face-circumcircle');
    const center = vApprox(frame.center);
    const first = vApprox(frame.first);
    const second = vApprox(frame.second);
    const normal = vApprox(frame.normal);
    for (const snap of [false, true]) {
      for (let degree = -180; degree <= 180; degree += 3) {
        const radians = (degree * Math.PI) / 180;
        const target = center.map((c, i) => c + Math.cos(radians) * first[i] + Math.sin(radians) * second[i] + 0.2 * normal[i]) as [
          number,
          number,
          number,
        ];
        const def = circleClickToPointDef(circle.id, frame, target, { snap });
        expect(def).not.toBeNull();
        const point = pointOnCircle(frame, def!);
        if (typeof point === 'string') throw new Error(point);
        assertCirclePoint(frame, point);
        const numeric = vApprox(point);
        const error = Math.hypot(
          ...numeric.map((value, i) => value - center[i] - Math.cos(radians) * first[i] - Math.sin(radians) * second[i]),
        );
        expect(error).toBeLessThan(snap ? 0.71 : 0.001);
      }
    }
    expect(circleClickToPointDef(circle.id, frame, center)).toBeNull();
    expect(circleClickToPointDef(circle.id, frame, [NaN, 0, 0])).toBeNull();
  });

  it('does not require an expressible radius when a circumcircle has an exact seed', () => {
    const width = parseExact('1+sqrt(2)');
    const zero = parseExact('0');
    const one = parseExact('1');
    const corners = [v3int(0, 0, 0), v3(width, zero, zero), v3(width, one, zero), v3int(0, 1, 0)];
    const circle: FaceCircle = { id: 'circle', kind: 'face-circumcircle', refs: ['a', 'b', 'c', 'd'] };
    const frame = frameFor(circle, corners);
    expect(radSqrt(frame.radiusSq)).toBeNull();
    for (let n = -4; n <= 4; n += 1) {
      const point = pointOnCircle(frame, { kind: 'on-circle', circleId: circle.id, chart: 'positive', u: `${n}/4` });
      if (typeof point === 'string') throw new Error(point);
      assertCirclePoint(frame, point);
    }
  });

  it('refuses an inexpressible plane frame instead of approximating coordinates', () => {
    const circle: FaceCircle = { id: 'circle', kind: 'face-circumcircle', refs: ['a', 'b', 'c'] };
    const frame = circlePointFrame(circle, [v3int(0, 0, 0), v3int(1, 0, 0), v3(parseExact('0'), parseExact('1'), parseExact('1+sqrt(2)'))]);
    expect(typeof frame).toBe('string');
    expect(frame).toContain('не выражается точно');
  });

  it('keeps chart points and their segment endpoints dependent across resizing', () => {
    let { scene, circle } = fixture();
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'on-circle', circleId: circle.id, chart: 'negative', u: '1/4' } }).scene;
    scene = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'M', b: 'A1' } }).scene;
    const before = resolveScene(scene).byId.get('M')!.position!;
    for (const a of ['1/2', '1', '3', '7', 'sqrt(2)']) {
      const rebuilt = rebuildFromTemplate(scene, 'cube', { a }, { keepWork: true });
      if (!rebuilt.ok) throw new Error(rebuilt.error);
      expect(rebuilt.rebuilt.dropped.points).toBe(0);
      const resolved = resolveScene(rebuilt.rebuilt.scene);
      expect(resolved.errors).toEqual([]);
      const point = resolved.byId.get('M')!.position!;
      expect(vEq(point, vScale(before, parseExact(`(${a})/4`)))).toBe(true);
      const frame = frameFor(
        circle,
        circle.refs.map((ref) => resolved.byId.get(ref)!.position!),
      );
      assertCirclePoint(frame, point);
    }
  });

  it('removes the full point, segment, body and circle dependency chain', () => {
    let { scene, circle } = fixture();
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'on-circle', circleId: circle.id, chart: 'positive', u: '1/4' } }).scene;
    scene = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'M', b: 'A1' } }).scene;
    scene = withSegment(scene, new Set(), 'M', 'N');
    scene.bodies.push({ id: 'sphere', kind: 'sphere', center: 'N', radius: { kind: 'expr', value: '1' } });
    scene = addPoint(scene, {
      name: 'K',
      role: 'aux',
      def: { kind: 'on-body', bodyId: 'sphere', surface: 'sphere', chart: 'positive', u: '0', v: '0' },
    }).scene;
    for (const after of [withoutCircle(scene, circle.id), withoutPoint(scene, circle.refs[0])]) {
      expect(after.points.some((point) => ['M', 'N', 'K'].includes(point.id))).toBe(false);
      expect(after.segments).toEqual([]);
      expect(after.circles).toEqual([]);
      expect(after.bodies).toEqual([]);
      expect(resolveScene(after).errors).toEqual([]);
    }
  });

  it('reports a removed circle and detects cycles through its reference points', () => {
    const { scene, circle } = fixture();
    const added = addPoint(scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-circle', circleId: circle.id, chart: 'positive', u: '0' },
    }).scene;
    expect(resolveScene({ ...added, circles: [] }).errors[0].message).toContain('удалена');
    const cyclic = { ...added, circles: [{ ...circle, refs: ['M', ...circle.refs.slice(1)] }] };
    expect(resolveScene(cyclic).byId.get('M')?.position).toBeNull();
    const rebuilt = rebuildFromTemplate(cyclic, 'cube', { a: '5' }, { keepWork: true });
    if (!rebuilt.ok) throw new Error(rebuilt.error);
    expect(rebuilt.rebuilt.scene.points.some((point) => point.id === 'M')).toBe(false);
    expect(rebuilt.rebuilt.scene.circles).toEqual([]);
  });
});
