/** Goal-scoped selected-body and partition roles; original declaration packages own every open theorem port. */
import { polyhedronId } from '../../model/polyhedra';
import { factShape } from '../claim/factShape';
import { canonicalLine, planeId, stableKey } from '../claim/identity';
import { figureVertices } from '../claim/sectionTruth';
import { holds, resolvePoint } from '../claim/truth';
import type { BackwardObligation, ClaimPattern, Cycle, ProofSnapshot, RuleBinding, Square, Tetra } from '../claim/types';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';
import { definitionWitnesses } from '../definitions/declarations';
import {
  volumePartObligations,
  volumePartOutputs,
  pyramidPartObligations,
  pyramidPartOutputs,
  selectedBodyObligations,
  selectedBodyOutputs,
  tetrahedronDiagonalFaces,
} from './partSchemas';
import { faceCentreBodyObligations, faceCentreBodyOutputs, boxCentreBody, centreFrameOutputs } from './faceCentreFrame';
import { prismLateralFace } from './bodyShapeFrames';
import { solidVolumeObligations, solidSurfaceObligations } from './solidObligations';
import { selectedShapes } from './selectedShapeInventory';
import { partParentVertices, volumePartVertices, pyramidPartVertices } from './partVertices';
import { requestedBodies, type PartBody, type PartConfiguration, type PartQuestion } from './partRoles';
const setKey = (points: readonly string[]) => stableKey([...points].sort());
const body = (vertices: readonly string[]): PartBody => ({
  id: polyhedronId(vertices),
  vertices: [...vertices].sort(),
  displayOrder: vertices,
});
function variants(base: Cycle, top?: Cycle): readonly { base: Cycle; top?: Cycle }[] {
  const result: { base: Cycle; top?: Cycle }[] = [];
  for (const reversed of [false, true])
    for (let offset = 0; offset < base.length; offset++) {
      const pick = (cycle: Cycle) => {
        const ordered = reversed ? [...cycle].reverse() : cycle;
        return [...ordered.slice(offset), ...ordered.slice(0, offset)];
      };
      result.push({ base: pick(base), ...(top ? { top: pick(top) } : {}) });
    }
  return result;
}

