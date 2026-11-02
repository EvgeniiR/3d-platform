/** Isolated fragment fixtures replay truthful premises through a test-only authority.
 * Actual native-source search certificates live in dihedralStrategies.test.ts instead.
 */
import { application, candidate, ref } from '../claim/core.testSupport';
import { applicationId, freezeSnapshot } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { replay } from '../claim/replay';
import { buildRenderPlan } from '../claim/render';
import { holds } from '../claim/truth';
import type { Application, Claim, NamingContext, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { createMathTemplate } from './math';

export function fragmentFixture(base: ProofSnapshot, inputs: readonly Claim[], binding: RuleBinding, rule: RuleSpec, rootOutput = 0) {
  const snapshot = freezeSnapshot({
    ...base,
    sources: {
      ...base.sources,
      ...Object.fromEntries(
        inputs.map((claim, i) => [`fixture:${i}`, { claim, origin: { kind: 'template' as const, clause: 'isolated-render-fixture' } }]),
      ),
    },
  });
  const source: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    cost: 0,
    family: 'definition',
    chapter: 'foundations',
    print: 'inline',
    *propose() {},
    check(s, b, premises) {
      const claim = b.kind === 'source.admit' ? snapshot.sources[b.source]?.claim : undefined;
      return claim && !premises.length && holds(s, claim) ? { outputs: [claim], introduces: [] } : null;
    },
  };
  const apps: Application[] = inputs.map((claim, i) =>
    application(snapshot, { kind: 'source.admit', source: `fixture:${i}` }, [], [claim]),
  );
  const checked = rule.check(snapshot, binding, inputs);
  if (!checked) throw Error('Fragment fixture theorem failed');
  const originalRoot = application(
    snapshot,
    binding,
    apps.map((app) => ref(app)),
    checked.outputs,
    checked.introduces,
  );
  const { id: _originalId, ...originalPayload } = originalRoot;
  const payload = { ...originalPayload, revision: rule.revision };
  const root = { ...payload, id: applicationId(payload) };
  apps.push(root);
  const submitted = candidate(apps, root);
  submitted.candidate = { ...submitted.candidate, root: ref(root, rootOutput) };
  const rules = [source, rule];
  const replayed = replay(
    snapshot,
    submitted.candidate,
    submitted.store,
    rules,
    {},
    { validate: () => true },
    {
      context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
    },
  );
  if (!replayed.ok) throw Error(replayed.error);
  const proof = replayed.proof,
    plan = buildRenderPlan(snapshot, proof, rules);
  const naming: NamingContext = {
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
    planeRef: (id) => planeReference(snapshot.planes[id]),
    forApplication: () => {
      throw Error('Fixture does not render grouped applications');
    },
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    plane: (id) => requirePlaneTriple(snapshot, id).map((point) => ({ id: point, name: point, position: proof.points[point] })),
  };
  return {
    snapshot,
    rules,
    proof,
    root: proof.applications.find((a) => a.id === root.id)!,
    context: { naming, block: plan.blocks.find((b) => b.applications.some((a) => a.id === root.id))! },
    math: createMathTemplate(snapshot, proof),
  };
}
