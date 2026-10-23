/** One command owns these bounds across preparation, checking, replay and publication. */
export interface ArgumentUsage {
  readonly preparations: number;
  readonly preparedBytes: number;
  readonly ruleChecks: number;
  readonly outputSlots: number;
  readonly replayOperations: number;
  readonly publications: number;
  readonly selectorBytes: number;
}
const DEFAULT_ARGUMENT_BUDGET = Object.freeze({
  preparations: 128,
  preparedBytes: 32 * 1024 * 1024,
  ruleChecks: 16384,
  outputSlots: 65536,
  replayOperations: 1_000_000,
  publications: 128,
  selectorBytes: 8 * 1024 * 1024,
});
export class ArgumentInterruption extends Error {
  constructor(
    readonly reason: 'budget' | 'cancelled',
    readonly stage: keyof ArgumentUsage,
  ) {
    super(`${reason}:${stage}`);
  }
}
export interface ArgumentOperation {
  charge(stage: keyof ArgumentUsage, amount?: number): void;
  remaining(stage: keyof ArgumentUsage): number;
  usage(): ArgumentUsage;
}
const operations = new WeakSet<object>();
export function createArgumentOperation(
  options: { readonly limits?: Partial<ArgumentUsage>; readonly cancelled?: () => boolean } = {},
): ArgumentOperation {
  const limits = { ...DEFAULT_ARGUMENT_BUDGET, ...options.limits };
  for (const value of Object.values(limits))
    if (!Number.isSafeInteger(value) || value < 0 || value > 64 * 1024 * 1024) throw Error('Invalid argument budget');
  const counts: Record<keyof ArgumentUsage, number> = {
    preparations: 0,
    preparedBytes: 0,
    ruleChecks: 0,
    outputSlots: 0,
    replayOperations: 0,
    publications: 0,
    selectorBytes: 0,
  };
  const operation = Object.freeze({
    charge(stage: keyof ArgumentUsage, amount = 1) {
      if (options.cancelled?.()) throw new ArgumentInterruption('cancelled', stage);
      if (!Number.isSafeInteger(amount) || amount < 0) throw Error('Invalid argument work');
      if (amount > limits[stage] - counts[stage]) throw new ArgumentInterruption('budget', stage);
      counts[stage] += amount;
    },
    remaining: (stage: keyof ArgumentUsage) => limits[stage] - counts[stage],
    usage: () => Object.freeze({ ...counts }),
  });
  operations.add(operation);
  return operation;
}
export function requireArgumentOperation(operation: ArgumentOperation): void {
  if (!operations.has(operation)) throw Error('Unknown argument operation');
  operation.charge('ruleChecks', 0);
}
