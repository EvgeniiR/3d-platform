/** The right triangles read from checked angles and measures. */
import { preferredAngle } from '../../math/format';
import { RAD_ONE, radAdd, radDiv, radEq, radMul, radMulRat, radSign, radSqrt, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import type { SemanticAssertion, SemanticInference } from './semanticExplanationTypes';
import { vAdd, vEq, vScale, vSub, type V3 } from '../../math/vec3';
import type { Claim, EvidenceRef, LineRef, RuleBinding, Triple } from './types';

type Side = { segment: LineRef; squared: Rad };
interface LegTangent {
  producer: string;
  opposite: Side;
  adjacent: Side;
  /** Only these evidence ports consume this triangle's angle; a normal takes its complement. */
  path: Map<string, { output: number; reciprocal: boolean; tangent: Rad }>;
  /** A distance proof may supply the hypotenuse instead of the projection. */
  hypotenuse?: Side;
}

interface TriangleInference {
  readonly binding: RuleBinding;
  readonly premises: readonly { readonly evidence: EvidenceRef; readonly claim: Claim }[];
}

/** The checked foot of a regular pyramid's altitude, when the requested line meets the base at one of its vertices. */
export function regularPyramidAltitudeReading(
  root: TriangleInference | undefined,
  inference: (id: string) => TriangleInference | undefined,
) {
  if (!root || root.binding.kind !== 'angle.line-plane-projection') return;
  const binding = root.binding;
  if (
    binding.at === binding.foot ||
    binding.far === binding.foot ||
    !binding.line.includes(binding.at) ||
    !binding.line.includes(binding.far)
  )
    return;
  const foot = root.premises.find(
    ({ claim }) =>
      claim.kind === 'foot-plane' && claim.point === binding.far && claim.foot === binding.foot && claim.plane === binding.plane,
  );
  const projection = foot && inference(foot.evidence.app);
  if (
    !foot ||
    projection?.binding.kind !== 'projection.foot-plane' ||
    projection.binding.point !== binding.far ||
    projection.binding.foot !== binding.foot ||
    projection.binding.plane !== binding.plane
  )
    return;
  const normal = projection.premises.find(
    ({ claim }) =>
      claim.kind === 'line-perp-plane' &&
      claim.plane === binding.plane &&
      claim.line.includes(binding.far) &&
      claim.line.includes(binding.foot),
  );
  const height = normal && inference(normal.evidence.app);
  if (
    !normal ||
    height?.binding.kind !== 'pyramid.height-direction' ||
    height.binding.apex !== binding.far ||
    height.binding.centre !== binding.foot ||
    height.binding.base !== binding.plane
  )
    return;
  const centre = height.premises.find(
    ({ claim }) =>
      (claim.kind === 'polygon-centre' && claim.point === binding.foot && claim.cycle.includes(binding.at)) ||
      (claim.kind === 'centre' && claim.point === binding.foot && claim.square.includes(binding.at)),
  );
  if (!centre) return;
  const location = inference(centre.evidence.app)?.binding;
  const median =
    location?.kind === 'regular.centre' && location.cycle.length === 3 && location.centre === binding.foot
      ? location.medianMidpoint
      : undefined;
  return { binding, foot: foot.evidence.app, normal: normal.evidence.app, median };
}

const sameLine = (first: LineRef, second: LineRef) => first.every((end) => second.includes(end));

/** The angle of the opposite edges is proved by both equilateral face altitudes. */
export function oppositeEquilateralEdgeAngle(
  root: TriangleInference | undefined,
  inference: (id: string) => TriangleInference | undefined,
) {
  if (root?.binding.kind !== 'distance.lines-volume') return;
  const angleId = root.premises.find(({ claim }) => claim.kind === 'angle')?.evidence.app;
  const angle = angleId && inference(angleId);
  if (!angleId || !angle || angle.binding.kind !== 'angle.lines-directions') return;
  const transfer = angle.premises
    .map(({ evidence }) => inference(evidence.app))
    .find((app) => app?.binding.kind === 'perpendicular.plane-direction');
  if (transfer?.binding.kind !== 'perpendicular.plane-direction') return;
  const { normal, line, plane } = transfer.binding;
  if (
    !(sameLine(normal, root.binding.first) && sameLine(line, root.binding.second)) &&
    !(sameLine(normal, root.binding.second) && sameLine(line, root.binding.first))
  )
    return;
  const criterion = transfer.premises
    .map(({ evidence }) => inference(evidence.app))
    .find((app) => app?.binding.kind === 'perpendicular.two-directions');
  if (
    criterion?.binding.kind !== 'perpendicular.two-directions' ||
    criterion.binding.plane !== plane ||
    !sameLine(criterion.binding.line, normal)
  )
    return;
  const { intersection, first, second } = criterion.binding;
  const faces = [first, second].map((altitude) =>
    criterion.premises
      .filter(({ claim }) => orthogonal(claim, altitude, normal))
      .map(({ evidence }) => ({ id: evidence.app, binding: inference(evidence.app)?.binding }))
      .find(
        ({ binding }) =>
          binding?.kind === 'regular.side-altitude' &&
          binding.cycle.length === 3 &&
          binding.foot === intersection &&
          line.includes(binding.vertex) &&
          sameLine(binding.side, normal) &&
          sameLine([binding.vertex, binding.foot], altitude),
      ),
  );
  const [left, right] = faces;
  if (
    left?.binding?.kind !== 'regular.side-altitude' ||
    right?.binding?.kind !== 'regular.side-altitude' ||
    left.binding.vertex === right.binding.vertex
  )
    return;
  return { angleId, normal, line, plane, first, second, cycles: [left.binding.cycle, right.binding.cycle], altitudes: [left.id, right.id] };
}

/** A base-centre construction provides the division used to measure the same tetrahedron's independent height. */
export function oppositeEquilateralEdgeHeight(
  root: TriangleInference | undefined,
  inference: (id: string) => TriangleInference | undefined,
) {
  if (root?.binding.kind !== 'distance.lines-volume') return;
  const volumeRef = root.premises.find(({ claim }) => claim.kind === 'tetra-volume-sq')?.evidence;
  const volume = volumeRef && inference(volumeRef.app);
  if (volume?.binding.kind !== 'volume.base-height' || volume.binding.base.length !== 3) return;
  const { apex, foot, base } = volume.binding;
  const height = volume.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [apex, foot]));
  const heightOwner = height && inference(height.evidence.app);
  if (
    !height ||
    heightOwner?.binding.kind !== 'metric.affine-length' ||
    heightOwner.binding.point !== foot ||
    heightOwner.binding.vertex !== apex
  )
    return;
  const direction = volume.premises.find(({ claim }) => claim.kind === 'line-perp-plane')?.evidence;
  const normal = direction && inference(direction.app);
  if (normal?.binding.kind !== 'pyramid.height-direction') return;
  const centreRef = normal.premises.find(({ claim }) => claim.kind === 'polygon-centre' && claim.point === foot)?.evidence;
  const centre = centreRef && inference(centreRef.app);
  if (!centreRef || centre?.binding.kind !== 'regular.centre' || !centre.binding.medianMidpoint) return;
  const medianVertex = heightOwner.binding.a === centre.binding.medianMidpoint ? heightOwner.binding.b : heightOwner.binding.a;
  if (!base.includes(medianVertex) || ![heightOwner.binding.a, heightOwner.binding.b].includes(centre.binding.medianMidpoint)) return;
  const areaId = volume.premises.find(({ claim }) => claim.kind === 'triangle-area-sq')?.evidence.app;
  if (!areaId || inference(areaId)?.binding.kind !== 'area.equilateral') return;
  return {
    apex,
    foot,
    base,
    median: [medianVertex, centre.binding.medianMidpoint] as LineRef,
    areaId,
    heightId: height.evidence.app,
    centreId: centreRef.app,
  };
}

