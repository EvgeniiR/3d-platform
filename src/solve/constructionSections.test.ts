import { describe, expect, it } from 'vitest';
import { planeFromPoints } from '../geometry/section';
import { radIsZero } from '../math/rad';
import { vDot, vSub } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { readFigure } from './figureParallels';
import { nameLabel } from './helpers';
import { standardSections } from './standardSections';
import { solve } from './solvers';
import { answerKey, NOTE_BUDGET, type Pt } from './types';

/**
 * “Construct a line through a point parallel to a line” by traces, swept: the point at 1:2 on every edge
 * of the figure, times every edge line. The auxiliary plane of each pair is either a face, or one of
 * the figure's diagonal sections the definitions justify, or built by traces as before, and the
 * title of the first step says which.
 */
function sweep(template: string, params: Record<string, string>) {
  const built = sceneFromTemplate(template, params);
  if (!built.ok) throw new Error(built.error);
  const vertices = built.scene.points.filter((point) => point.role === 'vertex');
  const base = computeFigure(built.scene, resolveScene(built.scene));
  const faces = base.faces.map((face) => face.positions);
  const figure = readFigure(built.scene, faces);
  if (!figure) throw new Error('no template figure');
  const labels = vertices.map((point) => nameLabel(point.name));
  const sections = standardSections(figure, faces, (index) => labels[index]);
  const nameOf = (id: string) => vertices.find((point) => point.id === id)?.name ?? id;
  const edges = new Map<string, [string, string]>();
  for (const face of base.faces) {
    face.ids.forEach((id, i) => {
      const next = face.ids[(i + 1) % face.ids.length];
      edges.set([id, next].sort().join('|'), [id, next]);
    });
  }
  const rows: { title: string; isFace: boolean; justified: boolean; agrees: boolean | null; notes: number }[] = [];
  for (const [a, b] of edges.values()) {
    const scene = addPoint(built.scene, { name: 'K', role: 'aux', def: { kind: 'ratio', a, b, m: '1', n: '2' } }).scene;
    const geometry = computeFigure(scene, resolveScene(scene));
    const points = toSolvePoints(geometry);
    const pick = (name: string): Pt => points.find((point) => point.name === name) as Pt;
    for (const [c, d] of edges.values()) {
      if ((c === a && d === b) || (c === b && d === a)) continue;
      const k = pick('K');
      const plane = planeFromPoints(k.position, pick(nameOf(c)).position, pick(nameOf(d)).position);
      if (!plane) continue;
      const holds = (at: (typeof k)['position']) => radIsZero(vDot(plane.normal, vSub(at, plane.point)));
      const isFace = faces.some((face) => face.every(holds));
      // Justified by the definitions: the point's two ends and the line's two ends are corners of one catalogue section.
      const ids = vertices.map((point) => point.id);
      const justified = sections.some(
        (section) => [a, b, c, d].every((id) => section.indices.some((index) => ids[index] === id)) && section.vertices.every(holds),
      );
      const input = { slots: { point: [k], line: [pick(nameOf(c)), pick(nameOf(d))] }, scene, allPoints: points, faces };
      const outcome = solve('construct-parallel-line', { ...input, method: 'traces' });
      if (!outcome.ok) continue;
      const exact = solve('construct-parallel-line', { ...input, method: 'coordinate' });
      rows.push({
        title: outcome.solution.steps[0].title,
        isFace,
        justified,
        agrees: exact.ok ? answerKey(outcome.solution) === answerKey(exact.solution) : null,
        notes: outcome.solution.steps.filter((step) => (step.note ?? '').length > NOTE_BUDGET).length,
      });
    }
  }
  return rows;
}

describe('the auxiliary plane of a construction by traces', () => {
  const figures: [string, string, Record<string, string>][] = [
    ['cube', 'cube', { a: '4' }],
    ['pyramid n=4', 'pyramid', { n: '4', a: '6', h: '6' }],
    ['pyramid n=6', 'pyramid', { n: '6', a: '6', h: '6' }],
    ['prism n=4', 'prism', { n: '4', a: '2', h: '5' }],
  ];
  for (const [label, template, params] of figures) {
    it(`${label}: the title names a face or a diagonal section exactly when the plane is one, and the answer is the coordinate one`, () => {
      const rows = sweep(template, params);
      expect(rows.length).toBeGreaterThan(20);
      for (const row of rows) {
        expect(row.title.startsWith('Плоскость грани'), row.title).toBe(row.isFace);
        expect(row.title.startsWith('Диагональное сечение'), row.title).toBe(!row.isFace && row.justified);
        expect(row.agrees).toBe(true);
        expect(row.notes).toBe(0);
      }
      // The sweep must reach every branch, or it confirms nothing about it.
      expect(rows.some((row) => row.isFace)).toBe(true);
      if (template !== 'prism') expect(rows.some((row) => row.justified && !row.isFace)).toBe(true);
    });
  }
});

