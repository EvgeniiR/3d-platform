/** Exact selected-truth checks using source geometry and bench topology, never solver proofs.
 * Teacher prose, rule-premise sufficiency, grouping and cost optimality are not certified. */
import { radAdd, radEq, radIsZero, radSign, radSqrt, radSquare, type Rad } from '../../math/rad';
import { rat, ratAdd, ratCmp } from '../../math/rational';
import { vCentroid, vDot, vEq, vIsZero, vSub, type V3 } from '../../math/vec3';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { resolveScene } from '../../model/resolveScene';
import type { ReferencePoint } from './references.exact';
import { area2, facesOf, len2, need, polygonArea2, q, vol2 } from './references.geometry';
import type { ReferenceCheck } from './references.validation';
import { SOLID_QUALITY_FIXTURES } from './references.solid-quality-fixtures';
import type { SolidQualityReference, SolidRootTerm } from './references.solid-quality';

/** Collect identical positive radicands exactly; do not approximate or square a sum of roots. */
export function canonicalReferenceTerms(terms: readonly SolidRootTerm[]): readonly SolidRootTerm[] {
  if (!terms.length) throw Error('Empty reference root sum');
  const result: SolidRootTerm[] = [];
  for (const term of terms) {
    if (term.coefficient.n <= 0n || term.coefficient.d <= 0n || radSign(term.radicand) <= 0)
      throw Error('Reference root terms must be positive');
    const index = result.findIndex((other) => radEq(other.radicand, term.radicand));
    if (index < 0) result.push({ coefficient: rat(term.coefficient.n, term.coefficient.d), radicand: term.radicand });
    else result[index] = { ...result[index], coefficient: ratAdd(result[index].coefficient, term.coefficient) };
  }
  const key = (rad: Rad) => rad.terms.map((term) => `${term.r}:${term.c.n}/${term.c.d}`).join(';');
  return result.sort((a, b) => key(a.radicand).localeCompare(key(b.radicand), 'en'));
}
function sameTerms(a: readonly SolidRootTerm[], b: readonly SolidRootTerm[]): boolean {
  const left = canonicalReferenceTerms(a),
    right = canonicalReferenceTerms(b);
  return (
    left.length === right.length &&
    left.every((term, i) => radEq(term.radicand, right[i].radicand) && ratCmp(term.coefficient, right[i].coefficient) === 0)
  );
}
const faceKey = (cycle: readonly string[]) => [...cycle].sort().join('|');
export function validateSolidQualityReference(
  reference: SolidQualityReference,
  source: LibraryTask = SOLID_QUALITY_FIXTURES[reference.task].source,
): ReferenceCheck[] {
  if (source.id !== reference.task) throw Error('Reference source identity mismatch');
  const frozen = SOLID_QUALITY_FIXTURES[reference.task].source;
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw Error(loaded.error);
  const resolved = resolveScene(loaded.loaded.scene);
  if (resolved.errors.length) throw Error('Unresolved reference source');
  const points = new Map(resolved.valid.map((point) => [point.name, point.position]));
  const p = (point: ReferencePoint): V3 => {
    if (typeof point === 'string') return need(points.get(point), `missing reference point ${point}`);
    if ('mean' in point && point.mean.length) return vCentroid(point.mean.map(p));
    throw Error('Unsupported reference construction');
  };
  const checks: ReferenceCheck[] = [];
  const check = (claim: string, holds: boolean, role: ReferenceCheck['role'] = 'intermediate') => {
    checks.push({ claim, holds, role });
  };
  const params = (task: LibraryTask) => JSON.stringify(Object.entries(task.template.params).sort());
  check(
    'The original source kind and dimensions are retained',
    source.kind === frozen.kind && source.template.id === frozen.template.id && params(source) === params(frozen),
  );
  const constructed = new Set<string>();
  for (const construction of reference.evidence.constructions) {
    if (constructed.has(construction.name) || points.has(construction.name)) throw Error('Repeated reference construction');
    constructed.add(construction.name);
    points.set(construction.name, p(construction.at));
    check(`Construct ${construction.name} from its stated midpoint`, true, 'construction');
  }
  for (const coincidence of reference.evidence.coincidences ?? [])
    check(`${coincidence.point} is the common midpoint`, vEq(p(coincidence.point), p(coincidence.at)), 'construction');
  for (const assertion of reference.evidence.assertions) {
    let holds: boolean;
    switch (assertion.kind) {
      case 'length2':
        holds = radEq(len2(p(assertion.points[0]), p(assertion.points[1])), assertion.value);
        break;
      case 'area2':
        holds = radEq(area2(...(assertion.points.map(p) as [V3, V3, V3])), assertion.value);
        break;
      case 'perpendicular': {
        const [a, b] = assertion.lines.map(([from, to]) => vSub(p(to), p(from)));
        holds = !vIsZero(a) && !vIsZero(b) && radIsZero(vDot(a, b));
        break;
      }
      default:
        throw Error('Unsupported solid reference assertion');
    }
    check(assertion.claim, holds);
  }
  for (const polygon of reference.evidence.polygons) {
    const cycle = polygon.cycle.map(p);
    check(`Area squared of ${polygon.cycle.join(',')}`, radEq(polygonArea2(cycle), polygon.areaSquared));
    if (polygon.shape) {
      const edges = cycle.map((point, i) => vSub(cycle[(i + 1) % cycle.length], point));
      const rectangle =
        edges.length === 4 &&
        edges.every((edge, i) => !vIsZero(edge) && radIsZero(vDot(edge, edges[(i + 1) % 4]))) &&
        vEq(vCentroid([cycle[0], cycle[2]]), vCentroid([cycle[1], cycle[3]]));
      check(
        `${polygon.cycle.join(',')} is a ${polygon.shape}`,
        rectangle && (polygon.shape === 'rectangle' || edges.every((edge) => radEq(vDot(edge, edge), vDot(edges[0], edges[0])))),
      );
    }
  }
  const faces = facesOf(source),
    native = new Set(faces.map(faceKey));
  const congruent = (a: readonly string[], b: readonly string[]): boolean => {
    if (a.length !== b.length) return false;
    for (const order of [b, [...b].reverse()]) {
      for (let shift = 0; shift < b.length; shift++) {
        if (
          a.every((name, i) =>
            a.every((other, j) => radEq(len2(p(name), p(other)), len2(p(order[(i + shift) % b.length]), p(order[(j + shift) % b.length])))),
          )
        )
          return true;
      }
    }
    return false;
  };
  if (reference.evidence.faceOrbits) {
    const all = reference.evidence.faceOrbits.flatMap((orbit) => orbit.faces);
    check(
      'Face orbits partition the complete native boundary exactly once',
      all.length === faces.length &&
        new Set(all.map(faceKey)).size === faces.length &&
        all.every((face) => native.has(faceKey(face)) && new Set(face).size === face.length),
    );
    for (const orbit of reference.evidence.faceOrbits) {
      check(
        'The face orbit contains its representative exactly once',
        orbit.faces.filter((face) => faceKey(face) === faceKey(orbit.representative)).length === 1,
      );
      for (const face of orbit.faces) {
        check(`Congruence of ${face.join(',')} to its own representative`, congruent(orbit.representative, face));
        check(`Face area squared of ${face.join(',')}`, radEq(polygonArea2(face.map(p)), orbit.areaSquared));
      }
    }
  }
  if (source.kind === 'solid-surface-area') {
    const terms = faces.map((face) => ({ coefficient: rat(1), radicand: polygonArea2(face.map(p)) }));
    if (reference.expected.quantity === 'area-root-sum')
      check('The positive canonical root terms give the complete surface answer', sameTerms(terms, reference.expected.terms), 'answer');
    else {
      const total = terms.reduce((sum, term) => radAdd(sum, need(radSqrt(term.radicand), 'unsupported face-area root')), q(0));
      check(
        'The complete surface area has the expected squared magnitude',
        reference.expected.quantity === 'area' && radEq(radSquare(total), reference.expected.squared),
        'answer',
      );
    }
  } else if (source.kind === 'solid-volume') {
    const vertices = [...new Set(faces.flat())];
    const interior = vCentroid(vertices.map(p));
    let total = q(0);
    for (const face of faces)
      for (let i = 1; i + 1 < face.length; i++)
        total = radAdd(total, need(radSqrt(vol2(interior, p(face[0]), p(face[i]), p(face[i + 1]))), 'unsupported tetrahedron volume root'));
    check(
      'Independent boundary triangulation gives the expected volume',
      reference.expected.quantity === 'volume' && radEq(radSquare(total), reference.expected.squared),
      'answer',
    );
  } else throw Error('Unsupported solid reference kind');
  return checks;
}
