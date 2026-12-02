/** Checked affine equations rebase endpoint incidence without numerical collinearity as evidence. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { applicationId, factKey, freezeSnapshot } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import type { Application, Claim, ClaimPattern, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { incrementalPositions } from './positionInverse';
import { sectionDivisionSolve } from './sectionRatios';
import { incidenceAffine, incidenceDefinition } from './pilotIncidence';
import { sourceAdmit } from './pilotSources';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import type { IncrementalGeometryEvent } from './incrementalGeometry';

function proposals(snapshot: ProofSnapshot, goal: ClaimPattern, facts: Claim[], spend = () => true) {
  const cursor = incrementalPositions({
    snapshot: () => snapshot,
    points: () => Object.keys(snapshot.points),
    goal,
    facts: () => facts,
    factsOfKinds: (...kinds) => facts.filter((claim) => kinds.includes(claim.kind)),
    spend,
  });
  const events: IncrementalGeometryEvent[] = [];
  let step = cursor.next();
  while (!step.done) {
    events.push(step.value);
    step = cursor.next(null);
  }
  return events.filter((event): event is Extract<IncrementalGeometryEvent, { kind: 'row' }> => event.kind === 'row');
}

it.each(['-1/2', '1/3', '1/2', '2/3', '3/2'])(
  'rebases an actual directed division %s through original rules in both carrier orientations',
  (t) => {
    const snapshot = freezeSnapshot({
      points: {
        A: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
        C: { origin: 'given', definition: { kind: 'fixed', position: v3int(6, 0, 0) } },
        O: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'C', t: q(t) } },
      },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    for (const reversedSource of [false, true])
      for (const carrier of [
        ['O', 'C'],
        ['C', 'O'],
      ] as const) {
        const birth: Claim = {
          kind: 'division',
          point: 'O',
          a: reversedSource ? 'C' : 'A',
          b: reversedSource ? 'A' : 'C',
          t: reversedSource ? radSub(RAD_ONE, q(t)) : q(t),
        };
        const goal: Claim = { kind: 'on-line', point: 'A', line: carrier };
        const rows = proposals(snapshot, goal, [birth]);
        let ticks = 0;
        expect(proposals(snapshot, goal, [birth], () => ++ticks % 3 !== 0)).toEqual(rows);
        const rebasing = rows.find(({ obligation }) => obligation.binding.kind === 'section.division-solve')!.obligation;
        expect(rebasing.premises).toEqual([birth]);
        const checked = sectionDivisionSolve.check(snapshot, rebasing.binding, [birth])!;
        const division = checked.outputs[0];
        expect(division.kind).toBe('division');
        expect(sectionDivisionSolve.check(snapshot, rebasing.binding, [])).toBeNull();
        const incidence = rows.find(({ obligation }) => obligation.binding.kind === 'incidence.affine')!.obligation;
        const endpoints: Claim[] = carrier.map((point) => ({ kind: 'on-line', point, line: carrier }));
        expect(incidenceAffine.check(snapshot, incidence.binding, [division, ...endpoints])?.outputs).toEqual([goal]);
        expect(incidenceAffine.check(snapshot, incidence.binding, [birth, ...endpoints])).toBeNull();
        expect(proposals(snapshot, goal, []).some(({ obligation }) => obligation.binding.kind === 'section.division-solve')).toBe(false);
      }
  },
);

it('independently replays the native cube offset carrier endpoint from its authenticated midpoint source', () => {
  const scene = templateScene('cube', { a: '4' });
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  scene.points.push({ id: 'H', name: 'H', role: 'aux', def: { kind: 'foot-line', point: 'A', a: 'C1', b: 'O' } });
  const snapshot = createFigureSnapshot(scene, ['A', 'H', 'O', 'C', 'C1'], {}, {}, 'definition-arena-v1')!;
  const source = Object.entries(snapshot.sources).find(([, record]) => record.claim.kind === 'division' && record.claim.point === 'O')!;
  const birth = source[1].claim;
  const goal: Claim = { kind: 'on-line', point: 'A', line: ['O', 'C'] };
  const rows = proposals(snapshot, goal, [birth]);
  const rebasing = rows.find(({ obligation }) => obligation.binding.kind === 'section.division-solve')!.obligation;
  const applications: Application[] = [];
  const append = (rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[]) => {
    const checked = rule.check(snapshot, binding, premises);
    if (!checked) throw Error(`Original ${rule.id} rejects fixture`);
    const ports = premises.map((claim) => {
      for (const app of applications) {
        const output = app.outputs.findIndex((actual) => factKey(actual) === factKey(claim));
        if (output >= 0) return { app: app.id, output, fact: factKey(claim) };
      }
      throw Error('Missing original premise producer');
    });
    const payload = { snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises: ports, ...checked };
    const application = { ...payload, id: applicationId(payload) };
    applications.push(application);
    return application;
  };
  append(sourceAdmit, { kind: 'source.admit', source: source[0] }, []);
  const rebased = append(sectionDivisionSolve, rebasing.binding, [birth]);
  const division = rebased.outputs[0];
  expect(division.kind === 'division' && radEq(division.t, q('-1'))).toBe(true);
  const endpoints = ['O', 'C'].map((point) =>
    append(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['O', 'C'] } }, []),
  );
  const root = append(incidenceAffine, { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['O', 'C'] } }, [
    division,
    ...endpoints.map((app) => app.outputs[0]),
  ]);
  const candidate = { root: { app: root.id, output: 0, fact: factKey(goal) }, applications: applications.map((app) => app.id) };
  const store = Object.fromEntries(applications.map((app) => [app.id, app]));
  const rules = [sourceAdmit, sectionDivisionSolve, incidenceDefinition, incidenceAffine];
  const checked = replayOrdinaryAcyclicProgram(snapshot, candidate, store, rules, undefined, FIGURE_AUTHORITY, {
    context: proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false }),
  });
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  expect(root.outputs).toEqual([goal]);
});
