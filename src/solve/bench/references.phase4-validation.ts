/** Source freshness and selected exact mathematics only; never school replay or pedagogy certification. */
import { RAD_ONE, radAdd, radEq, radIsZero, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vLenSq, vSub, vTriple, type V3 } from '../../math/vec3';
import { div, need, vol2 } from './references.geometry';
import { phase4Coordinates, type Phase4Fixture, type Phase4Source } from './references.phase4-fixtures';
import { referenceHull } from './references.phase4-hull';
import type {
  FutureCostManifest,
  PartReference,
  PerpendicularReference,
  PerpendicularReferenceQuestion,
  ReferenceLine,
  ReferencePlane,
} from './references.future';

interface Check {
  readonly claim: string;
  readonly holds: boolean;
  readonly role: 'source' | 'intermediate' | 'answer' | 'manifest';
}
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every((s) => b.includes(s));
function sameSelections(a: Phase4Source['selections'], b: Phase4Source['selections']): boolean {
  return sameSet(Object.keys(a), Object.keys(b)) && Object.entries(a).every(([id, vertices]) => sameSet(vertices, b[id]));
}
function sameSource(a: Phase4Source, b: Phase4Source): boolean {
  return (
    a.template === b.template &&
    a.scale === b.scale &&
    a.dimensions.every((v, i) => radEq(v, b.dimensions[i])) &&
    Object.entries(a.native).every(([role, id]) => b.native[role as keyof Phase4Source['native']] === id) &&
    sameSelections(a.selections, b.selections) &&
    a.divisions.length === b.divisions.length &&
    a.divisions.every((d) =>
      b.divisions.some(
        (e) =>
          d.point === e.point &&
          ((d.a === e.a && d.b === e.b && radEq(d.share, e.share)) ||
            (d.a === e.b && d.b === e.a && radEq(d.share, radSub(RAD_ONE, e.share)))),
      ),
    )
  );
}
function sourceChecks(retained: Phase4Fixture, supplied: Phase4Fixture): Check[] {
  const source = supplied.source;
  const semantic =
    source.template !== null &&
    source.dimensions.every((d) => radSign(d) > 0) &&
    (source.template !== 'cube' || source.dimensions.every((d) => radEq(d, source.dimensions[0]))) &&
    new Set(Object.values(source.native)).size === 8 &&
    new Set(source.divisions.map((d) => d.point)).size === source.divisions.length;
  const checks: Check[] = [
    {
      claim: 'Retained authored definitions and selected bodies are current',
      holds: retained.id === supplied.id && sameSource(retained.source, source),
      role: 'source',
    },
    { claim: 'Direct cube/box declarations supply semantic authority', holds: semantic, role: 'source' },
  ];
  if (!semantic) return checks;
  const rebuilt = phase4Coordinates(source);
  checks.push({
    claim: 'Resolved points exactly match authored definitions',
    holds:
      sameSet(Object.keys(rebuilt), Object.keys(supplied.points)) &&
      Object.entries(rebuilt).every(([id, p]) => vEq(p, supplied.points[id])),
    role: 'source',
  });
  checks.push({
    claim: 'Resolved selected bodies match original selections',
    holds: sameSelections(source.selections, supplied.bodies),
    role: 'source',
  });
  return checks;
}
function geometry(points: Phase4Fixture['points']) {
  const p = (id: string) => need(points[id], `missing point ${id}`);
  const direction = (ends: ReferenceLine): V3 => {
    const value = vSub(p(ends[1]), p(ends[0]));
    if (vIsZero(value)) throw new Error('Degenerate line');
    return value;
  };
  const normal = (plane: ReferencePlane): V3 => {
    const value = vCross(vSub(p(plane[1]), p(plane[0])), vSub(p(plane[2]), p(plane[0])));
    if (vIsZero(value)) throw new Error('Degenerate plane');
    return value;
  };
  return { p, direction, normal };
}

