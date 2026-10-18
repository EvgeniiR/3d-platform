/** Goal-relevant triangular carriers follow incidence and convexity, independently of template catalogues. */
import { tr } from '../i18n/messages';
import { planeFromPoints } from '../geometry/section';
import { vCross, vEq, vIsZero } from '../math/vec3';
import { nameLabel } from './helpers';
import { inPlane, joinNames, membership, pointKey } from './traceFaces';
import type { Face, FaceEdge, Introduced, Membership, TraceCarrierGeneration, TraceContext } from './traceTypes';
import type { Pt, SolveInput } from './types';

const TRACE_AUXILIARY_CARRIERS = 16;

/** An authored division certifies its entire parent line, including nested divisions. */
function onSourceLine(
  input: SolveInput,
  point: string,
  ends: readonly string[],
  seen = new Set<string>(),
  memo = new Map<string, boolean>(),
): boolean {
  if (ends.includes(point)) return true;
  if (seen.has(point)) return false;
  const cached = memo.get(point);
  if (cached !== undefined) return cached;
  const def = input.scene?.points.find((candidate) => candidate.id === point)?.def;
  if (
    !def ||
    !['midpoint', 'ratio', 'on-line'].includes(def.kind) ||
    !('a' in def) ||
    !('b' in def) ||
    typeof def.a !== 'string' ||
    typeof def.b !== 'string'
  )
    return false;
  const next = new Set([...seen, point]);
  const result = onSourceLine(input, def.a, ends, next, memo) && onSourceLine(input, def.b, ends, next, memo);
  memo.set(point, result);
  return result;
}

export function auxiliaryCarrierMembership(input: SolveInput, face: Face, intro: Introduced): Membership | null {
  const where = membership(face, intro.at);
  if (!where || where.kind === 'face') return null;
  const source = intro.given?.point;
  if (!source) return null;
  if (where.kind === 'vertex') return face.refs.some((point) => point.id === source.id) ? where : null;
  const ends = [where.edge.from, where.edge.to].map((at) => face.refs.find((point) => vEq(point.position, at))?.id);
  return ends.every((id) => id !== undefined) && onSourceLine(input, source.id, ends as string[]) ? where : null;
}

/** Each side is a section boundary segment on a native face; its closed cycle is the whole convex section. */
export function traceAuxiliaryCarriers(
  input: SolveInput,
  ctx: TraceContext,
  limit = TRACE_AUXILIARY_CARRIERS,
): { carriers: Face[]; generation: TraceCarrierGeneration } {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('Invalid auxiliary carrier limit');
  const result: Face[] = [];
  let candidatesExamined = 0;
  const finish = (capHit: boolean) => ({
    carriers: result,
    generation: Object.freeze({ candidatesExamined, produced: result.length, limit, capHit }),
  });
  const native = [
    ...new Map(
      ctx.read.faces
        .flatMap((face) => face.vertices)
        .map((at) => {
          const point = ctx.known.find((point) => vEq(point.position, at))!;
          return [point.id, point] as const;
        }),
    ).values(),
  ];
  const points: Pt[] = native
    .filter((point) => ctx.vertexKeys.has(pointKey(point.position)))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // The execution limit bounds retained carriers, not the mathematical definition of a carrier.
  if (limit === 0) return finish(points.length >= 3);
  const supportsGiven = ctx.givenIntro.map((intro) => {
    const point = intro.given!.point;
    if (points.some((native) => native.id === point.id)) return [[point.id]];
    const lines: string[][] = [];
    for (let i = 0; i < points.length; i++)
      for (let j = i + 1; j < points.length; j++) {
        const ends = [points[i].id, points[j].id];
        if (onSourceLine(input, point.id, ends)) lines.push(ends);
      }
    return lines;
  });
  const premiseSupports = ctx.premises.flatMap((line) => {
    const ends = [line.from, line.to].map((at) => points.find((point) => vEq(point.position, at))?.id);
    return ends.every((id) => id !== undefined) ? [ends as string[]] : [];
  });
  const onFace = (a: Pt, b: Pt) =>
    ctx.read.faces.find((face) => [a, b].every((point) => face.vertices.some((at) => vEq(at, point.position))));
  const samePlane = (face: Face, candidate: Face) => candidate.vertices.every((point) => inPlane(face, point));
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++)
      for (let k = j + 1; k < points.length; k++) {
        if (result.length >= limit) return finish(true);
        candidatesExamined++;
        const refs = [points[i], points[j], points[k]],
          vertices = refs.map((point) => point.position);
        const ids = new Set(refs.map((point) => point.id));
        const initial = supportsGiven.filter((supports) => supports.some((line) => line.every((id) => ids.has(id)))).length;
        const containsPremise = premiseSupports.some((line) => line.every((id) => ids.has(id)));
        if (initial < 2 && !(initial && containsPremise)) continue;
        if (ctx.read.faces.some((face) => refs.every((point) => face.vertices.some((at) => vEq(at, point.position))))) continue;
        const supports = refs.map((point, index) => onFace(point, refs[(index + 1) % refs.length]));
        if (supports.some((face) => !face)) continue;
        const plane = planeFromPoints(...(vertices as [(typeof vertices)[number], (typeof vertices)[number], (typeof vertices)[number]]));
        if (!plane || vIsZero(vCross(plane.normal, ctx.alpha.normal))) continue;
        const name = joinNames(refs.map((point) => nameLabel(point.name)));
        const edges: FaceEdge[] = refs.map((point, index) => {
          const other = refs[(index + 1) % refs.length];
          const key = [pointKey(point.position), pointKey(other.position)].sort().join('#');
          const native = supports[index]!.edges.find((edge) => edge.key === key);
          return native
            ? { ...native, other: -1 }
            : {
                key,
                from: point.position,
                to: other.position,
                fromName: nameLabel(point.name),
                toName: nameLabel(other.name),
                name: joinNames([nameLabel(point.name), nameLabel(other.name)]),
                diagonal: true,
                other: -1,
              };
        });
        const carrier: Face = {
          index: ctx.read.faces.length + ctx.sections.length + result.length,
          refs,
          vertices,
          plane,
          edges,
          name,
          section: {
            auxiliary: true,
            fact: `${name.tex}\\subset(${name.tex})`,
            incidence: edges.map((edge, index) => `${edge.name.tex}\\subset(${supports[index]!.name.tex})\\cap(${name.tex})`),
            reason: tr(
              'Проводим вспомогательную плоскость через три неколлинеарные вершины {{0}}. Стороны треугольника лежат на гранях многогранника. Его замкнутый контур ограничивает всё сечение выпуклого многогранника этой плоскостью.',
              [name.display],
            ),
          },
        };
        if ([...ctx.sections, ...result].some((other) => samePlane(other, carrier))) continue;
        const known = ctx.givenIntro.filter((intro) => auxiliaryCarrierMembership(input, carrier, intro));
        const premise = ctx.premises.some((line) => [line.from, line.to].every((at) => vertices.some((vertex) => vEq(at, vertex))));
        if (known.length < 2 && !(known.length && premise)) continue;
        // A boundary side already contained in alpha supplies no new incidence to the walk.
        if (edges.some((edge) => [edge.from, edge.to].every((point) => inPlane({ ...carrier, plane: ctx.alpha }, point)))) continue;
        result.push(carrier);
      }
  return finish(false);
}
