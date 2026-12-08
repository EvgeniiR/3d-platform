/** Close a lateral trace before using the base projection or reflecting the two legs. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radAdd, radCmp, radDiv, radEq, radFromInt, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { presentationView } from '../planning/techniques/presentationView';
import { pyramidTrapezoidTraceReading } from '../templates/pyramidTrapezoidTraceReading';
import { sameLine } from '../rules/pilotIncidence';
import { sectionKindLabel } from './schoolProofNames';
import type { SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { Application, Claim, LineRef, ReplayedProof, RuleBinding, Square, Triple } from './types';

type RecordWithBinding = { readonly binding: RuleBinding };
type Port<T> = { readonly owner: T; readonly claim: Claim };
type Parents<T> = (record: T) => readonly Port<T>[];
type Names = {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  polygon(ids: readonly string[]): string;
};

const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const samePoints = (first: readonly string[], second: readonly string[]) =>
  first.length === second.length && first.every((point) => second.includes(point));

function division(claim: Claim | undefined, point: string, from: string, to: string): Rad | undefined {
  if (claim?.kind !== 'division' || claim.point !== point || !sameLine([claim.a, claim.b], [from, to])) return;
  return claim.a === from ? claim.t : radSub(RAD_ONE, claim.t);
}

function lengthSquared<T>(ports: readonly Port<T>[], segment: LineRef) {
  for (const { owner, claim } of ports)
    if (claim.kind === 'length-sq' && sameLine(claim.segment, segment) && radSign(claim.value) > 0) return { owner, value: claim.value };
}

function pyramidTrace<T extends RecordWithBinding>(root: T, parents: Parents<T>) {
  if (root.binding.kind !== 'section.area-goal' && root.binding.kind !== 'section.kind-goal') return;
  const boundary = parents(root).find(({ claim }) => claim.kind === 'section-boundary')?.owner;
  if (boundary?.binding.kind !== 'section.boundary' || boundary.binding.cycle.length !== 4) return;
  const { cycle, faces, plane } = boundary.binding;
  const ports = parents(boundary);
  const membership = ports.find(({ owner }) => owner.binding.kind === 'section.parallel-membership')?.owner;
  if (membership?.binding.kind !== 'section.parallel-membership' || membership.binding.plane !== plane) return;
  const { direction, through: k, point: p } = membership.binding;
  const transfer = parents(membership).find(({ owner }) => owner.binding.kind === 'section.direction-transfer')?.owner;
  if (
    transfer?.binding.kind !== 'section.direction-transfer' ||
    transfer.binding.plane !== plane ||
    !sameLine(transfer.binding.line, direction)
  )
    return;
  const draw = ports.find(({ owner }) => owner.binding.kind === 'construction.parallel-intersection' && owner.binding.point === p)?.owner;
  if (
    draw?.binding.kind !== 'construction.parallel-intersection' ||
    draw.binding.through !== k ||
    !sameLine(draw.binding.direction, direction)
  )
    return;
  const { carrier } = draw.binding;
  const d = direction.find((point) => carrier.includes(point));
  const c = direction.find((point) => point !== d);
  const s = carrier.find((point) => !direction.includes(point));
  if (!d || !c || !s || !faces.some((face) => samePoints(face, [s, c, d]))) return;
  const next = (at: number) => cycle[(at + 1) % 4];
  const previous = (at: number) => cycle[(at + 3) % 4];
  const position = cycle.indexOf(k);
  if (position < 0 || (next(position) !== p && previous(position) !== p)) return;
  const b = next(position) === p ? previous(position) : next(position);
  const a = cycle.find((point) => ![b, k, p].includes(point))!;
  const base: Square = [a, b, c, d];
  const contour: Square = [a, b, k, p];
  if (!sameLine(transfer.binding.reference, [a, b]) || !faces.some((face) => samePoints(face, base))) return;

  const share = ports.map(({ claim }) => division(claim, k, s, c)).find((t) => t !== undefined);
  const place = ports.find(({ owner, claim }) => {
    if (owner.binding.kind !== 'section.thales' || owner.binding.apex !== s) return false;
    const other = division(claim, p, s, d);
    return other && share && radEq(other, share) && sameLine(owner.binding.first, [c, d]) && sameLine(owner.binding.second, [k, p]);
  });
  if (!share || radSign(share) <= 0 || radCmp(share, RAD_ONE) >= 0 || !place) return;
  return { boundary, transfer, draw, a, b, c, d, k, p, s, base, contour, share };
}

function symmetry<T extends RecordWithBinding>(root: T, trace: NonNullable<ReturnType<typeof pyramidTrace<T>>>, parents: Parents<T>) {
  if (root.binding.kind !== 'section.kind-goal' || root.binding.value !== 'isosceles-trapezoid') return;
  const { s, a, b, c, d, p, k, base } = trace;
  const regular = parents(trace.transfer).find(({ owner }) => owner.binding.kind === 'regular.parallel-chords')?.owner;
  if (
    !regular ||
    !parents(regular).some(
      ({ owner, claim }) =>
        owner.binding.kind === 'definition.regular-base' && claim.kind === 'regular-polygon' && samePoints(claim.cycle, base),
    )
  )
    return;
  const shape = parents(root).find(({ claim }) => claim.kind === 'shape' && claim.property === 'isosceles-trapezoid')?.owner;
  const comparison = shape && parents(shape).find(({ owner }) => owner.binding.kind === 'section.congruent-cevians')?.owner;
  if (comparison?.binding.kind !== 'section.congruent-cevians' || comparison.binding.source !== 'regular-pyramid') return;
  const { first, second, firstTriangle, secondTriangle } = comparison.binding;
  const matching = (point: string, triangle: Triple) =>
    (point === p && samePoints(triangle, [s, d, a])) || (point === k && samePoints(triangle, [s, c, b]));
  if (first === second || !matching(first, firstTriangle) || !matching(second, secondTriangle)) return;
  return shape;
}

function projectedHeight<T extends RecordWithBinding>(
  root: T,
  trace: NonNullable<ReturnType<typeof pyramidTrace<T>>>,
  parents: Parents<T>,
) {
  if (root.binding.kind !== 'section.area-goal') return;
  const { s, base, share } = trace;
  const areaPort = parents(root).find(({ claim }) => claim.kind === 'polygon-area-sq');
  const area = areaPort?.owner;
  if (areaPort?.claim.kind !== 'polygon-area-sq' || area?.binding.kind !== 'section.area-parallel-bases') return;
  // Both endpoints of the upper base have the same checked share on their lateral edges.
  const frame =
    area.binding.vertex === trace.k
      ? { a: trace.a, b: trace.b, c: trace.c, d: trace.d, k: trace.k, p: trace.p }
      : area.binding.vertex === trace.p
        ? { a: trace.b, b: trace.a, c: trace.d, d: trace.c, k: trace.p, p: trace.k }
        : undefined;
  if (!frame) return;
  const { a, b, c, k, p } = frame;
  const h = area.binding.foot;
  if (!area.binding.bases.some((line) => sameLine(line, [a, b])) || !area.binding.bases.some((line) => sameLine(line, [k, p]))) return;
  const areaPorts = parents(area);
  const bottom = lengthSquared(areaPorts, [a, b]);
  const top = lengthSquared(areaPorts, [k, p]);
  const height = lengthSquared(areaPorts, [k, h]);
  const three = areaPorts.find(({ owner }) => owner.binding.kind === 'perpendicular.three')?.owner;
  const draw = areaPorts.find(
    ({ owner }) => owner.binding.kind === 'construction.parallel-intersection' && owner.binding.point === h,
  )?.owner;
  if (
    !bottom ||
    !top ||
    !height ||
    !radEq(top.value, radMul(bottom.value, radSquare(share))) ||
    three?.binding.kind !== 'perpendicular.three' ||
    three.binding.point !== k ||
    three.binding.foot !== h ||
    !sameLine(three.binding.line, [a, b]) ||
    draw?.binding.kind !== 'construction.parallel-intersection' ||
    !sameLine(draw.binding.carrier, [a, b]) ||
    !sameLine(draw.binding.direction, [b, c])
  )
    return;
  const t = three.binding.projection;
  if (draw.binding.through !== t || height.owner.binding.kind !== 'metric.pythagoras' || height.owner.binding.at !== t) return;
  const rise = lengthSquared(parents(height.owner), [k, t]);
  const run = lengthSquared(parents(height.owner), [t, h]);
  if (rise?.owner.binding.kind !== 'similarity.parallel-division' || run?.owner.binding.kind !== 'section.scale-length') return;
  const similar = rise.owner.binding;
  const o = similar.second;
  if (
    similar.vertex !== c ||
    similar.first !== s ||
    similar.point !== k ||
    similar.image !== t ||
    !sameLine(run.owner.binding.second, [b, c])
  )
    return;

  const runPorts = parents(run.owner);
  const side = lengthSquared(runPorts, [b, c]);
  const thales = runPorts.find(({ owner }) => owner.binding.kind === 'section.thales')?.owner;
  const diagonal = thales && parents(thales).find(({ claim }) => division(claim, t, a, c) !== undefined);
  const position = division(diagonal?.claim, t, a, c);
  const diagonalShare = radMul(HALF, radAdd(RAD_ONE, share));
  if (
    !side ||
    diagonal?.owner.binding.kind !== 'section.division-solve' ||
    !position ||
    !radEq(position, diagonalShare) ||
    !radEq(run.value, radMul(side.value, radSquare(diagonalShare)))
  )
    return;

  const risePorts = parents(rise.owner);
  const so = lengthSquared(risePorts, [s, o]);
  const projection = risePorts.find(({ owner }) => owner.binding.kind === 'projection.division')?.owner;
  if (
    !so ||
    !radEq(rise.value, radMul(so.value, radSquare(radSub(RAD_ONE, share)))) ||
    projection?.binding.kind !== 'projection.division' ||
    projection.binding.point !== k ||
    projection.binding.foot !== t ||
    projection.binding.plane !== three.binding.plane ||
    !sameLine([projection.binding.a, projection.binding.b], [s, c])
  )
    return;
  const feet = parents(projection);
  const apexFoot = feet.find(({ claim }) => claim.kind === 'foot-plane' && claim.point === s && claim.foot === o)?.owner;
  const cornerFoot = feet.find(({ claim }) => claim.kind === 'foot-plane' && claim.point === k && claim.foot === t)?.owner;
  const centre = parents(so.owner).find(({ owner }) => owner.binding.kind === 'square.centre')?.owner;
  if (
    !apexFoot ||
    !cornerFoot ||
    centre?.binding.kind !== 'square.centre' ||
    centre.binding.centre !== o ||
    !samePoints(centre.binding.square, base)
  )
    return;
  if (
    !parents(centre).some(({ claim }) => {
      const middle = division(claim, o, a, c);
      return middle && radEq(middle, HALF);
    })
  )
    return;
  return {
    frame,
    area,
    squaredArea: areaPort.claim.value,
    apexFoot,
    cornerFoot,
    so,
    projection,
    diagonal: diagonal.owner,
    diagonalShare,
    o,
    t,
    h,
    draw,
    three,
    height,
    rise,
    run,
    side,
    top,
    bottom,
  };
}

function replayedPyramidTrapezoid(proof: ReplayedProof) {
  const view = presentationView(proof);
  const parents: Parents<Application> = (app) =>
    app.premises.map(({ app, output }) => {
      const owner = view.archive.get(app)!;
      return { owner, claim: owner.outputs[output] };
    });
  const trace = pyramidTrace(view.root, parents);
  if (!trace) return;
  return { view, parents, trace, height: projectedHeight(view.root, trace, parents) };
}

/** The short base is one substitution in the final area expression. */
export function pyramidTrapezoidAreaSubstitution(proof: ReplayedProof) {
  const top = replayedPyramidTrapezoid(proof)?.height?.top.owner;
  if (top?.binding.kind === 'section.scale-length') return top.id;
}

