import { scaledBaseTraceGroups, scaledBaseTraceReading, type ScaledBaseAltitude } from './scaledBaseTraceReading';
import { hexagonalPrismMidlevelGroups, hexagonalPrismMidlevelReading } from './hexagonalPrismMidlevelReading';
import { homotheticBaseGroups, homotheticBaseReading } from './homotheticSectionReading';
import { centralDiagonalTraceReading } from './centralDiagonalTraceReading';
import { interiorMidpointSideReading, interiorMidpointTraceGroups, interiorMidpointTraceReading } from './interiorMidpointTraceReading';
import { rightTriangleSectionGroups } from './sectionRightTriangleReading';
import { translatedBaseTraceGroups } from './translatedBaseTraceReading';
/** A face trace is one drawing action together with the proof that its intersection hits the named edge or extension. */
import { tr } from '../../i18n/messages';
import { radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, RAD_ZERO, radAbs, radDiv, radEq, radFromRat, radMul, radSign, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { dividedSubstitutionTex } from '../helpers';
import { presentationView, type PresentationView } from '../planning/techniques/presentationView';
import { directedScaleValue } from '../rules/sectionRatios';
import { sameLine } from '../rules/pilotIncidence';
import { midpointOfParallelTrace } from '../rules/sectionParallelogramTrace';
import { interiorCevians } from './interiorCevians';
import { factKey } from './identity';
import { menelausReading } from './menelausReading';
import { parallelTracePairs, sameParallelTrace } from './commonCutIntroductions';
import { reflectedCutReading } from './reflectedCutReading';
import { parallelCutChainReading, parallelCutTrapezoidGroups } from './parallelCutChainReading';
import { sectionKindLabel } from './schoolProofNames';
import { projectedSectionAreaGroups, projectedSectionAreaReading } from './projectedSectionAreaReading';
import { pyramidTrapezoidGroups, pyramidTrapezoidReading } from './pyramidTrapezoidReading';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Application, Claim, EvidenceRef, LineRef, ReplayedProof, RuleBinding, Triple } from './types';

const placementRules = new Set([
  'section.parallelogram-trace-division',
  'section.menelaus',
  'section.scale-as-division',
  'section.translated-chord-intercept',
  'section.pyramid-reflected-cut',
]);

/** Complete each face cut before moving from the boundary to angle and projection work. */
function projectedMidpointTraceGroups(proof: ReplayedProof) {
  const view = presentationView(proof);
  if (view.root.binding.kind !== 'section.area-goal') return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const [projection] = view.parentsOf(view.root, 'polygon-area-sq');
  if (boundary?.binding.kind !== 'section.boundary' || projection?.binding.kind !== 'section.area-projection') return;
  const half = radFromRat(rat(1, 2));
  const cuts = view
    .parentsOf(boundary, 'division')
    .filter(
      (app) =>
        app.binding.kind === 'section.parallelogram-trace-division' &&
        app.outputs.some((claim) => claim.kind === 'division' && radEq(claim.t, half)),
    );
  if (cuts.length !== 2) return;
  const extensions = cuts.map((app) => view.parentsOf(app, 'division').find((parent) => parent.rule === 'regular.transversal-division'));
  if (!extensions[0] || !extensions[1] || extensions[0] === extensions[1]) return;
  const lead = view.parentsOf(boundary, 'in-plane').find((app) => app.binding.kind === 'section.parallel-membership');
  if (lead?.binding.kind !== 'section.parallel-membership') return;
  const edge = [lead.binding.through, lead.binding.point];
  const first = extensions.findIndex((app) => {
    const binding = app?.binding;
    return (
      binding?.kind === 'regular.transversal-division' &&
      [binding.first, binding.second].some((line) => edge.every((point) => line.includes(point)))
    );
  });
  if (first < 0) return;
  const [planes] = view.parentsOf(projection, 'angle');
  const [linear] = planes ? view.parentsOf(planes, 'angle') : [];
  const [angle] = linear ? view.parentsOf(linear, 'angle') : [];
  const [base] = view.parentsOf(projection, 'polygon-area-sq');
  if (linear?.binding.kind !== 'angle.linear-dihedral' || angle?.binding.kind !== 'angle.right-ratio' || !base) return;
  const geometry = view.parents(linear).filter((app) => app.id !== angle.id);
  const feet = view.parentsOf(projection, 'foot-plane');
  return view.stages(
    [lead, extensions[first]!],
    [cuts[first]],
    [extensions[1 - first]!],
    [cuts[1 - first]],
    [boundary],
    geometry,
    [angle],
    [base],
    feet,
    [view.root],
  );
}

