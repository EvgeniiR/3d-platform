/** Short school length transfers, read only from the retained directed relation and measured squares. */
import { radToTex } from '../../math/format';
import { RAD_ONE, radAbs, radEq, radMul, radSign, radSqrt, radSquare } from '../../math/rad';
import { canonicalLine, stableKey } from '../claim/identity';
import type { Application, Claim, LineRef, ProofSnapshot } from '../claim/types';
import { approximateWidth, CHAIN_GLYPHS, productSubstitutionTex } from '../helpers';
import { directedScaleValue } from '../rules/sectionRatios';
import { sectionPointLabelBound } from './sectionIncidence';

type Relation = Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>;
type Length = Extract<Claim, { kind: 'length-sq' }>;
export interface ShortLengthTransfer {
  readonly relation: Relation;
  readonly source: Length;
  readonly output: Length;
  /** Physical rows, chosen before naming so staged fragments cannot change shape at emission. */
  readonly rows: number;
  readonly emit: (line: (segment: LineRef) => string) => readonly string[];
}
const sameLine = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));

/** Complex coefficients, roots or authored labels retain the general squared-length derivation. */
export function shortLengthTransfer(snapshot: ProofSnapshot, app: Application, inputs: readonly Claim[]): ShortLengthTransfer | null {
  const b = app.binding;
  if (b.kind !== 'section.scale-length' || app.rule !== b.kind) return null;
  const relation = inputs.find(
    (claim): claim is Relation =>
      (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') && !!directedScaleValue(claim, b.first, b.second),
  );
  const source = inputs.find((claim): claim is Length => claim.kind === 'length-sq' && sameLine(claim.segment, b.second));
  const output = app.outputs.find((claim): claim is Length => claim.kind === 'length-sq' && sameLine(claim.segment, b.first));
  if (!relation || !source || !output || app.outputs.length !== 1) return null;
  const signed = directedScaleValue(relation, b.first, b.second)!;
  const factor = radAbs(signed),
    sourceRoot = radSqrt(source.value),
    resultRoot = radSqrt(output.value);
  if (
    factor.terms.length !== 1 ||
    !sourceRoot ||
    sourceRoot.terms.length !== 1 ||
    !resultRoot ||
    resultRoot.terms.length !== 1 ||
    radSign(sourceRoot) <= 0 ||
    radSign(resultRoot) <= 0 ||
    !radEq(radMul(radSquare(signed), source.value), output.value)
  )
    return null;
  const magnitude = radToTex(factor),
    sourceValue = radToTex(sourceRoot),
    result = radToTex(resultRoot);
  if ([magnitude, sourceValue, result].some((value) => approximateWidth(value) > 8)) return null;
  const points = [...b.first, ...b.second];
  if (points.some((point) => !snapshot.points[point] || sectionPointLabelBound(snapshot, point) > 6)) return null;
  const unit = radEq(factor, RAD_ONE);
  const coefficient = radSign(signed) < 0 ? `\\left|${radToTex(signed)}\\right|` : magnitude;
  const parts = (line: (segment: LineRef) => string) =>
    unit
      ? [line(b.first), line(b.second), result]
      : [line(b.first), `${coefficient}\\cdot ${line(b.second)}`, productSubstitutionTex([factor, sourceRoot]), result];
  const bounded = parts((segment) => segment.map((point) => 'W'.repeat(sectionPointLabelBound(snapshot, point))).join(''));
  const chain = approximateWidth(bounded.join('=')) <= CHAIN_GLYPHS;
  return {
    relation,
    source,
    output,
    rows: chain ? 1 : bounded.length - 1,
    emit(line) {
      const expressions = parts(line);
      return chain ? [expressions.join('=')] : expressions.slice(1).map((expression) => `${expressions[0]}=${expression}`);
    },
  };
}
