import { describe, expect, it } from 'vitest';
import { frontFaces, outwardNormal } from '../geometry/visible';
import { add, centroid, cross, dot, length, reject, scale, sub, unit, type Vec } from '../geometry/vec';
import { vApprox } from '../math/vec3';
import { TEMPLATES, defaultParams } from '../model/templates';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { DIMETRIC_NORMAL, ISO_SIDE, LATERAL_LIMIT, frontViewOffset } from './frontView';

/** Unit directions: `count` around the vertical axis at each height in `lift`. */
const around = (count: number, lift: readonly number[]): Vec[] =>
  lift.flatMap((z) =>
    Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      return [r * Math.cos(angle), r * Math.sin(angle), z] as Vec;
    }),
  );

const Z: Vec = [0, 0, 1];
const horizontal = (v: Vec): Vec => [v[0], v[1], 0];
const deg = (radians: number): number => (radians * 180) / Math.PI;
const unitOf = (v: Vec): Vec => {
  const result = unit(v);
  if (!result) throw new Error('zero vector');
  return result;
};

/** What the camera looking along `-o` with the scene's up shows: screen right, screen up. */
function screenAxes(o: Vec): { right: Vec; up: Vec } {
  const sight = scale(o, -1);
  const right = unitOf(cross(sight, Z));
  return { right, up: cross(right, sight) };
}
/** Orthographic image of `v` along `o`, in screen coordinates. */
function image(o: Vec, v: Vec): [number, number] {
  const { right, up } = screenAxes(o);
  return [dot(v, right), dot(v, up)];
}

interface Face {
  name: string;
  corners: Vec[];
  centre: Vec;
}

/** Every face of every polyhedral template, with the centre of its figure. */
function templateFaces(): Face[] {
  const faces: Face[] = [];
  for (const template of TEMPLATES) {
    const built = sceneFromTemplate(template.id, defaultParams(template));
    if (!built.ok) throw new Error(built.error);
    if (built.scene.points.every((point) => point.role !== 'vertex')) continue;
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    expect(figure.analysis.status, template.id).toBe('valid');
    const centre = centroid(figure.points.filter((point) => point.role === 'vertex').map((point) => vApprox(point.position)));
    for (const face of figure.faces) {
      faces.push({ name: `${template.id} ${face.ids.join('')}`, corners: face.positions.map(vApprox), centre });
    }
  }
  return faces;
}

const CURRENT: Vec[] = [...around(12, [-0.99, -0.6, 0, 0.6, 0.99]), [0, 0, 1], [0, 0, -1], [0, 0, 20], [1e-12, 0, -5]];