const half = radFromRat(rat(1, 2));
const halfDivision = (claim: Claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && radEq(claim.t, half);

/** Close the boundary before measuring or classifying the section. */
function parallelFaceLandingGroups(view: PresentationView) {
  const goal = view.root.binding;
  const kind = goal.kind === 'section.kind-goal' && goal.value === 'rectangle';
  if (!kind && goal.kind !== 'section.area-goal') return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const [area] = view.parentsOf(view.root, 'polygon-area-sq');
  if (boundary?.binding.kind !== 'section.boundary' || (!kind && area?.binding.kind !== 'section.area-rectangle')) return;
  const isDivision = (claim: Claim) => (kind ? claim.kind === 'division' && interior(claim.t) : halfDivision(claim));
  const placement = view
    .parentsOf(boundary, 'division')
    .find(
      (app) =>
        app.binding.kind === 'section.parallel-intercept' &&
        app.outputs.some(isDivision) &&
        app.premises.some((ref) => isDivision(view.archive.get(ref.app)!.outputs[ref.output])),
    );
  if (placement?.binding.kind !== 'section.parallel-intercept') return;
  const { h, m } = placement.binding;
  const membership = view
    .parentsOf(boundary, 'in-plane')
    .find(({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === m && binding.through === h);
  const [transfer] = membership ? view.parentsOf(membership, 'direction-in-plane') : [];
  const meet = view
    .parentsOf(placement, 'on-line')
    .find(({ binding }) => binding.kind === 'construction.parallel-intersection' && binding.point === m && binding.through === h);
  if (
    !membership ||
    transfer?.binding.kind !== 'section.direction-transfer' ||
    !meet ||
    !view.parentsOf(transfer, 'parallel-directions').some(({ rule }) => rule === 'definition.box')
  )
    return;
  if (kind) {
    const [shape] = view.parentsOf(view.root, 'shape');
    const [parallel] = shape ? view.parentsOf(shape, 'shape') : [];
    const [right] = shape ? view.parentsOf(shape, 'orthogonal-directions') : [];
    if (
      shape?.binding.kind !== 'section.shape' ||
      shape.binding.property !== 'rectangle' ||
      parallel?.binding.kind !== 'section.shape' ||
      parallel.binding.property !== 'parallelogram' ||
      !view.parentsOf(parallel, 'parallel-directions').every(({ rule }) => rule === 'position.parallel-plane-traces') ||
      right?.binding.kind !== 'perpendicular.plane-direction' ||
      !view.parentsOf(right, 'line-perp-plane').some(({ rule }) => rule === 'definition.box')
    )
      return;
    return view.stages([membership, placement], [boundary], [view.root]);
  }
  if (!area) return;
  return view.stages([membership, placement], [boundary], view.parentsOf(area, 'shape'), view.parentsOf(area, 'length-sq'), [view.root]);
}

/** Find a base chord and the two adjacent face traces that it locates. */
function exteriorChordTraceGroups(view: PresentationView, boundary: Application) {
  if (view.root.binding.kind !== 'section.kind-goal' || view.root.binding.value !== 'parallelogram') return;
  const plane = view.root.binding.plane;
  const chord = view
    .bound('section.parallel-chord-intercept')
    .find(({ binding }) =>
      view.bound('section.parallel-membership').some(({ binding: member }) => member.plane === plane && member.point === binding.point),
    );
  if (!chord) return;
  const membership = (point: string) =>
    view.bound('section.parallel-membership').find(({ binding }) => binding.point === point && binding.plane === plane)?.app;
  const start = membership(chord.binding.through);
  const base = membership(chord.binding.point);
  const shares = view.parentsOf(boundary, 'division');
  const rear = shares.find(
    ({ binding, outputs }) =>
      binding.kind === 'section.parallelogram-trace-division' &&
      binding.mode === 'opposite' &&
      binding.first === chord.binding.through &&
      outputs.some(halfDivision),
  );
  const front = shares.find(
    (app) =>
      app.binding.kind === 'section.scale-as-division' &&
      view
        .parentsOf(boundary, 'in-plane')
        .some(
          ({ binding }) =>
            binding.kind === 'section.parallel-membership' &&
            binding.through === chord.binding.point &&
            app.outputs.some((claim) => claim.kind === 'division' && claim.point === binding.point),
        ),
  );
  const end = shares.find(
    ({ binding }) =>
      binding.kind === 'section.parallelogram-trace-division' && binding.mode === 'adjacent' && binding.first === chord.binding.point,
  );
  if (!start || !base || !rear || !front || !end) return;
  const groups = view.stages([start], [rear], [base, chord.app], [front], [end], [boundary], [view.root]);
  return groups.every((group) => view.introductions(group) <= 1) ? groups : undefined;
}

type RightTriangleComparison = Extract<RuleBinding, { kind: 'metric.congruent-right-triangles' }>;

/** Each compared right triangle consists of two adjacent edges of a different face. */
function comparedFaceDiagonals(
  boundary: Extract<RuleBinding, { kind: 'section.boundary' }>,
  comparisons: readonly RightTriangleComparison[],
) {
  const { cycle, faces } = boundary;
  if (comparisons.length !== 2 || cycle.length !== 3 || faces.length !== cycle.length || faces.some((face) => face.length !== 4)) return;
  const triangles = comparisons.flatMap(({ first, second }) => [first, second]);
  const diagonals = cycle.map((a, i) => {
    const end = cycle[(i + 1) % cycle.length];
    const triangle = triangles.find(([, u, v]) => sameLine([a, end], [u, v]));
    const face = faces[i];
    if (!triangle || !face.includes(triangle[0]) || face[(face.indexOf(a) + 2) % 4] !== end) return;
    return { triangle, face };
  });
  if (diagonals.every((entry) => entry !== undefined)) return diagonals;
}

function separateTraceConstructionGroups(proof: ReplayedProof, ancestry: ReadonlyMap<string, ReadonlySet<string>>) {
  const result = proof.applications.find((app) => app.id === proof.root.app);
  const root = result?.binding;
  const ancestors = ancestry.get(proof.root.app);
  const boundary =
    root?.kind === 'section.kind-goal' || root?.kind === 'section.area-goal'
      ? proof.applications.find((app) => app.binding.kind === 'section.boundary' && ancestors?.has(app.id))
      : undefined;
  const homothetic =
    root?.kind === 'section.kind-goal' &&
    root.value === 'isosceles-triangle' &&
    proof.applications.some((app) => app.rule === 'section.homothetic-lateral-edges');
  const pyramid = pyramidTrapezoidGroups(proof);
  if (pyramid) return pyramid;
  if (root?.kind === 'section.area-goal')
    return (
      (boundary && interiorMidpointTraceGroups(presentationView(proof), boundary, ancestry)) ??
      homotheticBaseGroups(presentationView(proof)) ??
      scaledBaseTraceGroups(proof) ??
      translatedBaseTraceGroups(proof) ??
      rightTriangleSectionGroups(proof) ??
      parallelCutTrapezoidGroups(presentationView(proof)) ??
      hexagonalPrismMidlevelGroups(presentationView(proof)) ??
      projectedMidpointTraceGroups(proof) ??
      projectedSectionAreaGroups(proof, ancestry) ??
      parallelFaceLandingGroups(presentationView(proof))
    );
  if (root?.kind !== 'section.boundary' && root?.kind !== 'section.kind-goal') return;
  if (root.kind === 'section.kind-goal' && !boundary) return;
  if (root.kind === 'section.kind-goal' && root.value === 'rectangle') {
    const groups = translatedBaseTraceGroups(proof) ?? parallelFaceLandingGroups(presentationView(proof));
    if (groups) return groups;
  }
  if (boundary && root.kind === 'section.kind-goal' && root.value === 'parallelogram') {
    const view = presentationView(proof);
    const traces = interiorMidpointTraceGroups(view, boundary, ancestry) ?? exteriorChordTraceGroups(view, boundary);
    if (traces) return traces;
  }
  const boundaryAncestors = boundary && ancestry.get(boundary.id);
  const constructions = proof.applications.filter((app) => app.introduces.length && (!boundaryAncestors || boundaryAncestors.has(app.id)));
  const comparison =
    root.kind === 'section.kind-goal' && root.value === 'trapezoid' && constructions.length === 2
      ? proof.applications.find(
          ({ id, binding }) =>
            ancestors?.has(id) &&
            binding.kind === 'relation.scaled-lengths-unequal' &&
            constructions.every(
              ({ binding: cut }) =>
                cut.kind === 'construction.parallel-intersection' &&
                sameLine(cut.direction, binding.reference) &&
                [binding.first, binding.second].some((line) => sameLine(line, [cut.through, cut.point])),
            ),
        )
      : undefined;
  if (!constructions.length) {
    if (boundary?.binding.kind === 'section.boundary' && root.kind === 'section.kind-goal') {
      const view = presentationView(proof);
      const comparisons = view.bound('metric.congruent-right-triangles');
      if (
        root.value === 'equilateral-triangle' &&
        comparedFaceDiagonals(
          boundary.binding,
          comparisons.map(({ binding }) => binding),
        ) &&
        comparisons.every(({ app }) => view.parentsOf(app, 'orthogonal-directions').every(({ rule }) => rule === 'definition.box'))
      )
        return view.stages([boundary], [view.root]);
      if (
        root.value === 'rectangle' &&
        view.parentsOf(boundary, 'in-plane').some(({ binding }) => binding.kind === 'section.parallel-membership') &&
        view.apps('definition.box').length &&
        view.apps('section.parallelogram').length
      )
        return view.stages([boundary], [view.root]);
    }
    if (
      boundary &&
      root.kind === 'section.kind-goal' &&
      root.value === 'isosceles-triangle' &&
      proof.applications.some(({ binding }) => binding.kind === 'metric.congruent-right-triangles')
    ) {
      const view = presentationView(proof);
      return view.stages([boundary], [view.root]);
    }
    return;
  }
  const assigned = new Set<string>();
  const groups: string[][] = [];
  // A trace on the first face is useful before its parallel on the opposite face, even when their
  // intersection points depend only on the same two earlier points.
  const pending = new Set(constructions.map((app) => app.id));
  while (pending.size) {
    const ready = constructions.filter(
      (app) => pending.has(app.id) && ![...(ancestry.get(app.id) ?? [])].some((parent) => pending.has(parent)),
    );
    const construction = ready.find((app) => app.rule === 'construction.line-intersection') ?? ready[0];
    if (!construction) return;
    pending.delete(construction.id);
    const b = construction.binding;
    if (b.kind !== 'construction.line-intersection' && b.kind !== 'construction.parallel-intersection') return;
    const placements = proof.applications.filter(
      (app) =>
        (homothetic || comparison ? app.rule === 'section.thales' : placementRules.has(app.rule)) &&
        app.outputs.some((claim) => claim.kind === 'division' && claim.point === b.point),
    );
    if (placements.length !== 1) return;
    const membership = proof.applications.filter((app) =>
      app.outputs.some((claim) => claim.kind === 'in-plane' && claim.point === b.point && claim.plane === root.plane),
    );
    const needed = new Set([construction, placements[0], ...membership].flatMap((app) => [app.id, ...(ancestry.get(app.id) ?? [])]));
    const stage = proof.applications.filter((app) => needed.has(app.id) && !assigned.has(app.id));
    if (stage.filter((app) => app.introduces.length).length !== 1) return;
    groups.push(stage.map((app) => app.id));
    for (const app of stage) assigned.add(app.id);
  }
  if (boundary && comparison) {
    const view = presentationView(proof);
    return view.stages(...groups.map((group) => group.map((id) => view.archive.get(id)!)), [boundary], [comparison], [view.root]);
  }
  if (boundary && !homothetic) {
    const view = presentationView(proof);
    const entries = groups.map((group) => group.map((id) => view.archive.get(id)!));
    const metrics = view.parentsOf(view.root, 'length-sq').filter((app) => !assigned.has(app.id));
    const readings = metrics.flatMap((metric) => {
      const triangle = view.parentsOf(metric, 'length-sq').find((app) => app.binding.kind === 'metric.pythagoras');
      return triangle
        ? [view.parentsOf(triangle, 'length-sq'), view.parentsOf(triangle, (kind) => kind !== 'length-sq'), [triangle, metric]]
        : [[metric]];
    });
    return view.stages(...entries, [boundary], ...readings, [view.root]);
  }
  groups.push(proof.applications.filter((app) => !assigned.has(app.id)).map((app) => app.id));
  return groups;
}

/** Keep the proved placements of two points on one face trace together when the stages are adjacent. */
export function traceConstructionGroups(proof: ReplayedProof, ancestry: ReadonlyMap<string, ReadonlySet<string>>) {
  const groups = separateTraceConstructionGroups(proof, ancestry);
  if (!groups) return;
  const view = presentationView(proof);
  const boundary = view.root.binding.kind === 'section.boundary' ? view.root : view.parentsOf(view.root, 'section-boundary')[0];
  if (!boundary) return groups;
  const stage = (cut: ReturnType<typeof parallelTracePairs>[number][number]) =>
    groups.findIndex((group) => [cut.draw, cut.membership, cut.placement].every(({ id }) => group.includes(id)));
  for (const [first, second] of parallelTracePairs(boundary, view.archive)) {
    const a = stage(first),
      b = stage(second);
    if (a < 0 || b < 0 || Math.abs(a - b) !== 1 || view.introductions(groups[a]) !== 1 || view.introductions(groups[b]) !== 1) continue;
    const from = Math.min(a, b);
    groups.splice(from, 2, [...groups[from], ...groups[from + 1]]);
  }
  return groups;
}

type Names = {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  polygon(ids: readonly string[]): string;
  plainPlane(id: string): string;
  plane(id: string, withBrackets?: boolean): string;
  sectionCycle?(ids: readonly string[]): readonly string[];
};
type Division = Extract<Claim, { kind: 'division' }>;

type TraceFactor = { numerator: LineRef; denominator: LineRef; value: Rad; triangles?: readonly [Triple, Triple] };

/** Expand the retained scale transports, expressing a similarity through its compared sides. */
function traceFactors(
  inference: SemanticInference,
  first: LineRef,
  second: LineRef,
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
): TraceFactor[] {
  for (const { claim, evidence } of inference.premises) {
    if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') continue;
    const value = directedScaleValue(claim, first, second);
    if (!value) continue;
    const origin = inferences.get(evidence.app);
    const binding = origin?.binding;
    if (origin && binding?.kind === 'section.scale-compose') {
      const left = traceFactors(origin, first, binding.via, node, inferences);
      const right = traceFactors(origin, binding.via, second, node, inferences);
      return left.length && right.length ? [...left, ...right] : [];
    }
    if (origin && binding?.kind === 'section.triangle-scale' && node.owners.includes(origin.owner)) {
      const { knownFirst, knownSecond } = binding;
      const firstTriangle = binding.first;
      const direct = first.every((point) => firstTriangle.includes(point));
      const numerator = direct ? knownFirst : knownSecond;
      const denominator = direct ? knownSecond : knownFirst;
      const compared = signedScale(origin, numerator, denominator);
      if (compared && radEq(radAbs(value), radAbs(compared)))
        return [{ numerator, denominator, value: radAbs(compared), triangles: [binding.first, binding.second] }];
    }
    return [{ numerator: first, denominator: second, value: radAbs(value) }];
  }
  return [];
}

function pairedParallelTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference | undefined,
  names: Names,
) {
  if (node.introductions.length !== 2) return;
  const boundary =
    goal?.binding.kind === 'section.boundary'
      ? goal
      : inferences.get(goal?.premises.find(({ claim }) => claim.kind === 'section-boundary')?.evidence.app ?? '');
  if (boundary?.binding.kind !== 'section.boundary' || node.owners.includes(boundary.owner)) return;
  const draws = node.inferences.flatMap(({ binding }) => (binding.kind === 'construction.parallel-intersection' ? [binding] : []));
  if (draws.length !== 2 || !sameParallelTrace(draws[0], draws[1])) return;
  const { cycle, plane } = boundary.binding;
  const [start, end] = draws.sort((a, b) => cycle.indexOf(a.point) - cycle.indexOf(b.point));
  if (!cycle.includes(start.point) || !cycle.includes(end.point)) return;
  const division = (draw: typeof start) =>
    boundary.premises.find(
      ({ claim, evidence }) =>
        claim.kind === 'division' &&
        claim.point === draw.point &&
        sameLine([claim.a, claim.b], draw.carrier) &&
        node.owners.includes(evidence.app),
    );
  const samePlane = (draw: typeof start) =>
    boundary.premises.some(({ claim, evidence }) => {
      const binding = inferences.get(evidence.app)?.binding;
      return (
        claim.kind === 'in-plane' &&
        claim.point === draw.point &&
        claim.plane === plane &&
        node.owners.includes(evidence.app) &&
        binding?.kind === 'section.parallel-membership' &&
        binding.through === draw.through &&
        sameLine(binding.direction, draw.direction)
      );
    });
  if (![start, end].every(samePlane)) return;
  const { polygon, plain } = names;
  const ratio = (first: LineRef, second: LineRef) => `\\dfrac{${polygon(first)}}{${polygon(second)}}`;
  const steps = [start, end].map(division).map((placement) => {
    if (placement?.claim.kind !== 'division' || !interior(placement.claim.t)) return;
    const { a, point, b, t } = placement.claim;
    const input = inferences.get(placement.evidence.app);
    if (input?.binding.kind !== 'section.scale-as-division') return;
    const parts = traceFactors(input, [a, point], [a, b], node, inferences);
    const triangles = parts.flatMap((part) => (part.triangles ? [part.triangles] : []));
    if (
      triangles.length !== 1 ||
      !radEq(
        parts.reduce((value, factor) => radMul(value, factor.value), RAD_ONE),
        t,
      )
    )
      return;
    const terms = parts.filter(({ value }) => !radEq(value, RAD_ONE));
    const line = [
      ratio([a, point], [a, b]),
      terms.map(({ numerator, denominator }) => ratio(numerator, denominator)).join('\\cdot '),
      radToTex(t),
    ];
    return { triangles: triangles[0], line: line.filter(Boolean).join('=') };
  });
  if (!steps[0] || !steps[1]) return;
  return {
    title: tr('Пересечения следа с двумя рёбрами'),
    note: tr(
      'Через {{0}} проводим в плоскости {{1}} прямую, параллельную {{2}}. Она лежит в секущей плоскости и пересекает рёбра {{3}} и {{4}} в точках {{5}} и {{6}}. Доли на рёбрах получаем из двух подобий по параллельным сторонам.',
      [
        plain([start.through]),
        names.plainPlane(start.plane),
        plain(start.direction),
        plain(start.carrier),
        plain(end.carrier),
        plain([start.point]),
        plain([end.point]),
      ],
    ),
    lines: [
      `${polygon([start.point, end.point])}\\parallel ${polygon(start.direction)},\\quad ${polygon([start.point, end.point])}\\subset${names.plane(plane, true)}`,
      ...steps.flatMap((step) =>
        step ? [`\\triangle ${polygon(step.triangles[0])}\\sim\\triangle ${polygon(step.triangles[1])}`, step.line] : [],
      ),
    ],
    triangles: steps.flatMap((step) => step?.triangles ?? []),
  };
}

function ownsSectionConclusion(node: SemanticExplanationNode) {
  return node.inferences.some(
    ({ binding }) =>
      binding.kind === 'section.boundary' ||
      binding.kind === 'section.shape' ||
      binding.kind === 'section.kind-goal' ||
      binding.kind === 'section.area-goal' ||
      binding.kind === 'relation.scaled-lengths-unequal',
  );
}
function share(premises: readonly Claim[], point: string, a: string, b: string) {
  if (point === a) return RAD_ZERO;
  if (point === b) return RAD_ONE;
  const division = premises.find(
    (claim): claim is Division =>
      claim.kind === 'division' && claim.point === point && [claim.a, claim.b].includes(a) && [claim.a, claim.b].includes(b),
  );
  return division && (division.a === a ? division.t : radSub(RAD_ONE, division.t));
}
const interior = (t: Rad) => radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0;
function signedScale(inference: SemanticInference, first: LineRef, second: LineRef) {
  for (const { claim } of inference.premises) {
    if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') continue;
    const value = directedScaleValue(claim, first, second);
    if (value) return value;
  }
}

function scale(inference: SemanticInference, first: LineRef, second: LineRef) {
  const value = signedScale(inference, first, second);
  return value && radAbs(value);
}

/** Read the two perpendiculars on one edge of the rectangular faces, then compare the triangles by their legs. */
function commonLegSectionReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference | undefined,
  names: Names,
) {
  const root = goal?.binding;
  if (
    !goal ||
    root?.kind !== 'section.kind-goal' ||
    root.value !== 'isosceles-triangle' ||
    !node.owners.includes(goal.owner) ||
    node.inferences.some(({ binding }) => binding.kind === 'section.boundary')
  )
    return;
  const proof = node.inferences.find(({ binding }) => binding.kind === 'metric.congruent-right-triangles');
  if (proof?.binding.kind !== 'metric.congruent-right-triangles') return;
  const [first, second] = [proof.binding.first, proof.binding.second];
  const [at, a, b] = first;
  const alongside = first.find((point, i) => i > 0 && point === second[i]);
  const across = first.find((point, i) => i > 0 && point !== second[i]);
  const opposite = second.find((point, i) => i > 0 && point !== first[i]);
  if (at !== second[0] || !alongside || !across || !opposite || ![alongside, across, opposite].every((point) => root.cycle.includes(point)))
    return;
  const leg: LineRef = [at, alongside];
  const transfers = proof.premises
    .filter(({ claim }) => claim.kind === 'orthogonal-directions')
    .map(({ evidence }) => inferences.get(evidence.app));
  const carrier = transfers[0]?.binding.kind === 'parallel.perpendicular-transfer' && transfers[0].binding.first;
  if (
    !carrier ||
    !carrier.includes(at) ||
    transfers.length !== 2 ||
    !transfers.every(
      (transfer) =>
        transfer?.binding.kind === 'parallel.perpendicular-transfer' &&
        sameLine(transfer.binding.first, carrier) &&
        sameLine(transfer.binding.second, leg) &&
        transfer.premises.some(
          ({ claim, evidence }) =>
            claim.kind === 'orthogonal-directions' && inferences.get(evidence.app)?.binding.kind === 'definition.box',
        ) &&
        transfer.premises.some(
          ({ claim, evidence }) =>
            claim.kind === 'parallel-directions' && inferences.get(evidence.app)?.binding.kind === 'parallel.on-line',
        ),
    )
  )
    return;
  const { plain, polygon } = names;
  return {
    title: tr('вид сечения {{0}}', [plain(root.cycle)]),
    note: tr(
      'Смежные рёбра {{0}} и {{1}} перпендикулярны ребру {{2}}, на котором лежит {{3}}. У прямоугольных треугольников {{4}} и {{5}} общий катет {{6}}, а катеты {{0}} и {{1}} равны. По двум катетам треугольники равны, поэтому {{7}} = {{8}}.',
      [
        plain([at, across]),
        plain([at, opposite]),
        plain(carrier),
        plain([alongside]),
        plain(first),
        plain(second),
        plain(leg),
        plain([a, b]),
        plain(second.slice(1)),
      ],
    ),
    lines: [
      `${polygon([alongside])}\\in ${polygon(carrier)},\\quad ${polygon([at, across])},${polygon([at, opposite])}\\perp ${polygon(leg)}`,
      `${polygon([at, across])}=${polygon([at, opposite])}\\quad\\Rightarrow\\quad ${polygon([a, b])}=${polygon(second.slice(1))}`,
      `${polygon(root.cycle)}\\text{ — ${sectionKindLabel(root.value)}}`,
    ],
    triangles: [first, second] as const,
  };
}

function parallelFaceLandingReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  plane: string,
  names: Names,
  acceptOtherShares: boolean,
) {
  const { point, owner } = node.introductions[0];
  const placement = node.inferences.find(
    ({ binding, premises }) =>
      binding.kind === 'section.parallel-intercept' &&
      binding.m === point &&
      premises.some(
        ({ claim }) =>
          claim.kind === 'division' && claim.point === binding.h && (acceptOtherShares ? interior(claim.t) : halfDivision(claim)),
      ) &&
      premises.some(
        ({ claim, evidence }) =>
          claim.kind === 'equal-directed-segments' && inferences.get(evidence.app)?.binding.kind === 'definition.box',
      ),
  );
  if (placement?.binding.kind !== 'section.parallel-intercept') return;
  const b = placement.binding;
  const construction = inferences.get(owner)?.binding;
  if (construction?.kind !== 'construction.parallel-intersection' || !sameLine(construction.carrier, [b.b, b.q])) return;
  const membership = node.inferences.find(
    ({ binding }) =>
      binding.kind === 'section.parallel-membership' && binding.plane === plane && binding.point === point && binding.through === b.h,
  );
  const support = membership?.premises.find(({ claim }) => claim.kind === 'direction-in-plane');
  const transfer = support && inferences.get(support.evidence.app);
  if (
    transfer?.binding.kind !== 'section.direction-transfer' ||
    !sameLine(transfer.binding.line, [b.a, b.b]) ||
    !transfer.premises.some(
      ({ claim, evidence }) => claim.kind === 'parallel-directions' && inferences.get(evidence.app)?.binding.kind === 'definition.box',
    ) ||
    !transfer.premises.some(
      ({ claim, evidence }) =>
        claim.kind === 'direction-in-plane' && inferences.get(evidence.app)?.binding.kind === 'section.direction-contained',
    )
  )
    return;
  const { plain, polygon } = names;
  const trace = [b.h, b.m];
  const edge = [b.b, b.q];
  const from = share(
    placement.premises.map(({ claim }) => claim),
    b.h,
    b.a,
    b.p,
  );
  if (acceptOtherShares && from && !radEq(from, half)) {
    const target = [...inferences.values()]
      .find(({ binding }) => binding.kind === 'section.boundary' && binding.plane === plane && binding.cycle.includes(point))
      ?.premises.find(({ claim, evidence }) => evidence.app === placement.owner && claim.kind === 'division')?.claim;
    const to = target && share([target], point, b.b, b.q);
    if (!to || !interior(from) || !radEq(from, to)) return;
    return {
      title: tr('След в плоскости ({{0}})', [names.plainPlane(construction.plane)]),
      note: tr(
        'Через {{0}} проводим параллель к {{1}} до пересечения с ребром {{2}} в точке {{3}}. Она лежит в секущей плоскости, поскольку {{1}} параллельна {{4}}. В грани {{5}} параллель переносит долю с ребра {{6}} на ребро {{2}}.',
        [
          plain([b.h]),
          plain([b.a, b.b]),
          plain(edge),
          plain([point]),
          plain(transfer.binding.reference),
          plain([b.b, b.a, b.p, b.q]),
          plain([b.a, b.p]),
        ],
      ),
      lines: [
        `${polygon(trace)}\\parallel ${polygon([b.a, b.b])}\\parallel ${polygon(transfer.binding.reference)},\\quad ${polygon(trace)}\\subset ${names.plane(plane, true)}`,
        `\\dfrac{${polygon([b.b, point])}}{${polygon(edge)}}=\\dfrac{${polygon([b.a, b.h])}}{${polygon([b.a, b.p])}}=${radToTex(from)}`,
      ],
    };
  }
  return {
    title: tr('След в плоскости ({{0}})', [names.plainPlane(construction.plane)]),
    note: tr(
      'Возьмём {{0}} — середину ребра {{1}}. В грани {{2}} отрезок {{3}} соединяет середины противоположных сторон, поэтому он параллелен {{4}}. Он проходит через {{5}} и параллелен {{6}}, лежащей в секущей плоскости. Значит, {{3}} — след секущей плоскости на этой грани.',
      [
        plain([point]),
        plain(edge),
        plain([b.b, b.a, b.p, b.q]),
        plain(trace),
        plain([b.a, b.b]),
        plain([b.h]),
        plain(transfer.binding.reference),
      ],
    ),
    lines: [
      `${polygon([b.b, point])}=${polygon([point, b.q])},\\quad ${polygon(trace)}\\parallel ${polygon([b.a, b.b])}\\parallel ${polygon(transfer.binding.reference)}`,
      `${polygon(trace)}\\subset ${names.plane(plane, true)}`,
    ],
  };
}

