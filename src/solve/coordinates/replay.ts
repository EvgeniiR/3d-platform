/** Independent coordinate replay: exact operands, complete topology, retained ancestry and bounds. */
import { axisTrapezoid, coordinateCandidateKey, coordinateFanIndices } from './areaAlgebra';
import { coordinateRegularTable } from './regularSources';
import { RAD_ONE, RAD_ZERO, radAdd, radDiv, radEq, radFromInt, radMul, radSign, radSqrt, radSquare, radSub } from '../../math/rad';
import { V3_ZERO, v3int, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub } from '../../math/vec3';
import { crossSection } from '../../geometry/section';
import { compare, immutable, stableKey } from '../claim/identity';
import { CoordinateBudget, CoordinateLimitError, coordinateLimits, coordinateUsage } from './budget';
export { COORDINATE_LIMITS, CoordinateLimitError, coordinateLimits, coordinateUsage } from './budget';
import { reducedNormal } from '../../math/format';
import { resolvePlaneDef } from '../../model/planeRef';
import {
  coordinateAnchor,
  coordinateAuthoredOrder,
  coordinateCornerTarget,
  coordinateDefinition,
  coordinateDirections,
  coordinateModelPlane,
  coordinatePlaneRoles,
} from './semanticPlanes';
import { coordinateEdge, validateCoordinateSource } from './sources';
import type {
  CoordinateApplication,
  CoordinateBinding,
  CoordinateCandidate,
  CoordinateCorner,
  CoordinateEdgeMeeting,
  CoordinateLimits,
  CoordinateOutput,
  CoordinateOutputKind,
  CoordinateReplayResult,
  CoordinateSource,
  CoordinateBatchReplayResult,
} from './types';

/** Coordinate arithmetic burden, separate from school rule/chapter costs. */
export const COORDINATE_COST: Readonly<Record<CoordinateBinding['kind'], number>> = Object.freeze({
  'source.regular-dimension': 0,
  'regular.frame': 1,
  'regular.base': 0,
  'regular.vertex': 1,
  'source.division': 0,
  'point.affine': 2,
  'plane.equation-defined': 1,
  'edge.meet-authored': 2,
  'section.parallelogram': 2,
  'area.parallelogram-cross': 3,
  'area.from-parallelogram': 2,
  'area.from-axis-trapezoid': 9,
  'source.length': 0,
  'length.from-source': 0,
  frame: 1,
  'template.vertex': 1,
  'vector.difference': 1,
  'plane.normal': 3,
  'plane.equation': 1,
  'plane.value': 1,
  'edge.meet': 2,
  'section.boundary': 1,
  'area.fan-cross': 5,
  'area.edge-cross': 3,
  'vector.sum': 1,
  'area.from-cross': 2,
});
/** Historical C1 certificates retain their original valuation; current algebra charges both side differences. */
export function coordinateOperationCost(kind: CoordinateBinding['kind'], legacy = false): number {
  return legacy && kind === 'area.fan-cross' ? 3 : COORDINATE_COST[kind];
}
export type CoordinateSpend = (operations: number) => void;
const equal = (a: unknown, b: unknown) => stableKey(a) === stableKey(b);
function requireThat(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid coordinate operation');
}
const FIELDS: Readonly<Record<CoordinateBinding['kind'], readonly string[]>> = {
  'source.regular-dimension': ['parameter'],
  'regular.frame': ['frame'],
  'regular.base': ['frame'],
  'regular.vertex': ['frame', 'point'],
  'source.division': ['point'],
  'point.affine': ['point', 'frame'],
  'plane.equation-defined': ['normal', 'plane'],
  'edge.meet-authored': ['plane', 'edge', 'point'],
  'section.parallelogram': ['plane'],
  'area.parallelogram-cross': ['plane', 'symbol'],
  'area.from-parallelogram': ['plane', 'cross'],
  'area.from-axis-trapezoid': ['plane'],
  'source.length': ['edge'],
  'length.from-source': ['edge'],
  frame: ['frame'],
  'template.vertex': ['frame', 'point'],
  'vector.difference': ['from', 'to', 'symbol'],
  'plane.normal': ['first', 'second', 'symbol'],
  'plane.equation': ['through', 'normal', 'plane'],
  'plane.value': ['plane', 'point', 'symbol'],
  'edge.meet': ['plane', 'edge'],
  'section.boundary': ['plane'],
  'area.fan-cross': ['plane', 'index', 'symbol'],
  'area.edge-cross': ['plane', 'index', 'symbol'],
  'vector.sum': ['first', 'second', 'symbol'],
  'area.from-cross': ['plane', 'sum'],
};
export function coordinateApplicationId(binding: CoordinateBinding): string {
  return `coordinate-app:${stableKey(binding)}`;
}

