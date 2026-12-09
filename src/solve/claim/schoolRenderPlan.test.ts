import { describe, expect, expectTypeOf, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { rat } from '../../math/rational';
import { displayName } from '../../math/format';
import { application, fixed, ref } from './core.testSupport';
import { freezeSnapshot, stableKey } from './identity';
import { applicationCost } from './policy';
import { resolvePoint } from './truth';
import { buildRenderPlan, renderProof } from './render';
import { buildSchoolRenderPlan, renderSchoolProof } from './schoolContinuationRenderer.testSupport';
import { isSchoolContinuationPlan, schoolPlanRootBlock } from './schoolRenderPlan';
import { SOLID_RULES, composeSolidRules } from '../solids/registry';
import { SOLID_MEASURE_RULES } from '../rules/solidMeasures';
import type { BlockTemplate, Claim, RenderPlan, RenderedProof, ReplayedProof, SearchResult } from './types';
import type { SchoolContinuationPlan, SchoolContinuationPolicy, SchoolRenderPlan, SchoolRenderTemplates } from './schoolRenderPlanTypes';

const rules = composeSolidRules(SOLID_RULES, SOLID_MEASURE_RULES);
const context = { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false } as const;
const continuation: SchoolContinuationPolicy = { id: 'isolated-test', select: () => ({ mode: 'canonical' }) };
/** Isolated checked presentation boundary; no search, source admission or geometric theorem assertion. */
function fixture(value = '15+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)') {
  const claim: Claim = { kind: 'polygon-area-sq', cycle: ['A', 'B', 'C'], value: parseExact(value) };
  const snapshot = freezeSnapshot({
    points: { A: { ...fixed(0, 0, 0), name: 'A' }, B: { ...fixed(1, 0, 0), name: 'B' }, C: { ...fixed(0, 1, 0), name: 'C' } },
    planes: {},
    sources: { given: { claim, origin: { kind: 'template', clause: 'isolated-display-fixture' } } },
    reservedNames: [],
  });
  const source = application(snapshot, { kind: 'source.admit', source: 'given' }, [], [claim]);
  const surface = application(
    snapshot,
    { kind: 'solid.surface-sum', vertices: ['A', 'B', 'C'], faces: [['A', 'B', 'C']] },
    [ref(source)],
    [{ kind: 'solid-surface-area', vertices: ['A', 'B', 'C'], terms: [{ coefficient: rat(1), radicand: claim.value }] }],
  );
  const applications = [source, surface];
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context,
    applications,
    root: ref(surface),
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    cost: applications.reduce(
      (sum, app) =>
        sum +
        applicationCost(
          rules.find((rule) => rule.id === app.rule)!,
          app,
          context,
        ),
      0,
    ),
  };
  return { snapshot, proof };
}
const legacy: BlockTemplate = (_block, naming) => {
  const a = naming.point('A');
  return {
    title: 'Area',
    lines: ['S=1'],
    note: 'Isolated template fixture.',
    uses: ['A'],
    cues: [{ kind: 'point', at: a.position, label: displayName(a.name), color: 'aux' }],
  };
};
const templates: SchoolRenderTemplates = {
  legacy,
  continuation: (checked) => (block, naming) => {
    const lines = block.applications.map((node) => {
      if (block.grouped) naming.forApplication(node.id);
      return checked.metadata.get(node.id)!.profile.kind;
    });
    const a = naming.point('A');
    return {
      title: 'Exact continuation',
      lines,
      note: 'Isolated template fixture.',
      uses: ['A'],
      cues: [{ kind: 'point', at: a.position, label: displayName(a.name), color: 'aux' }],
    };
  },
};
function expanded(policy = continuation) {
  const f = fixture();
  const plan = buildSchoolRenderPlan(f.snapshot, f.proof, rules, { schoolPresentation: policy });
  if (!isSchoolContinuationPlan(plan)) throw Error('Expected continuation');
  return { ...f, plan };
}