/** A normal supplied by the box and checked opposite-face traces give the rectangle. */
function nativeFaceRectangleReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference,
  names: Names,
) {
  const root = goal.binding;
  if (
    root.kind !== 'section.kind-goal' ||
    root.value !== 'rectangle' ||
    !node.owners.includes(goal.owner) ||
    node.introductions.length ||
    node.inferences.some(({ binding }) => binding.kind === 'section.boundary')
  )
    return;
  const rectangleRef = goal.premises.find(({ claim }) => claim.kind === 'shape' && claim.property === 'rectangle');
  const rectangle = rectangleRef && inferences.get(rectangleRef.evidence.app);
  const parallelogramRef = rectangle?.premises.find(({ claim }) => claim.kind === 'shape' && claim.property === 'parallelogram');
  const parallelogram = parallelogramRef && inferences.get(parallelogramRef.evidence.app);
  const pairs = parallelogram?.premises
    .filter(({ claim }) => claim.kind === 'parallel-directions')
    .map(({ evidence }) => inferences.get(evidence.app)?.binding);
  const [first, second] = pairs ?? [];
  if (
    first?.kind !== 'position.parallel-plane-traces' ||
    second?.kind !== 'position.parallel-plane-traces' ||
    first.cutting !== root.plane ||
    second.cutting !== root.plane
  )
    return;
  const rightRef = rectangle?.premises.find(({ claim }) => claim.kind === 'orthogonal-directions');
  const right = rightRef && inferences.get(rightRef.evidence.app);
  if (
    right?.binding.kind !== 'perpendicular.plane-direction' ||
    !node.owners.includes(right.owner) ||
    !right.premises.some(
      ({ claim, evidence }) => claim.kind === 'line-perp-plane' && inferences.get(evidence.app)?.rule === 'definition.box',
    )
  )
    return;
  const { normal, line, plane } = right.binding;
  const { plain, polygon } = names;
  const contour = names.sectionCycle?.(root.cycle) ?? root.cycle;
  return {
    title: tr('вид сечения {{0}}', [plain(contour)]),
    note: tr(
      'Противоположные стороны сечения параллельны как следы на параллельных гранях, поэтому сечение — параллелограмм. Ребро {{0}} перпендикулярно грани ({{1}}). Сторона {{2}} лежит в этой грани, поэтому угол между ними прямой и сечение — прямоугольник.',
      [plain(normal), names.plainPlane(plane), plain(line)],
    ),
    lines: [
      [first, second].map((traces) => `${polygon(traces.first)}\\parallel ${polygon(traces.second)}`).join(',\\quad '),
      `${polygon(normal)}\\perp ${names.plane(plane, true)},\\quad ${polygon(normal)}\\perp ${polygon(line)}`,
      `${polygon(contour)}\\text{ — ${sectionKindLabel(root.value)}}`,
    ],
  };
}

function firstParallelTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  plane: string,
  names: Names,
) {
  const { owner, point } = node.introductions[0];
  const construct = inferences.get(owner)?.binding;
  if (construct?.kind !== 'construction.parallel-intersection') return;
  const member = node.inferences.find(
    ({ binding }) =>
      binding.kind === 'section.parallel-membership' &&
      binding.plane === plane &&
      binding.point === point &&
      binding.through === construct.through &&
      sameLine(binding.direction, construct.direction),
  );
  if (
    !member?.premises.some(
      ({ claim, evidence }) =>
        claim.kind === 'direction-in-plane' && inferences.get(evidence.app)?.binding.kind === 'section.plane-definition',
    ) ||
    ![...inferences.values()].some(
      ({ binding }) => binding.kind === 'section.parallel-chord-intercept' && (binding.through === point || binding.point === point),
    )
  )
    return;
  const { plain, polygon } = names;
  const trace = [construct.through, point];
  return {
    title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
    note: tr(
      'Через {{0}} в плоскости ({{1}}) проводим параллель к {{2}}. Поскольку {{0}} и направление {{2}} принадлежат секущей плоскости, это её след. Он пересекает прямую {{3}} в точке {{4}}, так как {{2}} и {{3}} имеют разные направления.',
      [plain([construct.through]), names.plainPlane(construct.plane), plain(construct.direction), plain(construct.carrier), plain([point])],
    ),
    lines: [
      `${polygon(trace)}\\parallel ${polygon(construct.direction)},\\quad ${polygon([point])}\\in \\overleftrightarrow{${polygon(construct.carrier)}}`,
      `${polygon(trace)}\\subset ${names.plane(plane, true)}`,
    ],
  };
}

