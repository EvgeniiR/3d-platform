/** Offline scalar-E reference for an explicitly admitted b=1 episode language. No production dispatch. */
import { factKey, immutable, stableKey } from './identity';
import type { InferenceSupport, InferenceSupportRef } from './inferenceExtraction';
import type { InferenceTemplate, InferenceWorkspace } from './inferenceWorkspace';
import { ruleAllowed } from './policy';
import { bindingPoints, replay } from './replay';
import { claimPoints } from './truth';
import type { Application, Claim, ReplayedProof, SourceAuthority } from './types';

export const PRIMITIVE_EVENT_PRICE = Object.freeze({
  'source.admit': 0,
  'definition.box': 1,
  'incidence.definition': 1,
  'incidence.line-in-plane': 1,
  'perpendicular.two-directions': 1,
  'distance.perpendicular': 1,
  'metric.pythagoras': 2,
  'metric.pythagoras-converse': 3,
});
export type EpisodePrefix = 0 | 2 | 4 | 6;
export type EpisodePremise =
  | { readonly kind: 'source' | 'resource'; readonly index: number; readonly output: number }
  | { readonly kind: 'child'; readonly position: string; readonly output: number };
export interface EpisodeProduction {
  readonly id: string;
  readonly edge: InferenceTemplate;
  /** Full ordered raw output bundle, including unused cooutputs. */
  readonly bundle: readonly Claim[];
  readonly children: readonly { readonly position: string; readonly bundle: readonly Claim[] }[];
  readonly premises: readonly EpisodePremise[];
}
export interface EpisodePosition {
  readonly id: string;
  readonly parent?: string;
  /** Semantic workspace fact IDs; all outputs, not only exports, belong to this private region. */
  readonly region: readonly number[];
  readonly productions: readonly EpisodeProduction[];
}
/** Cumulative structural reservations; borrowed input, serialization, replay and VM storage are excluded. */
export interface EpisodeLimits {
  readonly work: number;
  readonly bytes: number;
  readonly joins: number;
  readonly cells: number;
  readonly derivations: number;
}
const CEILING: EpisodeLimits = Object.freeze({ work: 200_000, bytes: 8_388_608, joins: 65_536, cells: 4096, derivations: 4096 });
export interface EpisodeManifest {
  readonly workspace: InferenceWorkspace;
  readonly authority: SourceAuthority;
  readonly authorityLabel: 'original-figure' | 'authored-bookkeeping-fixture';
  readonly rootFact: number;
  readonly allowedRootSlots: readonly number[];
  readonly sources: readonly InferenceSupportRef[];
  /** Six fixed producer bundles; source-only padding is permitted and must be reported. */
  readonly palette: readonly InferenceSupportRef[];
  readonly positions: readonly EpisodePosition[];
  readonly limits?: Partial<EpisodeLimits>;
}
export interface EpisodeStats {
  work: number;
  bytes: number;
  joins: number;
  cells: number;
  derivations: number;
  productions: number;
  bundles: number;
  fixedApplications: number;
  envelopeApplications: number;
  envelopeDepth: number;
  replayOperations: number;
}
export interface AdmittedEpisodeGrammar {
  readonly status: 'admitted';
  readonly profile: 'primitive-events-v1';
  readonly fragmentApplications: 1;
  readonly stats: Readonly<EpisodeStats>;
}
type Failure = { readonly status: 'not-admitted'; readonly reason: string };
type Interrupted = {
  readonly status: 'inconclusive';
  readonly limit: keyof EpisodeLimits | 'replay';
  readonly stats: Readonly<EpisodeStats>;
};
export interface EpisodeDerivation {
  readonly support: InferenceSupportRef;
  readonly mask: number;
  readonly privateCost: number;
}
interface Row extends EpisodeProduction {
  readonly mask: number;
  readonly weight: number;
  readonly bundleKey: string;
}
interface Position extends Omit<EpisodePosition, 'productions'> {
  readonly productions: readonly Row[];
}
interface Domain {
  readonly workspace: InferenceWorkspace;
  readonly authority: SourceAuthority;
  readonly limits: EpisodeLimits;
  readonly positions: readonly Position[];
  readonly root: Position;
  readonly rootFact: number;
  readonly slots: readonly number[];
  readonly sources: readonly InferenceSupportRef[];
  readonly palette: readonly InferenceSupportRef[];
  readonly resourceApps: readonly (readonly Application[])[];
  readonly stats: EpisodeStats;
}
const domains = new WeakMap<AdmittedEpisodeGrammar, Domain>();
class Stop {
  constructor(readonly limit: keyof EpisodeLimits | 'replay') {}
}
const reject = (reason: string): never => {
  throw Error(reason);
};
const price = (rule: string): number => {
  const value = PRIMITIVE_EVENT_PRICE[rule as keyof typeof PRIMITIVE_EVENT_PRICE];
  return value === undefined ? reject(`Outside primitive price profile: ${rule}`) : value;
};
const newStats = (): EpisodeStats => ({
  work: 0,
  bytes: 0,
  joins: 0,
  cells: 0,
  derivations: 0,
  productions: 0,
  bundles: 0,
  fixedApplications: 0,
  envelopeApplications: 0,
  envelopeDepth: 0,
  replayOperations: 0,
});
function budget(limits: EpisodeLimits, stats: EpisodeStats) {
  return (kind: keyof EpisodeLimits, amount = 1) => {
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > limits[kind] - stats[kind]) throw new Stop(kind);
    stats[kind] += amount;
  };
}
function domain(handle: AdmittedEpisodeGrammar): Domain {
  const found = domains.get(handle);
  if (!found) throw Error('Unknown admitted episode grammar');
  if (!found.workspace.matches(found.workspace.snapshot, found.workspace.context, found.workspace.registry, found.authority))
    throw Error('Episode authority or checker identity changed');
  return found;
}
export function priceMaterializedPrimitiveProof(proof: Pick<ReplayedProof, 'applications'>): number {
  const seen = new Set<string>();
  let total = 0;
  for (const app of proof.applications)
    if (!seen.has(app.id)) {
      seen.add(app.id);
      total += price(app.rule);
    }
  return total;
}
/**
 * A compact concrete-wiring dictionary. Child records contain producer IDs, never recursively
 * serialized strings or nested aliased terms. Payload interning equates shared and copied nodes.
 */
