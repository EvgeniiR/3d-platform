/** A checked orthogonal image and a right triangle across the common edge give the section area. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import { RAD_ONE, radCmp, radEq, radFromRat, radSign } from '../../math/rad';
import { rat } from '../../math/rational';
import { presentationView } from '../planning/techniques/presentationView';
import { sameLine } from '../rules/pilotIncidence';
import { exteriorTraceSpan } from './exteriorTraceLengthReading';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Application, Claim, LineRef, ReplayedProof, RuleBinding, Triple } from './types';

type Length = Extract<Claim, { kind: 'length-sq' }>;
type ProofRecord = { readonly binding: RuleBinding };
type Port<T> = { readonly owner: T; readonly claim: Claim };
type Parents<T> = (owner: T) => readonly Port<T>[];
type Names = {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  polygon(ids: readonly string[]): string;
  plane(id: string, withBrackets?: boolean): string;
};
const HALF = radFromRat(rat(1, 2));
const lengthOn = (claim: Claim, line: LineRef): claim is Length => claim.kind === 'length-sq' && sameLine(claim.segment, line);

/** Read roles from the exact premise ports of the area and angle applications. */
function projectedRightTriangle<T extends ProofRecord>(root: T | undefined, parents: Parents<T>) {
  if (root?.binding.kind !== 'section.area-goal') return;
  const areaParents = parents(root);
  const boundary = areaParents.find(({ claim }) => claim.kind === 'section-boundary')?.owner;
  const projection = areaParents.find(({ claim }) => claim.kind === 'polygon-area-sq')?.owner;
  if (boundary?.binding.kind !== 'section.boundary' || projection?.binding.kind !== 'section.area-projection') return;
  const { first, second, cycle, projected } = projection.binding;
  const projectionParents = parents(projection);
  const planes = projectionParents.find(({ claim }) => claim.kind === 'angle')?.owner;
  const image = projectionParents.find(
    ({ owner, claim }) => claim.kind === 'convex-polygon' && owner.binding.kind === 'polygon.projection-convex',
  )?.owner;
  const imageArea = projectionParents.find(({ claim }) => claim.kind === 'polygon-area-sq')?.owner;
  if (planes?.binding.kind !== 'angle.planes' || image?.binding.kind !== 'polygon.projection-convex' || !imageArea) return;
  const edge = planes.binding.edge;
  const dihedral = parents(planes).find(({ claim }) => claim.kind === 'angle');
  const linear = dihedral?.owner;
  if (!edge || linear?.binding.kind !== 'angle.linear-dihedral' || dihedral?.claim.kind !== 'angle') return;
  const { firstFoot: foot, secondFoot, translated } = linear.binding;
  if (foot !== secondFoot || translated !== linear.binding.second || !sameLine(edge, linear.binding.edge)) return;
  const { cosSign, cosSquared } = dihedral.claim.value;
  if (cosSign !== 1 || radSign(cosSquared) <= 0 || radCmp(cosSquared, RAD_ONE) >= 0) return;

  const linearParents = parents(linear);
  const metric = linearParents.find(({ claim }) => claim.kind === 'angle')?.owner;
  const three = linearParents.find(({ owner }) => owner.binding.kind === 'perpendicular.three')?.owner;
  if (metric?.binding.kind !== 'angle.right-ratio' || three?.binding.kind !== 'perpendicular.three') return;
  const { point: high, projection: low, plane } = three.binding;
  if (
    three.binding.foot !== foot ||
    plane !== second ||
    !sameLine(three.binding.line, edge) ||
    !sameLine([high, low], [linear.binding.first, linear.binding.second]) ||
    metric.binding.at !== foot ||
    metric.binding.right !== low ||
    !sameLine([metric.binding.a, metric.binding.b], [high, low])
  )
    return;
  const feet = projectionParents.filter(({ claim }) => claim.kind === 'foot-plane');
  const highFoot = feet.find(({ claim }) => claim.kind === 'foot-plane' && claim.point === high && claim.foot === low);
  const threeParents = parents(three);
  if (!highFoot || !threeParents.some(({ owner, claim }) => owner === highFoot.owner && claim.kind === 'foot-plane')) return;
  const draw = threeParents.find(({ claim }) => claim.kind === 'foot-line' && claim.point === low && claim.foot === foot)?.owner;
  if (draw?.binding.kind !== 'construction.foot-line') return;

  const metricParents = parents(metric);
  const rise = metricParents.find(({ claim }) => lengthOn(claim, [high, low]));
  const run = metricParents.find(({ claim }) => lengthOn(claim, [low, foot]));
  if (
    rise?.claim.kind !== 'length-sq' ||
    run?.claim.kind !== 'length-sq' ||
    rise.owner.binding.kind !== 'similarity.parallel-division' ||
    run.owner.binding.kind !== 'metric.right-triangle-offset-altitude'
  )
    return;
  const midline = rise.owner.binding;
  const offset = run.owner.binding;
  if (midline.point !== high || midline.image !== low || offset.point !== low || offset.foot !== foot) return;
  const measures = parents(run.owner);
  const leg = measures.find(({ claim }) => lengthOn(claim, [offset.right, offset.b]))?.claim;
  const span = measures.find(({ claim }) => lengthOn(claim, [low, offset.a]));
  const hypotenuse = measures.find(({ claim }) => lengthOn(claim, [offset.a, offset.b]))?.claim;
  const baseRightAngle = measures.some(({ claim }) => {
    if (claim.kind !== 'orthogonal-directions') return false;
    const first: LineRef = [offset.right, offset.a];
    const second: LineRef = [offset.right, offset.b];
    return (
      (sameLine(claim.first, first) && sameLine(claim.second, second)) || (sameLine(claim.first, second) && sameLine(claim.second, first))
    );
  });
  if (
    leg?.kind !== 'length-sq' ||
    span?.claim.kind !== 'length-sq' ||
    hypotenuse?.kind !== 'length-sq' ||
    !baseRightAngle ||
    ![leg, span.claim, hypotenuse, rise.claim, run.claim].every(({ value }) => radSign(value) > 0)
  )
    return;
  const middle = parents(rise.owner).find(
    ({ owner, claim }) =>
      owner.binding.kind === 'construction.midpoint' &&
      owner.binding.point === low &&
      claim.kind === 'division' &&
      sameLine([claim.a, claim.b], [midline.vertex, midline.second]) &&
      radEq(claim.t, HALF),
  );
  if (!middle) return;
  return {
    boundary,
    planes,
    linear,
    metric,
    three,
    imageArea,
    feet,
    highFoot,
    draw,
    rise: rise.claim,
    run: { owner: run.owner, claim: run.claim },
    span: { owner: span.owner, claim: span.claim },
    leg,
    hypotenuse,
    midline,
    offset,
    high,
    low,
    foot,
    edge,
    first,
    second,
    cycle,
    projected,
    cosSquared,
  };
}

