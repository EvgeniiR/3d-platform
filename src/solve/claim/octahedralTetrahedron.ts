import { radEq } from '../../math/rad';
import { presentationView } from '../planning/techniques/presentationView';
import { sameLine } from '../rules/pilotIncidence';
import { factKey } from './identity';
import type { Application, Claim, LineRef, ReplayedProof, Square } from './types';

const diagonals = ([a, b, c, d]: Square): readonly [LineRef, LineRef] => [
  [a, c],
  [b, d],
];
const sameSquare = (a: Square, b: Square) => factKey({ kind: 'square', cycle: a }) === factKey({ kind: 'square', cycle: b });

/** Read the actual base square and its normal, including either axial choice. */
export function octahedralTetrahedronVolume(proof: ReplayedProof) {
  const root = proof.applications.find(({ id }) => id === proof.root.app);
  const volume = root?.outputs[proof.root.output];
  if (!root || root.binding.kind !== 'volume.base-height' || volume?.kind !== 'tetra-volume-sq') return;
  const { apex, base, foot, basePlane } = root.binding;
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const parents = (app: Application) =>
    app.premises.map(({ app, output }) => ({ app: archive.get(app)!, claim: archive.get(app)!.outputs[output] }));
  const source = parents(root);
  const area = source.find(({ claim }) => claim.kind === 'triangle-area-sq');
  const height = source.find(({ claim }) => claim.kind === 'length-sq');
  const normal = source.find(({ claim }) => claim.kind === 'line-perp-plane');
  if (
    area?.claim.kind !== 'triangle-area-sq' ||
    height?.claim.kind !== 'length-sq' ||
    height.app.binding.kind !== 'regular.radius' ||
    normal?.claim.kind !== 'line-perp-plane' ||
    !sameLine(normal.claim.line, [apex, foot])
  )
    return;
  const areaBinding = area.app.binding;
  const { triangle } = area.claim;
  const rightVertex =
    areaBinding.kind === 'area.right-triangle'
      ? areaBinding.rightVertex
      : areaBinding.kind === 'area.base-altitude' && triangle.includes(areaBinding.foot)
        ? areaBinding.foot
        : undefined;
  if (!rightVertex) return;
  const legNames = triangle.filter((point) => point !== rightVertex).map((point): LineRef => [rightVertex, point]);
  const areaProof = parents(area.app);
  const squareDeclaration = areaProof.find(
    ({ app, claim }) => app.binding.kind === 'definition.octahedron' && claim.kind === 'orthogonal-directions',
  );
  if (!squareDeclaration) return;
  const square = squareDeclaration.app.outputs.find((claim): claim is Extract<Claim, { kind: 'square' }> => {
    if (claim.kind !== 'square' || !base.every((id) => claim.cycle.includes(id))) return false;
    const rightAt = claim.cycle.indexOf(rightVertex);
    return (
      rightAt >= 0 && legNames.every((leg) => [1, 3].some((offset) => sameLine(leg, [rightVertex, claim.cycle[(rightAt + offset) % 4]])))
    );
  })?.cycle;
  const legs = legNames.map((line) => areaProof.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, line))?.claim);
  if (!square || !legs.every((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim?.kind === 'length-sq')) return;

  const radius = height.app.binding;
  if (radius.cycle.length !== 4 || radius.centre !== foot || radius.vertex !== apex || radius.sideMidpoint) return;
  const heightSquare = radius.cycle as Square;
  const radiusProof = parents(height.app);
  if (!radiusProof.some(({ app, claim }) => app.id === squareDeclaration.app.id && claim.kind === 'regular-polygon')) return;
  const side = radiusProof.find(
    ({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [heightSquare[0], heightSquare[1]]),
  )?.claim;
  const axis = diagonals(heightSquare).find((ends) => ends.includes(apex));
  if (!axis || side?.kind !== 'length-sq' || axis.some((point) => square.includes(point))) return;
  const across = diagonals(square);
  const normalSource =
    normal.app.binding.kind === 'perpendicular.parallel-normal'
      ? parents(normal.app).find(({ claim }) => claim.kind === 'line-perp-plane')?.app
      : normal.app;
  const criterion = normalSource?.binding;
  if (criterion?.kind === 'perpendicular.two-directions') {
    if (
      criterion.plane !== basePlane ||
      criterion.intersection !== foot ||
      (!sameLine(criterion.line, axis) && !sameLine(criterion.line, [apex, foot])) ||
      !across.every((line) => [criterion.first, criterion.second].some((direction) => sameLine(line, direction)))
    )
      return;
  } else if (criterion?.kind === 'perpendicular.bisector-plane' && normalSource) {
    const measurements = parents(normalSource).flatMap(({ app, claim }) =>
      app.binding.kind === 'source.admit' && claim.kind === 'length-sq' && radEq(claim.value, side.value) ? [claim] : [],
    );
    if (
      criterion.plane !== basePlane ||
      criterion.midpoint !== foot ||
      !sameLine(criterion.ends, axis) ||
      !criterion.witnesses.every(
        (point) => square.includes(point) && axis.every((end) => measurements.some(({ segment }) => sameLine(segment, [point, end]))),
      )
    )
      return;
  } else if (
    criterion?.kind !== 'octahedron.central-axes' ||
    criterion.plane !== basePlane ||
    criterion.centre !== foot ||
    !sameSquare(criterion.equator, square) ||
    !sameLine(criterion.poles, axis)
  )
    return;

  return {
    owner: root.id,
    tetra: volume.tetra,
    volume: volume.value,
    base,
    square,
    rightVertex,
    across,
    axis,
    foot,
    apex,
    legs: legs.map(({ value }, at) => ({ segment: legNames[at], value })),
    area: { owner: area.app.id, value: area.claim.value },
    height: { owner: height.app.id, value: height.claim.value, square: heightSquare, side },
    normal: normal.app.id,
    bisectorWitnesses: criterion?.kind === 'perpendicular.bisector-plane' ? criterion.witnesses : undefined,
  };
}

export type OctahedralTetrahedronVolume = NonNullable<ReturnType<typeof octahedralTetrahedronVolume>>;

export function octahedralTetrahedronStages(proof: ReplayedProof) {
  const frame = octahedralTetrahedronVolume(proof);
  if (!frame) return;
  const view = presentationView(proof);
  return view.stages([view.archive.get(frame.area.owner)!], [view.root]);
}
