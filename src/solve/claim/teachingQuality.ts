/** Experimental classroom-work features over complete checked DAGs; never an extraction lower bound. */
import { checkedTeachingArithmeticWork, type TeachingArithmeticWork } from './arithmeticWork';
import { compoundWork } from './compoundWork';
import { immutable, stableKey } from './identity';
import { ruleAllowed } from './policy';
import { PRICED_TOOL_RULES } from './toolClasses';
import { structuralIndex } from '../planning/structure/index';
import { describeTeachingMotifs, relatedTeachingGroups } from './teachingMotifs';
import { teachingProofSignature } from './teachingSignature';
import type { Claim, EvidenceRef, ProofSnapshot, ReplayedProof, RuleId, RuleRegistry, RuleSpec } from './types';
export type TeachingIdea =
  | 'construction'
  | 'parallel-ratio'
  | 'congruence-similarity'
  | 'right-triangle'
  | 'metric'
  | 'perpendicular-projection'
  | 'area'
  | 'volume'
  | 'classification'
  | 'boundary';
const GROUPS: readonly [TeachingIdea, readonly RuleId[]][] = [
  [
    'parallel-ratio',
    [
      'projection.parallel-line',
      'projection.parallel-segment',
      'section.thales',
      'section.thales-converse',
      'section.parallel-edge-cuts',
      'section.hexagonal-prism-midlevel',
      'section.triangle-scale',
      'section.scale-length',
      'section.scale-compose',
      'section.scale-as-division',
      'section.division-scale',
      'section.parallel-division-transfer',
      'section.midline-median',
      'section.diagonal-midpoints',
      'section.division-solve',
      'section.menelaus',
      'section.parallelogram-trace-direction',
      'section.parallelogram-trace-division',
      'section.plane-direction-transfer',
      'position.parallel-plane-traces',
      'section.nonparallel-transfer',
      'parallel.on-line',
      'parallel.transitive',
      'parallel.translation-composition',
      'regular.parallel-chords',
      'regular.opposite-sides',
      'regular.hexagon-directions',
      'regular.hexagon-centre-directions',
      'section.parallelogram-bimedian',
      'parallel.midpoint-transfer',
      'angle.scaled-rays',
      'angle.parallelogram-supplement',
      'section.parallel-intercept',
      'section.parallel-chord-intercept',
      'section.translated-chord-direction',
      'section.translated-chord-intercept',
      'regular.transversal-direction',
      'regular.transversal-division',
    ],
  ],
  [
    'congruence-similarity',
    [
      'similarity.parallel-division',
      'metric.congruent-right-triangles',
      'metric.equilateral-cevians',
      'metric.congruent-corner-cuts',
      'section.congruent-cevians',
      'section.pyramid-lateral-congruence',
      'section.pyramid-reflected-cut',
      'section.equal-length',
      'metric.equal-segment',
      'area.native-congruent-faces',
      'angle.equilateral',
      'angle.equilateral-median',
    ],
  ],
  [
    'right-triangle',
    [
      'pyramid.apothem-height',
      'pyramid.face-apothem',
      'pyramid.projected-median-length',
      'metric.pythagoras',
      'metric.pythagoras-leg',
      'metric.pythagoras-converse',
      'metric.isosceles-altitude',
      'angle.isosceles-apex',
      'metric.isosceles-trapezoid-altitude',
      'metric.right-triangle-altitude',
      'metric.right-triangle-offset-altitude',
      'metric.altitude-sine',
      'regular.inscribed-right-angle',
    ],
  ],
  [
    'metric',
    [
      'metric.translation-length',
      'square.midpoint-radius',
      'square.centre',
      'angle.line-plane-distance',
      'measure.trace-meeting',
      'structure.box-centre-frame',
      'metric.division-length',
      'metric.affine-length',
      'metric.division-pair',
      'metric.foot-line-lengths',
      'metric.parallel-heights',
      'metric.perpendicular-offset-length',
      'regular.radius',
      'regular.chord',
      'regular.central-angle',
      'regular.hexagon-short-chords',
      'regular.side-altitude',
      'regular.centre',
      'regular.diameter',
      'regular.hexagon-diameter',
      'section.cube-midpoint-chords',
      'centre.triangle-median',
      'centre.parallelogram-diagonals',
      'centre.medians-cross',
      'angle.cosine',
      'length.cosine',
      'angle.right-ratio',
      'angle.right-tangent',
      'measure.ratio-lengths',
      'measure.ratio-scale',
    ],
  ],
  [
    'perpendicular-projection',
    [
      'angle.line-plane-projection',
      'angle.line-plane-parallel',
      'octahedron.central-axes',
      'angle.line-plane-normal',
      'angle.dihedral-realization',
      'angle.dihedral-half-plane',
      'square.diagonals',
      'square.diagonal-directions',
      'distance.lines-plane',
      'distance.lines-parallel',
      'distance.lines-common-perpendicular',
      'polygon.projection-convex',
      'perpendicular.plane-direction',
      'perpendicular.two-directions',
      'perpendicular.bisector-plane',
      'incidence.normal-projection',
      'perpendicular.parallel-normal',
      'parallel.perpendicular-transfer',
      'perpendicular.three',
      'perpendicular.plane-section',
      'perpendicular.planes',
      'projection.foot-line',
      'projection.foot-plane',
      'projection.division',
      'projection.parallel-division',
      'distance.to-line',
      'distance.from-foot',
      'distance.perpendicular',
      'distance.zero',
      'distance.share-scale',
      'distance.affine-scale',
      'distance.equal-transfer',
      'distance.parallel-line',
      'distance.central-symmetry',
      'angle.area-projection',
      'angle.line-plane-section',
      'angle.planes',
      'angle.lines',
      'angle.linear-dihedral',
      'angle.rays-directions',
      'angle.lines-directions',
      'pyramid.height-direction',
      'pyramid.stated-height',
      'pyramid.stated-apothem',
    ],
  ],
  [
    'area',
    [
      'area.right-triangle',
      'area.base-altitude',
      'area.projected-right-triangle',
      'area.equilateral',
      'area.square-face-diagonals',
      'area.isosceles',
      'area.heron',
      'area.edge-scale',
      'area.common-angle',
      'area.triangle-homothety',
      'area.regular-fan',
      'area.regular-hexagon',
      'metric.altitude-area',
      'section.area-rectangle',
      'section.area-fan',
      'section.area-interior-fan',
      'section.area-partition',
      'section.area-corner-cuts',
      'section.area-triangle-cuts',
      'section.area-three-similar-cuts',
      'section.area-perpendicular-diagonals',
      'section.area-parallelogram',
      'section.area-trapezoid',
      'section.area-parallel-bases',
      'section.area-homothety',
      'section.area-projection',
      'section.area-trapezoid-strip',
      'section.polygon-partition',
    ],
  ],
  [
    'volume',
    [
      'solid.prism-volume',
      'solid.pyramid-volume',
      'solid.pyramid-stated-height-volume',
      'distance.lines-volume',
      'volume.box-corners',
      'volume.bipyramid-partition',
      'volume.pyramid-whole',
      'volume.pyramid-cut',
      'volume.pyramid-partition-ratio',
      'volume.selected-tetrahedron',
      'volume.tetrahedron-cut',
      'volume.partition-ratio',
      'volume.part-scale',
      'inverse.volume-length',
      'inverse.box-edge',
      'volume.base-height',
      'volume.trirectangular',
      'volume.affine-scale',
      'volume.bipyramid-sum',
      'volume.bipyramid-common-altitude',
      'distance.from-volume',
      'solid.tetrahedron-volume',
      'solid.octahedron-volume',
      'solid.surface-sum',
    ],
  ],
  [
    'classification',
    [
      'body.prism',
      'body.pyramid',
      'position.skew',
      'position.parallel-lines',
      'position.parallel-planes',
      'relation.pythagoras-exclusion',
      'relation.divided-chords-unequal',
      'section.shape',
      'section.parallelogram',
      'section.rhombus-diagonals',
      'section.kind-goal',
      'relation.equidistant-axis',
      'relation.hypotenuse-comparison',
      'relation.isosceles-nonorthogonal',
      'relation.nonorthogonal-transfer',
      'relation.plane-nonorthogonal',
      'relation.scaled-lengths-unequal',
    ],
  ],
  [
    'boundary',
    [
      'section.direction-transfer',
      'section.transversal-nonparallel',
      'centre.medians-nonparallel',
      'section.noncollinear-area',
      'section.boundary',
      'section.native-face',
      'section.direction-contained',
      'section.nonparallel',
      'section.thales-nonparallel',
      'section.noncollinear-transfer',
      'section.collinear-directions',
      'section.parallel-membership',
      'position.division-outside',
      'position.parallel-apart',
      'position.parallel-carrier-outside',
      'position.parallel-line-plane',
      'position.line-in-parallel-plane',
      'position.outside-spanned',
      'position.plane-directions',
      'section.noncollinear',
    ],
  ],
];
const IDEAS = new Map(GROUPS.flatMap(([idea, rules]) => rules.map((rule) => [rule, idea] as const)));
/**
 * General-purpose tools: arguments that work on any triangle, so a teacher uses them only when no structure of the figure
 * gives a shorter way (`claim/toolClasses.ts` classifies the rules). The feature counts their events; the weight decides
 * their price.
 */
