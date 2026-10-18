import { describe, expect, it } from 'vitest';
import { application, fixed, q, ref } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { buildRenderPlan, renderProof } from './render';
import { claimPoints, resolvePoint } from './truth';
import type { Application, BlockTemplate, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from './types';

/** School-renderer topology fixtures; theorem truth is checked by the source solver regressions. */
function fixture() {
  const snapshot = freezeSnapshot({
    points: {
      A: { ...fixed(-2, -2, 0), name: 'A' },
      B: { ...fixed(2, -2, 0), name: 'B' },
      C: { ...fixed(2, 2, 0), name: 'C' },
      D: { ...fixed(-2, 2, 0), name: 'D' },
      O: { origin: 'auxiliary', preferredName: 'O', definition: { kind: 'midpoint', a: 'A', b: 'C' } },
      M: { origin: 'auxiliary', preferredName: 'M', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
      U: { origin: 'auxiliary', preferredName: 'U', definition: { kind: 'midpoint', a: 'B', b: 'C' } },
    },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const cycle = ['A', 'B', 'C', 'D'] as const;
  const seed = application(
    snapshot,
    { kind: 'definition.regular-base', source: 'figure', cycle },
    [],
    [{ kind: 'regular-polygon', cycle }],
  );
  const midpoint = (point: string, a: string, b: string) =>
    application(snapshot, { kind: 'construction.midpoint', point, a, b }, [], [{ kind: 'division', point, a, b, t: q('1/2') }], [point]);
  const o = midpoint('O', 'A', 'C'),
    m = midpoint('M', 'A', 'B'),
    u = midpoint('U', 'B', 'C');
  const centre = application(
    snapshot,
    { kind: 'regular.centre', cycle, centre: 'O' },
    [ref(seed), ref(o)],
    [{ kind: 'polygon-centre', point: 'O', cycle }],
  );
  const radius = application(
    snapshot,
    { kind: 'regular.radius', cycle, centre: 'O', vertex: 'A', sideMidpoint: 'M' },
    [ref(seed), ref(centre), ref(m)],
    [{ kind: 'length-sq', segment: ['O', 'M'], value: q('4') }],
  );
  return { snapshot, seed, o, m, u, centre, radius, apps: [seed, o, m, centre, radius] };
}
function boundary(snapshot: ProofSnapshot, apps: readonly Application[]) {
  const rules: RuleRegistry = [...new Set(apps.map((app) => app.rule))].map((id) => ({
    id,
    revision: 1,
    family: 'construction',
    chapter: 'foundations',
    cost: 1,
    print: 'step',
    *propose() {},
    check: () => null,
  }));
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    context: PILOT_PROOF_CONTEXT,
    root: ref(apps.at(-1)!),
    applications: apps,
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    cost: apps.reduce((sum, app) => sum + 1 + 2 * app.introduces.length, 0),
  };
  return { proof, rules };
}
function policy(groups: readonly (readonly Application[])[]): RenderPolicy {
  return {
    id: 'fixture.regular-radius',
    partition: () => groups.map((group) => group.map((app) => app.id)),
    split: (b) => [b.applications.map((app) => app.id)],
  };
}
function text(snapshot: ProofSnapshot): BlockTemplate {
  return (block, naming) => {
    const uses = new Set<string>();
    for (const app of block.applications) {
      const fragment = block.grouped ? naming.forApplication(app.id) : naming;
      for (const point of [...app.introduces, ...app.outputs.flatMap((claim) => claimPoints(snapshot, claim))]) {
        fragment.point(point);
        uses.add(point);
      }
    }
    const a = naming.point('A');
    uses.add('A');
    return {
      title: 'Centre and side midpoint',
      lines: ['OM=2'],
      note: 'The radius calculation retains both constructions.',
      uses: [...uses],
      cues: [{ kind: 'point', at: a.position, label: a.name, color: 'aux' }],
    };
  };
}

describe('checked regular-polygon construction groups', () => {
  it('groups the retained centre and side-midpoint radius without changing provenance or naming', () => {
    const f = fixture(),
      { proof, rules } = boundary(f.snapshot, f.apps);
    const plain = buildRenderPlan(f.snapshot, proof, rules);
    const before = renderProof(f.snapshot, proof, plain, text(f.snapshot));
    for (const applications of [f.apps, [...f.apps].reverse()]) {
      const reordered = { ...proof, applications };
      const plan = buildRenderPlan(f.snapshot, reordered, rules, { policy: policy([f.apps]) });
      expect(plan.blocks).toHaveLength(1);
      expect(plan.blocks[0].definedPoints).toEqual(expect.arrayContaining(['O', 'M']));
      expect(plan.cost).toBe(plain.cost);
      expect(plan.blocks.flatMap((block) => block.applications)).toEqual(expect.arrayContaining(f.apps));
      const rendered = renderProof(f.snapshot, reordered, plan, text(f.snapshot));
      expect(rendered.names).toEqual(before.names);
      expect(Object.values(rendered.diagnostics).flat().sort()).toEqual(f.apps.map((app) => app.id).sort());
    }
  });

  it('rejects missing retained witnesses, different cycles, mismatched roles and a third construction', () => {
    const f = fixture();
    const wrongCycle = application(
      f.snapshot,
      { ...f.radius.binding, cycle: ['A', 'B', 'C'] } as typeof f.radius.binding,
      f.radius.premises,
      f.radius.outputs,
    );
    const wrongRole = application(
      f.snapshot,
      { ...f.radius.binding, sideMidpoint: 'O' } as typeof f.radius.binding,
      f.radius.premises,
      f.radius.outputs,
    );
    const extra = application(
      f.snapshot,
      { kind: 'metric.equal-segment', first: ['O', 'M'], second: ['O', 'U'] },
      [ref(f.radius), ref(f.u)],
      [{ kind: 'length-sq', segment: ['O', 'U'], value: q('4') }],
    );
    const scenarios = [
      {
        apps: f.apps,
        groups: [
          [f.o, f.m],
          [f.seed, f.centre, f.radius],
        ],
      },
      { apps: [...f.apps.slice(0, -1), wrongCycle], groups: [[...f.apps.slice(0, -1), wrongCycle]] },
      { apps: [...f.apps.slice(0, -1), wrongRole], groups: [[...f.apps.slice(0, -1), wrongRole]] },
      { apps: [...f.apps, f.u, extra], groups: [[...f.apps, f.u, extra]] },
    ];
    for (const { apps, groups } of scenarios) {
      const { proof, rules } = boundary(f.snapshot, apps);
      expect(() => buildRenderPlan(f.snapshot, proof, rules, { policy: policy(groups) })).toThrow('section policy');
    }
  });

  it('rejects forged supplied plans and forward fragment reads at emission', () => {
    const f = fixture();
    const malformed = application(
      f.snapshot,
      { ...f.radius.binding, cycle: ['A', 'B', 'C'] } as typeof f.radius.binding,
      f.radius.premises,
      f.radius.outputs,
    );
    const apps = [...f.apps.slice(0, -1), malformed];
    const { proof, rules } = boundary(f.snapshot, apps);
    const plain = buildRenderPlan(f.snapshot, proof, rules);
    const forged: RenderPlan = {
      ...plain,
      blocks: [{ id: 'forged', applications: apps, grouped: true, definedPoints: ['O', 'M'], dependsOn: [] }],
    };
    expect(() => renderProof(f.snapshot, proof, forged, text(f.snapshot))).toThrow('section policy');
    const valid = boundary(f.snapshot, f.apps);
    const plan = buildRenderPlan(f.snapshot, valid.proof, valid.rules, { policy: policy([f.apps]) });
    expect(() =>
      renderProof(f.snapshot, valid.proof, plan, (block, naming) => {
        naming.forApplication(block.applications[0].id).point('M');
        return text(f.snapshot)(block, naming);
      }),
    ).toThrow();
    const reversed = { ...plan, blocks: plan.blocks.map((block) => ({ ...block, applications: [...block.applications].reverse() })) };
    expect(() => renderProof(f.snapshot, valid.proof, reversed, text(f.snapshot))).toThrow();
  });
});
