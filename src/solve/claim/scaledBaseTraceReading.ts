/** A positive dilation between opposite native-face traces places the corner and relates the two bases. */
import { tr } from '../../i18n/messages';
import { radToPlain, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radCmp, radEq, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { dividedSubstitutionTex } from '../helpers';
import type { V3 } from '../../math/vec3';
import type { Cue } from '../types';
import { presentationView } from '../planning/techniques/presentationView';
import { sameLine } from '../rules/pilotIncidence';
import { directedScaleValue } from '../rules/sectionRatios';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Claim, EvidenceRef, LineRef, ReplayedProof, RuleBinding } from './types';

type Names = {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  polygon(ids: readonly string[]): string;
  plane(id: string, withBrackets?: boolean): string;
};
type Division = Extract<Claim, { kind: 'division' }>;
type Length = Extract<Claim, { kind: 'length-sq' }>;
type ParallelBaseArea = Extract<RuleBinding, { kind: 'section.area-parallel-bases' }>;

export type ScaledBaseAltitude = {
  readonly vertex: string;
  readonly projection: string;
  readonly foot: string;
  readonly corner: string;
  readonly origin: string;
  readonly otherEnd: string;
};

/** Keep the two triangles distinct while leaving their short sides clear of measurement labels. */
export function scaledBaseAltitudeCues(
  { vertex, projection, foot, corner, origin, otherEnd }: ScaledBaseAltitude,
  at: (point: string) => V3,
  name: (points: readonly string[]) => string,
): Cue[] {
  const side = (from: string, to: string, color: Cue['color'], dashed = false): Cue => ({
    kind: 'segment',
    from: at(from),
    to: at(to),
    color,
    dashed,
  });
  const points = [vertex, projection, foot, corner, origin, otherEnd];
  return [
    side(vertex, projection, 'b', true),
    side(vertex, foot, 'result'),
    side(projection, foot, 'a'),
    side(projection, corner, 'b'),
    side(corner, foot, 'a'),
    side(corner, origin, 'aux'),
    side(origin, otherEnd, 'aux'),
    side(otherEnd, corner, 'a'),
    { kind: 'angle', at: at(foot), toward1: at(projection), toward2: at(otherEnd), color: 'a' },
    ...points.map((point): Cue => ({
      kind: 'point',
      at: at(point),
      label: name([point]),
      color: point === foot ? 'result' : point === projection ? 'b' : 'aux',
      keepMarkerClear: point === foot || point === projection || point === corner ? true : undefined,
    })),
  ];
}

function scaledBase<T extends { binding: RuleBinding }>(
  area: ParallelBaseArea,
  lengths: readonly { claim: Length; application: T }[],
  similarities: readonly T[],
) {
  const [first, second] = area.bases;
  for (const similarity of similarities) {
    const triangles = similarity.binding;
    if (triangles.kind !== 'section.triangle-scale') continue;
    const [a, b, c] = triangles.first;
    const [x, y, z] = triangles.second;
    const base: LineRef = [b, c];
    const opposite: LineRef = [y, z];
    if (![first, second].some((side, i) => sameLine(side, base) && sameLine(area.bases[1 - i], opposite))) continue;
    const measured = lengths.find(({ claim }) => sameLine(claim.segment, base));
    const original = lengths.find(({ claim }) => sameLine(claim.segment, opposite));
    if (!measured || !original || original.application.binding.kind !== 'metric.pythagoras' || original.application.binding.at !== x)
      continue;
    const { binding } = measured.application;
    if (
      !(binding.kind === 'metric.pythagoras' && binding.at === a) &&
      !(binding.kind === 'section.scale-length' && sameLine(binding.second, opposite))
    )
      continue;
    return { measured, original, similarity, scaled: triangles.first, source: triangles.second };
  }
}

