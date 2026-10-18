/**
 * Independent coordinate witnesses for the reference skeletons. No solver is called and neither
 * the book's expected answer nor reference prose is parsed. These checks establish truth of the
 * listed assertions only; they do not replay school rules or certify pedagogical completeness.
 */
import { footOnLine, planeFromPoints, type Plane } from '../../geometry/section';
import { radDiv, radEq, radFromRat, radIsZero, radMul, radMulRat, radSign, radSquare, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vMid, vParallel, vScale, vSub, vTriple, type V3 } from '../../math/vec3';
import { resolveBodies } from '../../model/bodies';
import { resolveScene } from '../../model/resolveScene';
import { findLibraryTask, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import type { TeacherReference } from './references';
import { validateExactEvidence } from './references.exact';

export interface ReferenceCheck {
  readonly claim: string;
  readonly role: 'construction' | 'intermediate' | 'answer';
  readonly holds: boolean;
}

function required<T>(value: T | null | undefined, description: string): T {
  if (value === null || value === undefined) throw new Error(`Reference validation: ${description}`);
  return value;
}

const q = (n: number, d = 1): Rad => radFromRat(rat(n, d));
const quotient = (a: Rad, b: Rad): Rad => required(radDiv(a, b), 'exact quotient unavailable');
const lengthSquared = (a: V3, b: V3): Rad => vLenSq(vSub(b, a));
const areaSquared = (a: V3, b: V3, c: V3): Rad => radMulRat(vLenSq(vCross(vSub(b, a), vSub(c, a))), rat(1, 4));
const volumeSquared = (a: V3, b: V3, c: V3, d: V3): Rad => radMulRat(radSquare(vTriple(vSub(b, a), vSub(c, a), vSub(d, a))), rat(1, 36));
const plane = (a: V3, b: V3, c: V3): Plane => required(planeFromPoints(a, b, c), 'degenerate plane');
const distanceSquared = (point: V3, to: Plane): Rad => quotient(radSquare(vDot(vSub(point, to.point), to.normal)), vLenSq(to.normal));
const perpendicular = (u: V3, v: V3): boolean => !vIsZero(u) && !vIsZero(v) && radIsZero(vDot(u, v));

/**
 * Re-evaluates every check, including the final value, against source problem geometry.
 * An optional source is useful for testing corruption; it is not an alternative source of answers.
 * Missing/unsupported or degenerate data throws rather than silently validating an empty check list.
 */
export function validateReference(
  reference: TeacherReference,
  source: LibraryTask = required(findLibraryTask(reference.task), `unknown task ${reference.task}`),
): ReferenceCheck[] {
  if (source.id !== reference.task) throw new Error('Reference validation: task identity mismatch');
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw new Error(`Reference validation: ${loaded.error}`);
  const resolved = resolveScene(loaded.loaded.scene);
  if (resolved.errors.length) throw new Error('Reference validation: unresolved source points');
  const points = new Map(resolved.valid.map((point) => [point.name, point.position]));
  if (reference.evidence) {
    const bodies = new Map(
      resolveBodies(loaded.loaded.scene, resolved).map((body) => [body.id, required(body.geometry, 'unresolved source body')]),
    );
    return validateExactEvidence(reference, source, points, bodies);
  }
  if (!('squared' in reference.expected)) throw new Error('Reference validation: qualitative answers need typed evidence');
  const p = (name: string): V3 => required(points.get(name), `missing point ${name}`);
  const checks: ReferenceCheck[] = [];
  const check = (claim: string, holds: boolean, role: ReferenceCheck['role'] = 'intermediate'): void => {
    checks.push({ claim, role, holds });
  };
  const equal = (claim: string, value: Rad, expected: Rad): void => check(claim, radEq(value, expected));
  const len = (claim: string, a: V3, b: V3, expectedSquared: number, denominator = 1): void =>
    equal(claim, lengthSquared(a, b), q(expectedSquared, denominator));
  const foot = (name: string, from: V3, a: V3, b: V3, target: Plane): V3 => {
    const h = required(footOnLine(from, a, b), `cannot construct ${name}`);
    check(`${name} lies on the specified line`, vParallel(vSub(h, a), vSub(b, a)), 'construction');
    check(`${name} lies in the target plane`, radIsZero(vDot(vSub(h, target.point), target.normal)), 'construction');
    check(`${name} is the perpendicular foot on the plane`, !vEq(h, from) && vParallel(vSub(from, h), target.normal), 'construction');
    return h;
  };
  const slot = (key: string, count: number): V3[] => {
    const names = source.slots[key];
    if (!Array.isArray(names) || names.length !== count) throw new Error(`Reference validation: unsupported ${key} slot`);
    return names.map(p);
  };
  const [a, b, c] = slot('plane', 3);
  const target = plane(a, b, c);
  check('The reference method is advertised by the source task', !!source.methods?.includes(reference.method));
  const a0 = p('A');
  const b0 = p('B');
  const c0 = p('C');

  switch (reference.task) {
    case 'school-pyramid4-far-vertex-face-distance':
    case 'school-pyramid4-centre-face-distance': {
      const s = p('S');
      const o = vMid(a0, c0);
      const m = vMid(a0, b0);
      check('O is also the midpoint of BD', vEq(o, vMid(b0, p('D'))), 'construction');
      if (reference.task === 'school-pyramid4-centre-face-distance') {
        check('The given O is the centre used in the construction', vEq(p('O'), o), 'construction');
      }
      len('AB = 6', a0, b0, 36);
      len('SO = 4', s, o, 16);
      len('OM = 3', o, m, 9);
      len('SM = 5', s, m, 25);
      check('SO is perpendicular to the base', vParallel(vSub(s, o), plane(a0, b0, c0).normal));
      check('AB is perpendicular to OM and SO', perpendicular(vSub(b0, a0), vSub(m, o)) && perpendicular(vSub(b0, a0), vSub(s, o)));
      const h = foot('H', o, s, m, target);
      len('OH = 12/5', o, h, 144, 25);
      equal('The foot lies on segment SM (SH/SM = 16/25)', quotient(vDot(vSub(h, s), vSub(m, s)), lengthSquared(s, m)), q(16, 25));
      equal('S(CAB) = 18', areaSquared(c0, a0, b0), q(324));
      equal('S(SAB) = 15', areaSquared(s, a0, b0), q(225));
      equal('V(SCAB) = 24, independently of the sought height', volumeSquared(s, c0, a0, b0), q(576));
      equal('Squared distances of C and O to SAB have ratio 4', distanceSquared(c0, target), radMulRat(distanceSquared(o, target), rat(4)));
      break;
    }
    case 'school-prism3-oblique-plane-distance':
    case 'school-prism3-distance-side-face': {
      const a1 = p('A1');
      const b1 = p('B1');
      const c1 = p('C1');
      const m = vMid(a0, b0);
      const n = vMid(a1, b1);
      len('AB = 6', a0, b0, 36);
      len('AC = BC = 6 (AC)', a0, c0, 36);
      len('AC = BC = 6 (BC)', b0, c0, 36);
      len('AM = 3', a0, m, 9);
      len('CM = NC₁ = 3sqrt(3) (CM)', c0, m, 27);
      len('CM = NC₁ = 3sqrt(3) (NC₁)', n, c1, 27);
      len('MN = AA₁ = 8 (MN)', m, n, 64);
      len('MN = AA₁ = 8 (AA₁)', a0, a1, 64);
      check('MNC₁C is a parallelogram', vEq(vSub(n, m), vSub(c1, c0)), 'construction');
      check('MNC₁C is right at M', perpendicular(vSub(n, m), vSub(c0, m)));
      check('AB is perpendicular to MC and MN', perpendicular(vSub(b0, a0), vSub(c0, m)) && perpendicular(vSub(b0, a0), vSub(n, m)));
      if (reference.task === 'school-prism3-distance-side-face') {
        const h = foot('M', c0, a0, b0, target);
        check('The perpendicular foot is the constructed midpoint M', vEq(h, m), 'construction');
      } else {
        const h = foot('H', n, m, c1, target);
        len('MC₁ = sqrt(91)', m, c1, 91);
        len('NH = 24sqrt(273)/91', n, h, 1728, 91);
        equal('H is on segment MC₁ (MH/MC₁ = 64/91)', quotient(vDot(vSub(h, m), vSub(c1, m)), lengthSquared(m, c1)), q(64, 91));
        check('A₁N is parallel to AB', vParallel(vSub(n, a1), vSub(b0, a0)));
        equal('A₁ and N are at the same distance from ABC₁', distanceSquared(a1, target), distanceSquared(n, target));
        check('C₁N is perpendicular to plane ABB₁', vParallel(vSub(c1, n), plane(a0, b0, b1).normal));
        equal('S(AA₁B) = 24', areaSquared(a0, a1, b0), q(576));
        equal('S(ABC₁) = 3sqrt(91)', areaSquared(a0, b0, c1), q(819));
        equal('V(A₁ABC₁) = 24sqrt(3), independently of the sought height', volumeSquared(a1, a0, b0, c1), q(1728));
      }
      break;
    }
    case 'cube-distance-point-plane':
    case 'cube-line-plane': {
      const d = p('D');
      const a1 = p('A1');
      const c1 = p('C1');
      const m = vMid(b0, d);
      check('M is the intersection of the base diagonals', vEq(m, vMid(a0, c0)), 'construction');
      len('AM = MC = 2sqrt(2) (AM)', a0, m, 8);
      len('AM = MC = 2sqrt(2) (MC)', m, c0, 8);
      len('CC₁ = AA₁ = 4 (CC₁)', c0, c1, 16);
      len('CC₁ = AA₁ = 4 (AA₁)', a0, a1, 16);
      len('MC₁ = 2sqrt(6)', m, c1, 24);
      check('BD is perpendicular to plane ACC₁', vParallel(vSub(d, b0), plane(a0, c0, c1).normal));
      if (reference.task === 'cube-distance-point-plane') {
        const h = foot('H', a0, m, c1, target);
        equal(
          'H is beyond M away from C₁ (directed MH/MC₁ = -1/3)',
          quotient(vDot(vSub(h, m), vSub(c1, m)), lengthSquared(m, c1)),
          q(-1, 3),
        );
        len('AH = 4sqrt(3)/3', a0, h, 16, 3);
        equal('S(AMC₁) = 4sqrt(2)', areaSquared(a0, m, c1), q(32));
        equal('S(ABD) = 8', areaSquared(a0, b0, d), q(64));
        equal('V(ABDC₁) = 32/3, independently of the sought height', volumeSquared(a0, b0, d, c1), q(1024, 9));
        for (const [x, y] of [
          [b0, d],
          [b0, c1],
          [d, c1],
        ])
          len('Each side of triangle BDC₁ is 4sqrt(2)', x, y, 32);
        equal('S(BDC₁) = 8sqrt(3)', areaSquared(b0, d, c1), q(192));
      } else {
        const section = plane(a0, c0, c1);
        check('AA₁ is parallel to CC₁', vParallel(vSub(a1, a0), vSub(c1, c0)));
        check('The section plane is perpendicular to BDC₁', perpendicular(section.normal, target.normal));
        check(
          'The common line OC₁ belongs to both distinct planes',
          radIsZero(vDot(vSub(m, target.point), target.normal)) &&
            radIsZero(vDot(vSub(c1, target.point), target.normal)) &&
            radIsZero(vDot(vSub(m, section.point), section.normal)) &&
            !vEq(m, c1),
          'construction',
        );
        check('O is not the perpendicular foot from C to BDC₁', !vParallel(vSub(m, c0), target.normal));
        equal('tan²(angle CC₁O) = CO²/CC₁² = 1/2', quotient(lengthSquared(c0, m), lengthSquared(c0, c1)), q(1, 2));
        equal('sin²(angle CC₁O) = CO²/OC₁² = 1/3', quotient(lengthSquared(c0, m), lengthSquared(m, c1)), q(1, 3));
      }
      break;
    }
    case 'school-box-distance-diagonal-plane': {
      const d = p('D');
      const a1 = p('A1');
      const b1 = p('B1');
      const c1 = p('C1');
      check('AB₁ is parallel to DC₁', vParallel(vSub(b1, a0), vSub(c1, d)));
      check('B₁ lies in plane ADC₁', radIsZero(vDot(vSub(b1, target.point), target.normal)), 'construction');
      check('AD is perpendicular to AB and AA₁', perpendicular(vSub(d, a0), vSub(b0, a0)) && perpendicular(vSub(d, a0), vSub(a1, a0)));
      const h = foot('H', b0, a0, b1, target);
      equal('H lies on segment AB₁ (AH/AB₁ = 1/17)', quotient(vDot(vSub(h, a0), vSub(b1, a0)), lengthSquared(a0, b1)), q(1, 17));
      len('AB = 3', a0, b0, 9);
      len('BB₁ = 12', b0, b1, 144);
      len('AB₁ = 3sqrt(17)', a0, b1, 153);
      equal('S(ABB₁) = 18', areaSquared(a0, b0, b1), q(324));
      len('BH = 12sqrt(17)/17', b0, h, 144, 17);
      break;
    }
    case 'school-box-distance-intercepts': {
      const d = p('D');
      const a1 = p('A1');
      len('AB = 3', a0, b0, 9);
      len('AD = 4', a0, d, 16);
      len('AA₁ = 12', a0, a1, 144);
      equal('S(ABD) = 6', areaSquared(a0, b0, d), q(36));
      equal('V(ABDA₁) = 24, independently of the sought height', volumeSquared(a0, b0, d, a1), q(576));
      len('BD² = 25', b0, d, 25);
      len('BA₁² = 153', b0, a1, 153);
      len('DA₁² = 160', d, a1, 160);
      equal('S(BDA₁)² = 936', areaSquared(b0, d, a1), q(936));
      break;
    }
    case 'cube-section-triangle': {
      const d = p('D');
      const a1 = p('A1');
      const corners = [b0, d, a1];
      // Enumerate the cube's twelve edges independently of the section solver. Every plane/edge
      // intersection must be one of the claimed corners, and every claimed corner must be reached.
      const edges = [
        ['A', 'B'],
        ['B', 'C'],
        ['C', 'D'],
        ['D', 'A'],
        ['A1', 'B1'],
        ['B1', 'C1'],
        ['C1', 'D1'],
        ['D1', 'A1'],
        ['A', 'A1'],
        ['B', 'B1'],
        ['C', 'C1'],
        ['D', 'D1'],
      ];
      const hits: V3[] = [];
      for (const [from, to] of edges) {
        const u = p(from);
        const v = p(to);
        const su = vDot(vSub(u, target.point), target.normal);
        const sv = vDot(vSub(v, target.point), target.normal);
        if (radIsZero(su)) hits.push(u);
        if (radIsZero(sv)) hits.push(v);
        if (radSign(su) * radSign(sv) < 0) {
          const along = vSub(v, u);
          hits.push(vAdd(u, vScale(along, quotient(su, vDot(vSub(u, v), target.normal)))));
        }
      }
      check(
        'Every cut edge meets the plane at B, D or A₁',
        hits.length > 0 && hits.every((hit) => corners.some((corner) => vEq(hit, corner))),
        'construction',
      );
      check(
        'Every claimed section corner occurs on a cut edge',
        corners.every((corner) => hits.some((hit) => vEq(hit, corner))),
        'construction',
      );
      for (const [u, v] of [
        [b0, d],
        [d, a1],
        [a1, b0],
      ])
        len('Each section side is a face diagonal of length 4sqrt(2)', u, v, 32);
      equal('S(BDA₁) = 8sqrt(3)', areaSquared(b0, d, a1), q(192));
      break;
    }
    default:
      throw new Error(`Reference validation: no independent checks for ${reference.task}`);
  }

  let answerSquared: Rad;
  switch (reference.expected.quantity) {
    case 'distance': {
      if (source.kind !== 'distance-point-plane') throw new Error('Reference validation: distance kind mismatch');
      answerSquared = distanceSquared(slot('point', 1)[0], target);
      break;
    }
    case 'sine-angle': {
      if (source.kind !== 'angle-line-plane') throw new Error('Reference validation: angle kind mismatch');
      const [u, v] = slot('line', 2);
      const direction = vSub(v, u);
      answerSquared = quotient(radSquare(vDot(direction, target.normal)), radMul(vLenSq(direction), vLenSq(target.normal)));
      break;
    }
    case 'area': {
      if (source.kind !== 'section' || reference.task !== 'cube-section-triangle')
        throw new Error('Reference validation: area kind mismatch');
      answerSquared = areaSquared(a, b, c);
      break;
    }
    default:
      throw new Error('Reference validation: unsupported pilot quantity');
  }
  check(
    'The exact answer agrees with independent source geometry',
    radEq(answerSquared, reference.expected.squared) && reference.expected.piPower === undefined,
    'answer',
  );
  return checks;
}
