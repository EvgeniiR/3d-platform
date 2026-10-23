/** Pure bounded CNF/PB data compiler shared by engineering and worker consumers. */
export interface SymbolicLimits {
  readonly variables: number;
  readonly clauses: number;
  readonly literals: number;
  readonly bytes: number;
}
export const SYMBOLIC_LIMITS: SymbolicLimits = Object.freeze({
  variables: 100_000,
  clauses: 400_000,
  literals: 2_000_000,
  bytes: 16 * 1024 * 1024,
});
export class SymbolicLimit extends Error {
  constructor(readonly reason: keyof SymbolicLimits) {
    super(`Symbolic ${reason} capacity`);
  }
}
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** Tseitin circuit/PB compiler; all retained content is reserved before construction. */
export class BoundedCnf {
  readonly limits: SymbolicLimits;
  readonly truth: number;
  private stats: SymbolicLimits = { variables: 0, clauses: 0, literals: 0, bytes: 0 };
  private readonly rows: (readonly number[])[] = [];
  constructor(overrides: Partial<SymbolicLimits> = {}) {
    this.limits = Object.freeze({ ...SYMBOLIC_LIMITS, ...overrides });
    for (const key of Object.keys(this.limits) as (keyof SymbolicLimits)[])
      if (!Object.hasOwn(SYMBOLIC_LIMITS, key) || !natural(this.limits[key]) || this.limits[key] > SYMBOLIC_LIMITS[key])
        throw Error('Invalid symbolic capacity');
    this.truth = this.variable();
    this.clause([this.truth]);
  }
  statistics(): SymbolicLimits {
    return { ...this.stats };
  }
  reserve(bytes: number): void {
    if (!natural(bytes)) throw Error('Invalid symbolic reservation');
    this.take({ bytes });
  }
  private take(add: Partial<SymbolicLimits>): void {
    for (const key of Object.keys(add) as (keyof SymbolicLimits)[])
      if ((add[key] ?? 0) > this.limits[key] - this.stats[key]) throw new SymbolicLimit(key);
    this.stats = Object.fromEntries(
      (Object.keys(this.stats) as (keyof SymbolicLimits)[]).map((key) => [key, this.stats[key] + (add[key] ?? 0)]),
    ) as unknown as SymbolicLimits;
  }
  variable(): number {
    this.take({ variables: 1, bytes: 16 });
    return this.stats.variables;
  }
  private validateLiterals(literals: readonly number[]): void {
    if (literals.some((literal) => !Number.isSafeInteger(literal) || !literal || Math.abs(literal) > this.stats.variables))
      throw Error('Foreign CNF literal');
  }
  clause(literals: readonly number[]): void {
    this.validateLiterals(literals);
    this.take({ clauses: 1, literals: literals.length, bytes: 32 + 8 * literals.length });
    this.rows.push(Object.freeze([...literals]));
  }
  and(literals: readonly number[]): number {
    this.validateLiterals(literals);
    this.reserve(16 + 8 * literals.length);
    if (literals.includes(-this.truth)) return -this.truth;
    const items = literals.filter((literal) => literal !== this.truth);
    if (!items.length) return this.truth;
    if (items.length === 1) return items[0];
    const result = this.variable();
    for (const literal of items) this.clause([-result, literal]);
    this.clause([result, ...items.map((literal) => -literal)]);
    return result;
  }
  or(literals: readonly number[]): number {
    this.reserve(16 + 8 * literals.length);
    return -this.and(literals.map((literal) => -literal));
  }
  exactlyOne(literals: readonly number[], gate = this.truth): void {
    this.reserve(32 + 8 * literals.length);
    this.clause([-gate, ...literals]);
    for (let a = 0; a < literals.length; a++) {
      this.clause([-literals[a], gate]);
      for (let b = a + 1; b < literals.length; b++) this.clause([-literals[a], -literals[b]]);
    }
  }
  /** Saturated threshold recurrence; integer weights, exact for every assignment. */
  atMost(terms: readonly { readonly literal: number; readonly weight: number }[], maximum: number): void {
    this.validateLiterals(terms.map(({ literal }) => literal));
    if (!Number.isSafeInteger(maximum) || terms.some(({ weight }) => !natural(weight))) throw Error('Invalid PB bound');
    if (maximum < 0) {
      this.clause([]);
      return;
    }
    const total = terms.reduce((sum, { weight }) => sum + weight, 0);
    if (!Number.isSafeInteger(total)) throw Error('Unsafe PB total');
    if (maximum >= total) return;
    // This is an explicit compiler support boundary, not a truncation of the sum.
    if (maximum > 4096) throw Error('Unsupported PB threshold width');
    const width = maximum + 1;
    this.reserve(16 + 8 * (width + 1));
    let before: number[] = Array.from({ length: width + 1 }, (_, k) => (k ? -this.truth : this.truth));
    for (const { literal, weight } of terms) {
      this.reserve(16 + 8 * (width + 1));
      const after = [this.truth];
      for (let k = 1; k <= width; k++) after.push(this.or([before[k], this.and([literal, before[Math.max(0, k - weight)]])]));
      before = after;
    }
    this.clause([-before[width]]);
  }
  /** Borrowed immutable rows; the array itself never escapes mutable ownership. */
  acceptsAssignment(assignment: ReadonlySet<number>): boolean {
    if ([...assignment].some((variable) => !Number.isSafeInteger(variable) || variable < 1 || variable > this.stats.variables))
      return false;
    return this.rows.every((row) => row.some((literal) => (literal > 0 ? assignment.has(literal) : !assignment.has(-literal))));
  }
  snapshot(): { readonly variables: number; readonly clauses: readonly (readonly number[])[] } {
    this.reserve(32 + 8 * this.rows.length);
    return Object.freeze({ variables: this.stats.variables, clauses: Object.freeze([...this.rows]) });
  }
  dimacs(): string {
    // Safe upper bound on decimal literal/header length; charge before building strings.
    this.reserve(128 + 24 * this.stats.literals + 8 * this.stats.clauses);
    return `p cnf ${this.stats.variables} ${this.rows.length}\n${this.rows.map((row) => `${row.join(' ')} 0\n`).join('')}`;
  }
}

