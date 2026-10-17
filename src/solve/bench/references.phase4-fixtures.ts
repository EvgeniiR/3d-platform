/** Independent authored problems, pending product integration. No library or solver output is a source. */
import { RAD_ONE, RAD_ZERO, radMul, radSub, type Rad } from '../../math/rad';
import { v3, vAdd, vScale, vSub, type V3 } from '../../math/vec3';
import { q, need } from './references.geometry';

type NativeRole = 'A' | 'B' | 'C' | 'D' | 'A1' | 'B1' | 'C1' | 'D1';
export interface Phase4Source {
  /** Null deliberately represents an unauthorised coordinate-only lookalike in authority checks. */
  readonly template: 'cube' | 'box' | null;
  readonly dimensions: readonly [Rad, Rad, Rad];
  readonly native: Readonly<Record<NativeRole, string>>;
  readonly divisions: readonly { readonly point: string; readonly a: string; readonly b: string; readonly share: Rad }[];
  readonly selections: Readonly<Record<string, readonly string[]>>;
  readonly scale: 'plain' | 'a';
}
export interface Phase4Fixture {
  readonly id: string;
  readonly source: Phase4Source;
  readonly points: Readonly<Record<string, V3>>;
  readonly bodies: Readonly<Record<string, readonly string[]>>;
}

/** Coordinate witness only: dimensions and directed definitions, never a school premise generator. */
export function phase4Coordinates(source: Phase4Source): Readonly<Record<string, V3>> {
  const [x, y, z] = source.dimensions,
    o = RAD_ZERO;
  const positions: Record<NativeRole, V3> = {
    A: v3(o, o, o),
    B: v3(x, o, o),
    C: v3(x, y, o),
    D: v3(o, y, o),
    A1: v3(o, o, z),
    B1: v3(x, o, z),
    C1: v3(x, y, z),
    D1: v3(o, y, z),
  };
  const points: Record<string, V3> = {};
  for (const role of Object.keys(positions) as NativeRole[]) points[source.native[role]] = positions[role];
  const unresolved = [...source.divisions];
  while (unresolved.length) {
    const at = unresolved.findIndex(({ a, b }) => points[a] && points[b]);
    if (at < 0) throw new Error('Unresolved authored division');
    const [definition] = unresolved.splice(at, 1);
    if (points[definition.point]) throw new Error('Repeated authored point');
    const a = need(points[definition.a], 'missing division endpoint');
    const b = need(points[definition.b], 'missing division endpoint');
    points[definition.point] = vAdd(a, vScale(vSub(b, a), definition.share));
  }
  return points;
}

function fixture(
  id: string,
  template: 'cube' | 'box',
  parts = false,
  factor = 1,
  reverse = false,
  scale: Phase4Source['scale'] = 'plain',
): Phase4Fixture {
  const lengths = template === 'cube' ? [6, 6, 6] : [6, 8, 10];
  const shares = template === 'cube' ? [q(1, 2), q(1, 2), q(1, 2)] : [q(1, 2), q(1, 3), q(1, 4)];
  const source: Phase4Source = {
    template,
    dimensions: [radMul(q(lengths[0]), q(factor)), radMul(q(lengths[1]), q(factor)), radMul(q(lengths[2]), q(factor))],
    native: { A: 'A', B: 'B', C: 'C', D: 'D', A1: 'A1', B1: 'B1', C1: 'C1', D1: 'D1' },
    divisions: parts
      ? ['P', 'Q', 'R'].map((point, i) => ({
          point,
          a: reverse ? ['B', 'D', 'A1'][i] : 'A',
          b: reverse ? 'A' : ['B', 'D', 'A1'][i],
          share: reverse ? radSub(RAD_ONE, shares[i]) : shares[i],
        }))
      : [],
    selections: parts ? { W: ['A', 'B', 'D', 'A1'], S: ['A', 'P', 'Q', 'R'], H: ['B', 'D', 'A1', 'P', 'Q', 'R'] } : {},
    scale,
  };
  return { id, source, points: phase4Coordinates(source), bodies: source.selections };
}

export const PERPENDICULAR_FIXTURES: readonly Phase4Fixture[] = [
  fixture('perpendicular-cube', 'cube'),
  fixture('perpendicular-box', 'box'),
];
export const PART_FIXTURES: readonly Phase4Fixture[] = [
  fixture('parts-box', 'box', true),
  fixture('parts-cube', 'cube', true),
  fixture('parts-box-double', 'box', true, 2),
  fixture('parts-cube-triple', 'cube', true, 3),
  fixture('parts-box-reversed', 'box', true, 1, true),
  fixture('parts-box-symbolic', 'box', true, 1, false, 'a'),
];
