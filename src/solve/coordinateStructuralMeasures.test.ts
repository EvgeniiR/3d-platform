import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../i18n/locale';
import { RAD_ZERO, RAD_ONE, radFromInt, radNeg } from '../math/rad';
import { parseExact } from '../math/parse';
import { vAdd, vEq, vScale } from '../math/vec3';
import { polygonAreaVector } from '../geometry/section';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { CoordinateOperations, replayCoordinateOperations } from './coordinateOperations';
import { polygonStructure } from './polygonStructure';
import type { Pt } from './types';

const point = (id: string, x: number, y: number, z = 0): Pt => ({
  id,
  name: id,
  position: { x: radFromInt(x), y: radFromInt(y), z: radFromInt(z) },
});
const issues = [
  'school-prism6-short-diagonal-section',
  'school-pyramid6-parallel-section',
  'school-tetrahedron-midpoint-square-section',
  'school-octahedron-equatorial-section',
  'school-cube-corner-volume-ratio',
  'school-prism12-volume',
  'supplement1-cube-kind-klm',
  'supplement1-cube-kind-klc1',
  'supplement1-prism-construct-section-pentagon',
];
function result(id: string) {
  const task = LIBRARY.find((task) => task.id === id)!;
  const input = libraryInput(task).input;
  const outcome = solve(task.kind, { ...input, method: 'coordinate' });
  if (!outcome.ok) throw new Error(outcome.error);
  return { solution: outcome.solution, input, task };
}

