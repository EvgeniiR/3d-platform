/** The native square-diagonal argument is invariant under every cube isometry and input orientation. */
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { BOX_VERTEX_BITS } from '../planning/pointPlaneRecipes';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { yieldSweep } from '../../test/sweep';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;
afterEach(() => setAppLocale('ru'));
it('replays all cube axis permutations, reflections, reversed carriers and plane orders', async () => {
  const vertices = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];
  const { input } = reviewedTraceInput('cube-line-plane');
  for (const axes of [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ])
    for (let mask = 0; mask < 8; mask++) {
      const map = (id: string) => {
        const bits = BOX_VERTEX_BITS[vertices.indexOf(id)];
        return vertices[BOX_VERTEX_BITS.findIndex((other) => other.every((v, i) => v === (bits[axes[i]] ^ ((mask >> i) & 1))))];
      };
      const scene = structuredClone(input.scene!);
      scene.points.forEach((p, i) => {
        p.name = `P${i + 1}`;
      });
      const line = ['A', 'A1'].map(map),
        plane = ['B', 'D', 'C1'].map(map);
      if (mask % 2) line.reverse();
      if (mask % 3) plane.reverse();
      const changed = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line, plane } });
      const result = solve('angle-line-plane', { ...changed, method: 'synthetic' });
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(`No checked angle for ${axes}/${mask}`);
      const p = result.diagnostics.proof,
        root = p.applications.find((a) => a.id === p.root.app)!;
      expect(root.rule).toBe('angle.line-plane-section');
      const value = root.outputs[p.root.output];
      expect(value.kind === 'angle' && radEq(value.value.cosSquared, parseExact('2/3'))).toBe(true);
      expect(p.applications.some((a) => a.outputs.some((c) => c.kind === 'foot-plane'))).toBe(false);
      await yieldSweep();
    }
}, 120000);
it('restores positive scales and both locales with the entire right triangle and both carriers', () => {
  for (const locale of localesFor(localeTurn++))
    for (const a of ['1/3', '7', 'sqrt(2)']) {
      setAppLocale(locale);
      const { input } = reviewedTraceInput('cube-line-plane', (task) => {
        task.template.params.a = a;
      });
      const r = solve('angle-line-plane', { ...input, method: 'synthetic' });
      if (!r.ok || r.diagnostics?.kind !== 'semantic-proof') throw Error('Missing scaled angle');
      const p = r.diagnostics.proof,
        app = p.applications.find((a) => a.rule === 'angle.line-plane-section')!;
      if (app.binding.kind !== 'angle.line-plane-section') throw Error('Missing section');
      const b = app.binding,
        last = r.solution.steps.at(-1)!;
      expect(last.cues.filter((c) => c.kind === 'segment').length).toBeGreaterThanOrEqual(3);
      expect(last.cues.some((c) => c.kind === 'angle')).toBe(true);
      expect([b.at, b.far, b.along].every((id) => Object.keys(p.points).includes(id))).toBe(true);
      if (locale === 'en') expect(r.solution.steps.every((s) => !/[А-Яа-я]/.test(s.title + s.note))).toBe(true);
    }
  setAppLocale('ru');
});