function exteriorChordReading(node: SemanticExplanationNode, plane: string, names: Names) {
  const { point } = node.introductions[0];
  const member = node.inferences.find(
    ({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === point && binding.plane === plane,
  )?.binding;
  if (member?.kind !== 'section.parallel-membership') return;
  const intercept = node.inferences.find(({ binding }) => binding.kind === 'section.parallel-chord-intercept' && binding.point === point);
  const b = intercept?.binding;
  if (!intercept || b?.kind !== 'section.parallel-chord-intercept' || b.through !== member.through) return;
  const [a, end, c, d] = b.cycle;
  const baseShare = intercept.premises.find(({ claim }) => claim.kind === 'division' && claim.point === b.reference)?.claim;
  const outerShare = intercept.premises.find(({ claim }) => claim.kind === 'division' && claim.point === b.through)?.claim;
  const target = node.assertions.find(({ claim, evidence }) => evidence.app === intercept.owner && claim.kind === 'division')?.claim;
  if (baseShare?.kind !== 'division' || outerShare?.kind !== 'division' || target?.kind !== 'division') return;
  const e = share([baseShare], b.reference, a, end);
  const x = share([outerShare], b.through, d, c);
  const t = share([target], point, a, end);
  if (!e || !x || !t || !interior(e) || radSign(radSub(x, RAD_ONE)) <= 0 || radSign(radSub(t, RAD_ONE)) <= 0) return;
  const { plain, polygon } = names;
  const trace = [b.through, point];
  return {
    title: tr('След в плоскости ({{0}})', [plain(b.cycle.slice(0, 3))]),
    note: tr(
      'Через {{0}} проводим параллель к {{1}} до встречи с прямой {{2}} в {{3}}. Это след секущей плоскости, поскольку {{0}} лежит в ней и {{1}} задаёт её направление. Четырёхугольник {{4}} — параллелограмм, поэтому {{5}} = {{6}}.',
      [
        plain([b.through]),
        plain(member.direction),
        plain([a, end]),
        plain([point]),
        plain([b.reference, c, b.through, point]),
        plain([b.reference, point]),
        plain([c, b.through]),
      ],
    ),
    lines: [
      `${polygon(trace)}\\parallel ${polygon(member.direction)},\\quad ${polygon(trace)}\\subset ${names.plane(plane, true)}`,
      `\\dfrac{${polygon([a, point])}}{${polygon([a, end])}}=\\dfrac{${polygon([a, b.reference])}+${polygon([c, b.through])}}{${polygon([a, end])}}=${radToTex(e)}+${radToTex(radSub(x, RAD_ONE))}=${radToTex(t)}`,
    ],
  };
}

function areaRectangleTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference,
  names: Names,
) {
  if (
    node.introductions.length ||
    goal.binding.kind !== 'section.area-goal' ||
    node.owners.includes(goal.owner) ||
    node.inferences.some(({ binding }) => binding.kind === 'section.boundary')
  )
    return;
  const shape = node.inferences.find(({ binding }) => binding.kind === 'section.shape' && binding.property === 'rectangle');
  if (shape?.binding.kind !== 'section.shape') return;
  const parallelogram = shape.premises.find(({ claim }) => claim.kind === 'shape');
  const sides =
    parallelogram && inferences.get(parallelogram.evidence.app)?.premises.filter(({ claim }) => claim.kind === 'parallel-directions');
  if (sides?.length !== 2) return;
  const traceIndex = sides.findIndex(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'position.parallel-plane-traces');
  if (traceIndex < 0) return;
  const traces = inferences.get(sides[traceIndex].evidence.app)?.binding;
  const other = sides[1 - traceIndex].claim;
  const corner = shape.premises.find(({ claim }) => claim.kind === 'orthogonal-directions');
  const right = corner && inferences.get(corner.evidence.app);
  const normal = right?.premises.find(({ claim }) => claim.kind === 'line-perp-plane')?.claim;
  const inFace = right?.premises.find(({ claim }) => claim.kind === 'line-in-plane')?.claim;
  if (
    traces?.kind !== 'position.parallel-plane-traces' ||
    traces.cutting !== goal.binding.plane ||
    other.kind !== 'parallel-directions' ||
    right?.binding.kind !== 'perpendicular.plane-direction' ||
    normal?.kind !== 'line-perp-plane' ||
    inFace?.kind !== 'line-in-plane' ||
    ![...inferences.values()].some(
      ({ binding, premises }) => binding.kind === 'section.parallel-intercept' && premises.some(({ claim }) => halfDivision(claim)),
    )
  )
    return;
  const cycle = shape.binding.cycle;
  const normalBasis = right.premises.find(({ claim }) => claim === normal);
  const transfer = normalBasis && inferences.get(normalBasis.evidence.app);
  if (
    transfer?.binding.kind !== 'perpendicular.parallel-normal' ||
    !transfer.boxNormalEdges ||
    node.inferences.some(({ rule }) => rule === 'parallel.midpoint-transfer') ||
    node.assertions.some(
      ({ claim, evidence }) =>
        claim.kind === 'length-sq' && !['source.admit', 'definition.box'].includes(inferences.get(evidence.app)?.rule ?? ''),
    )
  )
    return;
  const parallelSides = [
    names.plain(traces.first),
    names.plain(traces.second),
    names.plainPlane(traces.firstPlane),
    names.plainPlane(traces.secondPlane),
    names.plain(other.first),
    names.plain(other.second),
  ];
  return {
    title: tr('вид сечения {{0}}', [names.plain(cycle)]),
    note: tr(
      '{{0}} ∥ {{1}} как следы на параллельных гранях ({{2}}) и ({{3}}). Также {{4}} ∥ {{5}}. Ребро {{6}} перпендикулярно пересекающимся рёбрам {{7}} и {{8}} в ({{9}}), поэтому {{6}} ⟂ ({{9}}). Параллельная {{6}} сторона {{10}} перпендикулярна стороне {{11}} этой грани. Получаем прямоугольник.',
      [
        ...parallelSides,
        names.plain(transfer.binding.normal),
        ...transfer.boxNormalEdges.map(names.plain),
        names.plainPlane(normal.plane),
        names.plain(normal.line),
        names.plain(inFace.line),
      ],
    ),
    lines: [
      `${names.polygon(traces.first)}\\parallel ${names.polygon(traces.second)},\\quad ${names.polygon(other.first)}\\parallel ${names.polygon(other.second)}`,
      `${names.polygon(normal.line)}\\perp ${names.polygon(inFace.line)},\\quad ${names.polygon(cycle)}\\text{ — ${sectionKindLabel('rectangle')}}`,
    ],
  };
}

/** Read a cut on a triangle from the same share that proves the trace length. */
function trapezoidTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  plane: string,
  names: Names,
) {
  if (node.introductions.length !== 1 || ownsSectionConclusion(node)) return;
  const { point, owner } = node.introductions[0];
  const cut = inferences.get(owner)?.binding;
  if (
    cut?.kind !== 'construction.parallel-intersection' ||
    ![...inferences.values()].some(
      ({ binding }) =>
        binding.kind === 'section.parallel-membership' &&
        binding.plane === plane &&
        binding.point === point &&
        binding.through === cut.through,
    )
  )
    return;
  const landing = node.assertions.find(({ claim }) => claim.kind === 'division' && claim.point === point);
  if (landing?.claim.kind !== 'division' || !interior(landing.claim.t)) return;
  const proof = inferences.get(landing.evidence.app)?.binding;
  if (
    proof?.kind !== 'section.thales' ||
    proof.second[0] !== cut.through ||
    proof.second[1] !== point ||
    !sameLine(proof.first, cut.direction) ||
    !sameLine([proof.apex, proof.first[1]], cut.carrier)
  )
    return;

  const { plain, polygon } = names;
  const { apex, first, second } = proof;
  const edgeShare = share([landing.claim], point, apex, first[1]);
  if (!edgeShare || !interior(edgeShare)) return;
  const carrier = [apex, first[1]] as const;
  const throughSide = [apex, first[0]] as const;
  const ratio = (part: LineRef, whole: LineRef) => `\\dfrac{${polygon(part)}}{${polygon(whole)}}`;
  return {
    title: tr('След в плоскости ({{0}})', [plain([apex, ...first])]),
    note: tr(
      'В треугольнике {{0}} прямая через {{1}}, параллельная {{2}}, пересекает {{3}} в точке {{4}}. Эта прямая лежит в секущей плоскости. По теореме Фалеса точка {{4}} делит {{3}} в той же доле, в какой {{1}} делит {{5}}.',
      [plain([apex, ...first]), plain([cut.through]), plain(first), plain(carrier), plain([point]), plain(throughSide)],
    ),
    lines: [
      `${polygon(second)}\\parallel ${polygon(first)}`,
      `${ratio([apex, point], carrier)}=${ratio([apex, cut.through], throughSide)}=${radToTex(edgeShare)}`,
      `${polygon([point])}\\in[${polygon(carrier)}]`,
    ],
    triangles: [
      [apex, ...first],
      [apex, ...second],
    ] as Triple[],
  };
}

/** Use the exact scales that the comparison rule reads, with the two cut sides as the witnesses. */
export function trapezoidLengthComparisonReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  goal: SemanticInference | undefined,
  names: Names,
) {
  if (
    goal?.binding.kind !== 'section.kind-goal' ||
    goal.binding.value !== 'trapezoid' ||
    node.introductions.length ||
    node.inferences.some(
      ({ binding }) => binding.kind === 'section.shape' || binding.kind === 'section.kind-goal' || binding.kind === 'section.boundary',
    )
  )
    return;
  const result = node.inferences.find(({ binding }) => binding.kind === 'relation.scaled-lengths-unequal');
  const binding = result?.binding;
  if (!result || binding?.kind !== 'relation.scaled-lengths-unequal') return;
  const { first, second, reference } = binding;
  const firstScale = scale(result, first, reference);
  const secondScale = scale(result, second, reference);
  if (!firstScale || !secondScale) return;
  const { plain, polygon } = names;
  const cutting = goal.binding.plane;
  const parallelCut = (side: LineRef) => {
    const proof = result.premises.flatMap(({ evidence }) => {
      const source = inferences.get(evidence.app);
      return source?.binding.kind === 'section.thales' && sameLine(source.binding.first, reference) && sameLine(source.binding.second, side)
        ? [source]
        : [];
    })[0];
    if (proof?.binding.kind !== 'section.thales') return;
    const { apex, first: parent, second: cut } = proof.binding;
    const t = share(
      proof.premises.map(({ claim }) => claim),
      cut[0],
      apex,
      parent[0],
    );
    const membership = [...inferences.values()].find(
      ({ binding }) =>
        binding.kind === 'section.parallel-membership' &&
        binding.plane === cutting &&
        sameLine(side, [binding.through, binding.point]) &&
        sameLine(binding.direction, reference),
    )?.binding;
    if (!t || !interior(t) || membership?.kind !== 'section.parallel-membership') return;
    const ratio = (part: LineRef, whole: LineRef) => `\\dfrac{${polygon(part)}}{${polygon(whole)}}`;
    return {
      through: membership.through,
      equation: [ratio(cut, parent), ratio([apex, cut[0]], [apex, parent[0]]), ratio([apex, cut[1]], [apex, parent[1]]), radToTex(t)].join(
        '=',
      ),
    };
  };
  const firstCut = parallelCut(first);
  const secondCut = parallelCut(second);
  if (firstCut && secondCut)
    return {
      title: tr('Сравнение параллельных отрезков'),
      note: tr(
        '{{0}} и {{1}} лежат в секущей плоскости, поскольку проходят через {{2}} и {{3}} параллельно {{4}}. Точки {{2}} и {{3}} лежат внутри сторон треугольников. По теореме Фалеса параллели встречают соседние стороны в тех же долях. Доли различны, поэтому длины отрезков тоже различны.',
        [plain(first), plain(second), plain([firstCut.through]), plain([secondCut.through]), plain(reference)],
      ),
      lines: [firstCut.equation, secondCut.equation, `${polygon(first)}\\ne ${polygon(second)}`],
    };
  const divisions = node.assertions.flatMap(({ claim }) =>
    claim.kind === 'division' && [first, second].some((line) => line.includes(claim.point)) && interior(claim.t)
      ? [`\\dfrac{${polygon([claim.a, claim.point])}}{${polygon([claim.a, claim.b])}}=${radToTex(claim.t)}`]
      : [],
  );
  const length = (segment: LineRef, factor: Rad) => `${polygon(segment)}=${radToTex(factor)}\\cdot ${polygon(reference)}`;
  return {
    title: tr('Сравнение длин оснований трапеции'),
    note: tr('Выражаем длины {{0}} и {{1}} через длину {{2}}. Доли различны, поэтому длины тоже различны.', [
      plain(first),
      plain(second),
      plain(reference),
    ]),
    lines: [...divisions, length(first, firstScale), length(second, secondScale), `${polygon(first)}\\ne ${polygon(second)}`],
  };
}

