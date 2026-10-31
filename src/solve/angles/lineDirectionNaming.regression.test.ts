import { afterEach, describe, expect, it } from 'vitest';
import { localesFor } from '../../test/deep.testSupport';
import { setAppLocale } from '../../i18n/locale';
import { RAD_ZERO } from '../../math/rad';
import { vDot, vEq, vSub } from '../../math/vec3';
import { yieldSweep } from '../../test/sweep';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

const edges = [
  ['A', 'B'],
  ['B', 'C'],
  ['C', 'D'],
  ['D', 'A'],
  ['A1', 'B1'],
  ['B1', 'C1'],
  ['C1', 'D1'],
  ['D1', 'A1'],
  ['A', 'A1'],
  ['B', 'B1'],
  ['C', 'C1'],
  ['D', 'D1'],
] as const;

afterEach(() => setAppLocale('ru'));

describe('direct native edge-angle explanations', () => {
  it.each([
    ['cube', false],
    ['cube', true],
    ['box', false],
    ['box', true],
  ] as const)(
    'keeps every adjacent edge pair on its actual carriers for %s, renamed=%s',
    async (kind, renamed) => {
      const scene = kind === 'cube' ? templateScene('cube', { a: 'sqrt(2)' }) : templateScene('box', { a: '2', b: '3', c: 'sqrt(5)' });
      if (renamed) {
        scene.points.forEach((point, index) => {
          point.name = `T${index + 1}`;
        });
        scene.points.reverse();
      }
      let pairs = 0;
      for (let i = 0; i < edges.length; i++)
        for (const second of edges.slice(i + 1)) {
          const first = edges[i];
          if (!first.some((id) => second.some((other) => other === id))) continue;
          pairs++;
          // Rotate all eight endpoint/line orders over the complete corner grid.
          const order = (pairs - 1) % 8;
          // The default tier renders the first pair in both languages and each other pair in one (`localesFor`).
          for (const locale of localesFor(pairs - 1)) {
            await yieldSweep();
            setAppLocale(locale);
            const one = order & 1 ? [...first].reverse() : [...first];
            const two = order & 2 ? [...second].reverse() : [...second];
            const input = assembleSolveInput({
              scene,
              taskKind: 'angle-lines',
              slots: order & 4 ? { l1: two, l2: one } : { l1: one, l2: two },
            });
            const [a, b] = input.slots.l1;
            const [c, d] = input.slots.l2;
            // Independent exact vectors establish the expected angle for every physical cube corner.
            expect(vDot(vSub(b.position, a.position), vSub(d.position, c.position))).toEqual(RAD_ZERO);
            const found = solve('angle-lines', { ...input, method: 'synthetic' });
            if (!found.ok) throw new Error(found.error);
            expect(found.solution.answerTex).toContain('90');
            expect(found.solution.steps).toHaveLength(1);
            const step = found.solution.steps[0];
            expect(step.lines.some((line) => line.includes('=90^\\circ'))).toBe(true);
            expect(step.lines).not.toContainEqual(expect.stringContaining('\\theta'));
            const wanted = [a, b, c, d];
            for (const cue of step.cues) {
              if (cue.kind === 'point') expect(wanted.some((point) => vEq(point.position, cue.at))).toBe(true);
              if (cue.kind === 'segment') {
                expect(wanted.some((point) => vEq(point.position, cue.from))).toBe(true);
                expect(wanted.some((point) => vEq(point.position, cue.to))).toBe(true);
              }
            }
          }
        }
      expect(pairs).toBe(24);
    },
    60000,
  );
});
