import type { StatementReference } from '../app/document';
import { definitionRefs } from '../model/definitions';
import { topologyEdgeKeys } from '../model/figure';
import { canonicalEdgeKey } from '../model/sceneObjects';
import { resolvedPolyhedraOf } from '../model/polyhedra';
import { faceRefsForDisplay } from '../model/sceneNames';
import { resolveScene } from '../model/resolveScene';
import type { Scene, ScenePoint } from '../model/types';
import { samePlaneRef } from '../model/planeRef';
import { sceneRoundSectionLocation } from '../model/roundSectionPremises';
import { tryParseExact } from '../math/parse';
import { radEq, radSign } from '../math/rad';
import { vCross, vDot, vSub } from '../math/vec3';
import { radToPlain } from '../math/format';
import type { MeasureScale } from '../math/dimension';
import { isPlaneSlotValue, taskTarget, type SlotValue, type TaskKind } from '../solve/types';
import { statedFigureNoun, statedQuantity, statementList, statementSentence, type StatementChunk } from './statementProse';

type Definition = ScenePoint['def'];
type DefinedPoint<K extends Definition['kind']> = ScenePoint & { def: Extract<Definition, { kind: K }> };
type DefinitionReference = Extract<StatementReference, { kind: 'point' }>;

function definedBy<K extends Definition['kind']>(points: readonly ScenePoint[], kind: K): points is readonly DefinedPoint<K>[] {
  return points.every((point) => point.def.kind === kind);
}

function pointWording(pointId: string, wording: 'coordinates' | 'name' | 'round-measure' | 'offset-length'): DefinitionReference {
  return { kind: 'point', pointId, definition: true, wording };
}

function pointName(pointId: string): StatementReference {
  return { kind: 'point', pointId };
}

interface PremiseContext {
  scene: Scene;
  kind: TaskKind;
  slots: Readonly<Record<string, SlotValue>>;
  faces(): readonly (readonly string[])[];
  valid(ref: DefinitionReference): boolean;
}

function names(points: readonly ScenePoint[], wording: 'name' | 'coordinates' = 'name'): StatementChunk[] {
  return statementList(points.map(({ id }) => pointWording(id, wording)));
}

function listCoversBody(points: readonly ScenePoint[], ctx: PremiseContext): boolean {
  const body = ctx.scene.polyhedra.find(({ id }) => id === taskTarget(ctx.kind, ctx.slots));
  const refs = new Set(points.map(({ id }) => id));
  return body !== undefined && body.refs.length === refs.size && body.refs.every((id) => refs.has(id));
}

function coordinateGroup(points: readonly ScenePoint[]): StatementChunk[] | null {
  if (!definedBy(points, 'coords')) return null;
  return statementSentence(
    points.length === 1 ? 'В прямоугольной системе координат дана точка {{0}}. ' : 'В прямоугольной системе координат даны точки {{0}}. ',
    [names(points, 'coordinates')],
  );
}

function midpointGroup(points: readonly DefinedPoint<'midpoint'>[], ctx: PremiseContext): StatementChunk[] {
  const keys = new Set(points.map(({ def }) => canonicalEdgeKey(def.a, def.b)));
  const faces = ctx.faces().map((ids) => ({ ids }));
  const hullEdges = topologyEdgeKeys(faces);
  const allEdges = [...keys].every((key) => hullEdges.has(key));
  if (allEdges && keys.size === hullEdges.size && points.length === keys.size && listCoversBody(points, ctx)) {
    return statementSentence('Точки {{0}} — середины всех рёбер {{1}}. ', [names(points), statedFigureNoun(ctx.scene)]);
  }
  const lines = statementList(points.map(({ def }) => ({ kind: 'line', a: def.a, b: def.b })));
  return statementSentence(
    allEdges ? 'Точки {{0}} — середины рёбер {{1}} соответственно. ' : 'Точки {{0}} — середины отрезков {{1}} соответственно. ',
    [names(points), lines],
  );
}