const GENERAL_TOOLS: ReadonlySet<RuleId> = PRICED_TOOL_RULES;
const IDENTITIES: ReadonlySet<RuleId> = new Set(['area.triangle-polygon', 'section.area-goal']);
/** How the ledger classifies a rule's technique: a teaching idea, a construction, a definition/identity without work, or unmapped. */
export function teachingRuleCoverage(spec: Pick<RuleSpec, 'id' | 'family'>): TeachingIdea | 'definition' | 'identity' | 'unmapped' {
  if (spec.family === 'construction') return 'construction';
  const idea = IDEAS.get(spec.id);
  if (idea) return idea;
  if (spec.family === 'definition') return 'definition';
  return IDENTITIES.has(spec.id) ? 'identity' : 'unmapped';
}
interface TeachingEvent {
  readonly owner: string;
  readonly idea: TeachingIdea;
  readonly technique: RuleId;
  readonly premises: readonly EvidenceRef[];
  readonly witnesses: readonly Claim[];
}
interface TeachingIdeaMotif {
  readonly idea: TeachingIdea;
  readonly events: readonly number[];
  readonly applications: readonly string[];
}
export interface TeachingQuality {
  readonly manifest: 'teaching-work-v6';
  readonly status: 'measured' | 'incomplete';
  readonly events: readonly TeachingEvent[];
  readonly motifs: readonly TeachingIdeaMotif[];
  readonly arithmetic: TeachingArithmeticWork;
  readonly features: {
    readonly ideas: number;
    readonly transitions: number;
    readonly arithmetic: number;
    readonly construction: number;
    /** 1 when the proof has an event of a general-purpose tool (`GENERAL_TOOLS`), else 0: using one tool twice is not worse than once. */
    readonly general: number;
    /** 1 when the proof introduces an auxiliary point strictly outside the closed hull of the figure, else 0. */
    readonly exterior: number;
  };
  readonly sharedApplications: number;
  readonly unknown: readonly string[];
  readonly signature: string;
}
/** The candidate is ineligible for this objective (not merely unpriced): a competition rejects it. */
export class TeachingEligibilityError extends Error {}
/** Call after replay; all semantic motifs and their finite premise witnesses remain inspectable. */
export function checkedTeachingQuality(snapshot: ProofSnapshot, proof: ReplayedProof, registry: RuleRegistry): TeachingQuality {
  if (snapshot.id !== proof.snapshot || !proof.quality)
    throw new TeachingEligibilityError('Teaching features require a complete replayed quality ledger');
  const specs = new Map(registry.map((r) => [r.id, r])),
    unknown = new Set<string>(),
    events: TeachingEvent[] = [];
  const needed = new Set([stableKey([proof.root.app, proof.root.output])]);
  proof.applications.forEach((app) => app.premises.forEach((ref) => needed.add(stableKey([ref.app, ref.output]))));
  const motifs = describeTeachingMotifs(
    snapshot,
    proof,
    proof.applications.map((app) => [app.id]),
  );
  const byOwner = new Map<string, TeachingIdea[]>();
  for (let at = 0; at < proof.applications.length; at++) {
    const app = proof.applications[at],
      spec = specs.get(app.rule);
    if (!spec || !ruleAllowed(spec, proof.context)) throw new TeachingEligibilityError('Teaching rule outside checked context');
    const work = compoundWork(
      snapshot,
      app,
      app.outputs.filter((_, output) => needed.has(stableKey([app.id, output]))),
    );
    const techniques = app.binding.kind === 'section.area-fan' && app.binding.triangles.length === 1 ? [] : (work.techniques ?? [app.rule]);
    for (const technique of techniques) {
      // A technique named by a compound rule may belong to a theorem the competition's registry does not carry.
      const primitive = specs.get(technique);
      if (!primitive && !IDEAS.has(technique)) {
        unknown.add('technique:' + technique);
        continue;
      }
      const idea = primitive?.family === 'construction' ? 'construction' : IDEAS.get(technique);
      if (!idea) {
        if (primitive!.family !== 'definition' && !IDENTITIES.has(technique)) unknown.add('idea:' + technique);
        continue;
      }
      const roles = byOwner.get(app.id) ?? [];
      roles.push(idea);
      byOwner.set(app.id, roles);
      events.push({ owner: app.id, idea, technique, premises: app.premises, witnesses: motifs[at].witnesses });
    }
  }
  const consumers = new Map<string, Set<string>>();
  let transitions = 0;
  // Follow dependencies through inline definitions, so packaging cannot remove a transition.
  const frontier = new Map<string, ReadonlySet<TeachingIdea>>();
  for (const app of proof.applications) {
    const own = new Set(byOwner.get(app.id) ?? []),
      before = new Set<TeachingIdea>();
    for (const ref of app.premises) {
      consumers.set(ref.app, (consumers.get(ref.app) ?? new Set()).add(app.id));
      for (const idea of frontier.get(ref.app) ?? []) before.add(idea);
    }
    if (own.size) {
      for (const from of before) for (const to of own) if (from !== to) transitions++;
      frontier.set(app.id, own);
    } else frontier.set(app.id, before);
  }
  // Repeated instances of the same technique can teach one idea only when they
  // share an actual dependency or a checked comparison. All instances and their
  // arithmetic remain in the ledger; card boundaries never enter this grouping.
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  // Components of the dependency/comparison graph are independent of replay
  // order. Construction occurrences remain separate: equal coordinates do not
  // make two authored constructions the same work.
  const transports = new Set<RuleId>([
    'metric.equal-segment',
    'section.equal-length',
    'section.scale-as-division',
    'section.division-scale',
  ]);
  const parent = events.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < events.length; i++)
    for (let j = i + 1; j < events.length; j++) {
      const a = events[i],
        b = events[j];
      if (
        a.idea === 'construction' ||
        a.owner === b.owner ||
        a.idea !== b.idea ||
        (a.technique !== b.technique && !transports.has(a.technique) && !transports.has(b.technique))
      )
        continue;
      if (relatedTeachingGroups(proof, [archive.get(a.owner)!], [archive.get(b.owner)!])) parent[find(j)] = find(i);
    }
  // The incidence facts of one section boundary (a plane contains its points, lines are not parallel, a direction lies in a plane)
  // print as notes and lines of the construction and boundary cards, never as cards of their own, and incidence bookkeeping elsewhere
  // is free: they are one idea, whatever the number of corners.
  if (proof.applications.some((app) => app.rule === 'section.boundary')) {
    const incidence = events.flatMap((event, index) => (event.idea === 'boundary' ? [index] : []));
    for (const index of incidence.slice(1)) parent[find(index)] = find(incidence[0]);
  }
  const components = new Map<number, { idea: TeachingIdea; events: number[]; applications: string[] }>();
  events.forEach((event, index) => {
    const root = find(index);
    const group = components.get(root) ?? { idea: event.idea, events: [], applications: [] };
    group.events.push(index);
    group.applications.push(event.owner);
    components.set(root, group);
  });
  const ideaMotifs = [...components.values()];
  // An audit that cannot complete leaves the candidate unpriced, never ineligible.
  let arithmetic: TeachingArithmeticWork;
  try {
    arithmetic = checkedTeachingArithmeticWork(snapshot, proof.applications, proof.root);
  } catch (error) {
    arithmetic = {
      manifest: 'school-operation-dag-v3',
      operations: 0,
      fractions: 0,
      radicals: 0,
      work: 0,
      unknown: ['audit-failed'],
      failure: String(error),
    };
  }
  arithmetic.unknown.forEach((rule) => unknown.add('arithmetic:' + rule));
  const features = {
    ideas: ideaMotifs.length,
    transitions,
    arithmetic: arithmetic.work,
    construction: proof.quality.drawingComplexity,
    general: events.some((event) => GENERAL_TOOLS.has(event.technique)) ? 1 : 0,
    exterior: exteriorPoints(snapshot, proof).length ? 1 : 0,
  };
  return immutable({
    manifest: 'teaching-work-v6',
    status: unknown.size ? 'incomplete' : 'measured',
    events,
    motifs: ideaMotifs,
    arithmetic,
    features,
    sharedApplications: [...consumers.values()].filter((set) => set.size > 1).length,
    unknown: [...unknown].sort(),
    signature: teachingProofSignature(snapshot, proof),
  });
}
/** Auxiliary points introduced by the proof that lie strictly outside the closed hull of the figure (exact). */
export function exteriorPoints(snapshot: ProofSnapshot, proof: ReplayedProof): readonly string[] {
  const introduced = new Set(proof.applications.flatMap((app) => app.introduces));
  const outside = [...introduced].filter((id) => snapshot.points[id]?.origin === 'auxiliary');
  if (!outside.length) return [];
  const index = structuralIndex(snapshot);
  return outside.filter((id) => index.outside(id));
}
export type TeachingWeights = Readonly<Record<keyof TeachingQuality['features'], number>>;
/**
 * Weights of `teaching-work-v6`. The first four were fitted to agent-reviewed preferences between complete rivals on
 * polyhedral sections (a rectangle recognised as a rectangle, an auxiliary-point proof over a median/cosine chain, one coherent
 * argument over a long chain of unrelated ones). Every integer vector in 1..8 that reproduces all reviewed winners
 * weighs arithmetic at least twice the construction burden; this one sits well inside that region. The draft that
 * weighed arithmetic at 1 prefers the long arguments and is not the production objective. `general` and `exterior` are
 * presence penalties fitted on the rival pairs of the measurement grid: a detour through a general tool must lose to a
 * structural plan that prints at most one more step (the heaviest such margin is 28 points), so 30; an exterior point
 * costs about a construction, an idea and a transition, so 8.
 */
