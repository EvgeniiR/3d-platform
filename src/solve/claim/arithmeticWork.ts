import { parallelogramTraceCarriers } from '../rules/sectionParallelogramTrace';
import { exactCubeRoot } from '../../math/cubeRoot';
/** Audited school arithmetic expressions, separate from renderer packaging and machine work. */
import {
  radAbs,
  radAdd,
  radSub,
  radMul,
  radDiv,
  radEq,
  radSign,
  radSquare,
  radSqrt,
  radFromInt,
  radFromRat,
  type Rad,
} from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine, compare, factKey, stableKey } from './identity';
import { compoundWork, isScalarReading, needsLengthEvaluation } from './compoundWork';
import { directedScaleValue } from '../rules/sectionRatios';
import { hexagonSideExtensions, regularTransversalFactors } from '../rules/regularTransversal';
import { diagonalMidpointTheoremConclusions } from '../rules/sectionShapes';
import { inverseSource } from '../rules/inverseVolumeSource';
import { pyramidInradiusFactor } from '../rules/pyramidAltitude';
import { validateFigureSource } from '../rules/figureSources';
import type { Application, Claim, Cycle, EvidenceRef, LineRef, ProofSnapshot } from './types';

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
/** These readings retain their exact original operands in independently checked explanations. */
const EXPLANATION_READINGS: ReadonlySet<string> = new Set([
  'section.division-scale',
  'section.scale-as-division',
  'section.triangle-scale',
  'section.thales',
  'section.midline-median',
  'projection.division',
  'projection.parallel-division',
  'centre.triangle-median',
  'structure.box-centre-frame',
  'pyramid.apothem-height',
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
export function schoolArithmeticQuantityKey(claim: Claim): string {
  if (claim.kind === 'length-sq') return stableKey(['length-square', canonicalLine(claim.segment)]);
  if (claim.kind === 'triangle-area-sq') return stableKey(['area-square', [...claim.triangle].sort()]);
  if (claim.kind === 'polygon-area-sq' || claim.kind === 'section-area-sq') return stableKey(['area-square', [...claim.cycle].sort()]);
  if (claim.kind === 'tetra-volume-sq') return stableKey(['volume-square', [...claim.tetra].sort()]);
  const { value: _value, ...identity } = claim as Claim & { value?: unknown };
  return factKey(identity as Claim);
}
const scalarKey = schoolArithmeticQuantityKey;
interface Expression {
  key: number;
  value?: Rad;
}
export type SchoolArithmeticOperation = 'add' | 'subtract' | 'multiply' | 'divide' | 'square' | 'root' | 'cube-root' | 'absolute';
type Operation = SchoolArithmeticOperation;
export interface SchoolArithmeticSource {
  readonly kind: 'pyramid-apothem-squared' | 'pyramid-height-squared';
  readonly apex: string;
  readonly cycle: Cycle;
}
export type SchoolArithmeticNamedIntermediate =
  | { readonly role: 'base-inradius-squared'; readonly cycle: Cycle; readonly expression: number }
  | { readonly role: 'edge-share'; readonly point: string; readonly edge: LineRef; readonly expression: number }
  | { readonly role: 'diagonal-squared' | 'projection-squared'; readonly segment: LineRef; readonly expression: number };
/** Exact expression data, shared by teaching work and independently checked explanations. */
export type SchoolArithmeticExpression =
  | {
      readonly id: number;
      readonly kind: 'quantity';
      readonly quantity: string;
      readonly value?: Rad;
      /** Concrete provenance is required by explanations, while the cost ledger may intern quantities. */
      readonly evidence?: EvidenceRef;
      readonly reading?: 'scalar' | 'positive-root';
      /** An intrinsic stated dimension has no constructed segment or fabricated evidence port. */
      readonly source?: SchoolArithmeticSource;
    }
  | {
      readonly id: number;
      readonly kind: 'operation';
      readonly operation: Operation;
      readonly operands: readonly number[];
      readonly value?: Rad;
    };
export interface SchoolArithmeticExplanation {
  readonly expressions: readonly SchoolArithmeticExpression[];
  readonly applications: readonly {
    readonly owner: string;
    /** Every expression the original school computation reads, including cancelled operands. */
    readonly expressions: readonly number[];
    readonly results: readonly {
      readonly evidence: EvidenceRef;
      readonly expression: number;
      readonly reading: 'scalar' | 'positive-root';
    }[];
    readonly namedIntermediates?: readonly SchoolArithmeticNamedIntermediate[];
  }[];
  readonly unsupported: readonly string[];
}
interface ExpressionCapture {
  readonly expressions: Map<number, SchoolArithmeticExpression>;
  readonly applications: SchoolArithmeticExplanation['applications'][number][];
}
/** This compiler exposes the ledger's original operations; it invents no new theorem formulas. */
const explanations = new WeakMap<readonly Application[], WeakMap<ProofSnapshot, Map<string, SchoolArithmeticExplanation>>>();
/** The reconstruction depends only on the checked proof, so every paragraph partition of it shares one. */
export function schoolArithmeticExplanation(
  snapshot: ProofSnapshot,
  applications: readonly Application[],
  root: EvidenceRef,
): SchoolArithmeticExplanation {
  const bySnapshot = explanations.get(applications) ?? new WeakMap<ProofSnapshot, Map<string, SchoolArithmeticExplanation>>();
  explanations.set(applications, bySnapshot);
  const byRoot = bySnapshot.get(snapshot) ?? new Map<string, SchoolArithmeticExplanation>();
  bySnapshot.set(snapshot, byRoot);
  const key = stableKey(root);
  const known = byRoot.get(key);
  if (known) return known;
  const computed = reconstructSchoolArithmetic(snapshot, applications, root);
  byRoot.set(key, computed);
  return computed;
}

function reconstructSchoolArithmetic(
  snapshot: ProofSnapshot,
  applications: readonly Application[],
  root: EvidenceRef,
): SchoolArithmeticExplanation {
  const capture: ExpressionCapture = { expressions: new Map(), applications: [] };
  const audit = auditArithmetic(snapshot, applications, root, true, capture);
  return {
    expressions: [...capture.expressions.values()],
    applications: capture.applications,
    unsupported: audit.unknown,
  };
}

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
  capture?: ExpressionCapture,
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
  let expressionUses: Set<number> | undefined;
  let currentApplication: Application | undefined;
  let currentPremiseEvidence: ReadonlyMap<Claim, EvidenceRef> | undefined;
  let namedIntermediates: SchoolArithmeticNamedIntermediate[] | undefined;
  const use = (expression: Expression): Expression => {
    expressionUses?.add(expression.key);
    return expression;
  };
  const leaf = (key: string, value?: Rad, evidence?: EvidenceRef, source?: SchoolArithmeticSource): Expression => {
    const id = identity(stableKey(source ? ['source', key, source] : evidence ? ['leaf', key, evidence] : ['leaf', key]));
    if (capture)
      capture.expressions.set(id, {
        id,
        kind: 'quantity',
        quantity: key,
        ...(value ? { value } : {}),
        ...(evidence ? { evidence, reading: 'scalar' } : {}),
        ...(source ? { source } : {}),
      });
    return use({ key: id, value });
  };
  const constant = (value: number) => leaf(`constant:${value}`, radFromInt(value));
  // Presentation compares mathematical DAG structure, never provenance or local ledger ids.
  const displayComparisons = new Map<number, Map<number, number>>();
  const compareDisplayOperands = (first: number, second: number): number => {
    if (first === second) return 0;
    const retained = displayComparisons.get(first)?.get(second);
    if (retained !== undefined) return retained;
    const a = capture!.expressions.get(first)!,
      b = capture!.expressions.get(second)!;
    let order = compare(a.kind, b.kind);
    if (!order && a.kind === 'quantity' && b.kind === 'quantity') order = compare(a.quantity, b.quantity);
    if (!order && a.kind === 'operation' && b.kind === 'operation') {
      order = compare(a.operation, b.operation) || a.operands.length - b.operands.length;
      for (let at = 0; !order && at < a.operands.length; at++) order = compareDisplayOperands(a.operands[at], b.operands[at]);
    }
    const forward = displayComparisons.get(first) ?? new Map<number, number>();
    forward.set(second, order);
    displayComparisons.set(first, forward);
    const reverse = displayComparisons.get(second) ?? new Map<number, number>();
    reverse.set(first, -order);
    displayComparisons.set(second, reverse);
    return order;
  };
  /** A number stands before what it multiplies: 2·a²·b², never a²·b²·2. */
  const compareDisplayFactors = (first: number, second: number): number => {
    const number = (id: number) => {
      const entry = capture!.expressions.get(id)!;
      return entry.kind === 'quantity' && entry.quantity.startsWith('constant:');
    };
    return Number(number(second)) - Number(number(first)) || compareDisplayOperands(first, second);
  };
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
                    : kind === 'cube-root'
                      ? exactCubeRoot(a)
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
    if (capture)
      capture.expressions.set(key, {
        id: key,
        kind: 'operation',
        operation: kind,
        operands: (kind === 'add'
          ? [...operands].sort((a, b) => compareDisplayOperands(a.key, b.key))
          : kind === 'multiply'
            ? [...operands].sort((a, b) => compareDisplayFactors(a.key, b.key))
            : operands
        ).map((operand) => operand.key),
        ...(value ? { value } : {}),
      });
    return use({ key, value });
  };
  const read = (claim: Claim): Expression => {
    const key = scalarKey(claim),
      value = scalarValue(claim);
    if (!value) throw Error('Missing checked scalar operand');
    if (capture && currentApplication) {
      const evidence =
        currentPremiseEvidence?.get(claim) ??
        currentApplication.premises.find((ref) => archive.get(ref.app)!.outputs[ref.output] === claim) ??
        currentApplication.premises.find((ref) => scalarKey(archive.get(ref.app)!.outputs[ref.output]) === key);
      if (evidence) return leaf(key, value, evidence);
    }
    return use(known.get(key) ?? (ordinary.has(key) ? operation('square', ordinary.get(key)!) : leaf(key, value)));
  };
  const ordinaryValue = (claim: Claim): Expression => {
    const key = scalarKey(claim);
    if (capture && currentApplication?.premises.some((ref) => scalarKey(archive.get(ref.app)!.outputs[ref.output]) === key))
      return operation('root', read(claim));
    const retained = ordinary.get(key);
    if (retained) return use(retained);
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
    // One view per ordered port preserves provenance even when two original producers
    // happen to return the same immutable claim object.
    const premises = app.premises.map((ref) => {
      const claim = archive.get(ref.app)!.outputs[ref.output];
      return capture ? ({ ...claim } as Claim) : claim;
    });
    currentPremiseEvidence = capture ? new Map(premises.map((claim, index) => [claim, app.premises[index]])) : undefined;
    const outputs = app.outputs.filter(
      (claim, index) => needed.has(stableKey([app.id, index])) && (scalarValue(claim) || claim.kind === 'solid-surface-area'),
    );
    expressionUses = capture ? new Set() : undefined;
    namedIntermediates = capture ? [] : undefined;
    currentApplication = app;
    try {
      // These original geometric theorems assert predicates only; independent replay,
      // rather than an invented scalar computation, verifies their displayed assertions.
      if (capture && !outputs.length && ['classification.cube-equator', 'classification.cube-poles'].includes(app.rule)) continue;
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
      if (
        app.rule === 'source.admit' ||
        app.rule === 'inverse.volume-source' ||
        app.rule.startsWith('definition.') ||
        app.rule.startsWith('construction.')
      ) {
        for (const output of outputs) {
          const key = scalarKey(output);
          if (!known.has(key) && !ordinary.has(key)) known.set(key, leaf(key, scalarValue(output)!));
        }
        continue;
      }
      if ((isScalarReading(app) || LEDGER_READINGS.has(app.rule)) && !(capture && EXPLANATION_READINGS.has(app.rule))) {
        for (const output of outputs) {
          // Only the binding's proved transfer supplies an alias; equal numeric values do not.
          const established =
            b.kind === 'metric.equal-segment'
              ? premises.find(
                  (claim) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(b.first)),
                )
              : b.kind === 'distance.equal-transfer'
                ? premises.find((claim) => claim.kind === 'distance-sq' && claim.point === b.other && claim.plane === b.plane)
                : output.kind === 'angle'
                  ? premises.find((claim) => claim.kind === 'angle')
                  : b.kind === 'area.native-congruent-faces'
                    ? premises.find(
                        (claim) =>
                          claim.kind === 'polygon-area-sq' &&
                          factKey({ ...claim, value: radFromInt(0) }) ===
                            factKey({ kind: 'polygon-area-sq', cycle: b.representative, value: radFromInt(0) }),
                      )
                    : ['distance.to-line', 'distance.lines-common-perpendicular'].includes(b.kind)
                      ? premises.find((claim) => claim.kind === 'length-sq')
                      : ['distance.lines-parallel', 'distance.lines-plane'].includes(b.kind)
                        ? premises.find((claim) => claim.kind === 'distance-sq' || claim.kind === 'distance-to-line-sq')
                        : undefined;
          if (established) known.set(scalarKey(output), read(established));
          else if (b.kind === 'angle.equilateral-median')
            known.set(scalarKey(output), leaf('constant:equilateral-half-angle-cos-squared', scalarValue(output)!));
          else if (b.kind === 'angle.equilateral')
            known.set(scalarKey(output), leaf('constant:equilateral-cos-squared', scalarValue(output)!));
          else if (b.kind === 'angle.lines-directions' || b.kind === 'angle.rays-directions') {
            const relation = premises[0];
            if (
              !relation ||
              !['orthogonal-directions', 'parallel-directions', 'equal-directed-segments', 'division'].includes(relation.kind)
            )
              throw Error('Missing checked angle direction relation');
            const value = constant(relation.kind === 'orthogonal-directions' ? 0 : 1);
            if (!value.value || stableKey(value.value) !== stableKey(scalarValue(output)))
              throw Error('Direction relation and terminal angle disagree');
            known.set(scalarKey(output), value);
          } else if (b.kind === 'angle.line-plane-parallel') known.set(scalarKey(output), constant(1));
          else if (b.kind === 'distance.to-line' && b.point === b.foot) known.set(scalarKey(output), constant(0));
          else known.set(scalarKey(output), read(output));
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
        if (division.a === a) return read(division);
        const reversed = operation('subtract', constant(1), read(division));
        complements.set(reversed.key, read(division));
        return reversed;
      };
      // The complement of a share that is itself a complement is the share it complements: 1 − (1 − x) = x.
      const complements = new Map<number, Expression>();
      const complement = (value: Expression): Expression => complements.get(value.key) ?? operation('subtract', constant(1), value);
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
          case 'classification.cube-centre-edges': {
            const edge = byKind('length-sq'),
              value = operation('divide', edge, constant(2));
            for (const output of outputs) {
              if (output.kind !== 'length-sq' || stableKey(value.value) !== stableKey(output.value))
                throw Error('Original cube-centre length mismatch');
              known.set(scalarKey(output), value);
            }
            continue;
          }
          case 'section.division-scale': {
            const t = share(b.division.point, b.division.a, b.division.b);
            for (const output of outputs) {
              if (output.kind !== 'directed-scale') throw Error('Missing original directed scale output');
              const value = output.first[0] === b.division.a ? t : complement(t);
              if (stableKey(value.value) !== stableKey(output.scale)) throw Error('Division scale mismatch');
              known.set(scalarKey(output), value);
            }
            continue;
          }
          case 'section.scale-as-division':
            result = directedShare([b.a, b.point], [b.a, b.b]);
            break;
          case 'section.pyramid-reflected-cut':
            result = share(b.original, b.mirror[0], b.pair[0]);
            break;
          case 'section.triangle-scale':
          case 'section.thales': {
            const value =
              b.kind === 'section.triangle-scale' ? directedShare(b.knownFirst, b.knownSecond) : share(b.second[0], b.apex, b.first[0]);
            for (const output of outputs) {
              if (stableKey(value.value) !== stableKey(scalarValue(output))) throw Error('Transported triangle scale mismatch');
              known.set(scalarKey(output), value);
            }
            continue;
          }
          case 'section.midline-median':
            result = byKind('parallel-triangles');
            break;
          case 'projection.division':
          case 'projection.parallel-division':
            result = share(b.point, b.a, b.b);
            break;
          case 'centre.triangle-median':
            result = operation('divide', constant(2), constant(3));
            break;
          case 'centre.medians-cross': {
            const share = operation('divide', constant(2), constant(3));
            for (const output of outputs) {
              if (output.kind !== 'division' || stableKey(share.value) !== stableKey(output.t))
                throw Error('Original median share mismatch');
              known.set(scalarKey(output), share);
            }
            continue;
          }
          case 'structure.box-centre-frame': {
            const half = operation('divide', constant(1), constant(2));
            for (const output of outputs) {
              if (output.kind !== 'division' || stableKey(output.t) !== stableKey(half.value))
                throw Error('Original centre frame mismatch');
              known.set(scalarKey(output), half);
            }
            continue;
          }
          case 'inverse.box-edge': {
            const box = snapshot.figure;
            if (box?.kind !== 'box' || !box.given || !lengths.length) throw Error('Missing original inverse box givens');
            const values = lengths.map(read);
            let value: Expression | undefined;
            switch (box.given.mode) {
              case 'cube-face-diagonal':
                value = operation('divide', values[0], constant(2));
                break;
              case 'cube-space-diagonal':
                value = operation('divide', values[0], constant(3));
                break;
              case 'space-diagonal':
                value = b.axis < 2 ? values[b.axis] : operation('subtract', operation('subtract', values[2], values[0]), values[1]);
                break;
              case 'face-diagonals': {
                const [xy, xz, yz] = values;
                value = operation(
                  'divide',
                  b.axis === 0
                    ? operation('subtract', operation('add', xy, xz), yz)
                    : b.axis === 1
                      ? operation('subtract', operation('add', xy, yz), xz)
                      : operation('subtract', operation('add', xz, yz), xy),
                  constant(2),
                );
                break;
              }
            }
            if (!value?.value) throw Error('Unsupported inverse box arithmetic');
            for (const output of outputs)
              if (output.kind === 'length-sq' && stableKey(value.value) === stableKey(output.value)) known.set(scalarKey(output), value);
              else unknown.add(app.rule);
            continue;
          }
          case 'inverse.volume-length': {
            const source = inverseSource(snapshot);
            if (!source) throw Error('Missing original inverse volume givens');
            const stated = (key: string): Expression => {
              const claim = snapshot.sources[key]?.claim;
              const actual = claim && premises.find((premise) => factKey(premise) === factKey(claim));
              if (!actual) throw Error('Missing original inverse volume operand');
              return ordinaryValue(actual);
            };
            const volume = stated('volume'),
              id = source.template;
            let coefficient: Expression;
            if (
              ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'].includes(id)
            ) {
              const angle = premises.find((claim) => claim.kind === 'angle');
              if (!angle) throw Error('Missing original base angle');
              const divisor =
                (['general-prism', 'general-triangular-pyramid', 'general-tetrahedron'].includes(id) ? 2 : 1) *
                (['parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'].includes(id) ? 3 : 1);
              coefficient = operation('divide', operation('root', operation('subtract', constant(1), read(angle))), constant(divisor));
            } else
              coefficient = leaf(
                `constant:inverse-volume-coefficient:${id}:${snapshot.admission?.scene.template?.params.n ?? ''}`,
                source.coefficient,
              );
            let raw: Expression;
            if (id === 'trapezoid-prism') {
              const twiceVolume = operation('multiply', constant(2), volume);
              raw =
                source.unknown === 'a' || source.unknown === 'b'
                  ? operation(
                      'subtract',
                      operation('divide', twiceVolume, operation('multiply', stated('k'), stated('h'))),
                      stated(source.unknown === 'a' ? 'b' : 'a'),
                    )
                  : operation(
                      'divide',
                      twiceVolume,
                      operation('multiply', operation('add', stated('a'), stated('b')), stated(source.unknown === 'k' ? 'h' : 'k')),
                    );
            } else if (['cube', 'tetrahedron', 'octahedron'].includes(id))
              raw = operation('cube-root', operation('divide', volume, coefficient));
            else if (id === 'prism' || id === 'pyramid')
              raw =
                source.unknown === 'h'
                  ? operation('divide', volume, operation('multiply', coefficient, operation('square', stated('a'))))
                  : operation('root', operation('divide', volume, operation('multiply', coefficient, stated('h'))));
            else
              raw = operation(
                'divide',
                volume,
                Object.keys(source.known)
                  .map(stated)
                  .reduce((product, value) => operation('multiply', product, value), coefficient),
              );
            if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
              unknown.add(app.rule);
            else ordinary.set(scalarKey(outputs[0]), raw);
            continue;
          }
          case 'area.edge-scale': {
            const base = byKind('triangle-area-sq'),
              t = share(b.point, b.a, b.b);
            for (const output of outputs) {
              if (output.kind !== 'triangle-area-sq') {
                unknown.add(app.rule);
                continue;
              }
              const factor = output.triangle.includes(b.a) ? t : complement(t);
              const value = operation('multiply', operation('square', factor), base);
              if (!value.value || stableKey(value.value) !== stableKey(output.value)) unknown.add(app.rule);
              else known.set(scalarKey(output), value);
            }
            continue;
          }
          case 'area.common-angle': {
            const value = operation(
              'multiply',
              operation('multiply', operation('square', share(b.first, b.at, b.a)), operation('square', share(b.second, b.at, b.b))),
              byKind('triangle-area-sq'),
            );
            const output = outputs[0];
            if (output?.kind !== 'triangle-area-sq' || !value.value || stableKey(value.value) !== stableKey(output.value))
              unknown.add(app.rule);
            else known.set(scalarKey(output), value);
            continue;
          }
          case 'section.area-rectangle':
          case 'section.area-perpendicular-diagonals':
          case 'section.area-parallel-bases':
          case 'section.area-trapezoid':
          case 'section.area-fan':
          case 'section.area-interior-fan':
          case 'section.area-partition':
          case 'area.regular-fan':
          case 'section.area-homothety':
          case 'area.triangle-homothety':
          case 'section.area-projection':
          case 'section.area-corner-cuts':
          case 'section.area-triangle-cuts':
          case 'section.area-three-similar-cuts':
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
            else if (b.kind === 'section.area-trapezoid') {
              // The leg c and the other leg d cut off a triangle with the side x = a - b; its height over x is the trapezoid's height.
              const at = b.cycle.findIndex(
                (point, i) => stableKey(canonicalLine([point, b.cycle[(i + 1) % 4]])) === stableKey(canonicalLine(b.bases[0])),
              );
              const edge = (i: number) => ordinaryLength(b.cycle[i % 4], b.cycle[(i + 1) % 4]);
              const [x, c, d] = [operation('subtract', edge(at), edge(at + 2)), edge(at + 1), edge(at + 3)];
              const offset = operation(
                'divide',
                operation('subtract', operation('add', operation('square', x), operation('square', c)), operation('square', d)),
                operation('multiply', constant(2), x),
              );
              const height = operation('root', operation('subtract', operation('square', c), operation('square', offset)));
              raw = operation('divide', operation('multiply', operation('add', edge(at), edge(at + 2)), height), constant(2));
            } else if (b.kind === 'area.regular-fan')
              raw = operation('multiply', ordinaryByKind('triangle-area-sq'), constant(b.cycle.length));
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
            } else if (b.kind === 'section.area-three-similar-cuts') {
              const share = premises.find((c) => c.kind === 'division' && c.point === b.cycle[0]);
              if (!share || share.kind !== 'division') throw Error('Missing initial edge share');
              const t = share.a === b.reference[0] ? read(share) : operation('subtract', constant(1), read(share));
              namedIntermediates?.push({ role: 'edge-share', point: b.cycle[0], edge: [b.reference[0], b.opposite[0]], expression: t.key });
              const whole = operation('square', operation('add', constant(1), t));
              const removed = operation('multiply', constant(3), operation('square', t));
              raw = operation('multiply', ordinaryByKind('triangle-area-sq'), operation('subtract', whole, removed));
            } else if (b.kind === 'section.area-triangle-cuts') {
              const [whole, ...removed] = premises.filter((claim) => claim.kind === 'triangle-area-sq').map(ordinaryValue);
              if (!whole || !removed.length) throw Error('Missing checked corner areas');
              raw = operation(
                'subtract',
                whole,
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
            else if (b.kind === 'section.area-homothety' || b.kind === 'area.triangle-homothety') {
              // Every checked ray gives the same scale. Read it directly when possible; a midpoint bisects in either direction.
              const divisions = premises.filter((claim) => claim.kind === 'division');
              const direct = divisions.find((d) => d.a === b.apex) ?? divisions.find((d) => radEq(d.t, radFromRat(rat(1, 2))));
              const ratio = direct ? read(direct) : share(b.first[0], b.apex, b.second[0]);
              const area = ordinaryByKind(b.kind === 'section.area-homothety' ? 'polygon-area-sq' : 'triangle-area-sq');
              raw = operation('multiply', area, operation('square', ratio));
            } else {
              const areas = premises.filter((claim) => claim.kind === 'triangle-area-sq' || claim.kind === 'polygon-area-sq');
              const count =
                b.kind === 'section.area-fan'
                  ? b.triangles.length
                  : b.kind === 'section.area-interior-fan'
                    ? b.cycle.length
                    : b.parts.length;
              if (areas.length !== count || !areas.length) throw Error('Missing checked partition area');
              raw = areas.map(ordinaryValue).reduce((a, c) => operation('add', a, c));
            }
            if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
              unknown.add(app.rule);
            else ordinary.set(scalarKey(outputs[0]), raw);
            continue;
          }
          case 'section.division-solve': {
            const { a, b: reference, point } = b.target;
            const numerator = b.equations.find((equation) => equation.point === point);
            const denominator = b.equations.find((equation) => equation.point === reference);
            if (numerator && denominator) {
              const far = numerator.a === a ? numerator.b : numerator.b === a ? numerator.a : undefined;
              if (far && ((denominator.a === a && denominator.b === far) || (denominator.b === a && denominator.a === far))) {
                // Both shares use the same original segment, so dividing them cancels that segment.
                result = operation('divide', share(point, a, far), share(reference, a, far));
                break;
              }
            }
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
                  value = operation('divide', operation('subtract', p, operation('multiply', t, z!)), complement(t));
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
            // Two equations on one carrier can each keep two unknown positions (the shared line fixes only the unknown ratio):
            // the pair is then a 2×2 linear system, solved by Cramer's rule with every operand explicit.
            const unresolved = [...new Set(b.equations.flatMap((equation) => [equation.point, equation.a, equation.b]))].filter(
              (id) => !positions.has(id),
            );
            if (!positions.has(b.target.point) && b.equations.length === 2 && unresolved.length === 2) {
              const [u, v] = unresolved;
              // x_point − (1 − t)·x_a − t·x_b = 0, with the known positions moved to the right-hand side.
              const row = (equation: (typeof b.equations)[number]) => {
                const t = share(equation.point, equation.a, equation.b);
                const coefficient = new Map<string, Expression>();
                let known: Expression | undefined;
                const term = (id: string, c: Expression) => {
                  const placed = positions.get(id);
                  if (!placed) coefficient.set(id, coefficient.has(id) ? operation('add', coefficient.get(id)!, c) : c);
                  else {
                    const moved = operation('multiply', c, placed);
                    known = known ? operation('add', known, moved) : moved;
                  }
                };
                term(equation.point, constant(1));
                term(equation.a, operation('subtract', t, constant(1)));
                term(equation.b, operation('subtract', constant(0), t));
                const right = known ? operation('subtract', constant(0), known) : constant(0);
                return { u: coefficient.get(u) ?? constant(0), v: coefficient.get(v) ?? constant(0), right };
              };
              const [first, second] = b.equations.map(row);
              const determinant = operation('subtract', operation('multiply', first.u, second.v), operation('multiply', second.u, first.v));
              const solved = new Map<string, Expression>([
                [
                  u,
                  operation(
                    'divide',
                    operation('subtract', operation('multiply', first.right, second.v), operation('multiply', second.right, first.v)),
                    determinant,
                  ),
                ],
                [
                  v,
                  operation(
                    'divide',
                    operation('subtract', operation('multiply', first.u, second.right), operation('multiply', second.u, first.right)),
                    determinant,
                  ),
                ],
              ]);
              for (const [id, value] of solved) {
                if (!value.value) throw Error('Degenerate affine division arithmetic');
                positions.set(id, value);
              }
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
            const remainder = operation('multiply', complement(m), complement(n));
            result = operation('divide', remainder, operation('subtract', remainder, operation('multiply', m, n)));
            break;
          }
          case 'section.parallel-edge-cuts':
          case 'section.hexagonal-prism-midlevel':
            // The divisions are premises. These constructions only establish incidence or direction.
            continue;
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
            const numerator = operation('subtract', operation('add', first, base), second);
            const projectionOnly =
              outputs.length === 1 &&
              outputs[0].kind === 'length-sq' &&
              outputs[0].segment.includes(b.point) &&
              b.foot !== b.a &&
              b.foot !== b.b;
            if (projectionOnly) {
              // The squared projection is sufficient for the right triangle. Do not divide by the squared carrier twice.
              const projection = operation('divide', operation('square', numerator), operation('multiply', constant(4), base));
              namedIntermediates?.push({ role: 'projection-squared', segment: [b.a, b.foot], expression: projection.key });
              result = operation('subtract', first, projection);
              break;
            }
            const t = operation('divide', numerator, operation('multiply', constant(2), base));
            for (const output of outputs) {
              const value =
                output.kind === 'division'
                  ? t
                  : output.kind === 'length-sq' && output.segment.includes(b.point)
                    ? operation('subtract', first, operation('multiply', operation('square', t), base))
                    : operation(
                        'multiply',
                        operation('square', output.kind === 'length-sq' && output.segment.includes(b.a) ? t : complement(t)),
                        base,
                      );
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
              // The apothem of a triangle, a square and a hexagon is written directly: s²/12, s²/4 and 3s²/4, not R² − s²/4.
              const apothem =
                b.cycle.length === 3
                  ? operation('divide', side, constant(12))
                  : b.cycle.length === 4
                    ? operation('divide', side, constant(4))
                    : b.cycle.length === 6
                      ? operation('divide', operation('multiply', constant(3), side), constant(4))
                      : operation('subtract', radius, operation('divide', side, constant(4)));
              const value = b.sideMidpoint && output.segment.includes(b.sideMidpoint) ? apothem : radius;
              known.set(scalarKey(output), value);
              // The radius of an octagon is a nested radical: its square is known, and the root is not an exact number to write.
              if (radSqrt(scalarValue(output)!) !== null) ordinaryValue(output);
            }
            continue;
          }
          case 'regular.hexagon-short-chords': {
            const chord = operation('multiply', constant(3), read(lengths[0]));
            for (const output of outputs) {
              known.set(scalarKey(output), chord);
              ordinaryValue(output);
            }
            continue;
          }
          case 'regular.side-altitude': {
            const side = read(lengths[0]);
            if (b.cycle.length === 3) result = operation('divide', operation('multiply', constant(3), side), constant(4));
            else if (b.cycle.length === 4) result = side;
            else if (b.cycle.length === 6 && (expanded || b.side.includes(b.foot))) {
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
          case 'centre.parallelogram-diagonals':
          case 'section.diagonal-midpoints': {
            // The midpoint theorem states a defining half, without a numerical computation.
            const conclusions = diagonalMidpointTheoremConclusions({
              cycle: b.cycle,
              point: b.kind === 'section.diagonal-midpoints' ? b.point : b.centre,
            });
            for (const output of outputs) {
              if (!capture) known.set(scalarKey(output), read(output));
              else {
                const declaration = conclusions.find((claim) => factKey(claim) === factKey(output));
                if (!declaration) unknown.add(app.rule);
                else known.set(scalarKey(output), leaf('constant:1/2', declaration.t));
              }
            }
            continue;
          }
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
            const original = premises.find(
              (claim) => claim.kind === (b.kind === 'volume.affine-scale' ? 'tetra-volume-sq' : 'distance-sq'),
            )!;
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
          case 'pyramid.face-apothem':
          case 'pyramid.apothem-height': {
            const figure = validateFigureSource(snapshot);
            if (figure?.kind !== 'regular-pyramid' || figure.apex !== b.apex) throw Error('Missing original regular pyramid');
            const factor = pyramidInradiusFactor(figure.base.length);
            if (!factor) throw Error('Unsupported original pyramid inradius');
            const side = b.kind === 'pyramid.face-apothem' ? length(...b.side) : length(figure.base[0], figure.base[1]),
              numerator = factor.n === 1n ? side : operation('multiply', constant(Number(factor.n)), side),
              radius = factor.d === 1n ? numerator : operation('divide', numerator, constant(Number(factor.d)));
            namedIntermediates?.push({ role: 'base-inradius-squared', cycle: figure.base, expression: radius.key });
            if (b.kind === 'pyramid.face-apothem' && figure.mode === 'side-height') {
              const source: SchoolArithmeticSource = { kind: 'pyramid-height-squared', apex: figure.apex, cycle: figure.base };
              result = operation('add', leaf(stableKey(source), radSquare(figure.height), undefined, source), radius);
            } else if (b.kind === 'pyramid.apothem-height' && figure.mode === 'side-apothem') {
              const source: SchoolArithmeticSource = { kind: 'pyramid-apothem-squared', apex: figure.apex, cycle: figure.base };
              result = operation('subtract', leaf(stableKey(source), radSquare(figure.apothem), undefined, source), radius);
            } else throw Error('Missing original pyramid dimension');
            break;
          }
          case 'pyramid.projected-median-length': {
            const figure = validateFigureSource(snapshot);
            if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-height') throw Error('Missing the original pyramid height');
            const source: SchoolArithmeticSource = { kind: 'pyramid-height-squared', apex: b.apex, cycle: figure.base };
            const t = share(b.point, b.vertex, b.apex);
            const run = complement(operation('multiply', share(b.centre, b.vertex, b.midpoint), t));
            const median = operation('divide', operation('multiply', constant(3), length(...b.side)), constant(4));
            const riseSquare = operation(
              'multiply',
              operation('square', t),
              leaf(stableKey(source), radSquare(figure.height), undefined, source),
            );
            result = operation('add', riseSquare, operation('multiply', operation('square', run), median));
            break;
          }
          case 'metric.division-length': {
            const t = share(b.point, b.a, b.b),
              base = ordinaryLength(b.a, b.b);
            for (const output of outputs) {
              if (output.kind !== 'length-sq') {
                unknown.add(app.rule);
                continue;
              }
              const factor = output.segment.includes(b.a) ? t : complement(t);
              const raw = operation('multiply', operation('absolute', factor), base);
              if (raw.value && stableKey(radSquare(raw.value)) === stableKey(output.value)) ordinary.set(scalarKey(output), raw);
              else unknown.add(app.rule);
            }
            continue;
          }
          case 'metric.congruent-corner-cuts': {
            const sides = b.carriers.map(([at, a, c], i) => {
              const [first, second] = b.chords[i];
              return [
                operation('multiply', share(first, at, a), ordinaryLength(at, a)),
                operation('multiply', share(second, at, c), ordinaryLength(at, c)),
              ] as const;
            });
            const [a, c] = sides[0];
            const squared = operation(
              'subtract',
              operation('add', operation('square', a), operation('square', c)),
              operation('multiply', a, c),
            );
            for (const output of outputs) {
              if (!squared.value || stableKey(squared.value) !== stableKey(scalarValue(output)))
                throw Error('Incorrect congruent corner cut');
              known.set(scalarKey(output), squared);
            }
            continue;
          }
          case 'metric.equilateral-cevians': {
            const [a, end] = b.base;
            const side = length(a, end);
            const t = share(b.point, a, end);
            const squared = operation('multiply', side, operation('subtract', operation('add', constant(1), operation('square', t)), t));
            for (const output of outputs) {
              if (!squared.value || stableKey(squared.value) !== stableKey(scalarValue(output)))
                throw Error('Incorrect equilateral cevian');
              known.set(scalarKey(output), squared);
            }
            continue;
          }
          case 'metric.affine-length': {
            const t = share(b.point, b.a, b.b),
              other = complement(t);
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
          case 'section.translated-chord-intercept': {
            const through = share(b.through, ...b.thirdEdge),
              first = share(b.first, ...b.firstEdge),
              second = share(b.second, ...b.secondEdge);
            const firstFromOtherEnd = complements.get(first.key),
              secondFromOtherEnd = complements.get(second.key);
            // The difference of two complementary shares is their original difference in reverse order.
            const drop =
              firstFromOtherEnd && secondFromOtherEnd
                ? operation('subtract', secondFromOtherEnd, firstFromOtherEnd)
                : operation('subtract', first, second);
            result = operation('divide', through, drop);
            break;
          }
          case 'section.parallel-chord-intercept': {
            const [a, z, c, d] = b.cycle;
            result = operation('subtract', operation('add', share(b.reference, a, z), share(b.through, d, c)), constant(1));
            break;
          }
          case 'section.parallel-intercept':
            // The intercept theorem carries the established directed share to the parallel carrier.
            result = share(b.h, b.a, b.p);
            break;
          case 'regular.central-angle':
            // A central angle of a regular polygon is a tabulated constant of the polygon, not a measurement; the angle at the
            // centre over two sides is another constant of the same polygon, so the value is part of the constant's identity.
            for (const output of outputs)
              known.set(
                scalarKey(output),
                leaf(`constant:regular-central-angle:${b.cycle.length}:${stableKey(scalarValue(output)!)}`, scalarValue(output)!),
              );
            continue;
          case 'regular.hexagon-diameter':
          case 'regular.diameter': {
            const radius = premises.at(-1);
            if (radius?.kind !== 'length-sq') throw Error('Missing checked diameter radius');
            if (outputs.length === 1 && radSqrt(radius.value) === null) {
              // The radius of an octagon is a nested radical: the square of the diameter, four times the square of the radius, is
              // written and the root is not an exact number to write.
              const squared = operation('multiply', constant(4), read(radius));
              if (squared.value && stableKey(squared.value) === stableKey(scalarValue(outputs[0])))
                known.set(scalarKey(outputs[0]), squared);
              else unknown.add(app.rule);
              continue;
            }
            const value = operation('multiply', constant(2), ordinaryValue(radius));
            if (outputs.length !== 1 || !value.value || stableKey(radSquare(value.value)) !== stableKey(scalarValue(outputs[0])))
              unknown.add(app.rule);
            else ordinary.set(scalarKey(outputs[0]), value);
            continue;
          }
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
            const adjacent = hexagonSideExtensions(b.cycle, b.first, b.second);
            if (adjacent) {
              result = adjacent.forward ? operation('add', constant(1), constant(1)) : constant(-1);
              break;
            }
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
          case 'metric.altitude-sine':
            result = operation('multiply', length(b.at, b.point), complement(byKind('angle')));
            break;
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
          case 'metric.isosceles-trapezoid-altitude': {
            const larger = ordinaryLength(...b.bases[0]),
              smaller = ordinaryLength(...b.bases[1]);
            const offset = operation('divide', operation('subtract', larger, smaller), constant(2));
            const legs = b.cycle.map((point, at) => [point, b.cycle[(at + 1) % 4]] as const);
            const leg = legs.find((line) => line.includes(b.vertex) && !line.every((point) => b.bases[1].includes(point)))!;
            const squaredOffset = operation('square', offset);
            const height = operation('subtract', length(...leg), squaredOffset);
            for (const output of outputs) {
              const expression = output.kind === 'length-sq' && output.segment.includes(b.vertex) ? height : squaredOffset;
              if (!expression.value || stableKey(expression.value) !== stableKey(scalarValue(output))) unknown.add(app.rule);
              else known.set(scalarKey(output), expression);
            }
            continue;
          }
          case 'metric.isosceles-altitude':
            result = operation('subtract', length(b.vertex, b.a), operation('divide', length(b.a, b.b), constant(4)));
            break;
          case 'metric.right-triangle-altitude':
            result = operation('divide', operation('multiply', length(b.at, b.a), length(b.at, b.b)), length(b.a, b.b));
            break;
          case 'metric.altitude-area': {
            // h = 2S / a, written with the area and the base themselves.
            const raw = operation(
              'divide',
              operation('multiply', constant(2), ordinaryByKind('triangle-area-sq')),
              ordinaryLength(b.a, b.b),
            );
            if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
              unknown.add(app.rule);
            else ordinary.set(scalarKey(outputs[0]), raw);
            continue;
          }
          case 'area.projected-right-triangle': {
            const [a, c] = b.triangle.filter((point) => point !== b.vertex);
            result = operation(
              'divide',
              operation(
                'add',
                operation('multiply', length(a, c), length(b.vertex, b.projection)),
                operation('multiply', length(b.projection, a), length(b.projection, c)),
              ),
              constant(4),
            );
            break;
          }
          case 'area.isosceles': {
            const [base, leg] = premises;
            const halfBaseSquared = operation('divide', read(base), constant(4));
            result = operation('multiply', halfBaseSquared, operation('subtract', read(leg), halfBaseSquared));
            break;
          }
          case 'area.heron': {
            const [a, c, d] = b.triangle,
              x = length(a, c),
              y = length(c, d),
              z = length(d, a);
            // Pair the four Heron factors twice as differences of squares.
            result = operation(
              'divide',
              operation(
                'subtract',
                operation('multiply', constant(4), operation('multiply', x, y)),
                operation('square', operation('subtract', operation('add', x, y), z)),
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
          case 'area.regular-hexagon': {
            // Six equilateral triangles of the same side: S = 6·sqrt(3)·s²/4.
            const triangle = operation(
              'divide',
              operation('multiply', leaf('constant:sqrt3', radSqrt(radFromInt(3))!), length(b.cycle[0], b.cycle[1])),
              constant(4),
            );
            const raw = operation('multiply', constant(6), triangle);
            if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
              unknown.add(app.rule);
            else ordinary.set(scalarKey(outputs[0]), raw);
            continue;
          }
          case 'area.equilateral':
          case 'area.square-face-diagonals': {
            const squaredSide =
              b.kind === 'area.equilateral'
                ? length(b.triangle[0], b.triangle[1])
                : operation('multiply', constant(2), length(b.apex, b.reference[0]));
            if (b.kind === 'area.square-face-diagonals')
              namedIntermediates?.push({
                role: 'diagonal-squared',
                segment: [b.reference[0], b.reference[1]],
                expression: squaredSide.key,
              });
            const raw = operation(
              'divide',
              operation('multiply', leaf('constant:sqrt3', radSqrt(radFromInt(3))!), squaredSide),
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
          case 'volume.trirectangular': {
            const product = b.ends.map((end) => ordinaryLength(b.vertex, end)).reduce((a, c) => operation('multiply', a, c));
            const raw = operation('divide', product, constant(6));
            if (outputs.length !== 1 || !raw.value || stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0])))
              unknown.add(app.rule);
            else ordinary.set(scalarKey(outputs[0]), raw);
            continue;
          }
          case 'volume.box-corners': {
            // V = abc / 6 from the three edges at a corner, kept in squares like the trirectangular rule.
            const edges = premises.filter((claim) => claim.kind === 'length-sq');
            if (edges.length !== 3) throw Error('Missing checked box edges');
            result = operation(
              'divide',
              edges.map(read).reduce((a, c) => operation('multiply', a, c)),
              constant(9),
            );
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
          case 'angle.isosceles-apex': {
            const twiceSinSquared = operation('divide', length(b.a, b.b), operation('multiply', constant(2), length(b.at, b.a)));
            result = operation('square', operation('subtract', constant(1), twiceSinSquared));
            break;
          }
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
            const [u] = [b.at, b.a, b.b].filter((point) => point !== b.right).sort(compare);
            const first = read(legs[0]),
              second = read(legs[1]);
            operation('divide', first, second);
            if (!capture) {
              for (const output of outputs) known.set(scalarKey(output), leaf(scalarKey(output), scalarValue(output)!));
              continue;
            }
            result = operation('divide', b.at === u ? first : second, operation('add', first, second));
            break;
          }
          case 'angle.line-plane-parallel-plane':
            result = constant(1);
            break;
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
          case 'similarity.parallel-division': {
            // The segment cut by a parallel is the share of the base: KN = (AK : AD) · CD. A point on the extension has a
            // negative directed share, and the length is the absolute value of that share times the base.
            const t = share(b.point, b.vertex, b.first);
            const raw = operation(
              'multiply',
              t.value && radSign(t.value) < 0 ? operation('absolute', t) : t,
              ordinaryLength(b.first, b.second),
            );
            if (
              outputs.length !== 1 ||
              !raw.value ||
              radSign(raw.value) <= 0 ||
              stableKey(radSquare(raw.value)) !== stableKey(scalarValue(outputs[0]))
            )
              unknown.add(app.rule);
            else ordinary.set(scalarKey(outputs[0]), raw);
            continue;
          }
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
                ? operation('square', operation('divide', t, complement(t)))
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
          case 'solid.pyramid-volume':
          case 'solid.pyramid-stated-height-volume': {
            const prism = b.kind === 'solid.prism-volume';
            let height: Expression;
            if (b.kind === 'solid.pyramid-stated-height-volume') {
              const figure = validateFigureSource(snapshot);
              if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-height') throw Error('Missing original pyramid height');
              const source: SchoolArithmeticSource = { kind: 'pyramid-height-squared', apex: figure.apex, cycle: figure.base };
              height = operation('root', leaf(stableKey(source), radSquare(figure.height), undefined, source));
            } else height = ordinaryLength(b.apex, b.foot);
            const product = operation('multiply', ordinaryByKind('polygon-area-sq'), height);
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
          case 'volume.bipyramid-common-altitude': {
            const product = operation('multiply', ordinaryByKind('polygon-area-sq'), ordinaryLength(...b.poles));
            const raw = operation('divide', product, constant(3));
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
            const shares = b.cut.map((point, at) => share(point, b.tetra[0], b.tetra[at + 1]));
            if (!shares.length) throw Error('Missing checked cut shares');
            result = shares.reduce((product, share) => operation('multiply', product, share));
            break;
          }
          case 'volume.partition-ratio':
          case 'volume.pyramid-partition-ratio': {
            const proved = read(premises.find((claim) => claim.kind === 'volume-ratio')!);
            const weight = (part: 'whole' | 'small' | 'remainder') =>
              part === 'whole' ? constant(1) : part === 'small' ? proved : operation('subtract', constant(1), proved);
            result = operation('divide', weight(b.numerator), weight(b.denominator));
            break;
          }
          case 'volume.pyramid-cut': {
            const t = share(b.cut[0], b.apex, b.base[0]);
            result = operation('multiply', operation('square', t), t);
            break;
          }
          case 'volume.selected-tetrahedron':
            result = byKind('tetra-volume-sq');
            break;
          case 'volume.pyramid-whole':
            result = byKind('solid-volume-sq');
            break;
          case 'volume.part-scale': {
            const measured = premises.find(
              (claim) => claim.kind === 'tetra-volume-sq' || claim.kind === 'solid-volume-sq' || claim.kind === 'polyhedron-volume-sq',
            );
            if (!measured) throw Error('Missing original whole volume');
            result = operation('multiply', operation('square', byKind('volume-ratio')), read(measured));
            break;
          }
          case 'volume.ratio-identity':
            result = constant(1);
            break;
          default:
            unknown.add(app.rule);
        }
        if (result && outputs.length === 1 && (!result.value || stableKey(result.value) === stableKey(scalarValue(outputs[0])))) {
          known.set(scalarKey(outputs[0]), result);
          if (
            ['metric.affine-length', 'metric.isosceles-altitude', 'regular.side-altitude'].includes(app.rule) ||
            (['metric.pythagoras', 'metric.pythagoras-leg', 'metric.right-triangle-altitude'].includes(app.rule) &&
              needsLengthEvaluation(app, { applications, root }))
          ) {
            // A length whose square has no exact root in the number type (a nested radical) is written as that root of the checked
            // square and owes no calculation; the consumers read the square.
            const squared = scalarValue(outputs[0]);
            if (squared && radSqrt(squared) !== null) ordinaryValue(outputs[0]);
          }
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
    } finally {
      if (capture) {
        const results = outputs.flatMap((claim) => {
          const scalar = known.get(scalarKey(claim)),
            ordinaryResult = ordinary.get(scalarKey(claim));
          const expression = scalar ?? ordinaryResult;
          if (!expression) return [];
          const resultNode = capture.expressions.get(expression.key);
          // A numeric answer leaf cannot stand in for the displayed calculation that derives it.
          // Declarations, exact transports and tabulated constants retain their distinct contracts.
          const direct =
            app.rule === 'source.admit' ||
            app.rule === 'inverse.volume-source' ||
            app.rule.startsWith('definition.') ||
            app.rule.startsWith('construction.') ||
            app.rule === 'pyramid.stated-height' ||
            app.rule === 'pyramid.stated-apothem';
          if (!direct && resultNode?.kind === 'quantity' && !resultNode.evidence && !resultNode.quantity.startsWith('constant:'))
            unknown.add(app.rule);
          return [
            {
              evidence: { app: app.id, output: app.outputs.indexOf(claim), fact: factKey(claim) },
              expression: expression.key,
              reading: scalar ? ('scalar' as const) : ('positive-root' as const),
            },
          ];
        });
        capture.applications.push({
          owner: app.id,
          expressions: [...expressionUses!],
          results,
          ...(namedIntermediates?.length ? { namedIntermediates } : {}),
        });
      }
      expressionUses = undefined;
      currentApplication = undefined;
      currentPremiseEvidence = undefined;
      namedIntermediates = undefined;
    }
  }
  const conclusion = archive.get(root.app)?.outputs[root.output];
  // The answer is the root of the checked square. A square with no exact root in the number type (a nested radical such as
  // (219 + 50√2)/4) is printed as that root and owes no calculation; any other failure leaves the answer unmeasured.
  const squared = conclusion && conclusion.kind.endsWith('-sq') ? scalarValue(conclusion) : undefined;
  if (conclusion && squared && radSqrt(squared) !== null) {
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
