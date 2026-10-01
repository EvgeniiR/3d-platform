import { describe, expect, it } from 'vitest';
import { dot, type Vec } from '../geometry/vec';
import { outwardNormal } from '../geometry/visible';
import { vApprox } from '../math/vec3';
import { TEMPLATES, defaultParams } from '../model/templates';
import { computeFigure } from '../model/figure';
import { resolveScene, sceneFromTemplate } from '../model/scene';
import { ISO_DIRECTION, isometricDirection, leastLineAngle, vertexLines } from './isoView';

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
  let front = 1, hidden = 1;
  for (const normal of outward(faces)) {
    const facing = dot(normal, direction);
    if (facing >= 0) front = Math.min(front, facing); else hidden = Math.min(hidden, -facing);
  }
  return { front, hidden };
}

/** Regular pyramids of every proportion a lesson draws: base side by height. */
function pyramids(): [string, Vec[][]][] {
  const out: [string, Vec[][]][] = [];
  for (const side of [1, 2, 3, 4, 5, 6, 7, 8, 10]) for (const height of [1, 2, 3, 4, 5, 6, 8]) {
    const s = side / 2;
    const [a, b, c, d, top]: Vec[] = [[-s, -s, 0], [s, -s, 0], [s, s, 0], [-s, s, 0], [0, 0, height]];
    out.push([`pyramid ${side}/${height}`, [[a, b, c, d], [a, b, top], [b, c, top], [c, d, top], [d, a, top]]]);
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
    const sine = Math.sin(5 * Math.PI / 180);
    const regular = templates.find(([id]) => id === 'tetrahedron')![1];
    const lines = vertexLines(regular);
    expect(lines).toHaveLength(4);
    expect(leastLineAngle(lines, isometricDirection(regular))).toBeGreaterThanOrEqual(sine);
    // The sweep: tetrahedra from a squat sliver to a tall needle, apex over and off the base.
    const failures: string[] = [];
    let swept = 0;
    for (const height of [1, 2, 3, 5, 8]) for (const shiftX of [0, 0.5, 1, 2]) for (const shiftY of [0, 0.7, 1.5]) {
      const a: Vec = [0, 0, 0], b: Vec = [4, 0, 0], c: Vec = [1, 3, 0], d: Vec = [shiftX + 1.5, shiftY + 1, height];
      const faces: Vec[][] = [[a, b, c], [a, b, d], [b, c, d], [c, a, d]];
      const direction = isometricDirection(faces);
      swept += 1;
      const found = leastLineAngle(vertexLines(faces), direction);
      // The standard view is kept where no readable turn clears the lines; at least it must not be worse than that.
      const standard = leastLineAngle(vertexLines(faces), ISO_DIRECTION);
      if (found < sine - 1e-9 && found < standard - 1e-9) failures.push(`${height}/${shiftX}/${shiftY}: ${found.toFixed(3)} < ${standard.toFixed(3)}`);
    }
    expect(swept).toBe(60);
    expect(failures).toEqual([]);
  });
});