describe('the centre of an even regular prism in a diagonal section', () => {
  // The centre of symmetry halves the diagonals between the opposite vertices of a base and the vertices
  // of the other one, so a section through two opposite lateral edges holds it: the plane through the
  // centre and a line of that section is the section, named by the definition and not built by traces.
  for (const n of [4, 6]) {
    it(`n = ${n}: the plane through the centre and a lateral edge is named by the definition, and the answer is the coordinate one`, () => {
      const built = sceneFromTemplate('prism', { n: String(n), a: '2', h: '5' });
      if (!built.ok) throw new Error(built.error);
      const vertices = built.scene.points.filter((point) => point.role === 'vertex');
      const scene = addPoint(built.scene, {
        name: 'O',
        role: 'aux',
        def: { kind: 'polyhedron-center', refs: vertices.map((point) => point.id), definition: 'center-of-symmetry' },
      }).scene;
      const geometry = computeFigure(scene, resolveScene(scene));
      const points = toSolvePoints(geometry);
      const faces = geometry.faces.map((face) => face.positions);
      const pick = (name: string): Pt => points.find((point) => point.name === name) as Pt;
      const named = vertices.map((point) => point.name);
      let justified = 0;
      // The lateral edges: each is a line of the section through it and its opposite edge (a line through the centre itself is degenerate).
      const lines: [string, string][] = [];
      for (let i = 0; i < n / 2; i += 1) {
        const j = i + n / 2;
        lines.push([named[i], named[n + i]], [named[j], named[n + j]]);
      }
      for (const [a, b] of lines) {
        const input = { slots: { point: [pick('O')], line: [pick(a), pick(b)] }, scene, allPoints: points, faces };
        const outcome = solve('construct-parallel-line', { ...input, method: 'traces' });
        if (!outcome.ok) continue;
        const exact = solve('construct-parallel-line', { ...input, method: 'coordinate' });
        expect(exact.ok && answerKey(outcome.solution) === answerKey(exact.solution), `${a}${b}`).toBe(true);
        const [first] = outcome.solution.steps;
        expect(first.title, `${a}${b}`).toMatch(/^Диагональное сечение /);
        expect(first.note, `${a}${b}`).toContain('центр симметрии');
        for (const step of outcome.solution.steps)
          expect((step.note ?? '').length, `${a}${b}: ${step.title}`).toBeLessThanOrEqual(NOTE_BUDGET);
        justified += 1;
      }
      expect(justified).toBe(lines.length);
    });
  }
});

it.each([
  ['4', 'D'],
  ['6', 'E'],
])('names the side of the exact exit in a %s-sided pyramid for either direction order', (n, opposite) => {
  const pyramid = sceneFromTemplate('pyramid', { n, a: '7', h: '9' });
  if (!pyramid.ok) throw new Error(pyramid.error);
  const scene = addPoint(pyramid.scene, { name: 'K', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'S', m: '2', n: '5' } }).scene;
  const geometry = computeFigure(scene, resolveScene(scene));
  const allPoints = toSolvePoints(geometry);
  const at = (name: string) => allPoints.find((point) => point.name === name)!;
  const planeFaces = geometry.faces.map((face) => face.positions);
  for (const line of [
    [at('S'), at(opposite)],
    [at(opposite), at('S')],
  ]) {
    const input = { scene, allPoints, faces: planeFaces, slots: { point: [at('K')], line } };
    const traced = solve('construct-parallel-line', { ...input, method: 'traces' });
    const coordinate = solve('construct-parallel-line', { ...input, method: 'coordinate' });
    if (!traced.ok || !coordinate.ok) throw new Error('Expected both construction methods');
    const exit = traced.solution.steps.at(-1)!;
    expect(exit.lines[1]).toMatch(new RegExp(`=\\\\ell\\\\cap (B${opposite}|${opposite}B)$`));
    expect(exit.note).toContain(`направлении от S к ${opposite}`);
    expect(answerKey(traced.solution)).toBe(answerKey(coordinate.solution));
    const conclusion = coordinate.solution.steps.at(-1)!;
    expect(conclusion.id).toBe('construction-line');
    expect(conclusion.lines.some((line) => line.includes('\\le 1'))).toBe(true);
    expect(conclusion.note?.length).toBeLessThanOrEqual(NOTE_BUDGET);
  }
});
