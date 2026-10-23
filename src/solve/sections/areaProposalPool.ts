/** Factorized proposal syntax, not checked facts or permission to share inference namespaces. */
import { finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import { immutable, isImmutableData, stableKey } from '../claim/identity';
import type { RuleDemand } from '../planning/demandTypes';
import type { SectionPlanRecipe } from './types';

export interface AreaFactorLimits {
  readonly worlds: number;
  readonly blocks: number;
  readonly prefixes: number;
  readonly headers: number;
  readonly compositions: number;
  readonly encodedBytes: number;
}
export const AREA_FACTOR_LIMITS: Readonly<AreaFactorLimits> = Object.freeze({
  worlds: 512,
  blocks: 65_536,
  prefixes: 262_144,
  headers: 8192,
  compositions: 65_536,
  encodedBytes: 16 * 1024 * 1024,
});
declare const compositionBrand: unique symbol;
export interface AreaCompositionHandle {
  readonly kind: 'area-composition';
  readonly id: number;
  readonly [compositionBrand]: true;
}
export interface AreaCompositionDescriptor {
  readonly handle: AreaCompositionHandle;
  readonly id: string;
  readonly world: number;
  readonly header: number;
  readonly prefix: number;
}
type World = Pick<SectionPlanRecipe, 'auxiliaries' | 'planes' | 'goalCorners'>;
type Header = Omit<SectionPlanRecipe, 'id' | 'auxiliaries' | 'planes' | 'goalCorners' | 'demands'>;
interface Prefix {
  readonly parent: number;
  readonly block: number;
  readonly depth: number;
}
export interface AreaProposalFactors {
  readonly language: 'factorized-area-proposals-v1';
  readonly worlds: readonly World[];
  /** Shared blocks are untrusted syntax; every instantiation still binds one exact world and original checker. */
  readonly blocks: readonly RuleDemand[];
  readonly prefixes: readonly Prefix[];
  readonly headers: readonly Header[];
  readonly compositions: readonly AreaCompositionDescriptor[];
  readonly encodedBytes: number;
}
export interface AreaFactorAppend {
  readonly duplicate: boolean;
  readonly required: Readonly<AreaFactorLimits>;
  commit(): AreaCompositionDescriptor | undefined;
}

/** One producer scope owns this table. Content interning here never interns checked source records. */
export function createAreaProposalPool() {
  let worlds: World[] = [],
    blocks: RuleDemand[] = [],
    prefixes: Prefix[] = [],
    headers: Header[] = [];
  let compositions: AreaCompositionDescriptor[] = [],
    encodedBytes = 0,
    revision = 0,
    cancelled = false;
  const worldKeys = new Map<string, number>(),
    blockKeys = new Map<string, number>(),
    prefixKeys = new Map<string, number>();
  const headerKeys = new Map<string, number>(),
    compositionKeys = new Map<string, number>();
  let issued = new WeakMap<object, number>(),
    cached: AreaProposalFactors | undefined;
  const bytes = (key: string) => 32 + 2 * key.length;
  const current = (): Readonly<AreaFactorLimits> => ({
    worlds: worlds.length,
    blocks: blocks.length,
    prefixes: prefixes.length,
    headers: headers.length,
    compositions: compositions.length,
    encodedBytes,
  });
  const snapshot = (): AreaProposalFactors =>
    (cached ??= Object.freeze({
      language: 'factorized-area-proposals-v1',
      worlds: Object.freeze(worlds.slice()),
      blocks: Object.freeze(blocks.slice()),
      prefixes: Object.freeze(prefixes.slice()),
      headers: Object.freeze(headers.slice()),
      compositions: Object.freeze(compositions.slice()),
      encodedBytes,
    }));
  return Object.freeze({
    snapshot,
    stage(recipe: SectionPlanRecipe): AreaFactorAppend {
      if (cancelled) throw Error('Cancelled proposal pool');
      if (!isImmutableData(recipe)) throw Error('Proposal pool requires owned immutable complete recipes');
      finiteMetadataEnvelope(recipe);
      const { id, auxiliaries, planes, goalCorners, demands, ...rest } = recipe;
      const world: World = immutable({ auxiliaries, planes, goalCorners }),
        header: Header = immutable(rest);
      const worldKey = stableKey(world),
        headerKey = stableKey(header);
      const newWorld = !worldKeys.has(worldKey),
        newHeader = !headerKeys.has(headerKey);
      const worldId = worldKeys.get(worldKey) ?? worlds.length,
        headerId = headerKeys.get(headerKey) ?? headers.length;
      const addedBlocks: { key: string; value: RuleDemand; index: number }[] = [],
        addedPrefixes: { key: string; value: Prefix; index: number }[] = [];
      const localBlocks = new Map<string, number>(),
        localPrefixes = new Map<string, number>();
      let prefix = -1;
      for (const demand of demands) {
        const key = stableKey(demand);
        let block = blockKeys.get(key) ?? localBlocks.get(key);
        if (block === undefined) {
          block = blocks.length + addedBlocks.length;
          addedBlocks.push({ key, value: demand, index: block });
          localBlocks.set(key, block);
        }
        const prefixKey = `${prefix}:${block}`;
        let at = prefixKeys.get(prefixKey) ?? localPrefixes.get(prefixKey);
        if (at === undefined) {
          at = prefixes.length + addedPrefixes.length;
          addedPrefixes.push({
            key: prefixKey,
            value: Object.freeze({
              parent: prefix,
              block,
              depth:
                prefix < 0
                  ? 1
                  : prefix < prefixes.length
                    ? prefixes[prefix].depth + 1
                    : addedPrefixes[prefix - prefixes.length].value.depth + 1,
            }),
            index: at,
          });
          localPrefixes.set(prefixKey, at);
        }
        prefix = at;
      }
      const terminalKey = `${worldId}:${headerId}:${prefix}`;
      const duplicate = compositionKeys.has(terminalKey);
      let delta =
        (newWorld ? bytes(worldKey) : 0) +
        (newHeader ? bytes(headerKey) : 0) +
        addedBlocks.reduce((sum, block) => sum + bytes(block.key), 0) +
        addedPrefixes.reduce((sum, node) => sum + bytes(node.key) + 48, 0);
      if (!duplicate) delta += bytes(terminalKey) + bytes(id) + 64;
      const required: Readonly<AreaFactorLimits> = Object.freeze({
        worlds: worlds.length + Number(newWorld),
        blocks: blocks.length + addedBlocks.length,
        prefixes: prefixes.length + addedPrefixes.length,
        headers: headers.length + Number(newHeader),
        compositions: compositions.length + Number(!duplicate),
        encodedBytes: encodedBytes + delta,
      });
      const stagedRevision = revision;
      let committed = false;
      return Object.freeze({
        duplicate,
        required,
        commit() {
          if (cancelled || committed || stagedRevision !== revision) throw Error('Stale proposal append');
          if ((Object.keys(required) as (keyof AreaFactorLimits)[]).some((key) => required[key] > AREA_FACTOR_LIMITS[key]))
            throw Error('Area factor ceiling');
          committed = true;
          if (duplicate) return undefined;
          if (newWorld) {
            worldKeys.set(worldKey, worldId);
            worlds.push(world);
          }
          if (newHeader) {
            headerKeys.set(headerKey, headerId);
            headers.push(header);
          }
          for (const block of addedBlocks) {
            blockKeys.set(block.key, block.index);
            blocks.push(block.value);
          }
          for (const node of addedPrefixes) {
            prefixKeys.set(node.key, node.index);
            prefixes.push(node.value);
          }
          const handle = Object.freeze({ kind: 'area-composition', id: compositions.length }) as AreaCompositionHandle;
          const descriptor = Object.freeze({ handle, id, world: worldId, header: headerId, prefix });
          issued.set(handle, compositions.length);
          compositionKeys.set(terminalKey, compositions.length);
          compositions.push(descriptor);
          encodedBytes += delta;
          revision++;
          cached = undefined;
          return descriptor;
        },
      });
    },
    materializationWork(handle: AreaCompositionHandle): number {
      if (cancelled || !issued.has(handle)) throw Error('Foreign area composition');
      const descriptor = compositions[issued.get(handle)!];
      return 1 + (descriptor.prefix < 0 ? 0 : prefixes[descriptor.prefix].depth);
    },
    materialize(handle: AreaCompositionHandle): SectionPlanRecipe {
      if (cancelled || !issued.has(handle)) throw Error('Foreign area composition');
      const descriptor = compositions[issued.get(handle)!],
        demands: RuleDemand[] = [];
      for (let at = descriptor.prefix; at >= 0;) {
        const node = prefixes[at];
        demands.push(blocks[node.block]);
        at = node.parent;
      }
      demands.reverse();
      return immutable({ ...headers[descriptor.header], ...worlds[descriptor.world], id: descriptor.id, demands });
    },
    accounting: current,
    cancel() {
      cancelled = true;
      worlds = [];
      blocks = [];
      prefixes = [];
      headers = [];
      compositions = [];
      encodedBytes = 0;
      worldKeys.clear();
      blockKeys.clear();
      prefixKeys.clear();
      headerKeys.clear();
      compositionKeys.clear();
      issued = new WeakMap();
      cached = undefined;
    },
  });
}
