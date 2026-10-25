import { parallelogramTraceCarriers } from '../rules/sectionParallelogramTrace';
/** Audited school arithmetic expressions, separate from renderer packaging and machine work. */
import { radAbs, radAdd, radSub, radMul, radDiv, radSquare, radSqrt, radFromInt, type Rad } from '../../math/rad';
import { canonicalLine, compare, factKey, stableKey } from './identity';
import { compoundWork, isScalarReading, needsLengthEvaluation } from './compoundWork';
import { directedScaleValue } from '../rules/sectionRatios';
import { regularTransversalFactors } from '../rules/regularTransversal';
import type { Application, Claim, EvidenceRef, LineRef, ProofSnapshot } from './types';

/**
 * Rules that restate or transport an established number, or whose scalar outputs are a definition rather than a computation.
 * They are readings for the teaching ledger only: the base proof cost keeps its own reading set (`isScalarReading`).
 */
const LEDGER_READINGS: ReadonlySet<string> = new Set([
  'distance.to-line',
  'distance.lines-common-perpendicular',
  'angle.line-plane-projection',
  'centre.triangle-median',
  'structure.box-centre-frame',
  'angle.line-plane-parallel',
]);
export interface ArithmeticWork {
  readonly manifest: 'school-operation-dag-v1';
  readonly operations: number;
  readonly fractions: number;
  readonly radicals: number;
  readonly work: number;
  /** Missing decompositions are explicit; this diagnostic cannot rank partial models. */
  readonly unknown: readonly string[];
  readonly failure?: string;
}
export function exactExpressionWork(value: Rad): { fractions: number; radicals: number } {
  return {
    fractions: value.terms.filter((term) => term.c.d !== 1n).length,
    radicals: value.terms.filter((term) => term.r !== 1n).length + Math.max(0, value.terms.length - 1),
  };
}
export function scalarValue(claim: Claim): Rad | undefined {
  if ('value' in claim && claim.value && typeof claim.value === 'object' && 'terms' in claim.value) return claim.value;
  if (claim.kind === 'division') return claim.t;
  if (claim.kind === 'directed-scale' || claim.kind === 'parallel-triangles') return claim.scale;
  if (claim.kind === 'angle') return claim.value.cosSquared;
  return undefined;
}
/** Only retained semantic identities merge quantities. Coordinate coincidence supplies no alias. */
function scalarKey(claim: Claim): string {
  if (claim.kind === 'length-sq') return stableKey(['length-square', canonicalLine(claim.segment)]);
  if (claim.kind === 'triangle-area-sq') return stableKey(['area-square', [...claim.triangle].sort()]);
  if (claim.kind === 'polygon-area-sq' || claim.kind === 'section-area-sq') return stableKey(['area-square', [...claim.cycle].sort()]);
  if (claim.kind === 'tetra-volume-sq') return stableKey(['volume-square', [...claim.tetra].sort()]);
  const { value: _value, ...identity } = claim as Claim & { value?: unknown };
  return factKey(identity as Claim);
}
interface Expression {
  key: number;
  value?: Rad;
}
type Operation = 'add' | 'subtract' | 'multiply' | 'divide' | 'square' | 'root' | 'absolute';

/** The operation graph retains operands even when they cancel in the reduced answer.
 * Algebraically equivalent but different operations are not merged; commutative operands
 * and already established semantic quantities are. No raw application IDs enter the ledger.
 */
