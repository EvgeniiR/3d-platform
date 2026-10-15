import { describe, expect, it } from 'vitest';
import { dot, type Vec } from '../geometry/vec';
import { outwardNormal } from '../geometry/visible';
import { vApprox } from '../math/vec3';
import { TEMPLATES, defaultParams } from '../model/templates';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { ISO_DIRECTION, isometricDirection, leastLineAngle, planeNormals, vertexLines } from './isoView';

/** The faces of every polyhedral template, by template id. */
function templateFaces(): [string, Vec[][]][] {
  const out: [string, Vec[][]][] = [];
  for (const template of TEMPLATES) {
    const built = sceneFromTemplate(template.id, defaultParams(template));
    if (!built.ok) throw new Error(built.error);
    if (built.scene.points.every((point) => point.role !== 'vertex')) continue;
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    out.push([template.id, figure.faces.map((face) => face.positions.map(vApprox))]);
  }
  return out;
}

/** The outward normals of a figure's faces, the side taken from its own centre. */
function outward(faces: Vec[][]): Vec[] {
  const all = faces.flat();
  const centre: Vec = [0, 1, 2].map((i) => all.reduce((sum, c) => sum + c[i], 0) / all.length) as unknown as Vec;
  return faces.map((corners) => outwardNormal(corners, centre) as Vec);
}

/** How near to edge-on the worst face stands: the front faces by their cosine, the hidden ones by theirs. */
function shown(faces: Vec[][], direction: Vec): { front: number; hidden: number } {
  let front = 1,
    hidden = 1;
  for (const normal of outward(faces)) {
    const facing = dot(normal, direction);
    if (facing >= 0) front = Math.min(front, facing);
    else hidden = Math.min(hidden, -facing);
  }
  return { front, hidden };
}

/** Regular pyramids of every proportion a lesson draws: base side by height. */
function pyramids(): [string, Vec[][]][] {
  const out: [string, Vec[][]][] = [];
  for (const side of [1, 2, 3, 4, 5, 6, 7, 8, 10])
    for (const height of [1, 2, 3, 4, 5, 6, 8]) {
      const s = side / 2;
      const [a, b, c, d, top]: Vec[] = [
        [-s, -s, 0],
        [s, -s, 0],
        [s, s, 0],
        [-s, s, 0],
        [0, 0, height],
      ];
      out.push([
        `pyramid ${side}/${height}`,
        [
          [a, b, c, d],
          [a, b, top],
          [b, c, top],
          [c, d, top],
          [d, a, top],
        ],
      ]);
    }
  return out;
}