function supportKey(ref: InferenceSupportRef, take: ReturnType<typeof budget>, validate: (node: InferenceSupport) => void): string {
  const seen = new Map<InferenceSupport, number>(),
    active = new Set<InferenceSupport>();
  const ids = new Map<string, number>(),
    records: unknown[] = [];
  let encodedLength = 0;
  const visit = (node: InferenceSupport, depth: number): number => {
    take('work');
    validate(node);
    if (depth > 32 || active.has(node)) throw Error('Invalid grammar membership ancestry');
    if (node.premises.length > 128) throw Error('Outside compact-key arity envelope');
    const previous = seen.get(node);
    if (previous !== undefined) return previous;
    take('bytes', 96 + 24 * node.premises.length);
    active.add(node);
    const record = [node.inference, node.premises.map((premise) => [visit(premise.node, depth + 1), premise.output])];
    active.delete(node);
    const encoded = stableKey(record);
    take('bytes', 2 * encoded.length);
    let id = ids.get(encoded);
    if (id === undefined) {
      take('bytes', 48);
      id = records.length;
      records.push(record);
      ids.set(encoded, id);
      encodedLength += encoded.length;
    }
    seen.set(node, id);
    return id;
  };
  const root = visit(ref.node, 1);
  take('bytes', 2 * (encodedLength + records.length + 64));
  return stableKey([records, root, ref.output]);
}
/** Canonical concrete wiring for tiny admitted/S0 supports; retains ordered roles and numeric slots. */
export function episodeSupportKey(ref: InferenceSupportRef): string {
  return supportKey(ref, budget(CEILING, newStats()), () => {});
}

