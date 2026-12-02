import { afterEach, describe, expect, it } from 'vitest';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { replay } from '../claim/replay';
import { translatedChordReading } from '../claim/translatedChordReading';
import type { LineRef } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { solve } from '../solvers';
import { prepareSectionSource } from './prepare';
import { SECTION_RULES } from './registry';
import { translatedChordBoundary } from './translatedChordBoundary';

const axes: readonly (readonly LineRef[])[] = [
  [
    ['A', 'A1'],
    ['B', 'B1'],
    ['D', 'D1'],
  ],
  [
    ['A', 'B'],
    ['D', 'C'],
    ['A1', 'B1'],
  ],
  [
    ['A', 'D'],
    ['B', 'C'],
    ['A1', 'D1'],
  ],
];
function input(edges: readonly LineRef[], heights: readonly (number | string)[], reverse: boolean) {
  let scene = templateScene('box', { a: '7', b: '10', c: '12' });
  const names = ['U', 'V', 'W'];
  for (const [at, edge] of edges.entries()) {
    const [a, b] = reverse ? [edge[1], edge[0]] : edge;
    const measure = heights[at];
    if (typeof measure === 'string') {
      const t = reverse ? `1-(${measure})` : measure;
      scene = addPoint(scene, { name: names[at], role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
      continue;
    }
    const h = reverse ? 12 - measure : measure;
    scene = addPoint(scene, { name: names[at], role: 'aux', def: { kind: 'ratio', a, b, m: String(h), n: String(12 - h) } }).scene;
  }
  return { ...assembleSolveInput({ scene, taskKind: 'construct-section', slots: { plane: ['W', 'U', 'V'] } }), method: 'traces' as const };
}

describe('opposite-face section traces through three edge points', () => {
  const originalLocale = appLocale();
  afterEach(() => setAppLocale(originalLocale));
  it('selects the two interior intercepts under axis permutations, reflections and reversed authored edges', () => {
    for (const edges of axes)
      for (const reverse of [true, false])
        for (const [heights, pentagon] of [
          [[3, 9, 8], true],
          [[9, 3, 4], true],
          [[4, 6, 7], false],
          [[4, 6, 10], false],
          [[5, 5, 8], false],
        ] as const) {
          const source = prepareSectionSource(input(edges, heights, reverse), 'section');
          if (source.status !== 'ready') throw Error(source.status);
          const plan = translatedChordBoundary(source, source.inventory);
          expect(!!plan).toBe(pentagon);
          if (!plan) continue;
          expect(plan.cycle).toHaveLength(5);
          expect(plan.goalCorners).toHaveLength(2);
          expect(plan.traceEvents.filter((e) => e.kind === 'parallel')).toHaveLength(2);
          expect(Object.values(plan.auxiliaries).map((p) => p.definition.kind)).toEqual(['parallel-intersection', 'parallel-intersection']);
        }
  });
  it('groups an irrational height when it is subtracted on the two faces', () => {
    const school = solve('construct-section', input(axes[0], ['sqrt(2)-1', 9, 10], false));
    if (!school.ok) throw Error(school.error);
    const cuts = school.solution.steps.slice(0, 2);
    expect(cuts.flatMap((step) => step.lines).filter((row) => row.includes('=1:'))).toHaveLength(1);
    for (const cut of cuts) {
      const formula = cut.lines.at(-1);
      expect(formula).toContain('-\\left(\\sqrt{2}-1\\right)');
    }
  });
  it.each(['ru', 'en'] as const)('publishes the construction and the two interior positions in %s', (locale) => {
    setAppLocale(locale);
    const school = solve('construct-section', input(axes[0], [3, 9, 8], true));
    if (!school.ok || school.diagnostics?.kind !== 'semantic-proof' || !school.diagnostics.snapshot)
      throw Error('Expected a checked construction');
    const { proof, snapshot } = school.diagnostics;
    const intercepts = proof.applications.filter((app) => app.rule === 'section.translated-chord-intercept');
    expect(intercepts).toHaveLength(2);
    expect(proof.applications.filter((app) => app.rule === 'construction.parallel-intersection')).toHaveLength(2);
    expect(school.diagnostics.derivation?.gaps).toEqual([]);
    const { steps } = school.solution;
    expect(steps).toHaveLength(3);
    const cuts = steps.slice(0, 2);
    for (const step of cuts) {
      expect(step.lines.some((line) => line.includes('\\parallel'))).toBe(true);
      expect(step.note).toContain(locale === 'ru' ? 'внутри' : 'inside');
    }
    const fullReason = locale === 'ru' ? 'Следы на противоположных гранях параллельны' : 'Opposite faces have parallel traces';
    const sameReason = locale === 'ru' ? 'Аналогично сравним подъёмы' : 'As before, compare the rises';
    expect(cuts[0].note).toContain(fullReason);
    expect(cuts[1].note).toContain(sameReason);
    expect(cuts[1].note).not.toContain(fullReason);
    expect(cuts.map((cut) => cut.note).join(' ')).not.toMatch(/За единицу|as the unit/);
    const { names, semanticExplanation } = school.diagnostics;
    const { nodes } = semanticExplanation!;
    const node = nodes.find((item) => item.id === cuts[1].id)!;
    const facts = new Map(nodes.flatMap((item) => item.inferences.map((inference) => [inference.owner, inference] as const)));
    const name = (ids: readonly string[]) => ids.map((id) => names![id]).join('');
    const isolated = translatedChordReading(node, [node], facts, proof.root, { plain: name, line: name });
    expect(isolated?.note).toContain(fullReason);
    expect(isolated?.lines.some((row) => row.includes('=12:'))).toBe(true);
    expect(cuts.flatMap(({ lines }) => lines).filter((line) => line.includes('=12:'))).toHaveLength(1);
    const equations = cuts.flatMap((step) => step.lines).join(' ');
    expect(equations).toContain('\\dfrac{DW-AU}{A_{1}D_{1}}=\\dfrac{BB_{1}-BV}{B_{1}P_{2}}');
    expect(equations).toContain('\\dfrac{BV-AU}{A_{1}B_{1}}=\\dfrac{DD_{1}-DW}{D_{1}P_{1}}');
    expect(equations).toContain('\\dfrac{12-9}{8-3}=\\dfrac{3}{5}');
    expect(equations).toContain('\\dfrac{12-8}{9-3}=\\dfrac{2}{3}');
    for (const intercept of intercepts) {
      const remaining = proof.applications.filter((app) => app !== intercept);
      const replayed = replay(
        snapshot!,
        { root: proof.root, applications: remaining.map((app) => app.id) },
        Object.fromEntries(remaining.map((app) => [app.id, app])),
        SECTION_RULES,
        undefined,
        SECTION_AUTHORITY,
        { context: proof.context },
      );
      expect(replayed.ok).toBe(false);
    }
  });
});
