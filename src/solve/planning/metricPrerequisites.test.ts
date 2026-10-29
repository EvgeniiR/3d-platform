import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { auxiliaryId, canonicalLine } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { preparePointLine } from '../pointLine/prepare';
import { solvePreparedPointLine } from '../pointLine/solve';
import { withPointLineSchemes } from '../pointLine/goals';
import { withTechniques } from './techniques/registry';
import { nativeMetricPrerequisites } from './metricPrerequisites';

it('keeps a right-triangle altitude as an open alternative with its ordered original hypotheses', () => {
  const definition = { kind: 'foot-line' as const, point: 'A', line: canonicalLine(['B', 'D']) },
    foot = auxiliaryId(definition),
    snapshot = createFigureSnapshot(
      templateScene('box', { a: '3', b: '4', c: '5' }),
      ['A', 'B', 'D'],
      {},
      {
        [foot]: { origin: 'auxiliary', definition, preferredName: 'H' },
      },
    )!;
  const expand = (rules = POINT_LINE_RULES, segment: readonly [string, string] = ['A', foot], context = PILOT_PROOF_CONTEXT) => {
    const provider = nativeMetricPrerequisites(snapshot, context, rules)!;
    return [
      ...provider.expand({ snapshot, goal: { kind: 'length-sq', segment }, points: Object.keys(snapshot.points), spend: () => true }),
    ];
  };
  const rows = expand();
  expect(rows.map(({ binding }) => binding.kind)).toEqual(['metric.right-triangle-altitude', 'metric.foot-line-lengths']);
  expect(rows[0].premises).toEqual([
    { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] },
    { kind: 'length-sq', segment: ['A', 'B'] },
    { kind: 'length-sq', segment: ['A', 'D'] },
    { kind: 'length-sq', segment: ['B', 'D'] },
    { kind: 'foot-line', point: 'A', line: ['B', 'D'], foot },
  ]);
  // Projection distances on the hypotenuse are not the altitude from the right vertex.
  expect(expand(POINT_LINE_RULES, ['B', foot]).some(({ binding }) => binding.kind === 'metric.right-triangle-altitude')).toBe(false);
  expect(expand(POINT_LINE_RULES.filter(({ id }) => id !== 'metric.right-triangle-altitude')).map(({ binding }) => binding.kind)).toEqual([
    'metric.foot-line-lengths',
  ]);
  expect(
    expand(POINT_LINE_RULES, ['A', foot], {
      ...PILOT_PROOF_CONTEXT,
      curriculum: { provenance: 'explicit', chapters: ['foundations', 'perpendicularity'] },
    }).some(({ binding }) => binding.kind === 'metric.right-triangle-altitude'),
  ).toBe(false);
});

it.each([
  ['3', '4', 'A', ['B', 'D'], '144/25'],
  ['6', '8', 'A', ['D', 'B'], '576/25'],
  ['5', '12', 'C', ['B', 'D'], '3600/169'],
] as const)('replays a general constructed right-triangle altitude at scale %s/%s from %s', (a, b, point, line, squared) => {
  const rules = POINT_LINE_RULES.filter(({ id }) => id !== 'metric.foot-line-lengths'),
    scene = templateScene('box', { a, b, c: '7' }),
    original = structuredClone(scene),
    task = withTechniques([], () =>
      withPointLineSchemes([], () =>
        preparePointLine({
          ...assembleSolveInput({ scene, slots: { point: [point], line: [...line] } }),
          method: 'synthetic',
        }),
      ),
    );
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedPointLine(task, { rules });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.reason);
  expect(result.squared).toEqual(parseExact(squared));
  expect(result.proof.applications.some(({ rule }) => rule === 'metric.right-triangle-altitude')).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  expect(
    replay(result.snapshot, result.candidate, result.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
    }).ok,
  ).toBe(true);
  expect(scene).toEqual(original);
  const withoutRightAngle = rules.map((rule) => (rule.id === 'definition.box' ? { ...rule, check: () => null } : rule));
  expect(solvePreparedPointLine(task, { rules: withoutRightAngle }).status).toBe('not-found');
});

it('does not discharge the right-angle premise for a nonright altitude with the same constructor', () => {
  const rules = POINT_LINE_RULES.filter(({ id }) => id !== 'metric.foot-line-lengths'),
    task = withTechniques([], () =>
      withPointLineSchemes([], () =>
        preparePointLine({
          ...assembleSolveInput({ scene: templateScene('cube', { a: '6' }), slots: { point: ['A1'], line: ['B', 'D'] } }),
          method: 'synthetic',
        }),
      ),
    );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(solvePreparedPointLine(task, { rules }).status).toBe('not-found');
});
