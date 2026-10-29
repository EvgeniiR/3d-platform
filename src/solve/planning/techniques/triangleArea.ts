/** Open triangle-area schemes. Exact structural roles propose witnesses; all ordered hypotheses remain goals. */
import { vCross, vIsZero, vDot, vLenSq, vSub } from '../../../math/vec3';
import { RAD_ONE, radEq, radIsZero, radSub } from '../../../math/rad';
import { normalWitnesses } from './normalWitnesses';
import { parseExact } from '../../../math/parse';
import { definitionParents } from '../../claim/truth';
import { canonicalLine, compare } from '../../claim/identity';
import type { BackwardObligation, ClaimPattern, LineRef, PointId, Square, Triple } from '../../claim/types';
import type { StructuralIndex } from '../structure/types';
import { techniqueObjects } from './objects';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole, type TechniqueProposal } from './types';
const metricLine = (...ends: [string, string]) => canonicalLine(ends);
const HALF = parseExact('1/2');
type How = 'right' | 'equilateral' | 'median' | 'altitude' | 'slant';
export interface TriangleRole extends TechniqueRole {
  readonly how: How;
  readonly vertex: PointId;
  readonly side: LineRef;
  readonly foot: PointId | null;
  readonly below: PointId | null;
}
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: metricLine(a, b) });
const orthogonal = (first: LineRef, second: LineRef): ClaimPattern => ({
  kind: 'orthogonal-directions',
  first: metricLine(...first),
  second: metricLine(...second),
});
const on = (point: string, line: LineRef): ClaimPattern => ({ kind: 'on-line', point, line });
const row = (
  target: ClaimPattern,
  binding: BackwardObligation['binding'],
  premises: readonly ClaimPattern[],
): TechniqueProposal['rows'][number] => ({ target, obligation: { binding, premises, conditions: [] } });
function* triangleRoles(triangle: Triple, index: StructuralIndex): Iterable<TriangleRole> {
  const at = (id: PointId) => index.position(id);
  if (triangle.some((id) => !at(id))) return;
  const virtual = (id: PointId | null) => (id && index.virtual.has(id) ? 1 : 0);
  const sides = triangle.map((vertex) => ({ vertex, side: metricLine(...(triangle.filter((p) => p !== vertex) as [string, string])) }));
  let right = false;
  for (const { vertex, side } of sides) {
    const [a, b] = side.map((id) => at(id)!);
    if (radIsZero(vDot(vSub(a, at(vertex)!), vSub(b, at(vertex)!)))) {
      right = true;
      yield { how: 'right', key: techniqueRoleKey('right', vertex), constructions: 0, vertex, side, foot: null, below: null };
    }
  }
  const length = (a: PointId, b: PointId) => vLenSq(vSub(at(a)!, at(b)!));
  const equilateral =
    radEq(length(triangle[0], triangle[1]), length(triangle[1], triangle[2])) &&
    radEq(length(triangle[1], triangle[2]), length(triangle[0], triangle[2]));
  if (equilateral)
    yield {
      how: 'equilateral',
      key: techniqueRoleKey('equilateral', ...triangle),
      constructions: 0,
      vertex: triangle[0],
      side: metricLine(triangle[1], triangle[2]),
      foot: null,
      below: null,
    };
  // A right or an equilateral triangle has its own argument: a height is looked for only in the rest.
  if (right || equilateral) return;
  // The median of an isosceles triangle: its foot is the midpoint of the base, built when the figure does not name it.
  for (const { vertex, side } of sides)
    if (radEq(length(vertex, side[0]), length(vertex, side[1])))
      yield {
        how: 'median',
        key: techniqueRoleKey('median', vertex),
        constructions: index.midpoint(side[0], side[1]) && !index.virtual.has(index.midpoint(side[0], side[1])!) ? 0 : 1,
        vertex,
        side,
        foot: null,
        below: null,
      };
  const altitudes: TriangleRole[] = [];
  for (const { vertex, side } of sides) {
    const foot = index.footOnLine(vertex, side);
    if (foot && foot !== vertex && !side.includes(foot))
      altitudes.push({
        how: 'altitude',
        key: techniqueRoleKey('altitude', vertex, foot),
        constructions: virtual(foot),
        vertex,
        side,
        foot,
        below: null,
      });
  }
  yield* altitudes.sort((x, y) => x.constructions - y.constructions || compare(x.key, y.key));
  const slants: TriangleRole[] = [];
  for (const { vertex, side } of sides) {
    const [a, b, v] = [...side, vertex].map((id) => at(id)!);
    for (const below of index.all) {
      const f = at(below)!;
      if (below === vertex || side.includes(below)) continue;
      // F is the foot of the vertex on the plane through the side and F: VF ⟂ FA, VF ⟂ FB, and A, B, F do not lie on a line.
      const leaning = vSub(v, f);
      if (!radIsZero(vDot(leaning, vSub(a, f))) || !radIsZero(vDot(leaning, vSub(b, f)))) continue;
      if (index.onLine(side).includes(below)) continue;
      slants.push({
        how: 'slant',
        key: techniqueRoleKey('slant', vertex, below),
        constructions: 1 + virtual(below),
        vertex,
        side,
        foot: null,
        below,
      });
    }
  }
  const ringRole = (role: TriangleRole) => {
    const at = index.structure.rings.findIndex((ring) =>
      [...role.side, role.below!].every((p) => index.pointsIn([ring.cycle[0], ring.cycle[1], ring.cycle[2]]).includes(p)),
    );
    return at < 0 ? index.structure.rings.length : at;
  };
  yield* slants.sort((x, y) => ringRole(x) - ringRole(y));
}

