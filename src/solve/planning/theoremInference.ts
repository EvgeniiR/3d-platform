/** Audited discovery dependencies, not theorem hypotheses: replay still checks every application. */
import { factShape } from '../claim/factShape';
import { canonicalLine, isImmutableData } from '../claim/identity';
import { planeDependencies } from '../claim/planes';
import type { Claim, ClaimPattern, ProofSnapshot, RuleBinding, RuleId, RuleRegistry } from '../claim/types';
import type { RuleDemand } from './demandTypes';

type Kind = Claim['kind'];
interface TheoremDiscovery {
  readonly rule: RuleId;
  readonly outputs: readonly Kind[];
  readonly reads: readonly Kind[];
}
const theorem = (rule: RuleId, outputs: readonly Kind[], reads: readonly Kind[]): TheoremDiscovery => ({ rule, outputs, reads });
/** Only fact-driven school proposers enter this profile; construction and source authority stay separate. */
const SCHOOL_DISCOVERY: readonly TheoremDiscovery[] = [
  theorem('definition.box', ['orthogonal-directions', 'parallel-directions', 'equal-directed-segments', 'line-perp-plane', 'in-plane'], []),
  theorem('definition.prism', ['parallel-directions', 'equal-directed-segments', 'line-perp-plane', 'in-plane'], []),
  theorem('definition.regular-base', ['regular-polygon', 'square', 'orthogonal-directions', 'in-plane'], []),
  theorem('definition.octahedron', ['regular-polygon', 'square', 'orthogonal-directions', 'in-plane'], []),
  theorem('projection.foot-line', ['foot-line'], ['on-line', 'orthogonal-directions']),
  theorem('distance.to-line', ['distance-to-line-sq'], ['on-line', 'foot-line', 'length-sq']),
  theorem('distance.perpendicular', ['distance-sq'], ['in-plane', 'line-perp-plane', 'length-sq']),
  theorem('distance.zero', ['distance-sq'], ['in-plane']),
  theorem('distance.central-symmetry', ['equal-plane-distances'], ['division', 'in-plane']),
  theorem('distance.equal-transfer', ['distance-sq'], ['equal-plane-distances', 'distance-sq']),
  theorem('distance.affine-scale', ['distance-sq'], ['division', 'in-plane', 'distance-sq']),
  theorem('distance.share-scale', ['distance-sq'], ['division', 'in-plane', 'distance-sq']),
  theorem('angle.equilateral', ['angle'], ['length-sq']),
  theorem('angle.cosine', ['angle'], ['length-sq']),
  theorem('angle.right-ratio', ['angle'], ['length-sq', 'orthogonal-directions']),
  theorem('angle.right-tangent', ['angle'], ['length-sq', 'orthogonal-directions']),
  theorem('angle.lines-directions', ['angle'], ['parallel-directions', 'equal-directed-segments', 'orthogonal-directions']),
  theorem('angle.rays-directions', ['angle'], ['division', 'parallel-directions', 'equal-directed-segments', 'orthogonal-directions']),
  theorem('perpendicular.planes', ['planes-perpendicular'], ['line-in-plane', 'line-perp-plane']),
  theorem('metric.pythagoras', ['length-sq'], ['orthogonal-directions', 'length-sq']),
  theorem('metric.pythagoras-leg', ['length-sq'], ['orthogonal-directions', 'length-sq']),
  theorem('metric.pythagoras-converse', ['orthogonal-directions'], ['length-sq']),
  theorem('metric.division-length', ['length-sq'], ['division', 'length-sq']),
  theorem('metric.affine-length', ['length-sq'], ['division', 'length-sq']),
  theorem('metric.division-pair', ['length-sq'], ['division', 'length-sq']),
  theorem('metric.isosceles-altitude', ['length-sq', 'orthogonal-directions'], ['division', 'length-sq']),
  theorem('metric.foot-line-lengths', ['length-sq', 'division'], ['foot-line', 'length-sq']),
  theorem('metric.right-triangle-altitude', ['length-sq'], ['foot-line', 'orthogonal-directions', 'length-sq']),
  theorem('metric.equal-segment', ['length-sq'], ['equal-directed-segments', 'length-sq']),
  theorem('section.scale-length', ['length-sq'], ['directed-scale', 'equal-directed-segments', 'length-sq']),
  theorem('area.right-triangle', ['triangle-area-sq'], ['orthogonal-directions', 'length-sq', 'convex-polygon']),
  theorem('area.base-altitude', ['triangle-area-sq'], ['on-line', 'orthogonal-directions', 'length-sq', 'convex-polygon']),
  theorem('area.equilateral', ['triangle-area-sq'], ['length-sq', 'convex-polygon']),
  theorem('area.heron', ['triangle-area-sq'], ['length-sq', 'convex-polygon']),
  theorem('incidence.definition', ['in-plane', 'on-line'], []),
  theorem('incidence.affine', ['in-plane', 'on-line'], ['division', 'in-plane', 'on-line']),
  theorem('incidence.line-in-plane', ['line-in-plane'], ['in-plane']),
  theorem('incidence.point-on-contained-line', ['in-plane'], ['on-line', 'line-in-plane']),
  theorem('parallel.on-line', ['parallel-directions'], ['on-line']),
  theorem('parallel.transitive', ['parallel-directions'], ['parallel-directions', 'directed-scale', 'equal-directed-segments']),
  theorem(
    'parallel.perpendicular-transfer',
    ['orthogonal-directions'],
    ['parallel-directions', 'equal-directed-segments', 'orthogonal-directions'],
  ),
  theorem('perpendicular.parallel-normal', ['line-perp-plane'], ['parallel-directions', 'equal-directed-segments', 'line-perp-plane']),
  theorem('perpendicular.plane-direction', ['orthogonal-directions'], ['line-perp-plane', 'line-in-plane']),
  theorem('perpendicular.two-directions', ['line-perp-plane'], ['orthogonal-directions', 'line-in-plane', 'on-line']),
];
// Any theorem may use these claims to justify the existence of its finite auxiliary objects.
const EXISTENCE: readonly Kind[] = ['division', 'foot-line', 'on-line', 'equal-directed-segments'];

