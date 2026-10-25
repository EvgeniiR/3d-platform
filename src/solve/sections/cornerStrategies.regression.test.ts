import { describe, expect, it } from 'vitest';
import { yieldSweep } from '../../test/sweep';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { radSub, RAD_ONE } from '../../math/rad';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { DEEP, sweepSize } from '../../test/deep.testSupport';
import { applicationCost } from '../claim/policy';
import { sectionGoalPolicy } from './goalPolicy';
import { sectionCapability } from '../rules/sectionSources';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import { application, ref } from '../claim/core.testSupport';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry, GoalProofPolicy, ProofContext, ProofSnapshot, RuleRegistry } from '../claim/types';
import { focusRules } from '../planning/focus';
import { definitionRegularBase } from '../rules/definitionRegular';
import { REGULAR_METRIC_RULES } from '../rules/regularMetric';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { parallelOnLine } from '../rules/angleMetric';
import { parallelPerpendicularTransfer } from '../rules/parallelTransport';
import { definitionBox } from '../rules/definitionBoxPrism';
import { PILOT_RULES } from '../rules/pilotRegistry';
import { SECTION_INCIDENCE_RULES } from '../rules/sectionIncidence';
import { SECTION_RATIO_RULES } from '../rules/sectionRatios';
import { SECTION_SHAPE_RULES } from '../rules/sectionShapes';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { incidenceNoncollinearPlane } from '../rules/incidenceSeparation';
import { positionNativeOutside, positionDivisionOutside } from '../rules/positions';
import { TRIANGLE_AREA_RULES } from '../rules/triangleArea';
import { cubeParallelReferenceCorners, pyramidMidpointDiagonalCorners } from './cornerStrategies';
import { prepareSection } from './prepare';
import { sectionBase, sectionInput } from './prepare.testSupport';
import { sectionTraceCertificate, pyramidCornerInventory } from './traceCertificate';
import type { SectionPlanRecipe } from './types';

const registry: RuleRegistry = [
  ...PILOT_RULES,
  incidenceNoncollinearPlane,
  positionNativeOutside,
  positionDivisionOutside,
  definitionBox,
  ...SECTION_INCIDENCE_RULES,
  ...SECTION_RATIO_RULES,
  ...SECTION_SHAPE_RULES,
  ...TRIANGLE_AREA_RULES,
  definitionRegularBase,
  ...REGULAR_METRIC_RULES,
  ...ELEMENTARY_METRIC_RULES,
  parallelOnLine,
  parallelPerpendicularTransfer,
];
/** Development-only boundary goal, deliberately distinct from production area/kind policy. */
const boundaryOnly: GoalProofPolicy = {
  id: 'test.section-boundary-only',
  accept: (s, proof) => {
    const app = proof.applications.find((a) => a.id === proof.root.app),
      claim = app?.outputs[proof.root.output];
    return claim?.kind === 'section-boundary' && claim.plane === s.section?.plane;
  },
};

