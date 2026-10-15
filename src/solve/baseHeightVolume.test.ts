import { describe, expect, it } from 'vitest';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { getTemplate } from '../model/templates';
import { solve } from './solvers';
import type { SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';

/**
 * The volume of a prism on a triangle and of a pyramid on a triangle or on a parallelogram is
 * the base area times the height (or a third of it), both from the template givens. It is
 * swept over every way a base is given (two sides and an angle, three sides, two sides and a
 * diagonal), every way the apex is given (a height, or a lateral edge with the foot it projects
 * to) and every foot the template offers, against the answer of the coordinate method: where the
 * geometric solution answers it agrees, and where it cannot derive the foot it says so.
 */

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

describe('the volume of a prism or a pyramid on a general base, from the base area and the height', () => {
  for (const [templateId, bases] of Object.entries(BASES)) {
    it(templateId, () => {
      const footParam = getTemplate(templateId)!.params.find((param) => param.key === 'foot');
      const feet = footParam?.kind === 'choice' ? footParam.options.map((option) => option.value) : [];
      expect(feet.length).toBeGreaterThan(3);
      let answered = 0,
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
            if (!reference.ok) continue;
            const result = solve('solid-volume', { ...input, method: 'synthetic' });
            if (!result.ok) {
              expect(result.error.length, label).toBeGreaterThan(20);
              expect(result.error, label).not.toMatch(/не знает свойств|за \d+ шаг/);
              refused += 1;
              continue;
            }
            answered += 1;
            expect(result.solution.answerTex, label).toBe(reference.solution.answerTex);
            expect(result.solution.steps.at(-1)!.title, label).toMatch(/^Объём (призмы|пирамиды|тетраэдра) /);
            expect(
              result.solution.steps.every((step) => step.cues.length > 0 && step.lines.length > 0),
              label,
            ).toBe(true);
            expect(result.solution.steps.flatMap((step) => step.lines).join(' '), label).not.toMatch(/\\vec|\\overrightarrow/);
          }
      expect(answered, `${templateId}: answered ${answered}, refused ${refused}`).toBeGreaterThan(10);
    });
  }
});