describe('the school view of a face', () => {
  const faces = templateFaces();

  it('reads the faces of the polyhedral templates', () => {
    expect(faces.length).toBeGreaterThan(30);
    // A lateral face, a slanted one and a base must all be among them.
    const heights = faces.map((face) => Math.abs((outwardNormal(face.corners, face.centre) as Vec)[2]));
    expect(heights.some((h) => h < 1e-9)).toBe(true);
    expect(heights.some((h) => h > 0.2 && h < 0.9)).toBe(true);
    expect(heights.some((h) => h > 1 - 1e-9)).toBe(true);
  });

  it("puts every face at the dimetric angle, keeps a lateral face upright, and sees a base from above on the teacher's side", () => {
    let checked = 0;
    for (const face of faces) {
      const outward = outwardNormal(face.corners, face.centre) as Vec;
      const lateral = Math.abs(outward[2]) <= LATERAL_LIMIT;
      // A base is put in front seen from above, so a bottom one is turned to face the sky.
      const n: Vec = !lateral && outward[2] < 0 ? scale(outward, -1) : outward;
      const first = frontViewOffset(n, CURRENT[0]) as Vec;
      for (const current of CURRENT) {
        const label = `${face.name} from ${current}`;
        const o = frontViewOffset(n, current);
        expect(o, label).not.toBeNull();
        if (!o) continue;
        checked += 1;
        expect(Math.abs(length(o) - 1), label).toBeLessThan(1e-12);
        expect(Math.abs(dot(o, n) - DIMETRIC_NORMAL), label).toBeLessThan(1e-12);

        // The two axes of the face are 45 degrees either side of the face's part of o.
        const tangent = unitOf(reject(o, n));
        const across = cross(n, tangent);
        for (const axis of [unitOf(add(tangent, across)), unitOf(sub(tangent, across))]) {
          const [x, y] = image(o, axis);
          expect(Math.abs(Math.hypot(x, y) - (2 * Math.SQRT2) / 3), label).toBeLessThan(1e-12);
        }
        const [nx, ny] = image(o, n);
        expect(Math.abs(Math.hypot(nx, ny) - Math.SQRT2 / 3), label).toBeLessThan(1e-12);

        if (lateral) {
          // Independent of the camera, upright: the face's up is the vertical one, and
          // the neighbours above and to the right are the ones in view.
          expect(o, label).toEqual(first);
          const w = unitOf(reject(Z, n));
          expect(w[2], label).toBeGreaterThan(0);
          expect(Math.abs(dot(o, w) - 1 / 3), label).toBeLessThan(1e-12);
          const right = unitOf(cross(Z, horizontal(n)));
          expect(Math.abs(dot(o, right) - 1 / 3), label).toBeLessThan(1e-12);
          expect(dot(right, screenAxes(o).right), label).toBeGreaterThan(0.5);
        } else if (Math.hypot(current[0], current[1]) > 1e-9) {
          expect(dot(horizontal(o), horizontal(current)), label).toBeGreaterThan(0);
        } else {
          expect(dot(horizontal(o), ISO_SIDE), label).toBeGreaterThan(0);
        }

        // Seen along the offset, the face is turned to the camera — and never from below.
        if (!lateral) expect(o[2], label).toBeGreaterThan(0.4);
        expect(frontFaces([{ ids: [], corners: face.corners }], face.centre, { kind: 'parallel', direction: scale(o, -1) })[0], label).toBe(
          outward === n,
        );
      }
    }
    expect(checked).toBe(faces.length * CURRENT.length);
  });

  it("sees a base from above and on the teacher's side over every tilt of the normal", () => {
    // Normals from lateral through the limit (0.94) up to exactly vertical, both signs. From
    // the limit on the camera's own horizontal part beats the normal's tilt, so the base
    // stays on the teacher's side; and the camera is above the base plane whether the base is
    // a top or a bottom.
    const normals = around(
      16,
      [-1, -0.99, -0.97, -0.95, -0.94, -0.93, -0.91, -0.89, -0.5, 0.5, 0.89, 0.91, 0.93, 0.94, 0.95, 0.97, 0.99, 1],
    );
    let checked = 0;
    let bottoms = 0;
    for (const n of normals)
      for (const current of CURRENT) {
        if (Math.abs(n[2]) <= LATERAL_LIMIT || Math.hypot(current[0], current[1]) < 1e-9) continue;
        const o = frontViewOffset(n, current) as Vec;
        expect(Math.abs(Math.abs(dot(o, n)) - DIMETRIC_NORMAL), `${n}`).toBeLessThan(1e-12);
        expect(o[2], `${n} from ${current}`).toBeGreaterThan(0.4);
        expect(dot(horizontal(o), horizontal(current)), `${n} from ${current}`).toBeGreaterThan(0);
        if (n[2] < 0) bottoms += 1;
        checked += 1;
      }
    expect(checked).toBeGreaterThan(2000);
    expect(bottoms).toBeGreaterThan(1000);
  });

  it('gives a bottom base the view of a top, from every camera', () => {
    for (const current of CURRENT) {
      const top = frontViewOffset([0, 0, 1], current) as Vec;
      const bottom = frontViewOffset([0, 0, -1], current) as Vec;
      for (let axis = 0; axis < 3; axis += 1) expect(bottom[axis], `${current}`).toBeCloseTo(top[axis], 12);
    }
  });

  it('has no view for a zero normal', () => {
    expect(frontViewOffset([0, 0, 0], [1, 1, 1])).toBeNull();
  });

  it('draws the cube face ABB1A1 as the textbook does', () => {
    // The cube of edge 1 with A at the origin: ABB1A1 is the face y = 0, its outward normal -Oy.
    const isometry: Vec = [0.95, -1.35, 0.85];
    const o = frontViewOffset([0, -1, 0], isometry) as Vec;
    const ab = image(o, [1, 0, 0]);
    const ad = image(o, [0, 1, 0]);
    const aa1 = image(o, [0, 0, 1]);
    expect(Math.abs(deg(Math.atan2(-ab[1], ab[0])) - 7.18)).toBeLessThan(0.01);
    expect(Math.abs(deg(Math.atan2(ad[1], ad[0])) - 41.41)).toBeLessThan(0.01);
    expect(Math.abs(aa1[0])).toBeLessThan(1e-12);
    expect(aa1[1]).toBeGreaterThan(0);
    expect(Math.abs(Math.hypot(...ab) - 0.943)).toBeLessThan(1e-3);
    expect(Math.abs(Math.hypot(...ad) - 0.471)).toBeLessThan(1e-3);
    expect(Math.abs(Math.hypot(...aa1) - 0.943)).toBeLessThan(1e-3);
    // The receding edge goes up and to the right, so the top and the right neighbours are in view.
    expect(ad[0]).toBeGreaterThan(0);
  });
});
