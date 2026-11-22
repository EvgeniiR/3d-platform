import { expect, it } from 'vitest';
import { SYMBOL_SCALE } from '../math/dimension';
import { addPoint } from '../model/sceneObjects';
import { SECTION_AREA_KEY, SECTION_AREA_MODE } from '../model/squarePyramidSectionGiven';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { checkedFigureSource } from './rules/figureSources';
import { solve } from './solvers';

it('derives the height from the stated area before using the apex to find the exact FIPI edge ratio', () => {
  const built = templateScene('pyramid', {
    n: '4',
    a: '1',
    h: '999',
    heightMode: SECTION_AREA_MODE,
    [SECTION_AREA_KEY]: 'sqrt(2)/3',
  });
  const centered = addPoint(built, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } }).scene;
  const scene = addPoint(centered, { name: 'K', role: 'aux', def: { kind: 'foot-line', point: 'M', a: 'S', b: 'C' } }).scene;
  const input = assembleSolveInput({
    scene,
    slots: { from: ['S'], to: ['C'], plane: ['B', 'K', 'D'] },
  });
  expect(checkedFigureSource(scene)).toBeNull();
  const result = solve('segment-plane-ratio', { ...input, method: 'coordinate', scale: SYMBOL_SCALE });
  if (!result.ok) throw new Error(result.error);
  const { answerTex, steps } = result.solution;
  expect(answerTex).toMatch(/8\s*:\s*1/);
  const section = steps.findIndex((step) => step.id === 'template-perpendicular-section-area');
  const height = steps.findIndex((step) => step.id === 'template-given-height');
  const apex = steps.findIndex((step) => step.id === 'coordinate-height');
  expect(section).toBeGreaterThanOrEqual(0);
  expect(height).toBeGreaterThan(section);
  expect(apex).toBeGreaterThan(height);
  expect(steps[section].lines.join(' ')).toContain('T_0=\\dfrac{T}{a^2}=\\dfrac{\\sqrt{2}}{3}');
  expect(steps[height].lines.at(-1)).toContain('=2');
  expect(steps.flatMap((step) => step.lines).join(' ')).not.toMatch(/999|undefined/);
});
