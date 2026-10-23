import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { radEq, radFromInt, radFromRat, radMul } from '../math/rad';
import { rat } from '../math/rational';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale, type MeasureScale } from '../math/dimension';
import { rootValue } from '../math/format';
import { vEq, vLenSq, vScale } from '../math/vec3';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { LIBRARY } from '../tasks/library';
import { CoordinateOperations, replayCoordinateOperations } from './coordinateOperations';
import { coordinateCrossLines } from './helpers';
import { cuttingPlaneStep } from './planeSteps';
import { solve } from './solvers';
import type { GivenPlane, Pt } from './types';
const point = (id: string, x: number, y: number, z = 0): Pt => ({
  id,
  name: id,
  position: { x: radFromInt(x), y: radFromInt(y), z: radFromInt(z) },
});

function publicSolution(id: string, scale?: MeasureScale) {
  const task = LIBRARY.find((task) => task.id === id)!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'coordinate', ...(scale ? { scale } : {}) });
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

describe('per-solution raw coordinate operations', () => {
  it('keeps raw area vectors distinct from proportional normals throughout a rational grid', () => {
    for (let width = 1; width <= 5; width++)
      for (let height = 1; height <= 5; height++) {
        const [a, b, c] = [point('A', 0, 0), point('B', width, 0), point('C', 0, height)];
        const operations = new CoordinateOperations({ allPoints: [a, b, c] });
        const given = { form: 'points', through: [a, b, c] } as GivenPlane;
        const cutting = cuttingPlaneStep(given, null, undefined, undefined, operations)!;
        const areaVector = operations.cross([a, b], [a, c], 'area');
        expect(areaVector.use.establishes).toBe(false);
        expect(vEq(areaVector.raw, point('w', 0, 0, width * height).position)).toBe(true);
        expect(vEq(cutting.normal, point('n', 0, 0, 1).position)).toBe(true);
        expect(rootValue(vLenSq(areaVector.raw)).approx / 2).toBe((width * height) / 2);
        expect(coordinateCrossLines(areaVector, '\\vec u').join(' ')).not.toContain('vmatrix');
        const evidence = operations.evidence();
        expect(evidence.operations).toHaveLength(1);
        const conversion = evidence.uses[0].normal!;
        expect(vEq(vScale(evidence.operations[0].raw, conversion.factor), conversion.value)).toBe(true);
        expect(replayCoordinateOperations(evidence, ['cutting-plane-normal', 'area'])).toBe(true);
        expect(replayCoordinateOperations(evidence, ['area', 'cutting-plane-normal'])).toBe(false);
      }
  });

  it('tracks swapping factors and reversing either displacement without losing orientation', () => {
    const [a, b, c] = [point('A', 0, 0), point('B', 2, 0), point('C', 0, 3)];
    for (const order of [false, true]) {
      const context = new CoordinateOperations({ allPoints: [a, b, c] });
      const first = context.cross(order ? [a, c] : [a, b], order ? [a, b] : [a, c], 'first');
      const swapped = context.cross(order ? [a, b] : [a, c], order ? [a, c] : [a, b], 'second');
      expect(swapped.use.orientation).toBe(-1);
      expect(vEq(swapped.raw, vScale(first.raw, radFromInt(-1)))).toBe(true);
      const reversed = context.cross(order ? [c, a] : [b, a], order ? [a, b] : [a, c], 'third');
      expect(reversed.use.orientation).toBe(-1);
      expect(context.evidence().operations).toHaveLength(1);
      expect(replayCoordinateOperations(context.evidence(), ['first', 'second', 'third'])).toBe(true);
      const bad = structuredClone(context.evidence());
      (bad.uses[1] as { orientation: number }).orientation = 1;
      expect(replayCoordinateOperations(bad, ['first', 'second', 'third'])).toBe(false);
    }
  });

  it('keeps collinear raw vectors, refuses a zero normal, and rejects changed or unadmitted sources', () => {
    const [a, b, c] = [point('A', 0, 0), point('B', 2, 0), point('C', 3, 0)];
    const context = new CoordinateOperations({ allPoints: [a, b, c] });
    const cross = context.cross([a, b], [a, c], 'cross');
    expect(radEq(vLenSq(cross.raw), radFromInt(0))).toBe(true);
    expect(() => cross.normal(point('n', 0, 0, 1).position)).toThrow('zero cross');
    expect(() => context.cross([a, point('B', 4, 0)], [a, c], 'changed')).toThrow('Unadmitted');
    expect(() => context.cross([a, point('D', 2, 0)], [a, c], 'unrelated')).toThrow('Unadmitted');
    const bad = structuredClone(context.evidence());
    (bad.operations[0] as { raw: ReturnType<typeof point>['position'] }).raw = point('bad', 0, 0, 6).position;
    expect(replayCoordinateOperations(bad, ['cross'])).toBe(false);
  });

  it('checks rational rescaling and source/frame authority independently of numeric equality', () => {
    for (let n = 1; n <= 6; n++)
      for (let d = 1; d <= 5; d++) {
        const scale = radFromRat(rat(BigInt(n), BigInt(d)));
        const points = [point('A', 0, 0), point('B', 2, 0), point('C', 0, 3)].map((p) => ({ ...p, position: vScale(p.position, scale) }));
        const input = { allPoints: points, scale: SYMBOL_SCALE };
        const context = new CoordinateOperations(input);
        const raw = context.cross([points[0], points[1]], [points[0], points[2]], 'area').raw;
        expect(radEq(raw.z, radMul(radFromInt(6), radMul(scale, scale)))).toBe(true);
        expect(replayCoordinateOperations(context.evidence(), ['area'], input)).toBe(true);
        expect(() => context.assertSource({ ...input, allPoints: [...points] })).toThrow('source or frame');
        expect(() => context.assertSource({ ...input, scale: unitScale('cm') })).toThrow('source or frame');
        expect(
          replayCoordinateOperations(context.evidence(), ['area'], { ...input, allPoints: [point('A', 1, 0), ...points.slice(1)] }),
        ).toBe(false);
      }
  });

  it('never merges equal-valued unrelated operands or operations in different frames', () => {
    const [a, b, c, d, e, f] = [point('A', 0, 0), point('B', 2, 0), point('C', 0, 3), point('D', 0, 0), point('E', 2, 0), point('F', 0, 3)];
    const context = new CoordinateOperations({ allPoints: [a, b, c, d, e, f] });
    context.cross([a, b], [a, c], 'one');
    const unrelated = context.cross([d, e], [d, f], 'two');
    expect(unrelated.use.establishes).toBe(true);
    expect(context.evidence().operations).toHaveLength(2);
    const translated = [point('A', 1, 1), point('B', 3, 1), point('C', 1, 4)];
    const other = new CoordinateOperations({ allPoints: translated });
    expect(other.cross([translated[0], translated[1]], [translated[0], translated[2]], 'other').use.establishes).toBe(true);
    expect(() => other.cross([a, b], [a, c], 'foreign')).toThrow('Unadmitted');
    expect(radEq(radMul(unrelated.raw.z, radFromInt(1)), radFromInt(6))).toBe(true);
  });
});

