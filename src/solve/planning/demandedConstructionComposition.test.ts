import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { prepareAngle } from '../angles/prepare';
import { ANGLE_RULES } from '../angles/registry';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { auxiliaryId, stableKey } from '../claim/identity';
import { createOrdinaryFamilySession, ORDINARY_WORK } from '../claim/ordinaryFamily';
import { factShape } from '../claim/factShape';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';

afterEach(() => vi.restoreAllMocks());

it('re-enters a retained midpoint for a subsequent point-line demand under the same constructor arena', () => {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
  const original = structuredClone(scene);
  const task = prepareAngle('angle-planes', {
    ...assembleSolveInput({ scene, slots: { plane1: ['S', 'A', 'B'], plane2: ['S', 'B', 'D'] } }),
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.status);
  const source = task.incremental!.source;
  const owner = createOrdinaryFamilySession({
    task: {
      owner: 'ordinary.dependent-constructor-test',
      source,
      context: task.context,
      goal: { kind: 'angle', target: task.question.target },
    },
    rules: ANGLE_RULES,
    authority: FIGURE_AUTHORITY,
    stableChecks: ordinarySourceChecks(ANGLE_RULES),
    limits: { proposals: ORDINARY_WORK, expansions: ORDINARY_WORK },
  });
  const centre = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' });
  for (let slice = 0; slice < 2048 && !owner.workspace.snapshot.points[centre]; slice++) owner.advance(1);
  expect(owner.workspace.snapshot.points[centre]?.definition).toEqual({ kind: 'midpoint', a: 'A', b: 'C' });
  const retained = owner.workspace.snapshot.points[centre],
    before = [...owner.workspace.edges];
  const goal = { kind: 'distance-to-line-sq' as const, point: centre, line: ['B', 'S'] as const };
  expect(owner.agenda.addRoot(goal)).toBe(true);
  for (let slice = 0; slice < 2048 && !owner.workspace.facts.some((claim) => factShape(claim) === factShape(goal)); slice++) {
    owner.advance(16);
    if (owner.diagnostics().agenda.state !== 'running' && owner.diagnostics().extraction.status !== 'running') break;
  }
  expect(
    owner.workspace.facts.some((claim) => factShape(claim) === factShape(goal)),
    stableKey(owner.diagnostics()),
  ).toBe(true);
  expect(owner.workspace.snapshot.points[centre]).toEqual(retained);
  expect(owner.workspace.edges.slice(0, before.length)).toEqual(before);
  const feet = Object.entries(owner.workspace.snapshot.points).filter(
    ([, { definition }]) => definition.kind === 'foot-line' && definition.point === centre,
  );
  expect(feet).toHaveLength(1);
  expect(owner.workspace.snapshot.constructors?.entries).toContain(centre);
  expect(owner.workspace.snapshot.constructors?.entries).toContain(feet[0][0]);
  expect(owner.workspace.snapshot.sources).toEqual(source.sources);
  expect(Object.values(source.points).every(({ origin }) => origin === 'given')).toBe(true);
  expect(scene).toEqual(original);
});
