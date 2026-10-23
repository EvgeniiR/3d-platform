/** Binding/port restrictions and relation rows for the explicitly constructed native source profile. */
import { RAD_ONE, radAsRat, radDiv, radEq, radFromInt, radSign, radSub } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import type { Application, Claim, LineRef, NamingContext, ProofSnapshot } from '../claim/types';
import { createSectionGeometry } from '../templates/sectionIncidence';

interface NativeConstructedRuleSupport {
  readonly status: 'supported';
  readonly fullOutputKinds: readonly Claim['kind'][];
  readonly activeOutputKinds: readonly Claim['kind'][];
  readonly formula: boolean;
}
export type NativeConstructedRuleAdmission =
  NativeConstructedRuleSupport | { readonly status: 'unsupported'; readonly reason: string } | null;
const HALF = radDiv(RAD_ONE, radFromInt(2))!;
const sameLine = (first: LineRef, second: LineRef) => stableKey([...first].sort()) === stableKey([...second].sort());
const positive = (claim: Claim) =>
  (claim.kind === 'length-sq' || claim.kind === 'triangle-area-sq' || claim.kind === 'polygon-area-sq') &&
  !!radAsRat(claim.value) &&
  radSign(claim.value) > 0;
const division = (claim: Claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && !!radAsRat(claim.t);
const midpoint = (claim: Claim) => division(claim) && radEq(claim.t, HALF);
const nonendpoint = (claim: Claim) => division(claim) && radSign(claim.t) !== 0 && !radEq(claim.t, RAD_ONE);
const supported = (condition: unknown, kinds: readonly Claim['kind'][], formula = false, active = kinds): NativeConstructedRuleAdmission =>
  condition
    ? { status: 'supported', fullOutputKinds: kinds, activeOutputKinds: active, formula }
    : { status: 'unsupported', reason: 'The binding or premise branch is outside the constructed school schema.' };

/** Original theorem checks remain in the common core; this function only narrows the printable branches. */
export function nativeConstructedRuleSupport(
  snapshot: ProofSnapshot,
  app: Application,
  inputs: readonly Claim[],
): NativeConstructedRuleAdmission {
  const b = app.binding,
    figure = snapshot.figure,
    native = new Set(figure?.kind === 'box' ? [...figure.bottom, ...figure.top] : []);
  switch (b.kind) {
    case 'source.admit': {
      const output = app.outputs[0],
        source = snapshot.sources[b.source];
      if (output?.kind !== 'division') return null;
      return supported(
        app.outputs.length === 1 &&
          midpoint(output) &&
          source?.origin.kind === 'point-definition' &&
          snapshot.points[output.point]?.origin === 'given' &&
          factKey(source.claim) === factKey(output),
        ['division'],
      );
    }
    case 'incidence.definition':
      return b.carrier.kind === 'plane'
        ? null
        : supported(b.carrier.line.includes(b.point) && b.carrier.line[0] !== b.carrier.line[1], ['on-line']);
    case 'construction.midpoint': {
      const record = snapshot.points[b.point];
      return supported(
        record?.origin === 'auxiliary' &&
          record.definition.kind === 'midpoint' &&
          sameLine([record.definition.a, record.definition.b], [b.a, b.b]) &&
          native.has(b.a) &&
          native.has(b.b) &&
          b.a !== b.b &&
          snapshot.constructors?.entries.includes(b.point) &&
          app.introduces.length === 1 &&
          app.introduces[0] === b.point,
        ['division'],
      );
    }
    case 'incidence.affine':
      return supported(
        inputs.length === 3 &&
          nonendpoint(inputs[0]) &&
          inputs.slice(1).every((claim) => claim.kind === (b.carrier.kind === 'line' ? 'on-line' : 'in-plane')),
        [b.carrier.kind === 'line' ? 'on-line' : 'in-plane'],
      );
    case 'section.noncollinear':
      return supported(
        inputs.length === 1 &&
          inputs[0].kind === 'convex-polygon' &&
          new Set(b.triangle).size === 3 &&
          b.triangle.every((point) => b.cycle.includes(point)),
        ['noncollinear'],
      );
    case 'section.direction-transfer':
      return supported(inputs.length === 2 && inputs[0].kind === 'parallel-directions' && inputs[1].kind === 'direction-in-plane', [
        'direction-in-plane',
      ]);
    case 'section.thales-converse':
      return supported(
        inputs.length === 3 &&
          inputs[0].kind === 'noncollinear' &&
          inputs.slice(1).every((claim) => division(claim) && radSign(claim.a === b.apex ? claim.t : radSub(RAD_ONE, claim.t)) !== 0),
        ['parallel-directions', 'parallel-triangles', 'directed-scale'],
        false,
        ['parallel-directions', 'directed-scale'],
      );
    case 'parallel.midpoint-transfer': {
      const edgeKeys = new Set(
        (figure ? figureFaces(figure) : []).flatMap((face) =>
          face.map((point, at) => stableKey([...canonicalEdge(point, face[(at + 1) % face.length])])),
        ),
      );
      // The common caller additionally binds the equality premise to its definition.box producer.
      return supported(
        inputs.length === 3 &&
          inputs[0].kind === 'equal-directed-segments' &&
          inputs.slice(1).every(midpoint) &&
          new Set([b.a, b.b, b.p, b.q]).size === 4 &&
          [b.a, b.b, b.p, b.q].every((point) => native.has(point)) &&
          edgeKeys.has(stableKey(canonicalEdge(b.a, b.b))) &&
          edgeKeys.has(stableKey(canonicalEdge(b.p, b.q))),
        ['equal-directed-segments', 'parallel-directions'],
      );
    }
    case 'position.division-outside': {
      const d = inputs[0];
      return supported(
        inputs.length === 3 &&
          division(d) &&
          (d.a === b.a ? radSign(d.t) !== 0 : !radEq(d.t, RAD_ONE)) &&
          inputs[1].kind === 'in-plane' &&
          inputs[2].kind === 'not-in-plane',
        ['not-in-plane'],
      );
    }
    case 'section.diagonal-midpoints':
      return supported(
        inputs.length === 2 &&
          inputs[0].kind === 'shape' &&
          ['parallelogram', 'rectangle'].includes(inputs[0].property) &&
          midpoint(inputs[1]),
        ['division'],
      );
    case 'section.parallelogram-bimedian':
      return supported(
        inputs.length === 4 &&
          inputs[0].kind === 'shape' &&
          ['parallelogram', 'rectangle'].includes(inputs[0].property) &&
          inputs.slice(1).every(midpoint),
        ['division'],
      );
    case 'section.division-solve': {
      const d = inputs[0],
        target = [b.target.point, b.target.a, b.target.b];
      return supported(
        b.equations.length === 1 &&
          inputs.length === 1 &&
          nonendpoint(d) &&
          d.kind === 'division' &&
          new Set(target).size === 3 &&
          new Set([d.point, d.a, d.b]).size === 3 &&
          [d.point, d.a, d.b].every((point) => target.includes(point)),
        ['division'],
        true,
      );
    }
    case 'area.triangle-homothety':
      return supported(
        inputs.length === 4 && inputs[0].kind === 'triangle-area-sq' && positive(inputs[0]) && inputs.slice(1).every(division),
        ['triangle-area-sq'],
        true,
      );
    case 'section.area-interior-fan':
      return supported(
        inputs.length === b.cycle.length + 2 &&
          inputs[0].kind === 'convex-polygon' &&
          division(inputs[1]) &&
          inputs.slice(2).every((claim) => claim.kind === 'triangle-area-sq' && positive(claim)),
        ['polygon-area-sq'],
        true,
      );
    case 'metric.division-length':
      return supported(
        inputs.length === 2 &&
          midpoint(inputs[0]) &&
          inputs[1].kind === 'length-sq' &&
          positive(inputs[1]) &&
          app.outputs.length === 2 &&
          app.outputs.every((claim) => claim.kind === 'length-sq' && positive(claim)),
        ['length-sq'],
        true,
      );
    case 'metric.affine-length':
      return supported(
        inputs.length === 4 && midpoint(inputs[0]) && inputs.slice(1).every((claim) => claim.kind === 'length-sq' && positive(claim)),
        ['length-sq'],
        true,
      );
    case 'parallel.on-line':
      return supported(inputs.length === 2 && inputs.every((claim) => claim.kind === 'on-line'), ['parallel-directions']);
    case 'parallel.perpendicular-transfer':
      return supported(
        inputs.length === 2 &&
          ['parallel-directions', 'equal-directed-segments'].includes(inputs[0].kind) &&
          inputs[1].kind === 'orthogonal-directions',
        ['orthogonal-directions'],
      );
    case 'section.scale-length':
      return supported(
        inputs.length === 2 &&
          ['directed-scale', 'equal-directed-segments'].includes(inputs[0].kind) &&
          inputs[1].kind === 'length-sq' &&
          positive(inputs[1]),
        ['length-sq'],
        true,
      );
    default:
      return null;
  }
}
const canonicalEdge = (a: string, b: string): LineRef => (a < b ? [a, b] : [b, a]);

/** Additional claim rows use the existing geometry/name/number helpers, without a second template registry. */
export function nativeConstructedRuleRelationRows(claim: Claim, naming: NamingContext, owner?: Application): readonly string[] | null {
  if (claim.kind !== 'division' && claim.kind !== 'on-line' && claim.kind !== 'directed-scale') return null;
  const g = createSectionGeometry({ naming, block: { id: 'native-constructed-relation', applications: [], dependsOn: [] } });
  if (
    claim.kind === 'division' &&
    owner &&
    (owner.binding.kind === 'section.thales-converse' || owner.binding.kind === 'position.division-outside')
  ) {
    const apex = owner.binding.kind === 'section.thales-converse' ? owner.binding.apex : owner.binding.a;
    if (claim.b === apex) {
      const image = g.segment([apex, claim.point]),
        reference = g.segment([apex, claim.a]);
      g.add(
        `\\dfrac{\\overline{${image}}}{\\overline{${reference}}}=1-${g.coefficient(claim.t)}=${g.coefficient(radSub(RAD_ONE, claim.t))}`,
      );
      return g.lines;
    }
  }
  if (claim.kind === 'directed-scale')
    g.add(`\\overrightarrow{${g.segment(claim.first)}}=${g.coefficient(claim.scale)}\\cdot \\overrightarrow{${g.segment(claim.second)}}`);
  else g.claim(claim);
  return g.lines;
}

/** Project the existing numeric fragment after its already printed, stronger signed premise rows. */
export function nativeConstructedRuleFormulaRows(app: Application, stockLines: readonly string[]): readonly string[] {
  if (app.binding.kind !== 'section.scale-length') return stockLines;
  const at = stockLines.findIndex((row) => row.includes('=k^2\\cdot ') || row.includes('=k^{2}\\cdot '));
  if (at < 0) throw Error('The stock scale-length fragment has no squared-scale law');
  return stockLines.slice(at);
}
