import { describe, expect, it } from 'vitest';
import { application, fixed, q, ref } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { buildRenderPlan, renderProof } from './render';
import { claimPoints, resolvePoint } from './truth';
import type { Application, BlockTemplate, ProofSnapshot, RenderPolicy, ReplayedProof, RuleRegistry } from './types';

/** Renderer boundary fixtures: exact pyramid definitions and dependency topology, not theorem admission. */
function pyramid() {
  return freezeSnapshot({
    points: {
      A: { ...fixed(-2, -2, 0), name: 'A' },
      B: { ...fixed(2, -2, 0), name: 'B' },
      C: { ...fixed(2, 2, 0), name: 'C' },
      D: { ...fixed(-2, 2, 0), name: 'D' },
      S: { ...fixed(0, 0, 4), name: 'S' },
      M: { origin: 'given', name: 'M', definition: { kind: 'midpoint', a: 'S', b: 'B' } },
      O: { origin: 'auxiliary', preferredName: 'O', definition: { kind: 'midpoint', a: 'A', b: 'C' } },
      N: {
        origin: 'auxiliary',
        preferredName: 'N',
        definition: { kind: 'parallel-intersection', through: 'M', direction: ['B', 'D'], carrier: ['S', 'D'] },
      },
      T: { origin: 'auxiliary', preferredName: 'T', definition: { kind: 'midpoint', a: 'M', b: 'N' } },
      E: { origin: 'auxiliary', preferredName: 'E', definition: { kind: 'midpoint', a: 'S', b: 'A' } },
      P: {
        origin: 'auxiliary',
        preferredName: 'P',
        definition: { kind: 'line-intersection', first: ['C', 'T'], second: ['S', 'A'] },
      },
    },
    planes: { section: { triple: ['C', 'M', 'N'] }, diagonal: { triple: ['S', 'A', 'C'] }, side: { triple: ['S', 'B', 'D'] } },
    sources: {},
    reservedNames: [],
    section: {
      kind: 'section',
      plane: 'section',
      goalCorners: [
        { point: 'N', edge: ['S', 'D'] },
        { point: 'P', edge: ['S', 'A'] },
      ],
    },
  });
}
function fixture(snapshot = pyramid()) {
  const midpoint = (point: string, a: string, b: string, parents: Application[] = []) =>
    application(
      snapshot,
      { kind: 'construction.midpoint', point, a, b },
      parents.map((app) => ref(app)),
      [{ kind: 'division', point, a, b, t: q('1/2') }],
      [point],
    );
  const o = midpoint('O', 'A', 'C');
  const n = application(
    snapshot,
    { kind: 'construction.parallel-intersection', point: 'N', through: 'M', direction: ['B', 'D'], carrier: ['S', 'D'], plane: 'side' },
    [],
    [{ kind: 'on-line', point: 'N', line: ['S', 'D'] }],
    ['N'],
  );
  const t = midpoint('T', 'M', 'N', [n]);
  const join = application(
    snapshot,
    { kind: 'section.noncollinear-area', triangle: ['O', 'T', 'C'] },
    [ref(o), ref(t)],
    [{ kind: 'noncollinear', triangle: ['O', 'T', 'C'] }],
  );
  const e = midpoint('E', 'S', 'A');
  const p = application(
    snapshot,
    { kind: 'construction.line-intersection', point: 'P', first: ['C', 'T'], second: ['S', 'A'], plane: 'diagonal' },
    [ref(join)],
    [{ kind: 'on-line', point: 'P', line: ['S', 'A'] }],
    ['P'],
  );
  const ratio = application(
    snapshot,
    { kind: 'section.noncollinear-area', triangle: ['E', 'P', 'C'] },
    [ref(e), ref(p)],
    [{ kind: 'noncollinear', triangle: ['E', 'P', 'C'] }],
  );
  return { snapshot, o, n, t, join, e, p, ratio };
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
function policy(groups: Application[][]): RenderPolicy {
  return {
    id: 'fixture.mixed-section',
    group: () => groups.map((group) => group.map((app) => app.id)),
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
      title: 'Construct the section',
      lines: ['AM=MB'],
      note: 'Each application retains its construction and premises.',
      uses: [...uses],
      cues: [{ kind: 'point', at: a.position, label: a.name, color: 'aux' }],
    };
  };
}