/** The contour keeps its checked face order. The angle then precedes the projected area. */
export function projectedSectionAreaGroups(proof: ReplayedProof, ancestry: ReadonlyMap<string, ReadonlySet<string>>) {
  const view = presentationView(proof);
  const parents: Parents<Application> = (application) =>
    application.premises.map(({ app, output }) => {
      const owner = view.archive.get(app)!;
      return { owner, claim: owner.outputs[output] };
    });
  const roles = projectedRightTriangle(view.root, parents);
  if (!roles) return;
  const { boundary, feet, planes, imageArea } = roles;
  const contour = ancestry.get(boundary.id);
  const placements = view.bound('section.menelaus').filter(({ app }) => contour?.has(app.id));
  const corners = view.bound('construction.line-intersection').filter(({ app }) => contour?.has(app.id));
  const cuts = corners.map(({ app, binding }) => {
    const placement = placements.find(({ binding: share }) => share.target === binding.point);
    return placement ? [app, placement.app] : [];
  });
  if (!cuts.length || cuts.some((cut) => cut.length !== 2)) return;
  const groups = view.stages(
    ...cuts,
    [boundary],
    feet.map(({ owner }) => owner),
    [planes],
    [imageArea],
    [view.root],
  );
  if (groups.every((group) => view.introductions(group) <= 1)) return groups;
}

