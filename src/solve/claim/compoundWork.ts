import { hexagonalPrismMidlevelFrame } from '../rules/hexagonalPrismMidlevel';
import { isoscelesTrapezoidRoles } from '../rules/isoscelesTrapezoidAltitude';
/** Audited semantic work hidden inside compound school rules, independent of their printed rows. */
import { vAdd, vDot, vEq, vScale, vSub, type V3 } from '../../math/vec3';
import { extendedCutTriangle } from './trihedralCorner';
import { resolvePlane, resolvePoint } from './truth';
import { radDiv } from '../../math/rad';
import type { AngleTarget, Application, Claim, ProofSnapshot, RuleId, EvidenceRef } from './types';

export interface CompoundWork {
  readonly angles?: readonly AngleTarget[];
  readonly scalarReadings?: readonly number[];
  readonly lengths: readonly (readonly [V3, V3])[];
  readonly ratios?: readonly { readonly numerator: readonly [V3, V3]; readonly denominator: readonly [V3, V3] }[];
  readonly lines: readonly (readonly [V3, V3])[];
  readonly points: readonly V3[];
  /** A projection foot needs its own construction unless retained evidence identifies it. */
  readonly projectionPoints?: readonly { readonly point: string; readonly plane: string }[];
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
  'distance.central-symmetry',
  'distance.parallel-line',
  'distance.lines-parallel',
  'distance.lines-plane',
  'angle.equilateral',
  'angle.equilateral-median',
  'angle.scaled-rays',
  'angle.lines',
  'angle.line-plane-section',
  'angle.planes',
  'angle.linear-dihedral',
  'angle.dihedral-realization',
  'angle.dihedral-half-plane',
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
    case 'section.hexagonal-prism-midlevel': {
      const { axis, diagonal, level, midpoint, mirrored } = hexagonalPrismMidlevelFrame(b);
      return {
        ...NONE,
        lines: [axis, diagonal, level, mirrored].map(([a, b]) => [p(a), p(b)]),
        projectionPoints: [{ point: midpoint, plane: b.basePlane }],
        techniques: ['projection.division', 'regular.parallel-chords', 'section.parallel-membership'],
      };
    }
    case 'area.isosceles':
      return { ...NONE, techniques: ['metric.isosceles-altitude', 'area.base-altitude'] };
    case 'pyramid.projected-median-length': {
      const median = [p(b.vertex), p(b.midpoint)] as const;
      const rise = [p(b.point), p(b.projection)] as const;
      const run = [p(b.projection), p(b.midpoint)] as const;
      return {
        ...NONE,
        lengths: [median, rise, run],
        lines: [median, rise, run, [p(b.apex), p(b.centre)]],
        techniques: [
          'regular.side-altitude',
          'similarity.parallel-division',
          'section.division-solve',
          'metric.division-length',
          'perpendicular.plane-direction',
          'parallel.perpendicular-transfer',
          'metric.pythagoras',
        ],
      };
    }
    case 'metric.congruent-corner-cuts':
      return {
        ...NONE,
        angles: b.carriers.map(([at], i) => ({ kind: 'rays', at, first: b.chords[i][0], second: b.chords[i][1] })),
        lengths: b.carriers.flatMap(([at], i) => b.chords[i].map((point) => [p(at), p(point)] as const)),
        techniques: ['metric.division-length', 'angle.equilateral', 'metric.congruent-corner-cuts', 'length.cosine'],
      };
    case 'metric.equilateral-cevians':
      return {
        ...NONE,
        angles: [{ kind: 'rays', at: b.base[0], first: b.point, second: b.apexes[0] }],
        techniques: ['metric.division-length', 'angle.equilateral', 'length.cosine', 'section.congruent-cevians'],
      };
    case 'area.projected-right-triangle':
      return {
        ...NONE,
        lengths: [
          [p(b.vertex), p(b.foot)],
          [p(b.projection), p(b.foot)],
        ],
        lines: [
          [p(b.vertex), p(b.foot)],
          [p(b.projection), p(b.foot)],
        ],
        techniques: ['metric.pythagoras', 'metric.right-triangle-altitude', 'area.base-altitude'],
      };
    case 'relation.divided-chords-unequal':
      return {
        ...NONE,
        lengths: [b.firstChord.map(p) as unknown as readonly [V3, V3], b.secondChord.map(p) as unknown as readonly [V3, V3]],
        angles: [
          { kind: 'rays', at: b.first[0], first: b.first[1], second: b.first[2] },
          { kind: 'rays', at: b.second[0], first: b.second[1], second: b.second[2] },
        ],
        techniques: ['angle.cosine', 'length.cosine', 'angle.cosine', 'length.cosine'],
      };
    case 'distance.share-scale': {
      const plane = resolvePlane(snapshot, b.plane);
      if (!plane) throw Error('Missing compound projection plane');
      const point = p(b.point),
        amount = radDiv(vDot(plane.normal, vSub(point, plane.point)), vDot(plane.normal, plane.normal));
      if (!amount) throw Error('Undefined compound projection foot');
      const foot = vSub(point, vScale(plane.normal, amount));
      // The projection lemma abbreviates the same foot, parallel and similar
      // triangles as the explicit construction, then invokes the affine reading.
      return {
        scalarReadings: app.outputs.flatMap((claim, index) => (claim.kind === 'distance-sq' ? [index] : [])),
        lengths: [[point, foot]],
        lines: [
          [point, foot],
          [p(b.a), foot],
        ],
        points: [],
        projectionPoints: [{ point: b.point, plane: b.plane }],
        techniques: ['similarity.parallel-division', 'perpendicular.parallel-normal', 'distance.from-foot', 'projection.parallel-division'],
      };
    }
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
    case 'metric.isosceles-trapezoid-altitude':
      return {
        ...NONE,
        lengths: [
          [p(b.vertex), p(b.foot)],
          [p(isoscelesTrapezoidRoles(b)!.near), p(b.foot)],
        ],
        techniques: ['metric.isosceles-altitude', 'metric.pythagoras-leg'],
      };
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
    case 'area.square-face-diagonals':
      return {
        ...NONE,
        lengths: [[p(b.reference[0]), p(b.reference[1])]],
        techniques: ['metric.pythagoras', 'area.equilateral'],
      };
    case 'section.parallel-edge-cuts':
      return { ...NONE, techniques: ['section.thales-converse', 'parallel.transitive'] };
    case 'section.area-three-similar-cuts': {
      const outer = extendedCutTriangle(b, p);
      return {
        ...NONE,
        points: outer,
        lines: outer.map((vertex, at) => [vertex, outer[(at + 1) % 3]]),
        techniques: ['section.area-homothety', 'section.area-triangle-cuts'],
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

/** The same semantic consumers govern displayed and audited intermediate length evaluations. */
export function needsLengthEvaluation(
  app: Application,
  proof: { readonly applications: readonly Application[]; readonly root: EvidenceRef },
): boolean {
  const squareConsumers = new Set<RuleId>([
    'metric.pythagoras',
    'metric.pythagoras-leg',
    'metric.right-triangle-altitude',
    'metric.isosceles-altitude',
    'area.heron',
    'area.projected-right-triangle',
    'distance.from-foot',
    'distance.perpendicular',
  ]);
  return app.outputs.some(
    (claim, output) =>
      claim.kind === 'length-sq' &&
      ((proof.root.app === app.id && proof.root.output === output) ||
        proof.applications.some(
          (consumer) => !squareConsumers.has(consumer.rule) && consumer.premises.some((ref) => ref.app === app.id && ref.output === output),
        )),
  );
}