function corners(meeting: CoordinateEdgeMeeting): readonly CoordinateCorner[] {
  return meeting.kind === 'none' ? [] : meeting.kind === 'contained' ? meeting.corners : [meeting.corner];
}
/** Reconstruct a complete cycle from the independently admitted face topology and every edge meeting. */
function boundary(
  source: CoordinateSource,
  plane: Extract<CoordinateOutput, { kind: 'plane' }>,
  edges: readonly Extract<CoordinateOutput, { kind: 'edge' }>[],
  spend: CoordinateSpend,
): Extract<CoordinateOutput, { kind: 'boundary' }> {
  const contacts = new Map<string, CoordinateCorner>();
  const links = new Map<string, Set<string>>();
  const byEdge = new Map(edges.map((edge) => [stableKey(edge.edge), edge]));
  for (const edge of edges)
    for (const corner of corners(edge.meeting)) {
      spend(1);
      const prior = contacts.get(corner.point);
      requireThat(!prior || vEq(prior.position, corner.position));
      contacts.set(corner.point, corner);
    }
  const link = (a: string, b: string) => {
    requireThat(a !== b);
    links.set(a, new Set([...(links.get(a) ?? []), b]));
    links.set(b, new Set([...(links.get(b) ?? []), a]));
  };
  let coincidesWithFace = false;
  for (const face of source.faces) {
    const faceCorners = new Set<string>();
    let contained = 0;
    for (let i = 0; i < face.length; i++) {
      spend(1);
      const edge = byEdge.get(stableKey(coordinateEdge(face[i], face[(i + 1) % face.length])))!;
      requireThat(edge);
      if (edge.meeting.kind === 'contained') contained++;
      for (const corner of corners(edge.meeting)) faceCorners.add(corner.point);
    }
    if (contained === face.length) {
      coincidesWithFace = true;
      for (let i = 0; i < face.length; i++) link(face[i], face[(i + 1) % face.length]);
    } else if (faceCorners.size === 2) {
      const [a, b] = [...faceCorners];
      link(a, b);
    } else requireThat(faceCorners.size <= 1);
  }
  requireThat(contacts.size >= 3 && links.size === contacts.size && [...links.values()].every((neighbours) => neighbours.size === 2));
  const first = [...contacts.keys()].sort(compare)[0];
  const order = [first];
  const visited = new Set(order);
  let previous = '',
    current = first;
  while (true) {
    spend(1);
    const next = [...links.get(current)!].sort(compare).find((p) => p !== previous)!;
    if (next === first) break;
    requireThat(!visited.has(next));
    order.push(next);
    visited.add(next);
    previous = current;
    current = next;
  }
  requireThat(order.length === contacts.size);
  let cycle = order.map((p) => contacts.get(p)!);
  let sum = V3_ZERO;
  for (let i = 1; i + 1 < cycle.length; i++) {
    spend(18);
    sum = vAdd(sum, vCross(vSub(cycle[i].position, cycle[0].position), vSub(cycle[i + 1].position, cycle[0].position)));
  }
  spend(5);
  const sign = radSign(vDot(sum, plane.normal));
  requireThat(sign !== 0);
  if (sign < 0) cycle = [cycle[0], ...cycle.slice(1).reverse()];
  // Convexity, planarity and winding are checked, not inferred from a plausible area.
  for (let i = 0; i < cycle.length; i++) {
    spend(26);
    const a = cycle[i].position,
      b = cycle[(i + 1) % cycle.length].position,
      c = cycle[(i + 2) % cycle.length].position;
    requireThat(radEq(vDot(plane.normal, a), plane.offset));
    requireThat(radSign(vDot(vCross(vSub(b, a), vSub(c, b)), plane.normal)) > 0);
  }
  return { kind: 'boundary', frame: plane.frame, plane: plane.symbol, normal: plane.normal, cycle, coincidesWithFace };
}

