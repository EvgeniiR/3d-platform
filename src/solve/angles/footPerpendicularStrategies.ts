/**
 * The angle between a plane through a known perpendicular and the plane it stands on. A point P of one plane has a
 * known foot F on the other: the apex of a regular pyramid over the centre of its base, a point of a lateral edge
 * of a prism or box over the end of that edge. FH is dropped to the common line from F where FH ⟂ line is a planar
 * fact (a side midpoint of a regular polygon, the crossing of the diagonals of a square, the median of an
 * isosceles triangle, a vertex of a right angle); then PH ⟂ line by the theorem of three perpendiculars and the
 * angle PHF of the right triangle PFH is the linear angle.
 */
import { compare } from '../claim/identity';
import { planeTriple } from '../claim/planes';
import type { Cycle, LineRef, ProofSnapshot } from '../claim/types';
import { figureCapabilities } from '../rules/figureCapabilities';
import { readsByTangent } from '../rules/angleMetric';
import { AngleMetricSpine } from './metricDemands';
import { footDefinition, inside, length, on, ortho, pair, prepareFoot, sectionQuestion } from './dihedralSupport';
import type { AnglePlanRecipe, AngleStrategyInput } from './types';

/** The perpendicular PF to the plane π together with the ring of π it ends in. */
interface Perpendicular {
  readonly point: string;
  readonly foot: string;
  readonly ring: Cycle;
  /** `centre` means the foot is the centre of the ring, built by the spine. */
  readonly centre: boolean;
  /** The vertex of the other ring on the lateral edge through the foot. */
  readonly top: string;
}

/** The ring (a base of the figure) whose plane holds `edge`; the pyramid has one, a prism or box two. */
function rings(base: ProofSnapshot): readonly Cycle[] {
  const f = figureCapabilities(base.figure);
  return f?.kind === 'box' || f?.kind === 'regular-prism' ? [f.bottom, f.top] : f?.kind === 'regular-pyramid' ? [f.base] : [];
}

/** Candidate perpendiculars from a point outside `ring` to its plane, in the figure's own vertical structure. */
function perpendiculars(base: ProofSnapshot, point: string, ring: Cycle): readonly Perpendicular[] {
  const f = figureCapabilities(base.figure);
  if (f?.kind === 'regular-pyramid')
    return point === f.apex && ring === f.base ? [{ point, foot: '', ring, centre: true, top: point }] : [];
  if (f?.kind !== 'box' && f?.kind !== 'regular-prism') return [];
  const [bottom, top] = [f.bottom, f.top];
  const other = ring === bottom ? top : ring === top ? bottom : null;
  if (!other) return [];
  const at = other.indexOf(point);
  // A box vertex over its foot is the native box planners' pattern.
  if (at >= 0) return f.kind === 'box' ? [] : [{ point, foot: ring[at], ring, centre: false, top: point }];
  // A point of a lateral edge: its foot is the end of that edge in the ring.
  const d = base.points[point]?.definition;
  if (d?.kind !== 'midpoint' && d?.kind !== 'division') return [];
  const ends = [d.a, d.b];
  const foot = ends.find((end) => ring.includes(end)),
    far = ends.find((end) => other.includes(end));
  return foot && far && ring.indexOf(foot) === other.indexOf(far) ? [{ point, foot, ring, centre: false, top: far }] : [];
}

/**
 * Both planes are named by points: the ring plane π holds every point of its triple in `ring`, the other plane σ holds
 * the point P. Returns the candidates in a fixed order.
 */
interface Role {
  readonly edge: LineRef;
  readonly perpendicular: Perpendicular;
  /** The planes in the question order (angle-planes only). */
  readonly planes?: readonly [string, string];
  readonly slanted: string;
  readonly ringPlane: string;
  /** The half-plane side of the ring plane, a point of the ring that is not on the edge. */
  readonly ringSide?: string;
}

/** Both ends are neighbours in the ring: the line is a side of the polygon. */
function isSide(ring: Cycle, edge: LineRef): boolean {
  const [a, b] = edge.map((point) => ring.indexOf(point));
  return a >= 0 && b >= 0 && [1, ring.length - 1].includes((a - b + ring.length) % ring.length);
}

