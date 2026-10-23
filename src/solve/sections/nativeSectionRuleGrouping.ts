/** Bounded presentation grouping; literal fragments and checked proof work are never rewritten. */
import { renderTopologicalOrder } from '../claim/renderGraph';
import type { RenderGraph } from '../claim/renderGraphTypes';
import { fitsNote } from '../types';
import type { NativeSectionRuleFragment } from './nativeSectionRuleRender';

interface NativeSectionRuleGroup {
  readonly fragmentIds: readonly string[];
  readonly owners: readonly string[];
  readonly reasons: readonly { readonly owner: string; readonly note: string }[];
  readonly title: string;
  readonly note: string;
}
export interface NativeSectionRuleGrouping {
  readonly groups: readonly NativeSectionRuleGroup[];
  readonly byFragment: ReadonlyMap<string, NativeSectionRuleGroup>;
  /** Ready-block priority for renderGraph; a partition's array order does not schedule its blocks. */
  readonly rankByFragment: ReadonlyMap<string, number>;
}

const METRIC = new Set([
  'metric.pythagoras',
  'metric.pythagoras-leg',
  'metric.congruent-right-triangles',
  'metric.equal-segment',
  'area.right-triangle',
  'area.heron',
  'section.area-rectangle',
]);
const CHAINS: Readonly<Record<string, readonly string[]>> = {
  'section.native-face': ['incidence.line-in-plane', 'incidence.noncollinear-plane'],
  'section.plane-definition': ['incidence.line-in-plane', 'section.direction-contained', 'section.parallel-membership'],
  'incidence.definition': ['incidence.line-in-plane'],
  'incidence.line-in-plane': ['perpendicular.plane-direction', 'section.direction-contained'],
  'section.direction-contained': ['section.parallel-membership'],
  'position.native-outside': ['incidence.noncollinear-plane'],
  'section.parallelogram': ['section.shape'],
};
const physicalRows = (line: string) => (line.match(/\\\\/g)?.length ?? 0) + 1;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
function requireGrouping(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error('Native section grouping: ' + message);
}

/**
 * Join only an actual prerequisite chain or dimensions for one actual metric consumer.
 * The independent artifact reader still authenticates every owner, row, reason and consumed role.
 */