/** Authoritative evaluator shared with construction; replay supplies only previously checked outputs. */
export function evaluateCoordinate(
  source: CoordinateSource,
  binding: CoordinateBinding,
  premises: readonly CoordinateOutput[],
  spend: CoordinateSpend,
): Pick<CoordinateApplication, 'output' | 'introduces' | 'defines' | 'uses'> {
  spend(1 + premises.length);
  requireThat(
    FIELDS[binding.kind] &&
      equal(
        Object.keys(binding).sort(compare),
        ['kind', ...FIELDS[binding.kind], ...(binding.kind === 'area.fan-cross' && binding.origin !== undefined ? ['origin'] : [])].sort(
          compare,
        ),
      ),
  );
  const read = <K extends CoordinateOutputKind>(at: number, kind: K): Extract<CoordinateOutput, { kind: K }> => {
    const output = premises[at];
    requireThat(output?.kind === kind);
    return output as Extract<CoordinateOutput, { kind: K }>;
  };
  const arity = (n: number) => requireThat(premises.length === n);
  let output: CoordinateOutput;
  let introduces: readonly string[] = [],
    defines: readonly string[] = [],
    uses: readonly string[] = [];
  switch (binding.kind) {
    case 'source.regular-dimension': {
      arity(0);
      requireThat(source.regular && (binding.parameter === 'a' || binding.parameter === 'h'));
      output = {
        kind: 'dimension',
        parameter: binding.parameter,
        value: binding.parameter === 'a' ? source.regular.side : source.regular.height,
      };
      break;
    }
    case 'regular.frame': {
      arity(2);
      const a = read(0, 'dimension'),
        h = read(1, 'dimension');
      requireThat(
        source.regular &&
          a.parameter === 'a' &&
          h.parameter === 'h' &&
          radEq(a.value, source.regular.side) &&
          radEq(h.value, source.regular.height),
      );
      output = {
        kind: 'frame',
        symbol: binding.frame,
        origin: source.regular.origin === 'vertex' ? source.vertices[0] : null,
        position: V3_ZERO,
        axes: [v3int(1, 0, 0), v3int(0, 1, 0), v3int(0, 0, 1)],
        ends: null,
        lengths: [a.value, a.value, h.value],
      };
      defines = [binding.frame];
      break;
    }
    case 'regular.base': {
      arity(1);
      const frame = read(0, 'frame');
      requireThat(source.regular && frame.symbol === binding.frame);
      spend(source.regular.n * 18);
      const table = coordinateRegularTable(source.regular);
      output = { kind: 'regular-base', frame: binding.frame, ...table };
      uses = [binding.frame];
      break;
    }
    case 'regular.vertex': {
      arity(1);
      const table = read(0, 'regular-base');
      const index = source.vertices.indexOf(binding.point);
      requireThat(
        source.regular && table.frame === binding.frame && index >= 0 && vEq(table.vertices[index], source.points[binding.point].position),
      );
      output = { kind: 'position', frame: binding.frame, point: binding.point, value: table.vertices[index] };
      uses = [binding.frame];
      break;
    }
    case 'source.division': {
      arity(0);
      const record = source.divisions?.[binding.point];
      requireThat(record);
      output = {
        kind: 'division',
        point: record.point,
        from: record.from,
        to: record.to,
        share: record.share,
        definition: record.definition,
        ...(record.ratio ? { ratio: record.ratio } : {}),
      };
      break;
    }
    case 'point.affine': {
      arity(3);
      const division = read(0, 'division'),
        a = read(1, 'position'),
        b = read(2, 'position');
      requireThat(
        division.point === binding.point &&
          a.point === division.from &&
          b.point === division.to &&
          a.frame === binding.frame &&
          b.frame === binding.frame &&
          !!source.divisions?.[binding.point],
      );
      spend(9);
      const value = vAdd(a.value, vScale(vSub(b.value, a.value), division.share));
      requireThat(vEq(value, source.points[binding.point].position));
      output = { kind: 'position', point: binding.point, frame: binding.frame, value };
      uses = [binding.frame];
      break;
    }
    case 'plane.equation-defined': {
      const definition = coordinateDefinition(source.target);
      requireThat(definition.form !== 'points');
      const roles = coordinatePlaneRoles(definition);
      arity(1 + roles.length);
      const normal = read(0, 'vector');
      requireThat(normal.role === 'normal' && normal.symbol === binding.normal);
      const positions = roles.map((point, i) => {
        const p = read(i + 1, 'position');
        requireThat(p.point === point && p.frame === normal.frame);
        return p;
      });
      const byPoint = new Map(positions.map((p) => [p.point, { position: p.value }]));
      spend(30 + roles.length * 20);
      const checked = resolvePlaneDef(
        coordinateModelPlane(definition),
        (p) => byPoint.get(p)!,
        (p) => p,
      );
      requireThat(checked.ok && vEq(checked.plane.normal, normal.cross ?? normal.value));
      const anchor = coordinateAnchor(definition);
      output = {
        kind: 'plane',
        frame: normal.frame,
        symbol: binding.plane,
        definition,
        anchor,
        normal: normal.value,
        offset: vDot(normal.value, byPoint.get(anchor)!.position),
      };
      defines = [binding.plane];
      uses = [normal.symbol];
      break;
    }
    case 'section.parallelogram': {
      arity(1);
      const polygon = read(0, 'boundary');
      requireThat(polygon.plane === binding.plane && polygon.cycle.length === 4);
      const [a, b, c, d] = polygon.cycle;
      spend(18);
      const sides = [
        vSub(b.position, a.position),
        vSub(c.position, b.position),
        vSub(d.position, c.position),
        vSub(a.position, d.position),
      ] as const;
      requireThat(vEq(sides[0], vSub(c.position, d.position)) && vEq(sides[1], vSub(d.position, a.position)));
      output = { kind: 'parallelogram', frame: polygon.frame, plane: polygon.plane, cycle: [a.point, b.point, c.point, d.point], sides };
      uses = [polygon.plane];
      break;
    }
    case 'area.parallelogram-cross': {
      arity(2);
      const polygon = read(0, 'boundary'),
        equality = read(1, 'parallelogram');
      requireThat(
        polygon.plane === binding.plane &&
          polygon.plane === equality.plane &&
          polygon.frame === equality.frame &&
          equal(
            polygon.cycle.map((p) => p.point),
            equality.cycle,
          ),
      );
      spend(20);
      const value = vCross(
        vSub(polygon.cycle[1].position, polygon.cycle[0].position),
        vSub(polygon.cycle[3].position, polygon.cycle[0].position),
      );
      requireThat(radSign(vDot(value, polygon.normal)) > 0);
      output = {
        kind: 'vector',
        frame: polygon.frame,
        symbol: binding.symbol,
        plane: polygon.plane,
        role: 'parallelogram',
        cycle: equality.cycle,
        value,
      };
      defines = [binding.symbol];
      uses = [polygon.plane];
      break;
    }
    case 'area.from-parallelogram': {
      arity(2);
      const polygon = read(0, 'boundary'),
        cross = read(1, 'vector');
      requireThat(
        polygon.plane === binding.plane &&
          cross.symbol === binding.cross &&
          cross.role === 'parallelogram' &&
          cross.plane === polygon.plane &&
          cross.frame === polygon.frame &&
          equal(
            cross.cycle,
            polygon.cycle.map((p) => p.point),
          ),
      );
      spend(5);
      const squared = vLenSq(cross.value);
      requireThat(radSign(squared) > 0);
      output = { kind: 'area', plane: polygon.plane, frame: polygon.frame, squared };
      uses = [polygon.plane, cross.symbol];
      break;
    }
    case 'source.length': {
      arity(0);
      const length = source.lengths.find((entry) => equal(entry.edge, binding.edge));
      requireThat(length);
      output = { kind: 'length', ...length };
      break;
    }
    case 'length.from-source': {
      arity(1);
      const length = read(0, 'length');
      requireThat(equal(length.edge, binding.edge));
      output = length;
      break;
    }
    case 'frame': {
      arity(3);
      const origin = source.vertices[0],
        ends = [source.vertices[1], source.vertices[3], source.vertices[4]] as const;
      const lengths = [read(0, 'length'), read(1, 'length'), read(2, 'length')] as const;
      requireThat(lengths.every((length, i) => equal(length.edge, coordinateEdge(origin, ends[i]))));
      const axes = [v3int(1, 0, 0), v3int(0, 1, 0), v3int(0, 0, 1)] as const;
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          spend(5);
          requireThat(radEq(vDot(axes[i], axes[j]), i === j ? RAD_ONE : RAD_ZERO));
        }
      for (let i = 0; i < 3; i++) {
        spend(9);
        requireThat(vEq(vAdd(source.points[origin].position, vScale(axes[i], lengths[i].value)), source.points[ends[i]].position));
      }
      output = {
        kind: 'frame',
        symbol: binding.frame,
        origin,
        position: source.points[origin].position,
        axes,
        ends,
        lengths: [lengths[0].value, lengths[1].value, lengths[2].value],
      };
      defines = [binding.frame];
      break;
    }
    case 'template.vertex': {
      arity(1);
      const frame = read(0, 'frame');
      requireThat(frame.symbol === binding.frame);
      const index = source.vertices.indexOf(binding.point);
      requireThat(index >= 0);
      const bits = [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
        [0, 0, 1],
        [1, 0, 1],
        [1, 1, 1],
        [0, 1, 1],
      ][index];
      let value = frame.position;
      for (let i = 0; i < 3; i++)
        if (bits[i]) {
          spend(6);
          value = vAdd(value, vScale(frame.axes[i], frame.lengths[i]));
        }
      requireThat(vEq(value, source.points[binding.point].position));
      output = { kind: 'position', point: binding.point, frame: frame.symbol, value };
      uses = [frame.symbol];
      break;
    }
    case 'vector.difference': {
      arity(2);
      const a = read(0, 'position'),
        b = read(1, 'position');
      requireThat(a.point === binding.from && b.point === binding.to && a.frame === b.frame && a.point !== b.point);
      spend(3);
      output = {
        kind: 'vector',
        frame: a.frame,
        symbol: binding.symbol,
        role: 'difference',
        from: a.point,
        to: b.point,
        value: vSub(b.value, a.value),
      };
      defines = [binding.symbol];
      uses = [a.frame];
      break;
    }
    case 'plane.normal': {
      arity(2);
      const a = read(0, 'vector'),
        b = read(1, 'vector');
      const [[p, q], [r, t]] = coordinateDirections(coordinateDefinition(source.target));
      requireThat(
        a.symbol === binding.first &&
          b.symbol === binding.second &&
          a.frame === b.frame &&
          a.role === 'difference' &&
          b.role === 'difference' &&
          a.from === p &&
          a.to === q &&
          b.from === r &&
          b.to === t,
      );
      spend(9);
      const cross = vCross(a.value, b.value);
      requireThat(!vIsZero(cross));
      const value = reducedNormal(cross);
      output = { kind: 'vector', frame: a.frame, symbol: binding.symbol, role: 'normal', value, ...(vEq(value, cross) ? {} : { cross }) };
      defines = [binding.symbol];
      uses = [a.symbol, b.symbol];
      break;
    }
    case 'plane.equation': {
      arity(4);
      const normal = read(0, 'vector');
      requireThat(
        source.target.kind === 'section' &&
          normal.symbol === binding.normal &&
          normal.role === 'normal' &&
          equal(binding.through, source.target.through),
      );
      const positions = [read(1, 'position'), read(2, 'position'), read(3, 'position')];
      requireThat(positions.every((p, i) => p.point === binding.through[i] && p.frame === normal.frame));
      spend(5);
      const offset = vDot(normal.value, positions[0].value);
      for (const p of positions) {
        spend(5);
        requireThat(radEq(vDot(normal.value, p.value), offset));
      }
      output = { kind: 'plane', frame: normal.frame, symbol: binding.plane, through: binding.through, normal: normal.value, offset };
      defines = [binding.plane];
      uses = [normal.symbol];
      break;
    }
    case 'plane.value': {
      arity(2);
      const plane = read(0, 'plane'),
        point = read(1, 'position');
      requireThat(plane.symbol === binding.plane && point.point === binding.point && plane.frame === point.frame);
      spend(6);
      output = {
        kind: 'evaluation',
        frame: plane.frame,
        plane: plane.symbol,
        symbol: binding.symbol,
        point: point.point,
        value: radSub(vDot(plane.normal, point.value), plane.offset),
      };
      defines = [binding.symbol];
      uses = [plane.symbol];
      break;
    }
    case 'edge.meet':
    case 'edge.meet-authored': {
      arity(binding.kind === 'edge.meet' ? 5 : 6);
      const plane = read(0, 'plane'),
        sa = read(1, 'evaluation'),
        sb = read(2, 'evaluation'),
        a = read(3, 'position'),
        b = read(4, 'position');
      requireThat(plane.symbol === binding.plane && source.edges.some((edge) => equal(edge, binding.edge)));
      requireThat(a.point === binding.edge[0] && b.point === binding.edge[1] && sa.point === a.point && sb.point === b.point);
      requireThat([sa, sb, a, b].every((p) => p.frame === plane.frame) && sa.plane === plane.symbol && sb.plane === plane.symbol);
      spend(2);
      const s = radSign(sa.value),
        t = radSign(sb.value);
      const ca = { point: a.point, position: a.value },
        cb = { point: b.point, position: b.value };
      let meeting: CoordinateEdgeMeeting;
      if (!s && !t) meeting = { kind: 'contained', corners: [ca, cb] };
      else if (!s || !t) meeting = { kind: 'endpoint', corner: s ? cb : ca };
      else if (s === t) meeting = { kind: 'none' };
      else {
        spend(14);
        const share = radDiv(sa.value, radSub(sa.value, sb.value));
        requireThat(share && radSign(share) > 0 && radSign(radSub(RAD_ONE, share)) > 0);
        const point = `coordinate-corner:${stableKey([coordinateCornerTarget(source.target), binding.edge])}`;
        requireThat(!source.originalScene.points.some((p) => p.id === point));
        const position = vAdd(a.value, vScale(vSub(b.value, a.value), share));
        const priority = coordinateAuthoredOrder(source.target, Object.keys(source.divisions ?? {}));
        const selected = priority.find((id) => {
          spend(1);
          return vEq(source.points[id].position, position);
        });
        if (binding.kind === 'edge.meet-authored') {
          const authored = read(5, 'position');
          requireThat(authored.point === binding.point && authored.frame === plane.frame && !!source.divisions?.[binding.point]);
          requireThat(vEq(authored.value, position));
          requireThat(selected === binding.point);
          meeting = { kind: 'crossing', share, corner: { point: authored.point, position } };
        } else {
          requireThat(selected === undefined);
          meeting = { kind: 'crossing', share, corner: { point, position } };
          introduces = [point];
        }
      }
      requireThat(binding.kind !== 'edge.meet-authored' || meeting.kind === 'crossing');
      output = { kind: 'edge', frame: plane.frame, plane: plane.symbol, edge: binding.edge, meeting };
      uses = [plane.symbol, sa.symbol, sb.symbol];
      break;
    }
    case 'section.boundary': {
      arity(1 + source.edges.length);
      const plane = read(0, 'plane');
      requireThat(plane.symbol === binding.plane);
      const edges = source.edges.map((edge, i) => {
        const value = read(i + 1, 'edge');
        requireThat(equal(value.edge, edge) && value.plane === plane.symbol && value.frame === plane.frame);
        return value;
      });
      output = boundary(source, plane, edges, spend);
      uses = [plane.symbol];
      break;
    }
    case 'area.fan-cross': {
      arity(1);
      const polygon = read(0, 'boundary');
      const i = binding.index;
      const origin = binding.origin ?? 0;
      requireThat(Number.isInteger(origin) && origin >= 0 && origin < polygon.cycle.length);
      const [p, q, r] = coordinateFanIndices(binding, polygon.cycle.length);
      requireThat(polygon.plane === binding.plane && Number.isInteger(i) && i >= 1 && i + 1 < polygon.cycle.length);
      spend(20);
      const value = vCross(
        vSub(polygon.cycle[q].position, polygon.cycle[p].position),
        vSub(polygon.cycle[r].position, polygon.cycle[p].position),
      );
      requireThat(radSign(vDot(value, polygon.normal)) > 0);
      output = {
        kind: 'vector',
        frame: polygon.frame,
        symbol: binding.symbol,
        role: 'fan',
        plane: polygon.plane,
        triangles: [i],
        ...(binding.origin !== undefined ? { fanOrigin: origin } : {}),
        value,
      };
      defines = [binding.symbol];
      uses = [polygon.plane];
      break;
    }
    case 'area.edge-cross': {
      arity(1);
      const polygon = read(0, 'boundary'),
        i = binding.index;
      requireThat(polygon.plane === binding.plane && Number.isInteger(i) && i >= 0 && i < polygon.cycle.length);
      spend(9);
      output = {
        kind: 'vector',
        frame: polygon.frame,
        symbol: binding.symbol,
        role: 'edge-cross',
        plane: polygon.plane,
        boundaryEdges: [i],
        value: vCross(polygon.cycle[i].position, polygon.cycle[(i + 1) % polygon.cycle.length].position),
      };
      defines = [binding.symbol];
      uses = [polygon.plane];
      break;
    }
    case 'vector.sum': {
      arity(2);
      const a = read(0, 'vector'),
        b = read(1, 'vector');
      requireThat(
        a.symbol === binding.first &&
          b.symbol === binding.second &&
          a.frame === b.frame &&
          a.plane &&
          a.plane === b.plane &&
          ((a.triangles?.length && b.triangles?.length) || (a.boundaryEdges?.length && b.boundaryEdges?.length)),
      );
      requireThat(['fan', 'edge-cross', 'sum'].includes(a.role) && ['fan', 'edge-cross', 'sum'].includes(b.role));
      requireThat(a.fanOrigin === b.fanOrigin);
      const first = a.triangles ?? a.boundaryEdges!,
        second = b.triangles ?? b.boundaryEdges!;
      requireThat(first[first.length - 1] + 1 === second[0]);
      spend(3);
      output = {
        kind: 'vector',
        frame: a.frame,
        symbol: binding.symbol,
        role: 'sum',
        plane: a.plane,
        ...(a.triangles
          ? { triangles: [...a.triangles, ...b.triangles!], ...(a.fanOrigin !== undefined ? { fanOrigin: a.fanOrigin } : {}) }
          : { boundaryEdges: [...a.boundaryEdges!, ...b.boundaryEdges!] }),
        value: vAdd(a.value, b.value),
      };
      defines = [binding.symbol];
      uses = [a.symbol, b.symbol];
      break;
    }
    case 'area.from-axis-trapezoid': {
      arity(1);
      const polygon = read(0, 'boundary');
      requireThat(!!source.regular && polygon.plane === binding.plane);
      spend(18);
      const trapezoid = axisTrapezoid(polygon);
      requireThat(trapezoid);
      const mean = radDiv(radAdd(...trapezoid.bases), radFromInt(2))!;
      const squared = radMul(radSquare(mean), trapezoid.heightSquared);
      output = { kind: 'area', plane: polygon.plane, frame: polygon.frame, squared, trapezoid };
      uses = [polygon.plane];
      break;
    }
    case 'area.from-cross': {
      arity(2);
      const polygon = read(0, 'boundary'),
        sum = read(1, 'vector');
      requireThat(
        polygon.plane === binding.plane &&
          sum.symbol === binding.sum &&
          sum.plane === polygon.plane &&
          sum.frame === polygon.frame &&
          ['fan', 'edge-cross', 'sum'].includes(sum.role),
      );
      requireThat(
        equal(
          sum.triangles ?? sum.boundaryEdges,
          sum.triangles
            ? Array.from({ length: polygon.cycle.length - 2 }, (_, i) => i + 1)
            : Array.from({ length: polygon.cycle.length }, (_, i) => i),
        ),
      );
      spend(6);
      const squared = radMul(vLenSq(sum.value), radDiv(RAD_ONE, radFromInt(4))!);
      requireThat(radSign(squared) > 0);
      output = { kind: 'area', plane: polygon.plane, frame: polygon.frame, squared };
      uses = [polygon.plane, sum.symbol];
      break;
    }
  }
  for (const symbol of defines) requireThat(symbol.startsWith('coord:') && !source.originalScene.points.some((p) => p.id === symbol));
  return { output, introduces, defines, uses };
}