describe('mixed section introduction groups', () => {
  it('retains the O/N/T and E/P pyramid joins, immutable applications, costs and stable names', () => {
    const f = fixture(),
      apps = [f.o, f.n, f.t, f.join, f.e, f.p, f.ratio];
    const { proof, rules } = boundary(f.snapshot, apps);
    const plain = buildRenderPlan(f.snapshot, proof, rules);
    const before = renderProof(f.snapshot, proof, plain, text(f.snapshot));
    for (const applications of [apps, [...apps].reverse()]) {
      const reordered = { ...proof, applications };
      const plan = buildRenderPlan(f.snapshot, reordered, rules, {
        policy: policy([
          [f.o, f.n, f.t, f.join],
          [f.e, f.p, f.ratio],
        ]),
      });
      expect(plan.blocks).toHaveLength(2);
      expect(plan.cost).toBe(plain.cost);
      expect(plan.blocks[0].definedPoints).toEqual(expect.arrayContaining(['O', 'N', 'T']));
      expect(plan.blocks[1].definedPoints).toEqual(expect.arrayContaining(['E', 'P']));
      expect(plan.blocks.flatMap((b) => b.applications)).toHaveLength(apps.length);
      for (const app of plan.blocks.flatMap((b) => b.applications)) expect(app).toBe(apps.find((a) => a.id === app.id));
      const rendered = renderProof(f.snapshot, reordered, plan, text(f.snapshot));
      expect(rendered.names).toEqual(before.names);
      expect(Object.values(rendered.diagnostics).flat()).toHaveLength(apps.length);
    }
  });

  it('allows the final introduction itself to join all owners', () => {
    const f = fixture();
    const t = application(f.snapshot, f.t.binding, [ref(f.o), ref(f.n)], f.t.outputs, ['T']);
    const apps = [f.o, f.n, t],
      { proof, rules } = boundary(f.snapshot, apps);
    const plan = buildRenderPlan(f.snapshot, proof, rules, { policy: policy([apps]) });
    expect(renderProof(f.snapshot, proof, plan, text(f.snapshot)).steps).toHaveLength(1);
  });

  it('rejects independent siblings or a join retained only outside the group', () => {
    const f = fixture(),
      apps = [f.o, f.n, f.t, f.join],
      { proof, rules } = boundary(f.snapshot, apps);
    for (const groups of [
      [[f.o, f.n], [f.t], [f.join]],
      [[f.o, f.n, f.t], [f.join]],
    ]) {
      expect(() => buildRenderPlan(f.snapshot, proof, rules, { policy: policy(groups) })).toThrow('joining every introduction');
    }
  });

  it('rejects nonsection, mixed-foot and four-introduction groups', () => {
    const original = pyramid();
    for (const snapshot of [
      freezeSnapshot({ ...original, section: undefined }),
      freezeSnapshot({
        ...original,
        points: { ...original.points, O: { ...original.points.O, definition: { kind: 'foot-line', point: 'S', line: ['A', 'C'] } } },
      }),
      original,
    ]) {
      const f = fixture(snapshot);
      const apps = [f.o, f.n, f.t, f.join, f.e, f.ratio];
      // A retained join over all four owners does not waive the size bound.
      const join = application(snapshot, f.join.binding, [ref(f.join), ref(f.e)], f.join.outputs);
      const included = snapshot === original ? [f.o, f.n, f.t, f.e, f.join, join] : apps.slice(0, 4);
      const { proof, rules } = boundary(snapshot, included);
      expect(() => buildRenderPlan(snapshot, proof, rules, { policy: policy([included]) })).toThrow(/section policy|ordinary midpoints/);
    }
  });

  it('preserves cycle, introduction ownership and definition-parent ancestry checks', () => {
    const f = fixture(),
      apps = [f.o, f.n, f.t, f.join];
    const mutations: Application[][] = [
      [{ ...f.o, premises: [ref(f.join)] }, f.n, f.t, f.join],
      [f.o, { ...f.n, introduces: ['O'] }, f.t, f.join],
      [f.o, { ...f.n, introduces: ['T'] }, { ...f.t, introduces: ['N'] }, f.join],
      [f.o, f.n, { ...f.t, premises: [] }, f.join],
    ];
    for (const mutated of mutations) {
      const { proof, rules } = boundary(f.snapshot, mutated);
      expect(() => buildRenderPlan(f.snapshot, proof, rules, { policy: policy([apps]) })).toThrow(
        /cyclic|repeated introduction|premise ancestry/,
      );
    }
  });

  it('rejects forward point reads, predefinition naming and omitted construction fragments', () => {
    const f = fixture(),
      apps = [f.o, f.n, f.t, f.join],
      { proof, rules } = boundary(f.snapshot, apps);
    const plan = buildRenderPlan(f.snapshot, proof, rules, { policy: policy([apps]) });
    const bad: BlockTemplate[] = [
      (b, n) => {
        n.forApplication(b.applications[0].id).point('T');
        return text(f.snapshot)(b, n);
      },
      (b, n) => {
        n.names.T;
        return text(f.snapshot)(b, n);
      },
      (b, n) => {
        for (const app of b.applications) n.forApplication(app.id);
        return { title: 'Missing', lines: ['x'], note: 'No construction named.', uses: [], cues: [] };
      },
    ];
    for (const template of bad) expect(() => renderProof(f.snapshot, proof, plan, template)).toThrow();
  });

  it('does not permit a group to borrow a later point outside its own applications', () => {
    const f = fixture(),
      apps = [f.o, f.n, f.t, f.join, f.p],
      { proof, rules } = boundary(f.snapshot, apps);
    const plan = buildRenderPlan(f.snapshot, proof, rules, { policy: policy([[f.o, f.n, f.t, f.join], [f.p]]) });
    expect(() =>
      renderProof(f.snapshot, proof, plan, (b, n) => {
        const result = text(f.snapshot)(b, n);
        if (b.applications.some((app) => app.id === f.join.id)) n.point('P');
        return result;
      }),
    ).toThrow('later point');
  });
});