/** The equilateral base altitude is measured and used as the perpendicular to a lateral face. */
export function equilateralPrismFaceDistance(
  root: TriangleInference | undefined,
  inference: (id: string) => TriangleInference | undefined,
) {
  if (root?.binding.kind !== 'distance.perpendicular') return;
  const { point, foot, plane } = root.binding;
  const distance: LineRef = [point, foot];
  const length = root.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, distance));
  if (!length) return;
  const altitude = inference(length.evidence.app)?.binding;
  if (altitude?.kind !== 'regular.side-altitude' || altitude.cycle.length !== 3 || altitude.vertex !== point || altitude.foot !== foot)
    return;
  const normal = root.premises.find(({ claim }) => claim.kind === 'line-perp-plane' && claim.plane === plane);
  const criterion = normal && inference(normal.evidence.app);
  if (criterion?.binding.kind !== 'perpendicular.two-directions') return;
  const { first, second } = criterion.binding;
  const lateral = sameLine(first, altitude.side) ? second : sameLine(second, altitude.side) ? first : undefined;
  if (!lateral) return;
  const transfer = criterion.premises
    .filter(({ claim }) => claim.kind === 'orthogonal-directions')
    .map(({ evidence }) => inference(evidence.app))
    .find(
      (candidate) =>
        candidate?.binding.kind === 'perpendicular.plane-direction' &&
        sameLine(candidate.binding.normal, lateral) &&
        sameLine(candidate.binding.line, distance),
    );
  if (
    !transfer?.premises.some(
      ({ claim, evidence }) => claim.kind === 'line-perp-plane' && inference(evidence.app)?.binding.kind === 'definition.prism',
    )
  )
    return;
  return { point, foot, plane, cycle: altitude.cycle, distance, side: altitude.side, lateral, altitudeOwner: length.evidence.app };
}

