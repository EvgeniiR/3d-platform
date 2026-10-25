/**
 * The face-by-face walk of a certified trace construction. The trace method publishes the replayed school
 * proof; its construction is a walk over face planes, each trace with its reason (`traceConstruction`), and
 * stands before the metric part. The walk is shown only when it reaches the certified section: the same
 * route, the same corners at the same places under the same letters, and no letter naming two points;
 * a general source keeps the proof alone, which states the source's base premise before the first trace.
 */
import { plainName } from '../math/format';
import { vEq, type V3 } from '../math/vec3';
import type { PointId, ReplayedProof } from './claim/types';
import { letterBuiltPoints } from './cueLabels';
import { withDistinctTitles } from './restatedLines';
import { routeKey, type RouteCode } from './routes';
import { sectionTaskOrderFrame } from './sections/taskOrderFrame';
import type { ProofSnapshot } from './claim/types';
import { traceConstruction } from './traces';
import { proveTraceVertices } from './traceMeasurement';
import type { Solution, SolutionStep, SolveInput } from './types';

/** Rules whose conclusions are incidences of the construction: the walk states them face by face. */
const CONSTRUCTION_RULES = new Set([
  'section.native-face',
  'section.plane-definition',
  'section.parallel-membership',
  'section.boundary',
  'section.direction-contained',
  'section.direction-transfer',
  'section.plane-direction-transfer',
  'section.noncollinear',
  'section.noncollinear-transfer',
  'section.nonparallel',
  'section.nonparallel-transfer',
  'parallel.on-line',
  'parallel.transitive',
]);
const constructionRule = (rule: string) => /^(incidence|position|definition)\./.test(rule) || CONSTRUCTION_RULES.has(rule);
/** The contour step also prints the plane's own givens: they are the walk's first lines. */
const constructionBlock = (rules: readonly string[]) =>
  rules.every((rule) => constructionRule(rule) || (rule === 'source.admit' && rules.includes('section.boundary')));

interface CertifiedSection {
  readonly input: SolveInput;
  readonly snapshot: ProofSnapshot;
  readonly proof: ReplayedProof;
  readonly cycle: readonly PointId[];
  readonly route: RouteCode;
  /** Letters the published proof gave its auxiliary points, by point id. */
  readonly names: Readonly<Record<string, string>>;
  /** Printed block id → ids of the applications it prints. */
  readonly blocks: Readonly<Record<string, readonly string[]>>;
}

/** The walk's steps, or null when it does not describe exactly the certified construction. */
function certifiedWalk(section: CertifiedSection): SolutionStep[] | null {
  const { input, snapshot, proof, cycle, route } = section;
  // A general source states its base premise (a parallelogram) in the proof's own step, before any trace uses it.
  if (snapshot.figure?.kind === 'general-prism' || snapshot.figure?.kind === 'general-pyramid') return null;
  const frame = sectionTaskOrderFrame(input, snapshot, proof.points, cycle);
  if (!frame) return null;
  const construction = traceConstruction(input);
  if (!construction.ok) return null;
  const walked = construction.routes.find((candidate) => routeKey(candidate.code) === routeKey(route));
  if (!walked) return null;
  // The same section: every corner at the place of a certified one, under the letter the proof prints for it.
  const { polygon, labels } = construction;
  if (
    polygon.length !== frame.polygon.length ||
    !polygon.every((at, index) => {
      const mate = frame.polygon.findIndex((other) => vEq(other, at));
      return mate >= 0 && labels[index].display === frame.labels[mate].display;
    })
  )
    return null;
  // A letter names one point: the walk's auxiliary points never reuse a letter the proof gave to another place.
  const lettered = new Map<string, V3>();
  for (const [id, name] of Object.entries(section.names)) if (proof.points[id]) lettered.set(plainName(name), proof.points[id]);
  for (const point of walked.built) {
    const other = lettered.get(plainName(point.label.display));
    if (other && !vEq(other, point.at)) return null;
  }
  const steps = proveTraceVertices(input, walked);
  if (!steps || steps.at(-1)?.id !== 'traces-close') return null;
  return letterBuiltPoints(
    { steps } as Solution,
    (input.allPoints ?? []).map((point) => point.position),
  ).steps;
}