export function groupNativeSectionRuleFragments(
  graph: RenderGraph<NativeSectionRuleFragment>,
  ownerRules: ReadonlyMap<string, string>,
  checkpoint: () => void = () => {},
): NativeSectionRuleGrouping {
  requireGrouping(graph.order.length > 0 && new Set(graph.order).size === graph.order.length, 'empty or repeated graph order');
  requireGrouping(graph.order.length === graph.applications.size, 'graph order omits fragments');
  for (const id of graph.order) {
    const node = graph.applications.get(id);
    requireGrouping(node && node.id === id && graph.signatures.has(id) && graph.dependencies.has(id), 'incomplete fragment graph');
    requireGrouping(ownerRules.has(node.owner), 'missing original rule owner');
    requireGrouping(node.lines.length > 0 && node.note.length > 0 && fitsNote(node.note), 'empty or oversized fragment text');
    requireGrouping(node.lines.reduce((sum, line) => sum + physicalRows(line), 0) <= 9, 'oversized fragment rows');
  }
  requireGrouping(
    renderTopologicalOrder(graph.order, graph.dependencies, (id) => graph.signatures.get(id)!),
    'cyclic or foreign fragment dependency',
  );
  const order = graph.order;
  const position = new Map(order.map((id, at) => [id, at]));
  for (const id of order)
    requireGrouping(
      [...graph.dependencies.get(id)!].every((parent) => position.get(parent)! < position.get(id)!),
      'a fragment precedes its prerequisite',
    );
  const key = (ids: readonly string[]) => JSON.stringify(ids.map((id) => graph.signatures.get(id)!).sort(compare));
  const ordered = (ids: readonly string[]) => [...ids].sort((a, b) => position.get(a)! - position.get(b)!);
  const describe = (ids: readonly string[]): NativeSectionRuleGroup => {
    const fragmentIds = ordered(ids),
      nodes = fragmentIds.map((id) => graph.applications.get(id)!);
    const reasons: { owner: string; note: string }[] = [];
    for (const node of nodes)
      if (!reasons.some((reason) => reason.owner === node.owner && reason.note === node.note))
        reasons.push({ owner: node.owner, note: node.note });
    const notes = [...new Set(reasons.map((reason) => reason.note))];
    return {
      fragmentIds,
      owners: [...new Set(nodes.map((node) => node.owner))],
      reasons,
      title: nodes[nodes.length - 1].title,
      note: notes.map((note, at) => (at + 1 < notes.length && !/[.!?…]$/.test(note) ? note + '.' : note)).join(' '),
    };
  };
  const fits = (ids: readonly string[]) => {
    const group = describe(ids);
    return (
      group.owners.length <= 3 &&
      fitsNote(group.note) &&
      ids.reduce((sum, id) => sum + graph.applications.get(id)!.lines.reduce((n, line) => n + physicalRows(line), 0), 0) <= 9
    );
  };
  const fragmentsByOwner = new Map<string, string[]>();
  for (const id of order) {
    const owner = graph.applications.get(id)!.owner;
    const ids = fragmentsByOwner.get(owner) ?? [];
    ids.push(id);
    fragmentsByOwner.set(owner, ids);
  }
  const groups = new Map<number, string[]>();
  for (const ids of fragmentsByOwner.values()) {
    let chunk: string[] = [];
    for (const id of ids) {
      checkpoint();
      // A changed reason may mark an original source declaration before its derived completion.
      if (
        chunk.length &&
        (graph.applications.get(chunk[chunk.length - 1])!.note !== graph.applications.get(id)!.note || !fits([...chunk, id]))
      ) {
        groups.set(groups.size, chunk);
        chunk = [];
      }
      chunk.push(id);
    }
    if (chunk.length) groups.set(groups.size, chunk);
  }
  const quotient = (candidate: ReadonlyMap<number, readonly string[]>) => {
    const owner = new Map([...candidate].flatMap(([group, ids]) => ids.map((id) => [id, group] as const)));
    const dependencies = new Map([...candidate.keys()].map((id) => [id, new Set<number>()]));
    for (const id of order)
      for (const parent of graph.dependencies.get(id)!) {
        const from = owner.get(parent)!,
          to = owner.get(id)!;
        if (from !== to) dependencies.get(to)!.add(from);
      }
    return { owner, dependencies };
  };
  const merge = (target: number, source: number): boolean => {
    checkpoint();
    const ids = ordered([...groups.get(target)!, ...groups.get(source)!]);
    if (!fits(ids)) return false;
    const candidate = new Map(groups);
    candidate.set(target, ids);
    candidate.delete(source);
    const { dependencies } = quotient(candidate);
    if (!renderTopologicalOrder([...candidate.keys()], dependencies, (id) => key(candidate.get(id)!))) return false;
    groups.set(target, ids);
    groups.delete(source);
    return true;
  };
  const chain = (parent: NativeSectionRuleFragment, child: NativeSectionRuleFragment) => {
    const from = ownerRules.get(parent.owner)!,
      to = ownerRules.get(child.owner)!;
    return parent.owner !== child.owner && (CHAINS[from]?.includes(to) || (from === 'source.admit' && METRIC.has(to)));
  };
  // Work backwards from conclusions, so a small lemma belongs with the argument it serves.
  const initial = [...groups.keys()].sort((a, b) => {
    const last = (id: number) => Math.max(...groups.get(id)!.map((fragment) => position.get(fragment)!));
    return last(b) - last(a);
  });
  for (const target of initial) {
    if (!groups.has(target)) continue;
    let changed = true;
    while (changed) {
      changed = false;
      const { owner } = quotient(groups);
      const candidates = new Set<number>();
      for (const id of groups.get(target)!)
        for (const parent of graph.dependencies.get(id)!)
          if (owner.get(parent) !== target && chain(graph.applications.get(parent)!, graph.applications.get(id)!))
            candidates.add(owner.get(parent)!);
      for (const source of [...candidates].sort((a, b) => compare(key(groups.get(a)!), key(groups.get(b)!)))) {
        if (merge(target, source)) {
          changed = true;
          break;
        }
      }
    }
  }
  // Two source transfers can form one leg-preparation step only for a shared concrete computation.
  for (const ids of fragmentsByOwner.values()) {
    const consumer = graph.applications.get(ids[0])!.owner;
    if (!METRIC.has(ownerRules.get(consumer)!)) continue;
    const { owner } = quotient(groups);
    const sourceOwners = new Set(
      ids
        .flatMap((id) => [...graph.dependencies.get(id)!])
        .map((id) => graph.applications.get(id)!.owner)
        .filter((owner) => ownerRules.get(owner) === 'source.admit'),
    );
    const candidates = new Set<number>();
    for (const id of ids)
      for (const parent of graph.dependencies.get(id)!) {
        const group = owner.get(parent)!;
        if (groups.get(group)!.every((member) => sourceOwners.has(graph.applications.get(member)!.owner))) candidates.add(group);
      }
    const sorted = [...candidates].sort((a, b) => compare(key(groups.get(a)!), key(groups.get(b)!)));
    let target = sorted[0];
    for (const source of sorted.slice(1)) {
      if (!merge(target, source)) target = source;
    }
  }
  const { dependencies } = quotient(groups);
  const pending = new Set(groups.keys()),
    completed = new Set<number>(),
    started = new Set<string>();
  const remaining = new Map<string, number>();
  for (const ids of groups.values()) for (const owner of describe(ids).owners) remaining.set(owner, (remaining.get(owner) ?? 0) + 1);
  const result: NativeSectionRuleGroup[] = [];
  while (pending.size) {
    checkpoint();
    const ready = [...pending].filter((id) => [...dependencies.get(id)!].every((parent) => completed.has(parent)));
    requireGrouping(ready.length, 'cyclic grouping quotient');
    const continuing = (id: number) => describe(groups.get(id)!).owners.some((owner) => started.has(owner));
    ready.sort((a, b) => Number(continuing(b)) - Number(continuing(a)) || compare(key(groups.get(a)!), key(groups.get(b)!)));
    const next = ready[0],
      group = describe(groups.get(next)!);
    result.push(group);
    for (const owner of group.owners) {
      remaining.set(owner, remaining.get(owner)! - 1);
      if (remaining.get(owner)) started.add(owner);
      else started.delete(owner);
    }
    pending.delete(next);
    completed.add(next);
  }
  return {
    groups: result,
    byFragment: new Map(result.flatMap((group) => group.fragmentIds.map((id) => [id, group] as const))),
    rankByFragment: new Map(result.flatMap((group, at) => group.fragmentIds.map((id) => [id, at] as const))),
  };
}
