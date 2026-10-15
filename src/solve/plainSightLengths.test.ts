import { describe, expect, it } from 'vitest';
import { polygonArea } from '../geometry/section';
import { radEq, radFromInt, radIsZero, radMul, radSign } from '../math/rad';
import { vDot, vLenSq, vSub } from '../math/vec3';
import { computeFigure, faceBoundaryEdges, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { polygonByTriangles } from './schoolArea';
import { SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { templateScene } from '../test/scenes';

/**
 * A length between two points of edges of a figure is found by the fact that stands in plain
 * sight, not by the cosine rule over a cosine the figure already states: Pythagoras for a right
 * angle of a face (two points on the edges out of one corner, or in one box), the equilateral
 * triangle for a 60° corner of a regular tetrahedron or octahedron.
 *
 * The sweep is a grid, not an example: every pair of edges of the figure, a point on each at
 * several shares. The proof certifies each value against the exact model (`addFact` refuses a
 * length it cannot confirm), so a defect shows as a refusal or as a wrong kind of step.
 */

const SHARES: [string, string][] = [
  ['1/3', '1/4'],
  ['1/2', '2/3'],
  ['3/4', '1/2'],
];

interface Cell {
  label: string;
  proof: SchoolProof;
  rightCorner: boolean;
  sixtyCorner: boolean;
  box: boolean;
}

/** Every pair of edges with a point on each at each pair of shares. */
function* cells(id: string, params: Record<string, string>): Generator<Cell> {
  const base = templateScene(id, params);
  const figure = computeFigure(base, resolveScene(base));
  const edges = faceBoundaryEdges(figure.faces);
  const name = (ref: string) => base.points.find((point) => point.id === ref)?.name ?? ref;
  for (let i = 0; i < edges.length; i += 1)
    for (let j = i + 1; j < edges.length; j += 1)
      for (const [first, second] of SHARES) {
        const [a, b] = edges[i],
          [c, d] = edges[j];
        let scene = addPoint(base, { name: 'P', role: 'aux', def: { kind: 'on-line', a: name(a), b: name(b), t: first } }).scene;
        scene = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'on-line', a: name(c), b: name(d), t: second } }).scene;
        const proof = new SchoolProof(scene, toSolvePoints(computeFigure(scene, resolveScene(scene))));
        const at = (ref: string) => proof.point(ref);
        const shared = [a, b].find((ref) => ref === c || ref === d);
        let rightCorner = false,
          sixtyCorner = false;
        if (shared) {
          const other = (x: string, y: string) => (x === shared ? y : x);
          const u = vSub(at(other(a, b)).position, at(shared).position),
            v = vSub(at(other(c, d)).position, at(shared).position);
          const dot = vDot(u, v);
          rightCorner = radIsZero(dot);
          // cos = 1/2 exactly: 4(u·v)² = |u|²|v|² with u·v positive.
          sixtyCorner = radSign(dot) > 0 && radEq(radMul(radFromInt(4), radMul(dot, dot)), radMul(vLenSq(u), vLenSq(v)));
        }
        yield {
          label: `${id} ${name(a)}${name(b)}@${first} ${name(c)}${name(d)}@${second}`,
          proof,
          rightCorner,
          sixtyCorner,
          box: id === 'cube' || id === 'box',
        };
      }
}

const TITLES = { cosine: /^Косинус угла/, median: /^Длина медианы/ };