function planeRoles(input: AngleStrategyInput): readonly Role[] {
  const section = sectionQuestion(input);
  if (!section?.planes) return [];
  const { edge, planes } = section;
  const found: Role[] = [];
  for (const [slanted, ringPlane] of [
    [planes[0], planes[1]],
    [planes[1], planes[0]],
  ] as const) {
    const ringTriple = planeTriple(input.base, ringPlane),
      slantedTriple = planeTriple(input.base, slanted);
    if (!ringTriple || !slantedTriple) continue;
    for (const ring of rings(input.base)) {
      if (!ringTriple.every((point) => ring.includes(point)) || !edge.every((point) => ring.includes(point))) continue;
      for (const point of [...slantedTriple].sort(compare))
        for (const perpendicular of perpendiculars(input.base, point, ring))
          if (!edge.includes(perpendicular.foot) && (!perpendicular.centre || isSide(ring, edge)))
            found.push({ edge, perpendicular, planes, slanted, ringPlane });
    }
  }
  return found;
}

function edgeRoles(input: AngleStrategyInput): readonly Role[] {
  if (input.question.kind !== 'dihedral-edge') return [];
  const edge = pair(...input.question.target.edge),
    { first, second } = input.question.target;
  const found: Role[] = [];
  for (const [slanted, ringSide] of [
    [first, second],
    [second, first],
  ]) {
    for (const ring of rings(input.base)) {
      if (!edge.every((point) => ring.includes(point)) || !ring.includes(ringSide)) continue;
      for (const perpendicular of perpendiculars(input.base, slanted, ring))
        // The ray to the foot is the ray to the ring side when they are the same point; over a centre the ring side is related by a
        // proved positive scale (the midline of a triangle, a third of a median).
        if (
          !edge.includes(perpendicular.foot) &&
          !edge.includes(ringSide) &&
          (perpendicular.centre ? isSide(ring, edge) : perpendicular.foot === ringSide)
        )
          found.push({ edge, perpendicular, slanted, ringPlane: '', ringSide });
    }
  }
  return found;
}

/**
 * The centre O of a regular polygon sees the side `edge` along OH ⟂ edge, H the midpoint of the side: in a triangle O lies on
 * the median CH of the isosceles triangle CAB; elsewhere OAB is isosceles with OA = OB, the radius.
 */
function centreToSide(spine: AngleMetricSpine, ring: Cycle, o: string, edge: LineRef, h: string): boolean {
  if (!spine.ensureLength(...edge)) return false;
  const median = (vertex: string) => {
    if (![vertex, ...edge].every((p, _, all) => all.every((q) => p === q || spine.ensureLength(p, q)))) return false;
    spine.add({ kind: 'metric.isosceles-altitude', vertex, a: edge[0], b: edge[1], midpoint: h }, [
      spine.division(h)!,
      length(pair(vertex, edge[0])),
      length(pair(vertex, edge[1])),
      length(edge),
    ]);
    return true;
  };
  if (ring.length === 3) {
    const c = ring.find((p) => !edge.includes(p))!;
    if (!median(c) || !spine.parallelOnLine(pair(o, h), pair(c, h))) return false;
    spine.add({ kind: 'parallel.perpendicular-transfer', first: pair(c, h), second: pair(o, h), normal: edge }, [
      { kind: 'parallel-directions', first: pair(o, h), second: pair(c, h) },
      ortho(pair(c, h), edge),
    ]);
    return spine.ensureLength(o, h);
  }
  return median(o);
}