/** Pure truth, deliberately separate from whether school premises were authored. */
export function perpendicularTruth(question: PerpendicularReferenceQuestion, points: Phase4Fixture['points']): boolean {
  const { direction, normal } = geometry(points);
  switch (question.kind) {
    case 'prove-lines-perpendicular':
      return radIsZero(vDot(direction(question.first), direction(question.second)));
    case 'prove-line-plane-perpendicular':
      return vIsZero(vCross(direction(question.line), normal(question.plane)));
    case 'prove-planes-perpendicular':
      return radIsZero(vDot(normal(question.first), normal(question.second)));
  }
}

export function validatePerpendicularReference(
  reference: PerpendicularReference,
  retained: Phase4Fixture,
  supplied = retained,
): readonly Check[] {
  const checks = sourceChecks(retained, supplied);
  checks.push({ claim: 'Reference uses its declared source fixture', holds: reference.fixture === retained.id, role: 'source' });
  if (checks.some((check) => !check.holds)) return checks;
  const { p, direction, normal } = geometry(supplied.points);
  for (const witness of reference.witnesses) {
    let holds: boolean;
    if ('line' in witness) {
      const n = normal(witness.plane),
        d = direction(witness.line);
      holds =
        witness.kind === 'contained'
          ? witness.line.every((id) => radIsZero(vDot(vSub(p(id), p(witness.plane[0])), n)))
          : vIsZero(vCross(d, n));
    } else {
      const first = direction(witness.first),
        second = direction(witness.second);
      holds =
        witness.kind === 'orthogonal'
          ? radIsZero(vDot(first, second))
          : witness.kind === 'parallel'
            ? vIsZero(vCross(first, second))
            : !radIsZero(vTriple(vSub(p(witness.second[0]), p(witness.first[0])), first, second));
    }
    checks.push({ claim: `Selected ${witness.kind} witness`, holds, role: 'intermediate' });
  }
  const truth = perpendicularTruth(reference.question, supplied.points);
  checks.push({
    claim: 'Exact verdict for the requested predicate',
    holds: reference.expected.predicate === reference.question.kind && reference.expected.holds === truth,
    role: 'answer',
  });
  return checks;
}

