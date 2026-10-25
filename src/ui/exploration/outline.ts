/** Reading the value-free goal tree of a view: where a goal sits, how far the proof has come, which perform event is which step. */
import type { ExplorationGoal, ExplorationLanguage, ExplorationOutlineNode, ExplorationView } from '../../solve/exploration/types';

type Node<L extends ExplorationLanguage> = ExplorationOutlineNode<L>;

export function outlineNode<L extends ExplorationLanguage>(view: ExplorationView<L>, goal: ExplorationGoal | string): Node<L> | undefined {
  const id = typeof goal === 'string' ? goal : goal.id;
  return view.outline?.nodes.find((node) => node.goal.id === id);
}

/** The goals from the question down to `goal`, both included: the first path found, since a shared goal serves several. */
export function outlinePath<L extends ExplorationLanguage>(view: ExplorationView<L>, goal: ExplorationGoal | string): readonly Node<L>[] {
  const outline = view.outline;
  if (!outline) return [];
  const id = typeof goal === 'string' ? goal : goal.id;
  const byId = new Map(outline.nodes.map((node) => [node.goal.id, node]));
  const walk = (node: Node<L>, seen: ReadonlySet<string>): readonly Node<L>[] | undefined => {
    if (node.goal.id === id) return [node];
    for (const child of node.children) {
      const next = byId.get(child.id);
      if (!next || seen.has(child.id)) continue;
      const found = walk(next, new Set([...seen, child.id]));
      if (found) return [node, ...found];
    }
    return undefined;
  };
  const root = byId.get(outline.root.id);
  return (root && walk(root, new Set([root.goal.id]))) || [];
}

/** The goal that `goal` serves on the first path to it. */
export function outlineParent<L extends ExplorationLanguage>(
  view: ExplorationView<L>,
  goal: ExplorationGoal | string,
): Node<L> | undefined {
  return outlinePath(view, goal).at(-2);
}

/** How far the proof has come: goals proved of all the goals to prove, and the choices between ways still ahead. */
export function outlineProgress<L extends ExplorationLanguage>(view: ExplorationView<L>): { proved: number; total: number; forks: number } {
  const nodes = (view.outline?.nodes ?? []).filter((node) => node.status !== 'given');
  return {
    proved: nodes.filter((node) => node.status === 'proved').length,
    total: nodes.length,
    forks: nodes.filter((node) => node.status === 'choose-method' && (node.ways ?? 0) >= 2).length,
  };
}

/** The number a performed event has in the written solution, from 1, or undefined for an event that is no step. */
export function stepNumber<L extends ExplorationLanguage>(view: ExplorationView<L>, historyIndex: number): number | undefined {
  if (view.history[historyIndex]?.kind !== 'perform') return undefined;
  return view.history.slice(0, historyIndex + 1).filter((event) => event.kind === 'perform').length;
}