function faceCentreGroup(points: readonly DefinedPoint<'face-center'>[], ctx: PremiseContext): StatementChunk[] | null {
  const first = points[0].def.definition;
  if (points.some(({ def }) => def.definition !== first)) return null;
  const uniqueFaces = new Set(points.map(({ def }) => [...def.refs].sort().join('\u0000')));
  if (
    first !== 'triangle-medians' &&
    uniqueFaces.size === ctx.faces().length &&
    uniqueFaces.size === points.length &&
    listCoversBody(points, ctx)
  ) {
    return statementSentence('Точки {{0}} — центры всех граней {{1}}. ', [names(points), statedFigureNoun(ctx.scene)]);
  }
  const faces = statementList(points.map(({ def }) => ({ kind: 'face', refs: faceRefsForDisplay(ctx.scene, def.refs) })));
  return statementSentence(
    first === 'triangle-medians'
      ? 'Точки {{0}} — точки пересечения медиан граней {{1}} соответственно. '
      : 'Точки {{0}} — центры граней {{1}} соответственно. ',
    [names(points), faces],
  );
}

function sameOffset(
  first: Extract<Definition, { kind: 'normal-offset' }>,
  second: Extract<Definition, { kind: 'normal-offset' }>,
): boolean {
  if (first.toward !== second.toward || first.opposite || second.opposite || !samePlaneRef(first, second)) return false;
  if (first.length.kind !== 'expr' || second.length.kind !== 'expr') return false;
  const a = tryParseExact(first.length.value);
  const b = tryParseExact(second.length.value);
  return a.ok && b.ok && radEq(a.value, b.value);
}

const RIGHT_PRISM_KINDS = new Set(['cube', 'regular-prism', 'rectangular-parallelepiped', 'right-parallelepiped', 'right-prism']);

function rightPrismBases(points: readonly DefinedPoint<'normal-offset'>[], ctx: Pick<PremiseContext, 'scene' | 'kind' | 'slots'>) {
  const id = taskTarget(ctx.kind, ctx.slots);
  const target = ctx.scene.polyhedra.find((polyhedron) => polyhedron.id === id);
  if (!target) return null;
  const prism = resolvedPolyhedraOf(ctx.scene).find((polyhedron) => polyhedron.id === id);
  if (!prism?.kind || !RIGHT_PRISM_KINDS.has(prism.kind.code) || prism.kind.vertices !== 2 * points.length) return null;
  const lift = new Map(points.map(({ id, def }) => [def.point, id]));
  const upper = new Set(lift.values());
  const lowerFace = prism.faces.find((face) => face.ids.length === lift.size && face.ids.every((id) => lift.has(id)));
  const upperFace = prism.faces.find((face) => face.ids.length === upper.size && face.ids.every((id) => upper.has(id)));
  if (!lowerFace || !upperFace || lift.size !== points.length) return null;
  const toward = resolveScene(ctx.scene).byId.get(points[0].def.toward)?.position;
  if (!toward) return null;
  const [a, b, c] = lowerFace.positions;
  const normal = vCross(vSub(b, a), vSub(c, a));
  const towardSide = radSign(vDot(normal, vSub(toward, a)));
  const upperSide = radSign(vDot(normal, vSub(upperFace.positions[0], a)));
  if (towardSide === 0 || towardSide !== upperSide) return null;
  const chosen = target.refs.filter((ref) => lift.has(ref));
  const edges = topologyEdgeKeys([lowerFace]);
  const followsBoundary = chosen.every((ref, index) => edges.has(canonicalEdgeKey(ref, chosen[(index + 1) % chosen.length])));
  const base = followsBoundary ? chosen : faceRefsForDisplay(ctx.scene, lowerFace.ids);
  return base.map((ref) => [ref, lift.get(ref)!] as const);
}

function perpendicularGroup(points: readonly DefinedPoint<'normal-offset'>[], ctx: PremiseContext): StatementChunk[] | null {
  const first = points[0].def;
  if (
    first.refs.length !== 3 ||
    first.form !== undefined ||
    first.length.kind !== 'expr' ||
    !points.every(({ def }) => sameOffset(first, def))
  )
    return null;
  const bases = rightPrismBases(points, ctx);
  if (!bases) return null;
  return statementSentence(
    'На основании {{0}} построена прямая призма высотой {{1}}. Вершины второго основания — {{3}} соответственно. Оно лежит по ту же сторону от плоскости первого основания, что и точка {{2}}. ',
    [
      bases.map(([bottom]) => pointName(bottom)),
      pointWording(points[0].id, 'offset-length'),
      pointName(first.toward),
      statementList(bases.map(([, top]) => pointWording(top, 'name'))),
    ],
  );
}

type TaskContext = Pick<PremiseContext, 'scene' | 'kind' | 'slots'>;

