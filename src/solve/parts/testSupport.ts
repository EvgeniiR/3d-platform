/** Fixed declared applications exercise proposers and public replay without common search. */
import { radToPlain } from '../../math/format';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { templateScene } from '../../test/scenes';
import { PART_FIXTURES } from '../bench/references.phase4-fixtures';
import type { PartReferenceQuestion } from '../bench/references.future';
import { application, ref } from '../claim/core.testSupport';
import { factKey, immutable, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, Candidate, Claim, EvidenceRef, ProofContext } from '../claim/types';
import { focusRules } from '../planning/focus';
import { partSourceAuthority } from './authority';
import { preparePartVolume } from './prepare';
import { PART_RULES } from './registry';
import { partGoalPolicy, requestedPartValue } from './solve';
import type { PartSolveInput } from './types';

export function referencePartInput(fixtureId: string, question: PartReferenceQuestion): PartSolveInput {
  const fixture = PART_FIXTURES.find((fixture) => fixture.id === fixtureId);
  if (!fixture || !fixture.source.template) throw Error('Missing independently authored part fixture');
  const source = fixture.source;
  let scene = templateScene(source.template!, {
    a: radToPlain(source.dimensions[0]),
    b: radToPlain(source.dimensions[1]),
    c: radToPlain(source.dimensions[2]),
  });
  for (const division of source.divisions)
    scene.points.push({
      id: division.point,
      name: division.point,
      role: 'aux',
      def: { kind: 'on-line', a: division.a, b: division.b, t: radToPlain(division.share) },
    });
  for (const vertices of Object.values(source.selections)) scene = withPolyhedron(scene, vertices);
  const target = (id: string) => polyhedronId(source.selections[id]);
  return {
    method: 'synthetic',
    scene,
    slots: {},
    ...(question.kind === 'solid-volume'
      ? { targetSlots: { body: target(question.body) } }
      : { targetSlots: { numerator: target(question.numerator), denominator: target(question.denominator) } }),
  };
}

export function fixedPartProof(input: PartSolveInput, kind: 'solid-volume' | 'solid-volume-ratio', context?: ProofContext) {
  const task = preparePartVolume(kind, input);
  if (task.status !== 'ready') throw Error(`Part preparation rejected: ${task.reason}`);
  const { snapshot, recipe } = task.plans[0],
    applications: Application[] = [],
    evidence = new Map<string, EvidenceRef>(),
    facts = new Map<string, Claim>();
  const rules = focusRules(snapshot, recipe.demands, PART_RULES, recipe.ruleIds, { finiteOnly: true });
  let visits = 0;
  for (const demand of recipe.demands) {
    const rule = rules.find((rule) => rule.id === demand.binding.kind)!;
    const proposals = [
      ...rule.propose({
        snapshot,
        facts: [...facts].map(([key, claim]) => ({ key, claim })),
        spend: () => {
          visits++;
          return true;
        },
      }),
    ];
    const proposal = proposals.find((proposal) => stableKey(proposal.binding) === stableKey(demand.binding));
    if (!proposal) throw Error(`Requested actual proposer did not produce ${demand.binding.kind}`);
    const premises = proposal.premises.map((key) => evidence.get(key)!);
    if (premises.some((ref) => !ref)) throw Error('Missing original producer reference');
    const checked = rule.check(
      snapshot,
      proposal.binding,
      proposal.premises.map((key) => facts.get(key)!),
    );
    if (!checked) throw Error('Actual proposed application failed its registered check');
    const app = application(snapshot, proposal.binding, premises, checked.outputs, checked.introduces);
    applications.push(app);
    app.outputs.forEach((claim, index) => {
      const key = factKey(claim);
      facts.set(key, claim);
      evidence.set(key, ref(app, index));
    });
  }
  const root = applications.at(-1)!,
    output = root.outputs.findIndex((claim) => requestedPartValue(task.question, claim));
  if (output < 0) throw Error('Fixed declaration tail does not match the requested root');
  const candidate: Candidate = { root: ref(root, output), applications: applications.map((app) => app.id) },
    store = Object.fromEntries(applications.map((app) => [app.id, app]));
  const authority = partSourceAuthority(task.question),
    goalPolicy = partGoalPolicy(snapshot, task.question);
  const actualContext = context ?? task.context;
  const checked = replay(snapshot, candidate, store, PART_RULES, undefined, authority, { context: actualContext, goalPolicy });
  if (!checked.ok) throw Error(`Actual public replay failed: ${checked.error}`);
  return immutable({ task, snapshot, recipe, candidate, store, proof: checked.proof, visits });
}
