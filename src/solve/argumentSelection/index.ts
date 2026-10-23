/** Runtime API; document codecs import ./types and ./codec directly. */
export { captureArgument, reconstructArgument, recheckArgument } from './reconstruct';
export type { ArgumentPublication, ArgumentFailure } from './reconstruct';
export { prepareArgumentSeries, instantiateSeriesArgument } from './series';
export type { ArgumentSeries } from './series';
export { createArgumentOperation } from './operation';
export type { ArgumentOperation, ArgumentUsage } from './operation';