/** Exact construction declarations for allocating compatible area/consumer worlds; no theorem is attempted. */
export function triangleAreaConstructionContext(index: StructuralIndex, role: TriangleRole) {
  const objects = techniqueObjects(index);
  for (const point of [role.vertex, ...role.side]) objects.point(point);
  let foot: string | null = null,
    below: string | null = null;
  if (role.how === 'median') foot = objects.construct({ kind: 'midpoint', a: role.side[0], b: role.side[1] }, 'M');
  else if (role.how === 'altitude') foot = objects.point(role.foot!);
  else if (role.how === 'slant') {
    below = objects.point(role.below!);
    foot = objects.construct({ kind: 'foot-line', point: below, line: role.side }, 'H');
  }
  // The authored pyramid height is the source frame for lateral lengths, including median arguments.
  const heightFeet: string[] = [];
  for (const normal of index.structure.normals) {
    if (normal.foot !== 'centre' || !normal.line.some((point) => [role.vertex, ...role.side].includes(point))) continue;
    const centre = index.centre(normal.ring);
    if (centre) heightFeet.push(objects.point(centre));
  }
  return { objects, foot, below, heightFeet };
}

function areaTechnique(id: string, serves: (role: TriangleRole) => boolean) {
  return defineGoalTechnique<TriangleRole>({
    language: 'goal-graph',
    id,
    goals: ['triangle-area'],
    argument: 'geometry',
    *roles(goal, index) {
      if (goal.kind === 'triangle-area') for (const role of triangleRoles(goal.triangle, index)) if (serves(role)) yield role;
    },
    propose(goal, role, index, work) {
      if (goal.kind !== 'triangle-area') return null;
      const construction = triangleAreaConstructionContext(index, role);
      const objects = construction.objects;
      const triangle = goal.triangle.map((point) => objects.point(point)) as unknown as Triple;
      const {
        vertex,
        side: [a, b],
      } = role;
      const side = metricLine(a, b);
      const root: ClaimPattern = { kind: 'triangle-area-sq', triangle };
      const rows: TechniqueProposal['rows'][number][] = [];
      const normalGoals: Extract<ClaimPattern, { kind: 'line-perp-plane' }>[] = [];
      const perpendicularRows = (first: LineRef, second: LineRef) => {
        for (const [normal, inPlane] of [
          [first, second],
          [second, first],
        ] as const) {
          const [n0, n1, p0, p1] = [...normal, ...inPlane].map((id) => index.position(id)!);
          const direction = vSub(n1, n0);
          const lateralPartners = (role.how === 'right' ? [...inPlane] : [])
            .reverse()
            .flatMap((endpoint) =>
              index.structure.laterals
                .filter((line) => line.includes(endpoint))
                .flatMap((line) => line.filter((point) => !inPlane.includes(point))),
            );
          for (const point of new Set([...lateralPartners, ...index.all])) {
            if (!work.spend()) break;
            const pos = index.position(point)!;
            if (
              vIsZero(vCross(vSub(p1, p0), vSub(pos, p0))) ||
              !radIsZero(vDot(direction, vSub(p1, p0))) ||
              !radIsZero(vDot(direction, vSub(pos, p0)))
            )
              continue;
            const anchors: Triple = [inPlane[0], inPlane[1], point];
            const carrier = role.how === 'right' ? anchors : namedCarrier(index, anchors, work);
            const plane = objects.plane(carrier);
            const normalGoal = { kind: 'line-perp-plane' as const, line: normal, plane };
            normalGoals.push(normalGoal);
            rows.push(...normalWitnesses(index, objects, normal, carrier, work));
            rows.push(
              row(orthogonal(first, second), { kind: 'perpendicular.plane-direction', normal, line: inPlane, plane }, [
                normalGoal,
                { kind: 'line-in-plane', line: inPlane, plane },
              ]),
            );
            break;
          }
        }
      };
      if (role.how === 'right') perpendicularRows(metricLine(vertex, a), metricLine(vertex, b));

      if (role.how === 'right') {
        const [first, second] = triangle.filter((point) => point !== vertex);
        rows.push(
          row(root, { kind: 'area.right-triangle', triangle, rightVertex: vertex }, [
            orthogonal([vertex, first], [vertex, second]),
            length(vertex, first),
            length(vertex, second),
          ]),
        );
      } else if (role.how === 'equilateral')
        rows.push(
          row(root, { kind: 'area.equilateral', triangle }, [
            length(triangle[0], triangle[1]),
            length(triangle[1], triangle[2]),
            length(triangle[0], triangle[2]),
          ]),
        );
      else {
        let foot: string;
        if (role.how === 'median') {
          foot = construction.foot!;
          const binding = { kind: 'metric.isosceles-altitude' as const, vertex, a, b, midpoint: foot };
          const premises: ClaimPattern[] = [
            { kind: 'division', point: foot, a, b, t: HALF },
            length(vertex, a),
            length(vertex, b),
            length(a, b),
          ];
          for (const target of [orthogonal([vertex, foot], side), length(vertex, foot)]) rows.push(row(target, binding, premises));
          // This family retains the original Heron rival alongside its median scheme.
          rows.push(
            row(root, { kind: 'area.heron', triangle }, [
              length(triangle[0], triangle[1]),
              length(triangle[1], triangle[2]),
              length(triangle[0], triangle[2]),
            ]),
          );
        } else if (role.how === 'slant') {
          const below = construction.below!;
          foot = construction.foot!;
          const native = index.structure.faces.find((cycle) =>
            [a, b, below].every((p) => index.pointsIn([cycle[0], cycle[1], cycle[2]]).includes(p)),
          );
          const carrier: Triple = native ? [native[0], native[1], native[2]] : [a, b, below];
          const plane = objects.plane(carrier);
          const normal = { kind: 'line-perp-plane' as const, line: metricLine(vertex, below), plane };
          normalGoals.push(normal);
          rows.push(...normalWitnesses(index, objects, normal.line, carrier, work));
          const projection: ClaimPattern = { kind: 'foot-line', point: below, line: side, foot };
          rows.push(
            row({ kind: 'in-plane', point: foot, plane }, { kind: 'incidence.point-on-contained-line', point: foot, line: side, plane }, [
              on(foot, side),
              { kind: 'line-in-plane', line: side, plane },
            ]),
          );
          rows.push(
            row(
              orthogonal([below, vertex], [below, foot]),
              { kind: 'perpendicular.plane-direction', normal: normal.line, line: metricLine(below, foot), plane },
              [normal, { kind: 'line-in-plane', line: metricLine(below, foot), plane }],
            ),
          );
          const premises: ClaimPattern[] = [
            { kind: 'foot-plane', point: vertex, plane, foot: below },
            { kind: 'in-plane', point: below, plane },
            { kind: 'line-in-plane', line: side, plane },
            projection,
          ];
          rows.push(
            row(
              orthogonal([vertex, foot], side),
              { kind: 'perpendicular.three', point: vertex, projection: below, foot, plane, line: side },
              premises,
            ),
          );
          const measured = { kind: 'metric.foot-line-lengths' as const, point: below, a, b, foot };
          rows.push(row(length(below, foot), measured, [projection, length(a, b), length(below, a), length(below, b)]));
          rows.push(
            row(length(below, foot), { kind: 'metric.right-triangle-altitude', at: below, a, b, foot }, [
              orthogonal([below, a], [below, b]),
              length(below, a),
              length(below, b),
              length(a, b),
              projection,
            ]),
          );
          rows.push(
            row(length(vertex, foot), { kind: 'metric.pythagoras', at: below, a: vertex, b: foot }, [
              orthogonal([below, vertex], [below, foot]),
              length(below, vertex),
              length(below, foot),
            ]),
          );
        } else {
          foot = construction.foot!;
          perpendicularRows(metricLine(vertex, foot), side);
        }
        rows.push(...squareMidlineRows(index, objects, vertex, foot, work));
        rows.push(
          row(root, { kind: 'area.base-altitude', triangle, vertex, foot }, [
            on(foot, side),
            orthogonal([vertex, foot], side),
            length(a, b),
            length(vertex, foot),
          ]),
        );
      }
      const metricFrame = new Set([
        ...triangle,
        ...Object.keys(objects.auxiliaries),
        ...construction.heightFeet,
        ...(role.below ? [role.below] : []),
      ]);
      for (const lateral of index.structure.laterals)
        if (lateral.some((point) => triangle.includes(point))) for (const point of lateral) metricFrame.add(point);
      const ancestry = new Set([...triangle, ...metricFrame]);
      for (const point of ancestry) {
        const definition = index.base.points[point]?.definition ?? objects.auxiliaries[point]?.definition ?? index.virtual.get(point);
        if (definition)
          for (const parent of definitionParents(definition)) {
            metricFrame.add(parent);
            ancestry.add(parent);
          }
      }
      return { root, auxiliaries: objects.auxiliaries, planes: objects.planes, rows, normalGoals, metricFrame: [...metricFrame] };
    },
  });
}
const triangleAreaRightLegs = areaTechnique('area.triangle.right-legs', (r) => r.how === 'right');
const triangleAreaEquilateral = areaTechnique('area.triangle.equilateral', (r) => r.how === 'equilateral');
const triangleAreaIsoscelesMedian = areaTechnique('area.triangle.isosceles-median', (r) => r.how === 'median');
export const triangleAreaPlaneAltitude = areaTechnique('area.triangle.plane-altitude', (r) => r.how === 'altitude');
export const triangleAreaThreePerpendiculars = areaTechnique(
  'area.triangle.three-perpendiculars',
  (r) => r.how === 'slant' || r.how === 'altitude',
);
const triangleAreaAltitude = areaTechnique('area.triangle.altitude', (r) => r.how === 'altitude');
export const TRIANGLE_AREA_TECHNIQUES = [
  triangleAreaRightLegs,
  triangleAreaEquilateral,
  triangleAreaIsoscelesMedian,
  triangleAreaPlaneAltitude,
  triangleAreaThreePerpendiculars,
  triangleAreaAltitude,
];

