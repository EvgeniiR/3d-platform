import { describe, expect, it } from 'vitest';
import { displayName } from '../../math/format';
import { v3int } from '../../math/vec3';
import { buildGraphRenderPlan, renderGraphProof, renderTopologicalOrder } from './renderGraph';
import type {
  GraphBlockTemplate,
  GraphNamingContext,
  GraphRenderPolicy,
  RenderApplication,
  RenderGraph,
  RenderScene,
} from './renderGraphTypes';

interface Fragment extends RenderApplication {
  readonly label: 'source' | 'first' | 'second' | 'conclusion';
  readonly points: readonly string[];
}

/** A frozen presentation fixture, deliberately outside every solver proof language. */
function fixture(independent = false) {
  const entries: readonly Fragment[] = (
    [
      { id: 'source', label: 'source', introduces: [], points: ['A', 'B'] },
      { id: 'first', label: 'first', introduces: ['P'], points: ['A', 'B', 'P'] },
      { id: 'second', label: 'second', introduces: ['Q'], points: [independent ? 'A' : 'P', 'B', 'Q'] },
      { id: 'goal', label: 'conclusion', introduces: [], points: ['P', 'Q'] },
    ] satisfies readonly Fragment[]
  ).map((app) => Object.freeze({ ...app, introduces: Object.freeze(app.introduces), points: Object.freeze(app.points) }));
  const graph: RenderGraph<Fragment> = {
    applications: new Map(entries.map((app) => [app.id, app])),
    dependencies: new Map([
      ['source', new Set<string>()],
      ['first', new Set(['source'])],
      ['second', new Set([independent ? 'source' : 'first'])],
      ['goal', new Set(['first', 'second'])],
    ]),
    signatures: new Map(entries.map((app, index) => [app.id, `semantic-${index}`])),
    order: entries.map((app) => app.id),
    introductions: new Map([
      ['P', 'first'],
      ['Q', 'second'],
    ]),
    ancestry: new Map([
      ['source', new Set<string>()],
      ['first', new Set(['source'])],
      ['second', new Set(independent ? ['source'] : ['source', 'first'])],
      ['goal', new Set(['source', 'first', 'second'])],
    ]),
    cost: 9,
    checkIntroductions: (ids, grouped) => {
      const count = ids.flatMap((id) => graph.applications.get(id)!.introduces).length;
      if (count > (grouped ? 2 : 1)) throw new Error('Fixture introduction boundary');
    },
  };
  const scene: RenderScene = {
    points: {
      A: { origin: 'given', name: 'Authored A', parents: [] },
      B: { origin: 'given', name: 'B', parents: [] },
      collision: { origin: 'given', name: 'H', parents: [] },
      P: { origin: 'auxiliary', preferredName: 'H', parents: ['A', 'B'] },
      Q: { origin: 'auxiliary', preferredName: 'H', parents: [independent ? 'A' : 'P', 'B'] },
    },
    positions: { A: v3int(0, 0, 0), B: v3int(4, 0, 0), collision: v3int(2, 0, 0), P: v3int(2, 0, 0), Q: v3int(3, 0, 0) },
    planes: {
      base: { ref: { refs: ['B', 'A', 'collision'] }, through: ['B', 'A', 'collision'] },
      relative: { ref: { form: 'parallel-plane', refs: ['A', 'B', 'P', 'Q'] } },
    },
    reservedNames: ['H1'],
  };
  const anchors = new Set(entries.map((app) => app.id));
  return { graph, scene, anchors };
}

const merge: GraphRenderPolicy<Fragment> = {
  id: 'fixture.merge',
  group: (blocks) => [blocks.flatMap((block) => block.applications.map((app) => app.id))],
  split: (block) => [block.applications.map((app) => app.id)],
};
const text: GraphBlockTemplate<Fragment> = (block, naming) => {
  const uses = new Set<string>();
  const lines = block.applications.map((app) => {
    const names = block.grouped ? naming.forApplication(app.id) : naming;
    return app.points
      .map((id) => {
        uses.add(id);
        return names.point(id).name;
      })
      .join('=');
  });
  const point = naming.point([...uses][0]);
  return {
    title: block.applications.map((app) => app.label).join(', '),
    lines,
    note: 'Each fragment uses its established points.',
    uses: [...uses],
    cues: [{ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }],
  };
};

