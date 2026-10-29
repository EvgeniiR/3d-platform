import { expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { constructionDivision } from '../rules/regularMetric';
import { incidenceDefinition } from '../rules/pilotIncidence';
import { compete, type CompetitionPlan } from './competition';
import { createCheckedFragmentScope, type CheckedFragmentData } from './checkedFragments';
import { checkedConstructorProgram, constructorSnapshot } from './constructorComposition.testSupport';
import { application, q, ref } from './core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { replay } from './replay';
import { resolvePoint } from './truth';
import type { Application, Claim, EvidenceRef, PointDefinition, ProofSnapshot, RuleBinding } from './types';

const rules = [definitionBox, constructionMidpoint, constructionDivision, incidenceDefinition];
const parentDefinitions = [
  { kind: 'midpoint', a: 'A', b: 'B' },
  { kind: 'midpoint', a: 'C', b: 'D' },
] as const;
const ports = (app: Application) => app.outputs.map((_, output) => ref(app, output));

function fixture(kind: 'midpoint' | 'division', nested: boolean) {
  const parents = nested ? parentDefinitions : [];
  const [a, b] = nested ? parents.map(auxiliaryId) : ['A', 'C'];
  const first: PointDefinition = kind === 'midpoint' ? { kind, a, b } : { kind, a, b, t: q('-1/4') };
  const reversed: PointDefinition = kind === 'midpoint' ? { kind, a: b, b: a } : { kind, a: b, b: a, t: q('5/4') };
  const point = auxiliaryId(first);
  expect(auxiliaryId(reversed)).toBe(point);
  const build = (definition: PointDefinition) => {
    const snapshot = constructorSnapshot([...parents, definition]);
    const program = checkedConstructorProgram(snapshot, rules);
    const box = program.add({ kind: 'definition.box', source: 'figure' });
    const parentApps = parents.map((definition) =>
      program.add({ ...definition, kind: 'construction.midpoint', point: auxiliaryId(definition) }),
    );
    if (definition.kind !== 'midpoint' && definition.kind !== 'division') throw Error('Unexpected fixture construction');
    const binding: RuleBinding =
      definition.kind === 'midpoint'
        ? { ...definition, kind: 'construction.midpoint', point }
        : { ...definition, kind: 'construction.division', point };
    const orderedParents = [definition.a, definition.b].flatMap((point) =>
      parentApps.filter((app) => app.introduces.includes(point)).map((app) => ref(app)),
    );
    const owner = program.add(binding, orderedParents);
    const consumer = program.add({ kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['A', point] } }, [ref(owner)]);
    const data: CheckedFragmentData = {
      snapshot,
      context,
      applications: program.applications,
      outputs: [...ports(box), ...parentApps.flatMap(ports), ...ports(owner), ...ports(consumer)],
      required: [ref(consumer)],
    };
    return { snapshot, box, owner, parentApps, consumer, data };
  };
  return { point, first, reversed, left: build(first), right: build(reversed) };
}

function replayClosure(snapshot: ProofSnapshot, applications: readonly Application[], root: EvidenceRef) {
  const store = Object.fromEntries(applications.map((app) => [app.id, app]));
  const ancestors = new Set<string>();
  const visit = (id: string) => {
    if (ancestors.has(id)) return;
    for (const ref of store[id].premises) visit(ref.app);
    ancestors.add(id);
  };
  visit(root.app);
  return replay(snapshot, { root, applications: [...ancestors] }, store, rules, {}, FIGURE_AUTHORITY, { context });
}