describe('structural coordinate measures', () => {
  it.each(issues)('retains exact checked provenance and readable formulas for %s', (id) => {
    const { solution, input } = result(id);
    expect(solution.steps.every((step) => step.cues.length && step.note)).toBe(true);
    if (solution.coordinateOperations)
      expect(
        replayCoordinateOperations(
          solution.coordinateOperations,
          solution.steps.map((step) => step.id),
          input,
        ),
      ).toBe(true);
    for (const step of solution.steps)
      for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    for (const step of solution.steps)
      expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
  });

  it.each(issues.slice(0, 4).concat('school-prism12-volume'))('uses a single structural cross for %s', (id) => {
    const { solution } = result(id);
    const evidence = solution.coordinateOperations!;
    expect(evidence.areaStructures).toHaveLength(1);
    const witness = evidence.areaStructures![0];
    const operations = evidence.uses.filter((use) => use.step === witness.step);
    expect(operations).toHaveLength(1);
    const source = new Map(evidence.points.map((p) => [p.id, p.position]));
    expect(vEq(witness.sum, polygonAreaVector(witness.contour.map((id) => source.get(id)!)))).toBe(true);
  });

  it.each([
    ['supplement1-cube-kind-klm', 3, 1],
    ['supplement1-cube-kind-klc1', 2, 1],
    ['supplement1-prism-construct-section-pentagon', 2, 2],
  ] as const)('%s solves each distinct endpoint equation once while retaining every unknown corner', (id, corners, equations) => {
    const { solution } = result(id);
    const intersections = solution.steps.filter((step) => step.id.startsWith('section-edge'));
    expect(intersections).toHaveLength(corners);
    expect(intersections.flatMap((step) => step.lines).filter((line) => /t_.*=0$/.test(line))).toHaveLength(equations);
  });

  it('cancels the common determinant and computes the ordered complementary ratio without heights or norms', () => {
    const { solution, input, task } = result('school-cube-corner-volume-ratio');
    expect(solution.answerTex).toContain('\\dfrac{1}{7}');
    expect(solution.steps.some((step) => /height|base-area|pyramid/.test(step.id))).toBe(false);
    expect(solution.coordinateOperations!.volumePartitions).toHaveLength(1);
    const reverse = solve(task.kind, {
      ...input,
      method: 'coordinate',
      targetSlots: {
        numerator: input.targetSlots!.denominator,
        denominator: input.targetSlots!.numerator,
      },
    });
    if (!reverse.ok) throw new Error(reverse.error);
    expect(reverse.solution.answerTex).toMatch(/=7$/);
    expect(
      replayCoordinateOperations(
        reverse.solution.coordinateOperations!,
        reverse.solution.steps.map((s) => s.id),
      ),
    ).toBe(true);
  });

  it('rejects changed contour vertices, sums, and partition shares', () => {
    const { solution } = result('school-pyramid6-parallel-section');
    const evidence = structuredClone(solution.coordinateOperations!);
    const ids = solution.steps.map((s) => s.id);
    (evidence.areaStructures![0].contour as string[]).pop();
    expect(replayCoordinateOperations(evidence, ids)).toBe(false);
    const { solution: volume } = result('school-cube-corner-volume-ratio');
    const bad = structuredClone(volume.coordinateOperations!);
    (bad.volumePartitions![0].partition.shares as unknown[])[0] = radFromInt(1);
    expect(
      replayCoordinateOperations(
        bad,
        volume.steps.map((s) => s.id),
      ),
    ).toBe(false);
  });

  it('checks affine parallelograms across positive scales, translations, cyclic origins and reversed contours', () => {
    const corners = [point('A', 0, 0), point('B', 2, 1, 1), point('C', 3, 4, 2), point('D', 1, 3, 1)];
    for (const scale of [1, 2, 5])
      for (const shift of [point('s', 0, 0).position, point('s', -4, 7, 2).position]) {
        const points = corners.map((p) => ({ ...p, position: vAdd(vScale(p.position, radFromInt(scale)), shift) }));
        for (let start = 0; start < 4; start++)
          for (const reverse of [false, true]) {
            const cycle = points.map((_, i) => points[(start + (reverse ? -i : i) + 4) % 4]);
            const operations = new CoordinateOperations({ allPoints: points });
            const identity = operations.areaStructure(cycle, 'area');
            expect(identity?.structure.kind).toBe('parallelogram');
            expect(vEq(identity!.structure.sum, polygonAreaVector(cycle.map((p) => p.position)))).toBe(true);
            expect(replayCoordinateOperations(operations.evidence(), ['area'])).toBe(true);
          }
      }
    const bent = corners.map((p, i) => (i === 2 ? point(p.id, 3, 4, 3) : p));
    expect(polygonStructure(bent.map((p) => p.position))).toBeNull();
    expect(polygonStructure([corners[0], corners[2], corners[1], corners[3]].map((p) => p.position))).toBeNull();
  });

  it('rejects a regularly wound crossed contour despite equal central triangles and the same vector sum', () => {
    const h = parseExact('sqrt(2)/2');
    const ring = [
      [RAD_ONE, RAD_ZERO],
      [h, h],
      [RAD_ZERO, RAD_ONE],
      [radNeg(h), h],
      [radNeg(RAD_ONE), RAD_ZERO],
      [radNeg(h), radNeg(h)],
      [RAD_ZERO, radNeg(RAD_ONE)],
      [h, radNeg(h)],
    ].map(([x, y], i): Pt => ({ id: `P${i}`, name: `P${i}`, position: { x, y, z: RAD_ZERO } }));
    const star = ring.map((_, i) => ring[(i * 3) % ring.length]);
    expect(vEq(polygonAreaVector(ring.map((p) => p.position)), polygonAreaVector(star.map((p) => p.position)))).toBe(true);
    const context = new CoordinateOperations({ allPoints: ring });
    expect(context.areaStructure(ring, 'area')).not.toBeNull();
    expect(polygonStructure(star.map((p) => p.position))).toBeNull();
    expect(context.areaStructure(star, 'crossed')).toBeNull();
    const evidence = context.evidence();
    const forged = {
      ...evidence,
      areaStructures: evidence.areaStructures!.map((witness, i) => (i === 0 ? { ...witness, contour: star.map((p) => p.id) } : witness)),
    };
    expect(replayCoordinateOperations(forged, ['area'])).toBe(false);
  });

  it('keeps structural area vectors and their norms readable on a large pyramid surface', () => {
    const { input } = result('school-pyramid12-axial-section');
    const outcome = solve('solid-surface-area', { ...input, method: 'coordinate' });
    if (!outcome.ok) throw new Error(outcome.error);
    const steps = outcome.solution.steps.filter((step) => step.id.startsWith('polyhedron-face-areas'));
    expect(steps.some((step) => step.id.endsWith('-value'))).toBe(true);
    for (const step of steps) expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
    expect(
      replayCoordinateOperations(
        outcome.solution.coordinateOperations!,
        outcome.solution.steps.map((step) => step.id),
      ),
    ).toBe(true);
  });

  it('localizes the structural explanations without changing formulas', () => {
    setAppLocale('en');
    try {
      for (const id of ['school-prism12-volume', 'school-cube-corner-volume-ratio']) {
        const { solution } = result(id);
        expect(solution.steps.map((step) => step.title + step.note).join('')).not.toMatch(/[А-Яа-яЁё]/);
      }
    } finally {
      setAppLocale('ru');
    }
  });
});
