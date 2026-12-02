import { regularPrismSurfaceGroups } from './nativeSolidReading';
import { traceConstructionGroups } from './traceConstructionReading';
import { midpointSectionGroups } from './midpointSectionReading';
import { boxCentreAreaOwner } from './boxCentreVolumeReading';
import { axialTriangleRoles } from '../planning/techniques/presentations/angleLinesCarrier';
import { presentationView } from '../planning/techniques/presentationView';
import {
  checkedTeachingApplications,
  completeTeachingWitnesses,
  rootAngleWitness,
  sameWitnessRays,
  witnessCues,
  witnessPointIds,
} from '../templates/witnesses';
/** Localized presentation consumes checked mathematical assertions, never the old formula strings. */
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { capitalize, displayName } from '../../math/format';
import { beyondEdge, vAdd, vEq, vScale, type V3 } from '../../math/vec3';
import { schoolGoalTitle, schoolIntroducedClause, schoolIntroducedTitle } from './schoolProofNames';
import { NOTE_BUDGET, type CueColor, type Cue } from '../types';
import { inTaskPlaneOrder } from '../planeNameOrder';
import { stepDefinedLabels } from '../solutionLabels';
import { planeReference } from './planes';
import { claimPoints } from './truth';
import { factKey, semanticPlaneId, stableKey } from './identity';
import { semanticPlaneCue } from './planeCue';
import { extendedCutTriangle } from './trihedralCorner';
import { figureFaces } from './sectionTruth';
import { proofRenderSource, renderProof } from './render';
import {
  allocateRenderNames,
  buildGraphRenderPlan,
  renderFingerprint,
  renderTopologicalOrder,
  validateGraphRenderPlan,
} from './renderGraph';
import { assertionReading, checkSemanticExplanation, proposeForBudgeting, proposeSemanticExplanation } from './semanticExplanation';
import {
  budgetSemanticNode,
  mainAssertions,
  renderSemanticExplanationNode,
  type SemanticExplanationFragment,
} from './semanticExplanationRender';
import type { SemanticExplanationGap } from './semanticExplanationTypes';
import type { GraphNamingContext } from './renderGraphTypes';
import type { Application, Claim, LineRef, ProofSnapshot, RenderedProof, RenderPlan, ReplayedProof } from './types';
import { STEP_ROW_LIMIT, physicalRows } from './stepRows';
import { planarAreaCompatibility } from './planarAreaParagraph';
import { commonCutIntroductions } from './commonCutIntroductions';

/**
 * The note of a paragraph says what follows and why, as a teacher would: one sentence per theorem, with the reason
 * attached to the fact it proves. Definitions, incidence and the given values are not narrated; where no theorem is
 * left, the note falls back to the definitions the paragraph stands on.
 */
export function mathematicalNoteParts(fragment: SemanticExplanationFragment): readonly string[] | null {
  if (fragment.paragraphReading) {
    const parts = [...fragment.introductions, fragment.paragraphReading.note];
    return parts.join(' ').length <= NOTE_BUDGET ? parts : null;
  }
  const covered = new Set(fragment.justifications.flatMap((reason) => reason.goals));
  const sentences = (reasons: SemanticExplanationFragment['justifications'], most: number): string[] => {
    const result: string[] = [];
    // Keep the proof order: a sentence using a perpendicular belongs after the theorem that establishes it.
    for (let start = 0; start < reasons.length;) {
      const reason = reasons[start++];
      if (reason.explanation) {
        result.push(reason.explanation);
        continue;
      }
      const facts = new Set(reason.facts),
        quantities = new Set(reason.quantities);
      while (start < reasons.length && !reasons[start].explanation && reasons[start].basis === reason.basis) {
        for (const fact of reasons[start].facts) facts.add(fact);
        for (const quantity of reasons[start].quantities) quantities.add(quantity);
        start++;
      }
      if (facts.size) result.push(tr('Получаем: {{0}} {{1}}.', [[...facts].slice(0, most).join('; '), reason.basis]));
      if (quantities.size) result.push(tr('Найдём {{0}} {{1}}.', [[...quantities].slice(0, most).join(', '), reason.basis]));
    }
    return result;
  };
  const reasons = fragment.justifications.filter((reason) => !reason.foundational && !reason.bookkeeping);
  // A predicate without a theorem of its own is still a statement of the paragraph.
  const stated = [...new Set(fragment.notes)]
    .filter((note) => !covered.has(note))
    .map((note) => capitalize(/[.!?]$/.test(note) ? note : `${note}.`));
  const wordings = (most: number, withStated: boolean): string[] => {
    const reasoned = sentences(reasons, most),
      said = withStated ? stated : [];
    const definitions =
      reasoned.length || said.length
        ? []
        : sentences(
            fragment.justifications.filter((reason) => reason.goals.length <= 3 && !reason.bookkeeping),
            most,
          );
    return [...fragment.introductions, ...(fragment.reductions ?? []), ...reasoned, ...said, ...definitions];
  };
  // Choose the fullest wording that fits. Mandatory introductions and geometric reductions stay; an overflow refines the paragraph.
  for (const [most, withStated] of [
    [99, true],
    [3, true],
    [2, false],
    [1, false],
  ] as const) {
    const parts = wordings(most, withStated);
    if (parts.length && parts.join(' ').length <= NOTE_BUDGET) return parts;
  }
  // A list of theorem names cannot replace their conclusions and applicability.
  // The checked paragraph refinement must separate the mathematical ideas.
  if (reasons.length) return null;
  const mandatory = [...fragment.introductions, ...(fragment.reductions ?? [])];
  if (mandatory.length) return mandatory.join(' ').length <= NOTE_BUDGET ? mandatory : null;
  return [tr('Используем данные условия и определения построений.')];
}
const mathematicalNote = (fragment: SemanticExplanationFragment) => {
  const parts = mathematicalNoteParts(fragment);
  if (!parts) throw Error('Semantic paragraph has over-budget mandatory mathematical wording');
  return parts.join(' ');
};

/** Claims that restate an incidence, a position or a definition: a step is never titled by one while it proves something else. */
const TRIVIAL_TITLES: ReadonlySet<string> = new Set([
  'in-plane',
  'not-in-plane',
  'on-line',
  'line-in-plane',
  'direction-in-plane',
  'division',
  'convex-polygon',
  'noncollinear',
  'not-parallel-directions',
  'not-orthogonal-directions',
  'unequal-length',
  'length-less',
  'parallel-plane-directions',
]);

/**
 * How many candidate orders the packing of paragraphs tries; each is derived from the structure of the proof alone. One
 * order is exact but can leave a paragraph that another order merges: four never gave more steps than the earlier packing
 * over the library corpus, and fewer orders did.
 */
const PACKING_ORDERS = 4;

/** What one step of the board holds: its formula lines and the rows they wrap into. */
const BOARD_ITEMS = 6;

/** A paragraph with at most this many rows does not stand alone while another paragraph can take it. */
const SHORT_PARAGRAPH_ROWS = 2;

/** Omitting whole checked statements is a gap; changing or adding a statement is a contradiction. */
function onlyOmittedStatements(actual: string, expected: readonly string[]): boolean {
  let remainder = actual;
  for (const statement of expected)
    if (remainder === statement) remainder = '';
    else if (remainder.startsWith(`${statement} `)) remainder = remainder.slice(statement.length + 1);
  return remainder === '';
}

function fixedNaming(snapshot: ProofSnapshot, proof: ReplayedProof, names: RenderedProof['names']): GraphNamingContext {
  const naming: GraphNamingContext = {
    names,
    point(id) {
      const name = names[id],
        position = proof.points[id];
      if (name === undefined || !position) throw Error('Semantic publication lacks a displayed point');
      return { id, name, position };
    },
    planeRef(id) {
      if (!snapshot.planes[id]) throw Error('Semantic publication lacks a plane definition');
      return planeReference(snapshot.planes[id]);
    },
    plane(id) {
      const record = snapshot.planes[id];
      if (!record || !('triple' in record)) throw Error('Semantic publication requires a plane through points');
      return (record.displayOrder ?? record.triple).map((point) => naming.point(point));
    },
    forApplication() {
      return naming;
    },
  };
  return naming;
}

