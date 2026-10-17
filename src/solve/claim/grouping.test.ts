import { describe, expect, it } from 'vitest';
import { application, fixed, q, ref } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { buildRenderPlan, renderProof } from './render';
import { resolvePoint, claimPoints } from './truth';
import { PILOT_PROOF_CONTEXT } from './policy';
import { semanticPlaneCue } from './planeCue';
import { stepDefinedLabels, solutionPointLabels } from '../solutionLabels';
import type { Application, BlockTemplate, ProofSnapshot, RenderPolicy, ReplayedProof, RuleRegistry } from './types';

function fixture(reverse = false) {
  const records = {
    A: { ...fixed(0, 0, 0), name: 'A' },
    B: { ...fixed(2, 0, 0), name: 'B' },
    C: { ...fixed(2, 2, 0), name: 'C' },
    D: { ...fixed(0, 2, 0), name: 'D' },
    E: { ...fixed(0, 0, 2), name: 'E' },
  };
  const snapshot = freezeSnapshot({
    points: {
      ...(reverse ? Object.fromEntries(Object.entries(records).reverse()) : records),
      M: { origin: 'auxiliary', preferredName: 'M', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
      N: {
        origin: 'auxiliary',
        preferredName: 'N',
        definition: { kind: 'parallel-intersection', through: 'M', direction: ['A', 'C'], carrier: ['B', 'C'] },
      },
    },
    planes: {
      base: { triple: ['A', 'B', 'C'] },
      relative: { definition: { form: 'parallel-plane', point: 'E', reference: ['A', 'B', 'C'] } },
    },
    sources: {},
    reservedNames: ['M'],
    section: {
      kind: 'section',
      plane: 'base',
      goalCorners: [
        { point: 'M', edge: ['A', 'B'] },
        { point: 'N', edge: ['B', 'C'] },
      ],
    },
  });
  const m = application(
    snapshot,
    { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' },
    [],
    [{ kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') }],
    ['M'],
  );
  const n = application(
    snapshot,
    { kind: 'construction.parallel-intersection', point: 'N', through: 'M', direction: ['A', 'C'], carrier: ['B', 'C'], plane: 'base' },
    [ref(m)],
    [{ kind: 'on-line', point: 'N', line: ['B', 'C'] }],
    ['N'],
  );
  const goal = application(
    snapshot,
    { kind: 'section.noncollinear-area', triangle: ['A', 'M', 'N'] },
    [ref(n), ref(m)],
    [{ kind: 'noncollinear', triangle: ['A', 'M', 'N'] }],
  );
  const apps = [m, n, goal];
  const rules: RuleRegistry = apps.map((app) => ({
    id: app.rule,
    revision: 1,
    family: 'planimetry',
    chapter: 'planimetry',
    cost: 1,
    print: app === goal ? 'inline' : 'step',
    *propose() {},
    check: () => null,
  }));
  const proof: ReplayedProof = {
    context: PILOT_PROOF_CONTEXT,
    snapshot: snapshot.id,
    root: ref(goal),
    applications: reverse ? [...apps].reverse() : apps,
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    cost: 7,
  };
  return { snapshot, proof, rules, m, n, goal };
}
const merge: RenderPolicy = {
  id: 'fixture.checked-corner-chain',
  group: (blocks) => [blocks.flatMap((block) => block.applications.map((app) => app.id))],
  split: (block) => [block.applications.map((app) => app.id)],
};
function text(snapshot: ProofSnapshot): BlockTemplate {
  return (block, naming) => {
    const uses = new Set<string>();
    for (const app of block.applications) {
      const fragment = block.grouped ? naming.forApplication(app.id) : naming;
      for (const id of [...app.outputs.flatMap((claim) => claimPoints(snapshot, claim)), ...app.introduces]) {
        fragment.point(id);
        uses.add(id);
      }
    }
    const cue = naming.point('A');
    uses.add('A');
    return {
      title: 'Construct the section corners',
      lines: ['AM=MB', 'MN\\parallel AC'],
      note: 'Construct each corner from its established carrier and preceding corner.',
      uses: [...uses],
      cues: [{ kind: 'point', at: cue.position, label: cue.name, color: 'aux' }],
    };
  };
}
describe('checked semantic block grouping', () => {
  it('groups a dependent corner chain without changing cost, names or provenance', () => {
    let labels: Readonly<Record<string, string>> | undefined;
    for (const reverse of [false, true]) {
      const f = fixture(reverse),
        before = buildRenderPlan(f.snapshot, f.proof, f.rules),
        plan = buildRenderPlan(f.snapshot, f.proof, f.rules, { policy: merge });
      expect(before.blocks).toHaveLength(2);
      expect(plan.blocks).toHaveLength(1);
      expect(plan.cost).toBe(before.cost);
      expect(plan.blocks[0]).toMatchObject({ grouped: true, definedPoints: ['M', 'N'] });
      expect(plan.blocks[0].defines).toBeUndefined();
      const printed = renderProof(f.snapshot, f.proof, plan, text(f.snapshot));
      expect(stepDefinedLabels(printed.steps[0])).toEqual(['M₁', 'N']);
      expect(printed.steps[0].cues.filter((c) => c.kind === 'point').map((c) => c.label)).toEqual(expect.arrayContaining(['M₁', 'N']));
      expect(printed.diagnostics[plan.blocks[0].id]).toHaveLength(3);
      if (labels) expect(printed.names).toEqual(labels);
      labels = printed.names;
    }
  });
  it('rejects skipped, reordered, repeated, stale and forward-reading fragment contexts', () => {
    const f = fixture(),
      plan = buildRenderPlan(f.snapshot, f.proof, f.rules, { policy: merge });
    const bad: BlockTemplate[] = [
      (b, n) => {
        n.forApplication(b.applications[1].id);
        return text(f.snapshot)(b, n);
      },
      (b, n) => {
        n.forApplication(b.applications[0].id).point('N');
        return text(f.snapshot)(b, n);
      },
      (b, n) => {
        const old = n.forApplication(b.applications[0].id);
        n.forApplication(b.applications[1].id);
        old.point('M');
        return text(f.snapshot)(b, n);
      },
      (b, n) => {
        n.forApplication(b.applications[0].id);
        n.forApplication(b.applications[0].id);
        return text(f.snapshot)(b, n);
      },
      (_b, _n) => ({ title: 'Incomplete', lines: ['x=1'], note: 'Omitted fragments.', uses: [], cues: [] }),
    ];
    for (const template of bad) expect(() => renderProof(f.snapshot, f.proof, plan, template)).toThrow();
    expect(() =>
      renderProof(f.snapshot, f.proof, plan, (b, n) => {
        n.names.N;
        return text(f.snapshot)(b, n);
      }),
    ).toThrow('application context');
  });
  it('rejects omitted, repeated, foreign and partially absorbed applications', () => {
    const f = fixture();
    const invalid: RenderPolicy['group'][] = [
      (blocks) => [blocks[0].applications.map((app) => app.id)],
      (blocks) => [blocks.flatMap((b) => b.applications.map((app) => app.id)).concat(blocks[0].applications[0].id)],
      (blocks) => [blocks.flatMap((b) => b.applications.map((app) => app.id)).concat('foreign')],
      () => [[f.m.id, f.n.id], [f.goal.id]],
    ];
    for (const group of invalid) expect(() => buildRenderPlan(f.snapshot, f.proof, f.rules, { policy: { ...merge, group } })).toThrow();
  });
  it('rejects cyclic contraction and preserves the group marker through refinement', () => {
    const f = fixture();
    const rules = f.rules.map((rule) => ({ ...rule, print: 'step' as const }));
    expect(() =>
      buildRenderPlan(f.snapshot, f.proof, rules, { policy: { ...merge, group: () => [[f.m.id, f.goal.id], [f.n.id]] } }),
    ).toThrow('cyclic block');
    const split = buildRenderPlan(f.snapshot, f.proof, f.rules, {
      policy: { ...merge, split: (b) => b.applications.map((app) => [app.id]) },
    });
    expect(split.blocks.every((b) => b.grouped)).toBe(true);
    expect(split.blocks).toHaveLength(3);
    expect(split.cost).toBe(7);
    expect(renderProof(f.snapshot, f.proof, split, text(f.snapshot)).steps).toHaveLength(3);
  });
  it('rejects unrelated ordinary introductions and nonsection multi-introduction grouping', () => {
    const f = fixture();
    const snapshot = freezeSnapshot({ ...f.snapshot, section: { ...f.snapshot.section!, goalCorners: [] } });
    const rebase = (app: Application): Application => ({ ...app, snapshot: snapshot.id });
    const proof = { ...f.proof, snapshot: snapshot.id, applications: f.proof.applications.map(rebase) };
    expect(() => buildRenderPlan(snapshot, proof, f.rules, { policy: merge })).toThrow('projection feet');
    const nonsection = freezeSnapshot({ ...snapshot, section: undefined });
    const nonsectionProof = {
      ...proof,
      snapshot: nonsection.id,
      applications: proof.applications.map((app) => ({ ...app, snapshot: nonsection.id })),
    };
    expect(() => buildRenderPlan(nonsection, nonsectionProof, f.rules, { policy: merge })).toThrow(
      'multi-introduction grouping requires a section policy',
    );
  });
  it('permits only the bounded two-foot ordinary group and rejects four corner introductions', () => {
    const f = fixture();
    const snapshot = freezeSnapshot({
      ...f.snapshot,
      points: {
        ...f.snapshot.points,
        H: { origin: 'auxiliary', preferredName: 'H', definition: { kind: 'foot-line', point: 'E', line: ['A', 'B'] } },
        J: { origin: 'auxiliary', preferredName: 'J', definition: { kind: 'foot-line', point: 'C', line: ['A', 'B'] } },
      },
      section: { ...f.snapshot.section!, goalCorners: [] },
    });
    const h = application(
      snapshot,
      { kind: 'construction.foot-line', point: 'E', line: ['A', 'B'], foot: 'H' },
      [],
      [{ kind: 'foot-line', point: 'E', line: ['A', 'B'], foot: 'H' }],
      ['H'],
    );
    const j = application(
      snapshot,
      { kind: 'construction.foot-line', point: 'C', line: ['A', 'B'], foot: 'J' },
      [],
      [{ kind: 'foot-line', point: 'C', line: ['A', 'B'], foot: 'J' }],
      ['J'],
    );
    const goal = application(
      snapshot,
      { kind: 'metric.pythagoras', at: 'H', a: 'J', b: 'E' },
      [ref(h), ref(j)],
      [{ kind: 'length-sq', segment: ['H', 'J'], value: q('4') }],
    );
    const rules: RuleRegistry = [h, goal].map((app) => ({
      id: app.rule,
      revision: 1,
      cost: 1,
      family: 'construction',
      chapter: 'foundations',
      print: app === goal ? 'inline' : 'step',
      *propose() {},
      check: () => null,
    }));
    const proof = {
      ...f.proof,
      snapshot: snapshot.id,
      applications: [h, j, goal],
      root: ref(goal),
      points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    };
    const plan = buildRenderPlan(snapshot, proof, rules, { policy: merge });
    expect(plan.blocks[0].definedPoints).toHaveLength(2);
    expect(plan.cost).toBe(7);
    expect(renderProof(snapshot, proof, plan, text(snapshot)).steps[0].definedPoints).toHaveLength(2);

    const four = freezeSnapshot({
      ...f.snapshot,
      points: {
        ...f.snapshot.points,
        P: {
          origin: 'auxiliary',
          preferredName: 'P',
          definition: { kind: 'parallel-intersection', through: 'N', direction: ['B', 'D'], carrier: ['C', 'D'] },
        },
        Q: {
          origin: 'auxiliary',
          preferredName: 'Q',
          definition: { kind: 'parallel-intersection', through: 'P', direction: ['A', 'C'], carrier: ['D', 'A'] },
        },
      },
      section: {
        ...f.snapshot.section!,
        goalCorners: [...f.snapshot.section!.goalCorners, { point: 'P', edge: ['C', 'D'] }, { point: 'Q', edge: ['D', 'A'] }],
      },
    });
    const a = application(four, f.m.binding, [], f.m.outputs, ['M']);
    const b = application(four, f.n.binding, [ref(a)], f.n.outputs, ['N']);
    const c = application(
      four,
      { kind: 'construction.parallel-intersection', point: 'P', through: 'N', direction: ['B', 'D'], carrier: ['C', 'D'], plane: 'base' },
      [ref(b)],
      [{ kind: 'on-line', point: 'P', line: ['C', 'D'] }],
      ['P'],
    );
    const d = application(
      four,
      { kind: 'construction.parallel-intersection', point: 'Q', through: 'P', direction: ['A', 'C'], carrier: ['D', 'A'], plane: 'base' },
      [ref(c)],
      [{ kind: 'on-line', point: 'Q', line: ['D', 'A'] }],
      ['Q'],
    );
    const cornerProof = {
      ...f.proof,
      snapshot: four.id,
      applications: [a, b, c, d],
      root: ref(d),
      cost: 12,
      points: Object.fromEntries(Object.keys(four.points).map((id) => [id, resolvePoint(four, id)!])),
    };
    expect(() => buildRenderPlan(four, cornerProof, f.rules, { policy: merge })).toThrow('three introductions');
  });

  it('permits nonsection zero-introduction grouping while requiring every application visit', () => {
    const original = fixture();
    const snapshot = freezeSnapshot({ ...original.snapshot, section: undefined });
    const f = { ...original, snapshot, proof: { ...original.proof, snapshot: snapshot.id } };
    const a = application(
      f.snapshot,
      { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'D' },
      [],
      [{ kind: 'length-sq', segment: ['B', 'D'], value: q('8') }],
    );
    const b = application(
      f.snapshot,
      { kind: 'section.noncollinear-area', triangle: ['A', 'B', 'D'] },
      [ref(a)],
      [{ kind: 'noncollinear', triangle: ['A', 'B', 'D'] }],
    );
    const apps = [a, b],
      rules: RuleRegistry = apps.map((app) => ({
        id: app.rule,
        revision: 1,
        cost: 1,
        family: 'planimetry',
        chapter: 'planimetry',
        print: 'step',
        *propose() {},
        check: () => null,
      }));
    const proof = { ...f.proof, root: ref(b), applications: apps, cost: 2 };
    const plan = buildRenderPlan(f.snapshot, proof, rules, { policy: merge });
    expect(plan.blocks[0].grouped).toBe(true);
    expect(plan.cost).toBe(2);
    expect(renderProof(f.snapshot, proof, plan, text(f.snapshot)).steps).toHaveLength(1);
    expect(() =>
      renderProof(f.snapshot, proof, plan, () => ({ title: 'Missing', lines: ['x'], note: 'Missing fragments.', uses: [], cues: [] })),
    ).toThrow('omits application');
  });
  it('permits nonsection single-introduction grouping with its introduction and cost retained', () => {
    const f = fixture();
    const snapshot = freezeSnapshot({ ...f.snapshot, section: undefined });
    const m = { ...f.m, snapshot: snapshot.id };
    const goal = application(
      snapshot,
      { kind: 'section.noncollinear-area', triangle: ['A', 'M', 'D'] },
      [ref(m)],
      [{ kind: 'noncollinear', triangle: ['A', 'M', 'D'] }],
    );
    const proof = { ...f.proof, snapshot: snapshot.id, applications: [m, goal], root: ref(goal), cost: 4 };
    const rules = f.rules.map((rule) => ({ ...rule, print: 'step' as const }));
    const plan = buildRenderPlan(snapshot, proof, rules, { policy: merge });
    expect(plan.blocks).toHaveLength(1);
    expect(plan.blocks[0]).toMatchObject({ grouped: true, defines: 'M' });
    expect(plan.cost).toBe(4);
    const rendered = renderProof(snapshot, proof, plan, text(snapshot));
    expect(stepDefinedLabels(rendered.steps[0])).toEqual(['M₁']);
    expect(rendered.diagnostics[plan.blocks[0].id]).toHaveLength(2);
  });
  it('labels relative carriers without drawing their direction witnesses as an outline', () => {
    const f = fixture(),
      plan = buildRenderPlan(f.snapshot, f.proof, f.rules);
    const rendered = renderProof(f.snapshot, f.proof, plan, (b, n) => {
      const content = text(f.snapshot)(b, n),
        cue = semanticPlaneCue(f.snapshot, n, 'relative');
      return { ...content, uses: [...new Set([...content.uses, 'E', 'A', 'B', 'C'])], cues: [...content.cues, cue] };
    });
    for (const step of rendered.steps)
      expect(step.cues.find((c) => c.kind === 'plane')).toMatchObject({ kind: 'plane', label: '(E ∥ ABC)' });
    expect(rendered.steps.every((step) => step.cues.every((c) => c.kind !== 'plane' || c.outline === undefined))).toBe(true);
    expect(solutionPointLabels({ steps: [...rendered.steps], cues: [], question: 'Fixture', answerTex: '', warnings: [] })).toContain('M1');
  });
});
