/** Exact linear combinations in the six entries of a three-generator Gram matrix.
 * These equations are algebraic certificates, never admitted school claims.
 */
import { RAD_ONE, RAD_ZERO, radAdd, radDiv, radEq, radIsZero, radMul, radSub, type Rad } from '../../math/rad';
import { immutable } from '../claim/identity';

export type GramRow = readonly [Rad, Rad, Rad, Rad, Rad, Rad];
export interface GramEquation {
  readonly row: GramRow;
  readonly value: Rad;
}
export interface GramCombination {
  readonly multipliers: readonly Rad[];
  readonly value: Rad;
}
export type GramLinearResult =
  | { readonly status: 'certified'; readonly combination: GramCombination }
  | { readonly status: 'underdetermined' }
  | { readonly status: 'unsupported-arithmetic' }
  | { readonly status: 'invalid-input' };

export function gramNorm([x, y, z]: readonly [Rad, Rad, Rad]): GramRow {
  const twice = (value: Rad) => radAdd(value, value);
  return [radMul(x, x), radMul(y, y), radMul(z, z), twice(radMul(x, y)), twice(radMul(x, z)), twice(radMul(y, z))];
}
const sum = (values: readonly Rad[]) => values.reduce(radAdd, RAD_ZERO);
const product = (first: readonly Rad[], second: readonly Rad[]) => sum(first.map((value, at) => radMul(value, second[at])));
const subtractMultiple = (first: readonly Rad[], second: readonly Rad[], factor: Rad) =>
  first.map((value, at) => radSub(value, radMul(second[at], factor)));

/** The bounded fragment admits at most six original metric equations. */
export function solveGramLinear(equations: readonly GramEquation[], target: GramRow): GramLinearResult {
  if (equations.length > 6 || target.length !== 6 || equations.some(({ row }) => row.length !== 6)) return { status: 'invalid-input' };
  const rows = equations.map(({ row }, at) => ({
    row: [...row],
    support: equations.map((_, other) => (other === at ? RAD_ONE : RAD_ZERO)),
  }));
  const pivots: number[] = [];
  for (let column = 0; column < 6; column++) {
    const rank = pivots.length,
      pivot = rows.findIndex(({ row }, at) => at >= rank && !radIsZero(row[column]));
    if (pivot < 0) continue;
    [rows[rank], rows[pivot]] = [rows[pivot], rows[rank]];
    const inverse = radDiv(RAD_ONE, rows[rank].row[column]);
    if (!inverse) return { status: 'unsupported-arithmetic' };
    rows[rank] = {
      row: rows[rank].row.map((value) => radMul(value, inverse)),
      support: rows[rank].support.map((value) => radMul(value, inverse)),
    };
    for (let at = rank + 1; at < rows.length; at++) {
      const factor = rows[at].row[column];
      rows[at] = {
        row: subtractMultiple(rows[at].row, rows[rank].row, factor),
        support: subtractMultiple(rows[at].support, rows[rank].support, factor),
      };
    }
    pivots.push(column);
  }
  const values = equations.map(({ value }) => value);
  if (rows.slice(pivots.length).some(({ support }) => !radIsZero(product(support, values)))) return { status: 'invalid-input' };
  let residual: readonly Rad[] = target,
    multipliers = equations.map(() => RAD_ZERO);
  for (const [at, column] of pivots.entries()) {
    const factor = residual[column];
    residual = subtractMultiple(residual, rows[at].row, factor);
    multipliers = multipliers.map((value, other) => radAdd(value, radMul(factor, rows[at].support[other])));
  }
  if (residual.some((value) => !radIsZero(value))) return { status: 'underdetermined' };
  return immutable({ status: 'certified', combination: { multipliers, value: product(multipliers, values) } });
}

/** Independent checking uses the original equations, not the elimination trace. */
export function checkGramCombination(equations: readonly GramEquation[], target: GramRow, combination: GramCombination): boolean {
  if (
    equations.length > 6 ||
    target.length !== 6 ||
    equations.some(({ row }) => row.length !== 6) ||
    combination.multipliers.length !== equations.length
  )
    return false;
  return (
    target.every((value, column) => radEq(value, sum(equations.map(({ row }, at) => radMul(row[column], combination.multipliers[at]))))) &&
    radEq(
      combination.value,
      product(
        combination.multipliers,
        equations.map(({ value }) => value),
      ),
    )
  );
}
