/** Source-bound theorem fragments. Planning requests and transferred data carry no checked authority. */
import { applicationId, auxiliaryDefinitionMatches, factKey, freezeSnapshot, hasSnapshotIdentity, immutable, stableKey } from './identity';
import { proofContext, ruleAllowed } from './policy';
import { freezeConstructorCatalogue } from './constructorCatalogue';
import { canonicalConstructorRoles } from './constructorRoles';
import { validPlaneRecord } from './planes';
import { replayFragmentProgram, searchLimits, type AcyclicProgramReplayStats } from './replay';
import type {
  Application,
  Claim,
  ClaimPattern,
  EvidenceRef,
  PointRecord,
  PlaneRecord,
  ProofContext,
  ProofSnapshot,
  RuleRegistry,
  SearchLimits,
  SourceAuthority,
} from './types';

/** Untrusted transport. Every receiver checks original sources, rules, complete bundles and ancestry freshly. */
export interface CheckedFragmentData {
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly outputs: readonly EvidenceRef[];
  /** Explicit active ports for a continuation; the other checked worksheet outputs remain available. */
  readonly required?: readonly EvidenceRef[];
  readonly applications: readonly Application[];
}
declare const fragmentBrand: unique symbol;
export interface CheckedFragment {
  readonly [fragmentBrand]: true;
}
interface FragmentPort {
  readonly ref: EvidenceRef;
  readonly claim: Claim;
}
export interface FragmentRebinding {
  readonly from: EvidenceRef;
  readonly to: EvidenceRef;
}
export interface CheckedFragmentView {
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly outputs: readonly FragmentPort[];
  readonly required: readonly FragmentPort[];
  readonly applications: readonly Application[];
  readonly constructions: readonly { readonly point: string; readonly owner: string; readonly definition: PointRecord['definition'] }[];
}
export type CheckedFragmentResult = (
  | { readonly ok: true; readonly fragment: CheckedFragment; readonly rebindings: readonly FragmentRebinding[] }
  | { readonly ok: false; readonly kind: 'invalid' | 'inconclusive'; readonly error: string }
) & { readonly stats: AcyclicProgramReplayStats };
export interface CheckedFragmentScopeInput {
  /** Compatibility declaration for the ordinary acyclic proof boundary; transferred data never selects replay authority. */
  readonly proofLanguage?: 'acyclic-program-v1';
  readonly snapshot: ProofSnapshot;
  readonly rules: RuleRegistry;
  readonly authority: SourceAuthority;
  readonly context: ProofContext;
  readonly limits?: Partial<SearchLimits>;
}

/**
 * Worksheet admission counts available constructors independently of one task proof's construction allowance.
 * Existing fact/application/session bounds still cap this inventory; every extracted root uses its original plan limits.
 */
export function continuationInventoryLimits(planLimits: SearchLimits, sessionBound?: number): SearchLimits {
  if (sessionBound !== undefined && (!Number.isSafeInteger(sessionBound) || sessionBound < 0))
    throw Error('Invalid continuation inventory bound');
  const introductions = Math.min(planLimits.facts, planLimits.applications, sessionBound ?? planLimits.facts);
  return searchLimits({ ...planLimits, auxiliaries: introductions, goalCorners: introductions });
}
interface FragmentRegion {
  readonly applications: readonly Application[];
  /** Ordered external roles, including repeated uses of one conclusion. */
  readonly inputs: readonly { readonly consumer: string; readonly role: number; readonly port: FragmentPort }[];
  readonly outputs: readonly FragmentPort[];
}
export interface CheckedFragmentScope {
  check(data: CheckedFragmentData): CheckedFragmentResult;
  checkMany(data: readonly CheckedFragmentData[]): CheckedFragmentResult;
  compose(fragments: readonly CheckedFragment[]): CheckedFragmentResult;
  replace(fragment: CheckedFragment, replacement: CheckedFragment, ports: readonly FragmentRebinding[]): CheckedFragmentResult;
  inspect(fragment: CheckedFragment): CheckedFragmentView;
  transfer(fragment: CheckedFragment): CheckedFragmentData;
  region(fragment: CheckedFragment, applications: readonly string[]): FragmentRegion;
}