export function pyramidTrapezoidGroups(proof: ReplayedProof) {
  const roles = replayedPyramidTrapezoid(proof);
  if (!roles) return;
  const { view, parents, trace, height } = roles;
  const groups = height
    ? view.stages([trace.boundary], [height.apexFoot, height.so.owner], [height.diagonal], [height.three, height.height.owner], [view.root])
    : symmetry(view.root, trace, parents) && view.stages([trace.boundary], [view.root]);
  if (groups && groups.every((group) => view.introductions(group) <= 1)) return groups;
}

export function pyramidTrapezoidReading(
  node: SemanticExplanationNode,
  inferences: ReadonlyMap<string, SemanticInference>,
  root: SemanticInference | undefined,
  names: Names,
) {
  if (!root) return;
  const parents: Parents<SemanticInference> = (app) =>
    app.premises.flatMap(({ claim, evidence }) => {
      const owner = inferences.get(evidence.app);
      return owner ? [{ owner, claim }] : [];
    });
  const trace = pyramidTrace(root, parents);
  if (!trace) return;
  const height = projectedHeight(root, trace, parents);
  const shape = symmetry(root, trace, parents);
  if (!height && !shape) return;
  const { s, base, contour, share, boundary, draw } = trace;
  const { plain, polygon, line } = names;
  const owns = (app: SemanticInference) => node.owners.includes(app.owner);
  const label = (point: string) => ({ display: plain([point]), tex: polygon([point]) });
  if (owns(boundary) && owns(draw) && !owns(root)) {
    const { a, b, c, d, k, p } = trace;
    return pyramidTrapezoidTraceReading([label(a), label(b), label(k), label(p)], [label(s), label(c), label(d)], share);
  }

  const fraction = (numerator: LineRef, denominator: LineRef) => `\\dfrac{${line(numerator)}}{${line(denominator)}}`;
  if (shape && owns(shape) && owns(root) && !owns(boundary)) {
    const { a, b, c, d, k, p } = trace;
    const fromApex = fraction([s, k], [s, c]);
    return {
      title: tr('вид сечения {{0}}', [plain(contour)]),
      note: tr(
        'Плоскость симметрии через {{0}} и середины сторон {{1}} и {{2}} переставляет концы этих сторон. Равные доли на боковых рёбрах означают, что {{3}} и {{4}} тоже переходят друг в друга. Поэтому боковые стороны трапеции равны.',
        [plain([s]), plain([a, b]), plain([c, d]), plain([p]), plain([k])],
      ),
      lines: [
        `${line([a, b])}=${line([c, d])},\\quad ${fraction([k, p], [a, b])}=${fromApex}=${radToTex(share)}<1`,
        `${line([a, p])}=${line([b, k])}`,
        `${polygon(contour)}\\text{ — ${sectionKindLabel('isosceles-trapezoid')}}`,
      ],
    };
  }
  if (!height) return;
  const { o, t, h, so, diagonalShare, frame } = height;
  const { a, b, c, d, k, p } = frame;
  const basePlane = `(${polygon(base)})`;
  const length = (value: Rad) => rootValue(value).tex;
  if (owns(height.apexFoot) && owns(so.owner) && !owns(height.projection))
    return {
      title: tr('Центр основания {{0}}', [plain([o])]),
      note: tr('Точка {{0}} — центр квадратного основания. Высота правильной пирамиды проходит через этот центр.', [plain([o])]),
      lines: [
        `${polygon([o])}=${line([a, c])}\\cap ${line([b, d])},\\quad ${line([a, o])}=${line([o, c])}`,
        `${line([s, o])}\\perp ${basePlane},\\quad ${line([s, o])}=${length(so.value)}`,
      ],
    };
  if (owns(height.diagonal) && owns(height.projection) && owns(height.cornerFoot) && !owns(height.draw))
    return {
      title: tr('Проекция точки {{0}} на основание', [plain([k])]),
      note: tr(
        'Пусть {{0}} — проекция {{1}} на основание. Проекция переводит отрезок {{2}} в {{3}} и сохраняет долю, поэтому {{0}} лежит между {{4}} и {{5}}.',
        [plain([t]), plain([k]), plain([s, c]), plain([o, c]), plain([o]), plain([c])],
      ),
      lines: [
        `${line([k, t])}\\perp ${basePlane},\\quad ${fraction([o, t], [o, c])}=${fraction([s, k], [s, c])}=${radToTex(share)}`,
        `${fraction([a, t], [a, c])}=${fraction([a, o], [a, c])}+${fraction([o, t], [o, c])}\\cdot ${fraction([o, c], [a, c])}`,
        `${fraction([a, t], [a, c])}=\\tfrac12+${valueInContextTex(share, 'factor')}\\cdot\\tfrac12=${radToTex(diagonalShare)}`,
      ],
    };
  if (owns(height.three) && owns(height.height.owner) && owns(height.draw) && !owns(root))
    return {
      title: tr('Высота трапеции'),
      note: tr(
        'Через {{0}} проводим {{1}} параллельно {{2}} до пересечения с прямой {{3}} в точке {{4}}. Так как {{2}} перпендикулярна {{3}}, по теореме о трёх перпендикулярах {{5}} — высота трапеции. Треугольники {{6}} и {{7}}, а также {{8}} и {{9}} подобны.',
        [
          plain([t]),
          plain([t, h]),
          plain([b, c]),
          plain([a, b]),
          plain([h]),
          plain([k, h]),
          plain([c, k, t]),
          plain([c, s, o]),
          plain([a, t, h]),
          plain([a, c, b]),
        ],
      ),
      lines: [
        `${polygon([h])}\\in\\overleftrightarrow{${line([a, b])}},\\quad ${line([t, h])}\\parallel ${line([b, c])},\\quad ${line([t, h])}\\perp ${line([a, b])}`,
        `${line([k, h])}\\perp ${line([a, b])},\\quad ${line([k, t])}\\perp ${line([t, h])}`,
        `${line([k, t])}=(1-${radToTex(share)})\\cdot ${line([s, o])}=${length(height.rise.value)}`,
        `${line([t, h])}=${radToTex(diagonalShare)}\\cdot ${line([b, c])}=${length(height.run.value)}`,
        `${line([k, h])}=\\sqrt{${line([k, t])}^{2}+${line([t, h])}^{2}}=\\sqrt{${radToTex(height.rise.value)}+${radToTex(height.run.value)}}=${length(height.height.value)}`,
      ],
      triangles: [[k, t, h]] satisfies readonly Triple[],
    };
  if (owns(root) && owns(height.area) && !owns(height.three))
    return {
      title: tr('Площадь трапеции'),
      note: tr('Умножаем полусумму оснований на высоту трапеции.'),
      lines: [
        `${line([k, p])}=${radToTex(share)}\\cdot ${line([c, d])}=${length(height.top.value)},\\quad ${line([a, b])}=${length(height.bottom.value)}`,
        `S_{${polygon(contour)}}=\\dfrac{${line([a, b])}+${line([k, p])}}2\\cdot ${line([k, h])}`,
        `S_{${polygon(contour)}}=\\dfrac{${length(height.bottom.value)}+${length(height.top.value)}}2\\cdot ${valueInContextTex(rootValue(height.height.value), 'factor')}=${length(height.squaredArea)}`,
      ],
    };
}