function* configurations(view: IncrementalGeometryView): Iterable<PartConfiguration> {
  const snapshot = view.snapshot(),
    parent = partParentVertices(snapshot.figure),
    seen = new Set<string>();
  const offer = function* (config: PartConfiguration): Iterable<PartConfiguration> {
    const key = stableKey(config);
    if (!seen.has(key)) {
      seen.add(key);
      yield config;
    }
  };
  if (parent && ['polyhedron-volume-sq', 'tetrahedron-partition', 'pyramid-partition', 'volume-ratio'].includes(view.goal.kind))
    for (const apex of parent) {
      if (parent.length === 5 && apex !== parent[0]) continue;
      const ends = parent.filter((point) => point !== apex);
      if (parent.length === 4)
        yield* offer({ family: 'tetra', whole: body(parent), tetra: [apex, ...ends] as unknown as Tetra, roles: {} });
      else yield* offer({ family: 'pyramid', whole: body(parent), apex, base: ends as unknown as Square, roles: {} });
      const rays: string[][] = [];
      for (const end of ends) {
        const candidates: string[] = [];
        for (const [point, record] of Object.entries(snapshot.points)) {
          if (!view.spend()) return;
          for (const claim of definitionWitnesses(point, record.definition)) {
            if (!view.spend()) return;
            if (claim.kind === 'division' && setKey([claim.a, claim.b]) === setKey([apex, end])) candidates.push(point);
          }
        }
        rays.push(candidates);
      }
      function* combinations(at: number, cut: string[]): Iterable<readonly string[]> {
        if (!view.spend()) return;
        if (at === rays.length) {
          if (new Set(cut).size === cut.length) yield cut;
          return;
        }
        for (const point of rays[at]) yield* combinations(at + 1, [...cut, point]);
      }
      for (const cut of combinations(0, []))
        if (parent.length === 4)
          yield* offer({
            family: 'tetra',
            whole: body(parent),
            tetra: [apex, ...ends] as unknown as Tetra,
            cut: cut as readonly [string, string, string],
            roles: {},
          });
        else
          yield* offer({
            family: 'pyramid',
            whole: body(parent),
            apex,
            base: ends as unknown as Square,
            cut: cut as unknown as Square,
            roles: {},
          });
    }
  const goal = view.goal,
    candidates: readonly string[][] = [
      ...('vertices' in goal ? [goal.vertices] : []),
      ...(goal.kind === 'volume-ratio' ? [goal.numerator, goal.denominator] : []),
      ...(goal.kind === 'prism-body' ? [[...goal.base, ...goal.top]] : goal.kind === 'pyramid-body' ? [[...goal.base, goal.apex]] : []),
      ...(snapshot.admission?.scene.polyhedra ?? []).map((entry) => entry.refs),
      (snapshot.admission?.initialSelected ?? snapshot.admission?.selected ?? []).filter(
        (point) => !figureVertices(snapshot.figure!).includes(point),
      ),
    ] as string[][];
  const selected = new Set<string>();
  for (const vertices of candidates) {
    if (!view.spend()) return;
    const key = setKey(vertices);
    if (selected.has(key) || vertices.length < 4 || vertices.length > 40 || !vertices.every((point) => !!snapshot.points[point])) continue;
    selected.add(key);
    const whole = body(vertices),
      shapes = selectedShapes(vertices, (point) => resolvePoint(snapshot, point));
    if (shapes.length) yield* offer({ family: 'selected-shape', whole, shapes, roles: { [whole.id]: 'whole' } });
    const frame = boxCentreBody(snapshot, vertices);
    if (frame) yield* offer({ family: 'face-centres', whole, ...frame, roles: { [whole.id]: 'whole' } });
  }
}
function questionForGoal(goal: ClaimPattern, whole: PartBody): PartQuestion {
  if (goal.kind === 'volume-ratio')
    return { kind: 'solid-volume-ratio', numerator: body(goal.numerator), denominator: body(goal.denominator) };
  if (goal.kind === 'solid-surface-area') return { kind: 'solid-surface-area', body: body(goal.vertices) };
  if (goal.kind === 'polyhedron-kind')
    return { kind: 'polyhedron-kind', body: body(goal.vertices), named: { family: 'regular-tetrahedron', n: 4 } };
  if (goal.kind === 'prism-body')
    return { kind: 'polyhedron-kind', body: body([...goal.base, ...goal.top]), named: { family: 'prism', n: goal.base.length } };
  if (goal.kind === 'pyramid-body')
    return { kind: 'polyhedron-kind', body: body([...goal.base, goal.apex]), named: { family: 'pyramid', n: goal.base.length } };
  return { kind: 'solid-volume', body: goal.kind === 'polyhedron-volume-sq' ? body(goal.vertices) : whole };
}
function* partitionBindings(configuration: PartConfiguration, question: PartQuestion): Iterable<RuleBinding> {
  for (const body of requestedBodies(question)) yield { kind: 'volume.ratio-identity', vertices: body.vertices };
  if (configuration.family === 'tetra') {
    yield { kind: 'volume.selected-tetrahedron', tetra: configuration.tetra };
    if (configuration.cut) {
      const { tetra, cut } = configuration;
      yield { kind: 'volume.tetrahedron-cut', tetra, cut };
      for (const numerator of ['whole', 'small', 'remainder'] as const)
        for (const denominator of ['whole', 'small', 'remainder'] as const)
          if (numerator !== denominator && !(numerator === 'small' && denominator === 'whole'))
            yield { kind: 'volume.partition-ratio', tetra, cut, numerator, denominator };
    }
  } else if (configuration.family === 'pyramid') {
    const { apex, base, cut } = configuration;
    yield { kind: 'volume.pyramid-whole', apex, base };
    if (cut) {
      yield { kind: 'volume.pyramid-cut', apex, base, cut };
      for (const numerator of ['whole', 'small', 'remainder'] as const)
        for (const denominator of ['whole', 'small', 'remainder'] as const)
          if (numerator !== denominator && !(numerator === 'small' && denominator === 'whole'))
            yield { kind: 'volume.pyramid-partition-ratio', apex, base, cut, numerator, denominator };
    }
  }
  if (configuration.family === 'tetra' || configuration.family === 'pyramid') {
    const roles = configuration.cut
      ? configuration.family === 'tetra'
        ? Object.values(volumePartVertices(configuration.tetra, configuration.cut))
        : Object.values(pyramidPartVertices(configuration.apex, configuration.base, configuration.cut))
      : [configuration.whole.vertices];
    for (const body of requestedBodies(question))
      if (
        setKey(body.vertices) !== setKey(configuration.whole.vertices) &&
        roles.some((vertices) => setKey(vertices) === setKey(body.vertices))
      )
        yield { kind: 'volume.part-scale', target: body.vertices, whole: configuration.whole.vertices };
  }
}