/** All validation precedes DP. This first reference admits exactly one private application per row. */
export function admitEpisodeGrammar(input: EpisodeManifest): AdmittedEpisodeGrammar | Failure | Interrupted {
  const stats = newStats();
  const limits = { ...CEILING, ...input.limits };
  for (const key of Object.keys(CEILING) as (keyof EpisodeLimits)[])
    if (!Number.isSafeInteger(limits[key]) || limits[key] < 0 || limits[key] > CEILING[key]) throw Error('Invalid episode limit');
  const take = budget(limits, stats);
  try {
    const archive = input.workspace;
    if (
      archive.edges.length > 24 ||
      archive.facts.length > 512 ||
      input.positions.length > 16 ||
      input.sources.length > 16 ||
      input.palette.length !== 6
    )
      reject('Outside fixed grammar dimensions');
    let archiveLinks = 0;
    for (const edge of archive.edges) {
      take('work');
      if (edge.premises.length > 128 || edge.outputs.length > 128) reject('Outside fixed workspace arity');
      archiveLinks += edge.premises.length + edge.outputs.length;
    }
    take('bytes', 96 + 64 * (archive.facts.length + archive.edges.length) + 24 * archiveLinks);
    const ws = archive.fork();
    if (!ws.authorized || !ws.matches(ws.snapshot, ws.context, ws.registry, input.authority))
      reject('Foreign source/checker/authority tuple');
    if (ws.edges.length > 24 || input.positions.length > 16 || input.sources.length > 16 || input.palette.length !== 6)
      reject('Outside fixed grammar dimensions');
    if (!['length-sq', 'distance-sq'].includes(ws.facts[input.rootFact]?.kind)) reject('Outside frozen scalar metric goal');
    if (input.authorityLabel === 'original-figure' && !ws.snapshot.figure) reject('Figure authority label requires an original figure');
    const native = new Set(
      Object.entries(ws.snapshot.points)
        .filter(([, p]) => p.origin === 'given' && p.definition.kind === 'fixed')
        .map(([id]) => id),
    );
    if (native.size !== Object.keys(ws.snapshot.points).length || native.size > 40) reject('Only original fixed given points are admitted');
    const checkNative = (edge: InferenceTemplate, outputs: readonly Claim[]) => {
      take('work');
      if (edge !== ws.edges[edge.id] || edge.introduces.length) reject('Foreign edge or introduced point');
      if (
        [
          ...edge.requires,
          ...bindingPoints(ws.snapshot, edge.binding),
          ...outputs.flatMap((claim) => claimPoints(ws.snapshot, claim)),
        ].some((p) => !native.has(p))
      )
        reject('Point outside original native ancestry');
      const rule = ws.registry.find((rule) => rule.id === edge.rule);
      if (!rule || !ruleAllowed(rule, ws.context)) reject('Rule outside frozen context');
      price(edge.rule);
      return rule!;
    };
    // Copy only declared support fields while retaining exact original namespace/edge objects.
    const copies = new Map<InferenceSupport, InferenceSupport>();
    const active = new Set<InferenceSupport>();
    const copy = (ref: InferenceSupportRef, depth = 1): InferenceSupportRef => {
      take('work');
      if (depth > 32) reject('Canonical depth outside envelope');
      if (ref.node.namespace !== ws.namespace || ref.node.edge !== ws.edges[ref.node.inference]) reject('Foreign support');
      if (!Number.isSafeInteger(ref.output) || ref.output < 0 || ref.output >= ref.node.edge.outputs.length)
        reject('Invalid support output');
      if (active.has(ref.node)) reject('Circular canonical support');
      let node = copies.get(ref.node);
      if (!node) {
        if (
          ref.node.premises.length !== ref.node.edge.premises.length ||
          ref.node.premises.length > 128 ||
          ref.node.edge.outputs.length > 128
        )
          reject('Invalid canonical support arity');
        take('bytes', 96 + 32 * ref.node.premises.length);
        active.add(ref.node);
        const premises = ref.node.premises.map((premise) => copy(premise, depth + 1));
        active.delete(ref.node);
        node = immutable({ namespace: ws.namespace, edge: ref.node.edge, inference: ref.node.inference, premises });
        copies.set(ref.node, node);
      }
      return immutable({ node, output: ref.output });
    };
    const checked = (ref: InferenceSupportRef) => {
      const forbidden = new Set<number>();
      const walk = (current: InferenceSupportRef, depth: number): readonly Claim[] => {
        take('work');
        if (depth > 32) reject('Canonical depth outside envelope');
        const edge = current.node.edge as InferenceTemplate;
        if (edge.outputs.some((id) => forbidden.has(id))) reject('Canonical cooutput ancestor cycle');
        for (const id of edge.outputs) forbidden.add(id);
        const premises = current.node.premises.map((premise, i) => {
          const outputs = walk(premise, depth + 1);
          if (premise.node.edge.outputs[premise.output] !== edge.premises[i]) reject('Canonical ordered premise mismatch');
          return outputs[premise.output];
        });
        for (const id of edge.outputs) forbidden.delete(id);
        const result = checkNative(edge, edge.conclusions).check(ws.snapshot, edge.binding, premises);
        if (!result) throw Error('Canonical original checker rejection');
        if (
          result.introduces.length ||
          stableKey(result.outputs.map(factKey)) !== stableKey(edge.outputs.map((id) => factKey(ws.facts[id])))
        )
          reject('Canonical original checker rejection');
        checkNative(edge, result.outputs);
        return result.outputs;
      };
      const bundle = walk(ref, 1);
      const concrete = ws.materialize(ref);
      take('bytes', 2 * stableKey(concrete).length);
      const result = replay(
        ws.snapshot,
        concrete.candidate,
        concrete.store,
        ws.registry,
        { applications: 32, depth: 32, auxiliaries: 0, replayOperations: 32768 },
        input.authority,
        { context: ws.context },
      );
      if (!result.ok) {
        if (/budget/i.test(result.error)) throw new Stop('replay');
        reject(`Canonical replay rejection: ${result.error}`);
      }
      if (!result.ok) throw Error('Unreachable replay branch');
      if (stableKey(concrete.store[concrete.candidate.root.app].outputs) !== stableKey(bundle)) reject('Canonical raw output mismatch');
      priceMaterializedPrimitiveProof(result.proof);
      return { ref, proof: result.proof, bundle, root: concrete.candidate.root.app };
    };
    const sources = input.sources.map((ref) => checked(copy(ref)));
    const sourceIds = new Set(sources.map((source) => source.root));
    if (
      sourceIds.size !== sources.length ||
      sources.some(({ ref }) => ref.node.edge.premises.length || (ref.node.edge as InferenceTemplate).rule !== 'source.admit')
    )
      reject('Sources must be distinct canonical original admissions');
    const palette = input.palette.map((ref) => checked(copy(ref)));
    if (new Set(palette.map((resource) => resource.root)).size !== 6) reject('One resource per distinct producer bundle');
    const fixed = new Map<string, Application>();
    for (const certificate of [...sources, ...palette])
      for (const app of certificate.proof.applications) {
        take('work');
        if (app.rule === 'source.admit' && !sourceIds.has(app.id)) reject('Prelude uses undeclared source admission');
        if (fixed.has(app.id) && stableKey(fixed.get(app.id)) !== stableKey(app)) reject('Fixed application identity collision');
        fixed.set(app.id, app);
      }
    const fixedFacts = new Set([...fixed.values()].flatMap((app) => app.outputs.map(factKey)));
    const regionOwner = new Map<string, string>();
    if (new Set(input.positions.map((position) => position.id)).size !== input.positions.length) reject('Duplicate episode position');
    const roots = input.positions.filter((position) => position.parent === undefined);
    if (roots.length !== 1) reject('Exactly one episode root is required');
    for (const position of input.positions) {
      if (position.region.length > ws.facts.length) reject('Private region outside workspace bound');
      for (const id of position.region) {
        take('work');
        const claim = ws.facts[id];
        if (!claim) reject('Unknown private fact');
        const key = factKey(claim);
        if (fixedFacts.has(key) || (regionOwner.has(key) && regionOwner.get(key) !== position.id))
          reject('Private/prelude or private/private region collision');
        regionOwner.set(key, position.id);
      }
    }
    const positions: Position[] = input.positions.map((position) => {
      if (position.parent !== undefined && !input.positions.some((p) => p.id === position.parent)) reject('Unknown episode parent');
      const productions: Row[] = position.productions.map((raw) => {
        take('work');
        if (++stats.productions > 64) reject('Too many explicit productions');
        if (raw.children.length > 2 || new Set(raw.children.map((child) => child.position)).size !== raw.children.length)
          reject('At most two distinct child positions');
        for (const child of raw.children) {
          if (child.bundle.length > 128) reject('Child bundle outside arity envelope');
          if (!input.positions.some((p) => p.id === child.position && p.parent === position.id)) reject('Child outside frozen skeleton');
        }
        if (raw.premises.length !== raw.edge.premises.length || raw.premises.length > 128 || raw.bundle.length > 128)
          reject('Private arity mismatch');
        let mask = 0;
        const premises = raw.premises.map((ref, index) => {
          let bundle: readonly Claim[];
          if (ref.kind === 'child') {
            const child = raw.children.find((child) => child.position === ref.position);
            if (!child) reject('Undeclared child hole');
            bundle = child!.bundle;
          } else {
            if (ref.kind !== 'source' && ref.kind !== 'resource') reject('Unknown boundary kind');
            if (!Number.isSafeInteger(ref.index) || ref.index < 0) reject('Invalid boundary index');
            const certificate = (ref.kind === 'source' ? sources : palette)[ref.index];
            if (!certificate) reject('Missing fixed boundary');
            bundle = certificate!.bundle;
            if (ref.kind === 'resource') mask |= 1 << ref.index;
          }
          if (!Number.isSafeInteger(ref.output) || ref.output < 0 || !bundle[ref.output]) reject('Invalid boundary output slot');
          if (factKey(bundle[ref.output]) !== factKey(ws.facts[raw.edge.premises[index]])) reject('Ordered boundary fact mismatch');
          return bundle[ref.output];
        });
        if (raw.children.some((child) => !raw.premises.some((ref) => ref.kind === 'child' && ref.position === child.position)))
          reject('Unused child computation');
        const result = checkNative(raw.edge, raw.bundle).check(ws.snapshot, raw.edge.binding, premises);
        if (
          !result ||
          result.introduces.length ||
          stableKey(result.outputs) !== stableKey(raw.bundle) ||
          stableKey(raw.bundle.map(factKey)) !== stableKey(raw.edge.outputs.map((id) => factKey(ws.facts[id])))
        )
          reject('Private original raw transition mismatch');
        if (raw.bundle.some((claim) => regionOwner.get(factKey(claim)) !== position.id))
          reject('Every private cooutput must lie in its region');
        take('bytes', 96 + 32 * raw.premises.length + 24 * raw.children.length);
        const row: Row = immutable({
          id: raw.id,
          edge: raw.edge,
          bundle: raw.bundle,
          children: raw.children.map((c) => ({ position: c.position, bundle: c.bundle })),
          premises: raw.premises.map((r) =>
            r.kind === 'child'
              ? { kind: r.kind, position: r.position, output: r.output }
              : { kind: r.kind, index: r.index, output: r.output },
          ),
          mask,
          weight: price(raw.edge.rule),
          bundleKey: stableKey(raw.bundle),
        });
        take('bytes', 96 + 2 * stableKey(row).length);
        return row;
      });
      return immutable({ id: position.id, parent: position.parent, region: position.region, productions });
    });
    const root = positions.find((p) => p.id === roots[0].id)!;
    const ordered: Position[] = [],
      visiting = new Set<string>(),
      visited = new Set<string>();
    const postorder = (position: Position) => {
      if (visiting.has(position.id)) reject('Episode skeleton cycle');
      if (visited.has(position.id)) return;
      visiting.add(position.id);
      for (const child of positions.filter((p) => p.parent === position.id)) postorder(child);
      visiting.delete(position.id);
      visited.add(position.id);
      ordered.push(position);
    };
    postorder(root);
    if (visited.size !== positions.length) reject('Disconnected episode skeleton');
    for (const position of positions)
      for (const row of position.productions)
        for (const child of row.children)
          if (!positions.find((p) => p.id === child.position)!.productions.some((r) => r.bundleKey === stableKey(child.bundle)))
            reject('Child raw bundle has no production');
    const slots = [...input.allowedRootSlots];
    if (!slots.length || new Set(slots).size !== slots.length || slots.some((slot) => !Number.isSafeInteger(slot) || slot < 0))
      reject('Invalid root slots');
    if (
      slots.some((slot) => !root.productions.some((row) => row.edge.outputs[slot] === input.rootFact)) ||
      root.productions.some((row) => !slots.some((slot) => row.edge.outputs[slot] === input.rootFact))
    )
      reject('Root slot does not name the frozen goal');
    stats.fixedApplications = fixed.size;
    stats.bundles = positions.reduce((n, p) => n + new Set(p.productions.map((r) => r.bundleKey)).size, 0);
    stats.envelopeApplications = fixed.size + positions.filter((p) => p.productions.length).length;
    const height = new Map<string, number>();
    const fixedDepth = Math.max(
      0,
      ...[...sources, ...palette].map(({ proof }) => {
        const h = new Map<string, number>();
        for (const app of proof.applications) h.set(app.id, 1 + Math.max(0, ...app.premises.map((r) => h.get(r.app)!)));
        return h.get(proof.root.app)!;
      }),
    );
    for (const position of ordered)
      height.set(position.id, 1 + Math.max(fixedDepth, ...positions.filter((p) => p.parent === position.id).map((p) => height.get(p.id)!)));
    stats.envelopeDepth = height.get(root.id)!;
    const max = (p: Position, read: (r: Row) => number) => Math.max(0, ...p.productions.map(read));
    const links =
      [...fixed.values()].reduce((n, a) => n + a.premises.length, 0) + positions.reduce((n, p) => n + max(p, (r) => r.premises.length), 0);
    const outputs =
      [...fixed.values()].reduce((n, a) => n + a.outputs.length, 0) + positions.reduce((n, p) => n + max(p, (r) => r.bundle.length), 0);
    const used =
      [...fixed.values()].reduce(
        (n, a) => n + bindingPoints(ws.snapshot, a.binding).length + a.outputs.flatMap((c) => claimPoints(ws.snapshot, c)).length,
        0,
      ) +
      positions.reduce(
        (n, p) =>
          n +
          max(p, (r) => bindingPoints(ws.snapshot, r.edge.binding).length + r.bundle.flatMap((c) => claimPoints(ws.snapshot, c)).length),
        0,
      );
    const n = stats.envelopeApplications;
    // Replay ticks: visits/evidence, native givens, used points, three output passes and memoized ancestor queries/edges.
    stats.replayOperations = 2 + 2 * n + 4 * links + native.size + used + 3 * outputs + outputs * n + n * n + 2 * n * links;
    if (n > 32 || outputs > 512 || stats.envelopeDepth > 32 || stats.replayOperations > 32768)
      reject('Static proof envelope exceeds original replay bounds');
    const handle: AdmittedEpisodeGrammar = Object.freeze({
      status: 'admitted',
      profile: 'primitive-events-v1',
      fragmentApplications: 1,
      stats: Object.freeze({ ...stats }),
    });
    domains.set(handle, {
      workspace: ws,
      authority: input.authority,
      limits: Object.freeze(limits),
      positions: Object.freeze(ordered),
      root,
      rootFact: input.rootFact,
      slots: Object.freeze(slots),
      sources: Object.freeze(sources.map((x) => x.ref)),
      palette: Object.freeze(palette.map((x) => x.ref)),
      resourceApps: Object.freeze(palette.map((x) => x.proof.applications)),
      stats: { ...stats },
    });
    return handle;
  } catch (error) {
    return error instanceof Stop
      ? { status: 'inconclusive', limit: error.limit, stats: { ...stats } }
      : { status: 'not-admitted', reason: error instanceof Error ? error.message : String(error) };
  }
}

