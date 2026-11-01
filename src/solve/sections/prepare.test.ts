import { describe, expect, it, vi } from 'vitest';
import { v3int } from '../../math/vec3';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { auxiliaryId, hasSnapshotIdentity, semanticPlaneId } from '../claim/identity';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { templateScene } from '../../test/scenes';
import { SECTION_AUTHORITY, sectionCapability, parallelFaceSectionCycle, midpointSectionCycle } from '../rules/sectionSources';
import { prepareSection } from './prepare';
import { SECTION_KIND_PLANNERS } from './registry';
import { homotheticInventoryFixture, inventoryFixture, rebuild, sectionInput } from './prepare.testSupport';
import { holds } from '../claim/truth';
import type { LineRef, PointDefinition, PointRecord } from '../claim/types';
import { planeDependencies } from '../claim/planes';
import { DEFAULT_SECTION_AUXILIARIES, type SectionPlanner } from './types';

// Admission inventory only: no theorem demands, numerical shares or accepted area proof.
const parallelFaceInventoryFixture: SectionPlanner = ({ base, question }) => {
  const cap = sectionCapability(base);
  if (cap?.family !== 'parallel-face-section') return [];
  const auxiliaries: Record<string, PointRecord & { origin: 'auxiliary' }> = {};
  const goalCorners: { point: string; edge: LineRef }[] = [];
  if (cap.orbit !== 'prism-interior-anchor') {
    const r = cap.roles;
    const slot = cap.boundary.find((slot) => 'edge' in slot)!;
    if (!('edge' in slot)) throw new Error('Missing goal slot');
    const direction: LineRef =
      cap.orbit === 'pyramid-edge-level'
        ? [r.A, r.B]
        : cap.orbit === 'box-opposite-face'
          ? [cap.roles.A1, cap.roles.D1]
          : [cap.roles.B, cap.roles.C];
    const definition: PointDefinition = { kind: 'parallel-intersection', through: r.K, direction, carrier: slot.edge };
    const point = auxiliaryId(definition);
    auxiliaries[point] = { origin: 'auxiliary', definition };
    goalCorners.push({ point, edge: slot.edge });
  }
  const cycle = parallelFaceSectionCycle(cap, goalCorners);
  if (!cycle) throw new Error('Missing cycle');
  return [
    { id: `F-admission.${cap.orbit}`, question, cycle, auxiliaries, goalCorners, planes: {}, ruleIds: [], demands: [], traceEvents: [] },
  ];
};

// Midpoint definitions here test source/preparation inventories only; the production leaf must derive meet shares.
const midpointInventoryFixture: SectionPlanner = ({ base, question }) => {
  const cap = sectionCapability(base);
  if (cap?.family !== 'midpoint-section') return [];
  const auxiliaries: Record<string, PointRecord & { origin: 'auxiliary' }> = {};
  const goalCorners = cap.boundary.flatMap((slot) => {
    if ('point' in slot) return [];
    const definition = { kind: 'midpoint' as const, a: slot.edge[0], b: slot.edge[1] },
      point = auxiliaryId(definition);
    auxiliaries[point] = { origin: 'auxiliary', definition };
    return [{ point, edge: slot.edge }];
  });
  const cycle = midpointSectionCycle(cap, goalCorners);
  if (!cycle) throw new Error('Missing midpoint inventory');
  return [
    { id: `M-admission.${cap.orbit}`, question, cycle, auxiliaries, goalCorners, planes: {}, ruleIds: [], demands: [], traceEvents: [] },
  ];
};

