/** Open normal-section and affine transport schemes, with no selected prerequisite proof. */
import { canonicalLine } from '../../claim/identity';
import { radEq } from '../../../math/rad';
import { parseExact } from '../../../math/parse';
import type { ClaimPattern, Square } from '../../claim/types';
import type { StructuralIndex, PlaneInput } from '../structure/types';
import type { SectionRole } from './pointPlaneSection';
import type { distanceScheme } from './distanceSchemes';
import { member, contained, on, orthogonal, length, line } from './distanceSchemes';
const HALF = parseExact('1/2');
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((p) => b.includes(p));
export interface NormalSectionRole {
  readonly centre: string;
  readonly anchor: string;
  readonly far: string;
}
export function* normalSectionRoles(index: StructuralIndex, plane: PlaneInput, role: SectionRole): Iterable<NormalSectionRole> {
  const members = index.pointsIn(role.section),
    target = index.pointsIn(plane);
  for (const normal of index.structure.normals) {
    if (!normal.line.every((p) => members.includes(index.canonical(p)))) continue;
    for (const far of normal.line) {
      const centre = normal.line.find((p) => p !== far)!;
      if (
        !target.includes(far) ||
        index.pointsIn(normal.ring.slice(0, 3) as [string, string, string]).includes(far) ||
        index.centre(normal.ring) !== index.canonical(centre)
      )
        continue;
      const anchor = role.trace.find((p) => p !== far);
      if (anchor) yield { centre: index.canonical(centre), anchor: index.canonical(anchor), far: index.canonical(far) };
    }
  }
}
export function appendNormalSection(
  s: ReturnType<typeof distanceScheme>,
  index: StructuralIndex,
  point: string,
  plane: PlaneInput,
  role: SectionRole,
  normal: NormalSectionRole,
) {
  const original = index.base.points[normal.centre]?.definition ?? index.virtual.get(normal.centre);
  const other =
    original && (original.kind === 'midpoint' || original.kind === 'division') && [original.a, original.b].includes(point)
      ? original.a === point
        ? original.b
        : original.a
      : normal.anchor;
  const centre = s.objects.point(normal.centre, 'O'),
    anchor = s.objects.point(other),
    p = s.objects.plane(plane);
  const ownRole: SectionRole = { ...role, section: [centre, s.objects.point(normal.far), s.objects.point(normal.anchor)] };
  const section = s.objects.plane(ownRole.section);
  s.metricFrame(ownRole.section);
  for (const axis of index.structure.normals) {
    if (index.centre(axis.ring) !== index.canonical(normal.centre)) continue;
    const far = axis.line.find((p) => index.canonical(p) !== index.canonical(normal.centre));
    if (!far || !role.trace.includes(far)) continue;
    s.objects.point(far);
    const ground = s.objects.plane(axis.ring.slice(0, 3) as [string, string, string]),
      height = line(far, centre),
      radius = line(centre, s.objects.point(normal.anchor));
    const side = index.base.points[normal.anchor]?.definition ?? index.virtual.get(normal.anchor);
    if (side && (side.kind === 'midpoint' || side.kind === 'division')) {
      const t = side.kind === 'midpoint' ? HALF : side.t;
      const premises: ClaimPattern[] = [
        { kind: 'regular-polygon', cycle: axis.ring },
        { kind: 'polygon-centre', point: centre, cycle: axis.ring },
        { kind: 'division', point: normal.anchor, a: side.a, b: side.b, t },
        length(side.a, side.b),
      ];
      s.add(
        orthogonal(radius, line(side.a, side.b)),
        { kind: 'regular.radius', cycle: axis.ring, centre, vertex: side.a, sideMidpoint: normal.anchor },
        premises,
      );
      s.add(
        length(centre, normal.anchor),
        { kind: 'regular.radius', cycle: axis.ring, centre, vertex: side.a, sideMidpoint: normal.anchor },
        premises,
      );
    }
    for (const along of [role.normal, radius])
      s.add(orthogonal(height, along), { kind: 'perpendicular.plane-direction', normal: height, line: along, plane: ground }, [
        { kind: 'line-perp-plane', line: height, plane: ground },
        contained(along, ground),
      ]);
    s.add(
      { kind: 'line-perp-plane', line: role.normal, plane: section },
      { kind: 'perpendicular.two-directions', line: role.normal, first: height, second: radius, plane: section, intersection: centre },
      [
        orthogonal(role.normal, height),
        orthogonal(role.normal, radius),
        contained(height, section),
        contained(radius, section),
        on(centre, height),
        on(centre, radius),
      ],
    );
  }
  const measured = s.sectionDistance(centre, plane, ownRole, true);
  if (centre === point) return measured;
  const root = { kind: 'distance-sq' as const, point, plane: p };
  const def = index.base.points[normal.centre]?.definition ?? index.virtual.get(normal.centre);
  if (def?.kind === 'midpoint' || def?.kind === 'division') {
    const t = def.kind === 'midpoint' ? HALF : def.t;
    if (same([def.a, def.b], [other, point])) {
      const share = { kind: 'division' as const, point: centre, a: def.a, b: def.b, t };
      s.add(root, { kind: 'distance.affine-scale', point: centre, a: anchor, b: point, plane: p, inverse: true }, [
        member(anchor, p),
        share,
        measured.target,
      ]);
      return { target: root, foot: measured.foot };
    }
    for (const ring of index.structure.rings) {
      if (!ring.square || !ring.stated || !radEq(t, HALF)) continue;
      const first = index.base.points[point]?.definition ?? index.virtual.get(point),
        second = index.base.points[normal.anchor]?.definition ?? index.virtual.get(normal.anchor);
      if (!first || !second || !['midpoint', 'division'].includes(first.kind) || !['midpoint', 'division'].includes(second.kind)) continue;
      if (!('a' in first) || !('b' in first) || !('a' in second) || !('b' in second)) continue;
      const ft = first.kind === 'division' ? first.t : HALF,
        st = second.kind === 'division' ? second.t : HALF;
      if (!radEq(ft, HALF) || !radEq(st, HALF)) continue;
      for (let shift = 0; shift < 2; shift++) {
        const cycle = [...ring.cycle.slice(shift), ...ring.cycle.slice(0, shift)] as unknown as Square,
          [a, b, c, d] = cycle;
        const forward = same([first.a, first.b], [a, b]) && same([second.a, second.b], [c, d]),
          backward = same([first.a, first.b], [c, d]) && same([second.a, second.b], [a, b]);
        if ((!forward && !backward) || ![canonicalLine([a, c]), canonicalLine([b, d])].some((line) => same([def.a, def.b], line))) continue;
        const actualDivision: ClaimPattern = {
          kind: 'division',
          point: centre,
          a: forward ? point : anchor,
          b: forward ? anchor : point,
          t: HALF,
        };
        for (const shape of [
          { kind: 'square' as const, cycle },
          { kind: 'shape' as const, cycle, property: 'parallelogram' as const },
        ])
          s.add(
            actualDivision,
            { kind: 'section.parallelogram-bimedian', cycle, centre, first: forward ? point : anchor, second: forward ? anchor : point },
            [
              shape,
              { kind: 'division', point: centre, a: def.a, b: def.b, t },
              {
                kind: 'division',
                point: forward ? point : anchor,
                a: forward ? first.a : second.a,
                b: forward ? first.b : second.b,
                t: forward ? ft : st,
              },
              {
                kind: 'division',
                point: forward ? anchor : point,
                a: forward ? second.a : first.a,
                b: forward ? second.b : first.b,
                t: forward ? st : ft,
              },
            ],
          );
        s.add(member(centre, section), { kind: 'incidence.affine', point: centre, carrier: { kind: 'plane', plane: section } }, [
          actualDivision,
          ...[actualDivision.a, actualDivision.b].map((end) => member(end, section)),
        ]);
        s.add(root, { kind: 'distance.affine-scale', point: centre, a: anchor, b: point, plane: p, inverse: true }, [
          member(anchor, p),
          actualDivision,
          measured.target,
        ]);
        return { target: root, foot: measured.foot };
      }
    }
  }
  return null;
}