export type SymbolicAssignment = ReadonlySet<number>;
export const literalValue = (model: SymbolicAssignment, literal: number): boolean =>
  literal > 0 ? model.has(literal) : !model.has(-literal);
/** Strict CLI protocol: both SAT status and a complete truth assignment are required. */
export function parseDimacsResult(
  output: string,
  exitCode: number,
  cnf: BoundedCnf,
):
  { readonly status: 'sat'; readonly assignment: SymbolicAssignment } | { readonly status: 'unsat' } | { readonly status: 'inconclusive' } {
  const variables = cnf.statistics().variables;
  const statuses = output.split('\n').filter((line) => line.startsWith('s '));
  if (exitCode === 20 && statuses.length === 1 && statuses[0] === 's UNSATISFIABLE') return { status: 'unsat' };
  if (exitCode !== 10 || statuses.length !== 1 || statuses[0] !== 's SATISFIABLE') return { status: 'inconclusive' };
  const values = new Map<number, boolean>();
  let terminated = false;
  for (const line of output.split('\n').filter((line) => line.startsWith('v '))) {
    if (terminated) return { status: 'inconclusive' };
    const tokens = line.slice(2).trim().split(/\s+/);
    for (let at = 0; at < tokens.length; at++) {
      const token = tokens[at];
      if (token === '0') {
        if (at !== tokens.length - 1) return { status: 'inconclusive' };
        terminated = true;
        continue;
      }
      if (!/^-?[1-9]\d*$/.test(token)) return { status: 'inconclusive' };
      const literal = Number(token);
      if (!Number.isSafeInteger(literal) || Math.abs(literal) > variables) return { status: 'inconclusive' };
      const before = values.get(Math.abs(literal));
      if (before !== undefined && before !== literal > 0) return { status: 'inconclusive' };
      values.set(Math.abs(literal), literal > 0);
    }
  }
  if (!terminated || values.size !== variables) return { status: 'inconclusive' };
  const assignment = new Set([...values].filter(([, value]) => value).map(([variable]) => variable));
  return cnf.acceptsAssignment(assignment) ? { status: 'sat', assignment } : { status: 'inconclusive' };
}