describe('additive school rendering seam', () => {
  it('preserves legacy overload types and exact legacy planning/rendered output', () => {
    for (const value of ['1', '2+sqrt(3)']) {
      const f = fixture(value);
      const original = buildRenderPlan(f.snapshot, f.proof, rules);
      const plan = buildSchoolRenderPlan(f.snapshot, f.proof, rules);
      expectTypeOf(plan).toEqualTypeOf<RenderPlan>();
      const rendered = renderSchoolProof(f.snapshot, f.proof, rules, plan, templates);
      expectTypeOf(rendered).toEqualTypeOf<RenderedProof>();
      expect(stableKey(plan)).toBe(stableKey(original));
      expect(rendered).toEqual(renderProof(f.snapshot, f.proof, original, legacy));
      expect(schoolPlanRootBlock(plan, f.proof.root).id).toBe(original.blocks.at(-1)!.id);
      const declined = buildSchoolRenderPlan(f.snapshot, f.proof, rules, { schoolPresentation: { id: 'decline', select: () => null } });
      expectTypeOf(declined).toEqualTypeOf<SchoolRenderPlan>();
      expect(stableKey(declined)).toBe(stableKey(original));
    }
    expectTypeOf<Extract<SearchResult, { status: 'proved' }>['renderPlan']>().toEqualTypeOf<RenderPlan>();
    expectTypeOf<Extract<SearchResult<SchoolRenderPlan>, { status: 'proved' }>['renderPlan']>().toEqualTypeOf<SchoolRenderPlan>();
  });

  it('carries actual continuation blocks and selects completed root with original mathematical cost', () => {
    const { snapshot, proof, plan } = expanded();
    expect(plan.blocks.length).toBeGreaterThan(proof.applications.length);
    expect(plan.cost).toBe(proof.cost);
    expect(proof.cost).toBeGreaterThan(0);
    const root = schoolPlanRootBlock(plan, proof.root);
    expect(root.id).toBe(plan.blocks.at(-1)!.id);
    expect(root.applications.map((node) => node.id)).toContain(plan.rootCompletion);
    expect(plan.blocks[0].applications.map((node) => node.id)).not.toContain(plan.rootCompletion);
    const rendered = renderSchoolProof(snapshot, proof, rules, plan, templates);
    expect(rendered.steps).toHaveLength(plan.blocks.length);
    expect('nodeDiagnostics' in rendered).toBe(true);
    expect('diagnostics' in rendered).toBe(false);
  });

  it('uses checked whole-block grouping and final block count without adding cost', () => {
    const { snapshot, proof, plan } = expanded({
      ...continuation,
      group: (blocks) => [
        blocks.slice(0, 2).flatMap((block) => block.applications.map((node) => node.id)),
        ...blocks.slice(2).map((block) => block.applications.map((node) => node.id)),
      ],
    });
    expect(plan.blocks[0].grouped).toBe(true);
    expect(plan.blocks[0].applications).toHaveLength(2);
    expect(plan.cost).toBe(proof.cost);
    expect(renderSchoolProof(snapshot, proof, rules, plan, templates).steps).toHaveLength(plan.blocks.length);
  });

  it('rejects stale root output, wrong completion, and changed cost', () => {
    const { proof, plan } = expanded();
    expect(() => schoolPlanRootBlock(plan, { ...proof.root, output: 1 })).toThrow(/root evidence/);
    expect(() => schoolPlanRootBlock({ ...plan, rootCompletion: plan.blocks[0].applications[0].id }, proof.root)).toThrow(/completion/);
    expect(() => schoolPlanRootBlock({ ...plan, cost: plan.cost + 1 }, proof.root)).toThrow(/cost/);
  });

  it('rechecks full coverage, identity, ancestry and canonical nodes before rendering', () => {
    const { snapshot, proof, plan } = expanded();
    const render = (p: SchoolContinuationPlan) => renderSchoolProof(snapshot, proof, rules, p, templates);
    expect(() => render({ ...plan, blocks: plan.blocks.slice(1) })).toThrow();
    expect(() => render({ ...plan, blocks: [...plan.blocks, plan.blocks[0]] })).toThrow();
    expect(() => render({ ...plan, blocks: [...plan.blocks].reverse() })).toThrow();
    expect(() => render({ ...plan, blocks: plan.blocks.map((block) => ({ ...block, dependsOn: [] })) })).toThrow();
    expect(() =>
      render({
        ...plan,
        blocks: plan.blocks.map((block) => ({ ...block, applications: block.applications.map((node) => ({ ...node })) })),
      }),
    ).toThrow(/foreign continuation/);
    expect(() => render({ ...plan, presentation: { ...plan.presentation, nodes: plan.presentation.nodes.slice(1) } })).toThrow();
    expect(() => renderSchoolProof(snapshot, { ...proof, cost: proof.cost + 1 }, rules, plan, templates)).toThrow();
  });

  it('rejects legacy application grouping IDs on the continuation branch', () => {
    const f = fixture();
    expect(() =>
      buildSchoolRenderPlan(f.snapshot, f.proof, rules, { schoolPresentation: continuation, requestedGroups: [[f.proof.root.app]] }),
    ).toThrow(/application requested groups/);
  });

  it('rejects a continuation template that emits more than nine formula lines', () => {
    const { snapshot, proof, plan } = expanded();
    const overflow: SchoolRenderTemplates = {
      ...templates,
      continuation: (checked) => (block, naming) => ({ ...templates.continuation(checked)(block, naming), lines: Array(10).fill('1=1') }),
    };
    expect(() => renderSchoolProof(snapshot, proof, rules, plan, overflow)).toThrow(/nine formula lines/);
  });
});