/**
 * A segment is lettered once in a step, whichever cues reach it: the stage's own, a witness written from the other end, or a measurement.
 * The measurement carries the length, so it stands over a bare name; between equals the later one carries the checked styling.
 * A cue without a letter marks a comparison role only and is judged against its own kind.
 */
function supersededSegment(cue: Extract<Cue, { kind: 'segment' }>, at: number, cues: readonly Cue[]): boolean {
  const ends = (segment: Extract<Cue, { kind: 'segment' }>) => [stableKey(segment.from), stableKey(segment.to)].sort().join('\0');
  const rank = (segment: Extract<Cue, { kind: 'segment' }>) => (segment.labelKind === 'measurement' ? 2 : segment.label ? 1 : 0);
  return cues.some(
    (other, position) =>
      position !== at &&
      other.kind === 'segment' &&
      ends(other) === ends(cue) &&
      (rank(cue) === 0 ? rank(other) === 0 && position > at : rank(other) > rank(cue) || (rank(other) === rank(cue) && position > at)),
  );
}

function retainedCues(cues: readonly Cue[], available: ReadonlySet<string>, names: RenderedProof['names'], proof: ReplayedProof): Cue[] {
  const positions = [...available].map((id) => proof.points[id]).filter((point): point is V3 => !!point);
  const known = (point: V3) => positions.some((value) => vEq(value, point));
  return cues.filter((cue) => {
    switch (cue.kind) {
      case 'point':
        return (
          known(cue.at) && (cue.label === undefined || [...available].some((id) => displayName(names[id]) === displayName(cue.label!)))
        );
      case 'segment':
      case 'vector':
        return known(cue.from) && known(cue.to);
      case 'angle':
        return known(cue.at) && known(cue.toward1) && known(cue.toward2);
      case 'plane':
        return !cue.outline || cue.outline.every(known);
      case 'polygon':
        return cue.points.every(known);
      case 'line':
        return known(cue.through);
      case 'circle':
        return known(cue.center);
      case 'body':
        return true;
    }
  });
}

/** Ordering metadata only: this relation never supplies proof ancestry, points or evidence. */
export function addPresentationPrecedence(parents: Map<string, Set<string>>, before: string, after: string): boolean {
  if (!parents.has(before) || !parents.has(after)) throw Error('Unknown presentation application');
  const pending = [before],
    seen = new Set<string>();
  // A path from before back to after would close a cycle. Original and accepted presentation dependencies both count.
  while (pending.length) {
    const id = pending.pop()!;
    if (id === after) return false;
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push(...parents.get(id)!);
  }
  parents.get(after)!.add(before);
  return true;
}

