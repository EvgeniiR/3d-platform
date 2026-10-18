/** Fixture truth now; activation, full public replay and pedagogy remain integration gates. */
import { describe, expect, it } from 'vitest';
import { radAdd, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { findLibraryTask } from '../../tasks/library';
import { SECTION_REFERENCES } from './references.sections';
import { TEACHER_REFERENCES } from './references';
import { validateReference } from './references.validation';
import { REUSED_SECTION_REFERENCES, SECTION_MIGRATION_REFERENCES, SECTION_MIGRATION_STATUS } from './references.section-migration';
import { along, foot, q } from './references.fixtures';
import { validateSectionMigrationReference, type SectionMigrationReference, type SectionWitness } from './references.section-validation';

const fixture = (task: string): SectionMigrationReference => {
  const found = SECTION_MIGRATION_REFERENCES.find((r) => r.task === task);
  if (!found) throw new Error(`Missing migration fixture ${task}`);
  return found;
};
const cube = fixture('supplement1-cube-parallel-a1bc1');
const moved = fixture('supplement1-cube-parallel-d1cek');
const accepts = (r: SectionMigrationReference): boolean => validateSectionMigrationReference(r).every((check) => check.holds);
const reject = (r: SectionMigrationReference): void => expect(accepts(r)).toBe(false);
const replaceWitness = (
  r: SectionMigrationReference,
  kind: SectionWitness['kind'],
  change: (w: SectionWitness) => SectionWitness,
): SectionMigrationReference => ({
  ...r,
  witnesses: r.witnesses.map((w) => (w.kind === kind ? change(w) : w)),
});

describe('section migration fixture truth, pending product integration', () => {
  it('records the limited validation scope and leaves the offered-pair aggregator unchanged', () => {
    expect(SECTION_MIGRATION_STATUS).toEqual({
      integration: 'pending-product-integration',
      truth: 'exact-independent-checks',
      scope: 'answer-and-selected-intermediates',
      proofReplay: 'not-implemented',
      pedagogy: 'unreviewed',
      basis: 'task-definitions',
    });
    for (const r of SECTION_MIGRATION_REFERENCES)
      expect(TEACHER_REFERENCES.some((old) => old.task === r.task && old.method === r.method)).toBe(false);
    expect(findLibraryTask(cube.task)?.methods).not.toContain('synthetic');
    expect(new Set(SECTION_MIGRATION_REFERENCES.map((r) => `${r.task}/${r.method}`)).size).toBe(SECTION_MIGRATION_REFERENCES.length);
  });
  it('reuses every existing section pair and the equilateral classification pairs by identity', () => {
    for (const r of SECTION_REFERENCES)
      expect(REUSED_SECTION_REFERENCES.some((old) => old.task === r.task && old.method === r.method)).toBe(true);
    for (const r of REUSED_SECTION_REFERENCES) {
      expect(TEACHER_REFERENCES).toContain(r);
      expect(validateReference(r).filter((c) => !c.holds)).toEqual([]);
    }
    expect(REUSED_SECTION_REFERENCES.some((r) => r.task === 'school-tetrahedron-midpoint-square-section')).toBe(true);
    expect(REUSED_SECTION_REFERENCES.some((r) => r.task === 'supplement1-cube-kind-a1bc1')).toBe(true);
  });
  for (const r of SECTION_MIGRATION_REFERENCES)
    it(`checks all authored facts for ${r.task}/${r.method}`, () => {
      const checks = validateSectionMigrationReference(r);
      expect(checks.filter((c) => !c.holds)).toEqual([]);
      expect(checks.some((c) => c.role === 'construction')).toBe(true);
      expect(checks.some((c) => c.role === 'answer')).toBe(true);
      expect(r.teacherSteps.every((s) => s.trim().length > 0)).toBe(true);
    });
  it('contains both headline cube methods and the pyramid trace with exact squared answers', () => {
    expect(
      SECTION_MIGRATION_REFERENCES.filter((r) => r.task === cube.task)
        .map((r) => r.method)
        .sort(),
    ).toEqual(['synthetic', 'traces']);
    expect('squared' in cube.expected && radEq(cube.expected.squared, q(2028))).toBe(true);
    const pyramid = fixture('supplement1-pyramid-mc-parallel-bd');
    expect(pyramid.method).toBe('traces');
    expect('squared' in pyramid.expected && radEq(pyramid.expected.squared, q(216))).toBe(true);
  });
  it('covers FK5 subtypes while preserving regular hexagon, rectangle, square and equilateral cases', () => {
    const kinds = SECTION_MIGRATION_REFERENCES.flatMap((r) => (r.expected.quantity === 'polygon-kind' ? [r.expected.kind] : []));
    expect(kinds.sort()).toEqual([
      'isosceles-trapezoid',
      'isosceles-triangle',
      'parallelogram',
      'rectangle',
      'regular-polygon',
      'rhombus',
      'right-trapezoid',
      'trapezoid',
    ]);
    for (const task of [
      'school-tetrahedron-midpoint-square-section',
      'school-octahedron-equatorial-section',
      'supplement1-cube-kind-a1bc1',
    ])
      expect(REUSED_SECTION_REFERENCES.some((r) => r.task === task)).toBe(true);
  });
  it('preserves every shape verdict under all boundary rotations and reversals', () => {
    for (const r of SECTION_MIGRATION_REFERENCES) {
      if (r.expected.quantity !== 'polygon-kind') continue;
      for (let i = 0; i < r.boundary.length; i++) {
        const cycle = [...r.boundary.slice(i), ...r.boundary.slice(0, i)];
        expect(accepts({ ...r, boundary: cycle })).toBe(true);
        expect(accepts({ ...r, boundary: [...cycle].reverse() })).toBe(true);
      }
    }
  });
  it('witnesses all six trace configurations, a reached vertex and an introduced moved point', () => {
    expect(
      [
        ...new Set(
          SECTION_MIGRATION_REFERENCES.flatMap((r) => r.witnesses.flatMap((w) => ('configuration' in w ? [w.configuration] : []))),
        ),
      ].sort(),
    ).toEqual(['apex', 'hourglass', 'moved', 'parallelogram', 'sides', 'thales']);
    const reached = fixture('supplement1-cube-parallel-bc1');
    expect(reached.witnesses).toContainEqual({ kind: 'on-line', point: 'C', line: ['X', 'M'] });
    expect(reached.corners.some((c) => c.point === 'C' && radEq(c.share, q(0)))).toBe(true);
    expect(moved.constructions.some((c) => c.name === 'T')).toBe(true);
    expect(moved.witnesses.some((w) => w.kind === 'similarity' && w.configuration === 'moved' && w.first[0] === 'T')).toBe(true);
  });
  it('ignores task expected strings and teacher prose in all truth checks', () => {
    const source = findLibraryTask(cube.task)!;
    const corruptProse = { ...cube, teacherSteps: ['Intentionally false unparsed prose.'] };
    expect(validateSectionMigrationReference(corruptProse, { ...source, expected: 'S = -999', expectedText: 'False kind' })).toEqual(
      validateSectionMigrationReference(cube),
    );
  });
  it('rejects a separately corrupted corner', () => reject({ ...cube, boundary: ['A', ...cube.boundary.slice(1)] }));
  it('rejects a separately corrupted order with the same corner set', () => reject({ ...cube, boundary: ['K', 'Q', 'P', 'R', 'U', 'V'] }));
  it('rejects a separately corrupted directed share', () =>
    reject({ ...cube, corners: cube.corners.map((c, i) => (i === 2 ? { ...c, share: q(1, 3) } : c)) }));
  it('rejects a separately corrupted claimed kind', () => {
    const r = fixture('supplement1-pyramid-kind-abk');
    if (r.expected.quantity !== 'polygon-kind') throw new Error('Expected shape fixture');
    reject({ ...r, expected: { ...r.expected, kind: 'parallelogram' } });
  });
  it('rejects a separately corrupted kind-answer boundary', () => {
    const r = fixture('supplement1-pyramid-kind-abk');
    if (r.expected.quantity !== 'polygon-kind') throw new Error('Expected shape fixture');
    reject({ ...r, expected: { ...r.expected, boundary: ['A', 'B', 'S', 'L'] } });
  });
  it('rejects a separately corrupted triangle correspondence', () =>
    reject(
      replaceWitness(moved, 'similarity', (w) => {
        if (w.kind !== 'similarity' || w.configuration !== 'moved') return w;
        return { ...w, second: [w.second[0], w.second[2], w.second[1]] };
      }),
    ));
  it('rejects a separately corrupted projection foot', () =>
    reject(replaceWitness(cube, 'projection', (w) => (w.kind === 'projection' ? { ...w, feet: ['B', ...w.feet.slice(1)] } : w))));
  it('rejects a separately corrupted translated auxiliary point', () =>
    reject({ ...moved, constructions: moved.constructions.map((c) => (c.name === 'T' ? { ...c, at: along('A', 'A1', 1, 2) } : c)) }));
  it('rejects a separately corrupted angle factor', () =>
    reject(
      replaceWitness(cube, 'projection', (w) =>
        w.kind === 'projection' ? { ...w, inclination: { ...w.inclination, cosineSquared: q(1, 2) } } : w,
      ),
    ));
  it('rejects separately corrupted squared area', () => {
    if (!('squared' in cube.expected)) throw new Error('Expected area fixture');
    reject({ ...cube, expected: { ...cube.expected, squared: q(2027) } });
  });
  it('rejects a corner-cut partition with an uncut rectangle corner substituted', () =>
    reject(
      replaceWitness(cube, 'rectangle-minus-corners', (w) =>
        w.kind === 'rectangle-minus-corners' ? { ...w, cuts: [{ ...w.cuts[0], incoming: 'B' }, w.cuts[1]] } : w,
      ),
    ));
  it('rejects overlapping corner cuts even when the signed area identity still holds', () => {
    const r = replaceWitness(
      { ...cube, constructions: [...cube.constructions, { name: 'J', at: along('B', 'C', 1, 3) }] },
      'rectangle-minus-corners',
      (w) =>
        w.kind === 'rectangle-minus-corners'
          ? {
              ...w,
              cuts: [
                { corner: 1, incoming: 'P', outgoing: 'Q' },
                { corner: 2, incoming: 'J', outgoing: 'U0' },
              ],
              outline: ['A', 'P', 'Q', 'J', 'U0', 'D'],
              area: q(20),
            }
          : w,
    );
    const checks = validateSectionMigrationReference(r);
    expect(checks.find((c) => c.claim === 'Side intervals and corner cuts partition the rectangle without overlap')?.holds).toBe(false);
    expect(checks.find((c) => c.claim === 'The partition subtracts positive areas before squaring')?.holds).toBe(true);
  });
  it('rejects a fan that overlaps one triangle and leaves another out', () => {
    const r = fixture('supplement1-pyramid-mc-parallel-bd');
    reject(replaceWitness(r, 'fan', (w) => (w.kind === 'fan' ? { ...w, triangles: [w.triangles[0], w.triangles[0]] } : w)));
  });
  it('checks reversed edge carriers and signed exterior shares independently', () => {
    for (const r of SECTION_MIGRATION_REFERENCES) {
      const reverse = (c: SectionMigrationReference['corners'][number]) => ({
        ...c,
        edge: [c.edge[1], c.edge[0]] as const,
        share: radSub(q(1), c.share),
      });
      expect(accepts({ ...r, corners: r.corners.map(reverse), continuations: r.continuations?.map(reverse) })).toBe(true);
      if (r.continuations?.length) reject({ ...r, continuations: r.continuations.map((c) => ({ ...c, share: radSub(q(1), c.share) })) });
    }
  });
  it('checks endpoint corners when the offset family changes from a hexagon to a triangle', () => {
    const source = findLibraryTask(cube.task)!;
    for (const upper of [false, true]) {
      const boundary = upper ? ['A1', 'B', 'C1'] : ['A', 'C', 'D1'];
      const corners = upper
        ? [
            { point: 'A1', edge: ['A', 'A1'] as const, share: q(1) },
            { point: 'B', edge: ['A', 'B'] as const, share: q(1) },
            { point: 'C1', edge: ['C', 'C1'] as const, share: q(1) },
          ]
        : [
            { point: 'A', edge: ['A', 'A1'] as const, share: q(0) },
            { point: 'C', edge: ['C', 'C1'] as const, share: q(0) },
            { point: 'D1', edge: ['D', 'D1'] as const, share: q(1) },
          ];
      const r: SectionMigrationReference = {
        ...cube,
        source: { ...source, statement: 'Determine the section of {figure} by {field:plane}.', extras: [], slots: { plane: boundary } },
        boundary,
        corners,
        constructions: [],
        assertions: [],
        witnesses: [],
        expected: { quantity: 'area', squared: q(972), tex: 'S = 18sqrt(3)' },
      };
      expect(accepts(r)).toBe(true);
      for (let i = 0; i < corners.length; i++)
        reject({ ...r, corners: corners.map((c, j) => (i === j ? { ...c, share: radSub(q(1), c.share) } : c)) });
    }
  });

  it('sweeps the six-corner projection, directed shares and disjoint corner cuts across sizes and plane offsets', () => {
    const source = findLibraryTask(cube.task)!;
    for (const size of [3, 6, 9])
      for (const [n, d] of [
        [1, 4],
        [1, 3],
        [1, 2],
        [2, 3],
        [3, 4],
      ]) {
        const k = q(size * n, d),
          rest = radSub(q(size), k);
        const area = radSub(q(size * size), radMul(q(1, 2), radAdd(radSquare(k), radSquare(rest))));
        const r: SectionMigrationReference = {
          ...cube,
          source: {
            ...source,
            template: { id: 'cube', params: { a: String(size) } },
            extras: [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: String(n), n: String(d - n) } }],
          },
          expected: { quantity: 'area', squared: radMul(q(3), radSquare(area)), tex: 'Independent offset family' },
          constructions: [
            { name: 'P', at: along('A', 'B', n, d) },
            { name: 'Q', at: along('B', 'C', d - n, d) },
            { name: 'R', at: along('C', 'C1', n, d) },
            { name: 'U', at: along('D1', 'C1', n, d) },
            { name: 'V', at: along('A1', 'D1', d - n, d) },
            { name: 'U0', at: along('D', 'C', n, d) },
            { name: 'V0', at: along('A', 'D', d - n, d) },
            { name: 'H', at: foot('A', 'P', 'Q') },
          ],
          corners: cube.corners.map((c, i) => ({ ...c, share: q(i === 2 || i === 5 ? d - n : n, d) })),
          assertions: [],
          witnesses: cube.witnesses
            .filter((w) => w.kind !== 'similarity')
            .map((w) => (w.kind === 'rectangle-minus-corners' ? { ...w, area } : w)),
        };
        expect(
          validateSectionMigrationReference(r).filter((c) => !c.holds),
          `size=${size}, share=${n}/${d}`,
        ).toEqual([]);
        reject({ ...r, corners: r.corners.map((c, i) => (i === 0 ? { ...c, share: q(n, d + 1) } : c)) });
      }
  });
});