export type TeachingArithmeticWork = Omit<ArithmeticWork, 'manifest'> & { readonly manifest: 'school-operation-dag-v3' };
export function checkedArithmeticWork(snapshot: ProofSnapshot, applications: readonly Application[], root: EvidenceRef): ArithmeticWork {
  return { manifest: 'school-operation-dag-v1', ...auditArithmetic(snapshot, applications, root, false) };
}
export function checkedTeachingArithmeticWork(
  snapshot: ProofSnapshot,
  applications: readonly Application[],
  root: EvidenceRef,
): TeachingArithmeticWork {
  return { manifest: 'school-operation-dag-v3', ...auditArithmetic(snapshot, applications, root, true) };
}
function auditArithmetic(
  snapshot: ProofSnapshot,
  applications: readonly Application[],
  root: EvidenceRef,
  expanded: boolean,
): Omit<ArithmeticWork, 'manifest'> {
  const archive = new Map(applications.map((app) => [app.id, app]));
  const needed = new Set([stableKey([root.app, root.output])]);
  for (const app of applications) for (const premise of app.premises) needed.add(stableKey([premise.app, premise.output]));
  const known = new Map<string, Expression>();
  const ordinary = new Map<string, Expression>();
  const givens = new Set(Object.values(snapshot.sources).map((source) => scalarKey(source.claim)));
  const nodes = new Map<number, { fractions: number; radicals: number }>();
  // Intern exact signatures instead of embedding escaped operand signatures recursively.
  // Numeric references are local to this audit; no hash or numerical equality merges expressions.
  const identities = new Map<string, number>();
  const identity = (signature: string): number => {
    const retained = identities.get(signature);
    if (retained !== undefined) return retained;
    const id = identities.size;
    identities.set(signature, id);
    return id;
  };
  const unknown = new Set<string>();
  const leaf = (key: string, value?: Rad): Expression => ({ key: identity(stableKey(['leaf', key])), value });
  const constant = (value: number) => leaf(`constant:${value}`, radFromInt(value));
  const operation = (kind: Operation, ...operands: Expression[]): Expression => {
    const ordered = kind === 'add' || kind === 'multiply' ? [...operands].sort((a, b) => a.key - b.key) : operands;
    const key = identity(stableKey([kind, ordered.map((operand) => operand.key)]));
    const [a, b] = operands.map((operand) => operand.value);
    const value =
      !a || (operands.length === 2 && !b)
        ? undefined
        : kind === 'add'
          ? radAdd(a, b!)
          : kind === 'subtract'
            ? radSub(a, b!)
            : kind === 'multiply'
              ? radMul(a, b!)
              : kind === 'divide'
                ? radDiv(a, b!)
                : kind === 'square'
                  ? radSquare(a)
                  : kind === 'absolute'
                    ? radAbs(a)
                    : radSqrt(a);
    if (value === null) throw Error('Undefined checked school arithmetic');
    const distinct = new Map(
      [...operands.map((operand) => operand.value), value]
        .filter((number): number is Rad => !!number)
        .map((number) => [stableKey(number), number]),
    );
    const burdens = [...distinct.values()].map(exactExpressionWork);
    nodes.set(key, {
      fractions: burdens.reduce((sum, work) => sum + work.fractions, 0),
      radicals: burdens.reduce((sum, work) => sum + work.radicals, 0),
    });
    return { key, value };
  };
  const read = (claim: Claim): Expression => {
    const key = scalarKey(claim),
      value = scalarValue(claim);
    if (!value) throw Error('Missing checked scalar operand');
    return known.get(key) ?? (ordinary.has(key) ? operation('square', ordinary.get(key)!) : leaf(key, value));
  };
  const ordinaryValue = (claim: Claim): Expression => {
    const key = scalarKey(claim);
    const retained = ordinary.get(key);
    if (retained) return retained;
    const value = scalarValue(claim)!;
    if (givens.has(key)) {
      const root = radSqrt(value);
      if (!root) throw Error('Unsupported given scalar root');
      return leaf(stableKey(['given-value', key]), root);
    }
    const evaluated = operation('root', read(claim));
    ordinary.set(key, evaluated);
    return evaluated;
  };
  for (const source of Object.values(snapshot.sources)) {
    const value = scalarValue(source.claim);
    if (!value) continue;
    const key = scalarKey(source.claim);
    if (source.claim.kind.endsWith('-sq')) {
      const root = radSqrt(value);
      if (root) ordinary.set(key, leaf(stableKey(['given-value', key]), root));
      else known.set(key, leaf(key, value));
    } else known.set(key, leaf(key, value));
  }

  for (const app of applications) {
    const premises = app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]);
    const outputs = app.outputs.filter(
      (claim, index) => needed.has(stableKey([app.id, index])) && (scalarValue(claim) || claim.kind === 'solid-surface-area'),
    );
    const compound = compoundWork(snapshot, app, app.outputs);
    if (
      !outputs.length &&
      !compound.techniques &&
      !compound.lengths.length &&
      !compound.angles?.length &&
      !compound.ratios?.length &&
      app.rule !== 'relation.pythagoras-exclusion'
    )
      continue;
    const lengths = premises.filter((claim) => claim.kind === 'length-sq');
    const length = (a: string, b: string) => {
      const claim = lengths.find((claim) => stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine([a, b])));
      if (!claim) throw Error('Missing checked length operand');
      return read(claim);
    };
    const byKind = (kind: Claim['kind']) => read(premises.find((claim) => claim.kind === kind)!);
    const ordinaryLength = (a: string, c: string) =>
      ordinaryValue(lengths.find((claim) => stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine([a, c])))!);
    const ordinaryByKind = (kind: Claim['kind']) => ordinaryValue(premises.find((claim) => claim.kind === kind)!);

    const b = app.binding;
    let result: Expression | undefined;
    // Scalar transports have their own proof grounds, but do not evaluate an established number again.
    if (app.rule === 'source.admit' || app.rule.startsWith('definition.') || app.rule.startsWith('construction.')) {
      for (const output of outputs) {
        const key = scalarKey(output);
        if (!known.has(key) && !ordinary.has(key)) known.set(key, leaf(key, scalarValue(output)!));
      }
      continue;
    }
    if (isScalarReading(app) || LEDGER_READINGS.has(app.rule)) {
      for (const output of outputs) {
        // Only the binding's proved transfer supplies an alias; equal numeric values do not.
        const established =
          b.kind === 'metric.equal-segment'
            ? premises.find(
                (claim) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(b.first)),
              )
            : b.kind === 'distance.equal-transfer'
              ? premises.find((claim) => claim.kind === 'distance-sq' && claim.point === b.other && claim.plane === b.plane)
              : undefined;
        known.set(scalarKey(output), established ? read(established) : read(output));
        if (established && ordinary.has(scalarKey(established))) ordinary.set(scalarKey(output), ordinary.get(scalarKey(established))!);
      }
      continue;
    }
    const share = (point: string, a: string, z?: string): Expression => {
      if (point === a) return constant(0);
      if (point === z) return constant(1);
      // Several divisions may share one point: the one on this carrier is the one meant.
      const division =
        premises.find(
          (claim) =>
            claim.kind === 'division' &&
            claim.point === point &&
            z !== undefined &&
            ((claim.a === a && claim.b === z) || (claim.a === z && claim.b === a)),
        ) ?? premises.find((claim) => claim.kind === 'division' && claim.point === point);
      if (!division || division.kind !== 'division') throw Error('Missing checked share');
      return division.a === a ? read(division) : operation('subtract', constant(1), read(division));
    };
    const directedShare = (first: LineRef, second: LineRef): Expression => {
      const claim = premises.find(
        (c) => (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') && directedScaleValue(c, first, second),
      );
      if (!claim || (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments'))
        throw Error('Missing checked directed scale');
      const forward = stableKey(canonicalLine(claim.first)) === stableKey(canonicalLine(first));
      const a = forward ? first : second,
        z = forward ? second : first;
      let value = claim.kind === 'directed-scale' ? read(claim) : constant(1);
      if (!forward) value = operation('divide', constant(1), value);
      if ((claim.first[0] === a[0]) !== (claim.second[0] === z[0])) value = operation('multiply', constant(-1), value);
      if (stableKey(value.value) !== stableKey(directedScaleValue(claim, first, second)))
        throw Error('Directed scale orientation mismatch');
      return value;
    };
    const symbolicLength = (a: string, c: string) => {
      const claim = lengths.find((claim) => stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine([a, c])));
      return claim ? read(claim) : leaf(stableKey(['length-square', canonicalLine([a, c])]));
    };
    // The signed cosine of a checked ray angle, from its stored squared cosine.
    const cosineOf = (angle: Claim): Expression => {
      if (angle.kind !== 'angle') throw Error('Missing checked angle operand');
      if (angle.value.cosSign === 0) return constant(0);
      const magnitude = operation('root', read(angle));
      return angle.value.cosSign < 0 ? operation('multiply', constant(-1), magnitude) : magnitude;
    };
    const before = new Set(nodes.keys());
    try {
      switch (b.kind) {
        case 'section.area-rectangle':
        case 'section.area-perpendicular-diagonals':
        case 'section.area-parallel-bases':
        case 'section.area-fan':
        case 'section.area-interior-fan':
        case 'section.area-partition':
        case 'area.regular-fan':
        case 'section.area-homothety':
        case 'area.triangle-homothety':
        case 'section.area-projection':
        case 'section.area-corner-cuts':
        case 'section.area-trapezoid-strip': {
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          let raw: Expression;
          if (b.kind === 'section.area-rectangle')
            raw = operation('multiply', ordinaryLength(b.cycle[0], b.cycle[1]), ordinaryLength(b.cycle[1], b.cycle[2]));
          else if (b.kind === 'section.area-perpendicular-diagonals')
            raw = operation(
              'divide',
              operation('multiply', ordinaryLength(b.cycle[0], b.cycle[2]), ordinaryLength(b.cycle[1], b.cycle[3])),
              constant(2),
            );
          else if (b.kind === 'section.area-parallel-bases')
            raw = operation(
              'divide',
              operation(
                'multiply',
                operation('add', ordinaryLength(...b.bases[0]), ordinaryLength(...b.bases[1])),
                ordinaryLength(b.vertex, b.foot),
              ),
              constant(2),
            );
          else if (b.kind === 'area.regular-fan') raw = operation('multiply', ordinaryByKind('triangle-area-sq'), constant(b.cycle.length));
          else if (b.kind === 'section.area-projection') {
            const angle = premises.find((claim) => claim.kind === 'angle');
            if (!angle) throw Error('Missing checked plane angle');
            raw = operation('divide', ordinaryByKind('polygon-area-sq'), operation('root', read(angle)));
          } else if (b.kind === 'section.area-corner-cuts') {
            const removed = premises.filter((claim) => claim.kind === 'triangle-area-sq').map(ordinaryValue);
            if (!removed.length) throw Error('Missing checked corner areas');
            raw = operation(
              'subtract',
              ordinaryByKind('polygon-area-sq'),
              removed.reduce((sum, area) => operation('add', sum, area)),
            );
          } else if (b.kind === 'section.area-trapezoid-strip')
            raw = operation(
              'divide',
              operation(
                'multiply',
                operation('add', ordinaryLength(...b.bases[0]), ordinaryLength(...b.bases[1])),
                ordinaryLength(...b.transversal),
              ),
              constant(2),
            );
          else if (b.kind === 'section.area-homothety')
            raw = operation('multiply', ordinaryByKind('polygon-area-sq'), operation('square', share(b.first[0], b.apex, b.second[0])));
          else if (b.kind === 'area.triangle-homothety')
            raw = operation('multiply', ordinaryByKind('triangle-area-sq'), operation('square', share(b.first[0], b.apex, b.second[0])));
          else {
            const areas = premises.filter((claim) => claim.kind === 'triangle-area-sq' || claim.kind === 'polygon-area-sq');
            const count =
              b.kind === 'section.area-fan' ? b.triangles.length : b.kind === 'section.area-interior-fan' ? b.cycle.length : b.parts.length;
            if (areas.length !== count || !areas.length) throw Error('Missing checked partition area');
            raw = areas.map(ordinaryValue).reduce((a, c) => operation('add', a, c));
          }
          if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
            unknown.add(app.rule);
          else ordinary.set(scalarKey(outputs[0]), raw);
          continue;
        }
        case 'section.division-solve': {
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          // Solve one missing coordinate at a time from the retained affine
          // equations. Each inverse division remains an explicit operand operation.
          const positions = new Map<string, Expression>([
            [b.target.a, constant(0)],
            [b.target.b, constant(1)],
          ]);
          for (let pass = 0; pass <= b.equations.length; pass++) {
            let changed = false;
            for (const equation of b.equations) {
              const p = positions.get(equation.point),
                a = positions.get(equation.a),
                z = positions.get(equation.b);
              if ([p, a, z].filter(Boolean).length !== 2) continue;
              const t = share(equation.point, equation.a, equation.b);
              let id: string, value: Expression;
              if (!p) {
                id = equation.point;
                value =
                  equation.a === b.target.a && equation.b === b.target.b
                    ? t
                    : operation('add', a!, operation('multiply', operation('subtract', z!, a!), t));
              } else if (!a) {
                id = equation.a;
                value = operation('divide', operation('subtract', p, operation('multiply', t, z!)), operation('subtract', constant(1), t));
              } else {
                id = equation.b;
                value = operation('add', a, operation('divide', operation('subtract', p, a), t));
              }
              if (!value.value) throw Error('Degenerate affine division arithmetic');
              positions.set(id, value);
              changed = true;
            }
            if (positions.has(b.target.point) || !changed) break;
          }
          result = positions.get(b.target.point);
          if (!result) throw Error('Unresolved affine division arithmetic');
          break;
        }
        case 'section.scale-compose': {
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          result = operation('multiply', directedShare(b.first, b.via), directedShare(b.via, b.second));
          break;
        }
        case 'section.parallelogram-trace-division': {
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          const [first, second] = parallelogramTraceCarriers(b);
          const p = share(b.first, first[0], first[1]),
            q = share(b.second, second[0], second[1]);
          result =
            b.mode === 'adjacent'
              ? operation('multiply', q, operation('divide', operation('subtract', p, constant(1)), p))
              : operation('divide', p, operation('subtract', p, q));
          break;
        }
        case 'section.menelaus': {
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          const m = share(b.first, b.triangle[0], b.triangle[1]),
            n = share(b.second, b.triangle[1], b.triangle[2]);
          const remainder = operation('multiply', operation('subtract', constant(1), m), operation('subtract', constant(1), n));
          result = operation('divide', remainder, operation('subtract', remainder, operation('multiply', m, n)));
          break;
        }
        case 'section.thales-converse': {
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          const value = share(b.second[0], b.apex, b.first[0]);
          for (const output of outputs) {
            if (!value.value || stableKey(value.value) !== stableKey(scalarValue(output))) unknown.add(app.rule);
            else known.set(scalarKey(output), value);
          }
          continue;
        }
        case 'section.parallelogram-bimedian':
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          result = operation('divide', constant(1), constant(2));
          break;
        case 'metric.foot-line-lengths': {
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          const base = length(b.a, b.b),
            first = length(b.point, b.a),
            second = length(b.point, b.b);
          const t = operation(
            'divide',
            operation('subtract', operation('add', first, base), second),
            operation('multiply', constant(2), base),
          );
          for (const output of outputs) {
            const value =
              output.kind === 'division' ? t : operation('subtract', first, operation('multiply', operation('square', t), base));
            if (!value.value || stableKey(value.value) !== stableKey(scalarValue(output))) unknown.add(app.rule);
            else known.set(scalarKey(output), value);
          }
          continue;
        }
        case 'metric.perpendicular-offset-length': {
          if (!expanded) {
            unknown.add(app.rule);
            break;
          }
          const along = length(b.corner, b.second),
            shift = length(b.first, b.point);
          const difference = operation(
            'subtract',
            operation('add', along, shift),
            operation('multiply', constant(2), operation('root', operation('multiply', along, shift))),
          );
          result = operation('add', length(b.corner, b.first), difference);
          break;
        }
        case 'regular.radius': {
          const angle = premises.find((claim) => claim.kind === 'angle');
          if (![3, 4, 6].includes(b.cycle.length) && !(b.cycle.length >= 8 && angle)) {
            unknown.add(app.rule);
            break;
          }
          const side = read(lengths[0]);
          // Equal radii in the central triangle: side² = 2R²(1 − cos θ).
          const radius =
            b.cycle.length >= 8
              ? operation('divide', side, operation('multiply', constant(2), operation('subtract', constant(1), cosineOf(angle!))))
              : b.cycle.length === 6
                ? side
                : operation('divide', side, constant(b.cycle.length === 3 ? 3 : 2));
          for (const output of outputs) {
            if (output.kind !== 'length-sq') {
              unknown.add(app.rule);
              continue;
            }
            const value =
              b.sideMidpoint && output.segment.includes(b.sideMidpoint)
                ? operation('subtract', radius, operation('divide', side, constant(4)))
                : radius;
            known.set(scalarKey(output), value);
            ordinaryValue(output);
          }
          continue;
        }
        case 'regular.side-altitude': {
          const side = read(lengths[0]);
          if (b.cycle.length === 3) result = operation('divide', operation('multiply', constant(3), side), constant(4));
          else if (b.cycle.length === 4) result = side;
          else if (expanded && b.cycle.length === 6) {
            const sideAt = b.cycle.findIndex(
              (p, at) => stableKey(canonicalLine([p, b.cycle[(at + 1) % 6]])) === stableKey(canonicalLine(b.side)),
            );
            const offset = (b.cycle.indexOf(b.vertex) - sideAt + 6) % 6;
            if (sideAt < 0 || offset < 2) {
              unknown.add(app.rule);
              break;
            }
            const triple = operation('multiply', constant(3), side);
            result = offset === 2 || offset === 5 ? operation('divide', triple, constant(4)) : triple;
          } else unknown.add(app.rule);
          break;
        }
        case 'section.diagonal-midpoints':
          // The midpoint theorem states a defining half, without a numerical computation.
          for (const output of outputs) known.set(scalarKey(output), read(output));
          continue;
        case 'relation.divided-chords-unequal': {
          const t = share(b.firstChord[0], b.first[0]),
            u = share(b.firstChord[1], b.first[0]);
          for (const [o, a, c] of [b.first, b.second]) {
            const x = symbolicLength(o, a),
              y = symbolicLength(o, c),
              z = symbolicLength(a, c);
            const product = operation('root', operation('multiply', x, y));
            const cosine = operation(
              'divide',
              operation('subtract', operation('add', x, y), z),
              operation('multiply', constant(2), product),
            );
            const first = operation('multiply', operation('square', t), x),
              second = operation('multiply', operation('square', u), y);
            operation(
              'subtract',
              operation('add', first, second),
              operation(
                'multiply',
                operation('multiply', operation('multiply', constant(2), t), u),
                operation('multiply', product, cosine),
              ),
            );
          }
          operation(
            'multiply',
            operation('square', operation('subtract', t, u)),
            operation('subtract', symbolicLength(b.first[0], b.first[1]), symbolicLength(b.second[0], b.second[1])),
          );
          continue;
        }
        case 'relation.pythagoras-exclusion':
          operation('add', length(b.at, b.a), length(b.at, b.b));
          continue;
        case 'volume.affine-scale':
        case 'distance.affine-scale':
        case 'distance.share-scale': {
          const original = premises.find((claim) => claim.kind === (b.kind === 'volume.affine-scale' ? 'tetra-volume-sq' : 'distance-sq'))!;
          const t = operation('absolute', share(b.point, b.a, b.b));
          const inverse =
            b.kind === 'distance.affine-scale' ||
            (b.kind === 'volume.affine-scale' && original.kind === 'tetra-volume-sq' && original.tetra.includes(b.point));
          const raw = operation(inverse ? 'divide' : 'multiply', ordinaryValue(original), t);
          if (outputs.length === 1 && raw.value && stableKey(radSquare(raw.value)) === stableKey(scalarValue(outputs[0])))
            ordinary.set(scalarKey(outputs[0]), raw);
          else unknown.add(app.rule);
          continue;
        }
        case 'pyramid.stated-height':
        case 'pyramid.stated-apothem':
          for (const output of outputs) {
            const value = scalarValue(output)!;
            ordinary.set(scalarKey(output), leaf(stableKey(['given-value', scalarKey(output)]), radSqrt(value)!));
          }
          continue;
        case 'metric.division-length': {
          const t = share(b.point, b.a, b.b),
            base = ordinaryLength(b.a, b.b);
          for (const output of outputs) {
            if (output.kind !== 'length-sq') {
              unknown.add(app.rule);
              continue;
            }
            const factor = output.segment.includes(b.a) ? t : operation('subtract', constant(1), t);
            const raw = operation('multiply', operation('absolute', factor), base);
            if (raw.value && stableKey(radSquare(raw.value)) === stableKey(output.value)) ordinary.set(scalarKey(output), raw);
            else unknown.add(app.rule);
          }
          continue;
        }
        case 'metric.affine-length': {
          const t = share(b.point, b.a, b.b),
            other = operation('subtract', constant(1), t);
          // The checked median special case uses its own school formula, not a generic expansion.
          if (t.value && stableKey(t.value) === stableKey(radDiv(radFromInt(1), radFromInt(2))!))
            result = operation(
              'subtract',
              operation('divide', operation('add', length(b.vertex, b.a), length(b.vertex, b.b)), constant(2)),
              operation('divide', length(b.a, b.b), constant(4)),
            );
          else
            result = operation(
              'subtract',
              operation('add', operation('multiply', other, length(b.vertex, b.a)), operation('multiply', t, length(b.vertex, b.b))),
              operation('multiply', operation('multiply', t, other), length(b.a, b.b)),
            );
          break;
        }
        case 'section.scale-length': {
          const scale = premises.find((claim) => claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments')!;
          const coefficient = directedScaleValue(
            scale as Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>,
            b.first,
            b.second,
          )!;
          const factor = expanded
            ? operation('absolute', directedShare(b.first, b.second))
            : leaf(stableKey(['directed-share', factKey(scale), b.first, b.second]), radAbs(coefficient));
          const raw = operation('multiply', factor, ordinaryLength(...b.second));
          if (outputs.length === 1 && raw.value && stableKey(radSquare(raw.value)) === stableKey(scalarValue(outputs[0])))
            ordinary.set(scalarKey(outputs[0]), raw);
          else unknown.add(app.rule);
          continue;
        }
        case 'metric.division-pair': {
          result = operation(
            'multiply',
            operation('square', operation('subtract', share(b.first, b.a, b.b), share(b.second, b.a, b.b))),
            length(b.a, b.b),
          );
          break;
        }
        case 'length.cosine': {
          // c² = a² + b² − 2·ab·cos: the product under the root carries the squared cosine of the checked angle.
          const sum = operation('add', length(b.at, b.first), length(b.at, b.second));
          const angle = premises.find((claim) => claim.kind === 'angle');
          if (angle?.kind !== 'angle') throw Error('Missing checked angle operand');
          const sign = angle.value.cosSign;
          result =
            sign === 0
              ? sum
              : operation(
                  'subtract',
                  sum,
                  operation(
                    'multiply',
                    constant(2 * sign),
                    operation(
                      'root',
                      operation('multiply', operation('multiply', length(b.at, b.first), length(b.at, b.second)), read(angle)),
                    ),
                  ),
                );
          break;
        }
        case 'angle.parallelogram-supplement': {
          // Supplementary angles have one squared cosine; only its sign changes.
          const angle = premises.find((claim) => claim.kind === 'angle');
          for (const output of outputs)
            if (angle && stableKey(scalarValue(angle)) === stableKey(scalarValue(output))) known.set(scalarKey(output), read(angle));
            else unknown.add(app.rule);
          continue;
        }
        case 'section.parallel-intercept':
          // The intercept theorem carries the established directed share to the parallel carrier.
          result = share(b.h, b.a, b.p);
          break;
        case 'regular.central-angle':
          // A central angle of a regular polygon is a tabulated constant of the polygon, not a measurement.
          for (const output of outputs) known.set(scalarKey(output), leaf(scalarKey(output), scalarValue(output)!));
          continue;
        case 'regular.chord': {
          // Cosine rule in the central isosceles triangle: chord² = 2R²(1 − cos θ).
          const angle = premises.find((claim) => claim.kind === 'angle');
          if (!angle || !lengths.length) throw Error('Missing checked chord operands');
          result = operation(
            'multiply',
            operation('multiply', constant(2), read(lengths[0])),
            operation('subtract', constant(1), cosineOf(angle)),
          );
          break;
        }
        case 'regular.transversal-division': {
          // The sine rule on four inscribed angles: a quotient of two products of tabulated sines.
          const factors = regularTransversalFactors(b.cycle, b.first, b.second);
          if (!factors) throw Error('Undefined regular transversal');
          const [s0, s1, s2, s3] = factors.sines.map((value, at) => leaf(stableKey(['sine', factors.degrees[at]]), value));
          result = operation('divide', operation('multiply', s0, s1), operation('multiply', s2, s3));
          break;
        }
        case 'section.area-parallelogram': {
          // S² = ab − ((a + b − c)/2)² over squared sides a, b and the squared diagonal c.
          const [first, second, third] = b.cycle;
          const u = length(first, second),
            v = length(second, third),
            w = length(first, third);
          result = operation(
            'subtract',
            operation('multiply', u, v),
            operation('divide', operation('square', operation('subtract', operation('add', u, v), w)), constant(4)),
          );
          break;
        }
        case 'metric.right-triangle-offset-altitude': {
          const sides = lengths.map(read);
          if (sides.length !== 3) throw Error('Missing checked triangle sides');
          result = operation('divide', operation('multiply', sides[0], sides[1]), sides[2]);
          break;
        }
        case 'angle.right-ratio': {
          const [u, v] = [b.at, b.a, b.b].filter((point) => point !== b.right).sort(compare);
          const side = (a: string, c: string) => {
            const claim = lengths.find((item) => stableKey(canonicalLine(item.segment)) === stableKey(canonicalLine([a, c])));
            return claim ? read(claim) : undefined;
          };
          let first = side(b.right, u),
            second = side(b.right, v),
            hypotenuse = side(u, v);
          hypotenuse ??= first && second ? operation('add', first, second) : undefined;
          first ??= hypotenuse && second ? operation('subtract', hypotenuse, second) : undefined;
          second ??= hypotenuse && first ? operation('subtract', hypotenuse, first) : undefined;
          if (!first || !second || !hypotenuse) throw Error('Missing checked right-triangle sides');
          result = b.at === b.right ? constant(0) : operation('divide', b.at === u ? first : second, hypotenuse);
          break;
        }
        case 'metric.pythagoras':
          result = operation('add', length(b.at, b.a), length(b.at, b.b));
          break;
        case 'metric.pythagoras-leg':
          result = operation('subtract', length(b.a, b.b), length(b.at, b.a));
          break;
        case 'metric.isosceles-altitude':
          result = operation('subtract', length(b.vertex, b.a), operation('divide', length(b.a, b.b), constant(4)));
          break;
        case 'metric.right-triangle-altitude':
          result = operation('divide', operation('multiply', length(b.at, b.a), length(b.at, b.b)), length(b.a, b.b));
          break;
        case 'area.heron': {
          const [a, c, d] = b.triangle,
            x = length(a, c),
            y = length(c, d),
            z = length(d, a);
          const pair = (u: Expression, v: Expression) => operation('multiply', constant(2), operation('multiply', u, v));
          result = operation(
            'divide',
            operation(
              'subtract',
              operation(
                'subtract',
                operation('subtract', operation('add', operation('add', pair(x, y), pair(y, z)), pair(z, x)), operation('square', x)),
                operation('square', y),
              ),
              operation('square', z),
            ),
            constant(16),
          );
          break;
        }
        case 'area.right-triangle':
        case 'area.base-altitude': {
          const at = b.kind === 'area.right-triangle' ? b.rightVertex : b.vertex;
          const ends = b.triangle.filter((point) => point !== at);
          const first = b.kind === 'area.right-triangle' ? ordinaryLength(at, ends[0]) : ordinaryLength(ends[0], ends[1]);
          const second = b.kind === 'area.right-triangle' ? ordinaryLength(at, ends[1]) : ordinaryLength(at, b.foot);
          const raw = operation('divide', operation('multiply', first, second), constant(2));
          if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
            unknown.add(app.rule);
          else ordinary.set(scalarKey(outputs[0]), raw);
          continue;
        }
        case 'area.equilateral': {
          const raw = operation(
            'divide',
            operation('multiply', leaf('constant:sqrt3', radSqrt(radFromInt(3))!), length(b.triangle[0], b.triangle[1])),
            constant(4),
          );
          if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
            unknown.add(app.rule);
          else ordinary.set(scalarKey(outputs[0]), raw);
          continue;
        }
        case 'volume.base-height': {
          const raw = operation(
            'divide',
            operation('multiply', ordinaryByKind('triangle-area-sq'), ordinaryLength(b.apex, b.foot)),
            constant(3),
          );
          if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
            unknown.add(app.rule);
          else ordinary.set(scalarKey(outputs[0]), raw);
          continue;
        }
        case 'volume.trirectangular':
          result = operation(
            'divide',
            b.ends.map((end) => length(b.vertex, end)).reduce((a, c) => operation('multiply', a, c)),
            constant(36),
          );
          break;
        case 'volume.box-corners': {
          // V = abc / 6 from the three edges at a corner, kept in squares like the trirectangular rule.
          const edges = premises.filter((claim) => claim.kind === 'length-sq');
          if (edges.length !== 3) throw Error('Missing checked box edges');
          result = operation('divide', edges.map(read).reduce((a, c) => operation('multiply', a, c)), constant(9));
          break;
        }
        case 'solid.tetrahedron-volume':
          // The solid's volume restates the established tetrahedron volume.
          result = read(premises.find((claim) => claim.kind === 'tetra-volume-sq')!);
          break;
        case 'distance.from-volume':
          result = operation('divide', operation('multiply', constant(9), byKind('tetra-volume-sq')), byKind('triangle-area-sq'));
          break;
        case 'distance.from-foot':
        case 'distance.perpendicular':
          result = length(b.point, b.foot);
          break;
        case 'distance.zero':
          result = constant(0);
          break;
        case 'area.triangle-polygon':
        case 'section.area-goal':
          result = read(premises.find((claim) => scalarValue(claim))!);
          break;
        case 'angle.cosine': {
          // cos² = (a + b − c)² / (4ab) over the squared sides a, b, c of the triangle (the cosine rule).
          const first = length(b.at, b.a),
            second = length(b.at, b.b);
          result = operation(
            'divide',
            operation('square', operation('subtract', operation('add', first, second), length(b.a, b.b))),
            operation('multiply', constant(4), operation('multiply', first, second)),
          );
          break;
        }
        case 'angle.right-tangent': {
          // tan = opposite / adjacent: one division of the legs; the angle is then read as an arctangent.
          const legs = premises.filter((claim) => claim.kind === 'length-sq');
          if (legs.length !== 2) throw Error('Missing checked legs');
          operation('divide', read(legs[0]), read(legs[1]));
          for (const output of outputs) known.set(scalarKey(output), leaf(scalarKey(output), scalarValue(output)!));
          continue;
        }
        case 'angle.line-plane-normal':
          // The angle between a line and a plane is the complement of its angle with the plane's normal.
          result = operation('subtract', constant(1), read(premises.find((claim) => claim.kind === 'angle')!));
          break;
        case 'angle.line-plane-distance': {
          // sin φ = h / d in the right triangle of the line, its foot and the point: cos² = 1 − h²/d².
          const height = premises.at(-2),
            slant = premises.at(-1);
          if (height?.kind !== 'distance-sq' || slant?.kind !== 'length-sq') throw Error('Missing checked line–plane operands');
          const value = operation('subtract', constant(1), operation('divide', read(height), read(slant)));
          for (const output of outputs) {
            if (!value.value || stableKey(value.value) !== stableKey(scalarValue(output))) unknown.add(app.rule);
            else known.set(scalarKey(output), value);
          }
          continue;
        }
        case 'square.midpoint-radius':
          // The distance from the centre of a square to a side midpoint is half the side: its square is a quarter.
          result = operation('divide', read(premises[3]), constant(4));
          break;
        case 'angle.area-projection':
          // cos φ = S_projection / S_triangle, kept in squared areas.
          result = operation('divide', read(premises[1]), read(premises[0]));
          break;
        case 'metric.translation-length':
          // A translated vertex: 2(VM² + BM²) − VB² from the median identity in the parallelogram.
          result = operation(
            'subtract',
            operation('multiply', constant(2), operation('add', read(premises[2]), read(premises[4]))),
            read(premises[3]),
          );
          break;
        case 'metric.parallel-heights':
          // Two equally directed perpendiculars: |XY|² = base² + (difference of the shares)² · height².
          result = operation(
            'add',
            length(b.firstFoot, b.secondFoot),
            operation(
              'multiply',
              operation(
                'square',
                operation('subtract', share(b.second, b.secondFoot, b.secondTop), share(b.first, b.firstFoot, b.firstTop)),
              ),
              length(b.firstFoot, b.firstTop),
            ),
          );
          break;
        case 'similarity.parallel-division':
          // The segment cut by a parallel is the square of the share times the base.
          result = operation('multiply', operation('square', share(b.point, b.vertex, b.first)), length(b.first, b.second));
          break;
        case 'measure.ratio-lengths':
          result = operation('divide', length(...b.numerator), length(...b.denominator));
          break;
        case 'measure.ratio-scale':
          result = operation('square', directedShare(b.numerator, b.denominator));
          break;
        case 'measure.trace-meeting': {
          const t = share(b.point, b.a, b.b);
          result =
            b.measure === 'ratio'
              ? operation('square', operation('divide', t, operation('subtract', constant(1), t)))
              : operation('multiply', operation('square', t), length(b.a, b.b));
          break;
        }
        case 'distance.lines-volume': {
          // d = 6V / (ab sin φ), kept in squares: d² = 36 V² / (a² b² sin² φ).
          const [volume, first, second, angle] = premises;
          result = operation(
            'divide',
            operation('multiply', constant(36), read(volume)),
            operation('multiply', operation('multiply', read(first), read(second)), operation('subtract', constant(1), read(angle))),
          );
          break;
        }
        case 'solid.prism-volume':
        case 'solid.pyramid-volume': {
          const prism = b.kind === 'solid.prism-volume';
          const product = operation('multiply', ordinaryByKind('polygon-area-sq'), ordinaryLength(b.apex, b.foot));
          const raw = prism ? product : operation('divide', product, constant(3));
          if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
            unknown.add(app.rule);
          else ordinary.set(scalarKey(outputs[0]), raw);
          continue;
        }
        case 'solid.octahedron-volume': {
          // V = S·(h₁ + h₂) / 3 with the two pole heights over the common equator.
          const height = operation('add', ordinaryValue(premises.at(-3)!), ordinaryValue(premises.at(-1)!));
          const raw = operation('divide', operation('multiply', ordinaryValue(premises[0]), height), constant(3));
          if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
            unknown.add(app.rule);
          else ordinary.set(scalarKey(outputs[0]), raw);
          continue;
        }
        case 'volume.bipyramid-sum': {
          const parts = premises.filter((claim) => claim.kind === 'polyhedron-volume-sq').map(ordinaryValue);
          if (parts.length < 2) throw Error('Missing checked bipyramid parts');
          const raw = parts.reduce((sum, part) => operation('add', sum, part));
          if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
            unknown.add(app.rule);
          else ordinary.set(scalarKey(outputs[0]), raw);
          continue;
        }
        case 'solid.surface-sum': {
          // The total is the sum of the face areas; its radical terms have no further operand.
          const faces = premises.filter((claim) => claim.kind === 'polygon-area-sq').map(ordinaryValue);
          if (!faces.length) throw Error('Missing checked face areas');
          faces.reduce((sum, face) => operation('add', sum, face));
          continue;
        }
        case 'volume.tetrahedron-cut': {
          const shares = premises.filter((claim) => claim.kind === 'division').map(read);
          if (!shares.length) throw Error('Missing checked cut shares');
          result = shares.reduce((product, share) => operation('multiply', product, share));
          break;
        }
        case 'volume.partition-ratio': {
          const proved = read(premises.find((claim) => claim.kind === 'volume-ratio')!);
          const weight = (part: 'whole' | 'small' | 'remainder') =>
            part === 'whole' ? constant(1) : part === 'small' ? proved : operation('subtract', constant(1), proved);
          result = operation('divide', weight(b.numerator), weight(b.denominator));
          break;
        }
        default:
          unknown.add(app.rule);
      }
      if (result && outputs.length === 1 && (!result.value || stableKey(result.value) === stableKey(scalarValue(outputs[0])))) {
        known.set(scalarKey(outputs[0]), result);
        if (
          ['metric.affine-length', 'metric.isosceles-altitude', 'regular.side-altitude'].includes(app.rule) ||
          (['metric.pythagoras', 'metric.pythagoras-leg', 'metric.right-triangle-altitude'].includes(app.rule) &&
            needsLengthEvaluation(app, { applications, root }))
        )
          ordinaryValue(outputs[0]);
      } else if (result) {
        // An application whose scalar output nothing consumes (only its constructed foot is used) owes no arithmetic.
        if (outputs.length) unknown.add(app.rule);
        else for (const key of nodes.keys()) if (!before.has(key)) nodes.delete(key);
      }
    } catch {
      unknown.add(app.rule);
    }
    if (unknown.has(app.rule)) {
      for (const key of nodes.keys()) if (!before.has(key)) nodes.delete(key);
      for (const output of outputs) if (scalarValue(output)) known.set(scalarKey(output), read(output));
    }
  }
  const conclusion = archive.get(root.app)?.outputs[root.output];
  if (conclusion && conclusion.kind.endsWith('-sq') && scalarValue(conclusion)) {
    try {
      ordinaryValue(conclusion);
    } catch {
      unknown.add('answer-root');
    }
  }
  const fractions = [...nodes.values()].reduce((sum, node) => sum + node.fractions, 0);
  const radicals = [...nodes.values()].reduce((sum, node) => sum + node.radicals, 0);
  return {
    operations: nodes.size,
    fractions,
    radicals,
    work: nodes.size + fractions + radicals,
    unknown: [...unknown].sort(),
  };
}