/** Refine presentation paragraphs for readability without changing a mathematical application or its price. */
export function renderSemanticProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  originalPlan: RenderPlan,
  fixedNames: Readonly<Record<string, string>> = {},
  keepParagraphs = false,
  cueColors?: { readonly line: (line: LineRef) => CueColor; readonly plane: (id: string) => CueColor },
): { readonly rendered: RenderedProof; readonly plan: RenderPlan } {
  const renderSource = proofRenderSource(snapshot, proof);
  const graph = renderSource.graph;
  const { cuts, contains: sameCut } = commonCutIntroductions(snapshot, graph.applications);
  // Teaching order never authorizes a point, fact or name: the original graph remains the authority below.
  const presentationParents = new Map(graph.order.map((id) => [id, new Set(graph.dependencies.get(id)!)]));
  const anglePremises = (app: (typeof proof.applications)[number]) =>
    app.premises.filter((ref) => graph.applications.get(ref.app)!.outputs[ref.output].kind === 'angle');
  for (const reductionId of graph.order) {
    const reduction = graph.applications.get(reductionId)!;
    if (
      !['angle.linear-dihedral', 'angle.dihedral-realization', 'angle.dihedral-half-plane', 'angle.planes'].includes(reduction.binding.kind)
    )
      continue;
    if (!anglePremises(reduction).length) continue;
    const ancestors = graph.ancestry.get(reduction.id)!;
    const metrics = graph.order.filter((id) => {
      const app = graph.applications.get(id)!;
      return ancestors.has(id) && app.outputs.some((claim) => claim.kind === 'angle') && !anglePremises(app).length;
    });
    for (const metric of metrics) {
      for (const geometry of graph.order) {
        const app = graph.applications.get(geometry)!;
        if (!ancestors.has(geometry) || !app.outputs.length || !app.outputs.every((claim) => assertionReading(claim) === 'predicate'))
          continue;
        // Metric-dependent geometry keeps its original dependency order; shared source ancestors already precede arithmetic.
        if (graph.ancestry.get(geometry)!.has(metric) || graph.ancestry.get(metric)!.has(geometry)) continue;
        addPresentationPrecedence(presentationParents, geometry, metric);
      }
    }
  }

  const fitsPlanarArea = planarAreaCompatibility(snapshot, proof);
  const consumedOutputs = new Map<string, Set<number>>();
  for (const ref of [proof.root, ...proof.applications.flatMap((application) => application.premises)]) {
    const outputs = consumedOutputs.get(ref.app) ?? new Set<number>();
    outputs.add(ref.output);
    consumedOutputs.set(ref.app, outputs);
  }
  const rootApp = graph.applications.get(proof.root.app)!;
  const rootClaim = rootApp.outputs[proof.root.output];
  if (rootApp.binding.kind === 'angle.line-plane-projection') {
    const foot = rootApp.premises.find((ref) => graph.applications.get(ref.app)!.outputs[ref.output].kind === 'foot-plane');
    const placement = snapshot.points[rootApp.binding.far]?.definition;
    if (
      foot &&
      (placement?.kind === 'division' || placement?.kind === 'midpoint') &&
      (placement.a === rootApp.binding.foot || placement.b === rootApp.binding.foot)
    ) {
      for (const ref of anglePremises(rootApp))
        for (const id of graph.ancestry.get(ref.app)!)
          if (graph.applications.get(id)!.outputs.some((claim) => claim.kind === 'length-sq') && !graph.ancestry.get(foot.app)!.has(id))
            addPresentationPrecedence(presentationParents, foot.app, id);
    }
  }
  const axial = rootApp.binding.kind === 'angle.lines' ? axialTriangleRoles(presentationView(proof)) : null;
  if (axial) for (const radius of axial.radii) addPresentationPrecedence(presentationParents, axial.diagonal.id, radius.id);
  const dihedralCosine =
    rootApp.binding.kind === 'angle.linear-dihedral' || rootApp.binding.kind === 'angle.dihedral-realization'
      ? anglePremises(rootApp)
          .map((ref) => graph.applications.get(ref.app)!)
          .find((app) => app.binding.kind === 'angle.cosine')
      : undefined;
  const sectionArea = rootClaim.kind === 'section-area-sq';
  // Grouping hints over existing checked claims, never a second proof language.
  const phase = (id: string): string | undefined => {
    if (!sectionArea) return undefined;
    const app = graph.applications.get(id)!;
    if (app.rule === 'source.admit' || app.rule.startsWith('definition.')) return undefined;
    const claims = app.outputs.filter((_, output) => consumedOutputs.get(id)?.has(output));
    if (claims.some((claim) => claim.kind === 'section-boundary')) return 'boundary';
    if (claims.some((claim) => claim.kind === 'shape' || claim.kind === 'square' || claim.kind === 'regular-polygon')) return 'shape';
    if (claims.some((claim) => claim.kind === 'length-sq')) return 'metric';
    if (claims.some((claim) => claim.kind === 'polygon-area-sq' || claim.kind === 'triangle-area-sq')) return 'area';
    return undefined;
  };
  const boundary = graph.order.find((id) => phase(id) === 'boundary');
  if (boundary) {
    for (const id of graph.order) {
      const role = phase(id);
      if (role && role !== 'boundary') addPresentationPrecedence(presentationParents, boundary, id);
    }
    const section = graph.applications.get(boundary)!.binding;
    if (section.kind === 'section.boundary') {
      const sectionAncestors = graph.ancestry.get(boundary)!;
      for (const id of sectionAncestors) {
        const membership = graph.applications.get(id)!.binding;
        if (membership.kind !== 'section.parallel-membership' || membership.plane !== section.plane) continue;
        for (const constructionId of sectionAncestors) {
          const construction = graph.applications.get(constructionId)!.binding;
          if (
            construction.kind === 'construction.line-intersection' &&
            [construction.first, construction.second].some((line) => line.includes(membership.through) && line.includes(membership.point))
          )
            addPresentationPrecedence(presentationParents, id, constructionId);
        }
      }
    }
  }
  for (const shape of graph.order.filter((id) => phase(id) === 'shape'))
    for (const metric of graph.order.filter((id) => phase(id) === 'metric')) addPresentationPrecedence(presentationParents, shape, metric);
  // The figure's kind and its lengths are one idea (the lengths prove the kind): a step may state both. A boundary or an area stands alone.
  const oneIdea = (owners: readonly string[]) =>
    new Set(
      owners
        .map(phase)
        .map((role) => (role === 'shape' || role === 'metric' ? 'figure' : role))
        .filter(Boolean),
    ).size <= 1;
  const drawParagraph = (applications: readonly Application[], active: GraphNamingContext) => {
    const named = new Map<string, ReturnType<GraphNamingContext['point']>>();
    const cues: Cue[] = [];
    const comparedPlanes = new Set(
      applications.flatMap((app) =>
        app.binding.kind === 'section.area-projection' || app.binding.kind === 'angle.area-projection'
          ? [app.binding.first, app.binding.second]
          : [],
      ),
    );
    const drawnSegments = new Set<string>(),
      drawnPlanes = new Set<string>();
    const point = (id: string) => {
      const value = active.point(id);
      named.set(id, value);
      return value;
    };
    const segment = (line: LineRef, extensionOf?: LineRef) => {
      const first = point(line[0]),
        second = point(line[1]);
      const key = JSON.stringify([...line].sort());
      if (drawnSegments.has(key)) return;
      drawnSegments.add(key);
      if (!vEq(first.position, second.position))
        cues.push({
          kind: 'segment',
          from: first.position,
          to: second.position,
          label: `${displayName(first.name)}${displayName(second.name)}`,
          color: cueColors?.line(extensionOf ?? line) ?? 'aux',
          ...(extensionOf && { dashed: true }),
        });
    };
    const plane = (id: string) => {
      if (comparedPlanes.has(id)) return;
      const key = semanticPlaneId(snapshot.planes[id]);
      if (drawnPlanes.has(key)) return;
      drawnPlanes.add(key);
      cues.push(semanticPlaneCue(snapshot, active, id, cueColors?.plane(id) ?? 'aux'));
    };
    for (const application of applications) {
      // The projection theorem supplies both compared contours; source ports certify
      // correspondence and do not add separate perpendicular construction drawings.
      if (comparedPlanes.size && application.rule === 'source.admit') continue;
      const outputs = application.outputs.filter((_claim, index) => consumedOutputs.get(application.id)?.has(index));
      for (const id of [...application.introduces, ...outputs.flatMap((claim) => claimPoints(snapshot, claim))]) point(id);
      if (application.binding.kind === 'construction.line-intersection') {
        const meet = application.binding;
        for (const carrier of [meet.first, meet.second]) {
          segment(carrier);
          const end = beyondEdge({ from: point(carrier[0]).position, to: point(carrier[1]).position }, point(meet.point).position);
          if (end) segment([carrier[end === 'from' ? 0 : 1], meet.point], carrier);
        }
      }
      // The opposite-edge volume theorem reads the tetrahedron of both lines: its six edges include the ones across them.
      if (application.binding.kind === 'distance.lines-volume') {
        const vertices = [...application.binding.first, ...application.binding.second];
        for (let at = 0; at < vertices.length; at++)
          for (let next = at + 1; next < vertices.length; next++) segment([vertices[at], vertices[next]]);
      }
      if (application.binding.kind === 'distance.from-volume') {
        // The height comparison reads the same tetrahedron over its checked triangular base.
        const [a, b, c] = application.binding.base;
        segment([a, b]);
        segment([b, c]);
        segment([c, a]);
      }
      // The inverse projection theorem compares a triangle with its projection; each stands for its plane.
      if (application.binding.kind === 'angle.area-projection') {
        const { triangle, projected } = application.binding;
        for (const [contour, color] of [
          [triangle, 'a'],
          [projected, 'b'],
        ] as const)
          cues.push({
            kind: 'polygon',
            points: contour.map((id) => point(id).position),
            color,
            label: contour.map((id) => displayName(point(id).name)).join(''),
          });
      }
      for (const claim of outputs) {
        if (claim.kind === 'length-sq') segment(claim.segment);
        else if (claim.kind === 'angle') {
          const target = claim.target;
          if (target.kind === 'lines') {
            segment(target.first);
            segment(target.second);
          } else if (target.kind === 'rays') {
            segment([target.at, target.first]);
            segment([target.at, target.second]);
          } else if (target.kind === 'line-plane') {
            segment(target.line);
            plane(target.plane);
          } else if (target.kind === 'planes') {
            plane(target.first);
            plane(target.second);
          } else segment(target.edge);
        } else if (claim.kind === 'planes-perpendicular' || claim.kind === 'planes-parallel') {
          plane(claim.first);
          plane(claim.second);
        } else if (claim.kind === 'line-position' || claim.kind === 'distance-between-lines-sq') {
          segment(claim.first);
          segment(claim.second);
        } else if (claim.kind === 'distance-to-line-sq') segment(claim.line);
        else if (claim.kind === 'distance-sq') plane(claim.plane);
        else if (claim.kind === 'square-bipyramid-boundary') {
          cues.push(...claim.faces.map((face): Cue => ({ kind: 'polygon', points: face.map((id) => point(id).position), color: 'aux' })));
        } else if (claim.kind === 'bipyramid-poles' || claim.kind === 'bipyramid-partition') {
          segment(claim.poles);
          cues.push({ kind: 'polygon', points: claim.equator.map((id) => point(id).position), color: 'aux' });
        } else if (claim.kind === 'on-line') segment(claim.line);
        else if (claim.kind === 'foot-line') {
          segment(claim.line);
          segment([claim.point, claim.foot]);
        } else if (
          claim.kind === 'orthogonal-directions' ||
          claim.kind === 'parallel-directions' ||
          claim.kind === 'equal-directed-segments' ||
          claim.kind === 'equal-length'
        ) {
          segment(claim.first);
          segment(claim.second);
          if (claim.kind === 'orthogonal-directions') {
            const at = claim.first.find((id) => claim.second.includes(id));
            if (at) {
              const first = claim.first.find((id) => id !== at)!,
                second = claim.second.find((id) => id !== at)!;
              cues.push({
                kind: 'angle',
                at: point(at).position,
                toward1: point(first).position,
                toward2: point(second).position,
                color: 'aux',
              });
            }
          }
        } else if (claim.kind === 'line-perp-plane' || claim.kind === 'line-in-plane' || claim.kind === 'line-plane-parallel') {
          segment(claim.line);
          plane(claim.plane);
        } else if (claim.kind === 'foot-plane') {
          segment([claim.point, claim.foot]);
          plane(claim.plane);
        } else if (claim.kind === 'triangle-area-sq')
          cues.push({ kind: 'polygon', points: claim.triangle.map((id) => point(id).position), color: cueColors ? 'aux' : 'a' });
        else if ('cycle' in claim)
          cues.push({ kind: 'polygon', points: claim.cycle.map((id) => point(id).position), color: cueColors ? 'aux' : 'a' });
      }
      // The angle between lines is read on the rays of its definition, which may stand away from both lines.
      if (application.binding.kind === 'angle.lines') {
        segment([application.binding.at, application.binding.a]);
        segment([application.binding.at, application.binding.b]);
      }
      // The three perpendiculars theorem reads the perpendicular and the projection of the inclined line.
      if (application.binding.kind === 'perpendicular.three') {
        segment([application.binding.point, application.binding.projection]);
        segment([application.binding.projection, application.binding.foot]);
      }
      if (application.binding.kind === 'regular.inscribed-right-angle' || application.binding.kind === 'regular.hexagon-diameter')
        segment(application.binding.diameter);
    }
    // A standalone division is read on its carrier, even if the next paragraph supplies the first metric.
    if (!drawnSegments.size)
      for (const application of applications)
        for (const claim of application.outputs)
          if (claim.kind === 'division' && application.introduces.includes(claim.point)) segment([claim.a, claim.b]);
    const names = [...named.values()],
      points = [...named.keys()];
    cues.push(...names.map((point): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })));
    return {
      title: tr('Свойства заданной фигуры'),
      cues,
      uses: points,
    };
  };
  // Drawings depend on checked claims and theorem witnesses; no discarded
  // mathematical template is evaluated just to obtain layout hints.
  validateGraphRenderPlan(graph, originalPlan);
  const allocatedNames = allocateRenderNames(graph, renderSource.scene, fixedNames);
  const naming = fixedNaming(snapshot, proof, allocatedNames),
    reserved = [...snapshot.reservedNames, ...Object.values(allocatedNames)];
  const angleCorrespondence = rootAngleWitness(proof);
  const resultAngle = angleCorrespondence?.kind === 'rays' ? angleCorrespondence : null;
  const resultRays = resultAngle && {
    at: proof.points[resultAngle.at],
    first: proof.points[resultAngle.first],
    second: proof.points[resultAngle.second],
  };
  const teachingDrawing = (applications: readonly import('./types').Application[]) => {
    const teaching = checkedTeachingApplications(proof, applications);
    const rootBlock = applications.some((app) => app.id === proof.root.app);
    if (!teaching.length && !(resultAngle && rootBlock)) return null;
    const witnesses = completeTeachingWitnesses(teaching);
    const angles = [
      ...(witnesses.angles ?? []).map((angle) => ({
        ...angle,
        color:
          rootBlock &&
          angle.color === 'result' &&
          !(
            resultRays &&
            sameWitnessRays(
              { at: proof.points[angle.at], first: proof.points[angle.first], second: proof.points[angle.second] },
              resultRays,
            )
          )
            ? ('aux' as const)
            : angle.color,
      })),
      ...(resultAngle && rootBlock ? [resultAngle] : []),
      ...teaching.flatMap((app) => {
        const b = app.binding;
        if (b.kind !== 'metric.isosceles-trapezoid-altitude' && b.kind !== 'section.area-parallel-bases') return [];
        const along = b.bases[0].find((id) => !vEq(proof.points[id], proof.points[b.foot]))!;
        return [{ at: b.foot, first: b.vertex, second: along, color: 'aux' as const }];
      }),
    ];
    const complete = {
      ...witnesses,
      angles: [
        ...new Map(angles.map((angle) => [JSON.stringify([angle.at, [angle.first, angle.second].sort(), angle.color]), angle])).values(),
      ],
    };
    const required = witnessPointIds(snapshot, complete);
    const ancestry = new Set(applications.flatMap((app) => [app.id, ...graph.ancestry.get(app.id)!]));
    for (const id of required) {
      const owner = graph.introductions.get(id);
      if (!proof.points[id] || (owner ? !ancestry.has(owner) : snapshot.points[id]?.origin !== 'given'))
        throw Error('Required teaching witness lacks checked introduction ancestry');
    }
    return { teaching, witnesses: complete, required };
  };
  // Contiguous topological groups preserve the checked quotient and make grouping independent of discovery and locale.
  const traceGroups = traceConstructionGroups(proof, graph.ancestry);
  const traceOrder = new Map(traceGroups?.flatMap((group, at) => group.map((id) => [id, at] as const)));
  const projectedTrace = !!traceGroups && rootApp.binding.kind === 'section.area-goal';
  if (traceGroups && projectedTrace) {
    const cuts = traceGroups.flatMap((group) => {
      const introduction = group.find((id) => graph.applications.get(id)!.introduces.length);
      const placement = group.find((id) => {
        const kind = graph.applications.get(id)!.binding.kind;
        return kind === 'regular.transversal-division' || kind === 'section.parallelogram-trace-division';
      });
      return introduction && placement ? [{ introduction, placement }] : [];
    });
    for (let at = 1; at < cuts.length; at++) addPresentationPrecedence(presentationParents, cuts[at - 1].placement, cuts[at].introduction);
    if (boundary)
      for (const id of graph.order) {
        const angle = graph.applications.get(id)!;
        if (angle.binding.kind !== 'angle.right-ratio') continue;
        for (const premise of angle.premises)
          if (graph.applications.get(premise.app)!.binding.kind === 'perpendicular.plane-direction')
            addPresentationPrecedence(presentationParents, boundary, premise.app);
      }
  }
  const planFor = (groups: readonly (readonly string[])[]) => {
    const initial = buildGraphRenderPlan(graph, {
      anchors: new Set(graph.order),
      policy: {
        id: 'semantic-explanation-paragraphs-v1',
        partition: () => groups,
        split: (block) => [block.applications.map((app) => app.id)],
      },
    });
    const plan = {
      ...initial,
      blocks: (() => {
        const owner = new Map(initial.blocks.flatMap((block, at) => block.applications.map((app) => [app.id, at] as const)));
        const parents = new Map(initial.blocks.map((_, at) => [at, new Set<number>()]));
        for (const [id, dependencies] of presentationParents)
          for (const dependency of dependencies)
            if (owner.get(id) !== owner.get(dependency)) parents.get(owner.get(id)!)!.add(owner.get(dependency)!);
        const ordered = renderTopologicalOrder(
          initial.blocks.map((_, at) => at),
          parents,
          (at) => {
            const position = traceGroups ? Math.min(...initial.blocks[at].applications.map((app) => traceOrder.get(app.id)!)) : at;
            return String(position).padStart(12, '0') + String(at).padStart(12, '0');
          },
        );
        if (!ordered) throw Error('Semantic paragraphs cross checked witness teaching order');
        return ordered.map((at) => initial.blocks[at]);
      })().map((block) => {
        const geometricReduction = block.applications.some((app) =>
          ['angle.linear-dihedral', 'angle.dihedral-realization'].includes(app.binding.kind),
        );
        const pending = new Set(block.applications.map((app) => app.id));
        const applications: (typeof block.applications)[number][] = [];
        while (pending.size) {
          const ready = block.applications.filter(
            (app) => pending.has(app.id) && [...presentationParents.get(app.id)!].every((parent) => !pending.has(parent)),
          );
          if (!ready.length) throw Error('Semantic paragraph has cyclic application dependencies');
          // Geometry precedes independent arithmetic; premise and point-introduction ancestry remain authoritative.
          const chosen =
            (geometricReduction ? ready.find((app) => app.outputs.every((claim) => assertionReading(claim) === 'predicate')) : undefined) ??
            ready[0];
          applications.push(chosen);
          pending.delete(chosen.id);
        }
        const { defines: _defines, definedPoints: _definedPoints, ...unchanged } = block;
        const introduced = applications.flatMap((app) => app.introduces);
        return {
          ...unchanged,
          applications,
          ...(introduced.length === 1 ? { defines: introduced[0] } : introduced.length > 1 ? { definedPoints: introduced } : {}),
        };
      }),
    };
    validateGraphRenderPlan(graph, plan);
    for (const block of plan.blocks) teachingDrawing(block.applications);
    return plan;
  };
  const make = (groups: readonly (readonly string[])[]) => {
    const plan = planFor(groups);
    return { plan, checked: checkSemanticExplanation(snapshot, proof, proposeSemanticExplanation(snapshot, proof, plan.blocks)) };
  };
  /** An unchecked proposal of a candidate partition, for budgeting only: the packed partition is checked once at the end. */
  const budgeted = (groups: readonly (readonly string[])[]) => proposeForBudgeting(snapshot, proof, planFor(groups).blocks);
  const fits = (checked: Pick<ReturnType<typeof checkSemanticExplanation>, 'nodes' | 'expressions'>, owners: readonly string[]) => {
    if (!fitsPlanarArea(owners) || !oneIdea(owners)) return false;
    const node = checked.nodes.find(
      (item) => item.owners.length === owners.length && item.owners.every((owner) => owners.includes(owner)),
    )!;
    const previousLocale = appLocale();
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = budgetSemanticNode(checked, node.id, naming, false, proof.root, reserved);
        if (fragment.lines.length > BOARD_ITEMS || physicalRows(fragment.lines) > STEP_ROW_LIMIT || !mathematicalNoteParts(fragment))
          return false;
      }
      return true;
    } finally {
      setAppLocale(previousLocale);
    }
  };
  /**
   * One idea per step. Walking the proof from its answer back, each application joins the paragraph of the application
   * that first uses it, while the board still holds that paragraph (`fits`): a helper computation, a side fact and a
   * construction are written where they are used, and an application used by several paragraphs is written in the
   * first. A paragraph that would overflow keeps the application as a paragraph of its own. Bookkeeping that prints
   * no row (`mainAssertions`) always folds into its consumer. Every merge stays a checked acyclic quotient.
   */
  /** Whether contracting the partition keeps the dependency quotient acyclic (a cheap Kahn pass over the graph). */
  const acyclic = (groups: readonly (readonly string[])[]): boolean => {
    const owner = new Map(groups.flatMap((group, at) => group.map((id) => [id, at] as const)));
    const parents = groups.map(() => new Set<number>());
    const children = groups.map(() => [] as number[]);
    for (const [id, ids] of presentationParents)
      for (const parent of ids) {
        const from = owner.get(parent)!,
          to = owner.get(id)!;
        if (from !== to && !parents[to].has(from)) {
          parents[to].add(from);
          children[from].push(to);
        }
      }
    const pending = parents.map((set) => set.size);
    const ready = pending.flatMap((count, at) => (count === 0 ? [at] : []));
    for (let at = 0; at < ready.length; at++) for (const child of children[ready[at]]) if (--pending[child] === 0) ready.push(child);
    return ready.length === groups.length;
  };
  /**
   * Whether a paragraph made of these applications may be written as one step. A merge that makes the quotient cyclic or a
   * paragraph unsupported is not made. The same paragraph is asked for again by every candidate order of the packing, so the
   * answer is kept by its applications.
   */
  const fitted = new Map<string, boolean>();
  const mergeFits = (candidate: readonly (readonly string[])[], merged: readonly string[]): boolean => {
    try {
      if (!acyclic(candidate)) return false;
      // The cheap refusals come before the proposal of a whole partition for budgeting.
      if (!fitsPlanarArea(merged) || !oneIdea(merged)) return false;
      const key = [...merged].sort().join('\0');
      let known = fitted.get(key);
      if (known === undefined) fitted.set(key, (known = fits(budgeted(candidate), merged)));
      return known;
    } catch {
      return false;
    }
  };
  const inlineIntoConsumers = (order: readonly string[]): string[][] => {
    const position = new Map(order.map((id, at) => [id, at]));
    const consumers = new Map<string, string[]>(order.map((id) => [id, []]));
    for (const id of order) for (const parent of graph.dependencies.get(id)!) consumers.get(parent)!.push(id);
    const oneConstruction = (owners: readonly string[]) => {
      const points = owners.flatMap((id) => graph.applications.get(id)!.introduces);
      return points.length <= 1 || sameCut(points);
    };
    let groups: string[][] = order.map((id) => [id]);
    // Treat repeated marks as one construction before its other consumers can split it over different paragraphs.
    for (const cut of cuts) {
      const marks = order.filter((id) => graph.applications.get(id)!.introduces.some((point) => cut.has(point)));
      const candidate = [...groups.filter((group) => !group.some((id) => marks.includes(id))), marks];
      if (marks.length > 1 && mergeFits(candidate, marks)) groups = candidate;
    }
    const groupOf = (id: string) => groups.find((group) => group.includes(id))!;
    for (let at = order.length - 1; at >= 0; at--) {
      const id = order[at];
      const users = [...consumers.get(id)!].sort((x, y) => position.get(x)! - position.get(y)!);
      if (!users.length) continue;
      const source = groupOf(id);
      // The first user's paragraph, else the next one that keeps the quotient acyclic and the board within its budget.
      for (const target of [...new Set(users.map(groupOf))]) {
        if (target === source) break;
        const merged = [...target, ...source];
        if (!oneConstruction(merged)) continue;
        const candidate = [...groups.filter((group) => group !== target && group !== source), merged];
        if (!mergeFits(candidate, merged)) continue;
        groups = candidate;
        break;
      }
    }
    // Paragraphs left over because their user's board is full are siblings: those that feed the same paragraph and are
    // small together share one step instead of leaving a one-line step each.
    const firstUser = (group: readonly string[]): string[] | undefined => {
      const users = group
        .flatMap((id) => consumers.get(id)!)
        .filter((user) => !group.includes(user))
        .sort((x, y) => position.get(x)! - position.get(y)!);
      return users.length ? groupOf(users[0]) : undefined;
    };
    for (const user of [...new Set(groups.map(firstUser))]) {
      if (!user) continue;
      // Any two siblings that fit together share a step, not only neighbours in the visiting order: a merge that fails for one
      // pair must not hide another pair that fits.
      for (let merging = true; merging;) {
        merging = false;
        const siblings = groups.filter((group) => firstUser(group) === user).sort((x, y) => position.get(x[0])! - position.get(y[0])!);
        search: for (let i = 0; i < siblings.length; i++)
          for (let j = i + 1; j < siblings.length; j++) {
            const merged = [...siblings[i], ...siblings[j]];
            if (!oneConstruction(merged)) continue;
            const candidate = [...groups.filter((group) => group !== siblings[i] && group !== siblings[j]), merged];
            if (mergeFits(candidate, merged)) {
              groups = candidate;
              merging = true;
              break search;
            }
          }
      }
    }
    // The figure's kind and its lengths read as one idea: paragraphs of one uninterrupted run of the proof that carry them share a
    // step when they fit. The acyclic check keeps every dependency in order; a boundary or an area ends the run.
    const figure = (group: readonly string[]) => group.some((id) => phase(id) === 'shape' || phase(id) === 'metric');
    for (let merging = true; merging;) {
      merging = false;
      const ordered = [...groups].sort(
        (x, y) => Math.min(...x.map((id) => position.get(id)!)) - Math.min(...y.map((id) => position.get(id)!)),
      );
      search: for (let at = 0; at < ordered.length; at++) {
        if (!figure(ordered[at])) continue;
        for (let next = at + 1; next < ordered.length && figure(ordered[next]); next++) {
          const [first, second] = [ordered[at], ordered[next]];
          const merged = [...first, ...second];
          if (!oneConstruction(merged)) continue;
          const candidate = [...groups.filter((group) => group !== first && group !== second), merged];
          if (!mergeFits(candidate, merged)) continue;
          groups = candidate;
          merging = true;
          break search;
        }
      }
    }
    // A paragraph of one or two rows is no step of its own while a paragraph near it in the proof can hold it. A neighbour joins it
    // only within the same limits as every other merge: one construction, one idea, an acyclic quotient and the board's budget.
    const shortParagraph = (checked: ReturnType<typeof budgeted>, group: readonly string[]) => {
      const node = checked.nodes.find(
        (item) => item.owners.length === group.length && item.owners.every((owner) => group.includes(owner)),
      )!;
      const previousLocale = appLocale();
      try {
        setAppLocale('ru');
        return physicalRows(budgetSemanticNode(checked, node.id, naming, false, proof.root, reserved).lines) <= SHORT_PARAGRAPH_ROWS;
      } finally {
        setAppLocale(previousLocale);
      }
    };
    for (let merging = true; merging;) {
      merging = false;
      const ordered = [...groups].sort(
        (x, y) => Math.min(...x.map((id) => position.get(id)!)) - Math.min(...y.map((id) => position.get(id)!)),
      );
      const checked = budgeted(groups);
      search: for (let at = 0; at < ordered.length; at++) {
        if (!shortParagraph(checked, ordered[at])) continue;
        const nearest = ordered
          .flatMap((_, other) => (other === at ? [] : [other]))
          .sort((x, y) => Math.abs(x - at) - Math.abs(y - at) || y - x);
        for (const other of nearest) {
          const merged = [...ordered[at], ...ordered[other]];
          if (!oneConstruction(merged)) continue;
          const candidate = [...groups.filter((group) => group !== ordered[at] && group !== ordered[other]), merged];
          if (!mergeFits(candidate, merged)) continue;
          groups = candidate;
          merging = true;
          break search;
        }
      }
    }
    return groups;
  };
  let suggested = traceGroups ?? originalPlan.blocks.map((block) => block.applications.map((application) => application.id));
  const view = presentationView(proof);
  const dividedProjection =
    rootApp.binding.kind === 'angle.line-plane-projection' && view.apps('regular.hexagon-diameter').length > 0
      ? view.parentsOf(rootApp, 'foot-plane')[0]
      : undefined;
  if (dividedProjection && rootApp.binding.kind === 'angle.line-plane-projection') {
    const { far, foot } = rootApp.binding;
    const ray = view.parentsOf(rootApp, 'angle')[0];
    const leg = ray?.premises.find(({ app, output }) => {
      const claim = graph.applications.get(app)!.outputs[output];
      return claim.kind === 'length-sq' && claim.segment.includes(far) && claim.segment.includes(foot);
    });
    if (leg) suggested = view.stages([dividedProjection, graph.applications.get(leg.app)!], [rootApp]);
  }
  const dividedHeight =
    rootApp.binding.kind === 'distance.perpendicular' || rootApp.binding.kind === 'distance.from-foot'
      ? view.parentsOf(rootApp, 'length-sq').find((parent) => parent.binding.kind === 'similarity.parallel-division')
      : undefined;
  const fullHeight =
    dividedHeight && view.parentsOf(dividedHeight, 'length-sq').find((app) => app.binding.kind === 'pyramid.stated-height');
  if (fullHeight) suggested = view.stages([fullHeight, ...view.apps('pyramid.height-direction', 'square.centre')], [rootApp]);
  const volumeHeight =
    rootApp.binding.kind === 'distance.from-volume' &&
    view.parentsOf(rootApp, 'tetra-volume-sq').find((app) => app.binding.kind === 'volume.trirectangular');
  const heronBase = volumeHeight && view.parentsOf(rootApp, 'triangle-area-sq').find((app) => app.binding.kind === 'area.heron');
  if (volumeHeight && heronBase) suggested = view.stages([volumeHeight], [heronBase], [rootApp]);
  if (axial) {
    const view = presentationView(proof);
    suggested = view.stages(
      [axial.diagonal, ...axial.radii, ...view.apps('square.centre')],
      [...view.apps('pyramid.height-direction', 'pyramid.stated-height', 'perpendicular.plane-direction'), ...axial.triangles],
      [view.root],
    );
  }
  const triangularApothem =
    rootApp.binding.kind === 'angle.dihedral-half-plane'
      ? proof.applications.find(
          (app) => app.binding.kind === 'regular.radius' && app.binding.cycle.length === 3 && app.binding.sideMidpoint,
        )
      : undefined;
  if (triangularApothem?.binding.kind === 'regular.radius' && triangularApothem.binding.sideMidpoint) {
    const view = presentationView(proof);
    const midpoint = triangularApothem.binding.sideMidpoint;
    suggested = view.stages(
      proof.applications.filter((app) => app.introduces.includes(midpoint)),
      [triangularApothem],
      view.apps('pyramid.stated-height', 'perpendicular.three', 'perpendicular.plane-direction'),
      [rootApp],
    );
  }
  const regularPrismSurface = regularPrismSurfaceGroups(snapshot, proof);
  if (regularPrismSurface) suggested = regularPrismSurface.map((group) => [...group]);
  const midpointSection = midpointSectionGroups(proof);
  if (midpointSection) suggested = midpointSection;
  const baseArea = boxCentreAreaOwner(proof);
  if (baseArea) {
    const base = new Set([baseArea, ...graph.ancestry.get(baseArea)!]);
    suggested = [graph.order.filter((id) => base.has(id)), graph.order.filter((id) => !base.has(id))];
  }
  let suggestedFits = false;
  try {
    const suggestedExplanation = make(suggested);
    suggestedFits =
      (keepParagraphs ||
        !!baseArea ||
        !!traceGroups ||
        !!axial ||
        !!regularPrismSurface ||
        !!triangularApothem ||
        !!midpointSection ||
        !!dividedProjection ||
        !!fullHeight ||
        !!heronBase) &&
      suggested.length < graph.order.length &&
      suggested.every((owners) => fits(suggestedExplanation.checked, owners));
  } catch {
    suggested = graph.order.map((owner) => [owner]);
  }
  const groups: string[][] = suggestedFits ? suggested : [];
  if (!suggestedFits) {
    const original = suggested.flat();
    // The order of the packing follows the structure of the proof, not how a line was written: two spellings of one
    // question pack the same paragraphs. The other candidate orders are derived from the same keys, so the fewest
    // paragraphs over all of them is spelling-independent too.
    const keys = graph.orderKeys ?? graph.signatures;
    const packings = ['', ...Array.from({ length: PACKING_ORDERS - 1 }, (_, at) => `order-${at}`)].map((seed) => {
      const order = renderTopologicalOrder(original, presentationParents, (id) =>
        seed ? renderFingerprint(seed + keys.get(id)!) : keys.get(id)!,
      );
      // Reverse packing must use the same precedence DAG as contraction checks. Otherwise a new
      // geometry-before-metric edge can make a source visit precede its still-unpacked consumer.
      if (!order) throw Error('Semantic presentation precedence is cyclic');
      return inlineIntoConsumers(order);
    });
    // Equally short packings are ordered by their candidate order, the unseeded one first: it is the packing the proof's own
    // structure gives, and numeric variants of one problem then share it unless a width flips a fit.
    const fewest = Math.min(...packings.map((partition) => partition.length));
    const best = packings.find((partition) => partition.length === fewest)!;
    groups.push(...best);
  }
  // Optional teaching paragraphs may keep a separate conclusion or construction stage after compact packing.
  // Every refinement remains a checked graph quotient and must fit the same exact semantic budgets.
  if (keepParagraphs && groups.length < suggested.length) {
    const boundaries: number[] = [];
    let offset = 0;
    for (const group of suggested.slice(0, -1)) {
      offset += group.length;
      boundaries.push(offset);
    }
    for (const boundary of boundaries.reverse()) {
      if (groups.length >= suggested.length) break;
      let start = 0;
      for (let index = 0; index < groups.length; index++) {
        const group = groups[index],
          split = boundary - start;
        if (split > 0 && split < group.length) {
          const first = group.slice(0, split),
            second = group.slice(split);
          try {
            const candidate = [...groups.slice(0, index), first, second, ...groups.slice(index + 1)],
              tested = make(candidate);
            if (fits(tested.checked, first) && fits(tested.checked, second)) groups.splice(index, 1, first, second);
          } catch {
            /* A drawing hint never authorizes an invalid quotient. */
          }
          break;
        }
        start += group.length;
      }
    }
  }
  const { plan, checked } = make(groups);
  if (plan.blocks.some((block) => !fitsPlanarArea(block.applications.map((app) => app.id))))
    throw Error('A planar area paragraph includes a foreign helper drawing');
  const seenTitles = new Map<string, number>();
  const blockAncestry = new Map<string, Set<string>>();
  const definer = new Map<string, string>();
  const established = new Set(
    Object.entries(snapshot.points)
      .filter(([, record]) => record.origin === 'given')
      .map(([id]) => id),
  );
  const rendered = renderProof(
    snapshot,
    proof,
    plan,
    (block, context) => {
      const fragment = renderSemanticExplanationNode(checked, block.id, context, !!block.grouped, proof.root, reserved);
      for (const point of fragment.uses) established.add(point);
      // A point is available to a step that depends on the step that introduced it, not to every earlier step.
      const ancestors = new Set(block.dependsOn);
      for (const parent of block.dependsOn) for (const earlier of blockAncestry.get(parent) ?? []) ancestors.add(earlier);
      blockAncestry.set(block.id, ancestors);
      const available = new Set(
        [...established].filter((point) => !definer.has(point) || definer.get(point) === block.id || ancestors.has(definer.get(point)!)),
      );
      for (const application of block.applications) for (const point of application.introduces) definer.set(point, block.id);
      const goalNames = {
        points: (ids: readonly string[]) => ids.map((id) => displayName(allocatedNames[id])).join(''),
        plane: (id: string) => {
          const record = snapshot.planes[id];
          return record && 'triple' in record
            ? `(${(record.displayOrder ?? record.triple).map((point) => displayName(allocatedNames[point])).join('')})`
            : undefined;
        },
      };
      const titleOf = (claim: Claim) =>
        claim.kind === 'polyhedron-kind'
          ? claim.value === 'regular-tetrahedron'
            ? tr('Тело — правильный тетраэдр')
            : tr('Тело — правильный октаэдр')
          : schoolGoalTitle(claim, goalNames);
      const introducedAt = (at: number) =>
        fragment.introducedPoints[at] === undefined
          ? undefined
          : { point: fragment.introducedPoints[at], definition: fragment.introducedDefinitions[at] };
      // The title states the idea of the step: its last result that is more than an incidence or a restated definition.
      const node = checked.nodes.find((entry) => entry.id === block.id)!;
      const visible = mainAssertions(node, proof.root).filter(
        ({ evidence }) => !fragment.foldedMeasures?.some(({ app, output }) => evidence.app === app && evidence.output === output),
      );
      const results = visible.map((assertion) => assertion.claim);
      const headline = [...visible].reverse().find((assertion) => !TRIVIAL_TITLES.has(assertion.claim.kind) && titleOf(assertion.claim));
      // Several polygon areas in one step (the equal faces of a prism) are titled as a set, not by the last of them.
      const areas = visible.filter((assertion) => assertion.claim.kind === 'polygon-area-sq').length;
      const chordGroup = block.applications.find((app) => app.binding.kind === 'section.cube-midpoint-chords');
      const triangle = dihedralCosine?.binding;
      const statesDihedralSides =
        dihedralCosine &&
        !node.owners.includes(dihedralCosine.id) &&
        dihedralCosine.premises.every((side) =>
          visible.some(({ evidence }) => evidence.app === side.app && evidence.output === side.output),
        );
      const groupTitle =
        dividedProjection &&
        node.owners.includes(dividedProjection.id) &&
        !node.owners.includes(rootApp.id) &&
        rootApp.binding.kind === 'angle.line-plane-projection'
          ? tr('Проекция {{0}} и искомый угол', [goalNames.points(rootApp.binding.line)])
          : statesDihedralSides && triangle?.kind === 'angle.cosine'
            ? tr('Стороны треугольника {{0}}', [goalNames.points([triangle.a, triangle.at, triangle.b])])
            : fragment.introducedPoints.length > 1 && sameCut(fragment.introducedPoints)
              ? tr('Вершины сечения на рёбрах')
              : chordGroup?.binding.kind === 'section.cube-midpoint-chords'
                ? tr('Равенство сторон и малых диагоналей {{0}}', [goalNames.points(chordGroup.binding.cycle)])
                : undefined;
      const tracePoint = projectedTrace ? fragment.introducedPoints[0] : undefined;
      const traceMidpoint =
        tracePoint &&
        node.assertions.find(
          ({ claim }) => claim.kind === 'division' && claim.point === tracePoint && radEq(claim.t, radFromRat(rat(1, 2))),
        );
      const projectionTopic =
        projectedTrace &&
        !node.owners.includes(proof.root.app) &&
        results.find((claim) => claim.kind === 'section-boundary' || claim.kind === 'polygon-area-sq');
      const goal =
        fragment.paragraphReading?.title ??
        groupTitle ??
        (traceMidpoint ? titleOf(traceMidpoint.claim) : undefined) ??
        (tracePoint ? schoolIntroducedTitle(fragment.introducedClaims[0], goalNames, introducedAt(0)) : undefined) ??
        (projectionTopic ? titleOf(projectionTopic) : undefined) ??
        (headline?.claim.kind === 'polygon-area-sq' && fragment.lateralArea ? tr('Площадь боковой поверхности') : undefined) ??
        (regularPrismSurface && areas === 2 && block.applications.some((app) => app.binding.kind === 'area.regular-fan')
          ? tr('Площадь оснований призмы')
          : undefined) ??
        (headline?.claim.kind === 'polygon-area-sq' && areas >= 3 ? tr('площади {{0}} многоугольников', [areas]) : undefined) ??
        (headline && titleOf(headline.claim)) ??
        (fragment.introducedClaims[0] &&
          (schoolIntroducedTitle(fragment.introducedClaims[0], goalNames, introducedAt(0)) ?? titleOf(fragment.introducedClaims[0]))) ??
        (results.length || node.assertions.length ? titleOf((results.at(-1) ?? node.assertions.at(-1)!.claim) as Claim) : undefined);
      // Draw this checked paragraph, not the wider provisional block used to allocate names.
      const stage = drawParagraph(block.applications, context);
      // A title is read before the note that introduces a point: a title that names a point of this step defines it.
      const namedIn = (text: string, id: string) =>
        [...text.matchAll(/(?<!\p{L})((?:[A-Z][₀-₉]*)+)(?!\p{L})/gu)].some((run) =>
          (run[1].match(/[A-Z][₀-₉]*/g) ?? ([] as string[])).includes(displayName(allocatedNames[id])),
        ) && !text.includes(`${displayName(allocatedNames[id])} —`);
      const placedTitle = fragment.introducedClaims[0] && schoolIntroducedTitle(fragment.introducedClaims[0], goalNames, introducedAt(0));
      const titleClaim = headline?.claim ?? fragment.introducedClaims[0] ?? results.at(-1) ?? node.assertions.at(-1)?.claim;
      const defined = fragment.introducedPoints.flatMap((id, at) => {
        if (!goal || goal === placedTitle || !namedIn(goal, id)) return [];
        const introduced = fragment.introducedClaims[at];
        if (titleClaim && introduced && factKey(titleClaim) === factKey(introduced) && goal === titleOf(introduced)) return [];
        const clause = schoolIntroducedClause(fragment.introducedClaims[at], id, goalNames, fragment.introducedDefinitions[at]);
        return clause ? [clause] : [];
      });
      const title = (goal && defined.length ? tr('{{0}}, где {{1}}', [goal, defined.join('; ')]) : goal) ?? stage.title,
        ordinal = (seenTitles.get(title) ?? 0) + 1;
      seenTitles.set(title, ordinal);
      const cues = retainedCues(stage.cues, available, allocatedNames, proof).map((cue): Cue => {
        if (
          !block.applications.some((app) => app.id === proof.root.app) ||
          !angleCorrespondence ||
          cue.kind !== 'angle' ||
          cue.color !== 'result'
        )
          return cue;
        const matches = resultRays && sameWitnessRays({ at: cue.at, first: cue.toward1, second: cue.toward2 }, resultRays);
        if (matches) return cue;
        const { label: _label, ...geometry } = cue;
        return { ...geometry, color: 'aux' };
      });
      const drawing = teachingDrawing(block.applications);
      if (drawing) {
        for (const id of drawing.required) available.add(id);
        cues.push(...witnessCues(snapshot, context, drawing.witnesses));
        const { teaching } = drawing;
        const archive = new Map(proof.applications.map((app) => [app.id, app]));
        const measured = new Set<string>();
        for (const app of teaching)
          for (const claim of [...app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]), ...app.outputs]) {
            if (claim.kind !== 'length-sq' || !claim.segment.every((id) => available.has(id))) continue;
            const key = [...claim.segment].sort().join('\0');
            if (measured.has(key)) continue;
            measured.add(key);
            cues.push({
              kind: 'segment',
              from: proof.points[claim.segment[0]],
              to: proof.points[claim.segment[1]],
              color: 'a',
              labelKind: 'measurement',
              measurementName: claim.segment.map((id) => displayName(allocatedNames[id])).join(''),
              label: claim.segment.map((id) => displayName(allocatedNames[id])).join(''),
            });
          }
      }

      const comparisonPoints = new Set(
        block.applications.flatMap((app) =>
          app.binding.kind === 'section.area-projection' ? [...app.binding.cycle, ...app.binding.projected] : [],
        ),
      );
      // Anonymous corners illustrate a replayed area decomposition and never enter the proof as constructions.
      for (const app of block.applications) {
        const cut = app.binding;
        if (cut.kind === 'section.area-three-similar-cuts') {
          const outer = extendedCutTriangle(cut, (point) => proof.points[point]);
          cues.push({ kind: 'polygon', points: outer, color: 'aux', filled: false });
          outer.forEach((vertex, at) =>
            cues.push({
              kind: 'polygon',
              color: 'b',
              filled: true,
              points: [vertex, proof.points[cut.cycle[(at * 2 + 5) % 6]], proof.points[cut.cycle[at * 2]]],
            }),
          );
        }
        if (app.rule !== 'area.regular-hexagon' || app.binding.kind !== 'area.regular-hexagon' || app.binding.cycle.length !== 6) continue;
        const vertices = app.binding.cycle.map((id) => context.point(id).position);
        const center = vScale(
          vertices.reduce((sum, point) => vAdd(sum, point)),
          radFromRat(rat(1, 6)),
        );
        for (let at = 0; at < vertices.length; at++)
          cues.push({
            kind: 'polygon',
            points: [center, vertices[at], vertices[(at + 1) % vertices.length]],
            color: at % 2 ? 'b' : 'a',
            filled: true,
          });
      }
      for (const id of fragment.uses) {
        if (comparisonPoints.size && !comparisonPoints.has(id)) continue;
        if (cues.some((cue) => cue.kind === 'point' && cue.label === displayName(allocatedNames[id]))) continue;
        cues.push({ kind: 'point', at: proof.points[id], label: displayName(allocatedNames[id]), color: 'aux' });
      }
      const polygons = new Map<string, Cue>();
      const distinct = cues.filter((cue, at) => {
        if (cue.kind === 'angle')
          return !cues
            .slice(at + 1)
            .some(
              (other) =>
                other.kind === 'angle' &&
                sameWitnessRays(
                  { at: cue.at, first: cue.toward1, second: cue.toward2 },
                  { at: other.at, first: other.toward1, second: other.toward2 },
                ),
            );
        if (cue.kind === 'point') {
          // The same mark drawn twice (the stage's own cue and a witness of the same figure) would letter the drawing twice.
          const key = (other: Cue): string | undefined =>
            other.kind === 'point' ? `${stableKey(other.at)}\0${other.label ?? ''}` : undefined;
          return !cues.slice(at + 1).some((other) => key(other) === key(cue));
        }
        if (cue.kind === 'segment') return !supersededSegment(cue, at, cues);
        if (cue.kind !== 'polygon') return true;
        const vertices = cue.points.map((point) => stableKey(point));
        const rotations = vertices.flatMap((_, at) => {
          const cycle = [...vertices.slice(at), ...vertices.slice(0, at)];
          return [JSON.stringify(cycle), JSON.stringify([...cycle].reverse())];
        });
        const key = rotations.sort()[0];
        polygons.set(key, cue); // Checked witness styling takes precedence over the generic outline.
        return false;
      });
      distinct.push(...polygons.values());
      return {
        title: ordinal === 1 ? title : `${title} (${ordinal})`,
        // An unsupported display is retained as an explicit gap by the independent regeneration below.
        lines: fragment.lines,
        note: mathematicalNote(fragment),
        cues: distinct.length ? distinct : stage.cues,
        uses: [...available],
      };
    },
    allocatedNames,
  );
  return { plan, rendered: { ...rendered, semanticExplanation: checked.proposal, semanticLocale: appLocale() } };
}