export function traceConstructionReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: Names,
): { title: string; note: string; lines: string[]; triangles?: readonly Triple[]; traceAltitude?: ScaledBaseAltitude } | undefined {
  const goal = root && inferences.get(root.app);
  const reflection = reflectedCutReading(node, inferences, goal, names);
  if (reflection) return reflection;
  const chain = parallelCutChainReading(node, inferences, goal, names);
  if (chain) return chain;
  const pairedTrace = pairedParallelTraceReading(node, inferences, goal, names);
  if (pairedTrace) return pairedTrace;
  const pyramid = pyramidTrapezoidReading(node, inferences, goal, names);
  if (pyramid) return pyramid;
  if (goal?.binding.kind === 'section.kind-goal' && goal.binding.value === 'trapezoid') {
    const trace = trapezoidTraceReading(node, inferences, goal.binding.plane, names);
    if (trace) return trace;
  }
  const rightTriangles = commonLegSectionReading(node, inferences, goal, names);
  if (rightTriangles) return rightTriangles;
  if (goal?.binding.kind === 'section.area-goal') {
    const homotheticBase = homotheticBaseReading(node, inferences, goal, names);
    if (homotheticBase) return homotheticBase;
    const pairedSides = interiorMidpointSideReading(node, inferences, goal, names);
    if (pairedSides) return pairedSides;
    const scaled = scaledBaseTraceReading(node, inferences, root, names);
    if (scaled) return scaled;
    const midlevel = hexagonalPrismMidlevelReading(node, inferences, names);
    if (midlevel) return midlevel;
    const central = centralDiagonalTraceReading(node, inferences, goal.binding.plane, names);
    if (central) return central;
    const rectangle = areaRectangleTraceReading(node, inferences, goal, names);
    if (rectangle) return rectangle;
    const projected = projectedSectionAreaReading(node, inferences, goal, names);
    if (projected) return projected;
  }
  if (
    goal?.binding.kind === 'section.area-goal' ||
    (goal?.binding.kind === 'section.kind-goal' && goal.binding.value === 'parallelogram')
  ) {
    const interior = interiorMidpointTraceReading(node, inferences, goal.binding.plane, names);
    if (interior) return interior;
  }
  if (node.introductions.length === 1 && !ownsSectionConclusion(node)) {
    if (goal?.binding.kind === 'section.area-goal') {
      const midpoint = parallelFaceLandingReading(node, inferences, goal.binding.plane, names, false);
      if (midpoint) return midpoint;
    }
    if (goal?.binding.kind === 'section.kind-goal') {
      if (goal.binding.value === 'rectangle') {
        const landing = parallelFaceLandingReading(node, inferences, goal.binding.plane, names, true);
        if (landing) return landing;
      }
      const chord = exteriorChordReading(node, goal.binding.plane, names);
      if (chord) return chord;
      const firstTrace = firstParallelTraceReading(node, inferences, goal.binding.plane, names);
      if (firstTrace) return firstTrace;
    }
  }
  const boundary =
    goal?.binding.kind === 'section.kind-goal' || goal?.binding.kind === 'section.area-goal'
      ? inferences.get(goal.premises.find(({ claim }) => claim.kind === 'section-boundary')?.evidence.app ?? '')
      : goal;
  if (boundary?.binding.kind !== 'section.boundary') return;
  const { plain, polygon } = names;
  const goalBinding = goal?.binding;
  if (goal?.binding.kind === 'section.kind-goal' && goal.binding.value === 'rectangle') {
    const rectangle = nativeFaceRectangleReading(node, inferences, goal, names);
    if (rectangle) return rectangle;
  }
  const parallelogram =
    goal?.binding.kind === 'section.kind-goal' && goal.binding.value === 'parallelogram' && node.owners.includes(goal.owner)
      ? inferences.get(goal.premises.find(({ claim }) => claim.kind === 'shape')?.evidence.app ?? '')
      : goalBinding?.kind === 'section.area-goal'
        ? node.inferences.find(
            ({ binding }) =>
              binding.kind === 'section.parallelogram' &&
              goalBinding.cycle.length === binding.cycle.length &&
              binding.cycle.every((point) => goalBinding.cycle.includes(point)),
          )
        : undefined;
  if (parallelogram && !node.owners.includes(boundary.owner)) {
    const parallel = parallelogram.premises
      .filter(({ claim }) => claim.kind === 'parallel-directions')
      .map(({ evidence }) => inferences.get(evidence.app)?.binding);
    const [first, second] = parallel ?? [];
    if (first?.kind === 'position.parallel-plane-traces' && second?.kind === 'position.parallel-plane-traces') {
      const cycle = boundary.binding.cycle;
      return {
        title: tr('вид сечения {{0}}', [plain(cycle)]),
        note: tr(
          'Следы {{0}} и {{1}} на противоположных гранях ({{2}}) и ({{3}}) параллельны. Так же параллельны следы {{4}} и {{5}} на гранях ({{6}}) и ({{7}}). Поэтому {{8}} — параллелограмм.',
          [
            plain(first.first),
            plain(first.second),
            names.plainPlane(first.firstPlane),
            names.plainPlane(first.secondPlane),
            plain(second.first),
            plain(second.second),
            names.plainPlane(second.firstPlane),
            names.plainPlane(second.secondPlane),
            plain(cycle),
          ],
        ),
        lines: [
          `${polygon(first.first)}\\parallel ${polygon(first.second)},\\quad ${polygon(second.first)}\\parallel ${polygon(second.second)}`,
          `${polygon(cycle)}\\text{ — ${sectionKindLabel('parallelogram')}}`,
        ],
      };
    }
  }
  if (goalBinding?.kind === 'section.area-goal') return;
  if (
    goal?.binding.kind === 'section.kind-goal' &&
    goal.binding.value === 'equilateral-triangle' &&
    node.owners.includes(goal.owner) &&
    !node.owners.includes(boundary.owner)
  ) {
    const comparisons = node.inferences.flatMap(({ binding, premises }) =>
      binding.kind === 'metric.congruent-right-triangles' &&
      premises
        .filter(({ claim }) => claim.kind === 'orthogonal-directions')
        .every(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'definition.box')
        ? [binding]
        : [],
    );
    const diagonals = comparedFaceDiagonals(boundary.binding, comparisons);
    if (diagonals) {
      const cycle = goal.binding.cycle;
      return {
        title: tr('вид сечения {{0}}', [plain(cycle)]),
        note: tr(
          'Стороны сечения — диагонали равных прямоугольных граней {{0}}, {{1}} и {{2}}. Их соответствующие рёбра равны, поэтому равны и диагонали. Сечение — равносторонний треугольник.',
          diagonals.map(({ face }) => plain(face)),
        ),
        lines: [
          cycle.map((point, at) => polygon([point, cycle[(at + 1) % cycle.length]])).join('='),
          `${polygon(cycle)}\\text{ — ${sectionKindLabel(goal.binding.value)}}`,
        ],
      };
    }
  }
  if (
    goal?.binding.kind === 'section.kind-goal' &&
    goal.binding.value === 'rectangle' &&
    node.owners.includes(boundary.owner) &&
    !node.introductions.length &&
    !node.inferences.some(({ binding }) => binding.kind === 'section.kind-goal' || binding.kind === 'section.shape')
  ) {
    const { plane, cycle } = boundary.binding;
    const membership = node.inferences.find(
      ({ binding }) => binding.kind === 'section.parallel-membership' && binding.plane === plane && cycle.includes(binding.point),
    );
    const member = membership?.binding;
    const cycleKey = factKey({ kind: 'convex-polygon', cycle });
    const equality = node.inferences.find(
      ({ owner, binding, premises }) =>
        binding.kind === 'section.parallelogram' &&
        factKey({ kind: 'convex-polygon', cycle: binding.cycle }) === cycleKey &&
        premises.some(({ claim }) => claim.kind === 'equal-directed-segments') &&
        membership?.premises.some(({ evidence }) => evidence.app === owner),
    );
    const equal = equality?.premises.find(({ claim }) => claim.kind === 'equal-directed-segments')?.claim;
    const sides = cycle.map((first, at): LineRef => [first, cycle[(at + 1) % cycle.length]]);
    if (
      member?.kind === 'section.parallel-membership' &&
      equal?.kind === 'equal-directed-segments' &&
      sides.length === 4 &&
      sides.some((side, at) => sameLine(side, member.direction) && sameLine(sides[(at + 2) % 4], [member.through, member.point]))
    ) {
      const contour = names.sectionCycle?.(cycle) ?? cycle;
      return {
        title: tr('граница сечения {{0}}', [plain(contour)]),
        note: tr(
          'Рёбра {{0}} и {{1}} равны и параллельны, поэтому {{2}} — параллелограмм. Его сторона {{3}} лежит в секущей плоскости. Параллельная ей сторона {{4}} проходит через точку {{5}} той же плоскости и лежит в ней. Стороны {{2}} замыкают контур следов на гранях.',
          [
            plain(equal.first),
            plain(equal.second),
            plain(contour),
            plain(member.direction),
            plain([member.through, member.point]),
            plain([member.through]),
          ],
        ),
        lines: [
          `\\overrightarrow{${polygon(equal.first)}}=\\overrightarrow{${polygon(equal.second)}}`,
          `${polygon([member.through, member.point])}\\parallel ${polygon(member.direction)},\\quad ${polygon([member.point])}\\in ${names.plane(goal.binding.plane, true)}`,
          `\\text{${tr('многогранник')}}\\cap ${names.plane(goal.binding.plane, true)}=${polygon(contour)}`,
        ],
      };
    }
  }
  const frac = (up: string, down: string) => `\\dfrac{${up}}{${down}}`;
  const ratio = (first: LineRef, second: LineRef) => frac(polygon(first), polygon(second));
  if (
    node.introductions.length !== 1 ||
    node.owners.includes(boundary.owner) ||
    node.inferences.filter((i) => placementRules.has(i.rule)).length !== 1
  )
    return;
  const { point, owner } = node.introductions[0];
  const construct = inferences.get(owner)?.binding;
  const result = node.assertions.find(
    ({ evidence, claim }) => claim.kind === 'division' && claim.point === point && placementRules.has(inferences.get(evidence.app)!.rule),
  );
  const argument = result && inferences.get(result.evidence.app);
  if (!argument || result?.claim.kind !== 'division') return;
  const d = result.claim,
    b = argument.binding;
  const premises = argument.premises.map(({ claim }) => claim);
  const consumers = [...inferences.values()].filter((i) =>
    i.premises.some(({ evidence }) => evidence.app === argument.owner && evidence.output === result.evidence.output),
  );
  if (construct?.kind === 'construction.line-intersection') {
    const meet = `${polygon([point])}=${polygon(construct.first)}\\cap ${polygon(construct.second)}`;
    if (b.kind === 'section.parallelogram-trace-division' && b.mode === 'adjacent') {
      const [a, c, z, e] = b.cycle;
      const p = share(premises, b.first, a, c),
        q = share(premises, b.second, a, e);
      if (d.a !== c || d.b !== z || !p || !q) return;
      const leg = radDiv(radSub(RAD_ONE, p), p);
      if (!leg || !radEq(radMul(radAbs(leg), radAbs(q)), radAbs(d.t))) return;
      const similar = `\\triangle ${polygon([c, b.first, point])}\\sim\\triangle ${polygon([a, b.first, b.second])}`;
      if (radSign(radSub(p, RAD_ONE)) > 0 && interior(q) && interior(d.t)) {
        const triangles = [
          [b.first, c, point],
          [b.first, a, b.second],
        ] as const;
        return {
          title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
          note: tr(
            'След {{0}} пересекает прямую {{1}} в {{2}}. Треугольники подобны по общему углу при {{3}} и параллельности {{4}} и {{5}}. Точка {{2}} лежит на луче {{1}} между его началом и концом ребра.',
            [plain(construct.first), plain([c, z]), plain([point]), plain([b.first]), plain([c, point]), plain([a, b.second])],
          ),
          lines: [
            `${meet},\\quad ${polygon([point])}\\in [${polygon([c, z])}]`,
            similar,
            `${ratio([c, point], [c, z])}=${ratio([b.first, c], [b.first, a])}\\cdot${ratio([a, b.second], [a, e])}=${valueInContextTex(radAbs(leg), 'factor')}\\cdot${valueInContextTex(q, 'factor')}=${radToTex(d.t)}`,
          ],
          triangles,
        };
      }
      if (!interior(p)) return;
      if (radSign(q) < 0 && interior(d.t)) {
        return {
          title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
          note: tr(
            'Проводим след {{0}} до пересечения с ребром {{1}}. Стороны {{2}} и {{3}} параллельны, углы при {{4}} вертикальные. По подобию находим долю ребра.',
            [plain(construct.first), plain([c, z]), plain([c, point]), plain([a, b.second]), plain([b.first])],
          ),
          lines: [
            `${meet},\\quad ${polygon([point])}\\in [${polygon([c, z])}]`,
            similar,
            `\\dfrac{\\overline{${polygon([c, point])}}}{\\overline{${polygon([c, z])}}}=${ratio([c, b.first], [b.first, a])}\\cdot${ratio([a, b.second], [a, e])}=${valueInContextTex(leg, 'factor')}\\cdot${valueInContextTex(radAbs(q), 'factor')}=${radToTex(d.t)}`,
          ],
        };
      }
      if (!interior(q) || radSign(d.t) >= 0) return;
      return {
        title: tr('Вспомогательная точка за ребром {{0}}', [plain([z, c])]),
        note: tr(
          'Продлим {{0}} за {{1}} и ребро {{2}} за {{3}} до пересечения в {{4}}. Противоположные стороны параллелограмма {{5}} параллельны и равны, поэтому подобие треугольников даёт отношение {{3}}{{4}} к длине ребра {{2}}.',
          [plain([b.second, b.first]), plain([b.first]), plain([z, c]), plain([c]), plain([point]), plain(b.cycle)],
        ),
        lines: [
          `${meet},\\quad ${polygon([c])}\\in [${polygon([z, point])}]`,
          similar,
          `${ratio([c, point], [c, z])}=${ratio([c, b.first], [b.first, a])}\\cdot${ratio([a, b.second], [a, e])}=${valueInContextTex(leg, 'factor')}\\cdot${valueInContextTex(q, 'factor')}=${radToTex(radAbs(d.t))}`,
        ],
      };
    }
    if (b.kind === 'section.parallelogram-trace-division' && b.mode === 'opposite' && interior(d.t)) {
      const [a, c, z, e] = b.cycle;
      const p = share(premises, b.first, a, c),
        q = share(premises, b.second, e, z);
      if (!p || !q || radSign(p) * radSign(q) !== -1) return;
      const midpoint = midpointOfParallelTrace(b, premises);
      const dilation = argument.premises
        .map(({ evidence }) => inferences.get(evidence.app))
        .find((entry) => entry?.binding.kind === 'section.thales' && entry.binding.second.includes(b.first));
      const dilationBinding = dilation?.binding;
      if (
        midpoint &&
        dilation &&
        dilationBinding?.kind === 'section.thales' &&
        dilationBinding.second[0] === b.second &&
        dilationBinding.second[1] === b.first &&
        dilationBinding.first[1] === c
      ) {
        const reference = dilationBinding.first[0];
        const factor = share(
          dilation.premises.map(({ claim }) => claim),
          b.second,
          dilationBinding.apex,
          reference,
        );
        if (factor && radEq(factor, radFromRat(rat(2)))) {
          const triangles = [
            [point, midpoint.a, midpoint.first],
            [point, midpoint.e, midpoint.second],
          ] as const;
          return {
            title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
            note: tr(
              'Гомотетия с центром {{0}} и коэффициентом 2 переводит середину {{1}} ребра {{2}} в {{3}}, а {{4}} — в {{5}}. Поэтому {{6}} = {{7}}. Эти отрезки параллельны, значит, треугольники равны по стороне и двум углам, а {{8}} — середина {{9}}.',
              [
                plain([dilationBinding.apex]),
                plain([reference]),
                plain([dilationBinding.apex, b.second]),
                plain([b.second]),
                plain([c]),
                plain([b.first]),
                plain([midpoint.a, midpoint.first]),
                plain([midpoint.e, midpoint.second]),
                plain([point]),
                plain([midpoint.a, midpoint.e]),
              ],
            ),
            lines: [
              `${ratio([dilationBinding.apex, b.first], [dilationBinding.apex, c])}=2,\\quad ${polygon([midpoint.a, midpoint.first])}=${polygon([midpoint.e, midpoint.second])}`,
              meet,
              `\\triangle ${polygon(triangles[0])}\\cong\\triangle ${polygon(triangles[1])},\\quad ${polygon([midpoint.a, point])}=${polygon([point, midpoint.e])}`,
            ],
            triangles,
          };
        }
      }
      const [external, near, internal, far, outer, inner, edgeShare] =
        radSign(p) < 0
          ? ([b.first, a, b.second, e, radAbs(p), q, d.t] as const)
          : ([b.second, e, b.first, a, radAbs(q), p, radSub(RAD_ONE, d.t)] as const);
      if (radEq(inner, RAD_ONE)) {
        const opposite = radSign(p) < 0 ? c : z;
        const triangles = [
          [external, near, point],
          [external, opposite, internal],
        ] as const;
        return {
          title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
          note: tr(
            'Проводим след {{0}}. У треугольников общий угол при {{1}}, а {{2}} ∥ {{3}}. По подобию находим долю ребра, учитывая, что противоположные стороны {{3}} и {{4}} равны.',
            [plain(construct.first), plain([external]), plain([near, point]), plain([opposite, internal]), plain([near, far])],
          ),
          lines: [
            meet,
            `\\triangle ${polygon(triangles[0])}\\sim\\triangle ${polygon(triangles[1])}`,
            `${ratio([near, point], [opposite, internal])}=${ratio([external, near], [external, opposite])}`,
            `\\dfrac{\\overline{${polygon([near, point])}}}{\\overline{${polygon([near, far])}}}=${dividedSubstitutionTex(radToTex(outer), radToTex(outer) + '+1')}=${radToTex(edgeShare)},\\quad ${polygon([point])}\\in [${polygon([near, far])}]`,
          ],
          triangles,
        };
      }
      const relative = radDiv(outer, inner);
      if (!relative) return;
      const triangles = [
        [external, near, point],
        [internal, far, point],
      ] as const;
      return {
        title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
        note: tr(
          'Проводим след {{0}}. Параллельность {{1}} и {{2}} и вертикальные углы при {{3}} дают подобие. Длины {{1}} и {{2}} сравниваем как доли равных противоположных сторон грани. Отрезки {{4}} и {{5}} составляют ребро {{6}}.',
          [
            plain(construct.first),
            plain([external, near]),
            plain([internal, far]),
            plain([point]),
            plain([near, point]),
            plain([far, point]),
            plain([near, far]),
          ],
        ),
        lines: [
          `${meet},\\quad ${polygon([point])}\\in [${polygon([near, far])}]`,
          `\\triangle ${polygon(triangles[0])}\\sim\\triangle ${polygon(triangles[1])}`,
          `${ratio([near, point], [far, point])}=${ratio([near, external], [far, internal])}=${dividedSubstitutionTex(radToTex(outer), radToTex(inner))}=${radToTex(relative)}`,
          `\\dfrac{\\overline{${polygon([near, point])}}}{\\overline{${polygon([near, far])}}}=${dividedSubstitutionTex(radToTex(relative), radToTex(relative) + '+1')}=${radToTex(edgeShare)}`,
        ],
        triangles,
      };
    }
    if (b.kind === 'section.menelaus') {
      const crossing = interiorCevians(
        b,
        premises,
        d,
        consumers.map((i) => i.rule),
      );
      if (crossing) {
        const { end, vertex, middle, inner, outer, target } = crossing;
        return {
          title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
          note: tr(
            'Проведём {{0}}. В треугольнике {{1}} отрезки {{0}} и {{2}} соединяют две вершины с внутренними точками противоположных сторон, поэтому пересекаются внутри треугольника. Их пересечение {{3}} лежит на ребре {{2}}.',
            [plain([outer, inner]), plain([end, vertex, outer]), plain([end, middle]), plain([target])],
          ),
          lines: [
            `${polygon([inner])}\\in [${polygon([end, vertex])}],\\quad ${polygon([middle])}\\in [${polygon([vertex, outer])}]`,
            `${meet},\\quad ${polygon([target])}\\in [${polygon([end, middle])}]`,
          ],
        };
      }
      const reading = menelausReading(b, premises, d, names);
      if (!reading || !interior(d.t)) return;
      return {
        title: tr('След в плоскости ({{0}})', [names.plainPlane(construct.plane)]),
        note: reading.note,
        lines: [meet, ...reading.rows],
      };
    }
  }
  if (construct?.kind !== 'construction.parallel-intersection' || b.kind !== 'section.scale-as-division' || !interior(d.t)) return;
  const composition = inferences.get(argument.premises[0].evidence.app);
  if (composition?.binding.kind !== 'section.scale-compose') return;
  const triangle = composition.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((i) => i?.binding.kind === 'section.triangle-scale');
  const similarity = triangle?.binding;
  if (!triangle || similarity?.kind !== 'section.triangle-scale') return;
  const { first, second, via } = composition.binding;
  const sideRatio = scale(composition, first, via),
    edgeRatio = scale(composition, via, second);
  const known = triangle.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((i) => i?.binding.kind === 'section.scale-compose');
  if (!sideRatio || !edgeRatio || !radEq(radMul(sideRatio, edgeRatio), d.t) || known?.binding.kind !== 'section.scale-compose') return;
  const reference = known.binding.via;
  const upper = scale(known, similarity.knownFirst, reference),
    lower = scale(known, similarity.knownSecond, reference);
  if (!upper || !lower || !radEq(upper, radMul(lower, sideRatio))) return;
  const transfer = inferences.get(
    inferences.get(owner)!.premises.find(({ claim }) => claim.kind === 'direction-in-plane')?.evidence.app ?? '',
  )?.binding;
  if (transfer?.kind !== 'section.plane-direction-transfer' || transfer.second !== construct.plane) return;
  // The theorem transports a direction even between coincident planes. Distinct disjoint native faces justify strict parallelism.
  const nativeFace = (plane: string) =>
    [...inferences.values()].map((i) => i.binding).find((b) => b.kind === 'section.native-face' && b.plane === plane);
  const sourceFace = nativeFace(transfer.first),
    targetFace = nativeFace(transfer.second);
  if (
    sourceFace?.kind !== 'section.native-face' ||
    targetFace?.kind !== 'section.native-face' ||
    sourceFace.cycle.some((id) => targetFace.cycle.includes(id))
  )
    return;
  const title = tr('Параллельный след в плоскости ({{0}})', [names.plainPlane(construct.plane)]);
  const trace = `${polygon([construct.through, point])}\\parallel ${polygon(construct.direction)},\\quad ${polygon([point])}\\in ${polygon(construct.carrier)}`;
  const similar = `\\triangle ${polygon(similarity.first)}\\sim\\triangle ${polygon(similarity.second)}`;
  const knownSides = `${ratio(similarity.knownFirst, reference)}=${radToTex(upper)},\\quad ${ratio(similarity.knownSecond, reference)}=${radToTex(lower)}`;
  const triangles = [similarity.first, similarity.second] as const;
  const referenceShare = composition.premises
    .map(({ evidence }) => inferences.get(evidence.app))
    .find((inference) => inference?.binding.kind === 'section.scale-compose');
  if (radEq(sideRatio, RAD_ONE) && referenceShare?.binding.kind === 'section.scale-compose') {
    const earlierEdge = referenceShare.binding.via;
    const earlierShare = scale(referenceShare, via, earlierEdge);
    const equalEdges = scale(referenceShare, earlierEdge, second);
    if (earlierShare && radEq(earlierShare, d.t) && equalEdges && radEq(equalEdges, RAD_ONE)) {
      return {
        title,
        note: tr(
          'Следы на противоположных параллельных гранях параллельны. Через {{0}} проводим параллель к {{1}}. У треугольников соответственные стороны параллельны и {{2}} = {{3}}, поэтому они равны. Рёбра {{4}} и {{5}} равны, значит, найденные точки делят их в одном отношении.',
          [
            plain([construct.through]),
            plain(construct.direction),
            plain(similarity.knownFirst),
            plain(similarity.knownSecond),
            plain(earlierEdge),
            plain(second),
          ],
        ),
        lines: [
          trace,
          knownSides,
          `${similar},\\quad ${polygon(first)}=${polygon(via)}`,
          `${ratio(first, second)}=${ratio(via, earlierEdge)}=${radToTex(d.t)},\\quad ${polygon([point])}\\in [${polygon(second)}]`,
        ],
        triangles,
      };
    }
  }
  const forward = signedScale(composition, first, via),
    along = signedScale(composition, via, second);
  const placedOnRay =
    forward &&
    along &&
    radSign(forward) > 0 &&
    radSign(along) > 0 &&
    first[0] === d.a &&
    first[1] === point &&
    second[0] === d.a &&
    second[1] === d.b;
  if (
    consumers.length === 1 &&
    consumers[0].owner === boundary.owner &&
    forward &&
    along &&
    interior(forward) &&
    interior(along) &&
    first[0] === d.a &&
    first[1] === point &&
    second[0] === d.a &&
    second[1] === d.b
  ) {
    return {
      title,
      note: tr(
        'Параллельные плоскости ({{0}}) и ({{1}}) дают параллельные следы. Через {{2}} проведём параллель к {{3}} до пересечения с {{4}} в точке {{5}}. Соответственные стороны треугольников сонаправлены, поэтому {{5}} лежит на луче {{4}}. По подобию отрезок от начала луча до {{5}} короче ребра.',
        [
          names.plainPlane(transfer.first),
          names.plainPlane(construct.plane),
          plain([construct.through]),
          plain(construct.direction),
          plain(second),
          plain([point]),
        ],
      ),
      lines: [
        trace,
        similar,
        knownSides,
        `${ratio(first, via)}=${ratio(similarity.knownFirst, similarity.knownSecond)}=${radToTex(sideRatio)}`,
        `${polygon(first)}<${polygon(via)}=${valueInContextTex(edgeRatio, 'factor')}\\cdot ${polygon(second)},\\quad ${polygon([point])}\\in [${polygon(second)}]`,
      ],
      triangles,
    };
  }
  return {
    title,
    note: tr(
      placedOnRay
        ? 'Противоположные грани ({{0}}) и ({{1}}) дают параллельные следы. Через {{2}} проводим параллель к {{3}} до встречи с {{4}} в {{5}}. Соответственные стороны треугольников сонаправлены, поэтому {{5}} лежит на луче {{4}}. Доля ребра меньше единицы.'
        : 'Параллельные плоскости ({{0}}) и ({{1}}) дают параллельные следы. Через {{2}} проводим параллель к {{3}} до встречи с {{4}} в точке {{5}}. По подобию доля ребра меньше единицы.',
      [
        names.plainPlane(transfer.first),
        names.plainPlane(construct.plane),
        plain([construct.through]),
        plain(construct.direction),
        plain(construct.carrier),
        plain([point]),
      ],
    ),
    lines: [
      trace,
      similar,
      knownSides,
      `${ratio(first, via)}=${ratio(similarity.knownFirst, similarity.knownSecond)}=${dividedSubstitutionTex(radToTex(upper), radToTex(lower))}=${radToTex(sideRatio)}`,
      `${ratio(first, second)}=${ratio(first, via)}\\cdot${ratio(via, second)}=${valueInContextTex(sideRatio, 'factor')}\\cdot${valueInContextTex(edgeRatio, 'factor')}=${radToTex(d.t)}`,
    ],
    triangles,
  };
}
