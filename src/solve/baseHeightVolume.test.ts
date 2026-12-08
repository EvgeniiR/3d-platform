import { radToTex } from '../math/format';
import { radAbs, radMulRat } from '../math/rad';
import { rat } from '../math/rational';
import { vCross, vDot, vSub } from '../math/vec3';
import { describe, expect, it } from 'vitest';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { getTemplate } from '../model/templates';
import { solve } from './solvers';
import type { SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';

/** Exact base-height volume witnesses over the template's base modes and apex feet.
 * The coordinate hull measurement agrees with an independent triangular/parallelogram base determinant;
 * the geometric volume argument either proves the same value or refuses explicitly. */

const BASES: Record<string, Record<string, string>[]> = {
  'general-prism': [
    { baseMode: 'sas', a: '4', b: '3', angle: '60' },
    { baseMode: 'sas', a: '5', b: '2', angle: '120' },
    { baseMode: 'sss', a: '4', b: '3', c: '5' },
  ],
  'general-triangular-pyramid': [
    { baseMode: 'sas', a: '4', b: '3', angle: '90' },
    { baseMode: 'sas', a: '6', b: '5', angle: '30' },
    { baseMode: 'sss', a: '4', b: '3', c: '5' },
  ],
  'parallelogram-pyramid': [
    { baseMode: 'sas', a: '4', b: '3', angle: '60' },
    { baseMode: 'sas', a: '2', b: '5', angle: '150' },
    { baseMode: 'diagonal', a: '4', b: '3', baseDiagonal: '√37' },
  ],
};

function inputOf(templateId: string, params: Record<string, string>): SolveInput {
  const built = sceneFromTemplate(templateId, params);
  if (!built.ok) throw new Error(`${templateId} ${JSON.stringify(params)}: ${built.error}`);
  return assembleSolveInput({ scene: built.scene, slots: {} });
}

describe('exact general-base volumes by the coordinate and the geometric argument', () => {
  it.each(['general-triangular-pyramid', 'general-tetrahedron'])(
    'uses the original volume to establish the missing right-pyramid dimension for %s',
    (id) => {
      const dimensions = { a: '3', b: '4', h: '5', angle: '90', foot: 'A' };
      const measure = (params: Record<string, string>) => {
        const outcome = solve('solid-volume', { ...inputOf(id, params), method: 'coordinate' });
        if (!outcome.ok) throw Error(outcome.error);
        expect(outcome.solution.answerTex).toBe('V = 10');
        return outcome.solution.steps;
      };
      const direct = measure(dimensions);
      expect(direct.map((step) => step.id)).toEqual(['polyhedron-base-area', 'polyhedron-volume']);
      expect(direct[0].lines).toContain('S_{ABC}=\\dfrac{AB\\cdot AC}{2}=\\dfrac{3\\cdot 4}{2}=6');
      expect(direct[0].lines.join(' ')).not.toContain('\\times');
      expect(direct[0].cues.filter((cue) => cue.kind === 'vector')).toHaveLength(2);
      for (const [unknown, symbol, value] of [
        ['a', '\\ell', '3'],
        ['b', 'b', '4'],
        ['h', 'h', '5'],
      ]) {
        const steps = measure({ ...dimensions, [unknown]: 'invalid inactive dimension', volumeUnknown: unknown, volume: '10' });
        const inverse = steps.findIndex((step) => step.id === 'template-inverse-volume');
        const base = steps.findIndex((step) => step.id === 'coordinate-base');
        expect(inverse, unknown).toBeGreaterThanOrEqual(0);
        expect(inverse, unknown).toBeLessThan(base);
        const substitution = steps[inverse].lines.at(-1);
        expect(substitution).toContain(`${symbol}=10 : `);
        expect(substitution?.endsWith(`=${value}`)).toBe(true);
      }
    },
  );

  it.each([
    [{ baseGiven: 'leg', l: '13' }, '12', '90', '630'],
    [{ baseGiven: 'angle', baseAngle: '45' }, '5', '\\dfrac{75}{2}', '\\dfrac{525}{2}'],
  ])('finds the common ordinate of a trapezoid given %j', (given, ordinate, area, volume) => {
    const input = inputOf('trapezoid-prism', { ...given, a: '25/2', b: '5/2', h: '7' });
    const result = solve('solid-volume', { ...input, method: 'coordinate' });
    if (!result.ok) throw Error(result.error);
    expect(result.solution.answerTex.split(' \\approx ')[0]).toBe(`V = ${volume}`);
    const [height, base] = result.solution.steps;
    expect(height.id).toBe('coordinate-trapezoid-height');
    expect(height.lines).toContain('x_{D}=t=\\dfrac{AB-CD}{2}=\\dfrac{\\dfrac{25}{2}-\\dfrac{5}{2}}{2}=5');
    expect(height.lines.some((line) => line.endsWith(`=${ordinate}`))).toBe(true);
    expect(base.lines.at(-1)).toMatch(`=${area}`);
  });

  for (const [templateId, bases] of Object.entries(BASES)) {
    it(templateId, () => {
      const footParam = getTemplate(templateId)!.params.find((param) => param.key === 'foot');
      const feet = footParam?.kind === 'choice' ? footParam.options.map((option) => option.value) : [];
      expect(feet.length).toBeGreaterThan(3);
      let answered = 0,
        proved = 0,
        refused = 0;
      for (const base of bases)
        for (const foot of feet)
          for (const vertical of [
            { verticalMode: 'height', h: '4' },
            { verticalMode: 'lateral-edge', l: '13' },
          ] as Record<string, string>[]) {
            const params: Record<string, string> = { ...base, ...vertical, foot };
            const label = `${templateId} ${JSON.stringify(params)}`;
            let input: SolveInput;
            try {
              input = inputOf(templateId, params);
            } catch {
              continue;
            }
            const reference = solve('solid-volume', { ...input, method: 'coordinate' });
            expect(reference.ok, reference.ok ? label : `${label}: ${reference.error}`).toBe(true);
            if (!reference.ok) throw new Error(reference.error);
            const points = new Map(input.allPoints!.map((point) => [point.id, point.position]));
            const A = points.get('A')!,
              B = points.get('B')!,
              C = points.get('C')!;
            const apex = points.get(templateId === 'general-prism' ? 'A1' : 'S')!;
            const triple = radAbs(vDot(vCross(vSub(B, A), vSub(C, A)), vSub(apex, A)));
            const expected = radMulRat(triple, rat(1, templateId === 'general-prism' ? 2 : templateId === 'parallelogram-pyramid' ? 3 : 6));
            expect(reference.solution.answerTex.split(' \\approx ')[0], label).toBe(`V = ${radToTex(expected)}`);
            answered += 1;
            const result = solve('solid-volume', { ...input, method: 'synthetic' });
            if (result.ok) {
              // A proved geometric value is the independent determinant value, never merely a plausible one.
              expect(result.solution.answerTex.split(' \\approx ')[0], label).toBe(`V = ${radToTex(expected)}`);
              proved += 1;
            } else {
              expect(result.error.length, label).toBeGreaterThan(20);
              expect(result.error, label).not.toMatch(/не знает свойств|за \d+ шаг/);
              refused += 1;
            }
          }
      expect(proved + refused).toBe(answered);
      expect(answered, `${templateId}: answered ${answered}, refused ${refused}`).toBeGreaterThan(10);
    });
  }
});
