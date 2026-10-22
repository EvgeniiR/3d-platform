/** Exact contour identities reuse scalar area work without identifying equal-valued source objects. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { radEq, radFromInt, radSquare } from '../math/rad';
import { parseExact } from '../math/parse';
import { v3int, vEq } from '../math/vec3';
import { SYMBOL_SCALE, unitScale } from '../math/dimension';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import type { LibraryTask } from '../tasks/library';
import { CoordinateOperations, replayCoordinateOperations } from './coordinateOperations';
import { solve } from './solvers';
import type { Pt } from './types';
const point = (id: string, x: number, y: number): Pt => ({ id, name: id, position: v3int(x, y, 0) });
afterEach(() => setAppLocale('ru'));

describe('source-bound coordinate area scalars', () => {
  it('verifies area norms across exact rectangles, cyclic origins and both windings', () => {
    for (let w = 1; w <= 5; w++)
      for (let h = 1; h <= 5; h++) {
        const points = [point('A', 0, 0), point('B', w, 0), point('C', w, h), point('D', 0, h)];
        const context = new CoordinateOperations({ allPoints: points });
        const raw = v3int(0, 0, 2 * w * h);
        const measured = context.measureArea(points, raw, 'first', 'S_{ABCD}');
        expect(radEq(measured.squared, radFromInt(w * w * h * h))).toBe(true);
        for (let at = 0; at < 4; at++)
          for (const reversed of [false, true]) {
            const cycle = [...points.slice(at), ...points.slice(0, at)];
            if (reversed) cycle.reverse();
            expect(context.knownArea(cycle)?.id).toBe(measured.id);
            const vector = v3int(0, 0, (reversed ? -1 : 1) * 2 * w * h);
            expect(context.measureArea(cycle, vector, 'second', 'S').id).toBe(measured.id);
          }
        expect(context.evidence().areaMeasures).toHaveLength(1);
        expect(replayCoordinateOperations(context.evidence(), ['first', 'second'])).toBe(true);
        expect(replayCoordinateOperations(context.evidence(), ['second', 'first'])).toBe(false);
        expect(() => context.measureArea(points, v3int(0, 0, 1), 'bad', 'S')).toThrow('raw area vector');
      }
  });
  it('rejects altered raw vectors, values, identities, order and unadmitted operands', () => {
    const points = [point('A', 0, 0), point('B', 2, 0), point('C', 2, 3), point('D', 0, 3)];
    const unrelated = points.map((p) => ({ ...p, id: 'other-' + p.id }));
    const context = new CoordinateOperations({ allPoints: [...points, ...unrelated] });
    context.measureArea(points, v3int(0, 0, 12), 'first', 'S');
    expect(context.knownArea(unrelated)).toBeUndefined();
    expect(context.knownArea([points[0], points[2], points[1], points[3]])).toBeUndefined();
    context.measureArea(unrelated, v3int(0, 0, 12), 'unrelated', 'T');
    expect(context.evidence().areaMeasures).toHaveLength(2);
    expect(() => context.knownArea([{ ...points[0], position: v3int(1, 0, 0) }, ...points.slice(1)])).toThrow('Unadmitted');
    const badValue = structuredClone(context.evidence());
    (badValue.areaMeasures![0] as { squared: ReturnType<typeof radFromInt> }).squared = radFromInt(1);
    expect(replayCoordinateOperations(badValue, ['first', 'unrelated'])).toBe(false);
    const badRaw = structuredClone(context.evidence());
    (badRaw.areaMeasures![0] as { raw: ReturnType<typeof v3int> }).raw = v3int(0, 0, 1);
    expect(replayCoordinateOperations(badRaw, ['first', 'unrelated'])).toBe(false);
    const orphan = { ...context.evidence(), areaMeasures: [] };
    expect(replayCoordinateOperations(orphan, ['first', 'unrelated'])).toBe(false);
    expect(vEq(context.evidence().areaMeasures![0].raw, v3int(0, 0, 12))).toBe(true);
  });
});

function task(a: string, b: string, c: string, t: string, reversed: boolean): LibraryTask {
  const bodies = [
    ['A', 'B', 'C', 'D', 'H'],
    ['A', 'B', 'C', 'D', 'B1'],
  ];
  if (reversed) bodies.reverse();
  return {
    id: 'shared-pyramid-base',
    title: 'Two pyramids on one base',
    statement: 'Find the ordered volume ratio.',
    template: { id: 'box', params: { a, b, c } },
    extras: [{ name: 'H', def: { kind: 'on-line', a: 'A', b: 'A1', t } }],
    polyhedra: bodies,
    kind: 'volume-ratio',
    slots: { numerator: ['polyhedron-1'], denominator: ['polyhedron-2'] },
  };
}
it('prints the common base norm once in complete public ratios over dimensions, shares, scale and locale', () => {
  for (const [a, b, c] of [
    ['3', '4', '5'],
    ['1/3', '7/2', '2'],
    ['sqrt(2)', '3', 'sqrt(3)'],
  ])
    for (const t of ['1/5', '1/2', '4/5'])
      for (const reversed of [false, true]) {
        setAppLocale(reversed ? 'en' : 'ru');
        const input = libraryInput(task(a, b, c, t, reversed)).input;
        const scale = t === '1/5' ? SYMBOL_SCALE : t === '4/5' ? unitScale('cm') : null;
        const result = solve('volume-ratio', { ...input, method: 'coordinate', scale });
        if (!result.ok) throw Error(result.error);
        const solution = result.solution,
          evidence = solution.coordinateOperations!;
        expect(solution.method).toBe('coordinate');
        expect(result.diagnostics?.kind).not.toBe('semantic-proof');
        expect(evidence.areaMeasures).toHaveLength(1);
        expect(evidence.areaUses).toHaveLength(2);
        expect(evidence.areaUses!.filter((use) => use.establishes)).toHaveLength(1);
        expect(
          replayCoordinateOperations(
            evidence,
            solution.steps.map((s) => s.id),
          ),
        ).toBe(true);
        expect(evidence.areaMeasures!.every((measure) => radEq(measure.squared, radSquare(parseExact(a + '*' + b))))).toBe(true);
        const first = solution.steps.find((s) => s.id === 'polyhedron-base-area-value-numerator')!;
        const second = solution.steps.find((s) => s.id === 'polyhedron-base-area-denominator')!;
        expect(first.lines.join(' ')).toMatch(/sqrt/);
        expect(second.lines).toHaveLength(1);
        expect(second.lines.join(' ')).not.toMatch(/vmatrix|left\|/);
        expect(second.cues.filter((cue) => cue.kind === 'point')).toHaveLength(4);
        expect(solution.steps.filter((s) => s.lines.some((line) => /left\|.*vec\{u\}.*right\|.*\^\{2\}/.test(line)))).toHaveLength(1);
        const expected = reversed ? parseExact('1/(' + t + ')') : parseExact(t);
        const ratio = solution.steps.at(-1)!.lines.at(-1)!;
        // The independent volume relation is t or its reciprocal; the public exact
        // answer must agree with its own scalar formatter, not a sampled float.
        expect(ratio).toContain(
          '=' +
            (expected.terms[0].c.d === 1n
              ? String(expected.terms[0].c.n)
              : '\\dfrac{' + expected.terms[0].c.n + '}{' + expected.terms[0].c.d + '}'),
        );
      }
});

it('preserves selected-body source identities even when two bases have equal coordinates', () => {
  const source = task('3', '4', '5', '1/2', false);
  source.extras = [
    ...source.extras!,
    { name: 'X', def: { kind: 'coords', x: '0', y: '0', z: '0' } },
    { name: 'Y', def: { kind: 'coords', x: '3', y: '0', z: '0' } },
    { name: 'Z', def: { kind: 'coords', x: '3', y: '4', z: '0' } },
    { name: 'W', def: { kind: 'coords', x: '0', y: '4', z: '0' } },
  ];
  source.polyhedra = [source.polyhedra![0], ['X', 'Y', 'Z', 'W', 'B1']];
  const input = libraryInput(source).input;
  const result = solve('volume-ratio', { ...input, method: 'coordinate' });
  if (!result.ok) throw Error(result.error);
  const evidence = result.solution.coordinateOperations!;
  expect(evidence.areaMeasures).toHaveLength(2);
  expect(evidence.areaUses!.every((use) => use.establishes)).toBe(true);
  expect(result.solution.steps.some((step) => step.title.includes('XYZW'))).toBe(true);
  expect(
    replayCoordinateOperations(
      evidence,
      result.solution.steps.map((step) => step.id),
    ),
  ).toBe(true);
});