/** Regeneration is independent of the emitter and also runs on retained/transported proposed semantics. */
export function auditSemanticPublication(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rendered: Pick<RenderedProof, 'names' | 'diagnostics' | 'semanticExplanation' | 'semanticLocale'>,
  steps: RenderedProof['steps'],
): { readonly checked: ReturnType<typeof checkSemanticExplanation>; readonly gaps: readonly SemanticExplanationGap[] } | undefined {
  if (!rendered.semanticExplanation) return undefined;
  const checked = checkSemanticExplanation(snapshot, proof, rendered.semanticExplanation);
  const naming = fixedNaming(snapshot, proof, rendered.names),
    reserved = [...snapshot.reservedNames, ...Object.values(rendered.names)];
  const nativeFaces = snapshot.figure ? figureFaces(snapshot.figure) : [];
  const planeNames = [
    ...nativeFaces
      .filter((cycle) => cycle.every((id) => rendered.names[id] !== undefined && proof.points[id]))
      .map((cycle) => cycle.map((id) => naming.point(id))),
    ...Object.values(snapshot.planes).flatMap((record) =>
      'triple' in record && record.triple.every((id) => rendered.names[id] !== undefined && proof.points[id])
        ? [record.triple.map((id) => naming.point(id))]
        : [],
    ),
  ];
  const normalize = (lines: readonly string[], note = '') =>
    inTaskPlaneOrder(
      {
        question: '',
        answerTex: '',
        cues: [],
        warnings: [],
        steps: [{ id: 'semantic-check', title: '', lines: [...lines], note, cues: [] }],
      },
      { planeNames, faces: nativeFaces.map((cycle) => cycle.map((id) => proof.points[id])).filter((face) => face.every(Boolean)) },
    ).steps[0];
  const gaps: SemanticExplanationGap[] = [...checked.gaps];
  const previousLocale = appLocale();
  if (rendered.semanticLocale) setAppLocale(rendered.semanticLocale);
  try {
    for (const node of checked.nodes) {
      const fragment = renderSemanticExplanationNode(checked, node.id, naming, false, proof.root, reserved);
      gaps.push(...fragment.obligations);
      const suppliedStage = steps.find((step) => step.id === node.id);
      const stage = suppliedStage ? normalize(suppliedStage.lines, suppliedStage.note) : undefined;
      const expected = normalize(fragment.lines, mathematicalNote(fragment));
      if (stage?.lines.some((line) => !expected.lines.includes(line)))
        throw Error('Semantic publication contains an unexpected mathematical assertion');
      if (!stage || JSON.stringify(stage.lines) !== JSON.stringify(expected.lines))
        gaps.push({ kind: 'assertion', node: node.id, detail: 'Displayed mathematical rows differ from the checked semantic assertions' });
      const noteParts = mathematicalNoteParts(fragment);
      if (!noteParts) throw Error('Semantic publication exceeds the mandatory-note budget');
      const expectedNotes = noteParts.map((part) => normalize([], part).note!);
      if (stage && !onlyOmittedStatements(stage.note ?? '', expectedNotes))
        throw Error(
          `Semantic publication contains an altered or additional mathematical statement in ${node.id}: ${JSON.stringify({ actual: stage.note, expected: expected.note })}`,
        );
      if (!stage || stage.note !== expected.note)
        gaps.push({
          kind: 'assertion',
          node: node.id,
          detail: 'Displayed mathematical wording differs from the checked semantic assertions',
        });
      if (JSON.stringify(rendered.diagnostics[node.id]) !== JSON.stringify(node.owners))
        throw Error('Semantic publication stage ownership differs from its mathematical paragraph');
      // The drawing and the point labels read a stage's declared constructions, not its prose.
      const declared = new Set(suppliedStage ? stepDefinedLabels(suppliedStage) : []);
      const introduced = node.owners.flatMap((owner) => proof.applications.find((app) => app.id === owner)?.introduces ?? []);
      if (suppliedStage && introduced.some((id) => !declared.has(displayName(rendered.names[id]))))
        throw Error('Semantic publication omits a construction its stage introduces');
    }
  } finally {
    setAppLocale(previousLocale);
  }
  return { checked, gaps };
}
