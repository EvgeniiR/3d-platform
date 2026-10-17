import { describe, expect, it } from 'vitest';
import { application, q, ref, world } from '../claim/core.testSupport';
import { renderTopologicalOrder } from '../claim/renderGraph';
import type { RenderBlock, ReplayedProof } from '../claim/types';
import { SKEW_RENDER_POLICY, sharedMidpointRow } from './renderPolicy';

/** Structural presentation fixtures model the quotient boundary, not theorem admission. */
function fixture() {
  const snapshot = world();
  const n = application(
    snapshot,
    { kind: 'construction.midpoint', point: 'N', a: 'C', b: 'D' },
    [],
    [{ kind: 'division', point: 'N', a: 'C', b: 'D', t: q('1/2') }],
    ['N'],
  );
  const m = application(
    snapshot,
    { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' },
    [],
    [{ kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') }],
    ['M'],
  );
  const incidence = application(
    snapshot,
    { kind: 'incidence.definition', point: 'M', carrier: { kind: 'line', line: ['M', 'N'] } },
    [ref(n), ref(m)],
    [{ kind: 'on-line', point: 'M', line: ['M', 'N'] }],
  );
  const median = application(
    snapshot,
    { kind: 'metric.isosceles-altitude', vertex: 'M', a: 'C', b: 'D', midpoint: 'N' },
    [ref(n), ref(incidence)],
    [{ kind: 'length-sq', segment: ['M', 'N'], value: q('1') }],
  );
  const apps = [n, m, incidence, median];
  const blocks: RenderBlock[] = [[n], [m, incidence], [median]].map((applications, i) => ({ id: String(i), applications, dependsOn: [] }));
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    applications: apps,
    root: ref(median),
    points: {},
    cost: 0,
    context: { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false },
  };
  return { blocks, proof, n, m, median };
}
function assertPartition(groups: readonly (readonly string[])[], blocks: readonly RenderBlock[], proof: ReplayedProof) {
  expect(groups.flat().slice().sort()).toEqual(proof.applications.map((a) => a.id).sort());
  const owner = new Map(groups.flatMap((group, i) => group.map((id) => [id, i] as const)));
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  for (const group of groups) expect(group.flatMap((id) => archive.get(id)!.introduces).length).toBeLessThanOrEqual(1);
  for (const block of blocks) expect(new Set(block.applications.map((app) => owner.get(app.id))).size).toBe(1);
  const dependencies = new Map(
    groups.map((group, i) => [
      i,
      new Set(
        group.flatMap((id) =>
          archive
            .get(id)!
            .premises.map((r) => owner.get(r.app)!)
            .filter((j) => j !== i),
        ),
      ),
    ]),
  );
  expect(
    renderTopologicalOrder(
      groups.map((_g, i) => i),
      dependencies,
      String,
    ),
  ).not.toBeNull();
}

describe('skew semantic grouping boundaries', () => {
  it('refuses the nonconvex midpoint contraction and retains a legal single-introduction quotient', () => {
    const f = fixture(),
      original = structuredClone(f);
    const groups = SKEW_RENDER_POLICY.group!(f.blocks, f.proof);
    assertPartition(groups, f.blocks, f.proof);
    expect(groups.find((g) => g.includes(f.n.id))).not.toContain(f.median.id);
    expect(f).toEqual(original);
  });
  it('keeps dependent introductions separate even when every formula would fit one block', () => {
    const f = fixture();
    const groups = SKEW_RENDER_POLICY.group!(f.blocks, f.proof);
    expect(groups.find((g) => g.includes(f.n.id))).not.toContain(f.m.id);
    assertPartition(groups, f.blocks, f.proof);
  });
  it('preserves all applications when the input block order changes', () => {
    const f = fixture();
    const groups = SKEW_RENDER_POLICY.group!([...f.blocks].reverse(), f.proof);
    assertPartition(groups, f.blocks, f.proof);
  });
  it('retries a median union only after a legal union removes the intervening quotient node', () => {
    const f = fixture(),
      snapshot = world();
    const first = application(
      snapshot,
      { kind: 'metric.isosceles-altitude', vertex: 'D', a: 'A', b: 'B', midpoint: 'M' },
      [ref(f.m)],
      [{ kind: 'orthogonal-directions', first: ['D', 'M'], second: ['A', 'B'] }],
    );
    const second = application(
      snapshot,
      { kind: 'metric.isosceles-altitude', vertex: 'C', a: 'A', b: 'B', midpoint: 'M' },
      [ref(f.m)],
      [{ kind: 'orthogonal-directions', first: ['C', 'M'], second: ['A', 'B'] }],
    );
    const criterion = application(
      snapshot,
      { kind: 'perpendicular.two-directions', intersection: 'M', line: ['A', 'B'], plane: 'base', first: ['C', 'M'], second: ['D', 'M'] },
      [ref(first), ref(second)],
      [{ kind: 'line-perp-plane', line: ['A', 'B'], plane: 'base' }],
    );
    const proof = { ...f.proof, applications: [...f.proof.applications.slice(0, 3), first, second, criterion], root: ref(criterion) };
    const blocks = [
      f.blocks[0],
      f.blocks[1],
      { id: 'first', applications: [first, criterion], dependsOn: [] },
      { id: 'second', applications: [second], dependsOn: [] },
    ];
    const groups = SKEW_RENDER_POLICY.group!(blocks, proof);
    assertPartition(groups, blocks, proof);
    expect(groups.find((group) => group.includes(f.m.id))).toEqual(expect.arrayContaining([first.id, second.id, criterion.id]));
    expect(sharedMidpointRow(f.m, [[first, second]])).toBe(true);
    expect(sharedMidpointRow(f.n, [[first, second]])).toBe(false);
  });
});