describe('section projection inline direction', () => {
  function branch(section: boolean) {
    const snapshot = freezeSnapshot({
      points: {
        A: { ...fixed(0, 0, 0), name: 'A' },
        B: { ...fixed(4, 0, 0), name: 'B' },
        C: { ...fixed(0, 4, 0), name: 'C' },
        D: { ...fixed(0, 0, 4), name: 'D' },
        U: { origin: 'auxiliary', preferredName: 'U', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
        V: { origin: 'auxiliary', preferredName: 'V', definition: { kind: 'midpoint', a: 'U', b: 'C' } },
        H: { origin: 'auxiliary', preferredName: 'H', definition: { kind: 'foot-line', point: 'U', line: ['A', 'C'] } },
      },
      planes: { base: { triple: ['A', 'B', 'C'] } },
      sources: {},
      reservedNames: [],
      ...(section
        ? {
            section: {
              kind: 'section' as const,
              plane: 'base',
              goalCorners: [
                { point: 'U', edge: ['A', 'B'] as const },
                { point: 'V', edge: ['U', 'C'] as const },
              ],
            },
          }
        : {}),
    });
    const u = application(
      snapshot,
      { kind: 'construction.midpoint', point: 'U', a: 'A', b: 'B' },
      [],
      [{ kind: 'division', point: 'U', a: 'A', b: 'B', t: q('1/2') }],
      ['U'],
    );
    const ratio = application(snapshot, { kind: 'section.thales', apex: 'D', first: ['A', 'B'], second: ['U', 'C'] }, [ref(u)], u.outputs);
    const h = application(
      snapshot,
      { kind: 'construction.foot-line', point: 'U', line: ['A', 'C'], foot: 'H' },
      [ref(u)],
      [{ kind: 'foot-line', point: 'U', line: ['A', 'C'], foot: 'H' }],
      ['H'],
    );
    const v = application(
      snapshot,
      { kind: 'construction.midpoint', point: 'V', a: 'U', b: 'C' },
      [ref(ratio)],
      [{ kind: 'division', point: 'V', a: 'U', b: 'C', t: q('1/2') }],
      ['V'],
    );
    const projection = application(
      snapshot,
      { kind: 'projection.division', point: 'U', a: 'A', b: 'B', foot: 'H', firstFoot: 'A', secondFoot: 'C', plane: 'base' },
      [ref(ratio), ref(h)],
      [{ kind: 'division', point: 'H', a: 'A', b: 'C', t: q('0') }],
    );
    const consumer = application(
      snapshot,
      { kind: 'metric.division-length', point: 'H', a: 'A', b: 'C' },
      [ref(projection)],
      [{ kind: 'length-sq', segment: ['H', 'C'], value: q('16') }],
    );
    const goal = application(
      snapshot,
      { kind: 'section.noncollinear-area', triangle: ['U', 'V', 'H'] },
      [ref(v), ref(consumer)],
      [{ kind: 'noncollinear', triangle: ['U', 'V', 'H'] }],
    );
    const apps = [u, ratio, h, v, projection, consumer, goal];
    const data = boundary(snapshot, apps);
    const rules = data.rules.map((r) => ({ ...r, print: r.id === 'projection.division' ? ('inline' as const) : ('step' as const) }));
    return { snapshot, ...data, rules, apps, u, ratio, h, v, projection, consumer, goal };
  }

  it('keeps the foot-dependent calculation with its consumer so the corner chain can contract', () => {
    const f = branch(true);
    const initial = buildRenderPlan(f.snapshot, f.proof, f.rules);
    const blockOf = (id: string) => initial.blocks.find((b) => b.applications.some((a) => a.id === id))!;
    expect(blockOf(f.projection.id)).toBe(blockOf(f.consumer.id));
    expect(blockOf(f.projection.id)).not.toBe(blockOf(f.ratio.id));
    const plan = buildRenderPlan(f.snapshot, f.proof, f.rules, {
      policy: policy([[f.u, f.ratio, f.v], [f.h], [f.projection, f.consumer], [f.goal]]),
    });
    expect(plan.blocks.find((b) => b.definedPoints?.includes('U'))?.definedPoints).toEqual(['U', 'V']);
    expect(plan.cost).toBe(f.proof.cost);
    expect(renderProof(f.snapshot, f.proof, plan, text(f.snapshot)).steps).toHaveLength(4);
    expect(plan.blocks.flatMap((b) => b.applications)).toHaveLength(f.apps.length);
  });

  it('preserves the nonsection ancestor-inline behavior for the same fork', () => {
    const f = branch(false),
      plan = buildRenderPlan(f.snapshot, f.proof, f.rules);
    const block = plan.blocks.find((b) => b.applications.some((a) => a.id === f.projection.id))!;
    expect(block.applications).toContain(f.h);
    expect(block.applications).not.toContain(f.consumer);
    expect(plan.cost).toBe(f.proof.cost);
  });
});