function roundSection(ctx: TaskContext) {
  if (ctx.kind !== 'section') return null;
  const plane = ctx.slots.plane;
  const target = taskTarget(ctx.kind, ctx.slots);
  if (!target || !plane || isPlaneSlotValue(plane) || plane.length !== 3) return null;
  const body = ctx.scene.bodies.find(({ id }) => id === target);
  const location = body ? sceneRoundSectionLocation(ctx.scene, target, plane) : null;
  return body && location ? { body, location, plane } : null;
}

export function roundGroupMeasure(pointId: string, ctx: TaskContext): string | null {
  const found = roundSection(ctx);
  if (!found || !found.plane.includes(pointId)) return null;
  const { location } = found;
  return location.kind === 'latitude' || location.kind === 'level' ? radToPlain(location.value) : null;
}

export function prismGroupHeight(point: ScenePoint, ctx: TaskContext, scale: MeasureScale): string | null {
  if (point.def.kind !== 'normal-offset') return null;
  const definition = point.def;
  const length = definition.length;
  if (length.kind !== 'expr') return null;
  const target = ctx.scene.polyhedra.find(({ id }) => id === taskTarget(ctx.kind, ctx.slots));
  if (!target?.refs.includes(point.id)) return null;
  const members = ctx.scene.points.filter(
    (candidate): candidate is DefinedPoint<'normal-offset'> =>
      candidate.def.kind === 'normal-offset' && target.refs.includes(candidate.id) && sameOffset(definition, candidate.def),
  );
  return rightPrismBases(members, ctx) ? statedQuantity(length.value, 1, scale) : null;
}

function roundSectionGroup(points: readonly ScenePoint[], ctx: PremiseContext): StatementChunk[] | null {
  if (points.length !== 3) return null;
  const found = roundSection(ctx);
  if (!found || !points.every(({ id }) => found.plane.includes(id))) return null;
  const { body, location } = found;
  const measure = pointWording(points[0].id, 'round-measure');
  if (location.kind === 'latitude' && body.kind === 'sphere') {
    return statementSentence(
      'Точки {{0}} попарно различны и лежат на сфере на широте {{1}}° относительно горизонтальной плоскости через центр. ',
      [names(points), measure],
    );
  }
  if (location.kind !== 'level' || (body.kind !== 'cone' && body.kind !== 'cylinder')) return null;
  return statementSentence(
    body.kind === 'cone'
      ? 'Точки {{0}} лежат на трёх различных образующих конуса. Для каждой точки доля высоты от основания равна {{1}}. '
      : 'Точки {{0}} лежат на трёх различных образующих цилиндра. Для каждой точки доля высоты от нижнего основания равна {{1}}. ',
    [names(points), measure],
  );
}

function group(points: readonly ScenePoint[], ctx: PremiseContext): StatementChunk[] | null {
  if (points.length < 2) return null;
  if (definedBy(points, 'midpoint')) return midpointGroup(points, ctx);
  if (definedBy(points, 'face-center')) return faceCentreGroup(points, ctx);
  if (definedBy(points, 'normal-offset')) return perpendicularGroup(points, ctx);
  return roundSectionGroup(points, ctx);
}

/** Groups only consecutive, independently stated premises. Their dependencies stay before them. */
export function groupedPremises(references: readonly StatementReference[], ctx: PremiseContext): StatementChunk[] {
  const points = new Map(ctx.scene.points.map((point) => [point.id, point]));
  const byReference = (ref: StatementReference | undefined) =>
    ref?.kind === 'point' && ref.definition ? points.get(ref.pointId) : undefined;
  const chunks: StatementChunk[] = [];
  for (let start = 0; start < references.length;) {
    const point = byReference(references[start]);
    if (!point) {
      chunks.push(references[start], '. ');
      start++;
      continue;
    }
    const matches = [point];
    let end = start + 1;
    for (; end < references.length; end++) {
      const next = byReference(references[end]);
      if (!next || next.def.kind !== point.def.kind || definitionRefs(next.def).some((id) => matches.some((match) => match.id === id)))
        break;
      matches.push(next);
    }
    const grouped = coordinateGroup(matches) ?? group(matches, ctx);
    const run = references.slice(start, end);
    chunks.push(
      ...(grouped && run.every((ref) => ctx.valid(ref as DefinitionReference)) ? grouped : run.flatMap((reference) => [reference, '. '])),
    );
    start = end;
  }
  return chunks;
}
