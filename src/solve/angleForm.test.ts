/*
 * The form of an angle answer is a property of the exact value, not of the method (see
 * `preferredAngle`): a task prints one answer whichever method solved it, and an answer written
 * with arctg is argued through the tangent in the step that closes the solution.
 */
import { describe, expect, it } from 'vitest';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { librarySolutions } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import type { Solution, TaskKind, SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';

const TANGENT_LINE = /\\operatorname\{tg\}\\varphi=/;
const ARCTG = '\\operatorname{arctg}';

function tangentIsStated(solution: Solution): boolean {
  return solution.steps.slice(-2).some((step) => step.lines.some((line) => TANGENT_LINE.test(line)));
}

function figureInput(template: string, params: Record<string, string>, slots: Record<string, string[]>): SolveInput {
  const built = sceneFromTemplate(template, params);
  if (!built.ok) throw Error(built.error);
  return assembleSolveInput({ scene: built.scene, slots });
}

describe('angle answers in the form a teacher writes', () => {
  it('states the tangent in the closing steps of every library solution whose answer is an arctg', () => {
    let seen = 0;
    for (const { task, method, solution } of librarySolutions()) {
      if (!solution.answerTex.includes(ARCTG)) continue;
      seen += 1;
      expect(tangentIsStated(solution), `${task.id} / ${method}`).toBe(true);
    }
    expect(seen).toBeGreaterThan(0);
  }, 120000);

  it('gives the same answer by both methods over lines and planes of a cube and a box', () => {
    const vertices = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
    const pairs = vertices.flatMap((first, i) => vertices.slice(i + 1).map((second) => [first, second]));
    const planes = [
      ['A', 'B', 'C'],
      ['A', 'B1', 'D'],
      ['B', 'D', 'C1'],
      ['A', 'C', 'D1'],
    ];
    const figures: [string, Record<string, string>][] = [
      ['cube', { a: '4' }],
      ['box', { a: '3', b: '4', c: '12' }],
    ];
    const cases: { kind: TaskKind; slots: Record<string, string[]> }[] = [];
    pairs.forEach((line, i) =>
      planes.forEach((plane, j) => {
        if ((i + j) % 4 === 0) cases.push({ kind: 'angle-line-plane', slots: { line, plane } });
      }),
    );
    pairs.forEach((first, i) =>
      pairs.slice(i + 1).forEach((second, j) => {
        if ((i * 7 + j) % 23 === 0) cases.push({ kind: 'angle-lines', slots: { l1: first, l2: second } });
      }),
    );
    planes.forEach((first, i) =>
      planes.slice(i + 1).forEach((second) => cases.push({ kind: 'angle-planes', slots: { plane1: first, plane2: second } })),
    );
    expect(cases.length).toBeLessThanOrEqual(120);

    let compared = 0,
      tangents = 0;
    for (const [template, params] of figures)
      for (const { kind, slots } of cases) {
        const input = figureInput(template, params, slots);
        const coordinate = solve(kind, { ...input, method: 'coordinate' });
        const synthetic = solve(kind, { ...input, method: 'synthetic' });
        if (!coordinate.ok || !synthetic.ok) continue;
        const label = `${template} ${kind} ${JSON.stringify(slots)}`;
        compared += 1;
        expect(synthetic.solution.answerTex, label).toBe(coordinate.solution.answerTex);
        if (coordinate.solution.answerTex.includes(ARCTG)) {
          tangents += 1;
          expect(tangentIsStated(coordinate.solution), `${label} / coordinate`).toBe(true);
          expect(tangentIsStated(synthetic.solution), `${label} / synthetic`).toBe(true);
        }
      }
    expect(compared).toBeGreaterThan(40);
    expect(tangents).toBeGreaterThan(5);
  }, 240000);

  /*
   * The geometric method reads the tangent from the two legs of the right triangle (BH : AH) when that
   * prints no more steps than the sine route plus its bridge to the tangent: no length of the
   * slanted line itself is derived. The step bounds are those of the sine route.
   */
  it('reads the tangent from the legs in the geometric method of the four arctg task-book answers', () => {
    const bounds: Record<string, number> = {
      'school-box-oblique-plane': 7,
      'school-box-midpoint-inclination': 6,
      'school-prism3-quarter-edge': 5,
      'school-prism6-ratio-diagonal': 7,
    };
    const synthetic = librarySolutions(new Set(Object.keys(bounds))).filter(({ method }) => method === 'synthetic');
    expect(synthetic.map(({ task }) => task.id).sort()).toEqual(Object.keys(bounds).sort());
    for (const { task, solution } of synthetic) {
      expect(solution.answerTex, task.id).toContain(ARCTG);
      expect(
        solution.steps.at(-1)!.lines.some((line) => line.includes('\\operatorname{tg}\\varphi=\\dfrac{')),
        task.id,
      ).toBe(true);
      expect(solution.steps.length, task.id).toBeLessThanOrEqual(bounds[task.id]);
      // The legs, not the hypotenuse: no Pythagorean length of the line itself is derived.
      expect(
        solution.steps.some((step) => step.lines.some((line) => /\\sin\\varphi/.test(line))),
        task.id,
      ).toBe(false);
    }
  }, 120000);
});
