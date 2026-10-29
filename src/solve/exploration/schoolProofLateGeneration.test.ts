import { expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { withCompetitionScope } from '../claim/competitionScope';
import { preparePointPlane } from '../pointPlane/prepare';
import { solvePreparedPointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { ORDINARY_CONSTRUCTOR_FRAME } from '../planning/ordinaryConstructorFrame';
import { applicationId, auxiliaryId, factKey, immutable, stableKey } from '../claim/identity';
import { searchLimits } from '../claim/replay';
import { proofSemanticSignature } from '../claim/proofQuality';
import type { Application, Claim, EvidenceRef, RuleBinding } from '../claim/types';
import * as discovery from '../planning/incrementalSearch';
import { adoptSchoolProofs, createSolutionExploration, schoolProofSearchJob, type SchoolProofTransfer } from './index';
import { expectOk, walkToCompletion } from './schoolProofExploration.testSupport';
import type { ExplorationRequest } from './types';

it('freshly reconstructs and adopts a later common-runtime construction witness without trusting transferred authority', async () => {
  const timings: { phase: string; elapsedMs: number }[] = [];
  let started = performance.now();
  const mark = (phase: string) => {
    const now = performance.now();
    timings.push({ phase, elapsedMs: now - started });
    started = now;
  };
  const request: ExplorationRequest = {
    kind: 'distance-point-plane',
    input: {
      ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['C1'], plane: ['A', 'B', 'C'] } }),
      method: 'synthetic',
    },
    constraints: { method: 'synthetic' },
  };
  const quick = preparePointPlane(request.input);
  if (quick.status !== 'ready') throw Error('Control source was not admitted');
  const initialPoints = new Set(Object.keys(quick.source.points));
  const admission = createSolutionExploration(request);
  if (admission.status !== 'ready') throw Error('Control exploration was not admitted');
  const { session } = admission,
    view = expectOk(session.view());
  const known = new Set(expectOk(schoolProofSearchJob(session, view.state)).known);
  mark('initial-admission');
  // This is a restoration contract: a second checked school argument need not be rediscovered by a portfolio search.
  // M is the midpoint of CC1. Its measured perpendicular MC is scaled back to the original target C1.
  const definition = { kind: 'midpoint' as const, a: 'C', b: 'C1' },
    midpoint = auxiliaryId(definition);
  const admitted = admitConstructionWorld(
    quick.source,
    { [midpoint]: { origin: 'auxiliary', definition, preferredName: 'M' } },
    ORDINARY_CONSTRUCTOR_FRAME,
  );
  if (!admitted.ok) throw Error(admitted.reason);
  const snapshot = admitted.snapshot,
    plane = quick.question.plane,
    apps: Application[] = [];
  const append = (binding: RuleBinding, premises: readonly EvidenceRef[] = []) => {
    const rule = POINT_PLANE_RULES.find((rule) => rule.id === binding.kind);
    if (!rule) throw Error(`Missing original theorem ${binding.kind}`);
    const claims = premises.map((ref) => apps.find((app) => app.id === ref.app)!.outputs[ref.output]);
    const checked = rule.check(snapshot, binding, claims);
    if (!checked) throw Error(`The original theorem rejects ${binding.kind}`);
    const data = immutable({ snapshot: snapshot.id, rule: rule.id, revision: rule.revision, binding, premises, ...checked });
    const app = immutable({ ...data, id: applicationId(data) });
    apps.push(app);
    return app;
  };
  const find = (predicate: (claim: Claim) => boolean): EvidenceRef => {
    for (const app of apps)
      for (const [output, claim] of app.outputs.entries()) if (predicate(claim)) return { app: app.id, output, fact: factKey(claim) };
    throw Error('The explicit school argument lacks a required original premise');
  };
  append({ kind: 'definition.box', source: 'figure', planes: [plane] });
  append({ kind: 'construction.midpoint', point: midpoint, a: 'C', b: 'C1' });
  const lengthSource = Object.entries(snapshot.sources).find(
    ([, source]) => source.claim.kind === 'length-sq' && source.claim.segment.includes('C') && source.claim.segment.includes('C1'),
  );
  if (!lengthSource) throw Error('The original edge length must be given');
  append({ kind: 'source.admit', source: lengthSource[0] });
  const division = find((claim) => claim.kind === 'division' && claim.point === midpoint);
  append({ kind: 'metric.division-length', point: midpoint, a: 'C', b: 'C1' }, [
    division,
    find((claim) => claim.kind === 'length-sq' && claim.segment.includes('C') && claim.segment.includes('C1')),
  ]);
  for (const point of ['C', 'C1']) append({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['C', 'C1'] } });
  append({ kind: 'incidence.affine', point: midpoint, carrier: { kind: 'line', line: ['C', 'C1'] } }, [
    division,
    ...['C', 'C1'].map((point) => find((claim) => claim.kind === 'on-line' && claim.point === point)),
  ]);
  append({ kind: 'parallel.on-line', first: ['C', midpoint], second: ['C', 'C1'] }, [
    ...['C', midpoint].map((point) => find((claim) => claim.kind === 'on-line' && claim.point === point)),
  ]);
  append({ kind: 'perpendicular.parallel-normal', line: ['C', midpoint], normal: ['C', 'C1'], plane }, [
    find((claim) => claim.kind === 'parallel-directions' && claim.first.includes(midpoint)),
    find((claim) => claim.kind === 'line-perp-plane' && claim.plane === plane && claim.line.includes('C') && claim.line.includes('C1')),
  ]);
  append({ kind: 'incidence.definition', point: 'C', carrier: { kind: 'plane', plane } });
  const member = find((claim) => claim.kind === 'in-plane' && claim.point === 'C' && claim.plane === plane);
  append({ kind: 'projection.foot-plane', point: midpoint, foot: 'C', plane }, [
    member,
    find((claim) => claim.kind === 'line-perp-plane' && claim.plane === plane && claim.line.includes(midpoint)),
  ]);
  append({ kind: 'distance.from-foot', point: midpoint, foot: 'C', plane }, [
    find((claim) => claim.kind === 'foot-plane' && claim.point === midpoint),
    find((claim) => claim.kind === 'length-sq' && claim.segment.includes('C') && claim.segment.includes(midpoint)),
  ]);
  const last = append({ kind: 'distance.affine-scale', point: midpoint, a: 'C', b: 'C1', plane, inverse: true }, [
    member,
    division,
    find((claim) => claim.kind === 'distance-sq' && claim.point === midpoint),
  ]);
  const original = {
    plan: quick.ordinary.owner,
    snapshot,
    limits: searchLimits(),
    candidate: { root: { app: last.id, output: 0, fact: factKey(last.outputs[0]) }, applications: apps.map((app) => app.id) },
    store: Object.fromEntries(apps.map((app) => [app.id, app])),
  };
  const result = withCompetitionScope({ id: 'publish-later-original-program', inject: () => original }, () =>
    solvePreparedPointPlane(quick, { rules: POINT_PLANE_RULES }),
  );
  expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.derivation.gaps).toEqual([]);
  const selected = result.planDiagnostics.find((entry) => entry.selected);
  if (!selected) throw Error('The published witness must retain its common owner and limits');
  const transfer: SchoolProofTransfer = {
    competition: stableKey([quick.ordinary.owner]),
    plan: selected.planId,
    snapshot: result.snapshot,
    candidate: result.proof,
    store: result.applications,
    limits: selected.allocatedLimits,
    signature: proofSemanticSignature(result.checkedProof),
  };
  expect(known.has(transfer.signature)).toBe(false);
  expect(transfer.plan).toBe(quick.ordinary.owner);
  expect(Object.values(transfer.store).some((app) => app.introduces.some((point) => !initialPoints.has(point)))).toBe(true);
  mark('later-common-witness');
  const forged = expectOk(adoptSchoolProofs(session, view.state, [{ ...transfer, signature: 'tampered-late-proof', store: {} }]));
  mark('tampered-transfer-refusal');
  expect(forged.adoption.adopted).toBe(0);
  expect(forged.adoption.refused).toHaveLength(1);
  expect(forged.view.continuation.witnesses).toBe(view.continuation.witnesses);
  const forgedRole = `${transfer.plan}:not-the-source-owner`;
  const rejectedRole = expectOk(adoptSchoolProofs(session, view.state, [{ ...transfer, plan: forgedRole, signature: 'forged-late-role' }]));
  expect(rejectedRole.adoption.adopted).toBe(0);
  expect(rejectedRole.adoption.refused).toHaveLength(1);
  mark('forged-role-refusal');
  const rediscover = vi.spyOn(discovery, 'createIncrementalSearch').mockImplementation(() => {
    throw Error('Transferred concrete evidence must reconstruct without theorem rediscovery');
  });
  let installed;
  try {
    installed = adoptSchoolProofs(session, view.state, [transfer]);
  } finally {
    rediscover.mockRestore();
  }
  const adopted = expectOk(installed);
  expect(rediscover).not.toHaveBeenCalled();
  mark('genuine-adoption');
  expect(adopted.adoption).toMatchObject({ adopted: 1, refused: [] });
  expect(adopted.view.continuation.witnesses).toBe(view.continuation.witnesses + 1);
  const done = walkToCompletion(session, adopted.view, (current) =>
    current.choices.findIndex((choice) => choice.action.rule === 'distance.affine-scale'),
  );
  expect(done.status).toBe('complete');
  const completed = expectOk(session.complete(done.state));
  expect(proofSemanticSignature(completed.evidence.proof)).toBe(transfer.signature);
  expect(completed.evidence.proof.snapshot).toBe(transfer.snapshot?.id);
  expect(completed.evidence.derivation?.gaps).toEqual([]);
  request.input.scene!.points[0].name += ' changed';
  expect(adoptSchoolProofs(session, done.state, [transfer])).toMatchObject({ ok: false });
  if (process.env.SOLVER_SEARCH_DIAGNOSTICS) console.log(JSON.stringify({ timings, discoveryCalls: rediscover.mock.calls.length }));
});