const orthogonal = (claim: Claim, first: LineRef, second: LineRef) =>
  claim.kind === 'orthogonal-directions' &&
  ((sameLine(claim.first, first) && sameLine(claim.second, second)) || (sameLine(claim.first, second) && sameLine(claim.second, first)));

/** The checked distance is the altitude from the right vertex to the hypotenuse. */
export function pointLineRightTriangle(root: TriangleInference | undefined, inference: (id: string) => TriangleInference | undefined) {
  if (!root || root.binding.kind !== 'distance.to-line') return;
  const goal = root.binding;
  const length = root.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [goal.point, goal.foot]));
  const measurement = length && inference(length.evidence.app);
  if (!length || !measurement || measurement.binding.kind !== 'metric.right-triangle-altitude') return;
  const { at, a, b, foot } = measurement.binding;
  if (at !== goal.point || foot !== goal.foot) return;
  const [right, first, second, hypotenuse] = measurement.premises;
  const transfer = inference(right.evidence.app);
  const three = transfer?.binding;
  const projectedFoot =
    three?.kind === 'perpendicular.three'
      ? transfer?.premises.find(({ claim }) => claim.kind === 'foot-line' && claim.point === three.projection && claim.foot === at)
      : undefined;
  // A projected right triangle can already supply a leg of the spatial triangle.
  const projectedRight =
    projectedFoot && three?.kind === 'perpendicular.three'
      ? inference(projectedFoot.evidence.app)?.premises.find(({ claim }) => orthogonal(claim, [at, three.projection], three.line))
      : undefined;
  const projectedAngle = projectedRight && inference(projectedRight.evidence.app)?.binding;
  return {
    triangle: [a, at, b] as Triple,
    foot,
    altitude: length.evidence.app,
    right: right.evidence.app,
    sides: [first.evidence.app, second.evidence.app, hypotenuse.evidence.app],
    ...((projectedAngle?.kind === 'regular.inscribed-right-angle' || projectedAngle?.kind === 'regular.side-altitude') && projectedRight
      ? { projectedRight: { owner: projectedRight.evidence.app, binding: projectedAngle } }
      : {}),
  };
}