export function scaledBaseTraceGroups(proof: ReplayedProof) {
  const view = presentationView(proof);
  const [area] = view.parentsOf(view.root, 'polygon-area-sq');
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  if (view.root.binding.kind !== 'section.area-goal' || area?.binding.kind !== 'section.area-parallel-bases' || !boundary) return;
  const lengths = area.premises.flatMap(({ app, output }) => {
    const application = view.archive.get(app)!;
    const claim = application.outputs[output];
    return isLength(claim) ? [{ application, claim }] : [];
  });
  const bases = scaledBase(area.binding, lengths, view.apps('section.triangle-scale'));
  if (!bases) return;
  const [apex, through, corner] = bases.scaled;
  const placement = view
    .parentsOf(boundary, 'division')
    .find(
      ({ binding }) => binding.kind === 'section.scale-as-division' && binding.point === corner && [binding.a, binding.b].includes(apex),
    );
  const membership = view
    .parentsOf(boundary, 'in-plane')
    .find(({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === corner && binding.through === through);
  const three = view.parentsOf(area, 'orthogonal-directions').find(({ binding }) => binding.kind === 'perpendicular.three');
  const projection = three && view.parentsOf(three, 'foot-plane')[0];
  const { vertex, foot } = area.binding;
  const height = view
    .parentsOf(area, 'length-sq')
    .find(({ binding }) => binding.kind === 'metric.pythagoras' && sameLine([binding.a, binding.b], [vertex, foot]));
  if (!placement || !membership || !projection || !height || !three) return;
  return view.stages(
    [placement, membership],
    [boundary],
    [bases.original.application, bases.measured.application],
    [projection],
    [height, three],
    [view.root],
  );
}

const isLength = (claim: Claim): claim is Length => claim.kind === 'length-sq';
const isDivision = (claim: Claim): claim is Division => claim.kind === 'division';
const interior = (share: Rad) => radSign(share) > 0 && radSign(radSub(RAD_ONE, share)) > 0;
const along = (division: Division, from: string) => (division.a === from ? division.t : radSub(RAD_ONE, division.t));
const side = (division: Division): LineRef => [division.a, division.b];
const other = (division: Division, from: string) => (division.a === from ? division.b : division.a);
const frac = (numerator: string, denominator: string) => `\\dfrac{${numerator}}{${denominator}}`;

function lengthOn(premises: SemanticInference['premises'], line: LineRef): Length | undefined {
  return premises
    .map(({ claim }) => claim)
    .filter(isLength)
    .find(({ segment }) => sameLine(segment, line));
}

function projectionReading(
  node: SemanticExplanationNode,
  sectionVertex: string,
  [origin, , corner]: readonly [string, string, string],
  apex: string,
  original: SemanticInference,
  names: Names,
) {
  if (sectionVertex !== corner || node.introductions.length !== 1) return;
  const [{ point: foot }] = node.introductions;
  const projection = node.inferences.find(
    ({ binding }) => binding.kind === 'projection.foot-plane' && binding.point === corner && binding.foot === foot,
  )?.binding;
  if (projection?.kind !== 'projection.foot-plane') return;
  const rise: LineRef = [corner, foot];
  const normal = node.inferences.find(
    ({ binding }) => binding.kind === 'perpendicular.parallel-normal' && binding.plane === projection.plane && sameLine(binding.line, rise),
  )?.binding;
  const transfer = node.inferences.find(
    ({ binding }) =>
      (binding.kind === 'section.parallel-division-transfer' || binding.kind === 'parallel.midpoint-transfer') &&
      binding.h === corner &&
      binding.m === foot &&
      ((binding.a === origin && binding.p === apex) || (binding.b === origin && binding.q === apex)),
  )?.binding;
  const leg = lengthOn(original.premises, [origin, corner]);
  if (
    normal?.kind !== 'perpendicular.parallel-normal' ||
    (transfer?.kind !== 'section.parallel-division-transfer' && transfer?.kind !== 'parallel.midpoint-transfer') ||
    !leg
  )
    return;
  const { line, plain, plane } = names;
  return {
    title: tr('Проекция точки {{0}} на основание', [plain([corner])]),
    note: tr(
      'Перенос ребра {{0}} на {{1}} переводит {{2}} в {{3}}. Отрезок {{4}} параллелен перпендикулярному к основанию ребру {{5}}, поэтому {{3}} — ортогональная проекция {{2}}.',
      [plain([transfer.a, transfer.b]), plain([transfer.p, transfer.q]), plain([corner]), plain([foot]), plain(rise), plain(normal.normal)],
    ),
    lines: [
      `${line(rise)}\\parallel ${line(normal.normal)},\\quad ${line(rise)}\\perp ${plane(projection.plane, true)}`,
      `${line([apex, foot])}=${line([origin, corner])}=${rootValue(leg.value).tex}`,
    ],
  };
}

function altitudeReading(
  node: SemanticExplanationNode,
  area: SemanticInference & { binding: ParallelBaseArea },
  inferences: ReadonlyMap<string, SemanticInference>,
  lowerTriangle: readonly [string, string, string],
  names: Names,
) {
  const { vertex, foot } = area.binding;
  if (node.introductions.length !== 1 || node.introductions[0].point !== foot) return;
  const [origin, otherEnd, corner] = lowerTriangle;
  const base: LineRef = [otherEnd, corner];
  const height: LineRef = [vertex, foot];
  const producer = (app: SemanticInference, line: LineRef) => {
    const operand = app.premises.find(({ claim }) => isLength(claim) && sameLine(claim.segment, line));
    return operand && inferences.get(operand.evidence.app);
  };
  const pythagoras = producer(area, height);
  const three = node.inferences.find(
    ({ binding }) =>
      binding.kind === 'perpendicular.three' && binding.point === vertex && binding.foot === foot && sameLine(binding.line, base),
  );
  if (
    pythagoras?.binding.kind !== 'metric.pythagoras' ||
    three?.binding.kind !== 'perpendicular.three' ||
    !node.owners.includes(pythagoras.owner) ||
    pythagoras.binding.at !== three.binding.projection
  )
    return;
  const { projection } = three.binding;
  const offset: LineRef = [projection, foot];
  const separation: LineRef = [projection, corner];
  const rise: LineRef = [projection, vertex];
  const planar = producer(pythagoras, offset);
  if (
    planar?.binding.kind !== 'metric.right-triangle-offset-altitude' ||
    planar.binding.right !== origin ||
    planar.binding.a !== corner ||
    planar.binding.b !== otherEnd ||
    !node.owners.includes(planar.owner)
  )
    return;
  const difference = producer(planar, separation);
  if (difference?.binding.kind !== 'metric.division-pair' || !node.owners.includes(difference.owner)) return;
  const carrier: LineRef = [difference.binding.a, difference.binding.b];
  if (!carrier.includes(origin)) return;
  const shares = difference.premises.map(({ claim }) => claim).filter(isDivision);
  const first = shares.find(({ point, a, b }) => point === projection && sameLine([a, b], carrier));
  const second = shares.find(({ point, a, b }) => point === corner && sameLine([a, b], carrier));
  const edge = lengthOn(difference.premises, carrier);
  const width = lengthOn(planar.premises, separation);
  const cathetus = lengthOn(planar.premises, [origin, otherEnd]);
  const hypotenuse = lengthOn(planar.premises, base);
  const vertical = lengthOn(pythagoras.premises, rise);
  const horizontal = lengthOn(pythagoras.premises, offset);
  const result = lengthOn(area.premises, height);
  if (
    !first ||
    !second ||
    !edge ||
    !width ||
    !cathetus ||
    !hypotenuse ||
    !vertical ||
    !horizontal ||
    !result ||
    !interior(along(first, origin)) ||
    !interior(along(second, origin))
  )
    return;
  const [far, near] = radCmp(along(first, origin), along(second, origin)) > 0 ? [first, second] : [second, first];
  const distance = (division: Division) => rootValue(radMul(edge.value, radSquare(along(division, origin))));
  const { plain, line } = names;
  return {
    title: tr('Высота сечения {{0}}', [plain(height)]),
    traceAltitude: { vertex, projection, foot, corner, origin, otherEnd },
    note: tr(
      'Опустим {{1}}{{0}} ⟂ {{2}}. Прямоугольные треугольники {{3}} и {{4}} подобны по углу при {{5}}. По теореме о трёх перпендикулярах {{6}} ⟂ {{2}}. В треугольнике {{7}} применим теорему Пифагора.',
      [
        plain([foot]),
        plain([projection]),
        plain(base),
        plain([projection, foot, corner]),
        plain(lowerTriangle),
        plain([corner]),
        plain(height),
        plain([vertex, projection, foot]),
      ],
    ),
    lines: [
      `${line(separation)}=${line([origin, far.point])}-${line([origin, near.point])}=${distance(far).tex}-${valueInContextTex(distance(near), 'subtrahend')}=${rootValue(width.value).tex}`,
      `${line(offset)}=${frac(`${line(cathetus.segment)}\\cdot ${line(separation)}`, line(base))}=${rootValue(horizontal.value).tex}`,
      `${line(rise)}=${rootValue(vertical.value).tex},\\quad ${line(rise)}\\perp ${line(offset)},\\quad ${line(height)}\\perp ${line(base)}`,
      `${line(height)}=\\sqrt{\\left(${line(rise)}\\right)^2+\\left(${line(offset)}\\right)^2}=\\sqrt{${radToTex(vertical.value)}+${radToTex(horizontal.value)}}=${rootValue(result.value).tex}`,
    ],
  };
}

export function scaledBaseTraceReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: EvidenceRef | undefined,
  names: Names,
) {
  const goal = root && inferences.get(root.app);
  const parents = (app: SemanticInference, kind: Claim['kind']) =>
    app.premises.filter(({ claim }) => claim.kind === kind).flatMap(({ evidence }) => inferences.get(evidence.app) ?? []);
  const area = goal && parents(goal, 'polygon-area-sq')[0];
  if (goal?.binding.kind !== 'section.area-goal' || area?.binding.kind !== 'section.area-parallel-bases') return;
  const { plane } = goal.binding;
  const lengths = area.premises.flatMap(({ claim, evidence }) => {
    const application = inferences.get(evidence.app);
    return application && isLength(claim) ? [{ application, claim }] : [];
  });
  const bases = scaledBase(area.binding, lengths, [...inferences.values()]);
  if (!bases) return;
  const {
    measured,
    original,
    similarity,
    scaled: [apex, through, corner],
    source: [origin, first, second],
  } = bases;
  const [base, opposite]: [LineRef, LineRef] = [
    [through, corner],
    [first, second],
  ];
  const knownScale = similarity.premises
    .map(({ claim }) => claim)
    .flatMap((claim) =>
      claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments'
        ? (directedScaleValue(claim, [apex, through], [origin, first]) ?? [])
        : [],
    )[0];
  if (!knownScale || radSign(knownScale) <= 0 || !radEq(measured.claim.value, radMul(radSquare(knownScale), original.claim.value))) return;
  const { line, plain, polygon } = names;

  if (node.introductions.length === 1 && node.introductions[0].point === corner && node.owners.includes(similarity.owner)) {
    const introduction = inferences.get(node.introductions[0].owner);
    const construction = introduction?.binding;
    if (
      construction?.kind !== 'construction.parallel-intersection' ||
      construction.through !== through ||
      !sameLine(construction.direction, opposite) ||
      !construction.carrier.includes(apex)
    )
      return;
    const claims = node.inferences.flatMap(({ premises }) => premises.map(({ claim }) => claim));
    const divisions = claims.filter(isDivision);
    const known = (point: string, start: string) => divisions.find((claim) => claim.point === point && side(claim).includes(start));
    const lower = known(through, apex);
    const upper = known(first, origin);
    const upperSecond = known(second, origin);
    const placed = node.assertions
      .map(({ claim }) => claim)
      .find((claim): claim is Division => isDivision(claim) && claim.point === corner && sameLine(side(claim), construction.carrier));
    const member = node.inferences.some(
      ({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === corner && binding.plane === plane,
    );
    if (!lower || !upper || !upperSecond || !placed || !member) return;
    const da: LineRef = [apex, other(placed, apex)];
    const nativeEqual = (first: LineRef, second: LineRef) =>
      claims.some((claim) => {
        if (claim.kind !== 'equal-directed-segments') return false;
        const factor = directedScaleValue(claim, first, second);
        return factor && radEq(factor, RAD_ONE);
      });
    if (!nativeEqual([apex, other(lower, apex)], [origin, other(upper, origin)]) || !nativeEqual(da, [origin, other(upperSecond, origin)]))
      return;
    const lowerShare = along(lower, apex);
    const upperShare = along(upper, origin);
    const secondShare = along(upperSecond, origin);
    const placedShare = along(placed, apex);
    if (
      ![lowerShare, upperShare, secondShare, placedShare].every(interior) ||
      !radEq(lowerShare, radMul(knownScale, upperShare)) ||
      !radEq(placedShare, radMul(knownScale, secondShare))
    )
      return;
    return {
      title: tr('Параллельный след через {{0}}', [plain([through])]),
      note: tr(
        'На параллельных гранях следы параллельны. Перенос {{0}} в {{1}} совмещает соответственные рёбра. Вместе с последующей гомотетией с центром {{1}} и положительным коэффициентом {{2}} он переводит {{3}} в {{4}}, а {{5}} — в {{6}} на луче {{7}}. Доля меньше 1, поэтому {{6}} лежит на ребре.',
        [
          plain([origin]),
          plain([apex]),
          radToPlain(knownScale),
          plain([first]),
          plain([through]),
          plain([second]),
          plain([corner]),
          plain(da),
        ],
      ),
      lines: [
        `${frac(polygon([apex, through]), polygon([origin, first]))}=${dividedSubstitutionTex(radToTex(lowerShare), radToTex(upperShare))}=${radToTex(knownScale)}`,
        `${frac(polygon([apex, corner]), polygon(da))}=${valueInContextTex(knownScale, 'factor')}\\cdot ${radToTex(secondShare)}=${radToTex(placedShare)}`,
        `${polygon(base)}\\parallel ${polygon(opposite)},\\quad ${polygon([corner])}\\in [${polygon(da)}]`,
      ],
      triangles: [bases.scaled, bases.source],
    };
  }

  const projection = projectionReading(node, area.binding.vertex, bases.source, apex, original.application, names);
  if (projection) return projection;
  const altitude = altitudeReading(node, { ...area, binding: area.binding }, inferences, bases.scaled, names);
  if (altitude) return altitude;
  const lower = measured.application;
  const upper = original.application;
  if (node.introductions.length || !node.owners.includes(lower.owner) || !node.owners.includes(upper.owner)) return;
  const sides = (inference: SemanticInference): Length[] => inference.premises.map(({ claim }) => claim).filter(isLength);
  const upperLegs = [
    [origin, first],
    [origin, second],
  ] as const;
  const lowerLegs = [
    [apex, through],
    [apex, corner],
  ] as const;
  const originalLegs = upperLegs.map((side) => sides(upper).find(({ segment }) => sameLine(side, segment)));
  if (!originalLegs.every((claim) => claim !== undefined)) return;
  const lowerRows =
    lower.binding.kind === 'metric.pythagoras'
      ? lowerLegs.flatMap((side, at) => {
          const measured = sides(lower).find(({ segment }) => sameLine(side, segment));
          if (!measured || !radEq(measured.value, radMul(radSquare(knownScale), originalLegs[at].value))) return [];
          return [`${line(side)}=${valueInContextTex(knownScale, 'factor')}\\cdot ${line(upperLegs[at])}=${rootValue(measured.value).tex}`];
        })
      : [];
  if (lower.binding.kind === 'metric.pythagoras' && lowerRows.length !== 2) return;
  const legNames = upperLegs.map(line);
  const values = originalLegs.map(({ value }) => rootValue(value));
  const sourceValue = rootValue(original.claim.value);
  return {
    title: tr('Длины параллельных сторон сечения'),
    note: tr(
      'Длины катетов {{0}} и {{1}} следуют из заданных долей рёбер. Эти катеты лежат на перпендикулярных рёбрах грани, поэтому применяем теорему Пифагора. Длину второй стороны даёт тот же коэффициент гомотетии.',
      upperLegs.map(plain),
    ),
    lines: [
      legNames.map((leg, i) => `${leg}=${values[i].tex}`).join(',\\quad '),
      `${line(opposite)}=\\sqrt{${legNames.map((leg) => `\\left(${leg}\\right)^2`).join('+')}}=\\sqrt{${values.map((value) => `${valueInContextTex(value, 'power-base')}^{2}`).join('+')}}=${sourceValue.tex}`,
      `${line(base)}=${valueInContextTex(knownScale, 'factor')}\\cdot ${line(opposite)}=${valueInContextTex(knownScale, 'factor')}\\cdot ${valueInContextTex(sourceValue, 'factor')}=${rootValue(measured.claim.value).tex}`,
      ...(lowerRows.length ? [lowerRows.join(',\\quad ')] : []),
    ],
    triangles: [bases.source],
  };
}