/** A half lateral edge and the midpoint of a square diagonal form a triangle midline. */
function squareMidlineRows(
  index: StructuralIndex,
  objects: ReturnType<typeof techniqueObjects>,
  vertex: string,
  foot: string,
  work: import('./types').TechniqueProposalWork,
): TechniqueProposal['rows'] {
  const definition = (id: string) => index.base.points[id]?.definition ?? objects.auxiliaries[id]?.definition ?? index.virtual.get(id);
  const division = (point: string): Extract<ClaimPattern, { kind: 'division' }> | null => {
    const d = definition(point);
    return d?.kind === 'midpoint' || d?.kind === 'division'
      ? { kind: 'division', point, a: d.a, b: d.b, t: d.kind === 'midpoint' ? HALF : d.t }
      : null;
  };
  const left = division(vertex),
    original = division(foot);
  if (!left || !original || !radEq(left.t, HALF) || !radEq(original.t, HALF)) return [];
  const rows: TechniqueProposal['rows'][number][] = [];
  for (const ring of index.structure.rings) {
    if (!work.spend()) break;
    const cycle = ring.cycle;
    if (
      !ring.square ||
      cycle.length !== 4 ||
      !index.structure.faces.some((face) => face.length === 4 && face.every((p) => cycle.includes(p)))
    )
      continue;
    const first = cycle.indexOf(original.a),
      second = cycle.indexOf(original.b);
    if (first < 0 || second < 0 || (first + 2) % 4 !== second) continue;
    const opposite = [cycle[(first + 1) % 4], cycle[(first + 3) % 4]] as const;
    const apex = opposite.find((p) => p === left.a || p === left.b);
    if (!apex) continue;
    const outside = left.a === apex ? left.b : left.a,
      other = opposite.find((p) => p !== apex)!;
    if (cycle.includes(outside) || !index.structure.faces.some((face) => face.includes(outside))) continue;
    const plane = objects.plane([cycle[0], cycle[1], cycle[2]]);
    const right: ClaimPattern = { kind: 'division', point: foot, a: opposite[0], b: opposite[1], t: HALF };
    rows.push(
      row(right, { kind: 'section.diagonal-midpoints', cycle: cycle as Square, point: foot }, [
        { kind: 'square', cycle: cycle as Square },
        original,
      ]),
    );
    const diagonal = metricLine(...opposite);
    rows.push(
      row(on(foot, diagonal), { kind: 'incidence.affine', point: foot, carrier: { kind: 'line', line: diagonal } }, [
        right,
        ...opposite.map((point) => on(point, diagonal)),
      ]),
    );
    // The midpoint theorem's alternate division is a genuine port; it is not part of the point's original definition catalogue.
    for (const [carrier, record] of Object.entries(objects.planes)) {
      if (!work.spend()) break;
      if (!('triple' in record) || !opposite.every((point) => index.pointsIn(record.triple).includes(point))) continue;
      rows.push(
        row(
          { kind: 'in-plane', point: foot, plane: carrier },
          { kind: 'incidence.affine', point: foot, carrier: { kind: 'plane', plane: carrier } },
          [right, ...opposite.map((point) => ({ kind: 'in-plane' as const, point, plane: carrier }))],
        ),
      );
    }

    for (const point of [apex, other])
      rows.push(row({ kind: 'in-plane', point, plane }, { kind: 'section.native-face', cycle, plane }, []));
    rows.push(
      row({ kind: 'not-in-plane', point: outside, plane }, { kind: 'position.native-outside', point: outside, plane, face: cycle }, []),
    );
    const triangle: Triple = [apex, other, outside];
    const noncollinear: ClaimPattern = { kind: 'noncollinear', triangle };
    rows.push(
      row(noncollinear, { kind: 'incidence.noncollinear-plane', triangle, plane }, [
        { kind: 'in-plane', point: apex, plane },
        { kind: 'in-plane', point: other, plane },
        { kind: 'not-in-plane', point: outside, plane },
      ]),
    );
    const firstLine: LineRef = [outside, other],
      secondLine: LineRef = [vertex, foot];
    const scale: ClaimPattern = {
      kind: 'directed-scale',
      first: secondLine,
      second: firstLine,
      scale: left.a === apex ? left.t : radSub(RAD_ONE, left.t),
    };
    rows.push(row(scale, { kind: 'section.thales-converse', apex, first: firstLine, second: secondLine }, [noncollinear, left, right]));
    rows.push(
      row(length(vertex, foot), { kind: 'section.scale-length', first: secondLine, second: firstLine }, [scale, length(...firstLine)]),
    );
  }
  return rows;
}

/** Prefer native vertices when declaring the carrier of a constructed altitude. */
function namedCarrier(index: StructuralIndex, input: Triple, work: import('./types').TechniqueProposalWork): Triple {
  const vertices = new Set(index.structure.faces.flat());
  const rank = (id: string) => (vertices.has(id) ? 0 : index.virtual.has(id) ? 2 : 1);
  const members = [...index.pointsIn(input)].sort((a, b) => rank(a) - rank(b));
  for (let i = 0; i < members.length; i++)
    for (let j = i + 1; j < members.length; j++)
      for (let k = j + 1; k < members.length; k++) {
        if (!work.spend()) return input;
        const [a, b, c] = [members[i], members[j], members[k]].map((p) => index.position(p)!);
        if (!vIsZero(vCross(vSub(b, a), vSub(c, a)))) return [members[i], members[j], members[k]];
      }
  return input;
}