/** The same-vertex linear angle, when its acuteness follows from the checked projection triangle. */
export function sharedEdgeRightDihedral(root: TriangleInference | undefined, inference: (id: string) => TriangleInference | undefined) {
  if (!root || root.binding.kind !== 'angle.planes') return;
  const target = root.binding;
  const dihedral = root.premises.find(({ claim }) => claim.kind === 'angle');
  const linear = dihedral && inference(dihedral.evidence.app);
  const sides = linear?.binding;
  const measured = linear?.premises.find(({ claim }) => claim.kind === 'angle');
  const right = measured && inference(measured.evidence.app);
  const triangle = right?.binding;
  if (
    !linear ||
    sides?.kind !== 'angle.linear-dihedral' ||
    sides.firstFoot !== sides.secondFoot ||
    sides.translated !== sides.second ||
    !sameLine(sides.edge, target.edge) ||
    !sameLine([sides.first, sides.second], [target.firstSide, target.secondSide]) ||
    !measured ||
    measured.claim.kind !== 'angle' ||
    measured.claim.value.cosSign <= 0 ||
    !right ||
    (triangle?.kind !== 'angle.right-ratio' && triangle?.kind !== 'angle.right-tangent') ||
    triangle.at !== sides.firstFoot ||
    triangle.right === triangle.at ||
    !sameLine([triangle.a, triangle.b], [sides.first, sides.second])
  )
    return;

  const at = triangle.at;
  const base = triangle.right;
  const raised = sides.first === base ? sides.second : sides.first;
  const basePlane = base === target.firstSide ? target.first : target.second;
  const perpendicular = right.premises.find(({ claim }) => orthogonal(claim, [base, at], [base, raised]));
  const raisedRay = linear.premises.find(({ claim }) => orthogonal(claim, [at, raised], target.edge));
  const rayProducer = raisedRay && inference(raisedRay.evidence.app);
  if (!perpendicular || !rayProducer || !raisedRay) return;
  // The original three-perpendiculars theorem can use a shorter spelling of the same edge.
  const transfer = rayProducer.binding.kind === 'parallel.perpendicular-transfer' ? rayProducer.binding : undefined;
  const source = transfer && rayProducer.premises.find(({ claim }) => orthogonal(claim, [at, raised], transfer.first));
  const collinear =
    transfer &&
    rayProducer.premises.some(({ evidence }) => {
      const relation = inference(evidence.app)?.binding;
      return (
        relation?.kind === 'parallel.on-line' &&
        ((sameLine(relation.first, transfer.first) && sameLine(relation.second, target.edge)) ||
          (sameLine(relation.second, transfer.first) && sameLine(relation.first, target.edge)))
      );
    });
  const three = source ? inference(source.evidence.app)?.binding : rayProducer.binding;
  if (
    three?.kind !== 'perpendicular.three' ||
    three.point !== raised ||
    three.projection !== base ||
    three.foot !== at ||
    three.plane !== basePlane ||
    (transfer ? !collinear || !sameLine(three.line, transfer.first) : !sameLine(three.line, target.edge))
  )
    return;

  const baseRay = linear.premises.find(({ claim }) => orthogonal(claim, [at, base], target.edge));
  const baseProducer = baseRay && inference(baseRay.evidence.app);
  const squareTransfer = baseProducer?.binding.kind === 'parallel.perpendicular-transfer' ? baseProducer.binding : undefined;
  const squareSource = squareTransfer && baseProducer?.premises.find(({ claim }) => orthogonal(claim, [at, base], squareTransfer.first));
  const square = squareSource ? inference(squareSource.evidence.app)?.binding : baseProducer?.binding;
  const squareCycle =
    square?.kind === 'square.diagonals' &&
    square.centre === at &&
    square.square.some(
      (first, index) =>
        sameLine([first, square.square[(index + 2) % 4]], target.edge) && !target.edge.includes(base) && square.square.includes(base),
    )
      ? square.square
      : undefined;

  const geometry = [...root.premises, ...linear.premises].filter(({ claim }) => claim.kind !== 'angle').map(({ evidence }) => evidence.app);
  const sidesMeasured = right.premises.filter(({ claim }) => claim.kind === 'length-sq').map(({ evidence }) => evidence.app);
  return {
    target,
    base,
    raised,
    at,
    geometry: new Set([...geometry, perpendicular.evidence.app]),
    metric: measured.evidence.app,
    sidesMeasured,
    squareCycle,
  };
}

