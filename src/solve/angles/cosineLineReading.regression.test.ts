import { afterEach, describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { auditPublishedSolution, checkPrintedProof } from '../claim/presentationFinalize';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import { cosineLineReading } from '../templates/cosineCalculation';
import { NOTE_BUDGET } from '../types';
import { ANGLE_RULES } from './registry';
import { renderAngleSolution } from './templates';

afterEach(() => setAppLocale('ru'));

describe('one computed acute angle read on parallel carriers', () => {
  it.each([
    ['2', '3', '4/25', false],
    ['4', '2', '4/17', true],
    ['2', '1000', '1/250004', false],
  ] as const)(
    'keeps the ordinary carrier proof within four paragraphs for side %s and height %s',
    (side, height, squaredCosine, renamed) => {
      const scene = templateScene('prism', { n: '6', a: side, h: height });
      if (renamed)
        scene.points.forEach((point, at) => {
          point.name = `Point${at}`;
        });
      const input = {
        ...assembleSolveInput({ scene, taskKind: 'angle-lines', slots: { l1: ['A', 'B'], l2: ['D', 'A1'] } }),
        method: 'synthetic' as const,
      };
      const solved = solve('angle-lines', input);
      expect(solved.ok).toBe(true);
      if (!solved.ok) throw Error(solved.error);
      const diagnostics = solved.diagnostics;
      if (diagnostics?.kind !== 'semantic-proof' || !diagnostics.snapshot)
        throw Error('The ordinary carrier needs its retained checked proof');
      const { proof, snapshot } = diagnostics;
      const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
      if (root.kind !== 'angle' || root.target.kind !== 'lines') throw Error('Missing actual line-angle goal');
      expect(radEq(root.value.cosSquared, parseExact(squaredCosine))).toBe(true);
      expect(solved.solution.steps.length).toBeLessThanOrEqual(4);
      expect(auditPublishedSolution(solved.solution, diagnostics).gaps).toEqual([]);
      const store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
      expect(
        replay(
          snapshot,
          { root: proof.root, applications: proof.applications.map((app) => app.id) },
          store,
          ANGLE_RULES,
          undefined,
          FIGURE_AUTHORITY,
          { context: proof.context },
        ).ok,
      ).toBe(true);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const rendered = renderAngleSolution(snapshot, proof, ANGLE_RULES, { kind: 'angle-lines', target: root.target });
        expect(rendered.solution.steps.length).toBeLessThanOrEqual(4);
        expect(checkPrintedProof(proof, rendered, snapshot).gaps).toEqual([]);
        expect(new Set(rendered.plan.blocks.flatMap((block) => block.applications))).toEqual(new Set(proof.applications));
        const terminal = rendered.plan.blocks.find((block) => cosineLineReading(proof, block.applications));
        expect(terminal).toBeDefined();
        for (const [at, step] of rendered.solution.steps.entries()) {
          const physicalRows = step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
          expect(physicalRows).toBeLessThanOrEqual(9);
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
          const pair = cosineLineReading(proof, rendered.plan.blocks[at].applications);
          if (pair) {
            expect(physicalRows).toBeLessThanOrEqual(pair.rows);
            expect(step.lines.some((line) => line.includes('\\varphi=\\theta='))).toBe(true);
            expect(step.lines.some((line) => line.includes('|\\cos\\theta|'))).toBe(false);
          }
        }
      }
    },
  );
});
