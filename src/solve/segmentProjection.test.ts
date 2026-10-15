/**
 * The parallel projection route of the geometric plane-and-segment argument (stage 7, E), swept
 * over a box and a cube: planes through three of the figure's vertices and edge midpoints, and
 * segments between two such points that no face holds, crossing the plane inside.
 *
 * The coordinate method is the oracle: the default route and, where one is offered, the
 * projection route answer as it does word for word. The share of cells a projection argues is
 * pinned as a floor, so that a change that loses projections shows here.
 */
import { describe, expect, it } from 'vitest';
import { planeFromPoints } from '../geometry/section';
import { displayName } from '../math/format';
import { vEq, type V3 } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { segmentMeetsPlane } from './segmentPlane';
import { solve } from './solvers';
import { answerKey, type Pt, type SolveInput } from './types';

interface Fixture {
  scene: Scene;
  points: Pt[];
  faces: V3[][];
}

/** The figure with a midpoint on every edge. */
function withMidpoints(id: string, params: Record<string, string>): Fixture {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  const base = computeFigure(built.scene, resolveScene(built.scene));
  const vertex = (at: V3) => built.scene.points.find((point) => vEq(toSolvePoints(base).find((p) => p.id === point.id)!.position, at))!;
  const scene: Scene = { ...built.scene, points: [...built.scene.points] };
  const seen = new Set<string>();
  const letters = 'EFGHKLMNPQRT';
  for (const face of base.faces.map((f) => f.positions)) {
    face.forEach((from, index) => {
      const [p, q] = [vertex(from), vertex(face[(index + 1) % face.length])];
      const key = [p.id, q.id].sort().join('|');
      if (seen.has(key)) return;
      seen.add(key);
      const name = letters[seen.size - 1];
      scene.points.push({ id: `mid-${name}`, name, role: 'aux', def: { kind: 'midpoint', a: p.id, b: q.id } });
    });
  }
  const figure = computeFigure(scene, resolveScene(scene));
  return { scene, points: toSolvePoints(figure), faces: figure.faces.map((face) => face.positions) };
}

const FIGURES: { label: string; id: string; params: Record<string, string> }[] = [
  { label: 'box 2×3×4', id: 'box', params: { a: '2', b: '3', c: '4' } },
  { label: 'cube a = 4', id: 'cube', params: { a: '4' } },
];
const PARTS = 3;
const PLANES = 12;

/** The cells of one figure: thinned planes, and per plane at most three segments off every face crossing it inside. */
function cells(fig: Fixture): { plane: Pt[]; from: Pt; to: Pt }[] {
  const pool = fig.points;
  const inFace = (points: Pt[]) => fig.faces.some((face) => points.every((point) => face.some((corner) => vEq(corner, point.position))));
  const triples: Pt[][] = [];
  for (let i = 0; i < pool.length; i += 1)
    for (let j = i + 1; j < pool.length; j += 1)
      for (let k = j + 1; k < pool.length; k += 1) {
        const triple = [pool[i], pool[j], pool[k]];
        if (!inFace(triple) && planeFromPoints(triple[0].position, triple[1].position, triple[2].position)) triples.push(triple);
      }
  const stride = Math.ceil(triples.length / PLANES);
  const out: { plane: Pt[]; from: Pt; to: Pt }[] = [];
  for (let t = 0; t < triples.length; t += stride) {
    const plane = triples[t];
    const shape = planeFromPoints(plane[0].position, plane[1].position, plane[2].position)!;
    const crossing: { from: Pt; to: Pt }[] = [];
    for (let i = 0; i < pool.length; i += 1)
      for (let j = i + 1; j < pool.length; j += 1) {
        if (inFace([pool[i], pool[j]])) continue;
        const meeting = segmentMeetsPlane(pool[i].position, pool[j].position, shape);
        if (meeting.ok && meeting.where === 'inside') crossing.push({ from: pool[i], to: pool[j] });
      }
    // Three segments spread over the list, so that diagonals and chords through midpoints both appear.
    for (const index of new Set([0, Math.floor(crossing.length / 3), Math.floor((2 * crossing.length) / 3)])) {
      if (crossing[index]) out.push({ plane, ...crossing[index] });
    }
  }
  return out;
}

describe('the projection route over a box and a cube', () => {
  for (const figure of FIGURES) {
    const fig = withMidpoints(figure.id, figure.params);
    const all = cells(fig);
    for (let part = 0; part < PARTS; part += 1) {
      it(`${figure.label}, part ${part + 1} of ${PARTS}: every answered route agrees with the coordinates, projections argue a floor of the cells`, () => {
        let answered = 0,
          projected = 0,
          refused = 0;
        const mine = all.filter((_, index) => index % PARTS === part);
        for (const cell of mine) {
          const data: SolveInput = {
            scene: fig.scene,
            allPoints: fig.points,
            faces: fig.faces,
            targets: {},
            slots: { plane: cell.plane, from: [cell.from], to: [cell.to] },
          };
          const label = `${figure.label} (${cell.plane.map((p) => displayName(p.name)).join('')}) ${displayName(cell.from.name)}${displayName(cell.to.name)}`;
          const exact = solve('segment-plane-ratio', { ...data, method: 'coordinate' });
          expect(exact.ok, label).toBe(true);
          if (!exact.ok) continue;
          const school = solve('segment-plane-ratio', { ...data, method: 'synthetic' });
          if (!school.ok) {
            refused += 1;
            continue;
          }
          answered += 1;
          expect(answerKey(school.solution), label).toBe(answerKey(exact.solution));
          const projection =
            school.solution.route?.kind === 'projection' || school.solution.steps[0].id.startsWith('segment-plane-projection-')
              ? null
              : school.solution.routes?.find((route) => route.code.kind === 'projection');
          if (school.solution.steps[0].id.startsWith('segment-plane-projection-')) projected += 1;
          if (projection) {
            projected += 1;
            const chosen = solve('segment-plane-ratio', { ...data, method: 'synthetic', route: projection.code });
            expect(chosen.ok && chosen.solution.route, label).toEqual(projection.code);
            if (chosen.ok) expect(answerKey(chosen.solution), label).toBe(answerKey(exact.solution));
          }
        }
        console.log(
          `segment projection sweep ${figure.label} part ${part + 1}: ${mine.length} cells, ${JSON.stringify({ answered, projected, refused })}`,
        );
        expect(answered).toBeGreaterThan(0);
        expect(projected / mine.length).toBeGreaterThanOrEqual(FLOOR);
      });
    }
  }
});

/**
 * The share of cells a projection argues, pinned a little below the measured one: 12 of 27 on each
 * figure (3–5 of 9 per part) when this was written. The other cells either lie where no face takes
 * both images by a known parallel, or the planar argument would need an auxiliary line, which a
 * projection does not draw.
 */
const FLOOR = 0.3;
