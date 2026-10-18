import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, candidate, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import type { Application, Claim, EvidenceRef, RuleBinding, RuleSpec, Triple, LineRef } from '../claim/types';
import { incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { parseExact as q } from '../../math/parse';
import { sourceAdmit } from '../rules/pilotSources';
import { incidenceDefinition, incidenceAffine, incidenceLineInPlane } from '../rules/pilotIncidence';
import { sectionThales, sectionThalesConverse } from '../rules/sectionRatios';
import * as incidence from '../rules/sectionIncidence';
import { positionNativeOutside } from '../rules/positions';
import { sectionBoundary, sectionNativeFace, sectionNativeFaces, sectionPlaneDefinition } from '../rules/sectionIncidence';
import type { SectionPlanRecipe } from './types';
import { auxiliaryId, factKey, planeId } from '../claim/identity';
import { holds } from '../claim/truth';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { cubeParallelReferenceCorners, pyramidMidpointDiagonalCorners } from './cornerStrategies';
import { prepareSection } from './prepare';
import { homotheticInventoryFixture, rebuild, sectionBase, sectionInput } from './prepare.testSupport';
import { cubeCornerInventory, pyramidCornerInventory, sectionTraceCertificate } from './traceCertificate';

describe('cube trace inventory', () => {
  it('reserves three semantic feet outside the five paid boundary introductions', () => {
    const base = sectionBase(),
      cap = sectionCapability(base)!;
    if (cap.family !== 'cube-parallel-triangle' || base.figure?.kind !== 'box') throw new Error('Expected cube');
    const inventory = cubeCornerInventory(cap.roles, base.figure),
      p = inventory.points;
    expect(Object.keys(inventory.auxiliaries)).toHaveLength(5);
    expect(Object.keys(inventory.areaTail.auxiliaries)).toHaveLength(3);
    expect(inventory.areaTail.points).toEqual({
      U0: auxiliaryId({ kind: 'foot-line', point: p.U, line: [p.D, p.C] }),
      V0: auxiliaryId({ kind: 'foot-line', point: p.V, line: [p.A, p.D] }),
      H: auxiliaryId({ kind: 'foot-line', point: p.A, line: [p.P, p.Q] }),
    });
    expect(inventory.goalCorners.map((c) => c.point)).toEqual([p.P, p.Q, p.R, p.U, p.V]);
    expect(inventory.traceEvents.at(-1)).toMatchObject({ kind: 'join', through: [p.V, p.K], target: p.K });
    for (const point of Object.keys(inventory.areaTail.auxiliaries)) expect(inventory.auxiliaries[point]).toBeUndefined();
    expect(Object.isFrozen(inventory)).toBe(true);
  });
  it('uses exact realization only to validate the proposed complete cycle, independently of demand execution', () => {
    for (const t of ['1/7', '1/3', '1/2', '5/6', 'sqrt(2)/2']) {
      const task = prepareSection(sectionInput('cube', t), 'section', cubeParallelReferenceCorners);
      if (task.status !== 'ready') throw new Error(task.reason);
      const { snapshot, recipe } = task.plans[0];
      const claim = { kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle } as const;
      expect(holds(snapshot, claim)).toBe(true);
      expect(holds(snapshot, { ...claim, cycle: recipe.cycle.slice(1) })).toBe(false);
      // This truth-only assertion is a geometric guard, not a pedagogical/replay test.
      expect(recipe.demands.some((d) => d.facts.some((c) => c.kind === 'section-boundary' && factKey(c) === factKey(claim)))).toBe(false);
    }
  });
});

describe('pyramid trace inventory', () => {
  it('keeps the native centre, two further midpoints and two proved meets explicit', () => {
    const base = sectionBase(sectionInput('pyramid')),
      cap = sectionCapability(base)!;
    if (cap.family !== 'pyramid-midpoint-diagonal' || base.figure?.kind !== 'regular-pyramid') throw new Error('Expected pyramid');
    const inventory = pyramidCornerInventory(cap.roles, base.figure),
      p = inventory.points;
    expect(Object.keys(inventory.auxiliaries)).toHaveLength(5);
    expect(inventory.auxiliaries[p.O].definition).toEqual({ kind: 'midpoint', a: base.figure.base[0], b: base.figure.base[2] });
    expect(inventory.auxiliaries[p.T].definition).toEqual({ kind: 'midpoint', a: p.M, b: p.N });
    expect(inventory.auxiliaries[p.E].definition).toEqual({ kind: 'midpoint', a: p.S, b: p.A });
    expect(inventory.goalCorners).toEqual([
      { point: p.N, edge: [p.S, p.D] },
      { point: p.P, edge: [p.S, p.A] },
    ]);
    expect(inventory.traceEvents).toEqual([
      { kind: 'parallel', carrier: inventory.firstDiagonal, through: p.M, along: [p.B, p.D], target: p.N, edge: [p.S, p.D] },
      { kind: 'join', carrier: inventory.secondDiagonal, through: [p.C, p.T], target: p.P, edge: [p.S, p.A] },
    ]);
    expect(inventory.faces).toHaveLength(4);
    expect(Object.isFrozen(inventory)).toBe(true);
  });
  it('truth-checks the complete cut separately from the theorem proof', () => {
    for (const size of ['1/2', '6', 'sqrt(2)']) {
      const task = prepareSection(sectionInput('pyramid', '1/3', size), 'section', pyramidMidpointDiagonalCorners);
      if (task.status !== 'ready') throw new Error(task.reason);
      const { snapshot, recipe } = task.plans[0];
      const boundary = { kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle } as const;
      expect(holds(snapshot, boundary)).toBe(true);
      expect(holds(snapshot, { ...boundary, cycle: recipe.cycle.slice(1) })).toBe(false);
      expect(recipe.demands.some((d) => d.facts.some((f) => f.kind === 'section-boundary'))).toBe(false);
    }
  });
});

describe('zero-introduction native trace certificates', () => {
  it('covers only actual boundary chords in a source-authorized publicly replayed DAG', () => {
    const base = sectionBase(assembleSolveInput({ scene: templateScene('cube', { a: '6' }), slots: { plane: ['A1', 'B', 'D'] } }));
    const cap = sectionCapability(base);
    if (cap?.family !== 'native-section') throw new Error('Expected native triangle');
    const native = sectionNativeFaces(base.figure!);
    const facePlanes = Object.fromEntries(
      native.map((f) => [planeId(f.slice(0, 3) as unknown as Triple), { triple: f.slice(0, 3) as unknown as Triple }]),
    );
    const snapshot = rebuild(base, { planes: { ...base.planes, ...facePlanes } });
    const cycle = cap.cycle,
      plane = base.section!.plane;
    const placements = cycle.map((point) => {
      const f = native.find((f) => f.includes(point))!;
      return { point, edge: [point, f[(f.indexOf(point) + 1) % f.length]] as const };
    });
    const faces = cycle.map((p, i) => native.find((f) => f.includes(p) && f.includes(cycle[(i + 1) % cycle.length]))!);
    const recipe: SectionPlanRecipe = {
      id: 'native-boundary-certificate-only',
      question: base.section!,
      cycle,
      goalCorners: [],
      auxiliaries: {},
      planes: facePlanes,
      demands: [],
      ruleIds: [],
      traceEvents: cycle.map((p, i) => {
        const target = cycle[(i + 1) % cycle.length];
        return {
          kind: 'join',
          carrier: planeId(faces[i].slice(0, 3) as unknown as Triple),
          through: [p, target],
          target,
          edge: placements.find((p) => p.point === target)!.edge,
        };
      }),
    };
    const apps: Application[] = [],
      evidence = new Map<string, EvidenceRef>();
    const add = (rule: RuleSpec, binding: RuleBinding, premises: Claim[] = []) => {
      const checked = rule.check(snapshot, binding, premises);
      if (!checked) throw new Error(binding.kind);
      const app = application(
        snapshot,
        binding,
        premises.map((p) => evidence.get(factKey(p))!),
        checked.outputs,
        checked.introduces,
      );
      apps.push(app);
      app.outputs.forEach((p, i) => evidence.set(factKey(p), ref(app, i)));
    };
    add(sectionPlaneDefinition, { kind: 'section.plane-definition', plane });
    const face = faces[0],
      support = planeId(face.slice(0, 3) as unknown as Triple);
    add(sectionNativeFace, { kind: 'section.native-face', cycle: face, plane: support });
    add(positionNativeOutside, { kind: 'position.native-outside', point: cycle[2], face, plane: support });
    add(incidenceNoncollinearPlane, { kind: 'incidence.noncollinear-plane', triangle: cycle as Triple, plane: support }, [
      { kind: 'in-plane', point: cycle[0], plane: support },
      { kind: 'in-plane', point: cycle[1], plane: support },
      { kind: 'not-in-plane', point: cycle[2], plane: support },
    ]);
    add(sectionBoundary, { kind: 'section.boundary', plane, cycle, placements, faces }, [
      ...cycle.map((point) => ({ kind: 'in-plane' as const, point, plane })),
      { kind: 'noncollinear', triangle: cycle as Triple },
    ]);
    const graph = candidate(apps);
    // Development boundary root only: this is not a production area/kind acceptance or search gate.
    const checked = replay(
      snapshot,
      graph.candidate,
      graph.store,
      [sectionPlaneDefinition, sectionNativeFace, positionNativeOutside, incidenceNoncollinearPlane, sectionBoundary],
      { goalCorners: 0, auxiliaries: 0 },
      SECTION_AUTHORITY,
      {
        context: { chapter: 'polyhedra', method: 'traces', allowBeyondSyllabus: false },
        goalPolicy: {
          id: 'test.native-boundary-only',
          accept: (s, proof) => {
            const root = proof.applications.find((a) => a.id === proof.root.app)?.outputs[proof.root.output];
            return root?.kind === 'section-boundary' && root.plane === s.section?.plane;
          },
        },
      },
    );
    if (!checked.ok) throw new Error(checked.error);
    expect(checked).toMatchObject({ ok: true });
    const certificate = sectionTraceCertificate(snapshot, recipe, checked.proof);
    expect(certificate?.events).toHaveLength(3);
    expect(certificate?.events.every((e) => e.application === apps.at(-1)!.id)).toBe(true);
    expect(checked.proof.applications.flatMap((a) => a.introduces)).toEqual([]);
    expect(checked.proof.applications.some((a) => a.rule === 'incidence.line-in-plane')).toBe(false);
    for (const events of [
      recipe.traceEvents.slice(1),
      [...recipe.traceEvents, recipe.traceEvents[0]],
      recipe.traceEvents.map((e, i) => (i ? e : { ...e, carrier: planeId(['A', 'B', 'C']) })),
      recipe.traceEvents.map((e, i) => (i ? e : { ...e, edge: ['A', 'B'] as const })),
    ])
      expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents: events }, checked.proof)).toBeNull();
    expect(
      sectionTraceCertificate(snapshot, recipe, {
        ...checked.proof,
        applications: checked.proof.applications.filter((a) => a.rule !== 'section.plane-definition'),
      }),
    ).toBeNull();
    expect(sectionTraceCertificate(snapshot, { ...recipe, cycle: ['A1', 'B', 'C'] }, checked.proof)).toBeNull();
  });
});

