/** The elementary prism identities are independent fixtures, not hull-derived answers. */
import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { exactValue, lengthAnswer } from '../math/format';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { parseExact } from '../math/parse';
import { printedArithmetic } from '../math/printedArithmetic.testSupport';
import { radSqrt } from '../math/rad';
import { vDot, vEq, vSub } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { computeFigure, toSolvePoints } from '../model/figure';
import type { Scene } from '../model/types';
import { SCHOOL_PROOF_TEMPLATES } from './schoolProofState';
import { solve } from './solvers';
import { NOTE_BUDGET, type Solution, type SolveInput } from './types';
import { trapezoidPrismSchoolSolution } from './trapezoidPrismSchool';
import { templateScene } from '../test/scenes';

const kinds = ['solid-volume', 'solid-surface-area'] as const;
const cases: { label: string; params: Record<string, string>; volume: string; surface: string }[] = [
  { label: 'height', params: { baseGiven: 'height', a: '8', b: '2', k: '4', h: '6' }, volume: '120', surface: '160' },
  { label: 'leg', params: { baseGiven: 'leg', a: '8', b: '2', l: '5', h: '6' }, volume: '120', surface: '160' },
  { label: 'angle30', params: { baseGiven: 'angle', baseAngle: '30', a: '6', b: '2', h: '5' }, volume: '40*√3/3', surface: '40+56*√3/3' },
  { label: 'angle45', params: { baseGiven: 'angle', baseAngle: '45', a: '6', b: '2', h: '5' }, volume: '40', surface: '56+20*√2' },
  { label: 'angle60', params: { baseGiven: 'angle', baseAngle: '60', a: '6', b: '2', h: '5' }, volume: '40*√3', surface: '80+16*√3' },
];
const wideScale = '1+√2+√3+√5+√7+√11';
function build(params: Record<string, string>): Scene {
  return templateScene('trapezoid-prism', params);
}
function input(scene: Scene): SolveInput {
  const resolved = resolveScene(scene),
    figure = computeFigure(scene, resolved);
  expect(resolved.errors).toEqual([]);
  return { scene, slots: {}, allPoints: toSolvePoints(figure), faces: figure.faces.map((face) => face.positions) };
}
function assertSteps(solution: Solution): void {
  expect(new Set(solution.steps.map((step) => step.id)).size).toBe(solution.steps.length);
  for (const [index, step] of solution.steps.entries()) {
    expect(step.note?.length ?? 0).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(step.note?.trim()).toBeTruthy();
    expect(step.cues.length).toBeGreaterThan(0);
    for (const prerequisite of step.dependsOn ?? []) {
      const position = solution.steps.findIndex((candidate) => candidate.id === prerequisite);
      expect(position).toBeGreaterThanOrEqual(0);
      expect(position).toBeLessThan(index);
    }
    for (const line of step.lines) {
      expect(line).not.toMatch(/undefined|NaN|[А-Яа-яЁё]/);
      expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
    }
    for (const cue of step.cues)
      if (cue.kind === 'angle' && !cue.label) {
        expect(vDot(vSub(cue.toward1, cue.at), vSub(cue.toward2, cue.at))).toEqual(parseExact('0'));
      }
  }
}
function school(kind: (typeof kinds)[number], prepared: SolveInput): Solution {
  const result = solve(kind, { ...prepared, method: 'synthetic' });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw new Error(result.error);
  assertSteps(result.solution);
  return result.solution;
}