function construct(d: Domain, row: Row, children: readonly EpisodeDerivation[], take: ReturnType<typeof budget>): InferenceSupportRef {
  take('bytes', 96 + row.premises.length * 32);
  const premises = row.premises.map((ref) => {
    const node =
      ref.kind === 'child'
        ? children[row.children.findIndex((c) => c.position === ref.position)].support.node
        : (ref.kind === 'source' ? d.sources : d.palette)[ref.index].node;
    return { node, output: ref.output };
  });
  return immutable({ node: { namespace: d.workspace.namespace, edge: row.edge, inference: row.edge.id, premises }, output: 0 });
}
/** At most two children: reserve each join before allocating its tuple (up to 4^k mask pairs). */
function* tuples<T>(tables: readonly (readonly T[])[], reserve: () => void): Generator<T[]> {
  if (tables.length === 0) {
    reserve();
    yield [];
  } else if (tables.length === 1) {
    for (const first of tables[0]) {
      reserve();
      yield [first];
    }
  } else {
    for (const first of tables[0])
      for (const second of tables[1]) {
        reserve();
        yield [first, second];
      }
  }
}
function prefix(k: EpisodePrefix): number {
  if (![0, 2, 4, 6].includes(k)) throw Error('Invalid episode prefix');
  return (1 << k) - 1;
}
function rootSlots(d: Domain, ref: InferenceSupportRef): number[] {
  return d.slots.filter((slot) => ref.node.edge.outputs[slot] === d.rootFact);
}
function verify(d: Domain, support: InferenceSupportRef): ReplayedProof {
  const concrete = d.workspace.materialize(support);
  const checked = replay(
    d.workspace.snapshot,
    concrete.candidate,
    concrete.store,
    d.workspace.registry,
    { applications: 32, depth: 32, auxiliaries: 0, replayOperations: 32768 },
    d.authority,
    { context: d.workspace.context },
  );
  if (!checked.ok) {
    if (/budget/i.test(checked.error)) throw new Stop('replay');
    throw Error(`Admitted episode replay rejected: ${checked.error}`);
  }
  return checked.proof;
}
export function enumerateEpisodeDerivations(
  handle: AdmittedEpisodeGrammar,
  k: EpisodePrefix,
): { status: 'complete'; derivations: readonly EpisodeDerivation[]; stats: EpisodeStats } | Interrupted {
  const d = domain(handle),
    stats = { ...d.stats },
    take = budget(d.limits, stats),
    enabled = prefix(k);
  try {
    const expand = (position: Position, bundle?: string): EpisodeDerivation[] => {
      const result: EpisodeDerivation[] = [];
      for (const row of position.productions) {
        take('work');
        if (row.mask & ~enabled || (bundle !== undefined && row.bundleKey !== bundle)) continue;
        const tables = row.children.map((child) =>
          expand(
            d.positions.find((p) => p.id === child.position)!,
            stableKey(child.bundle),
          ),
        );
        for (const children of tuples(tables, () => {
          take('derivations');
          take('work');
          take('bytes', 64 + 8 * tables.length);
        })) {
          result.push({
            support: construct(d, row, children, take),
            mask: row.mask | children.reduce((m, c) => m | c.mask, 0),
            privateCost: row.weight + children.reduce((n, c) => n + c.privateCost, 0),
          });
        }
      }
      return result;
    };
    const derivations = expand(d.root).flatMap((entry) =>
      rootSlots(d, entry.support).map((output) => ({ ...entry, support: { node: entry.support.node, output } })),
    );
    return { status: 'complete', derivations, stats };
  } catch (error) {
    if (error instanceof Stop) return { status: 'inconclusive', limit: error.limit, stats };
    throw error;
  }
}
export function recognizeEpisodeSupport(
  handle: AdmittedEpisodeGrammar,
  k: EpisodePrefix,
  support: InferenceSupportRef,
): { status: 'complete'; member: boolean } | Interrupted {
  const d = domain(handle),
    stats = { ...d.stats },
    take = budget(d.limits, stats),
    enabled = prefix(k);
  const key = (node: InferenceSupport): string =>
    supportKey({ node, output: 0 }, take, (current) => {
      if (
        current.namespace !== d.workspace.namespace ||
        current.edge !== d.workspace.edges[current.inference] ||
        current.premises.length !== current.edge.premises.length
      )
        throw Error('Foreign or malformed grammar membership support');
    });
  try {
    const match = (position: Position, node: InferenceSupport, bundle?: string): boolean => {
      if (node.namespace !== d.workspace.namespace || node.edge !== d.workspace.edges[node.inference]) return false;
      return position.productions.some((row) => {
        take('work');
        if (
          row.mask & ~enabled ||
          node.edge !== row.edge ||
          (bundle !== undefined && row.bundleKey !== bundle) ||
          node.premises.length !== row.premises.length
        )
          return false;
        const chosen = new Map<string, InferenceSupport>();
        return row.premises.every((ref, i) => {
          const actual = node.premises[i];
          if (actual.output !== ref.output) return false;
          if (ref.kind !== 'child') return key(actual.node) === key((ref.kind === 'source' ? d.sources : d.palette)[ref.index].node);
          const previous = chosen.get(ref.position);
          if (previous) return key(previous) === key(actual.node);
          chosen.set(ref.position, actual.node);
          const child = row.children.find((c) => c.position === ref.position)!;
          return match(
            d.positions.find((p) => p.id === ref.position)!,
            actual.node,
            stableKey(child.bundle),
          );
        });
      });
    };
    return {
      status: 'complete',
      member:
        support.node.namespace === d.workspace.namespace && rootSlots(d, support).includes(support.output) && match(d.root, support.node),
    };
  } catch (error) {
    if (error instanceof Stop) return { status: 'inconclusive', limit: error.limit, stats };
    return { status: 'complete', member: false };
  }
}
export function solveEpisodeReference(
  handle: AdmittedEpisodeGrammar,
  k: EpisodePrefix,
):
  | {
      status: 'exact';
      scalar: number;
      support: InferenceSupportRef;
      mask: number;
      guarantee: 'primitive-events-in-admitted-episode-grammar';
      stats: EpisodeStats;
    }
  | { status: 'empty'; stats: EpisodeStats }
  | Interrupted {
  const d = domain(handle),
    stats = { ...d.stats },
    take = budget(d.limits, stats),
    enabled = prefix(k);
  try {
    const prelude: number[] = [];
    for (let mask = 0; mask <= enabled; mask++) {
      take('bytes', 32);
      const apps = new Map<string, Application>();
      for (let resource = 0; resource < k; resource++)
        if (mask & (1 << resource))
          for (const app of d.resourceApps[resource]) {
            take('work');
            if (!apps.has(app.id)) {
              take('bytes', 32 + 2 * app.id.length);
              apps.set(app.id, app);
            }
          }
      take('bytes', 24 + 8 * apps.size);
      prelude.push(priceMaterializedPrimitiveProof({ applications: [...apps.values()] }));
    }
    type Cell = EpisodeDerivation & { readonly bundleKey: string };
    const tables = new Map<string, Map<string, Cell>>();
    for (const position of d.positions) {
      const table = new Map<string, Cell>();
      for (const row of position.productions) {
        take('work');
        if (row.mask & ~enabled) continue;
        const children = row.children.map((child) => {
          const entries: Cell[] = [];
          const expected = stableKey(child.bundle);
          take('bytes', 24);
          for (const entry of tables.get(child.position)!.values()) {
            take('work');
            if (entry.bundleKey === expected) {
              take('bytes', 8);
              entries.push(entry);
            }
          }
          return entries;
        });
        for (const selected of tuples(children, () => {
          take('joins');
          take('work');
          take('bytes', 24 + 8 * children.length);
        })) {
          const mask = row.mask | selected.reduce((m, c) => m | c.mask, 0),
            cost = row.weight + selected.reduce((n, c) => n + c.privateCost, 0),
            cell = `${row.bundleKey}:${mask}`;
          const previous = table.get(cell);
          if (previous && previous.privateCost <= cost) continue;
          if (!previous) take('cells');
          take('bytes', 96 + row.bundleKey.length * 2);
          const entry = {
            support: construct(d, row, selected, take),
            mask,
            privateCost: cost,
            bundleKey: row.bundleKey,
          };
          table.set(cell, entry);
        }
      }
      tables.set(position.id, table);
    }
    let best: EpisodeDerivation | undefined,
      scalar = Infinity,
      output = 0;
    for (const entry of tables.get(d.root.id)!.values())
      for (const slot of rootSlots(d, entry.support)) {
        const cost = entry.privateCost + prelude[entry.mask];
        if (cost < scalar) {
          best = entry;
          scalar = cost;
          output = slot;
        }
      }
    if (!best) return { status: 'empty', stats };
    const support = { node: best.support.node, output };
    if (priceMaterializedPrimitiveProof(verify(d, support)) !== scalar)
      throw Error('Episode normal-form price disagrees with original materialization');
    return { status: 'exact', scalar, support, mask: best.mask, guarantee: 'primitive-events-in-admitted-episode-grammar', stats };
  } catch (error) {
    if (error instanceof Stop) return { status: 'inconclusive', limit: error.limit, stats };
    throw error;
  }
}
