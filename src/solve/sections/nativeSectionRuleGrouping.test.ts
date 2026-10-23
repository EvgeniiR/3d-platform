import { describe, expect, it } from 'vitest';
import { buildGraphRenderPlan, validateGraphRenderPlan } from '../claim/renderGraph';
import type { RenderGraph } from '../claim/renderGraphTypes';
import { NOTE_BUDGET } from '../types';
import { groupNativeSectionRuleFragments } from './nativeSectionRuleGrouping';
import type { NativeSectionRuleFragment } from './nativeSectionRuleRender';

interface Argument {
  readonly owner: string;
  readonly rule: string;
  readonly after?: readonly string[];
  readonly rows: number;
  readonly notes?: readonly string[];
}
function fixture(arguments_: readonly Argument[], rename = (id: string) => id) {
  const applications = new Map<string, NativeSectionRuleFragment>(),
    dependencies = new Map<string, Set<string>>(),
    signatures = new Map<string, string>(),
    completion = new Map<string, string>(),
    rules = new Map<string, string>();
  const order: string[] = [];
  for (const arg of arguments_) {
    rules.set(rename(arg.owner), arg.rule);
    let previous: string | undefined;
    for (let row = 0; row < arg.rows; row++) {
      const semantic = arg.owner + ':' + String(row).padStart(3, '0'),
        id = rename(semantic);
      applications.set(id, {
        id,
        owner: rename(arg.owner),
        introduces: [],
        role: 'row-' + row,
        lines: [arg.owner + '=' + row],
        title: arg.owner,
        note: arg.notes?.[row] ?? arg.rule,
        points: [],
        witnesses: { points: [] },
      });
      dependencies.set(id, new Set(previous ? [previous] : (arg.after ?? []).map((owner) => completion.get(owner)!)));
      signatures.set(id, semantic);
      order.push(id);
      previous = id;
    }
    completion.set(arg.owner, previous!);
  }
  const graph: RenderGraph<NativeSectionRuleFragment> = {
    applications,
    dependencies,
    signatures,
    order,
    introductions: new Map(),
    ancestry: new Map(),
    cost: 37,
    checkIntroductions() {},
  };
  return { graph, rules, dependencies };
}
function plan(input: ReturnType<typeof fixture>) {
  const grouping = groupNativeSectionRuleFragments(input.graph, input.rules);
  const result = buildGraphRenderPlan(input.graph, {
    anchors: new Set(input.graph.order),
    policy: {
      id: 'native-section-semantic-grouping-v1',
      partition: () => grouping.groups.map((group) => group.fragmentIds),
      priority: (nodes) => grouping.rankByFragment.get(nodes[0].id)!,
      split: (block) => [block.applications.map((node) => node.id)],
    },
  });
  validateGraphRenderPlan(input.graph, result);
  expect(result.cost).toBe(input.graph.cost);
  expect(result.blocks.flatMap((block) => block.applications)).toHaveLength(input.graph.order.length);
  expect(new Set(grouping.groups.flatMap((group) => group.fragmentIds))).toEqual(new Set(input.graph.order));
  for (const block of result.blocks) {
    const group = grouping.byFragment.get(block.applications[0].id)!;
    expect(block.applications.every((node) => grouping.byFragment.get(node.id) === group)).toBe(true);
    expect(block.applications.map((node) => node.id)).toEqual(group.fragmentIds);
    expect(group.note.length).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(group.owners.length).toBeLessThanOrEqual(3);
    expect(block.applications.reduce((sum, node) => sum + node.lines.length, 0)).toBeLessThanOrEqual(9);
    for (const node of block.applications) {
      expect(node).toBe(input.graph.applications.get(node.id));
      expect(group.note).toContain(node.note);
      expect(group.reasons).toContainEqual({ owner: node.owner, note: node.note });
    }
  }
  return { grouping, result };
}