export function replayCoordinate(
  source: CoordinateSource,
  candidate: CoordinateCandidate,
  options: { budget?: CoordinateBudget } = {},
): CoordinateReplayResult {
  let budget: CoordinateBudget | undefined;
  try {
    budget =
      options.budget ??
      (source.target.kind !== 'section' || Object.keys(source.divisions ?? {}).length ? new CoordinateBudget(candidate.limits) : undefined);
    budget?.beginReplay(candidate);
    if (!validateCoordinateSource(source, budget)) return { status: 'invalid', reason: 'source' };
    const limits = coordinateLimits(candidate.limits);
    if (!equal(candidate.limits, limits)) return { status: 'invalid', reason: 'limit' };
    const usage = { ...coordinateUsage() };
    const spend: CoordinateSpend = (n) => {
      if (usage.primitives + n > limits.primitives) throw new CoordinateLimitError('primitives');
      budget?.spend(n);
      usage.primitives += n;
    };
    const bound = (key: keyof CoordinateLimits, n: number) => {
      if (n > limits[key]) throw new CoordinateLimitError(key);
      if (key !== 'applications' && key !== 'candidates') budget?.bound(key, n);
      usage[key] = Math.max(usage[key], n);
    };
    bound('hullVertices', source.vertices.length);
    bound('hullEdges', source.edges.length);
    bound('points', source.originalScene.points.length);
    bound('candidates', 1);
    bound('applications', candidate.applications.length);
    if (
      candidate.source !== source.fingerprint ||
      !['box-native-fan', 'box-affine-defined-fan', 'box-parallelogram', 'polygon-vector-area', 'axis-trapezoid'].includes(candidate.recipe)
    )
      return { status: 'invalid', reason: 'source' };
    const checked = new Map<string, CoordinateApplication>(),
      depths = new Map<string, number>(),
      ancestry = new Map<string, Set<string>>(),
      symbols = new Map<string, string>(),
      introductions = new Set<string>();
    let cost = 0;
    const general = candidate.applications.some(
      (app) => app.binding.kind === 'length.from-source' || app.binding.kind === 'regular.frame' || app.binding.kind === 'point.affine',
    );
    for (const app of candidate.applications) {
      if (app.source !== source.fingerprint || app.id !== coordinateApplicationId(app.binding) || checked.has(app.id))
        return { status: 'invalid', reason: 'identity' };
      const inputs: CoordinateOutput[] = [],
        ancestors = new Set<string>();
      let depth = 1;
      for (const ref of app.premises) {
        spend(1);
        const prior = checked.get(ref.app);
        if (!prior || prior.output.kind !== ref.kind || !equal(Object.keys(ref).sort(compare), ['app', 'kind']))
          return { status: 'invalid', reason: 'premise' };
        inputs.push(prior.output);
        ancestors.add(prior.id);
        for (const ancestor of ancestry.get(prior.id)!) {
          spend(1);
          ancestors.add(ancestor);
        }
        depth = Math.max(depth, depths.get(prior.id)! + 1);
      }
      bound('depth', depth);
      const result = evaluateCoordinate(source, app.binding, inputs, spend);
      if (!equal(result, { output: app.output, introduces: app.introduces, defines: app.defines, uses: app.uses }))
        return { status: 'invalid', reason: 'operation' };
      for (const used of result.uses)
        if (!symbols.has(used) || !ancestors.has(symbols.get(used)!)) return { status: 'invalid', reason: 'ancestry' };
      for (const defined of result.defines) {
        if (symbols.has(defined)) return { status: 'invalid', reason: 'ancestry' };
        symbols.set(defined, app.id);
      }
      for (const point of result.introduces) {
        if (introductions.has(point)) return { status: 'invalid', reason: 'ancestry' };
        introductions.add(point);
      }
      bound('points', source.originalScene.points.length + introductions.size);
      if (result.output.kind === 'boundary') bound('sectionCorners', result.output.cycle.length);
      checked.set(app.id, app);
      depths.set(app.id, depth);
      ancestry.set(app.id, ancestors);
      cost +=
        (app.binding.kind === 'regular.base'
          ? source.regular!.n - 1 + (source.regular!.origin === 'center' || source.regular!.kind === 'pyramid' ? source.regular!.n : 0)
          : coordinateOperationCost(app.binding.kind, !general)) +
        result.introduces.length * 2;
    }
    const root = checked.get(candidate.root.app);
    if (
      candidate.root.kind !== 'area' ||
      !root ||
      root.output.kind !== 'area' ||
      !equal(Object.keys(candidate.root).sort(compare), ['app', 'kind'])
    )
      return { status: 'invalid', reason: 'target' };
    if (ancestry.get(root.id)!.size + 1 !== checked.size) return { status: 'invalid', reason: 'ancestry' };
    const expectedRecipe =
      root.binding.kind === 'area.from-axis-trapezoid'
        ? 'axis-trapezoid'
        : candidate.applications.some((app) => app.binding.kind === 'area.edge-cross')
          ? 'polygon-vector-area'
          : root.binding.kind === 'area.from-parallelogram'
            ? 'box-parallelogram'
            : source.target.kind === 'section' && !Object.keys(source.divisions ?? {}).length
              ? 'box-native-fan'
              : 'box-affine-defined-fan';
    if (candidate.recipe !== expectedRecipe) return { status: 'invalid', reason: 'target' };
    const polygon = candidate.applications.find((app) => app.output.kind === 'boundary')?.output;
    const plane = candidate.applications.find((app) => app.output.kind === 'plane')?.output;
    if (polygon?.kind !== 'boundary' || plane?.kind !== 'plane' || root.output.plane !== plane.symbol)
      return { status: 'invalid', reason: 'target' };
    // A separate geometry oracle can reject the finished certificate, but supplies no premise.
    spend(source.edges.length * 32 + polygon.cycle.length * 32);
    const oracle = crossSection(
      source.faces.map((face) => face.map((p) => source.points[p].position)),
      { point: source.points[coordinateAnchor(coordinateDefinition(source.target))].position, normal: plane.normal },
    );
    if (
      !oracle.ok ||
      oracle.section.kind !== 'polygon' ||
      !radEq(oracle.section.area.underRoot, root.output.squared) ||
      oracle.section.polygon.length !== polygon.cycle.length ||
      !oracle.section.polygon.every((p) => polygon.cycle.some((c) => vEq(c.position, p)))
    )
      return { status: 'invalid', reason: 'oracle' };
    return {
      status: 'ok',
      proof: immutable({
        source,
        candidate,
        applications: candidate.applications,
        cost,
        usage,
        value: { squared: root.output.squared, exact: radSqrt(root.output.squared) },
      }),
    };
  } catch (error) {
    if (error instanceof CoordinateLimitError) budget?.recordCap(error.cap);
    return { status: 'invalid', reason: error instanceof CoordinateLimitError ? 'limit' : 'operation' };
  }
}