/** A packed explanation can move an identity only after its geometry and before the independent leg measurements. */
export function sharedDihedralOpeningOwner(dihedral: NonNullable<ReturnType<typeof sharedEdgeRightDihedral>>, order: readonly string[]) {
  const lastGeometry = [...order].reverse().find((owner) => dihedral.geometry.has(owner));
  if (!lastGeometry || ![...dihedral.geometry].every((owner) => order.includes(owner))) return;
  const index = order.indexOf(lastGeometry);
  if (dihedral.sidesMeasured.every((owner) => order.indexOf(owner) > index) && order.indexOf(dihedral.metric) > index) return lastGeometry;
}

/** Recover the positive altitudes from the four checked lengths without adding geometric claims. */
export function projectedRightTriangleMeasures(inference: SemanticInference, areaSquared: Rad) {
  const { binding, premises } = inference;
  if (binding.kind !== 'area.projected-right-triangle') return;
  const { triangle, vertex, projection } = binding;
  const [a, b] = triangle.filter((point) => point !== vertex);
  const length = (first: string, second: string) => {
    const side = premises.find(
      ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(first) && claim.segment.includes(second),
    );
    return side?.claim.kind === 'length-sq' && radSign(side.claim.value) > 0 ? radSqrt(side.claim.value) : null;
  };
  const base = length(a, b),
    rise = length(vertex, projection),
    firstLeg = length(projection, a),
    secondLeg = length(projection, b);
  if (!base || !rise || !firstLeg || !secondLeg) return;
  const projected = radDiv(radMul(firstLeg, secondLeg), base);
  if (!projected || radSign(projected) <= 0) return;
  const height = radSqrt(radAdd(radMul(rise, rise), radMul(projected, projected)));
  if (!height || radSign(height) <= 0) return;
  const area = radMulRat(radMul(base, height), rat(1, 2));
  if (!radEq(radMul(area, area), areaSquared)) return;
  return { base, rise, firstLeg, secondLeg, projected, height, area };
}

export function projectionFoot(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>): string | undefined {
  const binding = inference.binding;
  if (binding.kind === 'angle.line-plane-projection') return binding.foot;
  if (binding.kind !== 'angle.line-plane-distance') return undefined;
  const height = inference.premises.find(({ claim }) => claim.kind === 'distance-sq');
  const slant = inference.premises.at(-1)?.claim;
  // Coincident endpoints can have different names. Both rays of the displayed angle need positive length.
  if (
    height?.claim.kind !== 'distance-sq' ||
    slant?.kind !== 'length-sq' ||
    radSign(height.claim.value) <= 0 ||
    radSign(radSub(slant.value, height.claim.value)) <= 0
  )
    return undefined;
  if (binding.foot) return binding.foot;
  const producer = inferences.get(height.evidence.app)?.binding;
  if (
    (producer?.kind === 'distance.perpendicular' || producer?.kind === 'distance.from-foot') &&
    producer.point === binding.far &&
    producer.plane === binding.plane
  )
    return producer.foot;
}

/** The same homothety of centre `a` maps the reference point and its perpendicular foot onto the requested pair. */
export function distanceShareTriangles(
  binding: Extract<RuleBinding, { kind: 'distance.share-scale' }>,
  division: Claim | undefined,
  reference: RuleBinding | undefined,
  position: (point: string) => V3,
) {
  if (
    division?.kind !== 'division' ||
    (reference?.kind !== 'distance.perpendicular' && reference?.kind !== 'distance.from-foot') ||
    reference.point !== binding.b ||
    reference.plane !== binding.plane
  )
    return;
  const share = division.a === binding.a ? division.t : radSub(RAD_ONE, division.t);
  if (radSign(share) <= 0 || radEq(share, RAD_ONE)) return;
  const at = position(binding.a),
    far = position(binding.b),
    farFoot = position(reference.foot);
  if (vEq(at, farFoot) || vEq(far, farFoot)) return;
  return {
    at,
    far,
    farFoot,
    farFootId: reference.foot,
    point: position(binding.point),
    foot: vAdd(at, vScale(vSub(farFoot, at), share)),
    share,
  };
}