describe('semantic grouping of native school arguments', () => {
  it('joins a face, its line and the perpendicular conclusion with every reason intact', () => {
    const input = fixture([
      { owner: 'face', rule: 'section.native-face', rows: 2 },
      { owner: 'line', rule: 'incidence.line-in-plane', after: ['face'], rows: 3 },
      { owner: 'perpendicular', rule: 'perpendicular.plane-direction', after: ['line'], rows: 3 },
    ]);
    const { grouping } = plan(input);
    expect(grouping.groups).toHaveLength(1);
    expect(grouping.groups[0].owners).toEqual(['face', 'line', 'perpendicular']);
    expect(grouping.groups[0].title).toBe('perpendicular');
    expect(grouping.groups[0].note).toBe('section.native-face. incidence.line-in-plane. perpendicular.plane-direction');
  });

  it('keeps unrelated and unsupported arguments separate even when their text agrees', () => {
    for (const after of [[], ['first']]) {
      const { grouping } = plan(
        fixture([
          { owner: 'first', rule: 'unknown.future-rule', rows: 1, notes: ['Same reason'] },
          { owner: 'second', rule: 'unknown.future-rule', rows: 1, notes: ['Same reason'], after },
        ]),
      );
      expect(grouping.groups).toHaveLength(2);
    }
    const { grouping } = plan(
      fixture([
        { owner: 'face', rule: 'section.native-face', rows: 2 },
        { owner: 'unrelated-line', rule: 'incidence.line-in-plane', rows: 3 },
      ]),
    );
    expect(grouping.groups).toHaveLength(2);
  });

  it('keeps the original Given declaration before its derived source completion', () => {
    for (const withConsumer of [false, true]) {
      const input = fixture([
        { owner: 'edge', rule: 'source.admit', rows: 3, notes: ['Given', 'Opposite edges are equal.', 'Opposite edges are equal.'] },
        ...(withConsumer ? [{ owner: 'calculation', rule: 'metric.pythagoras', after: ['edge'], rows: 2 }] : []),
      ]);
      const { grouping } = plan(input);
      expect(grouping.groups).toHaveLength(2);
      expect(grouping.groups[0].fragmentIds).toEqual(['edge:000']);
      expect(grouping.groups[0].note).toBe('Given');
      expect(grouping.groups[1].fragmentIds.slice(0, 2)).toEqual(['edge:001', 'edge:002']);
      expect(grouping.groups[1].note).toContain('Opposite edges are equal.');
      expect(grouping.groups[1].note).not.toContain('Given');
      if (withConsumer) expect(grouping.groups[1].owners).toEqual(['edge', 'calculation']);
      expect(input.graph.applications.get('edge:000')!.note).toBe('Given');
      expect(input.graph.applications.get('edge:001')!.note).toBe('Opposite edges are equal.');
    }
  });

  it('still groups a complete direct given with its actual metric consumer', () => {
    const { grouping } = plan(
      fixture([
        { owner: 'given', rule: 'source.admit', rows: 2, notes: ['Given', 'Given'] },
        { owner: 'calculation', rule: 'metric.pythagoras', after: ['given'], rows: 3, notes: Array(3).fill('Apply the theorem.') },
      ]),
    );
    expect(grouping.groups).toHaveLength(1);
    expect(grouping.groups[0].owners).toEqual(['given', 'calculation']);
    expect(grouping.groups[0].note).toContain('Given. Apply the theorem.');
  });

  it('prepares sibling source lengths only for their same actual metric consumer', () => {
    for (const shared of [false, true]) {
      const input = fixture([
        { owner: 'first-length', rule: 'source.admit', rows: 3 },
        { owner: 'second-length', rule: 'source.admit', rows: 3 },
        { owner: 'calculation', rule: 'metric.pythagoras', after: shared ? ['first-length', 'second-length'] : ['first-length'], rows: 7 },
      ]);
      const { grouping } = plan(input);
      expect(grouping.byFragment.get('first-length:000') === grouping.byFragment.get('second-length:000')).toBe(shared);
    }
  });

  it('does not transitively pool source preparations for different computations', () => {
    const { grouping } = plan(
      fixture([
        { owner: 'a', rule: 'source.admit', rows: 2 },
        { owner: 'b', rule: 'source.admit', rows: 2 },
        { owner: 'c', rule: 'source.admit', rows: 2 },
        { owner: 'first-computation', rule: 'metric.pythagoras', rows: 8, after: ['a', 'b'] },
        { owner: 'second-computation', rule: 'metric.pythagoras', rows: 8, after: ['b', 'c'] },
      ]),
    );
    const sources = grouping.groups.filter((group) => group.owners.every((owner) => ['a', 'b', 'c'].includes(owner)));
    expect(sources.some((group) => group.owners.length === 3)).toBe(false);
    expect(sources.map((group) => group.owners.length).sort()).toEqual([1, 2]);
  });

  it('does not merge a genuine dependency edge when its quotient would be cyclic', () => {
    const input = fixture([
      { owner: 'face', rule: 'section.native-face', rows: 2 },
      { owner: 'intervening', rule: 'unknown.future-rule', after: ['face'], rows: 1 },
      { owner: 'line', rule: 'incidence.line-in-plane', after: ['face', 'intervening'], rows: 3 },
    ]);
    const { grouping } = plan(input);
    expect(grouping.groups).toHaveLength(3);
  });

  it('finishes a split boundary before scheduling newly ready unrelated work', () => {
    const input = fixture([
      { owner: 'z-boundary', rule: 'section.boundary', rows: 10 },
      { owner: 'a-independent', rule: 'metric.pythagoras', rows: 7 },
    ]);
    // The independent argument becomes ready after the first boundary chunk, but is not its conclusion.
    input.dependencies.get('a-independent:000')!.add('z-boundary:008');
    const { grouping, result } = plan(input);
    expect(grouping.groups.map((group) => group.owners)).toEqual([['z-boundary'], ['z-boundary'], ['a-independent']]);
    expect(result.blocks.map((block) => block.applications[0].owner)).toEqual(['z-boundary', 'z-boundary', 'a-independent']);
  });

  it('bounds every chain across row and note lengths while retaining its literal fragments', () => {
    for (let rows = 1; rows <= 10; rows++)
      for (const noteLength of [1, 100, 170, NOTE_BUDGET]) {
        const note = 'r'.repeat(noteLength);
        const input = fixture([
          { owner: 'plane', rule: 'section.plane-definition', rows, notes: Array(rows).fill(note) },
          { owner: 'line', rule: 'incidence.line-in-plane', rows, after: ['plane'], notes: Array(rows).fill('s'.repeat(noteLength)) },
          { owner: 'direction', rule: 'section.direction-contained', rows, after: ['line'], notes: Array(rows).fill(note) },
          { owner: 'membership', rule: 'section.parallel-membership', rows, after: ['direction'], notes: Array(rows).fill(note) },
        ]);
        plan(input);
      }
  });

  it('never combines more than three owners even for a very short incidence chain', () => {
    const { grouping } = plan(
      fixture([
        { owner: 'plane', rule: 'section.plane-definition', rows: 1 },
        { owner: 'line', rule: 'incidence.line-in-plane', rows: 1, after: ['plane'] },
        { owner: 'direction', rule: 'section.direction-contained', rows: 1, after: ['line'] },
        { owner: 'membership', rule: 'section.parallel-membership', rows: 1, after: ['direction'] },
      ]),
    );
    expect(grouping.groups).toHaveLength(2);
  });

  it('keeps block identities and grouping stable under opaque identity and map-order changes', () => {
    const arguments_: Argument[] = [
      { owner: 'face', rule: 'section.native-face', rows: 2 },
      { owner: 'line', rule: 'incidence.line-in-plane', after: ['face'], rows: 3 },
      { owner: 'outside', rule: 'position.native-outside', rows: 1 },
      { owner: 'noncollinear', rule: 'incidence.noncollinear-plane', after: ['outside'], rows: 4 },
    ];
    const original = fixture(arguments_),
      renamed = fixture(arguments_, (id) => 'opaque:' + [...id].reverse().join(''));
    const reordered = {
      ...renamed,
      graph: { ...renamed.graph, applications: new Map([...renamed.graph.applications].reverse()) },
      rules: new Map([...renamed.rules].reverse()),
    };
    const first = plan(original),
      second = plan(reordered);
    expect(first.result.blocks.map((block) => block.id)).toEqual(second.result.blocks.map((block) => block.id));
    expect(first.grouping.groups.map((group) => group.note)).toEqual(second.grouping.groups.map((group) => group.note));
  });

  it('refuses missing owners, foreign dependencies and cycles before emitting a partition', () => {
    const make = () => fixture([{ owner: 'source', rule: 'source.admit', rows: 1 }]);
    const missing = make();
    missing.rules.clear();
    expect(() => groupNativeSectionRuleFragments(missing.graph, missing.rules)).toThrow('missing original rule owner');
    for (const dependency of ['foreign', 'source:000']) {
      const input = make();
      input.dependencies.get('source:000')!.add(dependency);
      expect(() => groupNativeSectionRuleFragments(input.graph, input.rules)).toThrow('cyclic or foreign');
    }
  });
});