/** Unit harness visits only this finite recipe's original focused proposers, without search/ranking. */
function replayRecipe(snapshot: ProofSnapshot, recipe: SectionPlanRecipe, context: ProofContext) {
  const rules = focusRules(snapshot, recipe.demands, registry, recipe.ruleIds);
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>();
  const applied = new Set<string>();
  let root: EvidenceRef | undefined,
    charges = 0;
  for (let round = 0; round < recipe.demands.length && !root; round++) {
    let progress = false;
    for (const rule of rules) {
      const view = { snapshot, facts: [...facts.values()], spend: () => ++charges < 250000 };
      for (const proposal of rule.propose(view)) {
        const key = stableKey(proposal.binding);
        if (applied.has(key)) continue;
        const premises = proposal.premises.map((k) => facts.get(k)!.claim);
        const checked = rule.check(snapshot, proposal.binding, premises);
        expect(checked, key).not.toBeNull();
        applied.add(key);
        if (checked!.outputs.every((c) => facts.has(factKey(c)))) continue;
        const app = application(
          snapshot,
          proposal.binding,
          proposal.premises.map((k) => evidence.get(k)!),
          checked!.outputs,
          checked!.introduces,
        );
        apps.set(app.id, app);
        checked!.outputs.forEach((claim, i) => {
          const key = factKey(claim);
          if (!facts.has(key)) {
            facts.set(key, { key, claim });
            evidence.set(key, ref(app, i));
          }
          if (claim.kind === 'section-boundary') root = ref(app, i);
        });
        progress = true;
      }
    }
    if (!progress) break;
  }
  if (!root) {
    const aliases = Object.keys(recipe.auxiliaries);
    const compact = (value: unknown) =>
      JSON.stringify(value, (_k, v) =>
        typeof v === 'bigint' ? String(v) : typeof v === 'string' && aliases.includes(v) ? `aux${aliases.indexOf(v)}` : v,
      );
    throw new Error(
      `Unresolved demands: ${recipe.demands
        .filter((d) => !applied.has(stableKey(d.binding)))
        .map((d) => compact(d.binding))
        .join('\n')}; charges=${charges}`,
    );
  }
  const used = new Set<string>();
  const visit = (ref: EvidenceRef) => {
    if (used.has(ref.app)) return;
    used.add(ref.app);
    apps.get(ref.app)!.premises.forEach(visit);
  };
  visit(root);
  const candidate = { root, applications: [...used] },
    store = Object.fromEntries(apps);
  const limits = {
    auxiliaries: Object.keys(recipe.auxiliaries).length - recipe.goalCorners.length,
    goalCorners: recipe.goalCorners.length,
  };
  const answer = replay(snapshot, candidate, store, registry, limits, SECTION_AUTHORITY, {
    context,
    goalPolicy: boundaryOnly,
  });
  if (!answer.ok) throw new Error(answer.error);
  expect(answer).toMatchObject({ ok: true });
  return { proof: answer.proof, candidate, store, charges };
}

function checkStructuralPremises(snapshot: ProofSnapshot, apps: readonly Application[], store: Readonly<Record<string, Application>>) {
  for (const app of apps.filter((a) => ['incidence.noncollinear-plane', 'position.division-outside'].includes(a.rule))) {
    const rule = registry.find((r) => r.id === app.rule)!;
    const premises = app.premises.map((r) => store[r.app].outputs[r.output]);
    for (let i = 0; i < premises.length; i++)
      expect(
        rule.check(
          snapshot,
          app.binding,
          premises.filter((_, j) => i !== j),
        ),
      ).toBeNull();
  }
}

