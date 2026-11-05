import { describe, expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { measureTask } from './optimality';

/**
 * Entries whose textbook route needs a role that only a structural producer proposes (D-101): the equilateral angle, the
 * altitude of an isosceles or equilateral triangle, the base height of a volume, the perpendicular to a divided
 * segment's whole, the foot of a regular polygon's altitude placed by its share of the side, the midline of a triangle,
 * the altitude of a triangle of known area, the replacement of a point of a dihedral's half-plane, the base angle of an
 * isosceles triangle, the area of a regular polygon of six or more sides as the fan of its central triangles (measured first,
 * and once for the congruent faces of a body) the segment between the centres of two triangles with a common side and the common perpendicular of two lines whose ends are index points and the foot of a division point placed by the same share of the feet of its ends, with the midline that follows from it. Each must be proved without a general-purpose tool that no route of the entry names.
 */
const PRODUCED = [
  'cube-face-diagonals',
  'cube-line-plane',
  'cube-distance-point-plane',
  'cube-distance-skew',
  'prism6-volume',
  'school-prism3-triangle-two-top-vertices',
  'school-prism6-alternate-base-volume',
  'school-tetrahedron-face-median',
  'school-box-distance-diagonal-plane',
  'school-pyramid4-diagonal-triangle',
  'school-pyramid6-axial-triangle',
  'school-pyramid12-axial-section',
  'prism6-distance-plane',
  'school-tetrahedron-midpoint-face-area',
  'school-prism3-point-face-diagonal',
  'school-pyramid3-base-dihedral',
  'supplement1-pyramid-sa-bc',
  'school-prism8-volume',
  'school-prism12-volume',
  'prism6-surface-area',
  'school-prism8-surface',
  'school-prism12-surface',
  'pyramid-dihedral-base',
  'school-pyramid4-base-dihedral',
  'supplement1-tetrahedron-midline',
  'supplement1-tetrahedron-centroids',
  'school-tetrahedron-skew-distance',
  'school-pyramid4-edge-height-ratio',
];

describe('structural producers', () => {
  it.each(PRODUCED)(
    '%s is proved with no extra tool',
    (id) => {
      const task = findLibraryTask(id);
      expect(task, id).toBeDefined();
      const row = measureTask(task!);
      expect(row.verdict, id).toBe('optimal');
      expect(row.extraTools, id).toEqual([]);
    },
    60_000,
  );
  // The book files this entry under the law of cosines, and the objective agrees: 154, against 156 for the median of the isosceles
  // triangle AB1C1 (a searched midpoint, the route the entry names) and 180 without any tool.
  it('school-prism3-diagonal-base-edge keeps the law of cosines of its topic as its one extra tool', () => {
    expect(measureTask(findLibraryTask('school-prism3-diagonal-base-edge')!).extraTools).toEqual(['law-of-cosines']);
  }, 60_000);
});
