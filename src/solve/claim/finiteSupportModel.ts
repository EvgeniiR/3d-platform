/** Bounded concrete model capture and direct full-output ancestry membership; no proof/publication authority. */
import type { InferenceTemplate } from './inferenceWorkspace';
import type { Claim } from './types';

export interface FiniteSupportModel {
  /** Postorder rows; identical complete payload rows may normalize to one application. */
  readonly nodes: readonly {
    readonly inference: number;
    readonly premises: readonly { readonly node: number; readonly output: number }[];
  }[];
  readonly root: { readonly node: number; readonly output: number };
}
export interface FiniteSupportDecodeLimits {
  readonly work: number;
  readonly nodes: number;
  readonly references: number;
  readonly pairs: number;
  readonly bytes: number;
}
export const FINITE_SUPPORT_DECODE_LIMITS: FiniteSupportDecodeLimits = Object.freeze({
  work: 1_000_000,
  nodes: 2048,
  references: 65_536,
  pairs: 65_536,
  bytes: 8 * 1024 * 1024,
});

export class FiniteSupportModelInvalid {
  constructor(readonly reason: string) {}
}
export class FiniteSupportModelLimit {
  constructor(readonly reason: string) {}
}
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** Shared by packed-family decoding and direct membership. Callback checkpoints precede each borrowed row capture. */
export function captureFiniteSupportModel(
  model: FiniteSupportModel,
  sourceEdges: readonly InferenceTemplate[],
  limits: FiniteSupportDecodeLimits,
  take: (kind: keyof FiniteSupportDecodeLimits, amount?: number) => void,
) {
  take('work');
  const inputNodes = model.nodes;
  const count = inputNodes.length;
  if (!count) throw new FiniteSupportModelInvalid('Empty model');
  if (count > limits.nodes) throw new FiniteSupportModelLimit('nodes');
  const root = { node: model.root.node, output: model.root.output };
  if (!natural(root.node) || root.node >= count || !natural(root.output)) throw new FiniteSupportModelInvalid('Invalid model root');
  // Every row/role vector is dimension-checked and reserved immediately before capture.
  // Cancellation runs only at work checkpoints, never between this check/reservation and copy.
  take('nodes', count);
  take('bytes', 48 + 80 * count);
  const rows: { inference: number; premises: { node: number; output: number }[] }[] = [];
  for (let i = 0; i < count; i++) {
    take('work');
    const row = inputNodes[i],
      roles = row.premises,
      length = roles.length;
    if (length > 512) throw new FiniteSupportModelLimit('references');
    take('references', length);
    take('bytes', 32 * length);
    const premises: { node: number; output: number }[] = [];
    for (let role = 0; role < length; role++) {
      const ref = roles[role];
      premises.push({ node: ref.node, output: ref.output });
    }
    rows.push({ inference: row.inference, premises });
  }
  for (let node = 0; node < rows.length; node++) {
    take('work');
    const row = rows[node],
      edge = sourceEdges[row.inference];
    if (!natural(row.inference) || !edge || row.premises.length !== edge.premises.length)
      throw new FiniteSupportModelInvalid('Invalid model template/role vector');
    for (let role = 0; role < row.premises.length; role++) {
      take('work');
      const ref = row.premises[role];
      if (
        !natural(ref.node) ||
        ref.node >= node ||
        !natural(ref.output) ||
        sourceEdges[rows[ref.node].inference]?.outputs[ref.output] !== edge.premises[role]
      )
        throw new FiniteSupportModelInvalid('Invalid ordered model reference');
    }
  }
  return { rows, root, inputNodes, count };
}

/** A source shape already validated by the shared source scan; it carries no authority on its own. */
export interface FiniteSupportModelSource {
  readonly facts: readonly Claim[];
  readonly sourceEdges: readonly InferenceTemplate[];
  readonly rootFacts: readonly number[];
  readonly depth: number;
}
export type DirectFiniteSupportMembership = { readonly stats: FiniteSupportDecodeLimits } & (
  | { readonly status: 'member'; readonly admission: 'structural-only'; readonly height: number }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: keyof FiniteSupportDecodeLimits | 'cancelled' }
);

/**
 * The old ancestor-mask language, checked on one explicit DAG: each full bundle is
 * disjoint from every strict descendant bundle. Sibling cooutputs remain independent.
 * Authentication and original theorem replay belong to the caller's owned issuer.
 */