export function projectedSectionAreaReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SemanticInference | undefined,
  names: Names,
) {
  const parents: Parents<SemanticInference> = (inference) =>
    inference.premises.flatMap(({ claim, evidence }) => {
      const owner = inferences.get(evidence.app);
      return owner ? [{ owner, claim }] : [];
    });
  const roles = projectedRightTriangle(root, parents);
  if (!roles) return;
  const owns = ({ owner }: SemanticInference) => node.owners.includes(owner);
  const { plain, polygon, line, plane } = names;
  const { midline, high, low, foot, first, second, cycle, projected, edge } = roles;
  if (node.introductions.some(({ point }) => point === low) && owns(roles.highFoot.owner)) {
    const fixed = cycle.filter((point, at) => point === projected[at]);
    if (!fixed.length || !roles.feet.every(({ owner }) => owns(owner))) return;
    const images = cycle.flatMap((point, at) =>
      point === projected[at] ? [] : [`${polygon([point])}\\mapsto ${polygon([projected[at]])}`],
    );
    const normals = roles.feet.flatMap(({ claim }) => (claim.kind === 'foot-plane' ? [line([claim.point, claim.foot])] : []));
    return {
      title: tr('Проекция сечения на основание'),
      note: tr(
        'Точка {{0}} — середина {{1}}. Средняя линия {{2}} треугольника {{3}} параллельна {{4}}, а {{4}} перпендикулярна основанию. Точки {{5}} плоскости основания остаются на месте.',
        [
          plain([low]),
          plain([midline.vertex, midline.second]),
          plain([high, low]),
          plain([midline.vertex, midline.first, midline.second]),
          plain([midline.first, midline.second]),
          fixed.map((point) => plain([point])).join(', '),
        ],
      ),
      lines: [
        `${line([high, low])}\\parallel ${line([midline.first, midline.second])},\\quad ${line([high, low])}=\\tfrac12 ${line([midline.first, midline.second])}`,
        `${normals.join(',')}\\perp ${plane(second, true)}`,
        images.join(',\\quad '),
      ],
    };
  }
  if (![roles.draw, roles.three, roles.metric, roles.linear, roles.planes, roles.run.owner].every(owns)) return;
  const { offset } = roles;
  const length = (claim: Length) => rootValue(claim.value).tex;
  const span = exteriorTraceSpan(roles.span.owner, inferences, node.assertions);
  const spanNote = span
    ? tr('{{0}} лежит между {{1}} и {{2}}, поэтому складываем длины отрезков {{3}} и {{4}}.', [
        plain([span.near]),
        plain([span.outside]),
        plain([span.point]),
        line([span.outside, span.near]),
        line([span.near, span.point]),
      ])
    : '';
  const spanLine = span
    ? `${line([span.outside, span.point])}=${line([span.outside, span.near])}+${line([span.near, span.point])}=${rootValue(span.firstSquared).tex}+${rootValue(span.secondSquared).tex}=${length(roles.span.claim)}`
    : `${line([offset.a, low])}=${length(roles.span.claim)}`;
  const triangle: Triple = [high, foot, low];
  const rightTriangle: Triple = [offset.point, offset.a, offset.b];
  const supportingSide = line([offset.right, offset.b]);
  const supportingBase = line([offset.a, offset.b]);
  const projectedHeight = line([low, foot]);
  const rise = line([high, low]);
  return {
    title: tr('Линейный угол и его косинус'),
    note: [
      tr(
        'Опустим {{0}} на общую прямую {{1}}. По теореме о трёх перпендикулярах {{2}} тоже перпендикулярна {{1}}, поэтому {{3}} — линейный угол. Треугольник {{4}} прямоугольный при {{5}}. Высоту {{0}} находим, приравнивая два выражения для площади треугольника {{6}}.',
        [plain([low, foot]), plain(edge), plain([high, foot]), `∠${plain(triangle)}`, plain(triangle), plain([low]), plain(rightTriangle)],
      ),
      spanNote,
    ]
      .filter(Boolean)
      .join(' '),
    lines: [
      `${polygon([foot])}\\in\\overleftrightarrow{${line(edge)}},\\quad ${projectedHeight}\\perp ${line(edge)},\\quad ${line([high, foot])}\\perp ${line(edge)}`,
      `\\varphi=\\angle(${plane(first, true)},${plane(second, true)})=\\angle ${polygon(triangle)}`,
      `${rise}=${length(roles.rise)},\\quad ${spanLine}`,
      `${supportingSide}=${length(roles.leg)},\\quad ${supportingBase}=\\sqrt{${supportingSide}^2+${line([offset.right, offset.a])}^2}=${length(roles.hypotenuse)}`,
      `${projectedHeight}=\\dfrac{${line([offset.a, low])}\\cdot ${supportingSide}}{${supportingBase}}=${length(roles.run.claim)}`,
      `\\cos\\varphi=\\dfrac{${projectedHeight}}{\\sqrt{${rise}^2+${projectedHeight}^2}}=\\dfrac{${length(roles.run.claim)}}{\\sqrt{${radToTex(roles.rise.value)}+${radToTex(roles.run.claim.value)}}}=${rootValue(roles.cosSquared).tex}`,
    ],
    triangles: [triangle],
  };
}
