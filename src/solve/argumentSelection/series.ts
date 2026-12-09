/** An immutable original is freshly reconstructed once per bounded series command. */
import type { Solution, SolveInput } from '../types';
import { argumentIntentIdentity } from './codec';
import { ArgumentInterruption, requireArgumentOperation, type ArgumentOperation, type ArgumentUsage } from './operation';
import { recheckArgument, reconstructArgument, type ArgumentFailure, type ArgumentPublication } from './reconstruct';
import { expandTraceSectionIntent } from './traceSectionEncoding';
import type { ArgumentKind, StoredArgumentIntent } from './types';

/** @public Result returned by the caller-supplied arithmetic comparison. */
export interface ArithmeticComparison {
  readonly heavier: boolean;
  readonly compared: number;
  readonly skipped: number;
}
/** The task layer supplies its existing printed-value grammar, keeping solve independent of tasks. */
export type ArgumentArithmeticGate = (original: Solution, candidate: Solution) => ArithmeticComparison;
export interface ArgumentSeries {
  readonly profile: 'structural-argument-series-v1';
  readonly argumentIdentity: string;
}
interface OwnedSeries {
  readonly kind: ArgumentKind;
  readonly original: ArgumentPublication;
  readonly operation: ArgumentOperation;
}
const seriesOwners = new WeakMap<ArgumentSeries, OwnedSeries>();
export type SeriesPreparation =
  | { readonly status: 'ready'; readonly series: ArgumentSeries; readonly original: ArgumentPublication; readonly usage: ArgumentUsage }
  | ArgumentFailure;
export type SeriesInstantiation =
  | (ArgumentPublication & { readonly comparison: ArithmeticComparison })
  | ArgumentFailure
  | {
      readonly status: 'not-applicable';
      readonly reason: string;
      readonly comparison?: ArithmeticComparison;
      readonly usage: ArgumentUsage;
    };
/** Literal binding choices may reopen, but the first transport language admits structural payloads only. */
function transportSupported(intent: StoredArgumentIntent): boolean {
  return expandTraceSectionIntent(intent).nodes.every((n) => n.binding.kind !== 'construction.division');
}
export function prepareArgumentSeries(
  kind: ArgumentKind,
  input: SolveInput,
  intent: StoredArgumentIntent,
  operation: ArgumentOperation,
): SeriesPreparation {
  const original = reconstructArgument(kind, input, intent, operation);
  if (original.status !== 'published') return original;
  if (!transportSupported(original.intent)) return { status: 'unsupported', reason: 'numeric-binding-transport', usage: operation.usage() };
  const series = Object.freeze({ profile: 'structural-argument-series-v1' as const, argumentIdentity: original.argumentIdentity });
  seriesOwners.set(series, { kind, original, operation });
  return { status: 'ready', series, original, usage: operation.usage() };
}
/** No optimizer fallback exists here: a successful candidate is exactly the complete intended argument. */
export function instantiateSeriesArgument(series: ArgumentSeries, input: SolveInput, compare: ArgumentArithmeticGate): SeriesInstantiation {
  const owned = seriesOwners.get(series);
  if (!owned) throw Error('Unknown argument series');
  const { kind, original, operation } = owned;
  try {
    requireArgumentOperation(operation);
    const candidate = recheckArgument(kind, input, original.intent, operation);
    if (candidate.status !== 'published')
      return candidate.status === 'inconclusive'
        ? candidate
        : { status: 'not-applicable', reason: candidate.reason, usage: operation.usage() };
    if (argumentIntentIdentity(candidate.intent) !== original.argumentIdentity)
      return { status: 'invalid', reason: 'argument-identity', usage: operation.usage() };
    const comparison = compare(original.solution, candidate.solution);
    if (
      !Number.isSafeInteger(comparison.compared) ||
      comparison.compared < 0 ||
      !Number.isSafeInteger(comparison.skipped) ||
      comparison.skipped < 0 ||
      typeof comparison.heavier !== 'boolean'
    )
      return { status: 'invalid', reason: 'arithmetic-comparison', usage: operation.usage() };
    if (comparison.heavier) return { status: 'not-applicable', reason: 'harder-arithmetic', comparison, usage: operation.usage() };
    return { ...candidate, comparison };
  } catch (error) {
    return {
      status: error instanceof ArgumentInterruption ? 'inconclusive' : 'invalid',
      reason: error instanceof Error ? error.message : 'series',
      usage: operation.usage(),
    };
  }
}
