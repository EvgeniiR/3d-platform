import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radDiv, radSquare } from '../../math/rad';
import { preparePointPlane } from '../pointPlane/prepare';
import { solvePreparedPointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { replay } from '../claim/replay';
import { withWitnessRules, retainedOrdinaryWitness } from './ordinaryWitness.testSupport';
import { withCompetitionScope } from '../claim/competitionScope';
import { createOrdinaryFamilySession } from '../claim/ordinaryFamily';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';

const request = (a: string, point = 'A', plane = ['B', 'D', 'A1']) => ({
  ...assembleSolveInput({ scene: templateScene('cube', { a }), slots: { point: [point], plane } }),
  method: 'synthetic' as const,
});
it.each(['2', '6', '9'])('acquires a demanded normal intersection at scale %s without an available foot', (a) => {
  const input = request(a),
    original = structuredClone(input.scene);
  const task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.status);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  const result = withCompetitionScope(
    {
      id: `normal-carrier-${a}`,
      accept: (_owner, _snapshot, proof) =>
        proof.applications.some(({ rule }) => rule === 'incidence.normal-projection') &&
        proof.applications.some(
          ({ binding }) => binding.kind === 'construction.foot-line' && binding.point === 'B' && binding.line.includes('C1'),
        ),
    },
    () => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }),
  );
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(radDiv(radSquare(parseExact(a)), parseExact('3')));
  expect(result.derivation.gaps).toEqual([]);
  const apps = result.checkedProof.applications;
  expect(
    apps.some(({ binding }) => binding.kind === 'construction.foot-line' && binding.point === 'B' && binding.line.includes('C1')),
  ).toBe(true);
  expect(apps.some(({ rule }) => rule === 'incidence.normal-projection')).toBe(true);
  expect(
    apps.some(
      ({ binding }) => binding.kind === 'perpendicular.two-directions' && binding.line.includes('A') && binding.line.includes('C1'),
    ),
  ).toBe(true);
  expect(apps.some(({ rule }) => rule === 'distance.from-volume')).toBe(false);
  expect(
    replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context })
      .ok,
  ).toBe(true);
  expect(input.scene).toEqual(original);
});

it('retains normal-projection obligations across source-owned search slices', () => {
  const task = preparePointPlane(request('6'));
  if (task.status !== 'ready') throw Error(task.status);
  const witness = retainedOrdinaryWitness(task.ordinary, POINT_PLANE_RULES);
  expect(witness.owner.diagnostics().agenda.work).toBeGreaterThan(0);
  const rules = POINT_PLANE_RULES.filter(({ id }) => id !== 'incidence.normal-projection');
  const absent = withWitnessRules('missing-normal-incidence', ['incidence.normal-projection'], () =>
    solvePreparedPointPlane(task, { rules }),
  );
  expect(absent.status).toBe('not-found');
  expect('solution' in absent).toBe(false);
});

it('does not construct a coincident duplicate when a source foot already meets the distance obligation', () => {
  const task = preparePointPlane(request('6', 'C1', ['C', 'B', 'A']));
  if (task.status !== 'ready') throw Error(task.status);
  const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.checkedProof.applications.flatMap(({ introduces }) => introduces)).toEqual([]);
});

it.each([
  ['B', ['A', 'C', 'B1'], 'D1'],
  ['C1', ['C', 'D1', 'B1'], 'A'],
] as const)('finds the normal construction from the opposite carrier at %s', (point, plane, opposite) => {
  const input = request('6', point, [...plane]);
  for (const [index, entry] of input.scene!.points.entries()) entry.name = `Teacher${index}`;
  const task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.status);
  const result = withCompetitionScope(
    {
      id: `opposite-normal-${point}`,
      accept: (_owner, _snapshot, proof) =>
        proof.applications.some(
          ({ binding }) =>
            binding.kind === 'perpendicular.two-directions' && binding.line.includes(point) && binding.line.includes(opposite),
        ),
    },
    () => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }),
  );
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('12'));
  expect(result.derivation.gaps).toEqual([]);
  expect(
    result.checkedProof.applications.some(
      ({ binding }) => binding.kind === 'perpendicular.two-directions' && binding.line.includes(point) && binding.line.includes(opposite),
    ),
  ).toBe(true);
});

it('retains no normal-projection proof when the shape no longer certifies its diagonal directions', () => {
  const task = preparePointPlane(request('6'));
  if (task.status !== 'ready') throw Error(task.status);
  const rules = POINT_PLANE_RULES.filter(({ id }) => id !== 'square.diagonal-directions');
  const result = withWitnessRules('missing-normal-diagonal', ['incidence.normal-projection'], () =>
    solvePreparedPointPlane(task, { rules }),
  );
  expect(result.status).toBe('not-found');
  expect('solution' in result).toBe(false);
});

it('reports an interrupted construction inspection without inferring the missing incidence', () => {
  const task = preparePointPlane(request('6'));
  if (task.status !== 'ready') throw Error(task.status);
  const owner = createOrdinaryFamilySession({
    task: task.ordinary,
    rules: POINT_PLANE_RULES,
    authority: FIGURE_AUTHORITY,
    stableChecks: ordinarySourceChecks(POINT_PLANE_RULES),
    limits: { proposals: 0 },
  });
  owner.advance(1);
  expect(owner.supports).toEqual([]);
  expect(owner.diagnostics().agenda).toMatchObject({ state: 'bounded', work: 0 });
  expect(Object.values(owner.workspace.snapshot.points).every(({ origin }) => origin === 'given')).toBe(true);
});

it('keeps original source records untouched before ordinary acquisition begins', () => {
  const input = request('6');
  const before = structuredClone(input.scene);
  const task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.status);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  expect(task.source.admission?.scene).toEqual(input.scene);
  expect(input.scene).toEqual(before);
});
