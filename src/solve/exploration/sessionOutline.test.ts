/** The value-free goal tree and the choice metadata the exploration view carries for the card, on real generic sessions. */
import { describe, expect, it } from 'vitest';
import { stableKey } from '../claim/identity';
import { valueFreeKey } from '../claim/valueFree';
import {
  expectOk,
  libraryRequest,
  openSearchedSession,
  openSession,
  walkToCompletion,
  type SchoolView,
} from './schoolProofExploration.testSupport';

const ANGLE = 'prism6-diagonals';
const titles = (view: SchoolView) => view.outline!.nodes.map((node) => `${node.status}:${node.presentation?.title}`);

describe('exploration outline', () => {
  it('lists the committed requirements of the root as its children and follows choose, perform and backtrack', () => {
    const { session, view } = openSearchedSession(libraryRequest(ANGLE));
    const root = view.outline!.nodes[0];
    expect(root.goal).toBe(view.outline!.root);
    expect(root).toMatchObject({ status: 'choose-method', children: [], ways: view.choices.length });
    expect(view.choices.length).toBeGreaterThanOrEqual(2);

    const chosen = expectOk(session.choose(view.state, view.choices[0].ref));
    const requires = view.choices[0].requires.map(stableKey);
    const committed = chosen.outline!.nodes[0];
    expect(committed).toMatchObject({ status: 'waiting-premises', offered: view.choices.length, chosenFrom: view.state });
    // The committed method keeps the title it was chosen under, though it is now alone at its goal.
    expect(committed.method!.title).toBe(view.choices[0].presentation?.title);
    expect(committed.children.map((child) => stableKey(chosen.outline!.nodes.find((node) => node.goal === child)!.quantity))).toEqual(
      requires,
    );
    expect(chosen.outline!.nodes.slice(1).map((node) => node.status)).toEqual(committed.children.map(() => 'choose-method'));
    expect(chosen.outline!.nodes[1].ways).toBe(chosen.choices.length);

    const done = walkToCompletion(session, chosen);
    const nodes = done.outline!.nodes;
    expect(nodes.every((node) => node.status === 'proved' || node.status === 'given')).toBe(true);
    expect(nodes[0]).toMatchObject({
      status: 'proved',
      step: done.history.length - 1,
      offered: view.choices.length,
      chosenFrom: view.state,
    });
    // Every proved goal names the history event that proved it, and the committed ones the state before their choice.
    for (const node of nodes) {
      if (node.status !== 'proved') continue;
      expect(done.history[node.step!].kind).toBe('perform');
      if (node.chosenFrom) expect([view.state, ...done.history.map((event) => event.state)]).toContain(node.chosenFrom);
    }
    // The tree keeps its subtree after the macros that proved it left the pool.
    expect(nodes.length).toBeGreaterThan(committed.children.length);
    expect(new Set(nodes.map((node) => node.goal)).size).toBe(nodes.length);
  }, 120_000);

  it('backtracks from a committed node to a state where the goal still has its ways', () => {
    const { session, view } = openSearchedSession(libraryRequest(ANGLE));
    const before = titles(view);
    let current = expectOk(session.choose(view.state, view.choices[0].ref));
    current = walkToCompletion(session, current);
    const node = current.outline!.nodes[0];
    const back = expectOk(session.backtrack(current.state, node.chosenFrom!));
    expect(back.state).toBe(view.state);
    expect(titles(back)).toEqual(before);
    expect(back.outline!.nodes[0].ways).toBe(node.offered);
    // Another way here: the alternatives of the root are offered again.
    expect(back.choices.map((choice) => choice.way)).toEqual(view.choices.map((choice) => choice.way));
  }, 120_000);

  it('keeps a way id stable across renders, revisions and backtracks, and tells ways apart', () => {
    const { session, view } = openSearchedSession(libraryRequest(ANGLE));
    const ways = view.choices.map((choice) => choice.way);
    expect(new Set(ways).size).toBe(ways.length);
    const again = expectOk(session.view());
    expect(again.revision).toBe(view.revision);
    expect(again.choices.map((choice) => choice.way)).toEqual(ways);
    expect(again.choices[0].ref).not.toBe(undefined);
    const chosen = expectOk(session.choose(view.state, view.choices[1].ref));
    const back = expectOk(session.backtrack(chosen.state, view.state));
    expect(back.revision).toBeGreaterThan(view.revision);
    expect(back.choices.map((choice) => choice.ref.id)).not.toEqual(view.choices.map((choice) => choice.ref.id));
    expect(back.choices.map((choice) => choice.way)).toEqual(ways);
    // The method committed at the root is the same way when it is performed.
    const next = walkToCompletion(
      session,
      expectOk(session.choose(back.state, back.choices[1].ref)),
      () => 0,
      (seen) => {
        for (const choice of seen.choices) expect(typeof choice.way).toBe('string');
      },
    );
    expect(next.status).toBe('complete');
  }, 120_000);

  it('marks a requirement known only once the path has established it', () => {
    const { session, view } = openSession(libraryRequest('cube-line-plane'));
    const seenKinds = new Set<string>(),
      requirementStates = new Map<string, Set<boolean>>();
    walkToCompletion(
      session,
      view,
      () => 0,
      (seen) => {
        for (const choice of seen.choices) {
          expect(choice.requiresKnown).toHaveLength(choice.requires.length);
          const known = new Set(
            [...seen.givens, ...seen.proven].flatMap((fact) => (fact.quantity ? [valueFreeKey(fact.quantity.claim)] : [])),
          );
          for (const [index, requirement] of choice.requires.entries()) {
            const key = valueFreeKey(requirement.claim),
              states = requirementStates.get(key) ?? new Set<boolean>();
            // Values and aliases do not turn an unperformed requirement into a known fact.
            expect(choice.requiresKnown[index], key).toBe(known.has(key));
            states.add(choice.requiresKnown[index]);
            requirementStates.set(key, states);
          }
          const allKnown = choice.requiresKnown.every(Boolean);
          // A performed step needs everything established; a choice of a method may still open sub-goals.
          if (choice.kind === 'perform') expect(allKnown).toBe(true);
          seenKinds.add(`${choice.presentation?.operation}:${choice.kind}:${allKnown ? 'ready' : 'open'}`);
        }
        // A goal that is already known never appears among the goals still open.
        const open = new Set(seen.openGoals.map((goal) => goal.ref));
        for (const node of seen.outline!.nodes)
          if (node.status === 'proved' || node.status === 'given') expect(open.has(node.goal)).toBe(false);
      },
    );
    // This path actually establishes requirements that were initially open; the
    // metadata follows those facts rather than a particular optimizer's choice order.
    expect([...requirementStates.values()].some((states) => states.has(false) && states.has(true))).toBe(true);
    for (const kind of ['construct:perform:ready', 'construct:choose-method:ready', 'establish:choose-method:open'])
      expect(seenKinds.has(kind), kind).toBe(true);
  }, 120_000);
});