/** Follow identifications of the acute angle and its explicitly proved complement at a plane normal. */
export function legTangentForGoal(
  root: SemanticAssertion | undefined,
  inferences: ReadonlyMap<string, SemanticInference>,
): LegTangent | undefined {
  if (root?.claim.kind !== 'angle' || root.claim.value.cosSign !== 1) return undefined;
  let square = root.claim.value.cosSquared;
  const cosine = radSqrt(square);
  if (!cosine || radSign(radSub(RAD_ONE, square)) <= 0) return undefined;
  const squaredTangent = radDiv(radSub(RAD_ONE, square), square);
  const rootTangent = squaredTangent && radSqrt(squaredTangent);
  if (!rootTangent || preferredAngle('arctg', rootTangent).fn !== 'arctg') return undefined;
  let evidence: EvidenceRef = root.evidence;
  let complement = false;
  const path: LegTangent['path'] = new Map();
  for (;;) {
    const inference = inferences.get(evidence.app);
    if (!inference || path.has(inference.owner)) return undefined;
    // Above the normal the requested angle uses the two legs in the reverse order.
    const tangent = complement ? radDiv(RAD_ONE, rootTangent)! : rootTangent;
    path.set(inference.owner, { output: evidence.output, reciprocal: false, tangent });
    const b = inference.binding;
    if (b.kind === 'angle.right-tangent' || b.kind === 'angle.right-ratio') {
      const far = b.a === b.right ? b.b : b.a;
      const side = (other: string) =>
        inference.premises.find(
          ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(b.right) && claim.segment.includes(other),
        )?.claim;
      const adjacent = side(b.at),
        opposite = side(far);
      if (b.at === b.right || adjacent?.kind !== 'length-sq' || opposite?.kind !== 'length-sq') return undefined;
      return {
        producer: inference.owner,
        path,
        opposite: { segment: opposite.segment, squared: opposite.value },
        adjacent: { segment: adjacent.segment, squared: adjacent.value },
      };
    }
    if (b.kind === 'angle.line-plane-distance') {
      // With a known sine, a table angle needs no recovery of the adjacent leg.
      if (preferredAngle('arccos', cosine).fn !== 'arctg') return undefined;
      const foot = projectionFoot(inference, inferences);
      const height = inference.premises.at(-2)?.claim,
        slant = inference.premises.at(-1)?.claim;
      if (!foot || foot === b.at || height?.kind !== 'distance-sq' || slant?.kind !== 'length-sq') return undefined;
      const projected = radSub(slant.value, height.value);
      if (radSign(projected) <= 0) return undefined;
      return {
        producer: inference.owner,
        path,
        opposite: { segment: [b.far, foot], squared: height.value },
        adjacent: { segment: [b.at, foot], squared: projected },
        hypotenuse: { segment: slant.segment, squared: slant.value },
      };
    }
    switch (b.kind) {
      case 'angle.line-plane-normal':
        if (complement) return undefined;
        complement = true;
        for (const reading of path.values()) reading.reciprocal = true;
        square = radSub(RAD_ONE, square);
        break;
      case 'angle.planes':
      case 'angle.linear-dihedral':
      case 'angle.dihedral-half-plane':
      case 'angle.dihedral-realization':
      case 'angle.line-plane-projection':
      case 'angle.line-plane-section':
      case 'angle.lines':
        break;
      default:
        return undefined;
    }
    const angle = inference.premises.find(({ claim }) => claim.kind === 'angle');
    if (angle?.claim.kind !== 'angle' || angle.claim.value.cosSign !== 1 || !radEq(angle.claim.value.cosSquared, square)) return undefined;
    evidence = angle.evidence;
  }
}