export function verifyFiniteSupportModel(
  source: FiniteSupportModelSource,
  model: FiniteSupportModel,
  options: { readonly limits?: Partial<FiniteSupportDecodeLimits>; readonly cancelled?: () => boolean } = {},
): DirectFiniteSupportMembership {
  const stats = { work: 0, nodes: 0, references: 0, pairs: 0, bytes: 0 };
  try {
    const limits = { ...FINITE_SUPPORT_DECODE_LIMITS, ...options.limits };
    for (const key of Object.keys(limits) as (keyof FiniteSupportDecodeLimits)[])
      if (!Object.hasOwn(FINITE_SUPPORT_DECODE_LIMITS, key) || !natural(limits[key]) || limits[key] > FINITE_SUPPORT_DECODE_LIMITS[key])
        throw new FiniteSupportModelInvalid('Invalid direct membership limit');
    const take = (kind: keyof FiniteSupportDecodeLimits, amount = 1) => {
      if (kind === 'work' && options.cancelled?.()) throw new FiniteSupportModelLimit('cancelled');
      if (amount > limits[kind] - stats[kind]) throw new FiniteSupportModelLimit(kind);
      stats[kind] += amount;
    };
    const { facts, sourceEdges, rootFacts, depth } = source;
    if (!natural(depth) || depth < 1 || depth > 32 || facts.length > 512 || sourceEdges.length > 2048 || rootFacts.length > facts.length)
      throw new FiniteSupportModelInvalid('Outside direct membership source/depth envelope');
    const { rows, root, inputNodes, count } = captureFiniteSupportModel(model, sourceEdges, limits, take);
    const wanted = sourceEdges[rows[root.node].inference].outputs[root.output];
    let allowed = false;
    for (const fact of rootFacts) {
      take('work');
      if (!natural(fact) || fact >= facts.length) throw new FiniteSupportModelInvalid('Invalid original goal fact');
      if (fact === wanted) allowed = true;
    }
    if (!allowed) throw new FiniteSupportModelInvalid('Root is not an original goal fact');
    take('bytes', 96);
    const pending = [root.node],
      reached = new Set<number>();
    while (pending.length) {
      take('work');
      const node = pending.pop()!;
      if (reached.has(node)) continue;
      take('pairs');
      take('bytes', 48 + 8 * rows[node].premises.length);
      reached.add(node);
      for (const ref of rows[node].premises) pending.push(ref.node);
    }
    if (reached.size !== count) throw new FiniteSupportModelInvalid('Disconnected model padding');
    const words = Math.ceil(facts.length / 32);
    take('bytes', 48 + 16 * count);
    const descendants: number[][] = [],
      heights: number[] = [];
    for (const row of rows) {
      take('work');
      take('bytes', 48 + 16 * words);
      const below = new Array<number>(words).fill(0),
        outputs = new Array<number>(words).fill(0);
      let height = 1;
      for (const ref of row.premises) {
        take('work');
        height = Math.max(height, heights[ref.node] + 1);
        for (let word = 0; word < words; word++) {
          take('work');
          below[word] = (below[word] | descendants[ref.node][word]) >>> 0;
        }
      }
      for (const fact of sourceEdges[row.inference].outputs) {
        take('work');
        if (!natural(fact) || fact >= facts.length) throw new FiniteSupportModelInvalid('Invalid full output fact');
        outputs[fact >>> 5] = (outputs[fact >>> 5] | (1 << (fact & 31))) >>> 0;
      }
      for (let word = 0; word < words; word++) {
        take('work');
        if (outputs[word] & below[word]) throw new FiniteSupportModelInvalid('Full output intersects a strict descendant');
        below[word] = (below[word] | outputs[word]) >>> 0;
      }
      descendants.push(below);
      heights.push(height);
    }
    if (heights[root.node] > depth) throw new FiniteSupportModelInvalid('Model exceeds the original declared depth');
    if (
      model.nodes !== inputNodes ||
      inputNodes.length !== count ||
      source.facts !== facts ||
      source.sourceEdges !== sourceEdges ||
      source.rootFacts !== rootFacts ||
      source.depth !== depth
    )
      throw new FiniteSupportModelInvalid('Borrowed model/source view changed');
    return { status: 'member', admission: 'structural-only', height: heights[root.node], stats: { ...stats } };
  } catch (error) {
    return error instanceof FiniteSupportModelLimit
      ? { status: 'inconclusive', reason: error.reason as keyof FiniteSupportDecodeLimits | 'cancelled', stats: { ...stats } }
      : { status: 'unsupported', reason: error instanceof FiniteSupportModelInvalid ? error.reason : String(error), stats: { ...stats } };
  }
}
