/** One sample claim of every kind, over the points A..F and the planes p, q: the fixture of the generic exploration's text tests. */
import { radFromInt } from '../../math/rad';
import type { Claim } from '../claim/types';

export const PLANES: Readonly<Record<string, string>> = { p: '(ABC)', q: '(A₁B₁C₁)' };
export const value = radFromInt(1234567);
export const A = 'A';
export const B = 'B';
export const C = 'C';
export const D = 'D';
export const E = 'E';
export const F = 'F';
export const lineAB = [A, B] as const;
export const lineCD = [C, D] as const;
export const triple = [A, B, C] as const;
export const quad = [A, B, C, D] as const;

export const SAMPLES: { readonly [K in Claim['kind']]: Extract<Claim, { kind: K }> } = {
  'regular-tetrahedron': { kind: 'regular-tetrahedron', vertices: quad },
  'bipyramid-partition': { kind: 'bipyramid-partition', equator: quad, poles: [E, F], centre: 'O', plane: 'p' },
  'prism-body': { kind: 'prism-body', base: triple, top: [D, E, F] },
  'pyramid-body': { kind: 'pyramid-body', base: triple, apex: D },
  'bipyramid-poles': { kind: 'bipyramid-poles', equator: quad, poles: [E, F], centre: 'O' },
  'square-bipyramid-boundary': { kind: 'square-bipyramid-boundary', equator: quad, poles: [E, F], faces: [triple] },
  'polyhedron-kind': { kind: 'polyhedron-kind', vertices: quad, value: 'regular-tetrahedron' },
  'segments-concurrent': { kind: 'segments-concurrent', segments: [lineAB, lineCD, [E, F]], point: 'O' },
  'polyhedron-volume-sq': { kind: 'polyhedron-volume-sq', vertices: quad, value },
  'volume-ratio': { kind: 'volume-ratio', numerator: triple, denominator: quad, value },
  'pyramid-partition': { kind: 'pyramid-partition', apex: E, base: quad, cut: [A, B, 'M', 'N'] },
  'tetrahedron-partition': { kind: 'tetrahedron-partition', tetra: quad, cut: ['M', 'N', 'K'] },
  'not-in-plane': { kind: 'not-in-plane', point: 'M', plane: 'p' },
  'line-position': { kind: 'line-position', first: lineAB, second: lineCD, value: 'skew' },
  'line-plane-parallel': { kind: 'line-plane-parallel', line: lineAB, plane: 'p' },
  'planes-parallel': { kind: 'planes-parallel', first: 'p', second: 'q' },
  noncollinear: { kind: 'noncollinear', triangle: triple },
  'not-parallel-directions': { kind: 'not-parallel-directions', first: lineAB, second: lineCD },
  'direction-in-plane': { kind: 'direction-in-plane', line: lineAB, plane: 'p' },
  'parallel-plane-directions': { kind: 'parallel-plane-directions', first: 'p', second: 'q' },
  'directed-scale': { kind: 'directed-scale', first: lineAB, second: lineCD, scale: value },
  'parallel-triangles': { kind: 'parallel-triangles', first: triple, second: [D, E, F], scale: value },
  'length-less': { kind: 'length-less', first: lineAB, second: lineCD },
  'unequal-length': { kind: 'unequal-length', first: lineAB, second: lineCD },
  'not-orthogonal-directions': { kind: 'not-orthogonal-directions', first: lineAB, second: lineCD },
  'equal-length': { kind: 'equal-length', first: lineAB, second: lineCD },
  'convex-polygon': { kind: 'convex-polygon', cycle: quad },
  'polygon-partition': { kind: 'polygon-partition', cycle: quad, parts: [triple] },
  shape: { kind: 'shape', cycle: quad, property: 'trapezoid' },
  'polygon-area-sq': { kind: 'polygon-area-sq', cycle: quad, value },
  'section-boundary': { kind: 'section-boundary', plane: 'p', cycle: quad },
  'section-area-sq': { kind: 'section-area-sq', plane: 'p', cycle: quad, value },
  'section-kind': { kind: 'section-kind', plane: 'p', cycle: quad, value: 'square' },
  angle: { kind: 'angle', target: { kind: 'rays', at: B, first: A, second: C }, value: { cosSquared: value, cosSign: 1 } },
  'planes-perpendicular': { kind: 'planes-perpendicular', first: 'p', second: 'q' },
  'distance-to-line-sq': { kind: 'distance-to-line-sq', point: A, line: [B, C], value },
  'distance-between-lines-sq': { kind: 'distance-between-lines-sq', first: lineAB, second: lineCD, value },
  'regular-polygon': { kind: 'regular-polygon', cycle: quad },
  'polygon-centre': { kind: 'polygon-centre', point: 'O', cycle: quad },
  'triangle-centroid': { kind: 'triangle-centroid', point: 'M', triangle: triple },
  'parallelogram-centre': { kind: 'parallelogram-centre', point: 'O', cycle: quad },
  'parallel-directions': { kind: 'parallel-directions', first: lineAB, second: lineCD },
  'equal-directed-segments': { kind: 'equal-directed-segments', first: lineAB, second: lineCD },
  'foot-plane': { kind: 'foot-plane', point: A, plane: 'p', foot: 'H' },
  'equal-plane-distances': { kind: 'equal-plane-distances', first: A, second: B, plane: 'p' },
  'triangle-area-sq': { kind: 'triangle-area-sq', triangle: triple, value },
  'tetra-volume-sq': { kind: 'tetra-volume-sq', tetra: quad, value },
  'solid-volume-sq': { kind: 'solid-volume-sq', vertices: quad, value },
  'solid-surface-area': { kind: 'solid-surface-area', vertices: quad, terms: [] },
  square: { kind: 'square', cycle: quad },
  centre: { kind: 'centre', point: 'O', square: quad },
  division: { kind: 'division', point: 'M', a: A, b: B, t: value },
  'in-plane': { kind: 'in-plane', point: 'M', plane: 'p' },
  'on-line': { kind: 'on-line', point: 'M', line: lineAB },
  'line-in-plane': { kind: 'line-in-plane', line: lineAB, plane: 'p' },
  'orthogonal-directions': { kind: 'orthogonal-directions', first: lineAB, second: lineCD },
  'line-perp-plane': { kind: 'line-perp-plane', line: lineAB, plane: 'p' },
  'foot-line': { kind: 'foot-line', point: A, line: [B, C], foot: 'H' },
  'length-sq': { kind: 'length-sq', segment: lineAB, value },
  'length-ratio-sq': { kind: 'length-ratio-sq', numerator: lineAB, denominator: lineCD, value },
  'distance-sq': { kind: 'distance-sq', point: A, plane: 'p', value },
};

export const ANGLE_TARGETS: Claim[] = [
  { kind: 'angle', target: { kind: 'lines', first: lineAB, second: lineCD }, value: { cosSquared: value, cosSign: 1 } },
  { kind: 'angle', target: { kind: 'line-plane', line: lineAB, plane: 'p' }, value: { cosSquared: value, cosSign: 1 } },
  { kind: 'angle', target: { kind: 'planes', first: 'p', second: 'q' }, value: { cosSquared: value, cosSign: 1 } },
  { kind: 'angle', target: { kind: 'dihedral', edge: lineAB, first: C, second: D }, value: { cosSquared: value, cosSign: 1 } },
];
export const SHAPES = [
  'parallelogram',
  'rectangle',
  'rhombus',
  'equilateral-triangle',
  'isosceles-triangle',
  'trapezoid',
  'right-trapezoid',
  'isosceles-trapezoid',
] as const;