describe('school measurements of a right isosceles trapezoid prism', () => {
  it.each(cases)('$label: derives volume and surface from exact selected givens across length scales', (fixture) => {
    for (const factor of ['1/2', '1', '2', '1+√2']) {
      const params = Object.fromEntries(
        Object.entries(fixture.params).map(([key, value]) => [
          key,
          key === 'baseGiven' || key === 'baseAngle' ? value : `(${value})*(${factor})`,
        ]),
      );
      const prepared = input(build(params));
      for (const kind of kinds) {
        const result = school(kind, prepared);
        const coefficient = kind === 'solid-volume' ? fixture.volume : fixture.surface;
        const expected = lengthAnswer(exactValue(parseExact(`(${coefficient})*(${factor})^${kind === 'solid-volume' ? 3 : 2}`)));
        expect(result.answerTex).toBe(`${kind === 'solid-volume' ? 'V' : 'S'} = ${expected}`);
        const coordinate = solve(kind, { ...prepared, method: 'coordinate' });
        expect(coordinate.ok).toBe(true);
        if (coordinate.ok) expect(result.answerTex).toBe(coordinate.solution.answerTex);
        expect(result.warnings).toEqual([]);
        if (kind === 'solid-volume') expect(result.steps.some((step) => step.id === 'trapezoid-base-leg')).toBe(false);
        if (fixture.label === 'height' && kind === 'solid-volume')
          expect(result.steps.some((step) => step.id === 'trapezoid-base-projection')).toBe(false);
      }
    }
  });

  it('keeps the printed numeric substitutions equal across radical common factors', () => {
    for (const angle of ['30', '45', '60'])
      for (const factor of ['1+√2', wideScale]) {
        const prepared = input(build({ baseGiven: 'angle', baseAngle: angle, a: `6*(${factor})`, b: `2*(${factor})`, h: `5*(${factor})` }));
        const result = school('solid-volume', prepared);
        const numeric = result.steps
          .find((step) => step.id === 'trapezoid-base-height')!
          .lines.at(-1)!
          .split('=')
          .slice(-2);
        const left = printedArithmetic(numeric[0]),
          right = printedArithmetic(numeric[1]);
        expect(Math.abs(left - right)).toBeLessThan(1e-9 * Math.max(1, Math.abs(right)));
      }
  });

  it('preserves an arbitrary shared radical scale without requiring its square root to simplify', () => {
    for (const fixture of cases) {
      const params = Object.fromEntries(
        Object.entries(fixture.params).map(([key, value]) => [
          key,
          key === 'baseGiven' || key === 'baseAngle' ? value : `(${value})*(${wideScale})`,
        ]),
      );
      const prepared = input(build(params));
      for (const kind of kinds) {
        const result = school(kind, prepared),
          coordinate = solve(kind, { ...prepared, method: 'coordinate' });
        expect(coordinate.ok).toBe(true);
        if (coordinate.ok) expect(result.answerTex).toBe(coordinate.solution.answerTex);
      }
    }
  });

  it('restores the common symbolic scale and ordinary units only at the presentation boundary', () => {
    const prepared = input(build(cases[1].params));
    for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')])
      for (const kind of kinds) {
        const result = school(kind, { ...prepared, scale });
        const coordinate = solve(kind, { ...prepared, scale, method: 'coordinate' });
        expect(coordinate.ok).toBe(true);
        if (coordinate.ok) expect(result.answerTex).toBe(coordinate.solution.answerTex);
        if (scale.kind === 'symbol') expect(result.answerTex).toContain(kind === 'solid-volume' ? 'a^{3}' : 'a^{2}');
        if (scale.kind === 'unit') expect(result.answerTex).toContain('см');
      }
  });

  it('retains an exact nested measurement root for the leg instead of substituting a decimal', () => {
    const prepared = input(build({ baseGiven: 'height', a: '6', b: '2', k: '1+√2', h: '3' }));
    const legSq = parseExact('7+2√2');
    expect(radSqrt(legSq)).toBeNull();
    const volume = school('solid-volume', prepared);
    expect(volume.answerTex).toBe(`V = ${lengthAnswer(exactValue(parseExact('12+12√2')))}`);
    expect(volume.steps.some((step) => step.id === 'trapezoid-base-leg')).toBe(false);
    const surface = school('solid-surface-area', prepared);
    const leg = surface.steps.find((step) => step.id === 'trapezoid-base-leg')!;
    expect(leg.lines.join(' ')).toContain('\\sqrt{7+2\\sqrt{2}}');
    const coordinate = solve('solid-surface-area', { ...prepared, method: 'coordinate' });
    expect(coordinate.ok).toBe(true);
    if (coordinate.ok) expect(surface.answerTex).toBe(coordinate.solution.answerTex);
  });

  it('collects coincident face areas without assuming all four lateral rectangles are equal', () => {
    for (const params of [
      { baseGiven: 'leg', a: '6', b: '2', l: '6', h: '5' },
      { baseGiven: 'leg', a: '4', b: '2', l: '2', h: '5' },
      { baseGiven: 'leg', a: '8', b: '2', l: '5', h: '5/2' },
    ]) {
      const prepared = input(build(params));
      const result = school('solid-surface-area', prepared),
        coordinate = solve('solid-surface-area', { ...prepared, method: 'coordinate' });
      expect(coordinate.ok).toBe(true);
      if (coordinate.ok) expect(result.answerTex).toBe(coordinate.solution.answerTex);
    }
  });

  it('uses live vertex names and stable identities across reordered and legacy storage', () => {
    for (const legacy of [false, true])
      for (const fixture of cases) {
        const original = build(fixture.params);
        const names = ['P1', 'Q2', 'R3', 'T4', 'U5', 'V6', 'W7', 'X8'];
        let scene: Scene = {
          ...original,
          points: original.points
            .map((point, index) => ({ ...point, id: legacy ? `legacy-${index}` : point.id, name: names[index] }))
            .reverse(),
        };
        for (const name of ['O', 'M', 'H'])
          scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x: '1', y: '2', z: '3' } }).scene;
        scene = { ...scene, points: [...scene.points].reverse() };
        const prepared = input(scene);
        prepared.allPoints = [...prepared.allPoints!].reverse();
        for (const kind of kinds) {
          const result = school(kind, prepared);
          const lines = result.steps.flatMap((step) => step.lines).join(' ');
          expect(lines).toContain('P_{1}Q_{2}');
          expect(lines).toContain('R_{3}T_{4}');
          expect(lines).not.toMatch(/\bAB\b|\bCD\b|\bAD\b/);
          const coordinate = solve(kind, { ...prepared, method: 'coordinate' });
          expect(coordinate.ok).toBe(true);
          if (coordinate.ok) expect(result.answerTex).toBe(coordinate.solution.answerTex);
          for (const step of result.steps)
            for (const cue of step.cues)
              if (cue.kind === 'point' && cue.label && ['O', 'M', 'H'].includes(cue.label)) {
                const authored = prepared.allPoints!.find((point) => point.name === cue.label)!;
                expect(vEq(authored.position, cue.at)).toBe(true);
              }
        }
      }
  });

  it('refuses altered native vertices and extra hull vertices while accepting unrelated auxiliary points', () => {
    const original = build(cases[1].params),
      prepared = input(original);
    for (const vertex of original.points)
      for (const axis of ['x', 'y', 'z'] as const) {
        if (vertex.def.kind !== 'coords') throw new Error('Coordinate fixture required');
        const scene: Scene = {
          ...original,
          points: original.points.map((point) => (point.id === vertex.id ? { ...point, def: { ...vertex.def, [axis]: '99' } } : point)),
        };
        for (const kind of kinds) {
          const result = solve(kind, { ...prepared, scene, method: 'synthetic' });
          expect(result.ok).toBe(false);
        }
      }
    const extra = addPoint(original, { name: 'Z', role: 'vertex', def: { kind: 'coords', x: '20', y: '20', z: '20' } }).scene;
    for (const kind of kinds) expect(solve(kind, { ...prepared, scene: extra, method: 'synthetic' }).ok).toBe(false);
    const aux = addPoint(original, { name: 'Z', role: 'aux', def: { kind: 'coords', x: '20', y: '20', z: '20' } }).scene;
    for (const kind of kinds) expect(school(kind, input(aux)).answerTex).toBe(kind === 'solid-volume' ? 'V = 120' : 'S = 160');
  });

  it('does not inherit a previous school proof auxiliary namespace', () => {
    const prepared = input(build(cases[1].params));
    const before = school('solid-volume', prepared);
    const cube = sceneFromTemplate('cube', { a: '2' });
    if (!cube.ok) throw new Error(cube.error);
    const cubeInput = input(cube.scene);
    const named = (name: string) => cubeInput.allPoints!.find((point) => point.name === name)!;
    expect(
      solve('distance-point-plane', {
        ...cubeInput,
        method: 'synthetic',
        slots: { point: [named('A')], plane: [named('B'), named('D'), named('C1')] },
      }).ok,
    ).toBe(true);
    expect(school('solid-volume', prepared)).toEqual(before);
  });

  it('refuses incorrect targets and missing face certificates without widening generic proof capabilities', () => {
    const prepared = input(build(cases[1].params));
    expect(SCHOOL_PROOF_TEMPLATES).not.toContain('trapezoid-prism');
    for (const kind of kinds)
      for (const target of ['body-1', 'polyhedron-1']) {
        expect(() => trapezoidPrismSchoolSolution(kind, { ...prepared, targets: { [kind]: target } })).toThrow();
        expect(solve(kind, { ...prepared, targets: { [kind]: target }, method: 'synthetic' }).ok).toBe(false);
      }
    for (const kind of kinds) expect(() => trapezoidPrismSchoolSolution(kind, { ...prepared, faces: prepared.faces!.slice(1) })).toThrow();
    expect(solve('segment-length', { ...prepared, method: 'synthetic', slots: { segment: prepared.allPoints!.slice(0, 2) } }).ok).toBe(
      false,
    );
    expect(solve('solid-volume', { ...prepared, method: 'volume' }).ok).toBe(false);
  });

  it('refuses invalid and impossible data instead of measuring an old committed shape', () => {
    const prepared = input(build(cases[1].params));
    const invalid: Record<string, string>[] = [{ a: '2' }, { a: '8', b: '8' }, { l: '3' }, { l: '-5' }, { h: '0' }, { l: 'sqrt(' }];
    for (const patch of invalid) {
      const scene: Scene = {
        ...prepared.scene!,
        template: { ...prepared.scene!.template!, params: { ...prepared.scene!.template!.params, ...patch } },
      };
      for (const kind of kinds) expect(solve(kind, { ...prepared, scene, method: 'synthetic' }).ok).toBe(false);
    }
  });
});
