import { beforeAll, describe, expect, it } from 'vitest';
import { radFromInt } from '../../math/rad';
import { additionalClaimDrawingLines } from '../claim/proofQuality';
import { factKey, freezeSnapshot, immutable } from '../claim/identity';
import { sectionRootValueProfileView } from './sectionRootValueProfile';
import { newNativeBoxIncumbentFixture } from './sectionIncumbentEmbedding.testSupport';
import { inspectSectionDrawingCut } from './sectionDrawingCut';
import type { FiniteSupportArenaView } from '../claim/finiteSupportArena';

let fixture: ReturnType<typeof newNativeBoxIncumbentFixture>;
let source: FiniteSupportArenaView;
let roots: number[];
beforeAll(() => {
  fixture = newNativeBoxIncumbentFixture();
  const view = sectionRootValueProfileView(fixture.profile);
  source = view.source;
  roots = view.value.roots.map((root) => root.fact);
});
describe('section mandatory drawing cut diagnostic', () => {
  it('inspects the existing NEW twenty-check fixture without issuing original-scope authority', () => {
    expect(fixture.checks).toBe(20);
    const cut = inspectSectionDrawingCut(source, roots);
    expect(cut.status, 'reason' in cut ? cut.reason : cut.status).toBe('inspected');
    if (cut.status !== 'inspected') return;
    expect(cut.rows).toHaveLength(1);
    expect(cut.rows[0].additionalLines).toBe(1);
    expect(Object.isFrozen(cut.rows[0])).toBe(true);
    expect(cut).not.toHaveProperty('bound');
    expect(cut).not.toHaveProperty('minimum');
  });
  it('uses actual given carriers and refuses when an authored body diagonal is given', () => {
    const root = source.facts[roots[0]];
    const triangle = { kind: 'noncollinear' as const, triangle: ['A', 'C', 'C1'] as const };
    expect(additionalClaimDrawingLines(source.snapshot, root, triangle)).toBe(1);
    const snapshot = freezeSnapshot({
      ...source.snapshot,
      sources: {
        ...source.snapshot.sources,
        diagnostic: {
          claim: { kind: 'length-sq' as const, segment: ['A', 'C1'] as const, value: radFromInt(50) },
          origin: { kind: 'template' as const, clause: 'diagnostic' },
        },
      },
    });
    expect(additionalClaimDrawingLines(snapshot, root, triangle)).toBe(0);
    expect(inspectSectionDrawingCut({ ...source, snapshot }, roots)).toMatchObject({
      status: 'unsupported',
      reason: 'Mandatory triangle has no additional drawing line',
    });
  });
  it('counts the target as given and does not turn a plane triple into given lines', () => {
    const root = source.facts[roots[0]];
    const triangle = { kind: 'noncollinear' as const, triangle: ['A', 'C', 'C1'] as const };
    const directTarget = { kind: 'triangle-area-sq' as const, triangle: triangle.triangle, value: radFromInt(1) };
    expect(additionalClaimDrawingLines(source.snapshot, directTarget, triangle)).toBe(0);
    expect(additionalClaimDrawingLines(source.snapshot, root, triangle)).toBe(1);
  });
  it('rejects incomplete roots and complete producer-list changes', () => {
    expect(inspectSectionDrawingCut(source, []).status).toBe('unsupported');
    expect(inspectSectionDrawingCut(source, [...roots, roots[0]]).status).toBe('unsupported');
    const demands = source.demands.map((d) => (d.fact === roots[0] ? { ...d, producers: [] } : d));
    expect(inspectSectionDrawingCut({ ...source, demands }, roots)).toMatchObject({
      status: 'unsupported',
      reason: 'Incomplete demanded producer list',
    });
  });
  it('audits mandatory boundary and NC premises even on an inactive original edge', () => {
    const boundary = source.sourceEdges.find((e) => e.rule === 'section.boundary')!;
    const nc = boundary.premises.find((fact) => source.facts[fact].kind === 'noncollinear')!;
    const sourceEdges = source.sourceEdges.map((e) => (e === boundary ? { ...e, premises: e.premises.filter((fact) => fact !== nc) } : e));
    expect(inspectSectionDrawingCut({ ...source, sourceEdges, activeEdgeIds: [] }, roots)).toMatchObject({
      status: 'unsupported',
      reason: 'Missing consumed noncollinear obligation',
    });
    const rootEdge = source.sourceEdges.find((e) => e.rule === 'section.area-goal')!;
    const edges = source.sourceEdges.map((e) => (e === rootEdge ? { ...e, premises: [] } : e));
    expect(inspectSectionDrawingCut({ ...source, sourceEdges: edges }, roots)).toMatchObject({
      status: 'unsupported',
      reason: 'Missing direct root boundary',
    });
  });
  it('does not admit a changed raw root alias or rule contract', () => {
    const rootEdge = source.sourceEdges.find((e) => e.rule === 'section.area-goal')!;
    const raw = rootEdge.conclusions[0];
    if (raw.kind !== 'section-area-sq') throw Error('Root fixture');
    expect(factKey(raw)).toBe(factKey(source.facts[roots[0]]));
    const sourceEdges = source.sourceEdges.map((e) =>
      e === rootEdge ? { ...e, conclusions: immutable([{ ...raw, plane: 'foreign-plane' }]) } : e,
    );
    expect(inspectSectionDrawingCut({ ...source, sourceEdges }, roots)).toMatchObject({
      status: 'unsupported',
      reason: 'Raw output/fact mismatch',
    });
    const other = source.sourceEdges.map((e) => (e === rootEdge ? { ...e, binding: { ...rootEdge.binding, plane: 'foreign-plane' } } : e));
    expect(inspectSectionDrawingCut({ ...source, sourceEdges: other }, roots)).toMatchObject({
      status: 'unsupported',
      reason: 'Unknown area-goal contract',
    });
  });
  it('preserves typed tightening cutoffs and refuses limit accessors without calling them', () => {
    expect(inspectSectionDrawingCut(source, roots, { work: 0 }).status).toBe('inconclusive');
    expect(inspectSectionDrawingCut(source, roots, { bytes: 0 }).status).toBe('inconclusive');
    expect(inspectSectionDrawingCut(source, roots, { work: 100_001 }).status).toBe('unsupported');
    let called = 0;
    expect(
      inspectSectionDrawingCut(source, roots, {
        get work() {
          called++;
          return 1;
        },
      }).status,
    ).toBe('unsupported');
    expect(called).toBe(0);
  });
});