describe('the isometric view direction', () => {
  const templates = templateFaces();

  it('keeps the standard direction for a cube and when there is no flat face to judge', () => {
    expect(isometricDirection(templates.find(([id]) => id === 'cube')![1])).toEqual(ISO_DIRECTION);
    expect(isometricDirection([])).toEqual(ISO_DIRECTION);
  });

  it('opens no face of any template, or of a regular pyramid of any proportion, as a sliver', () => {
    expect(templates.length).toBeGreaterThan(10);
    const swept = [...templates, ...pyramids()];
    let turned = 0;
    const failures: string[] = [];
    for (const [id, faces] of swept) {
      const direction = isometricDirection(faces);
      const { front, hidden } = shown(faces, direction);
      // A face in front keeps a third of its true shape at the least; one behind is a dashed
      // line, and only a grazing one costs the picture anything.
      if (front < 0.3 - 1e-9 || hidden < 0.1 - 1e-9) failures.push(`${id}: front ${front.toFixed(3)} hidden ${hidden.toFixed(3)}`);
      if (direction[0] !== ISO_DIRECTION[0]) turned += 1;
    }
    expect(failures).toEqual([]);
    // The regular tetrahedron and the regular triangular prism are the cases the turn exists for.
    expect(turned).toBeGreaterThan(0);
    const tetrahedron = templates.find(([id]) => id === 'tetrahedron')![1];
    expect(shown(tetrahedron, ISO_DIRECTION).front).toBeLessThan(0.3);
    expect(shown(tetrahedron, isometricDirection(tetrahedron)).front).toBeGreaterThanOrEqual(0.3);
  });

  it('never turns to look along a plane of symmetry of a regular pyramid, whatever its proportions', () => {
    // Along one the height, the apothem and the axial section all lie edge-on and read as one line.
    let swept = 0;
    for (const [id, faces] of pyramids()) {
      const direction = isometricDirection(faces);
      const turn = Math.atan2(direction[1], direction[0]);
      const toPlane = Math.abs(turn - Math.round(turn / (Math.PI / 4)) * (Math.PI / 4));
      // The standard direction is 10° off the diagonal plane; a turned one keeps at least 7.5°.
      expect(toPlane, id).toBeGreaterThan(Math.PI / 24 - 1e-9);
      swept += 1;
    }
    expect(swept).toBe(63);
  });

  it('never lays a line from a vertex over another when a tetrahedron is drawn, whatever its shape', () => {
    // A median of a face, or a line to a midpoint, lies over an edge when the view looks along
    // the plane of the two: on a regular tetrahedron AM over AC, M the midpoint of BD.
    const sine = Math.sin((5 * Math.PI) / 180);
    const regular = templates.find(([id]) => id === 'tetrahedron')![1];
    const lines = vertexLines(regular);
    expect(lines).toHaveLength(4);
    expect(leastLineAngle(lines, isometricDirection(regular))).toBeGreaterThanOrEqual(sine);
    // The sweep: tetrahedra from a squat sliver to a tall needle, apex over and off the base.
    const failures: string[] = [];
    let swept = 0;
    for (const height of [1, 2, 3, 5, 8])
      for (const shiftX of [0, 0.5, 1, 2])
        for (const shiftY of [0, 0.7, 1.5]) {
          const a: Vec = [0, 0, 0],
            b: Vec = [4, 0, 0],
            c: Vec = [1, 3, 0],
            d: Vec = [shiftX + 1.5, shiftY + 1, height];
          const faces: Vec[][] = [
            [a, b, c],
            [a, b, d],
            [b, c, d],
            [c, a, d],
          ];
          const direction = isometricDirection(faces);
          swept += 1;
          const found = leastLineAngle(vertexLines(faces), direction);
          // The standard view is kept where no readable turn clears the lines; at least it must not be worse than that.
          const standard = leastLineAngle(vertexLines(faces), ISO_DIRECTION);
          if (found < sine - 1e-9 && found < standard - 1e-9)
            failures.push(`${height}/${shiftX}/${shiftY}: ${found.toFixed(3)} < ${standard.toFixed(3)}`);
        }
    expect(swept).toBe(60);
    expect(failures).toEqual([]);
  });
});