describe('lengths between points of edges, by the fact in plain sight', () => {
  const figures: [string, Record<string, string>][] = [
    ['cube', { a: '6' }],
    ['box', { a: '3', b: '4', c: '12' }],
    ['tetrahedron', { a: '6' }],
    ['prism', { n: '3', a: '6', h: '4', origin: 'vertex' }],
    ['prism', { n: '4', a: '6', h: '4', origin: 'vertex' }],
    ['octahedron', { a: '6' }],
  ];
  it.each(figures)('%s %j', (id, params) => {
    let measured = 0,
      refused = 0;
    for (const cell of cells(id, params)) {
      let length;
      try {
        length = cell.proof.length(cell.proof.point('P'), cell.proof.point('Q'));
      } catch (error) {
        if (!(error instanceof SchoolProofError)) throw error;
        refused += 1;
        continue;
      }
      measured += 1;
      expect(radEq(length.sq, vLenSq(vSub(cell.proof.point('P').position, cell.proof.point('Q').position))), cell.label).toBe(true);
      const titles = length.steps.map((step) => step.title);
      if (cell.box) {
        expect(
          titles.filter((title) => TITLES.cosine.test(title)),
          `${cell.label}: no cosine in a box`,
        ).toEqual([]);
        expect(
          titles.filter((title) => TITLES.median.test(title)),
          `${cell.label}: no median in a box`,
        ).toEqual([]);
      }
      if (cell.sixtyCorner) {
        expect(
          titles.filter((title) => TITLES.cosine.test(title)),
          `${cell.label}: no cosine computed at a 60° corner`,
        ).toEqual([]);
        expect(
          titles.filter((title) => TITLES.median.test(title)),
          `${cell.label}: no median at a 60° corner`,
        ).toEqual([]);
      }
      if (cell.rightCorner) {
        expect(
          titles.filter((title) => TITLES.cosine.test(title)),
          `${cell.label}: no cosine at a right corner`,
        ).toEqual([]);
        expect(
          titles.filter((title) => TITLES.median.test(title)),
          `${cell.label}: no median at a right corner`,
        ).toEqual([]);
      }
    }
    expect(measured).toBeGreaterThan(refused);
  });
});

describe('the short diagonal of a regular hexagon is the leg of a right triangle on a diameter', () => {
  const figures: [string, Record<string, string>][] = [
    ['prism', { n: '6', a: '2', h: '3', origin: 'vertex' }],
    ['prism', { n: '6', a: '3/2', h: '1', origin: 'center' }],
    ['pyramid', { n: '6', a: '5', h: '4', origin: 'center' }],
  ];
  it.each(figures)('%s %j: every chord of the base', (id, params) => {
    const proof = new SchoolProof(
      templateScene(id, params),
      toSolvePoints(computeFigure(templateScene(id, params), resolveScene(templateScene(id, params)))),
    );
    const base = proof.vertices.slice(0, 6);
    let shortDiagonals = 0;
    for (let i = 0; i < 6; i += 1)
      for (let j = i + 1; j < 6; j += 1) {
        const fresh = new SchoolProof(
          templateScene(id, params),
          toSolvePoints(computeFigure(templateScene(id, params), resolveScene(templateScene(id, params)))),
        );
        const length = fresh.length(fresh.vertices[i], fresh.vertices[j]);
        expect(radEq(length.sq, vLenSq(vSub(base[i].position, base[j].position)))).toBe(true);
        const text = length.steps.flatMap((step) => [step.title, ...step.lines]).join(' ');
        expect(text, `chord ${i}${j}`).not.toMatch(/\\cos ?120/);
        if (Math.min(j - i, 6 - (j - i)) === 2) {
          shortDiagonals += 1;
          expect(length.steps.at(-1)!.lines.join(' '), `chord ${i}${j}`).toContain('90^\\circ');
        }
      }
    expect(shortDiagonals).toBe(6);
  });
});

describe('the area of a rhombus section is half the product of its diagonals', () => {
  // A cube of edge a: the plane through C, A₁ and the midpoints of AB and D₁C₁ cuts a rhombus CP₁A₁M.
  it.each(['4', '6', '3/2', '7'])('cube %s', (edge) => {
    const base = templateScene('cube', { a: edge });
    const middle = (name: string, from: string, to: string) => ({
      name,
      role: 'aux' as const,
      def: { kind: 'on-line' as const, a: from, b: to, t: '1/2' },
    });
    let scene = addPoint(base, middle('P', 'A', 'B')).scene;
    scene = addPoint(scene, middle('M', 'D1', 'C1')).scene;
    const proof = new SchoolProof(scene, toSolvePoints(computeFigure(scene, resolveScene(scene))));
    const points = ['C', 'P', 'A1', 'M'].map((label) => proof.point(label));
    const area = polygonByTriangles(proof, points);
    expect(radEq(radMul(area.value, area.value), polygonArea(points.map((point) => point.position)).underRoot)).toBe(true);
    expect(area.steps.at(-1)!.title).toMatch(/^Площадь ромба /);
    expect(area.steps.some((step) => step.lines.some((line) => line.includes('\\sin')))).toBe(false);
  });
});