/** Value-free metric requests for planning relevance; these are never source facts or checked ports. */
export function fragmentDemands(view: CheckedFragmentView): readonly ClaimPattern[] {
  return immutable(
    view.outputs.map(({ claim }) => {
      if (claim.kind === 'line-position' || claim.kind === 'section-kind' || claim.kind === 'polyhedron-kind') return claim;
      const { value: _value, terms: _terms, ...pattern } = claim as Claim & { value?: unknown; terms?: unknown };
      return pattern as ClaimPattern;
    }),
  );
}

const emptyStats = (): AcyclicProgramReplayStats => ({ operations: 0, applications: 0, orderedRoles: 0, fullOutputs: 0 });
class FragmentLimit extends Error {}
type ReplayMeter = ((stats: AcyclicProgramReplayStats) => void) & { remaining(): number };
const sameRef = (a: EvidenceRef, b: EvidenceRef) => a.app === b.app && a.output === b.output && a.fact === b.fact;
const refKey = (ref: EvidenceRef) => stableKey(ref);
const sourceFrame = ({ points, planes: _planes, id: _id, constructors, section, ...rest }: ProofSnapshot) => ({
  ...rest,
  section: section && { kind: section.kind, plane: section.plane },
  constructors: constructors && { manifest: constructors.manifest, limits: constructors.limits },
  points: Object.fromEntries(Object.entries(points).filter(([, point]) => point.origin === 'given')),
});

/** Auxiliary name suggestions are nonbinding; authored names and every mathematical field remain exact. */
function compatiblePointRecord(point: string, first: PointRecord, second: PointRecord): boolean {
  if (first.origin !== 'auxiliary' || second.origin !== 'auxiliary') return stableKey(first) === stableKey(second);
  const { preferredName: firstHint, ...firstRecord } = first,
    { preferredName: secondHint, ...secondRecord } = second;
  return (
    (firstHint === undefined || typeof firstHint === 'string') &&
    (secondHint === undefined || typeof secondHint === 'string') &&
    stableKey({ ...firstRecord, definition: undefined }) === stableKey({ ...secondRecord, definition: undefined }) &&
    (stableKey(firstRecord.definition) === stableKey(secondRecord.definition) ||
      auxiliaryDefinitionMatches(point, firstRecord.definition, secondRecord.definition))
  );
}

/** Only spelling order may differ: an equivalent geometric plane is not an identical definition. */
function compatiblePlaneRecord(first: PlaneRecord, second: PlaneRecord): boolean {
  if (!validPlaneRecord(first) || !validPlaneRecord(second)) return false;
  if ('triple' in first && 'triple' in second) {
    const { displayOrder: _firstOrder, ...firstRecord } = first,
      { displayOrder: _secondOrder, ...secondRecord } = second;
    return stableKey(firstRecord) === stableKey(secondRecord);
  }
  return stableKey(first) === stableKey(second);
}

/** A namespace extension check only; source and theorem authority still require fresh admission/replay. */
export function compatibleFragmentSnapshot(base: ProofSnapshot, extension: ProofSnapshot): boolean {
  return (
    hasSnapshotIdentity(base) &&
    hasSnapshotIdentity(extension) &&
    stableKey(sourceFrame(base)) === stableKey(sourceFrame(extension)) &&
    Object.entries(base.points).every(([id, point]) => !!extension.points[id] && compatiblePointRecord(id, point, extension.points[id])) &&
    Object.entries(base.planes).every(([id, plane]) => !!extension.planes[id] && compatiblePlaneRecord(plane, extension.planes[id])) &&
    (base.section?.goalCorners ?? []).every((placement) =>
      extension.section?.goalCorners.some((next) => stableKey(next) === stableKey(placement)),
    ) &&
    (base.constructors?.entries ?? []).every((point) => extension.constructors?.entries.includes(point))
  );
}

/**
 * A job-local capability issuer. Handles belong to this scope; their transfer form never grants authority.
 * Each operation rechecks its whole result and adopts no mutable partial state on failure.
 */