for (const kind of ['midpoint', 'division'] as const)
  for (const nested of [false, true]) {
    it(`composes genuine ${nested ? 'auxiliary-parent' : 'native-parent'} ${kind} owners and every exposed cooutput through original checks`, () => {
      const f = fixture(kind, nested);
      const scope = createCheckedFragmentScope({ snapshot: f.left.snapshot, rules, authority: FIGURE_AUTHORITY, context });
      const left = scope.check(f.left.data),
        right = scope.check(f.right.data);
      expect(left.ok, left.ok ? '' : left.error).toBe(true);
      expect(right.ok, right.ok ? '' : right.error).toBe(true);
      if (!left.ok || !right.ok) throw Error('Genuine original-rule fragment rejected');
      const combined = scope.compose([left.fragment, right.fragment]);
      expect(combined.ok, combined.ok ? '' : combined.error).toBe(true);
      if (!combined.ok) throw Error(combined.error);
      const view = scope.inspect(combined.fragment);
      expect(view.applications).toHaveLength(f.left.data.applications.length);
      expect(view.constructions.filter((construction) => construction.point === f.point)).toHaveLength(1);
      const owner = view.applications.find((app) => app.introduces.includes(f.point))!;
      expect(owner.binding).toEqual(f.left.owner.binding);
      expect(owner.premises).toEqual(f.left.parentApps.map((app) => ref(app)));
      expect(view.applications.find((app) => app.rule === definitionBox.id)?.outputs).toEqual(f.left.box.outputs);
      expect(f.left.box.outputs.length).toBeGreaterThan(2);
      // Admission reports every old slot, including full bundles unrelated to the selected root.
      for (const app of f.right.data.applications)
        for (const from of ports(app)) {
          const binding = right.rebindings.find((entry) => entry.from.app === from.app && entry.from.output === from.output);
          expect(binding, `${app.rule} output ${from.output}`).toBeDefined();
          const target = view.applications.find((app) => app.id === binding!.to.app)!;
          expect(factKey(target.outputs[binding!.to.output])).toBe(from.fact);
        }
      const consumer = view.applications.find((app) => app.rule === incidenceDefinition.id)!;
      expect(consumer.premises).toEqual([ref(owner)]);
      expect(replayClosure(view.snapshot, view.applications, ref(consumer)).ok).toBe(true);
      expect(scope.check(scope.transfer(combined.fragment)).ok).toBe(true);
    });

    it(`continues competition from both ${nested ? 'auxiliary-parent' : 'native-parent'} ${kind} fragments when constructor discovery is unavailable`, () => {
      const f = fixture(kind, nested),
        goalClaim = f.left.consumer.outputs[0];
      const consumer = {
        ...incidenceDefinition,
        *propose(view: Parameters<typeof incidenceDefinition.propose>[0]) {
          if (view.spend() && view.facts.some((fact) => fact.key === ref(f.left.owner).fact))
            yield { binding: f.left.consumer.binding, premises: [ref(f.left.owner).fact] };
        },
      };
      const partial = (side: typeof f.left): CheckedFragmentData => ({
        ...side.data,
        applications: side.data.applications.filter((app) => app.id !== side.consumer.id),
        outputs: side.data.outputs.filter((port) => port.app !== side.consumer.id),
        required: [ref(side.owner)],
      });
      const plan: CompetitionPlan = {
        id: 'continued-original-constructor',
        snapshot: f.left.snapshot,
        rules: [consumer],
        continuation: [partial(f.left), partial(f.right)],
        goal: (claim) => factKey(claim) === factKey(goalClaim),
        goalPolicy: { id: 'actual-incidence', accept: () => true },
      };
      const run = (plan: CompetitionPlan) =>
        compete({
          plans: [plan],
          context,
          registry: rules,
          authority: FIGURE_AUTHORITY,
          renderPolicy: { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] },
          readValue: (_plan, claim) => (factKey(claim) === factKey(goalClaim) ? q('1') : null),
          equalValues: radEq,
        });
      expect(run({ ...plan, continuation: undefined }).status).toBe('not-found');
      const result = run(plan);
      expect(result.status, result.candidates?.continuationRefusals?.map((refusal) => refusal.reason).join()).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.proof.applications.filter((app) => app.introduces.includes(f.point))).toHaveLength(1);
      expect(result.proof.applications.find((app) => app.introduces.includes(f.point))!.binding).toEqual(f.left.owner.binding);
      expect(result.proof.applications.some((app) => app.rule === 'source.admit')).toBe(false);
      expect(result.attempts[0].execution?.continuation?.preparation.operations).toBeGreaterThan(0);
      expect(replay(result.snapshot, result.candidate, result.store, rules, {}, FIGURE_AUTHORITY, { context }).ok).toBe(true);
    });
  }

it('refuses noncomplementary directed division, coordinate aliases and changed authored metadata atomically', () => {
  const f = fixture('division', false),
    scope = createCheckedFragmentScope({ snapshot: f.left.snapshot, rules, authority: FIGURE_AUTHORITY, context });
  if (f.right.owner.binding.kind !== 'construction.division') throw Error('Expected division');
  const wrongBinding = { ...f.right.owner.binding, t: q('-1/4') };
  expect(constructionDivision.check(f.right.snapshot, wrongBinding, [])).toBeNull();
  const wrongClaim: Claim = { kind: 'division', point: f.point, a: wrongBinding.a, b: wrongBinding.b, t: wrongBinding.t };
  const wrong = application(f.right.snapshot, wrongBinding, [], [wrongClaim], [f.point]);
  expect(scope.check({ ...f.right.data, applications: [wrong], outputs: [ref(wrong)], required: [] }).ok).toBe(false);

  const midpoint = fixture('midpoint', false);
  const aliasDefinition = { kind: 'division', a: 'A', b: 'C', t: q('1/2') } as const;
  const aliasId = auxiliaryId(aliasDefinition),
    aliasSnapshot = constructorSnapshot([aliasDefinition]);
  expect(resolvePoint(midpoint.left.snapshot, midpoint.point)).toEqual(resolvePoint(aliasSnapshot, aliasId));
  expect(aliasId).not.toBe(midpoint.point);
  const { id: _id, ...source } = midpoint.right.snapshot;
  const forged = freezeSnapshot({
    ...source,
    points: { ...source.points, [midpoint.point]: { origin: 'auxiliary', definition: aliasDefinition } },
  });
  const midpointScope = createCheckedFragmentScope({ snapshot: midpoint.left.snapshot, rules, authority: FIGURE_AUTHORITY, context });
  expect(midpointScope.check({ ...midpoint.right.data, snapshot: forged }).ok).toBe(false);
  for (const override of [{ name: 'Different teacher name' }, { preferredName: 7 }]) {
    const { id: _id, ...source } = f.right.snapshot;
    const snapshot = freezeSnapshot({
      ...source,
      points: { ...source.points, [f.point]: { ...source.points[f.point], ...JSON.parse(JSON.stringify(override)) } },
    });
    expect(scope.check({ ...f.right.data, snapshot }).ok).toBe(false);
  }
  // All failed admissions leave the original checked namespace usable.
  expect(scope.check(f.left.data).ok).toBe(true);
});