function* selectedBindings(
  snapshot: ProofSnapshot,
  configuration: PartConfiguration,
  question: PartQuestion,
  goal: ClaimPattern,
  spend: () => boolean,
): Iterable<RuleBinding> {
  if (configuration.family !== 'selected-shape') return;
  if (
    (goal.kind === 'polyhedron-volume-sq' || goal.kind === 'solid-surface-area') &&
    setKey(goal.vertices) !== setKey(configuration.whole.vertices)
  )
    return;
  if (
    !['prism-body', 'pyramid-body', 'polyhedron-kind', 'polyhedron-volume-sq', 'solid-surface-area', 'polygon-area-sq'].includes(goal.kind)
  )
    return;
  if (question.kind === 'polyhedron-kind' && question.named.family === 'regular-tetrahedron' && question.body.vertices.length === 4) {
    const vertices = question.body.vertices as Tetra;
    const squareFaces = tetrahedronDiagonalFaces(snapshot.figure, vertices);
    if (squareFaces) yield { kind: 'body.regular-tetrahedron', vertices, squareFaces };
    yield { kind: 'body.regular-tetrahedron', vertices };
  }
  const seenRoles = new Set<string>();
  for (const shape of configuration.shapes)
    for (const ordered of variants(shape.base, shape.family === 'prism' ? shape.top : undefined)) {
      if (!spend()) return;
      const base = ordered.base;
      let plane: string | undefined;
      // A cyclic rotation changes no body role. Select one existing definition
      // carrier by its operands; every incidence with that object remains a premise.
      for (const id of Object.keys(snapshot.planes).sort()) {
        if (!spend()) return;
        const record = snapshot.planes[id];
        if ('triple' in record && record.triple.every((point) => base.includes(point))) {
          plane = id;
          break;
        }
      }
      if (!plane) continue;
      const role =
        shape.family === 'prism'
          ? factShape({ kind: 'prism-body', base, top: ordered.top! })
          : factShape({ kind: 'pyramid-body', base, apex: shape.apex });
      // Common rotations and reversals denote the same exact body role; retain one
      // carrier witness while genuinely different bases remain separate alternatives.
      if (seenRoles.has(role)) continue;
      seenRoles.add(role);
      if (shape.family === 'prism') {
        const top = ordered.top!;
        if (goal.kind === 'prism-body') yield { kind: 'body.prism', base, top, basePlane: plane };
        if (goal.kind === 'polygon-area-sq') yield { kind: 'area.prism-faces', base, top };
        if (goal.kind === 'polyhedron-volume-sq')
          yield {
            kind: 'solid.prism-volume',
            vertices: configuration.whole.vertices,
            base,
            top,
            basePlane: plane,
            apex: top[0],
            foot: base[0],
          };
        if (goal.kind === 'solid-surface-area')
          yield {
            kind: 'solid.surface-sum',
            vertices: configuration.whole.vertices,
            faces: [base, top, ...base.map((_, at) => prismLateralFace(base, top, at))],
          };
      } else if (goal.kind === 'pyramid-body' || goal.kind === 'polyhedron-volume-sq' || goal.kind === 'solid-surface-area')
        for (const foot of Object.keys(snapshot.points)) {
          if (!spend()) return;
          if (
            foot === shape.apex ||
            !holds(snapshot, { kind: 'in-plane', point: foot, plane }) ||
            !holds(snapshot, { kind: 'line-perp-plane', line: canonicalLine([shape.apex, foot]), plane })
          )
            continue;
          if (goal.kind === 'pyramid-body') yield { kind: 'body.pyramid', base, apex: shape.apex, foot, basePlane: plane };
          if (goal.kind === 'polyhedron-volume-sq')
            yield { kind: 'solid.pyramid-volume', vertices: configuration.whole.vertices, base, basePlane: plane, apex: shape.apex, foot };
          if (goal.kind === 'solid-surface-area')
            yield {
              kind: 'solid.surface-sum',
              vertices: configuration.whole.vertices,
              faces: [base, ...base.map((a, at) => [shape.apex, a, base[(at + 1) % base.length]])],
            };
        }
    }
}