describe('the shared presentation kernel', () => {
  it('preserves typed payload identity, names, cost and complete provenance across partitions', () => {
    for (const independent of [false, true]) {
      const { graph, scene, anchors } = fixture(independent);
      const separate = buildGraphRenderPlan(graph, { anchors });
      const grouped = buildGraphRenderPlan(graph, { anchors, policy: merge });
      const before = renderGraphProof(graph, scene, separate, text);
      const after = renderGraphProof(graph, scene, grouped, text);
      expect(separate.blocks).toHaveLength(4);
      expect(grouped.blocks).toHaveLength(1);
      expect(grouped.cost).toBe(9);
      expect(grouped.blocks[0].applications).toEqual([...graph.applications.values()]);
      for (const app of grouped.blocks[0].applications) expect(app).toBe(graph.applications.get(app.id));
      expect(after.names).toEqual(before.names);
      expect(after.names).toEqual({ A: 'Authored A', B: 'B', collision: 'H', P: 'H2', Q: 'H3' });
      expect(after.steps[0].definedPoints).toEqual(['H₂', 'H₃']);
      expect(after.steps[0].defines).toBeUndefined();
      expect(after.steps[0].cues.map((cue) => ('label' in cue ? cue.label : undefined))).toEqual(['Authored A', 'H₂', 'H₃']);
      expect(Object.values(after.diagnostics).flat()).toEqual(graph.order);
      expect(after.steps.flatMap((step) => step.lines)).toEqual(before.steps.flatMap((step) => step.lines));
      expect(Object.isFrozen(grouped.blocks[0])).toBe(true);
      expect(Object.isFrozen(after.names)).toBe(true);
      expect(Object.isFrozen(after.diagnostics)).toBe(true);
    }
  });

  it('keeps semantic IDs and naming stable when the application map is reordered', () => {
    const { graph, scene, anchors } = fixture();
    const reversed = { ...graph, applications: new Map([...graph.applications].reverse()) };
    const first = buildGraphRenderPlan(graph, { anchors, policy: merge });
    const second = buildGraphRenderPlan(reversed, { anchors, policy: merge });
    expect(second).toEqual(first);
    expect(renderGraphProof(reversed, scene, second, text)).toEqual(renderGraphProof(graph, scene, first, text));
  });

  it('retains semantic planes and refuses a through-points view of a relative plane', () => {
    const { graph, scene, anchors } = fixture();
    const plan = buildGraphRenderPlan(graph, { anchors, policy: merge });
    renderGraphProof(graph, scene, plan, (block, naming) => {
      const result = text(block, naming);
      expect(naming.plane('base').map((point) => point.name)).toEqual(['B', 'Authored A', 'H']);
      expect(naming.planeRef('relative')).toEqual(scene.planes.relative.ref);
      expect(() => naming.plane('relative')).toThrow('through-points plane');
      return { ...result, uses: [...result.uses, 'collision'] };
    });
  });

  it('keeps method-owned multi-introduction restrictions at both planning and emission', () => {
    const { graph, scene, anchors } = fixture(true);
    const grouped = buildGraphRenderPlan(graph, { anchors, policy: merge });
    const strict = {
      ...graph,
      checkIntroductions: (ids: readonly string[]) => {
        if (ids.flatMap((id) => graph.applications.get(id)!.introduces).length > 1) throw new Error('Method forbids this group');
      },
    };
    expect(() => buildGraphRenderPlan(strict, { anchors, policy: merge })).toThrow('Method forbids');
    expect(() => renderGraphProof(strict, scene, grouped, text)).toThrow('Method forbids');
    expect(() => buildGraphRenderPlan(graph, { anchors, requestedGroups: [['first', 'second']] })).toThrow('introduction boundary');
  });

  it('rejects incomplete, duplicated and cyclic presentation partitions', () => {
    const { graph, anchors } = fixture();
    for (const group of [
      [['source'], ['first'], ['second']],
      [['source'], ['first'], ['second'], ['goal', 'source']],
      [
        ['source', 'goal'],
        ['first', 'second'],
      ],
    ]) {
      expect(() => buildGraphRenderPlan(graph, { anchors, policy: { ...merge, group: () => group } })).toThrow();
    }
    expect(() =>
      buildGraphRenderPlan(graph, {
        anchors,
        policy: { ...merge, split: () => [['source', 'first', 'goal'], ['second']] },
      }),
    ).toThrow('cyclic block dependencies');
    expect(() =>
      buildGraphRenderPlan(graph, {
        anchors,
        policy: { ...merge, split: () => [['source', 'first', 'second']] },
      }),
    ).toThrow('partition omits applications');
  });

  it('rejects plan tampering without admitting foreign applications or losing dependencies', () => {
    const { graph, scene, anchors } = fixture();
    const plan = buildGraphRenderPlan(graph, { anchors });
    expect(() => renderGraphProof(graph, scene, { ...plan, cost: 0 }, text)).toThrow('plan cost mismatch');
    expect(() => renderGraphProof(graph, scene, { ...plan, blocks: plan.blocks.slice(0, -1) }, text)).toThrow('omits applications');
    expect(() =>
      renderGraphProof(
        graph,
        scene,
        {
          ...plan,
          blocks: plan.blocks.map((block, index) => (index === 1 ? { ...block, dependsOn: [] } : block)),
        },
        text,
      ),
    ).toThrow('missing block dependency');
    expect(() =>
      renderGraphProof(
        graph,
        scene,
        {
          ...plan,
          blocks: plan.blocks.map((block, index) => (index === 0 ? { ...block, applications: [{ ...block.applications[0] }] } : block)),
        },
        text,
      ),
    ).toThrow('foreign or repeated application');
  });

  it('enforces per-fragment name visibility and retires earlier fragment contexts', () => {
    const { graph, scene, anchors } = fixture();
    const plan = buildGraphRenderPlan(graph, { anchors, policy: merge });
    expect(() =>
      renderGraphProof(graph, scene, plan, (_, names) => {
        names.point('A');
        throw new Error('Unreachable');
      }),
    ).toThrow('application context');
    expect(() =>
      renderGraphProof(graph, scene, plan, (_, names) => {
        names.forApplication('source').point('P');
        throw new Error('Unreachable');
      }),
    ).toThrow('introduction ancestry');
    expect(() =>
      renderGraphProof(graph, scene, plan, (_, names) => {
        const first: GraphNamingContext = names.forApplication('source');
        names.forApplication('first');
        first.point('A');
        throw new Error('Unreachable');
      }),
    ).toThrow('after a later application');
    expect(() =>
      renderGraphProof(graph, scene, plan, () => ({
        title: 'Missing visits',
        lines: ['AB=AB'],
        note: 'No fragments.',
        uses: [],
        cues: [],
      })),
    ).toThrow('omits application fragments');
  });

  it('enforces mathematical note, cue and naming contracts without rewriting strings', () => {
    const { graph, scene, anchors } = fixture();
    const plan = buildGraphRenderPlan(graph, { anchors, policy: merge });
    expect(() => renderGraphProof(graph, scene, plan, (block, names) => ({ ...text(block, names), note: 'x'.repeat(341) }))).toThrow(
      'over-budget',
    );
    expect(() => renderGraphProof(graph, scene, plan, (block, names) => ({ ...text(block, names), cues: [] }))).toThrow(
      'empty mathematical cues',
    );
    expect(() =>
      renderGraphProof(graph, scene, plan, (block, names) => ({
        ...text(block, names),
        cues: [{ kind: 'point', at: v3int(99, 0, 0), label: 'H₂', color: 'aux' }],
      })),
    ).toThrow('contradicts semantic naming or position');
    expect(() => renderGraphProof(graph, scene, plan, (block, names) => ({ ...text(block, names), uses: [] }))).toThrow(
      'omits a point from uses',
    );
  });

  it('rejects cycles and missing parents in the shared topological ordering primitive', () => {
    expect(
      renderTopologicalOrder(
        ['a', 'b'],
        new Map([
          ['a', new Set(['b'])],
          ['b', new Set(['a'])],
        ]),
        (id) => id,
      ),
    ).toBeNull();
    expect(renderTopologicalOrder(['a'], new Map([['a', new Set(['missing'])]]), (id) => id)).toBeNull();
    expect(renderTopologicalOrder(['b', 'a'], new Map(), (id) => id)).toEqual(['a', 'b']);
  });
});