function build(input: AngleStrategyInput, role: Role): AnglePlanRecipe | null {
  const f = figureCapabilities(input.base.figure);
  if (!f) return null;
  const { edge, perpendicular } = role,
    point = perpendicular.point;
  const spine = new AngleMetricSpine(input.base);
  // The centre of a regular polygon meets a side at its midpoint: declaring it first lets a triangle's centre use that median.
  if (perpendicular.centre && !spine.construct(spine.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'H'))) return null;
  const foot = perpendicular.centre ? spine.centre(perpendicular.ring) : perpendicular.foot;
  const ringPlane = f.kind === 'regular-pyramid' ? f.basePlane : role.ringPlane || spine.carrier(perpendicular.ring.slice(0, 3) as never);
  let h: string | null;
  if (perpendicular.centre) {
    h = spine.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'H');
    if (!spine.membership(h, { kind: 'line', line: edge }) || !centreToSide(spine, perpendicular.ring, foot, edge, h)) return null;
  } else {
    const selected = footDefinition(spine.snapshot, foot, edge);
    h = selected ? prepareFoot(spine, foot, edge, selected) : null;
  }
  if (!h || h === foot) return null;
  // The perpendicular to the ring plane.
  if (f.kind === 'regular-pyramid') {
    if (!spine.pyramidHeight(foot)) return null;
  } else if (!spine.ensureLength(foot, point)) return null;
  if (
    !spine.membership(foot, { kind: 'plane', plane: ringPlane }) ||
    !spine.contained(edge, ringPlane) ||
    !spine.contained(pair(h, foot), ringPlane)
  )
    return null;
  if (f.kind !== 'regular-pyramid') {
    const lateral = pair(foot, point);
    const edgeLine = pair(foot, perpendicular.top);
    if (!spine.parallelOnLine(lateral, edgeLine)) return null;
    if (lateral[0] !== edgeLine[0] || lateral[1] !== edgeLine[1])
      spine.add({ kind: 'perpendicular.parallel-normal', line: lateral, normal: edgeLine, plane: ringPlane }, [
        { kind: 'parallel-directions', first: lateral, second: edgeLine },
        { kind: 'line-perp-plane', line: edgeLine, plane: ringPlane },
      ]);
  }
  spine.add({ kind: 'projection.foot-plane', point, foot, plane: ringPlane }, [
    inside(foot, ringPlane),
    { kind: 'line-perp-plane', line: pair(point, foot), plane: ringPlane },
  ]);
  spine.add({ kind: 'projection.foot-line', point: foot, foot: h, line: edge }, [on(h, edge), ortho([h, foot], edge)]);
  spine.add({ kind: 'perpendicular.three', point, projection: foot, foot: h, plane: ringPlane, line: edge }, [
    { kind: 'foot-plane', point, plane: ringPlane, foot },
    inside(foot, ringPlane),
    { kind: 'line-in-plane', line: edge, plane: ringPlane },
    { kind: 'foot-line', point: foot, line: edge, foot: h },
  ]);
  spine.add({ kind: 'perpendicular.plane-direction', normal: pair(point, foot), line: pair(h, foot), plane: ringPlane }, [
    { kind: 'line-perp-plane', line: pair(point, foot), plane: ringPlane },
    { kind: 'line-in-plane', line: pair(h, foot), plane: ringPlane },
  ]);
  if (!spine.ensureLength(foot, h) || !spine.ensureLength(foot, point)) return null;
  for (const [a, b] of [
    [foot, point],
    [point, foot],
  ])
    spine.add(
      { kind: readsByTangent(spine.snapshot, h, a, b, foot) ? 'angle.right-tangent' : 'angle.right-ratio', at: h, a, b, right: foot },
      [ortho([foot, h], [foot, point]), length([foot, h]), length([foot, point])],
    );
  if (role.planes) {
    const [firstPlane, secondPlane] = role.planes;
    const firstSide = firstPlane === role.slanted ? point : foot,
      secondSide = firstPlane === role.slanted ? foot : point;
    for (const plane of role.planes) for (const end of edge) if (!spine.membership(end, { kind: 'plane', plane })) return null;
    if (
      !spine.membership(point, { kind: 'plane', plane: role.slanted }) ||
      !spine.membership(foot, { kind: 'plane', plane: role.ringPlane })
    )
      return null;
    spine.add(
      { kind: 'angle.linear-dihedral', edge, first: firstSide, second: secondSide, firstFoot: h, secondFoot: h, translated: secondSide },
      [
        on(h, edge),
        ortho([h, firstSide], edge),
        ortho([h, secondSide], edge),
        { kind: 'angle', target: { kind: 'rays', at: h, first: firstSide, second: secondSide } },
      ],
    );
    spine.add({ kind: 'angle.planes', first: firstPlane, second: secondPlane, edge, firstSide, secondSide }, [
      ...edge.map((end) => inside(end, firstPlane)),
      ...edge.map((end) => inside(end, secondPlane)),
      inside(firstSide, firstPlane),
      inside(secondSide, secondPlane),
      { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSide, second: secondSide } },
    ]);
  } else {
    if (input.question.kind !== 'dihedral-edge') return null;
    const { first, second } = input.question.target;
    if (role.ringSide === foot || !perpendicular.centre) {
      spine.add({ kind: 'angle.linear-dihedral', edge, first, second, firstFoot: h, secondFoot: h, translated: second }, [
        on(h, edge),
        ortho([h, first], edge),
        ortho([h, second], edge),
        { kind: 'angle', target: { kind: 'rays', at: h, first, second } },
      ]);
    } else return null;
  }
  return spine.finish('dihedral.foot-perpendicular');
}

/** Planes or a dihedral edge, with a point whose foot on the other plane is known. */
export function planFootPerpendicular(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  if (input.context.method !== 'synthetic' || input.route || !input.base.figure) return [];
  const roles = [...planeRoles(input), ...edgeRoles(input)];
  for (const role of roles) {
    const recipe = build(input, role);
    if (recipe) return [recipe];
  }
  return [];
}
