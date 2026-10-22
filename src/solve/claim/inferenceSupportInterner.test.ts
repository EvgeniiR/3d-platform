import { describe, expect, it } from 'vitest';
import { createSupportInterner, supportInterningStats, type SupportInterningLimits } from './inferenceSupportInterner';
import type { InferenceEdge, InferenceSupportRef } from './inferenceExtraction';
import { immutable, isImmutableData } from './identity';

const leaf = (id: number): InferenceEdge => ({ id, premises: [], outputs: [0], estimate: 0 });
const pair: InferenceEdge = { id: 2, premises: [0, 0], outputs: [1, 2], estimate: 0 };
const roomy: SupportInterningLimits = { nodes: 10, premiseLinks: 10, keyBytes: 1000, roots: 10 };
const sourcesShape = (first: InferenceEdge, second: InferenceEdge): string[] =>
  [first, second].map((edge) => JSON.stringify([edge.id, 0, []]));

describe('completed support interning', () => {
  it('shares exact completed dependencies while preserving ordered instances and root output slots', () => {
    const stats = supportInterningStats();
    const interner = createSupportInterner({}, stats, roomy);
    const firstEdge = leaf(0),
      secondEdge = leaf(1);
    const first = interner.intern(firstEdge, []),
      second = interner.intern(secondEdge, []);
    expect(interner.intern(firstEdge, [])).toBe(first);
    const forward = [
      { node: first, output: 0 },
      { node: second, output: 0 },
    ];
    const a = interner.intern(pair, forward);
    const b = interner.intern(pair, [...forward].reverse());
    expect(interner.intern(pair, forward)).toBe(a);
    expect(b).not.toBe(a);
    expect(a.premises.map((ref) => ref.node)).toEqual([first, second]);
    expect(b.premises.map((ref) => ref.node)).toEqual([second, first]);
    expect(interner.seenRoot({ node: a, output: 0 })).toBe(false);
    expect(interner.seenRoot({ node: a, output: 1 })).toBe(false);
    expect(interner.seenRoot({ node: b, output: 0 })).toBe(false);
    expect(interner.seenRoot({ node: a, output: 0 })).toBe(true);
    expect(stats).toMatchObject({
      lookups: 6,
      premiseVisits: 6,
      rootLookups: 4,
      hits: 2,
      duplicateRoots: 1,
      saturated: false,
      retainedNodes: 4,
      retainedPremiseLinks: 4,
      retainedRoots: 3,
    });
    expect(Object.isFrozen(a)).toBe(true);
    expect(Object.isFrozen(a.premises)).toBe(true);
    expect(Object.isFrozen(a.premises[0])).toBe(true);
  });

  it('never identifies divergent template objects by their colliding local numbers', () => {
    const namespace = {};
    const interner = createSupportInterner(namespace, supportInterningStats(), roomy);
    const left = interner.intern(leaf(0), []),
      right = interner.intern(leaf(0), []);
    expect(left.inference).toBe(right.inference);
    expect(left).not.toBe(right);
    const foreign = createSupportInterner({}, supportInterningStats(), roomy).intern(leaf(0), []);
    expect(() =>
      interner.intern(pair, [
        { node: foreign, output: 0 },
        { node: left, output: 0 },
      ]),
    ).toThrow('Foreign inference support');
    expect(() => interner.intern(pair, [])).toThrow('Incomplete inference support');
  });

  it.each(['nodes', 'premiseLinks', 'keyBytes', 'roots'] as const)(
    'keeps the %s cache ceiling without excluding completed candidates',
    (cap) => {
      const limits = { ...roomy, [cap]: 0 };
      const stats = supportInterningStats();
      const interner = createSupportInterner({}, stats, limits);
      const source = leaf(0);
      for (let attempt = 0; attempt < 3; attempt++) {
        const node = interner.intern(source, []);
        const root = interner.intern(pair, [
          { node, output: 0 },
          { node, output: 0 },
        ]);
        expect(root.edge).toBe(pair);
        expect(root.premises).toHaveLength(2);
        expect(interner.seenRoot({ node: root, output: 0 })).toBe(false);
      }
      expect(stats.retainedNodes).toBeLessThanOrEqual(limits.nodes);
      expect(stats.retainedPremiseLinks).toBeLessThanOrEqual(limits.premiseLinks);
      expect(stats.retainedKeyBytes).toBeLessThanOrEqual(limits.keyBytes);
      expect(stats.retainedRoots).toBeLessThanOrEqual(limits.roots);
      expect(stats.bypasses + stats.rootBypasses).toBeGreaterThan(0);
      expect(stats.saturated).toBe(true);
    },
  );

  it('does not retain a parent whose uncached descendants would escape the memory accounting', () => {
    const stats = supportInterningStats();
    const interner = createSupportInterner({}, stats, { ...roomy, nodes: 1 });
    const cached = interner.intern(leaf(0), []),
      uncached = interner.intern(leaf(1), []);
    const root = interner.intern(pair, [
      { node: cached, output: 0 },
      { node: uncached, output: 0 },
    ]);
    expect(interner.seenRoot({ node: root, output: 0 })).toBe(false);
    expect(stats).toMatchObject({ retainedNodes: 1, retainedPremiseLinks: 0, retainedKeyBytes: 0, retainedRoots: 0, bypasses: 2 });
  });

  it.each(['nodes', 'premiseLinks', 'keyBytes', 'roots'] as const)(
    'preserves the complete distinct support and output-slot set after %s saturation',
    (cap) => {
      const stats = supportInterningStats();
      const interner = createSupportInterner({}, stats, { ...roomy, [cap]: 0 });
      const sources = [leaf(0), leaf(1)];
      const shape = (ref: InferenceSupportRef): string => JSON.stringify([ref.node.inference, ref.output, ref.node.premises.map(shape)]);
      const actual = new Set<string>();
      const expected = new Set<string>();
      for (const first of sources)
        for (const second of sources)
          for (const output of [0, 1]) {
            expected.add(JSON.stringify([pair.id, output, sourcesShape(first, second)]));
            for (let repeat = 0; repeat < 2; repeat++) {
              const node = interner.intern(pair, [
                { node: interner.intern(first, []), output: 0 },
                { node: interner.intern(second, []), output: 0 },
              ]);
              const ref = { node, output };
              if (!interner.seenRoot(ref)) actual.add(shape(ref));
            }
          }
      expect(actual).toEqual(expected);
      expect(actual.size).toBe(8);
      expect(stats.saturated).toBe(true);
      expect(stats.retainedNodes).toBeLessThanOrEqual(cap === 'nodes' ? 0 : roomy.nodes);
      expect(stats.retainedPremiseLinks).toBeLessThanOrEqual(cap === 'premiseLinks' ? 0 : roomy.premiseLinks);
      expect(stats.retainedKeyBytes).toBeLessThanOrEqual(cap === 'keyBytes' ? 0 : roomy.keyBytes);
      expect(stats.retainedRoots).toBeLessThanOrEqual(cap === 'roots' ? 0 : roomy.roots);
    },
  );

  it('continues reusing retained nodes and roots after their retention ceilings are reached', () => {
    const stats = supportInterningStats();
    const interner = createSupportInterner({}, stats, { ...roomy, nodes: 2, roots: 1 });
    const source = interner.intern(leaf(0), []);
    const premises = [
      { node: source, output: 0 },
      { node: source, output: 0 },
    ];
    const root = interner.intern(pair, premises);
    expect(interner.seenRoot({ node: root, output: 0 })).toBe(false);
    const uncached = interner.intern(leaf(1), []);
    expect(interner.seenRoot({ node: uncached, output: 0 })).toBe(false);
    expect(interner.intern(pair, premises)).toBe(root);
    expect(interner.seenRoot({ node: root, output: 0 })).toBe(true);
    expect(interner.seenRoot({ node: root, output: 1 })).toBe(false);
    expect(stats).toMatchObject({ saturated: true, retainedNodes: 2, retainedRoots: 1, hits: 1, duplicateRoots: 1 });
  });

  it('validates every premise namespace even when an earlier uncached child bypasses retention', () => {
    const stats = supportInterningStats();
    const interner = createSupportInterner({}, stats, { ...roomy, nodes: 0 });
    const uncached = interner.intern(leaf(0), []);
    const foreign = createSupportInterner({}, supportInterningStats(), roomy).intern(leaf(1), []);
    expect(() =>
      interner.intern(pair, [
        { node: uncached, output: 0 },
        { node: foreign, output: 0 },
      ]),
    ).toThrow('Foreign inference support');
    expect(stats.premiseVisits).toBe(2);
  });

  it('keeps cache identity local to an invocation even when the namespace and template are shared', () => {
    const namespace = {};
    const source = leaf(0);
    const first = createSupportInterner(namespace, supportInterningStats(), roomy);
    const second = createSupportInterner(namespace, supportInterningStats(), roomy);
    const firstNode = first.intern(source, []);
    const secondNode = second.intern(source, []);
    expect(firstNode).not.toBe(secondNode);
    expect(first.seenRoot({ node: firstNode, output: 0 })).toBe(false);
    expect(second.seenRoot({ node: secondNode, output: 0 })).toBe(false);
  });

  it.each([-1, 0.5, Infinity, NaN])('refuses the invalid retention limit %s', (nodes) => {
    expect(() => createSupportInterner({}, supportInterningStats(), { ...roomy, nodes })).toThrow('Invalid support cache limit');
  });

  it('owns completed workspace records without copying their exact template or canonical ancestry', () => {
    const namespace = immutable({});
    const stats = supportInterningStats();
    const interner = createSupportInterner(namespace, stats, { nodes: 200, premiseLinks: 200, keyBytes: 10_000, roots: 10 });
    const source = immutable(leaf(0));
    let node = interner.intern(source, []);
    expect(isImmutableData(node)).toBe(true);
    expect(node.namespace).toBe(namespace);
    expect(node.edge).toBe(source);
    for (let id = 1; id <= 100; id++) {
      const edge = immutable({ id, premises: [id - 1], outputs: [id], estimate: 0 });
      const previous = node;
      node = interner.intern(edge, [{ node: previous, output: 0 }]);
      expect(isImmutableData(node)).toBe(true);
      expect(isImmutableData(node.premises)).toBe(true);
      expect(isImmutableData(node.premises[0])).toBe(true);
      expect(node.namespace).toBe(namespace);
      expect(node.edge).toBe(edge);
      expect(node.premises[0].node).toBe(previous);
      expect(node.premises[0].output).toBe(0);
    }
    expect(stats).toMatchObject({ lookups: 101, premiseVisits: 100, retainedNodes: 101, retainedPremiseLinks: 100 });
  });

  it.each(['namespace', 'template', 'child'] as const)(
    'keeps exact pointers through the shallow-freeze fallback when its %s is unowned',
    (unowned) => {
      const namespace = unowned === 'namespace' ? {} : immutable({});
      const edge = unowned === 'template' ? pair : immutable(pair);
      const source = unowned === 'child' ? leaf(0) : immutable(leaf(0));
      const interner = createSupportInterner(namespace, supportInterningStats(), roomy);
      const child = interner.intern(source, []);
      const node = interner.intern(edge, [
        { node: child, output: 0 },
        { node: child, output: 0 },
      ]);
      expect(isImmutableData(node)).toBe(false);
      expect(Object.isFrozen(node)).toBe(true);
      expect(Object.isFrozen(node.premises[0])).toBe(true);
      expect(node.namespace).toBe(namespace);
      expect(node.edge).toBe(edge);
      expect(node.premises.map((ref) => ref.node)).toEqual([child, child]);
      expect(node.premises[0].node).toBe(child);
      expect(node.premises[1].node).toBe(child);
    },
  );

  it('projects reference and array metadata away before owning a new completed support', () => {
    const namespace = immutable({});
    const interner = createSupportInterner(namespace, supportInterningStats(), roomy);
    const child = interner.intern(immutable(leaf(0)), []);
    const edge = immutable({ id: 1, premises: [0], outputs: [1], estimate: 0 });
    const unrelated = { nested: { payload: new Array(1000).fill('not a premise') }, callback: () => undefined };
    const premises = Object.assign([{ node: child, output: 0, unrelated }], { unrelated });
    const node = interner.intern(edge, premises);
    expect(isImmutableData(node)).toBe(true);
    expect(node.namespace).toBe(namespace);
    expect(node.edge).toBe(edge);
    expect(node.premises[0].node).toBe(child);
    expect(Object.keys(node.premises)).toEqual(['0']);
    expect(Object.keys(node.premises[0]).sort()).toEqual(['node', 'output']);
    expect(interner.intern(edge, [{ node: child, output: 0 }])).toBe(node);
  });
});
