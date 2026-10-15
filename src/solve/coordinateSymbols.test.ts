import { describe, expect, it } from 'vitest';
import { SYMBOL_SCALE, type MeasureScale } from '../math/dimension';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { parseExact } from '../math/parse';
import { radToNumber } from '../math/rad';
import { planeFromPoints } from '../geometry/section';
import { roundCircleRadiusSteps, roundSectionPlaneStep } from './roundSectionDerivation';
import { solve } from './solvers';
import type { Pt, TaskKind } from './types';

const point = (name: string, x: string, y: string, z: string): Pt => ({
  id: name,
  name,
  position: { x: parseExact(x), y: parseExact(y), z: parseExact(z) },
});

/** Read the emitted integer linear equation independently of the equation formatter. */
function equationAt(tex: string, p: Pt, uppercase: boolean): number {
  const [expression, right] = tex
    .replaceAll(' ', '')
    .replace(/\\dfrac\{(-?\d+)\}\{(\d+)\}/g, (_, numerator, denominator) => String(Number(numerator) / Number(denominator)))
    .replaceAll('\\left', '')
    .replaceAll('\\right', '')
    .replace(/\((-?[\d.]+)\)/g, '$1')
    .replaceAll('+-', '-')
    .split('=');
  const terms = expression.match(/[+-]?[^+-]+/g)!;
  const symbols = uppercase ? ['X', 'Y', 'Z'] : ['x', 'y', 'z'];
  const coordinates = [p.position.x, p.position.y, p.position.z].map(radToNumber);
  return terms.reduce((sum, term) => {
    const variable = term.at(-1)!;
    const axis = symbols.indexOf(variable);
    if (axis < 0) return sum + Number(term);
    const coefficient = term.slice(0, -1);
    return sum + (coefficient === '' || coefficient === '+' ? 1 : coefficient === '-' ? -1 : Number(coefficient)) * coordinates[axis];
  }, -Number(right));
}

describe('structural coordinate symbols', () => {
  it('keeps every rational plane consumer consistent across signs, coefficients and scales', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) throw Error(built.error);
    const faces = computeFigure(built.scene, resolveScene(built.scene)).faces.map((face) => face.positions);
    for (const scale of [undefined, SYMBOL_SCALE, { kind: 'unit', unit: 'cm' } as MeasureScale]) {
      for (const a of ['3/2', '-3/2', '2/3', '-7/4'])
        for (const b of ['1/2', '-2/3']) {
          const plane = [point('x', a, '0', '0'), point('Y', '0', b, '0'), point('Z1', '0', '0', '5/2')];
          for (const reversed of [false, true]) {
            const ordered = reversed ? [...plane].reverse() : plane;
            for (const kind of ['plane-equation', 'distance-point-plane', 'section'] as TaskKind[]) {
              const result = solve(kind, { scale, faces, slots: { plane: ordered, point: [point('M', '0', '0', '0')] } });
              expect(result.ok).toBe(true);
              if (!result.ok) continue;
              const equationSteps = result.solution.steps.filter((step) =>
                ['free-term', 'plane-equation', 'cutting-plane'].includes(step.id),
              );
              const equations = equationSteps.flatMap((step) => step.lines).filter((line) => /^[-\dXYZxyz+ ]+ = 0$/.test(line));
              if (kind === 'plane-equation') equations.push(result.solution.answerTex.split(',\\quad')[0]);
              expect(equations.length).toBeGreaterThan(0);
              for (const equation of equations) {
                for (const p of plane) expect(equationAt(equation, p, scale?.kind === 'symbol')).toBeCloseTo(0, 10);
                expect(equation).toMatch(scale?.kind === 'symbol' ? /[XYZ]/ : /[xyz]/);
                expect(equation).not.toMatch(scale?.kind === 'symbol' ? /[xyz]/ : /[XYZ]/);
              }
              const coordinates = result.solution.steps.find((step) => step.id === 'coords')!.lines;
              expect(coordinates.some((line) => line.startsWith('x'))).toBe(true);
              if (kind === 'distance-point-plane')
                expect(result.solution.steps.find((step) => step.id === 'substitute-distance')!.lines[0]).toContain(
                  scale?.kind === 'symbol' ? 'X_{M}' : 'x_{M}',
                );
            }
          }
        }
    }
  });

  it('uses normalized letters with grouped irrational coefficients without changing point names', () => {
    const plane = [point('x', '0', '0', '1'), point('y', '1', '0', '1+sqrt(2)'), point('z', '0', '1', '2')];
    const result = solve('plane-equation', { scale: SYMBOL_SCALE, slots: { plane } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex.split(',\\quad')[0]).toContain('X');
    expect(result.solution.answerTex.split(',\\quad')[0]).not.toMatch(/[xyz]/);
    expect(result.solution.steps.find((step) => step.id === 'coords')!.lines.map((line) => line[0])).toEqual(['x', 'y', 'z']);
    expect(result.solution.steps.flatMap((step) => step.lines).join(' ')).toContain('\\sqrt');
  });

  it('keeps round axis coordinates and position vectors in the normalized convention', () => {
    const base = point('O', '0', '0', '0').position;
    for (const scale of [undefined, SYMBOL_SCALE]) {
      const axial = roundCircleRadiusSteps(
        { kind: 'cylinder', base, top: point('T', '0', '0', '6').position, radiusSq: parseExact('9') },
        { point: point('P', '0', '0', '2').position, normal: point('N', '0', '0', '1').position },
        point('C', '0', '0', '2').position,
        'x',
        parseExact('9'),
        scale,
      )!;
      const axisStep = axial.find((step) => step.id === 'body-section-axis-intersection')!;
      expect(axisStep.lines[0]).toContain(scale ? 'Z_{b}' : 'z_{b}');
      expect(axisStep.lines[0]).toContain(scale ? 'Z_{f}' : 'z_{f}');
      expect(axisStep.lines.at(-1)).toMatch(/^x/);
      const center = point('C', '1', '2', '3').position;
      const rotated = roundCircleRadiusSteps(
        { kind: 'cylinder', base, top: point('T', '2', '4', '6').position, radiusSq: parseExact('9') },
        { point: center, normal: center },
        center,
        'x',
        parseExact('9'),
        scale,
      )!;
      expect(rotated.flatMap((step) => step.lines)).toContain(
        scale ? '\\vec X=\\vec b+t(\\vec f-\\vec b)' : '\\vec x=\\vec b+t(\\vec f-\\vec b)',
      );
    }
  });

  it('uses the same symbols in round coordinate planes, including coefficient-adjacent variables', () => {
    const planes = [
      [point('P', '3/2', '0', '0'), point('Q', '0', '1/2', '0'), point('R', '0', '0', '-2/3')],
      [point('P', '0', '0', '3/2'), point('Q', '1', '0', '3/2'), point('R', '0', '1', '3/2')],
    ];
    for (const selected of planes) {
      const plane = planeFromPoints(selected[0].position, selected[1].position, selected[2].position)!;
      const step = roundSectionPlaneStep(plane, selected, SYMBOL_SCALE);
      const equation = step.lines.at(-1)!.replace('\\alpha:\\quad ', '');
      expect(equation).not.toMatch(/[xyz]/);
      for (const p of selected) expect(equationAt(equation, p, true), equation).toBeCloseTo(0, 10);
    }
  });
});