describe('finite section preparation', () => {
  it('keeps a stronger display order separate from source authority and ignores coincident foreign ids', () => {
    const scene = templateScene('cube', { a: '4' });
    const refs = ['A1', 'B', 'C1'];
    const input = { ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { plane: refs } }), method: 'traces' as const };
    const original = prepareSection(input, 'section-kind', SECTION_KIND_PLANNERS);
    if (original.status !== 'ready') throw Error(original.reason);
    const order = [...input.slots.plane].reverse();
    const displayed = prepareSection({ ...input, planeNames: [order] }, 'section-kind', SECTION_KIND_PLANNERS);
    if (displayed.status !== 'ready') throw Error(displayed.reason);
    const snapshot = displayed.plans[0].snapshot;
    expect(snapshot.admission).toEqual(original.plans[0].snapshot.admission);
    expect(snapshot.sources).toEqual(original.plans[0].snapshot.sources);
    expect(snapshot.planes[displayed.question.plane]).toEqual({ triple: refs, displayOrder: [...refs].reverse() });
    expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
    expect(displayed.plans[0].limits).toEqual(original.plans[0].limits);
    const aliases = order.map((point, i) => ({ ...point, id: `foreign-${i}`, name: `Alias${i}` }));
    const ignored = prepareSection({ ...input, planeNames: [aliases] }, 'section-kind', SECTION_KIND_PLANNERS);
    if (ignored.status !== 'ready') throw Error(ignored.reason);
    expect(ignored.plans[0].snapshot).toEqual(original.plans[0].snapshot);
    expect(SECTION_AUTHORITY.validate(ignored.plans[0].snapshot)).toBe(true);
  });

  it.each([
      ['cube-section-hexagon', 'section', 3],
      ['school-tetrahedron-midpoint-square-section', 'section', 1],
      ['supplement1-hexprism-a1b1d', 'section', 2],
      ['supplement1-cube-kind-klm', 'section-kind', 3],
    ] as const)(
    // One case per library entry: each prepares the section many times (mutated inventories), so the cases are timed apart.
    'keeps M complete cycles and exact goal allowances separate from source midpoint and regularity claims: %s',
    (id, kind, count) => {
      const input = {
        ...libraryInput(LIBRARY.find((task) => task.id === id)!).input,
        method: 'traces' as const,
        chapter: 'parallelism' as const,
      };
      const task = prepareSection(input, kind, midpointInventoryFixture);
      expect(task.status, id).toBe('ready');
      if (task.status !== 'ready' || task.capability.family !== 'midpoint-section') throw new Error(id);
      const { recipe, snapshot, limits } = task.plans[0];
      expect(limits).toEqual({ goalCorners: count, auxiliaries: DEFAULT_SECTION_AUXILIARIES });
      expect(recipe.demands).toEqual([]);
      expect(Object.keys(recipe.auxiliaries)).toHaveLength(count);
      expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
      expect(holds(snapshot, { kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle })).toBe(true); // Selected truth, not replay.
      expect(planeDependencies(snapshot, recipe.question.plane)).toEqual(task.capability.anchors);
      expect(
        prepareSection(input, kind, (args) => midpointInventoryFixture(args).map((r) => ({ ...r, cycle: [...r.cycle].reverse() }))).status,
      ).toBe('ready');
      for (const mutate of [
        (r: typeof recipe): typeof recipe => ({ ...r, cycle: r.cycle.slice(1) }),
        (r: typeof recipe): typeof recipe => ({ ...r, cycle: [r.cycle[1], r.cycle[0], ...r.cycle.slice(2)] }),
        (r: typeof recipe): typeof recipe => ({ ...r, goalCorners: r.goalCorners.slice(1) }),
        (r: typeof recipe): typeof recipe => ({
          ...r,
          goalCorners: r.goalCorners.map((g, i) => (i ? g : { ...g, edge: ['A', 'B'] as const })),
        }),
      ])
        expect(() => prepareSection(input, kind, (args) => midpointInventoryFixture(args).map(mutate))).toThrow();
      const goal = recipe.goalCorners[0];
      expect(
        SECTION_AUTHORITY.validate(
          rebuild(snapshot, { points: { ...snapshot.points, [goal.point]: { ...snapshot.points[goal.point], origin: 'given' } } }),
        ),
      ).toBe(false);
      if (task.capability.orbit === 'prism6-opposite-edge-hexagon') {
        const reached = task.capability.roles.E;
        expect(task.capability.anchors).not.toContain(reached);
        expect(recipe.cycle).toContain(reached);
        expect(() =>
          prepareSection(input, kind, (args) =>
            midpointInventoryFixture(args).map((r) => ({ ...r, cycle: r.cycle.filter((p) => p !== reached) })),
          ),
        ).toThrow();
      }
      if (task.capability.orbit === 'prism6-opposite-edge-hexagon')
        expect(prepareSection(input, 'section-kind', midpointInventoryFixture).status).toBe('ready');
      if (task.capability.orbit === 'tetrahedron-midpoint-square')
        expect(prepareSection(input, 'section-kind', midpointInventoryFixture).status).toBe('ready');
    },
  );
  it('prepares exactly the five F inventories while keeping noncorner anchors in the original plane', () => {
    for (const id of [
      'school-pyramid4-trapezoid-section',
      'supplement1-pyramid-abk',
      'supplement1-box-a1d1k',
      'supplement1-prism-kb1c1',
      'supplement1-prism-klm',
    ]) {
      const input = {
        ...libraryInput(LIBRARY.find((t) => t.id === id)!).input,
        method: 'traces' as const,
        chapter: 'parallelism' as const,
      };
      const before = structuredClone(input),
        task = prepareSection(input, 'section', parallelFaceInventoryFixture);
      expect(task.status, id).toBe('ready');
      if (task.status !== 'ready' || task.capability.family !== 'parallel-face-section') throw new Error(id);
      const { recipe, snapshot, limits } = task.plans[0];
      expect(limits).toEqual({ goalCorners: id.endsWith('prism-klm') ? 0 : 1, auxiliaries: DEFAULT_SECTION_AUXILIARIES });
      expect(task.context).toEqual({ method: 'traces', chapter: 'parallelism', allowBeyondSyllabus: false });
      expect(recipe.demands).toEqual([]);
      expect(Object.keys(recipe.auxiliaries)).toHaveLength(limits.goalCorners);
      expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
      expect(holds(snapshot, { kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle }), id).toBe(true); // Oracle rejection, not proof.
      expect(semanticPlaneId(snapshot.planes[recipe.question.plane])).toBe(recipe.question.plane);
      expect(planeDependencies(snapshot, recipe.question.plane)).toEqual(task.capability.anchors);
      expect(input).toEqual(before);
      expect(
        prepareSection(input, 'section', (args) => parallelFaceInventoryFixture(args).map((r) => ({ ...r, cycle: [...r.cycle].reverse() })))
          .status,
      ).toBe('ready');
      for (const mutate of [
        (r: typeof recipe): typeof recipe => ({ ...r, cycle: r.cycle.slice(1) }),
        (r: typeof recipe): typeof recipe => ({ ...r, cycle: [r.cycle[0], r.cycle[2], r.cycle[1], r.cycle[3]] }),
        (r: typeof recipe): typeof recipe => ({ ...r, goalCorners: [...r.goalCorners, { point: 'M', edge: ['A', 'B'] }] }),
      ])
        expect(() => prepareSection(input, 'section', (args) => parallelFaceInventoryFixture(args).map(mutate))).toThrow();
      if (recipe.goalCorners.length) {
        expect(() =>
          prepareSection(input, 'section', (args) => parallelFaceInventoryFixture(args).map((r) => ({ ...r, goalCorners: [] }))),
        ).toThrow();
        expect(() =>
          prepareSection(input, 'section', (args) =>
            parallelFaceInventoryFixture(args).map((r) => ({
              ...r,
              goalCorners: r.goalCorners.map((g) => ({ ...g, edge: ['A', 'B'] as const })),
            })),
          ),
        ).toThrow();
      }
      if (id.endsWith('prism-klm')) {
        expect(recipe.cycle).not.toContain('M');
        expect(snapshot.points.M.origin).toBe('given');
        expect(snapshot.sources['definition.M'].claim.kind).toBe('division');
        expect(() =>
          prepareSection(input, 'section', (args) => parallelFaceInventoryFixture(args).map((r) => ({ ...r, cycle: [...r.cycle, 'M'] }))),
        ).toThrow();
        expect(() =>
          prepareSection(input, 'section', (args) =>
            parallelFaceInventoryFixture(args).map((r) => ({
              ...r,
              planes: { [args.question.plane]: { triple: ['K', 'L', 'A1'] as const } },
            })),
          ),
        ).toThrow();
      }
      expect(prepareSection(input, 'section-kind', parallelFaceInventoryFixture).status).toBe('ready');
    }
  });
  it('rejects an F goal assigned to another native edge or laundered into original source authority', () => {
    const input = libraryInput(LIBRARY.find((t) => t.id === 'supplement1-pyramid-abk')!).input;
    const task = prepareSection(input, 'section', parallelFaceInventoryFixture);
    if (task.status !== 'ready') throw new Error(task.reason);
    const { snapshot, recipe } = task.plans[0],
      goal = recipe.goalCorners[0];
    // Reuse the existing public refreeze helper to retain independently checked snapshot identity.
    const changed = rebuild(snapshot, { section: { ...snapshot.section!, goalCorners: [{ ...goal, edge: ['S', 'B'] }] } });
    expect(SECTION_AUTHORITY.validate(changed)).toBe(false);
    expect(SECTION_AUTHORITY.goalCorner!(changed, goal.point)).toBeNull();
    expect(
      SECTION_AUTHORITY.validate(
        rebuild(snapshot, { points: { ...snapshot.points, [goal.point]: { ...snapshot.points[goal.point], origin: 'given' } } }),
      ),
    ).toBe(false);
  });
  it('validates exact H ray inventories and original reference roles before any proof or search', () => {
    for (const id of [
      'school-pyramid4-parallel-midsection',
      'school-pyramid6-parallel-section',
      'supplement1-pyramid-mn-parallel-sa',
      'supplement1-pyramid-parallel-ak-bk',
      'supplement1-pyramid-parallel-sab',
    ]) {
      const input = {
        ...libraryInput(LIBRARY.find((t) => t.id === id)!).input,
        method: 'traces' as const,
        chapter: 'parallelism' as const,
      };
      const task = prepareSection(input, 'section', homotheticInventoryFixture);
      expect(task.status, id).toBe('ready');
      if (task.status !== 'ready' || task.capability.family !== 'homothetic-section') throw new Error(id);
      const { recipe, snapshot, limits } = task.plans[0];
      expect(task.context).toEqual({ method: 'traces', chapter: 'parallelism', allowBeyondSyllabus: false });
      expect(limits).toEqual({ goalCorners: task.capability.goalCorners, auxiliaries: DEFAULT_SECTION_AUXILIARIES });
      expect(recipe.demands).toEqual([]); // Admission fixture, not a theorem-complete leaf.
      expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
      for (const mutate of [
        (r: typeof recipe): typeof recipe => ({ ...r, cycle: r.cycle.slice(1) }),
        (r: typeof recipe): typeof recipe => ({ ...r, goalCorners: r.goalCorners.slice(1) }),
        (r: typeof recipe): typeof recipe => ({
          ...r,
          goalCorners: r.goalCorners.map((p, i) => (i ? p : { ...p, edge: ['A', 'B'] as const })),
        }),
      ])
        expect(() => prepareSection(input, 'section', (args) => homotheticInventoryFixture(args).map(mutate))).toThrow();
      expect(
        prepareSection(input, 'section', (args) => homotheticInventoryFixture(args).map((r) => ({ ...r, cycle: [...r.cycle].reverse() })))
          .status,
      ).toBe('ready');
      if (id.includes('ak-bk')) {
        expect(recipe.cycle).not.toContain('K');
        expect(snapshot.points.K.origin).toBe('given');
        expect(() =>
          prepareSection(input, 'section', (args) =>
            homotheticInventoryFixture(args).map((r) => ({ ...r, cycle: r.cycle.map((p, i) => (i === 2 ? 'K' : p)) })),
          ),
        ).toThrow();
      }
    }
  });
  it('retains zero goal corners and the exact native cycle while keeping admission distinct from a proof', () => {
    const input = {
      ...assembleSolveInput({ scene: templateScene('box', { a: '3', b: '4', c: '5' }), slots: { plane: ['A', 'C', 'A1'] } }),
      method: 'traces' as const,
      chapter: 'parallelism' as const,
    };
    const fixture: SectionPlanner = ({ base, question }) => {
      const cap = sectionCapability(base);
      if (cap?.family !== 'native-section') return [];
      return [
        {
          id: 'native-admission-only',
          question,
          cycle: cap.cycle,
          goalCorners: [],
          auxiliaries: {},
          planes: {},
          demands: [],
          ruleIds: [],
          traceEvents: [],
        },
      ];
    };
    const task = prepareSection(input, 'section', fixture);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw new Error(task.reason);
    expect(task.context).toEqual({ method: 'traces', chapter: 'parallelism', allowBeyondSyllabus: false });
    const admitted = task.plans.find((plan) => plan.recipe.id === 'native-admission-only');
    expect(admitted).toBeDefined();
    if (!admitted) throw Error('Missing admission-only fixture');
    expect(admitted.limits).toEqual({ goalCorners: 0, auxiliaries: DEFAULT_SECTION_AUXILIARIES });
    expect(admitted.recipe.demands).toEqual([]);
    expect(prepareSection(input, 'section', []).status).toBe('ready');
    for (const change of [
      (cycle: readonly string[]) => cycle.slice(0, 3),
      (cycle: readonly string[]) => [cycle[0], cycle[2], cycle[1], cycle[3]],
      (cycle: readonly string[]) => [...cycle.slice(0, 3), 'B'],
    ])
      expect(() => prepareSection(input, 'section', (args) => fixture(args).map((r) => ({ ...r, cycle: change(r.cycle) })))).toThrow(
        'Invalid bounded section recipe',
      );
    expect(() =>
      prepareSection(input, 'section', (args) => fixture(args).map((r) => ({ ...r, goalCorners: [{ point: 'C1', edge: ['C', 'C1'] }] }))),
    ).toThrow();
    expect(prepareSection(input, 'section', (args) => fixture(args).map((r) => ({ ...r, cycle: [...r.cycle].reverse() }))).status).toBe(
      'ready',
    );
  });
  it('freezes both admitted inventories without claiming a theorem-complete fixture', () => {
    for (const family of ['cube', 'pyramid'] as const)
      for (const method of ['synthetic', 'traces'] as const) {
        const input = { ...sectionInput(family), method, chapter: 'polyhedra' as const };
        const before = structuredClone(input);
        const task = prepareSection(input, 'section', inventoryFixture);
        expect(task.status).toBe('ready');
        if (task.status !== 'ready') throw new Error(task.reason);
        expect(task.context).toEqual({ method, chapter: 'polyhedra', allowBeyondSyllabus: false });
        expect(task.plans[0].limits).toEqual({ goalCorners: family === 'cube' ? 5 : 2, auxiliaries: DEFAULT_SECTION_AUXILIARIES });
        const { snapshot, recipe } = task.plans[0];
        expect(hasSnapshotIdentity(structuredClone(snapshot))).toBe(true);
        expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
        expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
        expect(Object.isFrozen(task)).toBe(true);
        expect(Object.isFrozen(recipe.auxiliaries)).toBe(true);
        expect(Object.isFrozen(snapshot.admission!.scene)).toBe(true);
        expect(recipe.demands).toEqual([]);
        expect(input).toEqual(before);
      }
  });
  it('selects finite native role orbits under reversed authored carriers and reordered reference fields', () => {
    const input = sectionInput();
    const scene = structuredClone(input.scene!);
    scene.points.find((p) => p.id === 'K')!.def = { kind: 'on-line', a: 'A1', b: 'A', t: '2/3' };
    const reordered = assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', 'C1', 'B', 'A1'] } } });
    const a = prepareSection(input, 'section', inventoryFixture),
      b = prepareSection(reordered, 'section', inventoryFixture);
    expect(a.status).toBe('ready');
    expect(b.status).toBe('ready');
    if (a.status !== 'ready' || b.status !== 'ready') throw new Error('Expected admission');
    expect(a.question).toEqual(b.question);
    expect(a.capability).toEqual(b.capability);
    for (const [edge, reference] of [
      [
        ['B', 'B1'],
        ['B1', 'C', 'D1'],
      ],
      [
        ['A', 'B'],
        ['B', 'D', 'C1'],
      ],
      [
        ['D1', 'D'],
        ['D', 'C1', 'B'],
      ],
    ] as const) {
      const rotated = structuredClone(input.scene!);
      rotated.points.find((p) => p.id === 'K')!.def = { kind: 'on-line', a: edge[0], b: edge[1], t: '1/3' };
      const task = prepareSection(
        assembleSolveInput({ scene: rotated, slots: { plane: { form: 'parallel-plane', refs: ['K', ...reference] } } }),
        'section',
        inventoryFixture,
      );
      expect(task.status).toBe('ready');
    }
    for (let at = 0; at < 4; at++)
      for (const direction of [1, -1]) {
        const native = ['A', 'B', 'C', 'D'];
        const B = native[at],
          C = native[(at + direction + 4) % 4],
          D = native[(at + 2) % 4];
        const scene = structuredClone(sectionInput('pyramid').scene!);
        scene.points.find((p) => p.id === 'M')!.def = { kind: 'midpoint', a: B, b: 'S' };
        const rotated = assembleSolveInput({ scene, slots: { plane: { form: 'parallel-line', refs: [C, 'M', D, B] } } });
        expect(prepareSection(rotated, 'section', inventoryFixture).status).toBe('ready');
      }
  });
  it('rejects stale positions, resolved planes and invalid definitions before invoking planners', () => {
    const input = sectionInput(),
      planner = vi.fn(inventoryFixture);
    const point = input.slots.plane[0];
    expect(prepareSection({ ...input, slots: { plane: [{ ...point, position: v3int(99, 0, 0) }] } }, 'section', planner)).toMatchObject({
      status: 'invalid-input',
      reason: 'point-mismatch',
    });
    const plane = input.planes!.plane;
    if (typeof plane === 'string') throw new Error(plane);
    expect(prepareSection({ ...input, planes: { plane: { ...plane, through: [] } } }, 'section', planner)).toMatchObject({
      status: 'invalid-input',
      reason: 'fields',
    });
    expect(
      prepareSection({ ...input, planes: { plane: { ...plane, plane: { ...plane.plane, point: v3int(99, 0, 0) } } } }, 'section', planner),
    ).toMatchObject({ status: 'invalid-input', reason: 'geometry' });
    const scene = structuredClone(input.scene!);
    scene.points.find((p) => p.id === 'K')!.def = { kind: 'midpoint', a: 'missing', b: 'A' };
    expect(prepareSection({ ...input, scene }, 'section', planner)).toMatchObject({ status: 'invalid-input', reason: 'definitions' });
    expect(planner).not.toHaveBeenCalled();
  });
  it('keeps unsupported source, geometry, method and unmapped route outside search', () => {
    const input = sectionInput();
    expect(prepareSection({ ...input, method: 'coordinate' }, 'section', inventoryFixture)).toMatchObject({
      status: 'outside-framework',
      reason: 'method',
    });
    expect(prepareSection({ ...input, targets: { target: 'sphere' } }, 'section', inventoryFixture)).toMatchObject({
      status: 'outside-framework',
      reason: 'target',
    });
    expect(prepareSection({ ...input, scene: undefined }, 'section', inventoryFixture)).toMatchObject({
      status: 'outside-framework',
      reason: 'source-mode',
    });
    expect(prepareSection({ ...input, route: { kind: 'traces', sections: [] } }, 'section', inventoryFixture)).toMatchObject({
      status: 'outside-framework',
      reason: 'route',
    });
    expect(prepareSection(input, 'section', []).status).toBe('ready');
    for (const t of ['-1', '2']) expect(prepareSection(sectionInput('cube', t), 'section', inventoryFixture).status).not.toBe('ready');
  });
  it('searches a plane parallel to a plane of three points through a reached point', () => {
    const input = sectionInput();
    const other = assembleSolveInput({ scene: input.scene!, slots: { plane: { form: 'parallel-plane', refs: ['K', 'A', 'B', 'C'] } } });
    const genericPlanner = vi.fn(() => []);
    expect(prepareSection(other, 'section', genericPlanner)).toMatchObject({ status: 'ready' });
    expect(genericPlanner).toHaveBeenCalledOnce();
  });
  it('admits only the selected original closure and keeps unrelated authored metrics out', () => {
    const input = sectionInput();
    const scene = addPoint(input.scene!, { name: 'Z', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/4' } }).scene;
    const task = prepareSection({ ...input, scene }, 'section', inventoryFixture);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw new Error(task.reason);
    expect(task.plans[0].snapshot.points.Z).toBeUndefined();
    expect(task.plans[0].snapshot.sources['definition.Z']).toBeUndefined();
    expect(task.plans[0].snapshot.reservedNames).toContain('Z');
  });
  it('deduplicates equivalent recipes and rejects rewritten planes and incomplete corner cycles', () => {
    const input = sectionInput();
    const repeated = prepareSection(input, 'section', (args) =>
      Array.from({ length: 4 }, (_, i) => ({ ...inventoryFixture(args)[0], id: `fixture.${i}` })),
    );
    expect(repeated.status).toBe('ready');
    if (repeated.status !== 'ready') throw Error(repeated.reason);
    expect(repeated.plans.filter(({ recipe }) => recipe.id.startsWith('fixture.') && !recipe.id.includes('.generated.'))).toHaveLength(1);
    const bad: SectionPlanner[] = [
      (args) => {
        const r = inventoryFixture(args)[0];
        return [{ ...r, cycle: r.cycle.slice(1) }];
      },
      (args) => {
        const r = inventoryFixture(args)[0];
        return [{ ...r, planes: { [args.question.plane]: { triple: ['A', 'B', 'C'] } } }];
      },
    ];
    for (const planner of bad) expect(() => prepareSection(input, 'section', planner)).toThrow();
  });
});