/** Registered theorem declarations expose this shared generator; optional family accelerators cannot remove its language. */
export function* incrementalParts(view: IncrementalGeometryView): IncrementalGeometryCursor {
  // These declarations have no metric/angle outputs; their checked geometric cooutputs
  // feed the original metric transfer package through the shared fact dependency API.
  if (
    [
      'length-sq',
      'length-ratio-sq',
      'triangle-area-sq',
      'tetra-volume-sq',
      'solid-volume-sq',
      'angle',
      'angle-cos-sq',
      'distance-sq',
    ].includes(view.goal.kind)
  )
    return;
  const wanted = factShape(view.goal);
  const emit = function* (outputs: readonly ClaimPattern[], rows: Iterable<BackwardObligation>): IncrementalGeometryCursor {
    if (outputs.some((output) => factShape(output) === wanted)) for (const obligation of rows) yield { kind: 'row', obligation };
  };
  for (const configuration of configurations(view)) {
    const snapshot = view.snapshot(),
      question = questionForGoal(view.goal, configuration.whole);
    for (const binding of partitionBindings(configuration, question)) {
      if (!view.spend()) return;
      yield* emit(volumePartOutputs(binding), volumePartObligations(snapshot, binding, view.spend));
      yield* emit(pyramidPartOutputs(binding), pyramidPartObligations(snapshot, binding, view.spend));
    }
    const selectedRows = function* (current: ProofSnapshot): IncrementalGeometryCursor {
      for (const binding of selectedBindings(current, configuration, question, view.goal, view.spend)) {
        if (!view.spend()) return;
        yield* emit(selectedBodyOutputs(binding), selectedBodyObligations(binding));
        if (binding.kind === 'solid.prism-volume' || binding.kind === 'solid.pyramid-volume')
          yield* emit([{ kind: 'polyhedron-volume-sq', vertices: binding.vertices }], solidVolumeObligations(current, binding, view.spend));
        if (binding.kind === 'solid.surface-sum')
          yield* emit([{ kind: 'solid-surface-area', vertices: binding.vertices }], solidSurfaceObligations(current, binding, view.spend));
      }
    };
    yield* selectedRows(snapshot);
    if (
      configuration.family === 'selected-shape' &&
      ['pyramid-body', 'polyhedron-volume-sq', 'solid-surface-area'].includes(view.goal.kind) &&
      (!(view.goal.kind === 'polyhedron-volume-sq' || view.goal.kind === 'solid-surface-area') ||
        setKey(view.goal.vertices) === setKey(configuration.whole.vertices))
    )
      for (const shape of configuration.shapes) {
        if (!view.spend()) return;
        if (shape.family !== 'pyramid') continue;
        if (view.goal.kind === 'pyramid-body' && factShape({ kind: 'pyramid-body', base: shape.base, apex: shape.apex }) !== wanted)
          continue;
        const triple = [shape.base[0], shape.base[1], shape.base[2]] as const,
          planeKey = planeId(triple);
        const plane = view.snapshot().planes[planeKey] ? planeKey : yield { kind: 'acquire', request: { kind: 'plane', triple } };
        if (!plane) continue;
        let existing = false;
        for (const foot of Object.keys(view.snapshot().points)) {
          if (!view.spend()) return;
          if (
            foot !== shape.apex &&
            holds(view.snapshot(), { kind: 'in-plane', point: foot, plane }) &&
            holds(view.snapshot(), { kind: 'line-perp-plane', line: canonicalLine([shape.apex, foot]), plane })
          ) {
            existing = true;
            break;
          }
        }
        if (existing) continue;
        // This acquires only the mathematical foot definition. Its incidences,
        // normal, length and body certificate remain independent open obligations.
        const foot = yield { kind: 'acquire', request: { kind: 'plane-projection', point: shape.apex, plane, preferredName: 'H' } };
        if (foot) yield* selectedRows(view.snapshot());
      }
    if (configuration.family === 'face-centres') {
      const { equator, poles } = configuration;
      const planeKey = planeId([equator[0], equator[1], equator[2]]);
      const goal = view.goal;
      const centreDefinition = (point: string) =>
        (snapshot.points[point] ? definitionWitnesses(point, snapshot.points[point].definition) : []).some(
          (claim) => claim.kind === 'division' && setKey([claim.a, claim.b]) === setKey(poles),
        );
      const sourceOutputs = centreFrameOutputs(snapshot, { equator, poles, centre: 'centre-role', plane: planeKey });
      const relevant =
        goal.kind === 'polyhedron-volume-sq'
          ? [equator.concat(poles), ...poles.map((pole) => [pole, ...equator])].some(
              (vertices) => setKey(vertices) === setKey(goal.vertices),
            )
          : goal.kind === 'bipyramid-partition'
            ? setKey(goal.equator) === setKey(equator) && setKey(goal.poles) === setKey(poles)
            : goal.kind === 'in-plane'
              ? goal.plane === planeKey && (equator.includes(goal.point) || centreDefinition(goal.point))
              : goal.kind === 'division'
                ? centreDefinition(goal.point)
                : goal.kind === 'line-perp-plane'
                  ? goal.plane === planeKey && goal.line.some((point) => poles.includes(point)) && goal.line.some(centreDefinition)
                  : sourceOutputs.some((output) => factShape(output) === wanted);
      if (!relevant) continue;
      const plane = view.snapshot().planes[planeKey]
        ? planeKey
        : yield { kind: 'acquire', request: { kind: 'plane', triple: [equator[0], equator[1], equator[2]] } };
      if (!plane) continue;
      const centre: string | null = yield { kind: 'acquire', request: { kind: 'midpoint', a: poles[0], b: poles[1], preferredName: 'O' } };
      if (!centre) continue;
      const frame = { equator, poles, centre, plane };
      for (const kind of [
        'structure.box-centre-frame',
        'volume.bipyramid-partition',
        'volume.bipyramid-common-altitude',
        'volume.bipyramid-sum',
      ] as const) {
        const binding = { kind, ...frame };
        yield* emit(faceCentreBodyOutputs(view.snapshot(), binding), faceCentreBodyObligations(view.snapshot(), binding, view.spend));
      }
      for (const apex of poles) {
        const binding: RuleBinding = {
          kind: 'solid.pyramid-volume',
          vertices: [apex, ...equator],
          base: equator,
          basePlane: plane,
          apex,
          foot: centre,
        };
        yield* emit(
          [{ kind: 'polyhedron-volume-sq', vertices: binding.vertices }],
          solidVolumeObligations(view.snapshot(), binding, view.spend),
        );
      }
    }
  }
}