describe('public shared coordinate derivations', () => {
  it.each([
    ['school-tetrahedron-midpoint-square-section', 'MN', 'MK'],
    ['supplement1-pentagonal-pyramid-sac', 'SA', 'SC'],
  ])('%s publishes the shared raw operation once and prints later references', (id, first, second) => {
    const solution = publicSolution(id);
    const evidence = solution.coordinateOperations!;
    expect(evidence).toBeDefined();
    expect(
      replayCoordinateOperations(
        evidence,
        solution.steps.map((step) => step.id),
      ),
      JSON.stringify({
        steps: solution.steps.map((step) => step.id),
        uses: evidence.uses.map((use) => ({ step: use.step, establishes: use.establishes })),
      }),
    ).toBe(true);
    const operation = evidence.operations.find(
      (operation) =>
        operation.operands
          .map((pair) => pair.map((point) => point.name).join(''))
          .sort()
          .join('/') === [first, second].sort().join('/'),
    );
    expect(
      operation,
      JSON.stringify(evidence.operations.map((op) => op.operands.map((pair) => pair.map((p) => p.name).join('')))),
    ).toBeDefined();
    const uses = evidence.uses.filter((use) => use.operation === operation!.id);
    expect(uses.filter((use) => use.establishes)).toHaveLength(1);
    expect(uses.length).toBeGreaterThan(1);
    const owner = solution.steps.find((step) => step.id === operation!.establishedAt)!;
    expect(owner.lines.join(' ')).toContain(operation!.symbol);
    for (const use of uses.filter((use) => !use.establishes)) {
      const reference = solution.steps.find((step) => step.id === use.step)!;
      expect(reference.lines.join(' ')).toContain(operation!.symbol);
    }
  });

  it('preserves shared operations under common positive scale, units and reversed body order', () => {
    for (const scale of [SYMBOL_SCALE, unitScale('cm')]) {
      const section = publicSolution('school-tetrahedron-midpoint-square-section', scale);
      expect(section.answerTex).toContain(scale.kind === 'symbol' ? 'a^{2}' : '\\text');
      expect(
        replayCoordinateOperations(
          section.coordinateOperations!,
          section.steps.map((step) => step.id),
        ),
      ).toBe(true);
    }
    const task = LIBRARY.find((task) => task.id === 'school-cube-corner-volume-ratio')!;
    const input = libraryInput(task).input;
    const result = solve(task.kind, {
      ...input,
      method: 'coordinate',
      targetSlots: {
        numerator: input.targetSlots!.denominator,
        denominator: input.targetSlots!.numerator,
      },
    });
    if (!result.ok) throw new Error(result.error);
    const evidence = result.solution.coordinateOperations!;
    expect(
      replayCoordinateOperations(
        evidence,
        result.solution.steps.map((step) => step.id),
      ),
    ).toBe(true);
    expect(evidence.operations).toHaveLength(0);
    expect(evidence.volumePartitions).toHaveLength(1);
  });

  it('binds a solution shared between plain scales to its source whichever scale asked first', () => {
    // The method list solves with no scale and the page with the scene's: one memoized solution serves both (`solveMemo.ts`).
    const task = LIBRARY.find((task) => task.id === 'school-cube-corner-volume-ratio')!;
    const input = libraryInput(task).input;
    for (const first of [null, PLAIN_SCALE, undefined]) {
      const fresh = { ...input, scene: { ...input.scene! } };
      const solved = solve(task.kind, { ...fresh, method: 'coordinate', scale: first });
      if (!solved.ok) throw new Error(solved.error);
      for (const scale of [null, PLAIN_SCALE, undefined])
        expect(
          replayCoordinateOperations(
            solved.solution.coordinateOperations!,
            solved.solution.steps.map((step) => step.id),
            { ...fresh, scale },
          ),
        ).toBe(true);
    }
  });

  it('uses mathematical titles for boundary area fragments in both interface languages', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      try {
        const solution = publicSolution('cube-section-hexagon');
        const titles = solution.steps.map((step) => step.title);
        expect(titles.join(' ')).not.toMatch(/ · \d+/);
        expect(new Set(titles).size, titles.join('\n')).toBe(titles.length);
        if (locale === 'en') expect(titles.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      } finally {
        setAppLocale('ru');
      }
    }
  });
});
