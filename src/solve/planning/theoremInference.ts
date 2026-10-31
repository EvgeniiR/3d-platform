/** Relevance and output roles are consumed from each original registered theorem declaration. */
import { factShape } from '../claim/factShape';
import { isImmutableData } from '../claim/identity';
import { bindingDependencies, claimDependencies } from '../claim/objectDependencies';
import { planeDependencies } from '../claim/planes';
import { definitionParents } from '../claim/truth';
import { definitionEvidenceKinds } from '../definitions/declarations';
import { sourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import type { Claim, ClaimPattern, ProofSnapshot, RuleBinding, RuleId, RuleRegistry } from '../claim/types';
import type { RuleDemand } from './demandTypes';
type Kind = Claim['kind'];
// Existence evidence is declared by the common definition package.
const EXISTENCE = definitionEvidenceKinds;

export function schoolInference(
  snapshot: ProofSnapshot,
  demands: readonly RuleDemand[],
  registry: RuleRegistry,
  goals: readonly ClaimPattern[] = [],
  known: readonly ClaimPattern[] = [],
) {
  const discovery = registry.flatMap((rule) => {
    const declared = rule.theorem;
    return declared?.outputKinds && declared.reads ? [{ rule: rule.id, outputs: declared.outputKinds, reads: declared.reads }] : [];
  });
  const targets = new Map<string, ClaimPattern>();
  const addTarget = (claim: ClaimPattern) => targets.set(factShape(claim), claim);
  goals.forEach(addTarget);
  known.forEach(addTarget);
  demands.forEach((demand) => {
    demand.facts.forEach(addTarget);
    (bindingOutputs(demand.binding, registry) ?? []).forEach(addTarget);
  });
  for (const target of [...targets.values()])
    if (target.kind === 'triangle-area-sq') {
      const [a, b, c] = target.triangle;
      for (const [u, v] of [
        [a, b],
        [a, c],
        [b, c],
      ])
        addTarget({ kind: 'length-sq', segment: [u, v] });
      for (const [at, u, v] of [
        [a, b, c],
        [b, a, c],
        [c, a, b],
      ])
        addTarget({ kind: 'orthogonal-directions', first: [at, u], second: [at, v] });
    }
  const registered = new Set(registry.map((rule) => rule.id));
  const needed = new Set<Kind>([...goals, ...demands.flatMap((demand) => demand.facts)].map((claim) => claim.kind));
  for (const demand of demands) discovery.find((entry) => entry.rule === demand.binding.kind)?.outputs.forEach((kind) => needed.add(kind));
  if (!needed.size)
    ['length-sq', 'orthogonal-directions', 'parallel-directions', 'triangle-area-sq'].forEach((kind) => needed.add(kind as Kind));
  const selected = new Map<RuleId, (typeof discovery)[number]>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of discovery) {
      if (!registered.has(entry.rule) || selected.has(entry.rule) || !entry.outputs.some((kind) => needed.has(kind))) continue;
      selected.set(entry.rule, entry);
      for (const kind of [...entry.reads, ...EXISTENCE]) needed.add(kind);
      changed = true;
    }
  }
  const points = new Set<string>(snapshot.admission?.selected ?? []),
    planes = new Set<string>();
  const collect = (dependencies: { readonly points: readonly string[]; readonly planes: readonly string[] }) => {
    dependencies.points.forEach((point) => points.add(point));
    dependencies.planes.forEach((plane) => planes.add(plane));
  };
  demands.forEach((demand) => {
    collect(bindingDependencies(snapshot, demand.binding, registry));
    demand.facts.forEach((claim) => collect(claimDependencies(snapshot, claim)));
  });
  [...goals, ...known].forEach((claim) => collect(claimDependencies(snapshot, claim)));
  if (!points.size && !planes.size) Object.values(snapshot.sources).forEach((source) => collect(claimDependencies(snapshot, source.claim)));
  const touches = (dependencies: { readonly points: readonly string[]; readonly planes: readonly string[] }) =>
    dependencies.points.some((point) => points.has(point)) || dependencies.planes.some((plane) => planes.has(plane));
  let previous = -1;
  while (previous !== points.size + planes.size) {
    previous = points.size + planes.size;
    for (const plane of planes) planeDependencies(snapshot, plane).forEach((point) => points.add(point));
    for (const point of points) {
      const record = snapshot.points[point];
      if (record) definitionParents(record.definition).forEach((parent) => points.add(parent));
    }
    for (const source of Object.values(snapshot.sources)) {
      const dependencies = claimDependencies(snapshot, source.claim);
      if (needed.has(source.claim.kind) && touches(dependencies)) collect(dependencies);
    }
  }
  const within = (dependencies: { readonly points: readonly string[]; readonly planes: readonly string[] }) =>
    dependencies.points.every((point) => points.has(point)) && dependencies.planes.every((plane) => planes.has(plane));
  function inScope(value: Claim | ClaimPattern | RuleBinding): boolean {
    return registry.some((rule) => rule.id === value.kind)
      ? within(bindingDependencies(snapshot, value as RuleBinding, registry))
      : within(claimDependencies(snapshot, value as ClaimPattern));
  }
  if (!demands.length)
    for (const goal of goals)
      if (goal.kind === 'length-sq') {
        const [a, b] = goal.segment;
        for (const at of points)
          if (at !== a && at !== b) {
            addTarget({ kind: 'length-sq', segment: [a, at] });
            addTarget({ kind: 'length-sq', segment: [b, at] });
            addTarget({ kind: 'orthogonal-directions', first: [at, a], second: [at, b] });
          }
      }
  // Original givens and zero-premise figure definitions dominate regenerations of their facts.
  // This is discovery pruning only: each published proof still admits and replays its own producer.
  const zero = new Set(Object.values(snapshot.sources).map((source) => factShape(source.claim)));
  for (const rule of registry) {
    if (rule.cost !== 0 || !selected.has(rule.id) || !rule.id.startsWith('definition.')) continue;
    const binding: RuleBinding | undefined =
      rule.id === 'definition.box' || rule.id === 'definition.prism' || rule.id === 'definition.octahedron'
        ? { kind: rule.id, source: 'figure', planes: sourceDeclarationPlanes(snapshot) }
        : undefined;
    if (!binding) continue;
    const checked = rule.check(snapshot, binding, []);
    if (checked && !checked.introduces.length) checked.outputs.forEach((claim) => zero.add(factShape(claim)));
  }
  const kinds = new Map<RuleId, readonly Kind[]>(
    [...selected].map(([rule, entry]) => [rule, entry.reads.length ? [...new Set([...entry.reads, ...EXISTENCE])] : []]),
  );
  const readKinds = (rule: RuleId): readonly Kind[] => kinds.get(rule) ?? [];
  const pendingKinds = new Set([...targets].filter(([key]) => !zero.has(key)).map(([, target]) => target.kind));
  return {
    rules: new Map(
      [...selected].filter(([, entry]) => entry.rule.startsWith('definition.') || entry.outputs.some((kind) => pendingKinds.has(kind))),
    ),
    accepts(binding: RuleBinding) {
      const outputs = bindingOutputs(binding, registry);
      return outputs === undefined || outputs.some((claim) => targets.has(factShape(claim)) && !zero.has(factShape(claim)));
    },
    inScope,
    /** Fact kinds a rule's proposer reads; a rule that declares none reads no fact (existence evidence is a premise only of rules with premises). */
    readKinds,
    reads(rule: RuleId, claim: Claim) {
      return readKinds(rule).includes(claim.kind) && inScope(claim);
    },
    sources: Object.entries(snapshot.sources)
      .filter(([, source]) => needed.has(source.claim.kind) && inScope(source.claim))
      .map(([source]) => ({ binding: { kind: 'source.admit' as const, source }, facts: [] })),
  };
}

/** Value-free output roles come from the original registered theorem package. */
export function bindingOutputs(binding: RuleBinding, registry: RuleRegistry): readonly ClaimPattern[] | undefined {
  const outputs = registry.find((rule) => rule.id === binding.kind)?.theorem?.outputs;
  if (!outputs || !isImmutableData(binding)) return outputs?.(binding);
  let bindings = outputMemo.get(outputs);
  if (!bindings) outputMemo.set(outputs, (bindings = new WeakMap()));
  if (!bindings.has(binding)) bindings.set(binding, outputs(binding));
  return bindings.get(binding);
}
const outputMemo = new WeakMap<
  NonNullable<import('../claim/types').TheoremDeclaration['outputs']>,
  WeakMap<RuleBinding, readonly ClaimPattern[] | undefined>
>();