export function createCheckedFragmentScope(input: CheckedFragmentScopeInput): CheckedFragmentScope {
  const base = immutable(input.snapshot),
    context = proofContext(input.context),
    registry = Object.freeze(input.rules.map((rule) => Object.freeze({ ...rule }))),
    authority = Object.freeze({
      validate: input.authority.validate,
      goalCorner: input.authority.goalCorner,
      compatibleExtension: input.authority.compatibleExtension,
    }),
    limits = searchLimits(input.limits),
    frame = stableKey(sourceFrame(base)),
    proofLanguage = input.proofLanguage ?? 'acyclic-program-v1';
  if (proofLanguage !== 'acyclic-program-v1') throw Error('Invalid fragment proof language');
  const handles = new WeakMap<CheckedFragment, CheckedFragmentData>();
  const own = (fragment: CheckedFragment): CheckedFragmentData => {
    const data = handles.get(fragment);
    if (!data) throw Error('Foreign checked fragment');
    return data;
  };
  const bound = (data: CheckedFragmentData) => {
    if (data.applications.length > limits.applications || data.outputs.length > limits.facts) throw new FragmentLimit('Fragment capacity');
    if (stableKey(data).length * 2 > 2_097_152) throw new FragmentLimit('Fragment encoded capacity');
    if (stableKey(proofContext(data.context)) !== stableKey(context)) throw Error('Incompatible fragment context');
    if (!hasSnapshotIdentity(data.snapshot) || stableKey(sourceFrame(data.snapshot)) !== frame) throw Error('Incompatible fragment source');
    if (!authority.validate(data.snapshot)) throw Error('Unverified fragment source');
    if (Object.keys(data.snapshot.points).length > limits.facts) throw new FragmentLimit('Fragment point capacity');
    if (data.snapshot.constructors) {
      const auxiliaryPoints = Object.fromEntries(Object.entries(data.snapshot.points).filter(([, point]) => point.origin === 'auxiliary'));
      const source = {
        ...data.snapshot,
        points: Object.fromEntries(Object.entries(data.snapshot.points).filter(([, point]) => point.origin === 'given')),
      };
      const corners = data.snapshot.section?.goalCorners ?? [];
      const catalogue = freezeConstructorCatalogue(source, auxiliaryPoints, corners, data.snapshot.constructors.limits);
      if (!catalogue.ok || stableKey(catalogue.catalogue) !== stableKey(data.snapshot.constructors))
        throw Error('Invalid fragment constructor catalogue');
    }
    if (new Set(data.applications.flatMap((app) => app.outputs.map(factKey))).size > limits.facts)
      throw new FragmentLimit('Fragment fact capacity');
  };
  const union = (snapshots: readonly ProofSnapshot[]): ProofSnapshot => {
    const points = { ...base.points },
      planes = { ...base.planes },
      entries = new Set(base.constructors?.entries),
      corners = new Map(base.section?.goalCorners.map((placement) => [placement.point, placement]));
    for (const snapshot of snapshots) {
      if (!hasSnapshotIdentity(snapshot) || stableKey(sourceFrame(snapshot)) !== frame || !authority.validate(snapshot))
        throw Error('Incompatible fragment source');
      for (const [id, record] of Object.entries(snapshot.points)) {
        if (points[id] && !compatiblePointRecord(id, points[id], record)) throw Error('Conflicting fragment point definition');
        points[id] = points[id] ?? record;
      }
      for (const [id, record] of Object.entries(snapshot.planes)) {
        if (planes[id] && !compatiblePlaneRecord(planes[id], record)) throw Error('Conflicting fragment plane definition');
        planes[id] = planes[id] ?? record;
      }
      for (const point of snapshot.constructors?.entries ?? []) {
        if (snapshot.points[point]?.origin !== 'auxiliary') throw Error('Invalid fragment constructor catalogue');
        entries.add(point);
      }
      for (const placement of snapshot.section?.goalCorners ?? []) {
        if (corners.has(placement.point) && stableKey(corners.get(placement.point)) !== stableKey(placement))
          throw Error('Conflicting fragment corner role');
        corners.set(placement.point, corners.get(placement.point) ?? placement);
      }
    }
    if (
      stableKey(points) === stableKey(base.points) &&
      stableKey(planes) === stableKey(base.planes) &&
      stableKey([...entries].sort()) === stableKey(base.constructors?.entries ?? []) &&
      stableKey([...corners.values()]) === stableKey(base.section?.goalCorners ?? [])
    )
      return base;
    const { id: _id, ...data } = base;
    return freezeSnapshot({
      ...data,
      points,
      planes,
      ...(base.constructors ? { constructors: { ...base.constructors, entries: [...entries].sort() } } : {}),
      ...(base.section ? { section: { ...base.section, goalCorners: [...corners.values()] } } : {}),
    });
  };
  const storeOf = (apps: readonly Application[]) => {
    const store: Record<string, Application> = Object.create(null);
    for (const app of apps) {
      if (store[app.id] && stableKey(store[app.id]) !== stableKey(app)) throw Error('Conflicting fragment application');
      store[app.id] = store[app.id] ?? app;
    }
    return store;
  };
  const port = (store: Readonly<Record<string, Application>>, ref: EvidenceRef): FragmentPort => {
    const claim = store[ref.app]?.outputs[ref.output];
    if (!claim || !Number.isSafeInteger(ref.output) || ref.output < 0 || factKey(claim) !== ref.fact) throw Error('Invalid fragment port');
    return { ref, claim };
  };
  const execute = (
    attempt: (add: ReplayMeter) => { data: CheckedFragmentData; rebindings: readonly FragmentRebinding[] },
  ): CheckedFragmentResult => {
    const stats = { ...emptyStats() };
    const add = Object.assign(
      (cost: AcyclicProgramReplayStats) => {
        for (const key of Object.keys(stats) as (keyof typeof stats)[]) stats[key] += cost[key];
        if (stats.operations > limits.replayOperations) throw new FragmentLimit('Fragment replay operation budget');
      },
      { remaining: () => Math.max(0, limits.replayOperations - stats.operations) },
    );
    try {
      const { data, rebindings } = attempt(add);
      const fragment = Object.freeze({}) as CheckedFragment;
      handles.set(fragment, data);
      return { ok: true, fragment, rebindings: immutable(rebindings), stats: Object.freeze(stats) };
    } catch (error) {
      return {
        ok: false,
        kind: error instanceof FragmentLimit ? 'inconclusive' : 'invalid',
        error: error instanceof Error ? error.message : 'Invalid fragment',
        stats: Object.freeze(stats),
      };
    }
  };
  const verify = (raw: CheckedFragmentData, add: ReplayMeter): CheckedFragmentData => {
    bound(raw);
    const data = immutable(raw),
      store = storeOf(data.applications);
    if (
      (data.required?.length ?? 0) > limits.facts ||
      data.required?.some((required) => !data.outputs.some((output) => sameRef(output, required)))
    )
      throw Error('Required fragment port is not exposed');
    if (Object.keys(store).length !== data.applications.length) throw Error('Duplicate fragment application');
    const checked = replayFragmentProgram(
      data.snapshot,
      data.outputs,
      data.applications.map((app) => app.id),
      store,
      registry,
      { ...limits, replayOperations: add.remaining() },
      authority,
      context,
      proofLanguage,
    );
    add(checked.stats);
    if (!checked.ok) {
      if (checked.kind === 'inconclusive') throw new FragmentLimit(checked.error);
      throw Error(checked.error);
    }
    return immutable({ ...data, applications: checked.program.applications });
  };
  const rebuild = (
    snapshot: ProofSnapshot,
    apps: readonly Application[],
    outputs: readonly EvidenceRef[],
    substitutions: readonly FragmentRebinding[] = [],
    required: readonly EvidenceRef[] = [],
    add: ReplayMeter,
  ) => {
    const original = storeOf(apps),
      built: Record<string, Application> = Object.create(null),
      byId = new Map<string, Application>(),
      slots = new Map<string, readonly number[]>(),
      active = new Set<string>(),
      refs = new Map<string, EvidenceRef>();
    const changes = new Map(substitutions.map(({ from, to }) => [refKey(from), to]));
    if (changes.size !== substitutions.length) throw Error('Duplicate replacement port');
    const visitRef = (ref: EvidenceRef): EvidenceRef => {
      port(original, ref);
      const key = refKey(ref),
        changed = changes.get(key);
      if (changed) {
        if (changed.fact !== ref.fact) throw Error('Replacement conclusion differs');
        if (active.has(`port:${key}`)) throw Error('Circular fragment replacement');
        active.add(`port:${key}`);
        const result = visitRef(changed);
        active.delete(`port:${key}`);
        refs.set(key, result);
        return result;
      }
      const app = visit(ref.app),
        output = slots.get(ref.app)![ref.output],
        result = { ...ref, app: app.id, output };
      if (factKey(app.outputs[output]) !== ref.fact) throw Error('Changed rebuilt output port');
      refs.set(key, result);
      return result;
    };
    const visit = (id: string): Application => {
      if (built[id]) return built[id];
      if (active.has(id)) throw Error('Circular fragment ancestry');
      const app = original[id];
      if (!app) throw Error('Missing fragment dependency');
      active.add(id);
      const rebuiltPremises = app.premises.map(visitRef),
        normalized = canonicalConstructorRoles(snapshot, { ...app, premises: rebuiltPremises }),
        { binding, premises } = normalized,
        { id: _id, ...old } = app;
      const sameSnapshot = app.snapshot === snapshot.id;
      const unchanged = sameSnapshot && !normalized.changed && premises.every((ref, index) => sameRef(ref, app.premises[index]));
      let next = app;
      if (unchanged)
        slots.set(
          id,
          app.outputs.map((_, output) => output),
        );
      else {
        const rule = registry.find((rule) => rule.id === app.rule);
        if (!rule || !ruleAllowed(rule, context)) throw Error('Unsupported rebuilt rule');
        if (!add.remaining()) throw new FragmentLimit('Fragment replay operation budget');
        add({ operations: 1, applications: 1, orderedRoles: premises.length, fullOutputs: 0 });
        const checked = rule.check(
          snapshot,
          binding,
          premises.map((ref) => byId.get(ref.app)!.outputs[ref.output]),
        );
        if (!checked || stableKey(checked.introduces) !== stableKey(app.introduces))
          throw Error('Rebuilt theorem hypotheses or introductions changed');
        add({ operations: 0, applications: 0, orderedRoles: 0, fullOutputs: checked.outputs.length });
        if (checked.outputs.length > limits.facts) throw new FragmentLimit('Fragment rebuilt output capacity');
        const keys = checked.outputs.map(factKey),
          oldKeys = app.outputs.map(factKey);
        if (new Set(keys).size !== keys.length) throw Error('Ambiguous rebuilt output bundle');
        if (sameSnapshot && !normalized.changed) {
          if (stableKey(keys) !== stableKey(oldKeys)) throw Error('Rebuilt ordered conclusions changed');
          slots.set(
            id,
            oldKeys.map((_, output) => output),
          );
        } else {
          const positions = new Map(keys.map((key, output) => [key, output]));
          if (oldKeys.some((key) => !positions.has(key)) || (normalized.changed && keys.length !== oldKeys.length))
            throw Error('Rebuilt context loses an original conclusion');
          slots.set(
            id,
            oldKeys.map((key) => positions.get(key)!),
          );
        }
        const payload = { ...old, snapshot: snapshot.id, binding, premises, outputs: checked.outputs, introduces: checked.introduces };
        next = immutable({ ...payload, id: applicationId(payload) });
      }
      built[id] = next;
      const existing = byId.get(next.id);
      if (existing && stableKey(existing) !== stableKey(next)) throw Error('Rebuilt application identity collision');
      byId.set(next.id, next);
      active.delete(id);
      return next;
    };
    const rebased = outputs.map(visitRef),
      rebasedRequired = required.map(visitRef),
      unique = storeOf(Object.values(built));
    // Every retained bundle keeps its ordered cooutputs, including announcement ports the root never reads.
    // Transport each exact producer/slot; this does not substitute an equal fact from another application.
    for (const [id, app] of Object.entries(built))
      for (const [output, claim] of original[id].outputs.entries()) {
        const from = { app: id, output, fact: factKey(claim) },
          key = refKey(from);
        if (!refs.has(key)) refs.set(key, { ...from, app: app.id, output: slots.get(id)![output] });
      }
    return {
      data: immutable({
        snapshot,
        context,
        outputs: rebased,
        ...(required.length ? { required: rebasedRequired } : {}),
        applications: Object.values(unique),
      }),
      rebindings: [...refs].map(([key, to]) => ({ from: JSON.parse(key) as EvidenceRef, to })),
    };
  };
  const boundPieces = (pieces: readonly CheckedFragmentData[]) => {
    if (
      !pieces.length ||
      pieces.length > limits.facts ||
      pieces.reduce((sum, piece) => sum + piece.applications.length, 0) > limits.applications ||
      pieces.reduce((sum, piece) => sum + piece.outputs.length, 0) > limits.facts
    )
      throw new FragmentLimit('Fragment composition capacity');
    if (stableKey(pieces).length * 2 > 2_097_152) throw new FragmentLimit('Fragment encoded capacity');
  };
  const checkMany = (pieces: readonly CheckedFragmentData[]) =>
    execute((add) => {
      boundPieces(pieces);
      const checked = pieces.map((piece) => verify(piece, add));
      const result = rebuild(
        union(checked.map((piece) => piece.snapshot)),
        checked.flatMap((piece) => piece.applications),
        checked.flatMap((piece) => piece.outputs),
        [],
        checked.flatMap((piece) => piece.required ?? []),
        add,
      );
      return { ...result, data: verify(result.data, add) };
    });
  const scope: CheckedFragmentScope = {
    check: (data) => checkMany([data]),
    checkMany,
    compose: (fragments) =>
      execute((add) => {
        boundPieces(fragments.map(own));
        const pieces = fragments.map((fragment) => verify(own(fragment), add));
        const result = rebuild(
          union(pieces.map((piece) => piece.snapshot)),
          pieces.flatMap((piece) => piece.applications),
          pieces.flatMap((piece) => piece.outputs),
          [],
          pieces.flatMap((piece) => piece.required ?? []),
          add,
        );
        return { ...result, data: verify(result.data, add) };
      }),
    replace: (fragment, replacement, ports) =>
      execute((add) => {
        boundPieces([own(fragment), own(replacement)]);
        if (!ports.length || ports.length > limits.facts) throw new FragmentLimit('Fragment replacement port capacity');
        const original = verify(own(fragment), add),
          alternate = verify(own(replacement), add);
        const oldStore = storeOf(original.applications),
          newStore = storeOf(alternate.applications);
        for (const { from, to } of ports) {
          if (port(oldStore, from).ref.fact !== port(newStore, to).ref.fact) throw Error('Replacement conclusion differs');
          if (!alternate.outputs.some((ref) => sameRef(ref, to))) throw Error('Replacement is not an exposed output');
        }
        const result = rebuild(
          union([original.snapshot, alternate.snapshot]),
          [...original.applications, ...alternate.applications],
          original.outputs,
          ports,
          original.required,
          add,
        );
        return { ...result, data: verify(result.data, add) };
      }),
    inspect(fragment) {
      const data = own(fragment),
        store = storeOf(data.applications);
      return immutable({
        snapshot: data.snapshot,
        context: data.context,
        outputs: data.outputs.map((ref) => port(store, ref)),
        required: (data.required ?? []).map((ref) => port(store, ref)),
        applications: data.applications,
        constructions: data.applications.flatMap((app) =>
          app.introduces.map((point) => ({ point, owner: app.id, definition: data.snapshot.points[point].definition })),
        ),
      });
    },
    transfer: (fragment) => own(fragment),
    region(fragment, applications) {
      const data = own(fragment),
        store = storeOf(data.applications),
        selected = new Set(applications);
      if (selected.size !== applications.length || applications.some((id) => !store[id])) throw Error('Invalid fragment region');
      const apps = data.applications.filter((app) => selected.has(app.id));
      const refs = [...data.outputs, ...data.applications.filter((app) => !selected.has(app.id)).flatMap((app) => app.premises)].filter(
        (ref) => selected.has(ref.app),
      );
      return immutable({
        applications: apps,
        inputs: apps.flatMap((app) =>
          app.premises.flatMap((ref, role) => (selected.has(ref.app) ? [] : [{ consumer: app.id, role, port: port(store, ref) }])),
        ),
        outputs: [...new Map(refs.map((ref) => [refKey(ref), port(store, ref)])).values()],
      });
    },
  };
  return Object.freeze(scope);
}