describe('homothetic trace coverage', () => {
  it('certifies a real one-corner H boundary DAG and distinguishes a later join from a second introduction', () => {
    const input = libraryInput(LIBRARY.find((t) => t.id === 'supplement1-pyramid-mn-parallel-sa')!).input;
    const task = prepareSection(input, 'section', homotheticInventoryFixture);
    if (task.status !== 'ready') throw new Error(task.reason);
    const { recipe, snapshot: original } = task.plans[0],
      plane = recipe.question.plane;
    const native = sectionNativeFaces(original.figure!);
    const allPlanes = Object.fromEntries(
      native.map((f) => [planeId(f.slice(0, 3) as unknown as Triple), { triple: f.slice(0, 3) as unknown as Triple }]),
    );
    const snapshot = rebuild(original, { planes: { ...original.planes, ...allPlanes } });
    const [M, P, N] = recipe.cycle;
    const apps: Application[] = [],
      evidence = new Map<string, EvidenceRef>(),
      facts = new Map<string, Claim>();
    const rules = new Map<string, RuleSpec>();
    const add = (rule: RuleSpec, binding: RuleBinding, wanted: Claim[] = []) => {
      rules.set(rule.id, rule);
      const premises = wanted.map((c) => facts.get(factKey(c))!);
      if (premises.some((c) => !c)) throw new Error(`Missing actual premise for ${rule.id}`);
      const checked = rule.check(snapshot, binding, premises);
      if (!checked) throw new Error(`Rejected ${rule.id}`);
      const app = application(
        snapshot,
        binding,
        premises.map((c) => evidence.get(factKey(c))!),
        checked.outputs,
        checked.introduces,
      );
      apps.push(app);
      app.outputs.forEach((c, i) => {
        facts.set(factKey(c), c);
        evidence.set(factKey(c), ref(app, i));
      });
      return app;
    };
    const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
    const nc = (triangle: Triple): Claim => ({ kind: 'noncollinear', triangle });
    const on = (point: string, line: LineRef): Claim => ({ kind: 'on-line', point, line });
    const div = (point: string, a: string, b: string): Claim => ({ kind: 'division', point, a, b, t: q('1/2') });
    const par = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
    const contained = (line: LineRef, plane: string): Claim => ({ kind: 'line-in-plane', line, plane });
    const direction = (line: LineRef, plane: string): Claim => ({ kind: 'direction-in-plane', line, plane });
    for (const point of [M, N]) add(sourceAdmit, { kind: 'source.admit', source: `definition.${point}` });
    add(sectionPlaneDefinition, { kind: 'section.plane-definition', plane });
    for (const triangle of [
      ['C', 'S', 'A'],
      ['C', 'S', 'B'],
      ['S', 'A', 'B'],
    ] as const) {
      const face = native.find((f) => triangle.every((p) => f.includes(p)))!;
      const carrier = planeId(face.slice(0, 3) as unknown as Triple);
      add(sectionNativeFace, { kind: 'section.native-face', cycle: face, plane: carrier });
      add(incidence.sectionNoncollinear, { kind: 'section.noncollinear', triangle, cycle: face }, [
        { kind: 'convex-polygon', cycle: face },
      ]);
    }
    const carrier = recipe.traceEvents[0].carrier;
    add(incidenceAffine, { kind: 'incidence.affine', point: M, carrier: { kind: 'plane', plane: carrier } }, [
      div(M, 'C', 'S'),
      member('S', carrier),
      member('C', carrier),
    ]);
    for (const line of [
      ['S', 'A'],
      ['C', 'A'],
    ] as const)
      add(
        incidenceLineInPlane,
        { kind: 'incidence.line-in-plane', line, plane: carrier },
        line.map((p) => member(p, carrier)),
      );
    add(incidence.sectionDirectionContained, { kind: 'section.direction-contained', line: ['S', 'A'], plane: carrier }, [
      contained(['S', 'A'], carrier),
    ]);
    add(incidence.sectionNonparallel, { kind: 'section.nonparallel', first: ['C', 'A'], second: ['S', 'A'], triangle: ['C', 'S', 'A'] }, [
      nc(['C', 'S', 'A']),
    ]);
    add(
      incidence.constructionParallelIntersection,
      { kind: 'construction.parallel-intersection', point: P, through: M, direction: ['S', 'A'], carrier: ['C', 'A'], plane: carrier },
      [
        member(M, carrier),
        direction(['S', 'A'], carrier),
        contained(['C', 'A'], carrier),
        { kind: 'not-parallel-directions', first: ['C', 'A'], second: ['S', 'A'] },
      ],
    );
    for (const point of ['C', 'S'])
      add(incidenceDefinition, { kind: 'incidence.definition', point, carrier: { kind: 'line', line: ['C', 'S'] } });
    add(incidenceAffine, { kind: 'incidence.affine', point: M, carrier: { kind: 'line', line: ['C', 'S'] } }, [
      div(M, 'C', 'S'),
      on('S', ['C', 'S']),
      on('C', ['C', 'S']),
    ]);
    add(sectionThales, { kind: 'section.thales', apex: 'C', first: ['S', 'A'], second: [M, P] }, [
      nc(['C', 'S', 'A']),
      on(M, ['C', 'S']),
      on(P, ['C', 'A']),
      par([M, P], ['S', 'A']),
      div(M, 'C', 'S'),
    ]);
    add(sectionThalesConverse, { kind: 'section.thales-converse', apex: 'C', first: ['S', 'B'], second: [M, N] }, [
      nc(['C', 'S', 'B']),
      div(M, 'C', 'S'),
      div(N, 'C', 'B'),
    ]);
    add(incidence.sectionParallelMembership, { kind: 'section.parallel-membership', point: P, through: M, direction: ['S', 'A'], plane }, [
      member(M, plane),
      par([M, P], ['S', 'A']),
      direction(['S', 'A'], plane),
    ]);
    add(incidence.sectionNoncollinearTransfer, { kind: 'section.noncollinear-transfer', triangle: [M, P, N], reference: ['S', 'A', 'B'] }, [
      nc(['S', 'A', 'B']),
      par([M, P], ['S', 'A']),
      par([M, N], ['S', 'B']),
    ]);
    const cap = sectionCapability(snapshot);
    if (cap?.family !== 'homothetic-section') throw new Error('Expected H capability');
    const placements = recipe.cycle.map((point, i) => ({ point, edge: cap.rays[i].edge }));
    const faces = placements.map((p, i) =>
      native.find((f) => [...p.edge, ...placements[(i + 1) % placements.length].edge].every((v) => f.includes(v)))!,
    );
    add(sectionBoundary, { kind: 'section.boundary', plane, cycle: recipe.cycle, placements, faces }, [
      ...recipe.cycle.map((p) => member(p, plane)),
      div(M, 'C', 'S'),
      div(P, 'C', 'A'),
      on(P, ['C', 'A']),
      div(N, 'C', 'B'),
      nc([M, P, N]),
    ]);
    const graph = candidate(apps);
    const checked = replay(
      snapshot,
      graph.candidate,
      graph.store,
      [...rules.values()],
      { goalCorners: 1, auxiliaries: 0 },
      SECTION_AUTHORITY,
      {
        context: { chapter: 'polyhedra', method: 'traces', allowBeyondSyllabus: false },
        goalPolicy: {
          id: 'test.h-boundary-only',
          accept: (s, proof) => {
            const root = proof.applications.find((a) => a.id === proof.root.app)?.outputs[proof.root.output];
            return root?.kind === 'section-boundary' && root.plane === s.section?.plane;
          },
        },
      },
    );
    if (!checked.ok) throw new Error(checked.error);
    expect(sectionTraceCertificate(snapshot, recipe, checked.proof)?.events).toHaveLength(3);
    expect(checked.proof.applications.flatMap((a) => a.introduces)).toEqual([P]);
    // Reaching P again draws a proved chord; it does not create a second point.
    const closing = recipe.traceEvents.map((e, i) =>
      i === 1 ? { ...e, kind: 'join' as const, through: [N, P] as LineRef, target: P, edge: cap.rays[1].edge } : e,
    );
    expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents: closing }, checked.proof)?.events).toHaveLength(3);
    for (const traceEvents of [
      closing.slice(1),
      [closing[1], closing[0], closing[2]],
      [...closing, closing[0]],
      closing.map((e, i) => (i === 0 ? { ...e, edge: ['S', 'A'] as LineRef } : e)),
    ])
      expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents }, checked.proof)).toBeNull();
    expect(
      sectionTraceCertificate(snapshot, recipe, {
        ...checked.proof,
        applications: checked.proof.applications.filter((a) => a.rule !== 'construction.parallel-intersection'),
      }),
    ).toBeNull();
  });
});
