import { expect, it } from 'vitest';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { definitionBox } from '../rules/definitionBoxPrism';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { constructionDivision } from '../rules/regularMetric';
import { incidenceDefinition } from '../rules/pilotIncidence';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { createLiveInferenceExtraction } from './liveInferenceExtraction';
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
    return { snapshot, box, owner, parentApps, consumer, applications: program.applications };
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

function checkedSupports(workspace: ReturnType<typeof createInferenceWorkspace>, roots: readonly number[]) {
  const cursor = createLiveInferenceExtraction(workspace, () => roots, { depth: 16 });
  cursor.close();
  const supports = [];
  for (let turn = 0; turn < 10000; turn++) {
    const next = cursor.advance(64);
    if (next.support) supports.push(next.support);
    if (next.status !== 'running') {
      expect(next.status).toBe('exhausted');
      return supports;
    }
  }
  throw Error('Constructor support extraction did not settle');
}

for (const kind of ['midpoint', 'division'] as const)
  for (const nested of [false, true]) {
    it(`checks every genuine ${nested ? 'auxiliary-parent' : 'native-parent'} ${kind} cooutput in both directed representations`, () => {
      const f = fixture(kind, nested);
      for (const side of [f.left, f.right]) {
        expect(side.box.outputs.length).toBeGreaterThan(2);
        for (const app of side.applications)
          for (const output of ports(app)) expect(replayClosure(side.snapshot, side.applications, output).ok).toBe(true);
        if (side.owner.binding.kind !== 'construction.midpoint' && side.owner.binding.kind !== 'construction.division')
          throw Error('Original constructor binding expected');
        expect(side.owner.premises).toEqual(
          [side.owner.binding.a, side.owner.binding.b].flatMap((point) =>
            side.parentApps.filter((app) => app.introduces.includes(point)).map((app) => ref(app)),
          ),
        );
        expect(side.consumer.premises).toEqual([ref(side.owner)]);
      }
      for (const app of f.right.applications) {
        const corresponding = f.left.applications.find(
          (candidate) => candidate.rule === app.rule && candidate.introduces.every((point) => app.introduces.includes(point)),
        )!;
        expect(new Set(app.outputs.map(factKey))).toEqual(new Set(corresponding.outputs.map(factKey)));
      }
    });

    it(`rechecks ${nested ? 'auxiliary-parent' : 'native-parent'} ${kind} bindings in an owned workspace without importing proof authority`, () => {
      const f = fixture(kind, nested);
      const workspace = createInferenceWorkspace(f.left.snapshot, context, rules, FIGURE_AUTHORITY);
      // Bindings and semantic premise roles are requests; every row is checked again by its original theorem.
      for (const side of [f.left, f.right])
        for (const app of side.applications) {
          const premises = app.premises.map((port) => workspace.fact(port.fact));
          expect(premises.every((fact) => fact !== undefined)).toBe(true);
          const checked = workspace.intern(app.binding, premises as number[]);
          expect(checked).not.toBeNull();
          if (!checked) throw Error('Original constructor checker refused an equivalent binding');
          expect(checked.edge.outputs.map((fact) => factKey(workspace.facts[fact]))).toEqual(app.outputs.map(factKey));
        }
      const goal = workspace.fact(factKey(f.left.consumer.outputs[0]))!;
      const supports = checkedSupports(workspace, [goal]);
      expect(supports.length).toBeGreaterThan(0);
      for (const support of supports) {
        const concrete = workspace.materialize(support);
        const checked = replay(workspace.snapshot, concrete.candidate, concrete.store, rules, {}, FIGURE_AUTHORITY, { context });
        expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
        if (!checked.ok) throw Error(checked.error);
        expect(checked.proof.applications.filter((app) => app.introduces.includes(f.point))).toHaveLength(1);
        expect(checked.proof.applications.some((app) => app.rule === 'source.admit')).toBe(false);
        const owner = checked.proof.applications.find((app) => app.introduces.includes(f.point))!;
        expect(owner.outputs.map(factKey)).toEqual(f.left.owner.outputs.map(factKey));
      }
    });
  }

it('rejects noncomplementary directed division, coordinate aliases and stale authored metadata', () => {
  const f = fixture('division', false);
  const workspace = createInferenceWorkspace(f.left.snapshot, context, rules, FIGURE_AUTHORITY);
  if (f.right.owner.binding.kind !== 'construction.division') throw Error('Expected division');
  const wrongBinding = { ...f.right.owner.binding, t: q('-1/4') };
  expect(constructionDivision.check(f.right.snapshot, wrongBinding, [])).toBeNull();
  expect(workspace.intern(wrongBinding, [])).toBeNull();
  const wrongClaim: Claim = { kind: 'division', point: f.point, a: wrongBinding.a, b: wrongBinding.b, t: wrongBinding.t };
  const wrong = application(f.right.snapshot, wrongBinding, [], [wrongClaim], [f.point]);
  expect(replayClosure(f.right.snapshot, [wrong], ref(wrong)).ok).toBe(false);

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
  expect(replayClosure(forged, midpoint.right.applications, ref(midpoint.right.consumer)).ok).toBe(false);
  for (const override of [{ name: 'Different teacher name' }, { preferredName: 7 }]) {
    const { id: _id, ...source } = f.right.snapshot;
    const snapshot = freezeSnapshot({
      ...source,
      points: { ...source.points, [f.point]: { ...source.points[f.point], ...JSON.parse(JSON.stringify(override)) } },
    });
    expect(workspace.matches(snapshot, context, rules, FIGURE_AUTHORITY)).toBe(false);
    expect(replayClosure(snapshot, f.right.applications, ref(f.right.consumer)).ok).toBe(false);
  }
  // Rejected bindings and foreign records leave the original checked namespace usable.
  const checked = workspace.intern(f.left.owner.binding, []);
  expect(checked).not.toBeNull();
  if (!checked) throw Error('Original division refused after negative checks');
  const retained = checkedSupports(workspace, [checked.edge.outputs[0]]);
  expect(retained.length).toBeGreaterThan(0);
  for (const support of retained) {
    const concrete = workspace.materialize(support);
    expect(replay(workspace.snapshot, concrete.candidate, concrete.store, rules, {}, FIGURE_AUTHORITY, { context }).ok).toBe(true);
  }
});
