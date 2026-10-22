import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { q, application, ref } from '../claim/core.testSupport';
import type { Application, RenderBlock, ReplayedProof } from '../claim/types';
import { auxiliaryId } from '../claim/identity';
import { rebuild, sectionSnapshot, sectionBase } from './prepare.testSupport';
import { createSectionRenderPolicy } from './renderPolicy';

afterEach(() => setAppLocale('ru'));

/** Graph edges without invented mathematical outputs; these scheduling fixtures are never replayed. */
const dependency = (app: Application) => ({ app: app.id, output: 0, fact: 'scheduling-only' });

/** Isolated scheduling fixtures test contraction only; theorem completeness belongs to independent replay. */
function chain() {
  const snapshot = sectionSnapshot(),
    apps: Application[] = [];
  for (const placement of snapshot.section!.goalCorners) {
    const d = snapshot.points[placement.point].definition;
    if (d.kind !== 'parallel-intersection') throw new Error('Expected relative meet');
    apps.push(
      application(
        snapshot,
        {
          kind: 'construction.parallel-intersection',
          point: placement.point,
          through: d.through,
          direction: d.direction,
          carrier: d.carrier,
          plane: snapshot.section!.plane,
        },
        apps.length ? [ref(apps.at(-1)!)] : [],
        [{ kind: 'on-line', point: placement.point, line: placement.edge }],
        [placement.point],
      ),
    );
  }
  const blocks: RenderBlock[] = apps.map((app, i) => ({
    id: `block-${i}`,
    applications: [app],
    dependsOn: i ? [`block-${i - 1}`] : [],
    defines: app.introduces[0],
  }));
  const proof: ReplayedProof = {
    context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
    snapshot: snapshot.id,
    root: ref(apps.at(-1)!),
    applications: apps,
    points: {},
    cost: 10,
  };
  return { snapshot, apps, blocks, proof };
}
describe('finite section render grouping', () => {
  it('accepts every admitted independent plan from preparation and competition', () => {
    const snapshots = [sectionSnapshot(), sectionSnapshot('pyramid'), sectionBase()];
    expect(() => createSectionRenderPolicy(snapshots)).not.toThrow();
    expect(() => createSectionRenderPolicy([...snapshots, snapshots[0]])).not.toThrow();
    expect(() => createSectionRenderPolicy([])).toThrow('admitted section snapshots');
  });

  it('balances H partition rows at equal block count without changing the non-H policy', () => {
    let scene = templateScene('pyramid', { n: '4', a: '4', h: '3' });
    for (const [i, b] of ['A', 'B', 'C'].entries())
      scene = addPoint(scene, { name: `M${i}`, role: 'aux', def: { kind: 'on-line', a: 'S', b, t: '1/3' } }).scene;
    const snapshot = sectionBase(assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M0', 'M1', 'M2'] } }));
    // Scheduling-only source rows isolate the partition budget; no source or replay assertion.
    const apps = Array.from({ length: 10 }, (_, i) =>
      application(
        snapshot,
        { kind: 'source.admit', source: `scheduling-${i}` },
        [],
        [{ kind: 'length-sq', segment: ['A', 'B'], value: q(String(i + 1)) }],
      ),
    );
    const proof: ReplayedProof = {
      snapshot: snapshot.id,
      context: { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false },
      root: ref(apps.at(-1)!),
      applications: apps,
      cost: 0,
      points: {},
    };
    // Every source row is retained by an actual reference for this isolated profiling view.
    const last = apps.at(-1)!;
    const retained = { ...last, premises: apps.slice(0, -1).map((app) => ref(app)) };
    const full = { ...proof, applications: [...apps.slice(0, -1), retained] };
    const block = { id: 'scheduling-stage', applications: full.applications, dependsOn: [] };
    const groups = createSectionRenderPolicy([snapshot]).split(block, full);
    expect(groups.map((group) => group.length)).toEqual([5, 5]);
    expect(groups.flat()).toEqual(apps.map((app) => app.id));
    const ordinary = chain().snapshot;
    const nonH = { ...full, snapshot: ordinary.id };
    expect(
      createSectionRenderPolicy([ordinary])
        .split(block, nonH)
        .map((group) => group.length),
    ).toEqual([7, 3]);
  });
  it('groups at most three dependent goal corners and works before a boundary root exists', () => {
    const f = chain(),
      policy = createSectionRenderPolicy([f.snapshot]);
    expect(policy.group!(f.blocks, f.proof)).toEqual([f.apps.slice(0, 3).map((a) => a.id), f.apps.slice(3).map((a) => a.id)]);
    const partial = { ...f.proof, applications: f.apps.slice(0, 2), root: ref(f.apps[1]), cost: 4 };
    expect(policy.group!(f.blocks.slice(0, 2), partial)).toEqual([f.apps.slice(0, 2).map((a) => a.id)]);
  });
  it('does not merge independent corners or unrelated calculations', () => {
    const f = chain();
    const independent = f.apps.map((app) => ({ ...app, premises: [] }));
    const blocks = f.blocks.map((block, i) => ({ ...block, applications: [independent[i]], dependsOn: [] }));
    expect(createSectionRenderPolicy([f.snapshot]).group!(blocks, { ...f.proof, applications: independent })).toHaveLength(5);
    const metric = application(f.snapshot, { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' }, [], []);
    const withMetric = [...f.blocks, { id: 'unrelated', applications: [metric], dependsOn: [] }];
    const groups = createSectionRenderPolicy([f.snapshot]).group!(withMetric, { ...f.proof, applications: [...f.apps, metric] });
    expect(groups.some((g) => g.length === 1 && g[0] === metric.id)).toBe(true);
  });
  it('keeps a contraction acyclic when an ungroupable intermediate proof intervenes', () => {
    const f = chain();
    const mid = application(
      f.snapshot,
      { kind: 'area.equilateral', triangle: ['A', 'B', 'C'] },
      [ref(f.apps[0])],
      [{ kind: 'noncollinear', triangle: ['A', 'B', 'C'] }],
    );
    const next = { ...f.apps[1], premises: [ref(mid)] };
    const proof = { ...f.proof, applications: [f.apps[0], mid, next], root: ref(next) };
    const blocks = [
      f.blocks[0],
      { id: 'middle', applications: [mid], dependsOn: ['block-0'] },
      { ...f.blocks[1], applications: [next], dependsOn: ['middle'] },
    ];
    expect(createSectionRenderPolicy([f.snapshot]).group!(blocks, proof)).toHaveLength(3);
  });
  it('pairs projections of goal corners only when both carriers lie in one native face', () => {
    const f = chain();
    const make = (carrier: readonly [string, string]) => {
      const definitions = [
        { kind: 'foot-line' as const, point: f.snapshot.section!.goalCorners[0].point, line: ['A', 'B'] as const },
        { kind: 'foot-line' as const, point: f.snapshot.section!.goalCorners[1].point, line: carrier },
      ];
      const ids = definitions.map(auxiliaryId);
      const snapshot = rebuild(f.snapshot, {
        points: {
          ...f.snapshot.points,
          ...Object.fromEntries(definitions.map((definition, i) => [ids[i], { origin: 'auxiliary', definition, preferredName: `H${i}` }])),
        },
      });
      const apps = definitions.map((d, i) =>
        application(snapshot, { kind: 'construction.foot-line', point: d.point, line: d.line, foot: ids[i] }, [], [], [ids[i]]),
      );
      const blocks = apps.map((app, i) => ({ id: `foot-${i}`, applications: [app], dependsOn: [] }));
      return createSectionRenderPolicy([snapshot]).group!(blocks, {
        ...f.proof,
        snapshot: snapshot.id,
        applications: apps,
        root: dependency(apps[1]),
      });
    };
    expect(make(['C', 'D'])).toHaveLength(1);
    expect(make(['C1', 'D1'])).toHaveLength(2);
  });
  it('groups only the triangles of the proved projected corner-cut decomposition', () => {
    const f = chain();
    const first = application(f.snapshot, { kind: 'area.right-triangle', triangle: ['A', 'B', 'D'], rightVertex: 'A' }, [], []);
    const second = application(f.snapshot, { kind: 'area.right-triangle', triangle: ['B', 'C', 'D'], rightVertex: 'C' }, [], []);
    const other = application(f.snapshot, { kind: 'area.right-triangle', triangle: ['A1', 'B1', 'D1'], rightVertex: 'A1' }, [], []);
    const cuts = application(
      f.snapshot,
      {
        kind: 'section.area-corner-cuts',
        rectangle: ['A', 'B', 'C', 'D'],
        outline: ['A', 'B', 'C', 'D'],
        cuts: [
          { corner: 0, incoming: 'B', outgoing: 'D' },
          { corner: 2, incoming: 'B', outgoing: 'D' },
        ],
      },
      [dependency(first), dependency(second)],
      [],
    );
    const apps = [first, second, other, cuts];
    const blocks = apps.map((app, i) => ({ id: `area-${i}`, applications: [app], dependsOn: [] }));
    const groups = createSectionRenderPolicy([f.snapshot]).group!(blocks, { ...f.proof, applications: apps, root: dependency(cuts) });
    expect(groups).toContainEqual([first.id, second.id]);
    expect(groups).toContainEqual([other.id]);
  });
  it('groups the normal-section inclination ancestry while leaving an unrelated right triangle separate', () => {
    const f = chain();
    const metric = application(f.snapshot, { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' }, [], []);
    const unrelated = application(f.snapshot, { kind: 'metric.pythagoras', at: 'B1', a: 'A1', b: 'C1' }, [], []);
    const perpendicular = application(
      f.snapshot,
      { kind: 'perpendicular.three', point: 'A1', projection: 'A', foot: 'B', plane: f.snapshot.section!.plane, line: ['A', 'B'] },
      [dependency(metric)],
      [],
    );
    const angle = application(
      f.snapshot,
      { kind: 'angle.linear-dihedral', edge: ['A', 'B'], first: 'C', second: 'D', firstFoot: 'A', secondFoot: 'B', translated: 'D' },
      [dependency(perpendicular)],
      [],
    );
    const apps = [metric, unrelated, perpendicular, angle];
    const groups = createSectionRenderPolicy([f.snapshot]).group!(
      apps.map((app, i) => ({ id: `angle-${i}`, applications: [app], dependsOn: [] })),
      { ...f.proof, applications: apps, root: dependency(angle) },
    );
    expect(groups).toContainEqual([metric.id, perpendicular.id, angle.id]);
    expect(groups).toContainEqual([unrelated.id]);
  });
  it('keeps the plane-perpendicular criterion separate and attaches the area reading to its computation', () => {
    const f = chain();
    const projection = application(
      f.snapshot,
      {
        kind: 'section.area-projection',
        cycle: ['A', 'B', 'C'],
        projected: ['A', 'B', 'D'],
        first: f.snapshot.section!.plane,
        second: f.snapshot.section!.plane,
      },
      [],
      [{ kind: 'polygon-area-sq', cycle: ['A', 'B', 'C'], value: q('9') }],
    );
    const goal = application(
      f.snapshot,
      { kind: 'section.area-goal', plane: f.snapshot.section!.plane, cycle: ['A', 'B', 'C'] },
      [ref(projection)],
      [{ kind: 'section-area-sq', plane: f.snapshot.section!.plane, cycle: ['A', 'B', 'C'], value: q('9') }],
    );
    const criterion = application(
      f.snapshot,
      { kind: 'perpendicular.planes', first: f.snapshot.section!.plane, second: f.snapshot.section!.plane, line: ['A', 'B'] },
      [],
      [],
    );
    const apps = [criterion, projection, goal],
      proof = { ...f.proof, applications: apps, root: ref(goal) };
    const groups = createSectionRenderPolicy([f.snapshot]).split({ id: 'projection', applications: apps, dependsOn: [] }, proof);
    // Reading the same computed area as the section area is an identity, so it needs no extra step.
    expect(groups).toEqual([[criterion.id], [projection.id, goal.id]]);
    const policy = createSectionRenderPolicy([f.snapshot]);
    expect(policy.split({ id: 'identity-only', applications: [goal], dependsOn: [] }, proof)).toEqual([[goal.id]]);
    const changed = { ...goal, outputs: [{ ...goal.outputs[0], value: q('10') }] } as Application;
    expect(() =>
      policy.split(
        { id: 'wrong-area', applications: [projection, changed], dependsOn: [] },
        {
          ...proof,
          applications: [criterion, projection, changed],
        },
      ),
    ).toThrow('Area identity changes the proved area');
  });
  it('uses one locale-independent note budget even when the formulas alone fit together', () => {
    const f = chain();
    const converse = application(f.snapshot, { kind: 'metric.pythagoras-converse', at: 'A', a: 'B', b: 'D' }, [], []);
    const three = application(
      f.snapshot,
      { kind: 'perpendicular.three', point: 'A1', projection: 'A', foot: 'B', plane: f.snapshot.section!.plane, line: ['A', 'B'] },
      [],
      [],
    );
    const apps = [converse, three],
      proof = { ...f.proof, applications: apps, root: dependency(three) };
    const policy = createSectionRenderPolicy([f.snapshot]);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      expect(policy.split({ id: 'two-criteria', applications: apps, dependsOn: [] }, proof)).toEqual([[converse.id], [three.id]]);
    }
  });
  it('refuses foreign snapshot roots and oversized fragments without raising row limits', () => {
    const f = chain(),
      policy = createSectionRenderPolicy([f.snapshot]);
    expect(() => policy.group!(f.blocks, { ...f.proof, snapshot: 'foreign' })).toThrow('outside its admitted plans');
    const huge = application(
      f.snapshot,
      { kind: 'section.area-fan', cycle: ['A', 'B', 'C'], triangles: Array.from({ length: 8 }, () => ['A', 'B', 'C'] as const) },
      [],
      [],
    );
    expect(() => policy.split({ id: 'huge', applications: [huge], dependsOn: [] }, f.proof)).toThrow('row budget');
  });
});