export const TEACHING_WEIGHTS: TeachingWeights = Object.freeze({
  ideas: 4,
  transitions: 2,
  arithmetic: 6,
  construction: 2,
  general: 30,
  exterior: 8,
});
/**
 * Family profile of the polyhedral section domains (D-100): a section proof builds trace points outside the solid and
 * closes in general triangles as a matter of course, so neither tool is priced; the other weights are the shared ones.
 */
export const SECTION_TEACHING_WEIGHTS: TeachingWeights = Object.freeze({ ...TEACHING_WEIGHTS, general: 0, exterior: 0 });
export function scoreTeachingQuality(
  quality: TeachingQuality,
  weights: TeachingWeights,
): { readonly score: number; readonly contributions: TeachingQuality['features'] } | null {
  for (const weight of Object.values(weights)) if (!Number.isSafeInteger(weight) || weight < 0) throw Error('Invalid teaching weight');
  if (quality.status !== 'measured' || quality.unknown.length) return null;
  const contributions = Object.fromEntries(
    Object.entries(quality.features).map(([key, value]) => [key, value * weights[key as keyof TeachingWeights]]),
  ) as unknown as TeachingQuality['features'];
  return { score: Object.values(contributions).reduce((a, b) => a + b, 0), contributions };
}

/**
 * How much teaching work each rule of a checked proof carries: the number of teaching events its applications own. An
 * audit that cannot complete reports no rule (the caller then has nothing to rank by), never a partial count.
 */
export function teachingEventsByRule(snapshot: ProofSnapshot, proof: ReplayedProof, registry: RuleRegistry): ReadonlyMap<RuleId, number> {
  const counts = new Map<RuleId, number>();
  try {
    const quality = checkedTeachingQuality(snapshot, proof, registry);
    const rules = new Map(proof.applications.map((app) => [app.id, app.rule]));
    for (const event of quality.events) {
      const rule = rules.get(event.owner);
      if (rule) counts.set(rule, (counts.get(rule) ?? 0) + 1);
    }
  } catch {
    counts.clear();
  }
  return counts;
}