describe('finite headline section corner recipes', () => {
  it('replays five charged corners and the complete six-face boundary from original source authority', () => {
    const task = prepareSection({ ...sectionInput(), chapter: 'polyhedra' }, 'section', cubeParallelReferenceCorners);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw new Error(task.reason);
    const { snapshot, recipe } = task.plans[0];
    const { proof, candidate, store } = replayRecipe(snapshot, recipe, task.context);
    expect(proof.applications.flatMap((a) => a.introduces).sort()).toEqual(recipe.goalCorners.map((p) => p.point).sort());
    const certificate = sectionTraceCertificate(snapshot, recipe, proof);
    expect(certificate?.events).toHaveLength(6);
    expect(certificate?.context).toEqual(task.context);
    expect(sectionGoalPolicy(snapshot, task.context).accept(snapshot, proof)).toBe(false);
    expect(
      replay(snapshot, candidate, store, registry, { auxiliaries: 0, goalCorners: 4 }, SECTION_AUTHORITY, {
        context: task.context,
        goalPolicy: boundaryOnly,
      }).ok,
    ).toBe(false);
    expect(proof.cost).toBe(
      proof.applications.reduce(
        (n, a) =>
          n +
          applicationCost(
            registry.find((r) => r.id === a.rule)!,
            a,
            task.context,
          ),
        0,
      ),
    );
    expect(
      proof.applications
        .filter((a) => a.introduces.length)
        .reduce(
          (n, a) =>
            n +
            applicationCost(
              registry.find((r) => r.id === a.rule)!,
              a,
              task.context,
            ),
          0,
        ),
    ).toBe(10);
    expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents: recipe.traceEvents.slice(1) }, proof)).toBeNull();
    expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents: [...recipe.traceEvents].reverse() }, proof)).toBeNull();
    expect(
      sectionTraceCertificate(
        snapshot,
        { ...recipe, traceEvents: recipe.traceEvents.map((e, i) => (i ? e : { ...e, carrier: recipe.question.plane })) },
        proof,
      ),
    ).toBeNull();
    expect(
      sectionTraceCertificate(
        snapshot,
        { ...recipe, traceEvents: recipe.traceEvents.map((e, i) => (i ? e : { ...e, edge: ['A', 'C'] })) },
        proof,
      ),
    ).toBeNull();
    const noBoundary = proof.applications.find((a) => a.rule === 'incidence.noncollinear-plane')!;
    expect(sectionTraceCertificate(snapshot, recipe, { ...proof, root: ref(noBoundary) })).toBeNull();
    expect(proof.applications.filter((a) => a.rule === 'section.thales')).toHaveLength(5);
    expect(proof.applications.some((a) => a.rule === 'section.thales-converse')).toBe(true);
    expect(proof.applications.some((a) => a.rule === 'incidence.noncollinear-plane')).toBe(true);
    expect(proof.applications.some((a) => a.rule === 'position.division-outside')).toBe(true);
    expect(recipe.ruleIds.some((id) => /^(metric|area)\./.test(id))).toBe(false);
    checkStructuralPremises(snapshot, proof.applications, store);
  });
  it(
    'keeps every native orbit finite and replays representatives with reversed source carriers and exact scales',
    async () => {
      const input = sectionInput(),
        base = sectionBase(input),
        figure = base.figure!;
      if (figure.kind !== 'box') throw new Error('Expected cube');
      const faces = sectionNativeFaces(figure);
      const neighbors = (point: string) =>
        new Set(faces.flatMap((f) => f.flatMap((p, i) => (p === point ? [f[(i + 1) % 4], f[(i + 3) % 4]] : []))));
      // Every prepared task also pays for open generation (about 3 s), so the default tier samples the 48-member orbit
      // structurally: each face twice, one member per walking direction, and every start corner on both directions across the
      // six faces. DEEP runs all 48.
      const sampled = (face: number, start: number, step: number) => DEEP || start === (face + (step === 1 ? 0 : 2)) % 4;
      let count = 0,
        checked = 0;
      for (const [faceIndex, face] of faces.entries())
        for (let start = 0; start < 4; start++)
          for (const step of [1, -1]) {
            const member = count++;
            if (!sampled(faceIndex, start, step)) continue;
            await yieldSweep();
            const [A, B, C] = [0, 1, 2].map((i) => face[(start + step * i + 4) % 4]);
            const A1 = [...neighbors(A)].find((p) => !face.includes(p))!,
              C1 = [...neighbors(C)].find((p) => !face.includes(p))!;
            const scene = structuredClone(input.scene!);
            scene.points.find((p) => p.id === 'K')!.def = { kind: 'on-line', a: A1, b: A, t: '2/3' };
            const task = prepareSection(
              {
                ...assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', C1, B, A1] } } }),
                method: 'traces',
                chapter: 'polyhedra',
              },
              'section',
              cubeParallelReferenceCorners,
            );
            expect(task.status).toBe('ready');
            if (task.status !== 'ready') throw new Error(task.reason);
            const { snapshot, recipe } = task.plans[0];
            expect(Object.keys(recipe.auxiliaries)).toHaveLength(5);
            expect(recipe.demands.length).toBeLessThan(110);
            expect(recipe.ruleIds).not.toContain('construction.foot-line');
            expect(SECTION_AUTHORITY.validate(snapshot)).toBe(true);
            if (DEEP ? member % 8 === 0 || member === 47 : checked % 4 === 0) {
              const { proof } = replayRecipe(snapshot, recipe, task.context);
              expect(sectionTraceCertificate(snapshot, recipe, proof)?.context.method).toBe('traces');
            }
            checked++;
          }
      expect(count).toBe(48);
      expect(checked).toBe(sweepSize(12, 48));
      for (const [t, size] of [
        ['1/2', '1'],
        ['3/4', 'sqrt(2)'],
        ['sqrt(2)/2', '2'],
      ]) {
        const task = prepareSection({ ...sectionInput('cube', t, size), chapter: 'polyhedra' }, 'section', cubeParallelReferenceCorners);
        if (task.status !== 'ready') throw new Error(task.reason);
        const { snapshot, recipe } = task.plans[0],
          cap = sectionCapability(snapshot)!;
        if (cap.family !== 'cube-parallel-triangle') throw new Error('Expected cube capability');
        const { proof } = replayRecipe(snapshot, recipe, task.context);
        const claims = new Set(proof.applications.flatMap((a) => a.outputs.map(factKey)));
        const r = cap.roles;
        const expected = [
          [r.A, r.B, q(t)],
          [r.B, r.C, radSub(RAD_ONE, q(t))],
          [r.C, r.C1, q(t)],
          [r.D1, r.C1, q(t)],
          [r.A1, r.D1, radSub(RAD_ONE, q(t))],
        ] as const;
        for (const [a, b, share] of expected) {
          const point = recipe.goalCorners.find((p) => p.edge.includes(a) && p.edge.includes(b))!.point;
          expect(claims.has(factKey({ kind: 'division', point, a, b, t: share }))).toBe(true);
        }
      }
    },
    sweepSize(120_000, 360_000),
  );
  it('accepts a directly defined equal-edge box through the same theorem recipe', () => {
    const scene = templateScene('box', { a: '2', b: '2', c: '2' });
    scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/3' } });
    const input = assembleSolveInput({ scene, slots: { plane: { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] } } });
    const task = prepareSection({ ...input, chapter: 'polyhedra' }, 'section', cubeParallelReferenceCorners);
    if (task.status !== 'ready') throw new Error(task.reason);
    replayRecipe(task.plans[0].snapshot, task.plans[0].recipe, task.context);
  });
  it('declines unsupported families, contacts, unequal boxes and unmapped routes', () => {
    const unequal = templateScene('box', { a: '2', b: '3', c: '2' });
    unequal.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '1/3' } });
    // The cube recipe declines an unequal box. The task may still be ready: open generation builds its plans from the given
    // face traces and needs no equal edges, so every plan it offers must come from that source and none from the cube recipe.
    const unequalTask = prepareSection(
      assembleSolveInput({ scene: unequal, slots: { plane: { form: 'parallel-plane', refs: ['K', 'A1', 'B', 'C1'] } } }),
      'section',
      cubeParallelReferenceCorners,
    );
    expect(unequalTask.status === 'ready' ? unequalTask.plans.filter((plan) => !plan.recipe.id.startsWith('section.source.')) : []).toEqual(
      [],
    );
    for (const t of ['-1', '0', '1', '2'])
      expect(prepareSection(sectionInput('cube', t), 'section', cubeParallelReferenceCorners).status).not.toBe('ready');
    expect(prepareSection(sectionInput('pyramid'), 'section', cubeParallelReferenceCorners).status).not.toBe('ready');
    expect(
      prepareSection({ ...sectionInput(), route: { kind: 'traces', sections: [] } }, 'section', cubeParallelReferenceCorners).status,
    ).not.toBe('ready');
  });
  it('replays the pyramid midpoint-diagonal boundary with three paid auxiliaries and two relative corners', () => {
    const task = prepareSection({ ...sectionInput('pyramid'), chapter: 'polyhedra' }, 'section', pyramidMidpointDiagonalCorners);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw new Error(task.reason);
    const { snapshot, recipe } = task.plans[0],
      cap = task.capability;
    if (cap.family !== 'pyramid-midpoint-diagonal') throw new Error('Expected pyramid');
    const { proof, candidate, store } = replayRecipe(snapshot, recipe, task.context);
    expect(sectionTraceCertificate(snapshot, recipe, proof)?.events).toHaveLength(2);
    expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents: [...recipe.traceEvents].reverse() }, proof)).toBeNull();
    expect(sectionTraceCertificate(snapshot, { ...recipe, traceEvents: recipe.traceEvents.slice(1) }, proof)).toBeNull();
    expect(
      sectionTraceCertificate(
        snapshot,
        { ...recipe, traceEvents: recipe.traceEvents.map((e, i) => (i ? { ...e, carrier: recipe.traceEvents[0].carrier } : e)) },
        proof,
      ),
    ).toBeNull();
    expect(
      replay(snapshot, candidate, store, registry, { auxiliaries: 2, goalCorners: 2 }, SECTION_AUTHORITY, {
        context: task.context,
        goalPolicy: boundaryOnly,
      }).ok,
    ).toBe(false);
    expect(
      replay(snapshot, candidate, store, registry, { auxiliaries: 3, goalCorners: 1 }, SECTION_AUTHORITY, {
        context: task.context,
        goalPolicy: boundaryOnly,
      }).ok,
    ).toBe(false);
    expect(Object.keys(recipe.auxiliaries)).toHaveLength(5);
    expect(recipe.goalCorners).toHaveLength(2);
    expect(proof.applications.flatMap((a) => a.introduces)).toHaveLength(5);
    const claims = new Set(proof.applications.flatMap((a) => a.outputs.map(factKey)));
    const P = recipe.goalCorners.find((p) => p.edge.includes(cap.roles.A))!.point;
    const N = recipe.goalCorners.find((p) => p.edge.includes(cap.roles.D))!.point;
    expect(claims.has(factKey({ kind: 'division', point: P, a: cap.roles.S, b: cap.roles.A, t: q('1/3') }))).toBe(true);
    expect(claims.has(factKey({ kind: 'division', point: N, a: cap.roles.S, b: cap.roles.D, t: q('1/2') }))).toBe(true);
    expect(proof.applications.some((a) => a.rule === 'section.thales-nonparallel')).toBe(true);
    expect(proof.applications.some((a) => a.rule === 'section.triangle-scale')).toBe(true);
    expect(proof.applications.some((a) => a.rule === 'section.division-solve')).toBe(true);
    if (snapshot.figure?.kind !== 'regular-pyramid') throw new Error('Expected pyramid source');
    const inventory = pyramidCornerInventory(cap.roles, snapshot.figure),
      T = inventory.points.T;
    expect(T).toBeDefined();
    expect(recipe.ruleIds.some((id) => /^(metric|area)\./.test(id))).toBe(false);
    expect(proof.applications.some((a) => a.rule === 'incidence.noncollinear-plane')).toBe(true);
    expect(proof.applications.some((a) => a.outputs.some((c) => c.kind === 'triangle-area-sq'))).toBe(false);
    checkStructuralPremises(snapshot, proof.applications, store);
    expect(
      proof.applications
        .filter((a) => a.introduces.length)
        .reduce(
          (n, a) =>
            n +
            applicationCost(
              registry.find((r) => r.id === a.rule)!,
              a,
              task.context,
            ),
          0,
        ),
    ).toBe(10);
    expect(sectionGoalPolicy(snapshot, task.context).accept(snapshot, proof)).toBe(false);
  });
  // The default tier replays orbits 0, 5 and 8 (both walking directions, both sizes, and the authored midpoint named `0`); `DEEP=1` replays all nine.
  it.each(Array.from({ length: 9 }, (_, i) => i).filter((i) => DEEP || [0, 5, 8].includes(i)))(
    'replays pyramid native midpoint-diagonal orbit %i with explicit trace context',
    (index) => {
      const ring = ['A', 'B', 'C', 'D'],
        at = index % 4,
        step = index < 4 ? 1 : -1,
        midpoint = index === 8 ? '0' : 'M';
      const B = ring[at],
        C = ring[(at + step + 4) % 4],
        D = ring[(at + 2) % 4];
      const scene = templateScene('pyramid', { a: index % 2 ? 'sqrt(2)' : '2', h: index % 2 ? '3/2' : '5', n: '4' });
      scene.points.push({ id: midpoint, name: 'Authored midpoint', role: 'aux', def: { kind: 'midpoint', a: B, b: 'S' } });
      const input = assembleSolveInput({ scene, slots: { plane: { form: 'parallel-line', refs: [C, midpoint, D, B] } } });
      const task = prepareSection({ ...input, chapter: 'polyhedra', method: 'traces' }, 'section', pyramidMidpointDiagonalCorners);
      if (task.status !== 'ready') throw new Error(task.reason);
      const { snapshot, recipe } = task.plans[0];
      expect(Object.keys(recipe.auxiliaries)).toHaveLength(5);
      const { proof } = replayRecipe(snapshot, recipe, task.context);
      expect(proof.applications.flatMap((a) => a.introduces)).toHaveLength(5);
      expect(sectionTraceCertificate(snapshot, recipe, proof)?.context).toEqual(task.context);
    },
  );
});