/** Independent batch verification shares one ledger; no candidate can reset request caps. */
export function replayCoordinateCandidates(
  source: CoordinateSource,
  candidates: readonly CoordinateCandidate[],
  limits: Partial<CoordinateLimits> = {},
  options: { budget?: CoordinateBudget } = {},
): CoordinateBatchReplayResult {
  let budget: CoordinateBudget;
  try {
    budget = options.budget ?? new CoordinateBudget(limits);
    budget.constrain(limits);
  } catch (error) {
    if (error instanceof CoordinateLimitError) options.budget?.recordCap(error.cap);
    return { status: 'invalid', reason: 'limit', usage: options.budget?.usage ?? coordinateUsage() };
  }
  try {
    if (
      !candidates.length ||
      candidates.length > budget.limits.candidates ||
      new Set(candidates.map(coordinateCandidateKey)).size !== candidates.length
    )
      return { status: 'invalid', reason: 'candidates', usage: budget.usage };
  } catch {
    return { status: 'invalid', reason: 'candidates', usage: budget.usage };
  }
  const proofs = [];
  for (const candidate of candidates) {
    const result = replayCoordinate(source, candidate, { budget });
    if (result.status !== 'ok') return { ...result, usage: budget.usage };
    if (proofs.length && !radEq(proofs[0].value.squared, result.proof.value.squared))
      return { status: 'invalid', reason: 'area', usage: budget.usage };
    proofs.push(result.proof);
  }
  return { status: 'ok', proofs, usage: budget.usage };
}
