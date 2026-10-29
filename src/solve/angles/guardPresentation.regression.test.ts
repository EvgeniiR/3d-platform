import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { world } from '../worlds.testSupport';
import { ANGLE_RULES } from './registry';
import { solveAngle } from './solve';

afterEach(() => setAppLocale('ru'));

it.each(['ru', 'en'] as const)('keeps noncollinearity with its consuming midline theorem in %s', (locale) => {
  setAppLocale(locale);
  for (const cube of [false, true]) {
    const w = cube
      ? world('cube', { a: '10/3' }, [{ name: 'M', a: 'B', b: 'B1' }])
      : world('tetrahedron', { a: '5' }, [{ name: 'K', a: 'B', b: 'C' }]);
    const point = (name: string) => w.points.find((p) => p.name === name)!;
    const result = solveAngle(
      'angle-lines',
      {
        ...w.input,
        method: 'synthetic',
        slots: { l1: (cube ? ['A', 'M'] : ['A', 'K']).map(point), l2: (cube ? ['B1', 'C'] : ['D', 'C']).map(point) },
      },
      { rules: ANGLE_RULES },
    );
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    const root = result.proof.applications.find((app) => app.id === result.proof.root.app)!.outputs[result.proof.root.output];
    expect(root.kind === 'angle' && radEq(root.value.cosSquared, parseExact(cube ? '1/10' : '1/12'))).toBe(true);
    const guards = result.proof.applications.filter((app) => app.rule === 'section.noncollinear');
    expect(guards.length).toBeGreaterThan(0);
    for (const guard of guards) {
      const owner = result.renderPlan.blocks.find((block) => block.applications.some((app) => app.id === guard.id))!;
      expect(owner.applications.some((app) => app.rule === 'section.thales-converse')).toBe(true);
    }
    for (const step of result.solution.steps) {
      expect(step.lines.length).toBeGreaterThan(0);
      expect(step.cues.length).toBeGreaterThan(0);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect([step.title, step.note].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    }
  }
});
