import { displayName, plainName } from '../../math/format';
import { vEq } from '../../math/vec3';
import { fitsNote, type Pt, type SolutionStep } from '../types';
import { stableKey } from './identity';
import type {
  RenderApplication,
  RenderGraph,
  RenderScene,
  GraphRenderBlock,
  GraphRenderPlan,
  GraphRenderOptions,
  GraphBlockTemplate,
  GraphNamingContext,
  GraphRenderedProof,
} from './renderGraphTypes';

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
function requireRender(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Proof renderer: ${message}`);
}

/** Compact structural fingerprints; collisions are rejected, never given serial suffixes. */
export function renderFingerprint(text: string): string {
  const lanes = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  for (let i = 0; i < text.length; i++) {
    for (let lane = 0; lane < lanes.length; lane++) {
      lanes[lane] = Math.imul(lanes[lane] ^ text.charCodeAt(i), 0x01000193 + 2 * lane);
    }
  }
  return lanes.map((value) => (value >>> 0).toString(16).padStart(8, '0')).join('');
}

export function renderTopologicalOrder<T>(
  nodes: readonly T[],
  dependencies: ReadonlyMap<T, ReadonlySet<T>>,
  key: (node: T) => string,
): T[] | null {
  const pending = new Map(nodes.map((node) => [node, dependencies.get(node)?.size ?? 0]));
  const children = new Map<T, T[]>();
  for (const node of nodes) {
    for (const parent of dependencies.get(node) ?? []) {
      if (!pending.has(parent)) return null;
      const list = children.get(parent) ?? [];
      list.push(node);
      children.set(parent, list);
    }
  }
  const ready = nodes.filter((node) => pending.get(node) === 0);
  // A quotient's structural key is constant during this order. Sorting the ready
  // frontier must not rebuild the same group signature for every comparison.
  const keys = new Map<T, string>();
  const orderKey = (node: T) => {
    let found = keys.get(node);
    if (found === undefined) keys.set(node, (found = key(node)));
    return found;
  };
  const result: T[] = [];
  while (ready.length) {
    ready.sort((a, b) => compare(orderKey(a), orderKey(b)));
    const node = ready.shift()!;
    result.push(node);
    for (const child of children.get(node) ?? []) {
      const count = pending.get(child)! - 1;
      pending.set(child, count);
      if (count === 0) ready.push(child);
    }
  }
  return result.length === nodes.length ? result : null;
}

type Group = readonly string[];
function quotient<A extends RenderApplication>(
  graph: RenderGraph<A>,
  groups: readonly Group[],
  priority?: (applications: readonly A[]) => number,
) {
  const owner = new Map(groups.flatMap((group, index) => group.map((id) => [id, index] as const)));
  const dependencies = new Map(groups.map((_, index) => [index, new Set<number>()]));
  for (const [id, parents] of graph.dependencies) {
    for (const parent of parents) {
      if (owner.get(parent) !== owner.get(id)) dependencies.get(owner.get(id)!)!.add(owner.get(parent)!);
    }
  }
  const ranks = groups.map((group) => {
    const rank = priority?.(group.map((id) => graph.applications.get(id)!)) ?? 0;
    requireRender(Number.isSafeInteger(rank) && rank >= 0, 'invalid ready-block priority');
    return rank;
  });
  const key = (index: number) => {
    return `${String(ranks[index]).padStart(16, '0')}:${groups[index]
      .map((id) => graph.signatures.get(id)!)
      .sort(compare)
      .join(':')}`;
  };
  const order = renderTopologicalOrder(
    groups.map((_, i) => i),
    dependencies,
    key,
  );
  return { owner, dependencies, order };
}

/**
 * Whether the quotient has a topological order. `quotient` also keys and sorts the ready frontier to print that order;
 * a merge only asks whether one exists, which a plain Kahn pass answers in time linear in the dependencies.
 */
function acyclicQuotient<A extends RenderApplication>(graph: RenderGraph<A>, groups: readonly Group[]): boolean {
  const owner = new Map(groups.flatMap((group, index) => group.map((id) => [id, index] as const)));
  const parents = groups.map(() => new Set<number>());
  const children = groups.map(() => [] as number[]);
  for (const [id, ids] of graph.dependencies) {
    for (const parent of ids) {
      const from = owner.get(parent)!,
        to = owner.get(id)!;
      if (from !== to && !parents[to].has(from)) {
        parents[to].add(from);
        children[from].push(to);
      }
    }
  }
  const pending = parents.map((set) => set.size);
  const ready = pending.flatMap((count, index) => (count === 0 ? [index] : []));
  let done = 0;
  for (let at = 0; at < ready.length; at++) {
    done++;
    for (const child of children[ready[at]]) if (--pending[child] === 0) ready.push(child);
  }
  return done === groups.length;
}

/** Partition a checked method graph; no source admission, theorem checking or cost calculation. */
export function buildGraphRenderPlan<A extends RenderApplication>(
  graph: RenderGraph<A>,
  options: GraphRenderOptions<A>,
): GraphRenderPlan<A> {
  const { cost } = graph;
  const { anchors } = options;
  let groups: Group[] = graph.order.map((id) => [id]);
  const merge = (ids: readonly string[]): boolean => {
    const selected = new Set(ids);
    const chosen = groups.filter((group) => group.some((id) => selected.has(id)));
    const merged = chosen.flat();
    if (merged.filter((id) => anchors.has(id)).length > 1) return false;
    if (merged.flatMap((id) => graph.applications.get(id)!.introduces).length > 1) return false;
    const candidate = [...groups.filter((group) => !chosen.includes(group)), merged];
    if (!acyclicQuotient(graph, candidate)) return false;
    groups = candidate;
    return true;
  };
  for (const requested of options.requestedGroups ?? []) {
    requireRender(requested.length > 0 && requested.every((id) => graph.applications.has(id)), 'unknown requested group');
    requireRender(merge(requested), 'requested group violates the acyclic quotient or introduction boundary');
  }
  const ancestors = new Map<string, Set<string>>();
  for (const id of graph.order) {
    const reached = new Set<string>();
    for (const parent of graph.dependencies.get(id)!) {
      reached.add(parent);
      for (const earlier of ancestors.get(parent)!) reached.add(earlier);
    }
    ancestors.set(id, reached);
  }
  // A complete semantic partition owns its boundaries before incidental inline
  // attachment. Coverage, acyclic quotient and construction limits still apply.
  const semantic = options.policy?.partition?.();
  if (semantic) {
    const seen = new Set<string>();
    requireRender(typeof options.policy!.id === 'string' && options.policy!.id.trim().length > 0, 'empty render policy identity');
    requireRender(Array.isArray(semantic) && semantic.length > 0, 'empty semantic partition');
    for (const group of semantic) {
      requireRender(Array.isArray(group) && group.length > 0, 'empty semantic group');
      for (const id of group) {
        requireRender(graph.applications.has(id) && !seen.has(id), 'semantic partition imports or repeats an application');
        seen.add(id);
      }
    }
    requireRender(seen.size === graph.order.length, 'semantic partition omits applications');
    const owner = new Map(semantic.flatMap((group, i) => group.map((id: string) => [id, i] as const)));
    for (const requested of options.requestedGroups ?? [])
      requireRender(
        requested.every((id) => owner.get(id) === owner.get(requested[0])),
        'semantic partition splits a requested group',
      );
    groups = semantic.map((group) => [...group]);
  } else {
    // A method may reserve an inline application for its consumer instead of the latest anchor.
    for (const id of graph.order) {
      if (anchors.has(id) || options.inlineToAncestor?.(graph.applications.get(id)!) === false) continue;
      const prior = graph.order.filter((parent) => anchors.has(parent) && ancestors.get(id)!.has(parent)).reverse();
      if (prior.length) merge([id, prior[0]]);
    }
    // Unanchored givens/chains go to their first legal consumer, preserving shared provenance once.
    for (const id of [...graph.order].reverse()) {
      const group = groups.find((candidate) => candidate.includes(id))!;
      if (group.some((member) => anchors.has(member))) continue;
      const tried = new Set<Group>();
      for (const child of graph.order) {
        if (group.includes(child) || ![...graph.dependencies.get(child)!].some((parent) => group.includes(parent))) continue;
        const consumer = groups.find((candidate) => candidate.includes(child))!;
        if (tried.has(consumer)) continue;
        tried.add(consumer);
        if (merge([...group, child])) break;
      }
    }
  }
  const groupedMembers = new Set<string>(semantic ? groups.flat() : []);
  const assemble = (partition: readonly Group[]): GraphRenderPlan<A> => {
    const result = quotient(graph, partition, options.policy?.priority);
    requireRender(result.order, 'cyclic block dependencies');
    const ids = partition.map(
      (group) => `proof-${renderFingerprint(stableKey(group.map((id) => graph.signatures.get(id)!).sort(compare)))}`,
    );
    requireRender(new Set(ids).size === ids.length, 'duplicate semantic block ID');
    const blocks = result.order.map((index) => {
      const members = new Set(partition[index]);
      const applications = graph.order.filter((id) => members.has(id)).map((id) => graph.applications.get(id)!);
      const introduced = applications.flatMap((app) => app.introduces);
      const grouped = applications.some((app) => groupedMembers.has(app.id));
      graph.checkIntroductions(
        applications.map((app) => app.id),
        grouped,
      );
      return Object.freeze({
        id: ids[index],
        applications: Object.freeze(applications),
        dependsOn: Object.freeze([...result.dependencies.get(index)!].map((parent) => ids[parent]).sort(compare)),
        ...(introduced.length === 1
          ? { defines: introduced[0] }
          : introduced.length > 1
            ? { definedPoints: Object.freeze(introduced) }
            : {}),
        ...(grouped ? { grouped: true as const } : {}),
      });
    });
    return Object.freeze({ blocks: Object.freeze(blocks), cost });
  };
  let initial = assemble(groups);
  if (semantic) return initial;
  const policy = options.policy;
  if (!policy) return initial;
  requireRender(typeof policy.id === 'string' && policy.id.trim().length > 0, 'empty render policy identity');
  if (policy.group) {
    const proposed = policy.group(initial.blocks);
    requireRender(Array.isArray(proposed) && proposed.length > 0 && proposed.length <= initial.blocks.length, 'invalid grouping size');
    const blockFor = new Map(initial.blocks.flatMap((block) => block.applications.map((app) => [app.id, block] as const)));
    const seen = new Set<string>();
    const merged: Group[] = [];
    for (const group of proposed) {
      requireRender(Array.isArray(group) && group.length > 0 && group.length <= graph.order.length, 'empty or oversized grouping');
      const selected = new Set(group);
      const absorbed = new Set<GraphRenderBlock<A>>();
      for (const id of group) {
        const block = blockFor.get(id);
        requireRender(block && !seen.has(id), 'group imports or repeats an application');
        requireRender(
          block.applications.every((app) => selected.has(app.id)),
          'group partially absorbs an existing block',
        );
        absorbed.add(block);
        seen.add(id);
      }
      if (absorbed.size > 1) group.forEach((id) => groupedMembers.add(id));
      merged.push([...group]);
    }
    requireRender(seen.size === graph.order.length, 'group omits applications');
    // Assemble validates the acyclic quotient and reorders both blocks and their applications.
    initial = assemble(merged);
  }
  const refined: Group[] = [];
  for (const block of initial.blocks) {
    const proposed = policy.split(block);
    requireRender(Array.isArray(proposed) && proposed.length > 0 && proposed.length <= block.applications.length, 'invalid partition size');
    const available = new Set(block.applications.map((app) => app.id));
    const seen = new Set<string>();
    for (const group of proposed) {
      requireRender(Array.isArray(group) && group.length > 0 && group.length <= available.size, 'empty or oversized partition group');
      for (const id of group) {
        requireRender(available.has(id) && !seen.has(id), 'partition imports or repeats an application');
        seen.add(id);
      }
      if (!block.grouped) requireRender(group.filter((id) => anchors.has(id)).length <= 1, 'partition crosses a step anchor boundary');
      graph.checkIntroductions(
        graph.order.filter((id) => group.includes(id)),
        !!block.grouped,
      );
      refined.push([...group]);
    }
    requireRender(seen.size === available.size, 'partition omits applications');
  }
  // Refinement is final: re-running the inline pass would erase its readability boundaries.
  // Even a partition of one acyclic block can contract a nonconvex path into a cycle.
  return assemble(refined);
}

export function validateGraphRenderPlan<A extends RenderApplication>(graph: RenderGraph<A>, plan: GraphRenderPlan<A>): void {
  requireRender(plan.cost === graph.cost, 'plan cost mismatch');
  const blockIds = new Set<string>();
  const seenApps = new Set<string>();
  const owner = new Map<string, string>();
  for (const block of plan.blocks) {
    requireRender(block.id.length > 0 && !blockIds.has(block.id), 'duplicate or empty block ID');
    requireRender(block.applications.length > 0, 'empty block');
    requireRender(block.grouped === undefined || block.grouped === true, 'invalid grouping marker');
    requireRender(
      new Set(block.dependsOn).size === block.dependsOn.length && block.dependsOn.every((id) => blockIds.has(id)),
      'dangling, self or later block dependency',
    );
    const introduces = block.applications.flatMap((app) => app.introduces);
    graph.checkIntroductions(
      block.applications.map((app) => app.id),
      !!block.grouped,
    );
    requireRender(
      introduces.length > 1
        ? block.grouped && block.defines === undefined && stableKey(block.definedPoints) === stableKey(introduces)
        : block.definedPoints === undefined && block.defines === introduces[0],
      'invalid block introduction',
    );
    for (const app of block.applications) {
      requireRender(graph.applications.get(app.id) === app && !seenApps.has(app.id), 'foreign or repeated application');
      for (const dependency of graph.dependencies.get(app.id)!) {
        requireRender(seenApps.has(dependency), 'application used before its introduction or premise');
        const parent = owner.get(dependency)!;
        requireRender(parent === block.id || block.dependsOn.includes(parent), 'missing block dependency');
      }
      seenApps.add(app.id);
      owner.set(app.id, block.id);
    }
    const actual = new Set(
      block.applications.flatMap((app) => [...graph.dependencies.get(app.id)!].map((id) => owner.get(id)!)).filter((id) => id !== block.id),
    );
    requireRender(
      block.dependsOn.every((id) => actual.has(id)),
      'unjustified block dependency',
    );
    blockIds.add(block.id);
  }
  requireRender(seenApps.size === graph.applications.size, 'plan omits applications');
}

/** One validated alias snapshot serves both label allocation and definition display. */
function allocateRenderState<A extends RenderApplication>(
  graph: Pick<RenderGraph<A>, 'applications' | 'introductions' | 'order'>,
  scene: RenderScene,
  fixedNames: Readonly<Record<string, string>> = {},
): { readonly names: Readonly<Record<string, string>>; readonly pointAliases: ReadonlySet<string> } {
  const names: Record<string, string> = Object.create(null);
  const reserved = new Set(scene.reservedNames.map(plainName));
  for (const [id, point] of Object.entries(scene.points)) {
    if (point.name !== undefined) reserved.add(plainName(point.name));
    if (point.origin === 'given') {
      requireRender(typeof point.name === 'string' && point.name.trim(), 'given point has no authored name');
      names[id] = point.name;
    }
  }
  const pointAliases = new Set<string>(),
    aliasTargets = new Set<string>();
  for (const alias of scene.pointAliases ?? []) {
    const point = scene.points[alias.point],
      target = scene.points[alias.target];
    requireRender(point?.origin === 'auxiliary' && target?.origin === 'given', 'point alias requires an auxiliary and authored target');
    requireRender(
      graph.introductions.get(alias.point) === alias.owner && graph.applications.get(alias.owner)?.introduces.includes(alias.point),
      'point alias lacks its introduction owner',
    );
    requireRender(vEq(scene.positions[alias.point], scene.positions[alias.target]), 'point alias contradicts authored position');
    requireRender(!pointAliases.has(alias.point) && !aliasTargets.has(alias.target), 'duplicate point alias');
    requireRender(
      Object.entries(scene.points)
        .filter(([id, p]) => id !== alias.point && p.name !== undefined && plainName(p.name) === plainName(target.name!))
        .every(([id]) => id === alias.target),
      'point alias has a conflicting authored name',
    );
    pointAliases.add(alias.point);
    aliasTargets.add(alias.target);
    names[alias.point] = target.name!;
  }
  const pins = new Map(Object.entries(scene.namePins?.points ?? {})),
    pinnedLabels = new Map<string, string>();
  for (const [id, name] of pins) {
    requireRender(!!id && typeof name === 'string' && !!name.trim(), 'invalid pinned point name');
    const label = plainName(name);
    requireRender(!pinnedLabels.has(label), 'pinned point names identify different points');
    pinnedLabels.set(label, id);
    const record = scene.points[id];
    requireRender(record?.name === undefined || name === record.name, 'pinned name rewrites authored point');
    requireRender(!pointAliases.has(id) || name === names[id], 'pinned name rewrites an authored alias');
    requireRender(
      Object.entries(scene.points).every(([other, point]) => other === id || point.name === undefined || plainName(point.name) !== label),
      'pinned point name conflicts with authored point',
    );
    requireRender(!reserved.has(label) || record?.name === name || pointAliases.has(id), 'pinned point name is already reserved');
  }
  const worksheetLabels = new Set<string>();
  for (const name of scene.namePins?.reserved ?? []) {
    requireRender(typeof name === 'string' && !!name.trim(), 'invalid reserved worksheet name');
    const label = plainName(name);
    worksheetLabels.add(label);
    reserved.add(label);
  }
  for (const label of pinnedLabels.keys()) reserved.add(label);
  const selectedFixed: Record<string, string> = { ...fixedNames };
  // Unperformed method lettering may yield to an announced point, but authored
  // labels and checked point aliases retain their ordinary conflict checks.
  for (const [id, name] of Object.entries(selectedFixed)) {
    if (
      scene.points[id]?.origin === 'auxiliary' &&
      !pointAliases.has(id) &&
      (pins.has(id) ||
        worksheetLabels.has(plainName(name)) ||
        (pinnedLabels.has(plainName(name)) && pinnedLabels.get(plainName(name)) !== id))
    )
      delete selectedFixed[id];
  }
  for (const [id, name] of pins) if (scene.points[id]) selectedFixed[id] = name;
  // A method may bind a constructed corner to the common section lettering. This
  // changes presentation only: source names and the checked proof remain untouched.
  const fixedLabels = new Set<string>();
  for (const [id, name] of Object.entries(selectedFixed)) {
    const record = scene.points[id];
    requireRender(record && typeof name === 'string' && !!name.trim(), 'invalid fixed point name');
    requireRender(record.origin !== 'given' || name === record.name, 'fixed name rewrites authored point');
    const label = plainName(name);
    requireRender(!fixedLabels.has(label), 'duplicate fixed point name');
    fixedLabels.add(label);
    requireRender(!pointAliases.has(id) || name === names[id], 'fixed name rewrites an authored alias');
    requireRender(
      record.origin === 'given' || pointAliases.has(id) || pins.get(id) === name || !reserved.has(label),
      'fixed point name is already reserved',
    );
    reserved.add(label);
    names[id] = name;
  }
  // Labels follow application identities, not presentation boundaries or block ordering.
  for (const appId of graph.order) {
    const defined = graph.applications.get(appId)!.introduces[0];
    if (defined === undefined || names[defined] !== undefined) continue;
    const record = scene.points[defined];
    const base = plainName(record.preferredName?.trim() || 'P');
    let chosen = base;
    let index = 1;
    while (reserved.has(chosen)) chosen = `${base}${index++}`;
    reserved.add(chosen);
    names[defined] = chosen;
  }
  return { names: Object.freeze(names), pointAliases };
}

/** Allocate semantic labels once, independently of display packing. This grants no proof authority. */
export function allocateRenderNames<A extends RenderApplication>(
  graph: Pick<RenderGraph<A>, 'applications' | 'introductions' | 'order'>,
  scene: RenderScene,
  fixedNames: Readonly<Record<string, string>> = {},
): Readonly<Record<string, string>> {
  return allocateRenderState(graph, scene, fixedNames).names;
}

/** One emission boundary for method-owned templates; never repairs mathematical evidence. */
export function renderGraphProof<A extends RenderApplication>(
  graph: RenderGraph<A>,
  scene: RenderScene,
  plan: GraphRenderPlan<A>,
  template: GraphBlockTemplate<A>,
  fixedNames: Readonly<Record<string, string>> = {},
): GraphRenderedProof {
  validateGraphRenderPlan(graph, plan);
  const { names, pointAliases } = allocateRenderState(graph, scene, fixedNames);
  const points = new Map<string, Pt>();
  for (const [id, position] of Object.entries(scene.positions)) {
    if (names[id] !== undefined) points.set(id, Object.freeze({ id, name: names[id], position }));
  }
  const seen = new Set(Object.keys(scene.points).filter((id) => scene.points[id].origin === 'given'));
  const definedIn = new Map<string, string>();
  const ancestry = new Map<string, Set<string>>();
  const steps: SolutionStep[] = [];
  const diagnostics: Record<string, readonly string[]> = Object.create(null);
  for (const block of plan.blocks) {
    const parents = new Set(block.dependsOn);
    for (const id of block.dependsOn) for (const parent of ancestry.get(id)!) parents.add(parent);
    ancestry.set(block.id, parents);
    if (!block.grouped && block.defines !== undefined) {
      seen.add(block.defines);
      definedIn.set(block.defines, block.id);
    }
    const accessed = new Set<string>();
    const point = (id: string): Pt => {
      const result = points.get(id);
      requireRender(result && seen.has(id), 'template uses an unknown or later point');
      accessed.add(id);
      return result;
    };
    let visited = 0;
    let active: string | undefined;
    const fragments = new Map<string, Set<string>>();
    const makeContext = (read: (id: string) => Pt): GraphNamingContext => ({
      planeRef: (id) => {
        const record = scene.planes[id];
        requireRender(record, 'template uses an unknown plane');
        const ref = record.ref;
        ref.refs.forEach(read);
        return ref;
      },
      forApplication: (id) => {
        requireRender(block.grouped && block.applications[visited]?.id === id, 'fragment must visit the next application exactly once');
        const app = block.applications[visited++];
        active = id;
        const accesses = new Set<string>();
        fragments.set(id, accesses);
        for (const introduced of app.introduces) {
          requireRender(
            scene.points[introduced].parents.every((parent) => seen.has(parent)),
            'fragment introduction before its parents',
          );
          seen.add(introduced);
          definedIn.set(introduced, block.id);
        }
        return makeContext((pointId) => {
          requireRender(active === id, 'fragment context used after a later application');
          const owner = graph.introductions.get(pointId);
          requireRender(!owner || owner === id || graph.ancestry.get(id)!.has(owner), 'fragment point lacks introduction ancestry');
          accesses.add(pointId);
          return point(pointId);
        });
      },
      names: new Proxy(names, {
        get: (target, key, receiver) =>
          typeof key === 'string' && Object.hasOwn(target, key) ? read(key).name : Reflect.get(target, key, receiver),
      }),
      point: read,
      plane: (id) => {
        const plane = scene.planes[id];
        requireRender(plane?.through, 'template requires a through-points plane');
        return plane.through.map(read);
      },
    });
    const context = makeContext((id) => {
      requireRender(!block.grouped || visited === block.applications.length, 'grouped fragments require an application context');
      return point(id);
    });
    const text = template(block, context);
    if (block.grouped) {
      requireRender(visited === block.applications.length, 'group omits application fragments');
      for (const app of block.applications)
        requireRender(
          app.introduces.every((id) => fragments.get(app.id)!.has(id)),
          'fragment omits its own introduction',
        );
    }
    active = undefined;
    requireRender(
      text.title.trim() && (text.lines.length || text.note?.trim()) && text.lines.every((line) => line.trim()),
      'empty title or explanation',
    );
    requireRender(
      text.note.trim() && fitsNote(text.note),
      `empty or over-budget mathematical note (${text.note.length} characters, ${text.title})`,
    );
    requireRender(text.cues.length > 0, 'empty mathematical cues');
    const uses = new Set(text.uses);
    requireRender(
      [...accessed].every((id) => uses.has(id)),
      'template omits a point from uses',
    );
    for (const id of uses) {
      point(id);
      const source = definedIn.get(id);
      requireRender(!source || source === block.id || parents.has(source), 'point use lacks an introduction dependency');
    }
    requireRender(
      block.applications.flatMap((app) => app.introduces).every((id) => uses.has(id)),
      'template omits its introduced point',
    );
    // Point labels are assertions about semantic objects, even when two objects coincide.
    for (const cue of text.cues) {
      if (cue.kind !== 'point' || cue.label === undefined) continue;
      requireRender(
        [...uses].some((id) => displayName(names[id]) === displayName(cue.label!) && vEq(points.get(id)!.position, cue.at)),
        'point cue contradicts semantic naming or position',
      );
    }
    const cues = [...text.cues];
    for (const id of uses) {
      if (scene.points[id].origin !== 'auxiliary') continue;
      const label = displayName(names[id]);
      if (!cues.some((cue) => cue.kind === 'point' && cue.label !== undefined && displayName(cue.label) === label)) {
        cues.push({ kind: 'point', at: points.get(id)!.position, label, color: 'aux' });
      }
    }
    steps.push({
      id: block.id,
      title: text.title,
      lines: [...text.lines],
      note: text.note,
      cues,
      dependsOn: [...block.dependsOn],
      ...(block.defines === undefined || pointAliases.has(block.defines) ? {} : { defines: displayName(names[block.defines]) }),
      ...(block.definedPoints?.some((id) => !pointAliases.has(id))
        ? { definedPoints: block.definedPoints.filter((id) => !pointAliases.has(id)).map((id) => displayName(names[id])) }
        : {}),
    });
    diagnostics[block.id] = Object.freeze(block.applications.map((app) => app.id));
  }
  return {
    steps,
    names,
    diagnostics: Object.freeze(diagnostics),
    ...(scene.pointAliases?.length ? { pointAliases: Object.freeze(scene.pointAliases.map((alias) => Object.freeze({ ...alias }))) } : {}),
  };
}
