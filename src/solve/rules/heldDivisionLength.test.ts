import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radMul, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { applicationId, factKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import type { Application, Claim, ClaimPattern, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { metricDivisionLength } from './elementaryMetric';
import { sectionDivisionSolve } from './sectionRatios';
import { sourceAdmit } from './pilotSources';

function rows(snapshot: ProofSnapshot, goal: ClaimPattern, facts: readonly Claim[]) {
  return [
    ...metricDivisionLength.backward!({
      snapshot,
      goal,
      points: Object.keys(snapshot.points),
      facts,
      factsOfKind: (kind) => facts.filter((claim) => claim.kind === kind),
      early: true,
      spend: () => true,
    }),
  ];
}

it.each(['2/3', '6', 'sqrt(2)'])('replays endpoint lengths from checked rebased divisions at scale %s', (a) => {
  for (const share of ['1/4', '1/3', '2/3', '3/4']) {
    const scene = templateScene('cube', { a });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: share } });
    const snapshot = createFigureSnapshot(scene, ['K'], {}, {}, 'definition-arena-v1')!;
    expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
    const divisionSource = Object.entries(snapshot.sources).find(
      ([, source]) => source.claim.kind === 'division' && source.claim.point === 'K',
    )!;
    const lengthSource = Object.entries(snapshot.sources).find(
      ([, source]) => source.claim.kind === 'length-sq' && [...source.claim.segment].sort().join(',') === 'A,A1',
    )!;
    expect(divisionSource).toBeDefined();
    expect(lengthSource).toBeDefined();
    for (const carrier of [
      ['K', 'A1'],
      ['A1', 'K'],
    ] as const) {
      const applications: Application[] = [];
      const append = (rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[]) => {
        const checked = rule.check(snapshot, binding, premises);
        if (!checked) throw Error(`Original ${rule.id} rejects the source fixture`);
        const ports = premises.map((claim) => {
          for (const app of applications) {
            const output = app.outputs.findIndex((actual) => factKey(actual) === factKey(claim));
            if (output >= 0) return { app: app.id, output, fact: factKey(claim) };
          }
          throw Error('Missing checked premise producer');
        });
        const payload = { snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises: ports, ...checked };
        const application = { ...payload, id: applicationId(payload) };
        applications.push(application);
        return application;
      };
      const birth = append(sourceAdmit, { kind: 'source.admit', source: divisionSource[0] }, []).outputs[0];
      const edge = append(sourceAdmit, { kind: 'source.admit', source: lengthSource[0] }, []).outputs[0];
      const halves = append(metricDivisionLength, { kind: 'metric.division-length', point: 'K', a: 'A', b: 'A1' }, [birth, edge]);
      const base = halves.outputs.find((claim) => claim.kind === 'length-sq' && [...claim.segment].sort().join(',') === 'A1,K')!;
      const rebasing = append(
        sectionDivisionSolve,
        {
          kind: 'section.division-solve',
          equations: [{ point: 'K', a: 'A', b: 'A1' }],
          target: { point: 'A', a: carrier[0], b: carrier[1] },
        },
        [birth],
      );
      const division = rebasing.outputs[0];
      expect(division.kind).toBe('division');
      expect(snapshot.points.A.definition.kind).toBe('fixed');
      const goal: ClaimPattern = { kind: 'length-sq', segment: ['A', 'K'] };
      const proposed = rows(snapshot, goal, [division]);
      expect(proposed).toHaveLength(1);
      expect(proposed[0].premises[0]).toEqual(division);
      expect(rows(snapshot, goal, [])).toEqual([]);
      expect(rows(snapshot, { kind: 'length-sq', segment: ['B', 'C'] }, [division])).toEqual([]);
      const head = append(metricDivisionLength, proposed[0].binding, [division, base]);
      expect(metricDivisionLength.check(snapshot, proposed[0].binding, [division])).toBeNull();
      expect(metricDivisionLength.check(snapshot, proposed[0].binding, [base])).toBeNull();
      const output = head.outputs.findIndex((claim) => claim.kind === 'length-sq' && [...claim.segment].sort().join(',') === 'A,K');
      expect(output).toBeGreaterThanOrEqual(0);
      expect(head.outputs[output]).toMatchObject({ kind: 'length-sq', value: radMul(radSquare(q(share)), radSquare(q(a))) });
      expect(head.outputs).toHaveLength(2);
      const candidate = {
        root: { app: head.id, output, fact: factKey(head.outputs[output]) },
        applications: applications.map((app) => app.id),
      };
      const store = Object.fromEntries(applications.map((app) => [app.id, app]));
      const rules = [sourceAdmit, sectionDivisionSolve, metricDivisionLength];
      expect(replay(snapshot, candidate, store, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(true);
      const missingRebasing = { ...store };
      delete missingRebasing[rebasing.id];
      expect(replay(snapshot, candidate, missingRebasing, rules, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
        false,
      );
    }
  }
  expect(metricDivisionLength.theorem?.backwardFacts).toEqual(['division']);
});