/** The id of the walk's last step: the applications of the steps it replaces are printed there. */
const WALK_CLOSE = 'traces-close';

/**
 * The printed steps that only restate incidences of the construction (and build nothing the walk has not built).
 * A step stays when an application it prints rests on one that a kept step prints, since the walk stands first.
 */
function restatingSteps(
  steps: readonly SolutionStep[],
  section: CertifiedSection,
  rules: ReadonlyMap<string, string>,
  walked: ReadonlySet<string>,
): Set<string> {
  const candidates = new Set(
    steps
      .filter((step) => {
        const ids = section.blocks[step.id];
        if (!ids?.length || !constructionBlock(ids.map((id) => rules.get(id) ?? ''))) return false;
        return [...(step.definedPoints ?? (step.defines ? [step.defines] : []))].every((name) => walked.has(plainName(name)));
      })
      .map((step) => step.id),
  );
  const owner = new Map(Object.entries(section.blocks).flatMap(([block, apps]) => apps.map((app) => [app, block] as const)));
  const premises = new Map(section.proof.applications.map((app) => [app.id, app.premises.map((ref) => ref.app)]));
  for (let changed = true; changed;) {
    changed = false;
    for (const id of [...candidates]) {
      const resting = section.blocks[id].some((app) =>
        (premises.get(app) ?? []).some((parent) => {
          const block = owner.get(parent);
          return block !== undefined && !candidates.has(block);
        }),
      );
      if (resting) {
        candidates.delete(id);
        changed = true;
      }
    }
  }
  return candidates;
}

/**
 * The published school solution with the certified walk before its metric part. The steps that only state
 * the incidences the walk has just derived are replaced by it (their applications are printed by its closing
 * step, so every application of the proof stays printed once) and a point the walk builds is defined once; the
 * solution is unchanged when the walk does not describe the certified section.
 */
export function withCertifiedTraceWalk(
  solution: Solution,
  section: CertifiedSection,
): { solution: Solution; blocks: Readonly<Record<string, readonly string[]>> } {
  const walk = certifiedWalk(section);
  if (!walk) return { solution, blocks: section.blocks };
  const rules = new Map(section.proof.applications.map((app) => [app.id, app.rule]));
  const walked = new Set(walk.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : [])).map(plainName));
  const restating = restatingSteps(solution.steps, section, rules, walked);
  // A solution of nothing but construction keeps its steps: the walk then only precedes them.
  const dropped = solution.steps.every((step) => restating.has(step.id)) ? new Set<string>() : restating;
  return withKept(solution, section, walk, walked, dropped);
}

function withKept(
  solution: Solution,
  section: CertifiedSection,
  walk: readonly SolutionStep[],
  walked: ReadonlySet<string>,
  dropped: ReadonlySet<string>,
): { solution: Solution; blocks: Readonly<Record<string, readonly string[]>> } {
  const once = (step: SolutionStep): SolutionStep => {
    const names = (step.definedPoints ?? (step.defines ? [step.defines] : [])).filter((name) => !walked.has(plainName(name)));
    const { defines: _defines, definedPoints: _definedPoints, ...plain } = step;
    const defined =
      step.defines === undefined && step.definedPoints === undefined
        ? step
        : { ...plain, ...(step.definedPoints ? { definedPoints: names } : names[0] === undefined ? {} : { defines: names[0] }) };
    if (!defined.dependsOn?.some((id) => dropped.has(id))) return defined;
    return { ...defined, dependsOn: [...new Set(defined.dependsOn.map((id) => (dropped.has(id) ? WALK_CLOSE : id)))] };
  };
  const order = new Map(section.proof.applications.map((app, index) => [app.id, index]));
  const blocks: Record<string, readonly string[]> = {};
  const moved: string[] = [];
  for (const [block, apps] of Object.entries(section.blocks)) {
    if (dropped.has(block)) moved.push(...apps);
    else blocks[block] = apps;
  }
  if (moved.length) blocks[WALK_CLOSE] = moved.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const rest = solution.steps.filter((step) => !dropped.has(step.id)).map(once);
  return { solution: { ...solution, steps: withDistinctTitles([...walk, ...rest]) }, blocks };
}
