/** Audited semantic work hidden inside compound school rules, independent of their printed rows. */
import { vAdd, vEq, vSub, type V3 } from '../../math/vec3';
import { resolvePoint } from './truth';
import type { AngleTarget, Application, Claim, ProofSnapshot, RuleId } from './types';

export interface CompoundWork {
  readonly angles?: readonly AngleTarget[];
  readonly scalarReadings?: readonly number[];
  readonly lengths: readonly (readonly [V3, V3])[];
  readonly ratios?: readonly { readonly numerator: readonly [V3, V3]; readonly denominator: readonly [V3, V3] }[];
  readonly lines: readonly (readonly [V3, V3])[];
  readonly points: readonly V3[];
  /** Primitive technique prices normalize macro packaging, with the same curriculum checks. */
  readonly techniques?: readonly RuleId[];
}
const NONE: CompoundWork = { lengths: [], lines: [], points: [] };
const READINGS = new Set<RuleId>([
  'section.division-scale',
  'section.scale-as-division',
  'section.midline-median',
  'section.thales',
  'section.triangle-scale',
  'projection.division',
  'projection.parallel-division',
  'section.parallel-division-transfer',
  'parallel.midpoint-transfer',
  'section.equal-length',
  'metric.equal-segment',
  'distance.equal-transfer',
  'distance.parallel-line',
  'distance.lines-parallel',
  'distance.lines-plane',
  'angle.equilateral',
  'angle.scaled-rays',
  'angle.lines',
  'angle.line-plane-section',
  'angle.planes',
  'angle.linear-dihedral',
  'angle.dihedral-realization',
  'angle.rays-directions',
  'angle.lines-directions',
  'area.native-congruent-faces',
]);
/** Reinterpreting an established value or transporting equality is reasoning, without another evaluation. */
export function isScalarReading(app: Application): boolean {
  return READINGS.has(app.rule);
}

export function compoundWork(
  snapshot: ProofSnapshot,
  app: Application,
  needed: readonly Claim[],
  position = (id: string) => resolvePoint(snapshot, id),
): CompoundWork {
  const p = (id: string): V3 => {
    const point = position(id);
    if (!point) throw Error('Undefined compound construction point');
    return point;
  };
  const b = app.binding;
  switch (b.kind) {
    case 'classification.cube-equator':
      return {
        ...NONE,
        lengths: [
          [p(b.equator[0]), p(b.equator[2])],
          [p(b.equator[1]), p(b.equator[3])],
        ],
        lines: [
          [p(b.equator[0]), p(b.equator[2])],
          [p(b.equator[1]), p(b.equator[3])],
        ],
      };
    case 'classification.cube-poles':
      return { ...NONE, lines: [[p(b.poles[0]), p(b.poles[1])]] };
    case 'classification.cube-centre-edges': {
      const f = snapshot.figure;
      if (f?.kind !== 'box') throw Error('Missing cube for midpoint edge argument');
      // Twelve midline transfers and the representative face-diagonal Pythagorean
      // calculation are charged independently of the single printed metric step.
      return {
        ...NONE,
        lengths: [[p(f.top[0]), p(f.top[2])]],
        lines: [
          [p(f.bottom[1]), p(f.top[0])],
          [p(f.bottom[1]), p(f.top[2])],
          [p(f.top[0]), p(f.top[2])],
        ],
      };
    }

    case 'metric.parallel-heights': {
      const first = p(b.first),
        helper = p(b.helper),
        second = p(b.second);
      if (vEq(helper, second)) return { ...NONE, lines: [[first, second]], techniques: ['metric.equal-segment'] };
      return {
        lengths: [[helper, second]],
        lines: [
          [first, helper],
          [helper, second],
        ],
        points: [],
        techniques: ['metric.division-pair', 'metric.pythagoras'],
      };
    }
    case 'metric.perpendicular-offset-length': {
      const point = p(b.point),
        second = p(b.second);
      // The rectangle corner lies on the second axis, at the first offset's height.
      const helper = vAdd(p(b.corner), vSub(point, p(b.first)));
      if (vEq(helper, second)) return { ...NONE, lines: [[point, second]], techniques: ['metric.equal-segment'] };
      return {
        lengths: [[helper, second]],
        lines: [
          [point, helper],
          [helper, second],
        ],
        points: [helper],
        techniques: ['metric.division-pair', 'metric.pythagoras'],
      };
    }
    case 'metric.foot-line-lengths': {
      const height = needed.some((claim) => claim.kind === 'length-sq' || claim.kind === 'on-line');
      return {
        ...NONE,
        lengths: [[p(b.a), p(b.foot)]],
        angles: [{ kind: 'rays', at: b.a, first: b.point, second: b.b }],
        scalarReadings: app.outputs.flatMap((claim, index) => (claim.kind === 'division' ? [index] : [])),
        techniques: height ? ['angle.cosine', 'metric.pythagoras-leg'] : ['angle.cosine'],
      };
    }
    case 'section.area-parallelogram':
      return { ...NONE, angles: [{ kind: 'rays', at: b.cycle[1], first: b.cycle[0], second: b.cycle[2] }] };
    case 'metric.right-triangle-offset-altitude':
      return {
        ...NONE,
        ratios: [{ numerator: [p(b.right), p(b.b)], denominator: [p(b.a), p(b.b)] }],
        techniques: ['section.triangle-scale', 'section.scale-length'],
      };
    default:
      return NONE;
  }
}