export function validatePartReference(reference: PartReference, retained: Phase4Fixture, supplied = retained): readonly Check[] {
  const checks = sourceChecks(retained, supplied);
  const check = (claim: string, holds: boolean, role: Check['role'] = 'intermediate') => checks.push({ claim, holds, role });
  check('Reference uses its declared source fixture', reference.fixture === retained.id, 'source');
  if (checks.some((c) => !c.holds)) return checks;
  const { p, normal } = geometry(supplied.points),
    w = reference.partition;
  const [o, ...ends] = w.tetra;
  check('Tetrahedron roles are distinct', new Set(w.tetra).size === 4);
  const shares = ends.map((end, i) => {
    const v = vSub(p(end), p(o)),
      delta = vSub(p(w.cut[i]), p(o));
    const t = div(vDot(delta, v), vLenSq(v));
    check(
      'Cut point lies strictly on its paired directed edge',
      vIsZero(vCross(delta, v)) && radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0,
    );
    check('Directed share equals the selected exact witness', radEq(t, w.shares[i]));
    check(
      'Directed share has an authored division premise',
      supplied.source.divisions.some(
        (d) =>
          d.point === w.cut[i] &&
          ((d.a === o && d.b === end && radEq(d.share, t)) || (d.a === end && d.b === o && radEq(d.share, radSub(RAD_ONE, t)))),
      ),
    );
    return t;
  });
  const cutNormal = normal(w.cut),
    side = (id: string) => radSign(vDot(cutNormal, vSub(p(id), p(w.cut[0]))));
  check(
    'Cut plane strictly separates the apex from the three opposite vertices',
    side(o) !== 0 && ends.every((id) => side(id) === -side(o)),
  );
  const bodies = supplied.bodies;
  check('Whole selection is the specified parent tetrahedron', sameSet(need(bodies[w.whole], 'missing whole selection'), w.tetra));
  check('Small selection is the apex and three cuts', sameSet(need(bodies[w.small], 'missing small selection'), [o, ...w.cut]));
  check(
    'Remainder selection is the opposite vertices and three cuts',
    sameSet(need(bodies[w.remainder], 'missing remainder selection'), [...ends, ...w.cut]),
  );
  const whole = referenceHull(bodies[w.whole], supplied.points),
    small = referenceHull(bodies[w.small], supplied.points),
    remainder = referenceHull(bodies[w.remainder], supplied.points);
  check(
    'Both exact convex hulls have PQR as their shared supporting facet',
    small.faces.some((f) => sameSet(f, w.cut)) && remainder.faces.some((f) => sameSet(f, w.cut)),
  );
  check(
    'Hull volume agrees with the independent tetrahedron determinant',
    radEq(radSquare(whole.volume), vol2(p(w.tetra[0]), p(w.tetra[1]), p(w.tetra[2]), p(w.tetra[3]))),
  );
  check('Selected whole squared volume', radEq(radSquare(whole.volume), w.wholeSquared));
  check('Separated convex parts exhaust the whole volume', radEq(radAdd(small.volume, remainder.volume), whole.volume));
  const r = div(small.volume, whole.volume);
  check('Hull quotient agrees with the product of three directed shares', radEq(r, shares.reduce(radMul, RAD_ONE)));
  check('Selected small/whole ratio is unsquared', radEq(r, w.smallWholeRatio));
  const question = reference.question;
  const volume = (id: string) => referenceHull(need(bodies[id], `missing requested selection ${id}`), supplied.points).volume;
  const value = question.kind === 'solid-volume' ? volume(question.body) : div(volume(question.numerator), volume(question.denominator));
  check(
    'Positive exact answer in squared reference convention',
    radSign(value) > 0 &&
      reference.expected.quantity === (question.kind === 'solid-volume' ? 'volume' : 'ratio') &&
      radEq(radSquare(value), reference.expected.squared),
    'answer',
  );
  check(
    'Common scale exponent follows the requested dimension',
    reference.scalePower === (supplied.source.scale === 'a' && question.kind === 'solid-volume' ? 3 : 0),
    'answer',
  );
  return checks;
}

/** Checks the frozen manifest only; never runs or prices a solver result. */
export function validateFutureCost(manifest: FutureCostManifest, steps: readonly string[]): readonly Check[] {
  const chapters = ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra', 'volumes'];
  const ids = manifest.producers.map((p) => p.id);
  const checks: Check[] = [
    {
      claim: 'Unique nonnegative producer applications',
      role: 'manifest',
      holds:
        new Set(ids).size === ids.length &&
        manifest.producers.every((p) => Number.isSafeInteger(p.cost) && p.cost >= 0 && chapters.includes(p.chapter)),
    },
    {
      claim: 'Teacher paragraph and envelope declarations',
      role: 'manifest',
      holds:
        steps.length > 0 &&
        steps.every((s) => s.trim().length > 0) &&
        manifest.teacherParagraphs === steps.length &&
        manifest.visibleBlockEnvelope === Math.max(steps.length + 1, 1.25 * steps.length),
    },
  ];
  for (const { context, ceiling } of manifest.contexts) {
    const sum = manifest.producers.reduce(
      (total, p) =>
        total + p.cost + 2 * p.introducedPoints.length + Number(chapters.indexOf(p.chapter) > chapters.indexOf(context.chapter)),
      0,
    );
    checks.push({
      claim: `Frozen independent cost in ${context.chapter}`,
      role: 'manifest',
      holds:
        context.method === 'synthetic' && context.allowBeyondSyllabus === false && chapters.includes(context.chapter) && sum === ceiling,
    });
  }
  return checks;
}