/** The polygon a plane cuts from a convex solid: a large square on the plane, clipped by every face's half-space. */
function cutOf(faces: readonly Vec[][], through: Vec, normal: Vec): Vec[] {
  const centre = faces
    .flat()
    .reduce<Vec>((sum, c) => [sum[0] + c[0], sum[1] + c[1], sum[2] + c[2]], [0, 0, 0])
    .map((x) => x / faces.flat().length) as unknown as Vec;
  const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unitOf = (v: Vec): Vec => {
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const n = unitOf(normal);
  const u = unitOf(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const v = cross(n, u);
  const at = (a: number, b: number): Vec => [
    through[0] + u[0] * a + v[0] * b,
    through[1] + u[1] * a + v[1] * b,
    through[2] + u[2] * a + v[2] * b,
  ];
  let polygon: Vec[] = [at(-99, -99), at(99, -99), at(99, 99), at(-99, 99)];
  for (const face of faces) {
    const outward = cross(
      [face[1][0] - face[0][0], face[1][1] - face[0][1], face[1][2] - face[0][2]],
      [face[2][0] - face[0][0], face[2][1] - face[0][1], face[2][2] - face[0][2]],
    );
    const sign = Math.sign(
      outward[0] * (face[0][0] - centre[0]) + outward[1] * (face[0][1] - centre[1]) + outward[2] * (face[0][2] - centre[2]),
    );
    const side = (p: Vec): number =>
      sign * (outward[0] * (p[0] - face[0][0]) + outward[1] * (p[1] - face[0][1]) + outward[2] * (p[2] - face[0][2]));
    const next: Vec[] = [];
    polygon.forEach((p, i) => {
      const q = polygon[(i + 1) % polygon.length];
      const sp = side(p),
        sq = side(q);
      if (sp <= 0) next.push(p);
      if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) {
        const t = sp / (sp - sq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
      }
    });
    polygon = next;
    if (polygon.length < 3) return [];
  }
  return polygon;
}

describe('the isometric view with a section across the figure', () => {
  const tetra = (): Vec[][] => {
    const a: Vec = [0, 0, 0],
      b: Vec = [4, 0, 0],
      c: Vec = [1.5, 3 * Math.sin(Math.PI / 3), 0];
    const d: Vec = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, 4];
    return [
      [a, b, c],
      [a, b, d],
      [b, c, d],
      [c, a, d],
    ];
  };
  /** How the section lies to the view: the cosine of its normal with the line of sight. */
  const openness = (polygon: Vec[], direction: Vec): number =>
    Math.abs(planeNormals([polygon])[0].reduce((sum, x, i) => sum + x * direction[i], 0));

  it('turns for the section through M and N parallel to CS, which the standard view shows as a sliver', () => {
    const faces = tetra();
    const [[a, b, c]] = faces;
    const apex = faces[1][2];
    const m: Vec = [(a[0] + apex[0]) / 2, (a[1] + apex[1]) / 2, (a[2] + apex[2]) / 2];
    const n: Vec = [(a[0] + b[0]) / 2, 0, 0];
    const cs: Vec = [apex[0] - c[0], apex[1] - c[1], apex[2] - c[2]];
    const mn: Vec = [n[0] - m[0], n[1] - m[1], n[2] - m[2]];
    const normal: Vec = [mn[1] * cs[2] - mn[2] * cs[1], mn[2] * cs[0] - mn[0] * cs[2], mn[0] * cs[1] - mn[1] * cs[0]];
    const section = cutOf(faces, m, normal);
    expect(section.length).toBeGreaterThanOrEqual(3);
    expect(openness(section, ISO_DIRECTION), 'the premise: a sliver in the standard view').toBeLessThan(0.3);
    expect(openness(section, isometricDirection(faces, [section]))).toBeGreaterThanOrEqual(0.3);
  });

  it('never shows a section worse than the standard view does, over planes through two edge points of tetrahedra', () => {
    let swept = 0;
    const failures: string[] = [];
    for (const height of [2, 6])
      for (const shiftX of [0, 2]) {
        const a: Vec = [0, 0, 0],
          b: Vec = [4, 0, 0],
          c: Vec = [1, 3, 0],
          d: Vec = [shiftX + 1.5, 1.5, height];
        const faces: Vec[][] = [
          [a, b, c],
          [a, b, d],
          [b, c, d],
          [c, a, d],
        ];
        const points = [a, b, c, d];
        const lerp = (p: Vec, q: Vec, t: number): Vec => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
        for (const [p, q] of [
          [a, d],
          [a, b],
          [b, c],
        ] as const)
          for (const [r, s] of [
            [b, d],
            [c, d],
            [a, c],
          ] as const)
            for (const along of points.flatMap((x) =>
              points.filter((y) => y !== x).map((y): Vec => [y[0] - x[0], y[1] - x[1], y[2] - x[2]]),
            )) {
              const from = lerp(p, q, 0.5),
                to = lerp(r, s, 0.4);
              const leg: Vec = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
              const normal: Vec = [
                leg[1] * along[2] - leg[2] * along[1],
                leg[2] * along[0] - leg[0] * along[2],
                leg[0] * along[1] - leg[1] * along[0],
              ];
              if (Math.hypot(...normal) < 1e-6) continue;
              const section = cutOf(faces, from, normal);
              if (section.length < 3) continue;
              swept += 1;
              const before = openness(section, isometricDirection(faces));
              const after = openness(section, isometricDirection(faces, [section]));
              if (after < Math.min(before, 0.3) - 1e-9) failures.push(`${height}/${shiftX}: ${before.toFixed(3)} -> ${after.toFixed(3)}`);
            }
      }
    expect(swept).toBeGreaterThan(100);
    expect(failures).toEqual([]);
  }, 120_000);
});