export function schoolInference(
  snapshot: ProofSnapshot,
  demands: readonly RuleDemand[],
  registry: RuleRegistry,
  goals: readonly ClaimPattern[] = [],
) {
  const discovery =
    snapshot.figure?.kind === 'six-edge-tetrahedron'
      ? [
          ...SCHOOL_DISCOVERY.map((entry) =>
            entry.rule === 'definition.regular-base' ? { ...entry, reads: [...entry.reads, 'regular-tetrahedron' as const] } : entry,
          ),
          theorem('recognition.regular-tetrahedron', ['regular-tetrahedron'], ['length-sq']),
        ]
      : SCHOOL_DISCOVERY;
  const targets = new Map<string, ClaimPattern>();
  const addTarget = (claim: ClaimPattern) => targets.set(factShape(claim), claim);
  goals.forEach(addTarget);
  demands.forEach((demand) => {
    demand.facts.forEach(addTarget);
    (bindingOutputs(demand.binding) ?? []).forEach(addTarget);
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
  const selected = new Map<RuleId, TheoremDiscovery>();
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
  function collect(value: unknown): void {
    if (typeof value === 'string') {
      if (snapshot.points[value]) points.add(value);
      if (snapshot.planes[value]) planes.add(value);
    } else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object')
      for (const [key, item] of Object.entries(value)) if (!['kind', 'value', 't', 'scale'].includes(key)) collect(item);
  }
  demands.forEach((demand) => {
    collect(demand.binding);
    demand.facts.forEach(collect);
  });
  goals.forEach(collect);
  if (!points.size && !planes.size) {
    // Standalone source snapshots have no task admission; their finite source inventory defines the scope.
    Object.values(snapshot.sources).forEach((source) => collect(source.claim));
  }
  function touches(value: unknown): boolean {
    if (typeof value === 'string') return points.has(value) || planes.has(value);
    if (Array.isArray(value)) return value.some(touches);
    if (value && typeof value === 'object')
      return Object.entries(value).some(([key, item]) => !['kind', 'value', 't', 'scale'].includes(key) && touches(item));
    return false;
  }
  let previous = -1;
  while (previous !== points.size + planes.size) {
    previous = points.size + planes.size;
    for (const plane of planes) planeDependencies(snapshot, plane).forEach((point) => points.add(point));
    for (const point of points) collect(snapshot.points[point]?.definition);
    // A goal segment may need a third vertex supplied by its given lengths or right angle.
    // Expand through the finite source inventory, never arbitrary coordinate witnesses.
    for (const source of Object.values(snapshot.sources)) if (needed.has(source.claim.kind) && touches(source.claim)) collect(source.claim);
  }
  function inScope(value: unknown): boolean {
    if (typeof value === 'string') return (!snapshot.points[value] || points.has(value)) && (!snapshot.planes[value] || planes.has(value));
    if (Array.isArray(value)) return value.every(inScope);
    if (value && typeof value === 'object')
      return Object.entries(value).every(([key, item]) => ['kind', 'value', 't', 'scale'].includes(key) || inScope(item));
    return true;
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
        ? { kind: rule.id, source: 'figure' }
        : undefined;
    if (!binding) continue;
    const checked = rule.check(snapshot, binding, []);
    if (checked && !checked.introduces.length) checked.outputs.forEach((claim) => zero.add(factShape(claim)));
  }
  const pendingKinds = new Set([...targets].filter(([key]) => !zero.has(key)).map(([, target]) => target.kind));
  return {
    rules: new Map(
      [...selected].filter(([, entry]) => entry.rule.startsWith('definition.') || entry.outputs.some((kind) => pendingKinds.has(kind))),
    ),
    accepts(binding: RuleBinding) {
      const outputs = bindingOutputs(binding);
      return outputs === undefined || outputs.some((claim) => targets.has(factShape(claim)) && !zero.has(factShape(claim)));
    },
    inScope,
    reads(rule: RuleId, claim: Claim) {
      const entry = selected.get(rule);
      return !!entry && (entry.reads.includes(claim.kind) || EXISTENCE.includes(claim.kind)) && inScope(claim);
    },
    sources: Object.entries(snapshot.sources)
      .filter(([, source]) => needed.has(source.claim.kind) && inScope(source.claim))
      .map(([source]) => ({ binding: { kind: 'source.admit' as const, source }, facts: [] })),
  };
}

/** Value-free output roles for the audited profile, used before a proposal reaches proof search. */
export function bindingOutputs(binding: RuleBinding): readonly ClaimPattern[] | undefined {
  // The same frozen demand binding is asked for its outputs by every plan and every filter pass.
  if (!isImmutableData(binding)) return computeBindingOutputs(binding);
  if (!outputMemo.has(binding)) outputMemo.set(binding, computeBindingOutputs(binding));
  return outputMemo.get(binding);
}
const outputMemo = new WeakMap<object, readonly ClaimPattern[] | undefined>();
function computeBindingOutputs(binding: RuleBinding): readonly ClaimPattern[] | undefined {
  const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
  switch (binding.kind) {
    case 'regular.chord':
      return [length(binding.first, binding.second)];
    case 'regular.radius':
      return [length(binding.centre, binding.vertex)];
    case 'regular.side-altitude':
      return [length(binding.vertex, binding.foot)];
    case 'metric.pythagoras':
      return [length(binding.a, binding.b)];
    case 'metric.pythagoras-leg':
      return [length(binding.at, binding.b)];
    case 'metric.pythagoras-converse':
      return [{ kind: 'orthogonal-directions', first: [binding.at, binding.a], second: [binding.at, binding.b] }];
    case 'metric.division-length':
      return [length(binding.point, binding.a), length(binding.point, binding.b)];
    case 'metric.affine-length':
      return [length(binding.point, binding.vertex)];
    case 'metric.division-pair':
      return [length(binding.first, binding.second)];
    case 'metric.isosceles-altitude':
      return [
        length(binding.vertex, binding.midpoint),
        { kind: 'orthogonal-directions', first: [binding.vertex, binding.midpoint], second: [binding.a, binding.b] },
      ];
    case 'metric.foot-line-lengths':
      return [length(binding.point, binding.foot), length(binding.a, binding.foot), length(binding.b, binding.foot)];
    case 'metric.right-triangle-altitude':
      return [length(binding.at, binding.foot)];
    case 'metric.equal-segment':
      return [{ kind: 'length-sq', segment: binding.second }];
    case 'section.scale-length':
      return [{ kind: 'length-sq', segment: binding.first }];
    case 'area.right-triangle':
    case 'area.base-altitude':
    case 'area.equilateral':
    case 'area.heron':
      return [{ kind: 'triangle-area-sq', triangle: binding.triangle }];
    case 'incidence.definition':
    case 'incidence.affine':
      return [
        binding.carrier.kind === 'line'
          ? { kind: 'on-line', point: binding.point, line: binding.carrier.line }
          : { kind: 'in-plane', point: binding.point, plane: binding.carrier.plane },
      ];
    case 'incidence.line-in-plane':
      return [{ kind: 'line-in-plane', line: binding.line, plane: binding.plane }];
    case 'incidence.point-on-contained-line':
      return [{ kind: 'in-plane', point: binding.point, plane: binding.plane }];
    case 'parallel.on-line':
    case 'parallel.transitive':
      return [{ kind: 'parallel-directions', first: binding.first, second: binding.second }];
    case 'parallel.perpendicular-transfer':
      return [{ kind: 'orthogonal-directions', first: binding.normal, second: binding.second }];
    case 'perpendicular.parallel-normal':
    case 'perpendicular.two-directions':
      return [{ kind: 'line-perp-plane', line: binding.line, plane: binding.plane }];
    case 'perpendicular.plane-direction':
      return [{ kind: 'orthogonal-directions', first: binding.normal, second: binding.line }];
    case 'perpendicular.planes':
      return [{ kind: 'planes-perpendicular', first: binding.first, second: binding.second }];
    case 'projection.foot-line':
      return [{ kind: 'foot-line', point: binding.point, line: binding.line, foot: binding.foot }];
    case 'distance.to-line':
      return [{ kind: 'distance-to-line-sq', point: binding.point, line: binding.line }];
    case 'distance.zero':
    case 'distance.perpendicular':
      return [{ kind: 'distance-sq', point: binding.point, plane: binding.plane }];
    case 'distance.affine-scale':
      return [{ kind: 'distance-sq', point: binding.inverse ? binding.b : binding.point, plane: binding.plane }];
    case 'distance.share-scale':
      return [{ kind: 'distance-sq', point: binding.point, plane: binding.plane }];
    case 'angle.equilateral':
    case 'angle.cosine':
    case 'angle.right-ratio':
    case 'angle.right-tangent':
    case 'angle.rays-directions':
      return [{ kind: 'angle', target: { kind: 'rays', at: binding.at, first: binding.a, second: binding.b } }];
    case 'angle.lines-directions':
      return [{ kind: 'angle', target: { kind: 'lines', first: binding.first, second: binding.second } }];
    case 'definition.box':
    case 'definition.prism':
    case 'definition.octahedron':
    case 'definition.regular-base':
      return undefined;
    default:
      return [];
  }
}
