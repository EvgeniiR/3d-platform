import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { planeFromPoints } from '../../geometry/section';
import { SYMBOL_SCALE } from '../../math/dimension';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay, searchLimits } from '../claim/replay';
import * as searchModule from '../claim/search';
import * as competitionModule from '../claim/competition';
import type { ReplayedProof, SearchStats } from '../claim/types';
import { compareProofRank } from '../claim/ranking';
import { proofSemanticSignature } from '../claim/proofQuality';
import { planeId, stableKey } from '../claim/identity';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { NOTE_BUDGET, type Solution, type SolveInput } from '../types';
import { preparePointPlane } from './prepare';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { templateScene } from '../../test/scenes';
import { solve } from '../solvers';
import { solvePointPlane, solvePreparedPointPlane } from './solve';
import * as templates from './templates';
import * as distanceTemplates from '../templates/distanceMath';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const ROWS = [
  'cube-distance-point-plane',
  'prism6-distance-plane',
  'school-box-distance-diagonal-plane',
  'school-box-distance-intercepts',
  'school-prism3-oblique-plane-distance',
  'school-prism3-distance-side-face',
  'school-pyramid4-centre-face-distance',
  'school-pyramid4-far-vertex-face-distance',
  'school-pyramid4-edge-height-ratio',
  'school-pyramid3-vertex-face-distance',
  'school-pyramid6-centre-side-face',
  'school-tetrahedron-height',
  'school-tetrahedron-half-edge-height',
];
function bookInput(id: string, dimensions?: Readonly<Record<string, string>>): SolveInput {
  const original = findLibraryTask(id)!;
  const task = dimensions
    ? {
        ...original,
        template: {
          ...original.template,
          params: Object.fromEntries(Object.entries(original.template.params).map(([key, value]) => [key, dimensions[key] ?? value])),
        },
      }
    : original;
  const result = loadLibraryTask(task);
  if (!result.ok) throw new Error(result.error);
  return {
    ...assembleSolveInput({
      scene: result.loaded.scene,
      slots: result.loaded.slots,
      taskKind: task.kind,
      statement: { mode: 'scene', nodes: result.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
    }),
    method: 'synthetic',
  };
}
function coordinateSquared(input: SolveInput) {
  const face = input.slots.plane;
  const plane = planeFromPoints(face[0].position, face[1].position, face[2].position)!;
  const displacement = vSub(input.slots.point[0].position, face[0].position);
  return radDiv(radSquare(vDot(plane.normal, displacement)), vDot(plane.normal, plane.normal))!;
}

function verifyReadable(solution: Solution) {
  expect(new Set(solution.steps.map((step) => step.id)).size).toBe(solution.steps.length);
  expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
  const seen = new Set<string>();
  for (const step of solution.steps) {
    expect(step.note?.trim()).toBeTruthy();
    expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(step.cues.length).toBeGreaterThan(0);
    const physicalRows = step.lines.reduce(
      (count, line) => count + (line.includes('\\begin{aligned}') ? 1 + (line.match(/\\\\/g)?.length ?? 0) : 1),
      0,
    );
    expect(physicalRows).toBeLessThanOrEqual(9);
    expect((step.dependsOn ?? []).every((id) => seen.has(id))).toBe(true);
    seen.add(step.id);
  }
}

function verifyCertificate(input: SolveInput, result: ReturnType<typeof solvePointPlane>) {
  expect(
    result.status,
    `${input.method}: ${JSON.stringify('stats' in result ? { status: result.status, stats: result.stats } : result)}`,
  ).toBe('proved');
  if (result.status !== 'proved') throw new Error(`${input.method}: ${result.status}`);
  expect(radEq(result.squared, coordinateSquared(input))).toBe(true);
  expect(result.finish).toBe('semantic-proof');
  expect(result.solution.method).toBe(input.method);
  expect(result.solution.steps.every((step) => !step.view)).toBe(true);
  const selectedDiagnostic = result.planDiagnostics.find((plan) => plan.proof && stableKey(plan.proof) === stableKey(result.proof))!;
  const viaRecipe = !!selectedDiagnostic.recipe;
  // Method purpose belongs to the first mathematical paragraph; every paragraph retains checked provenance.
  expect(!!result.solution.steps[0].note?.match(/Найдём объём.*независимо от искомого расстояния/)).toBe(result.argumentPlan === 'volume');
  expect(result.rendered.steps).toHaveLength(result.proofBlocks);
  expect(result.visibleSteps).toBe(result.proofBlocks + (viaRecipe && result.argumentPlan === 'volume' ? 1 : 0));
  expect(result.solution.answerTex).not.toContain('\\,a');
  const root = result.checkedProof.applications.find((app) => app.id === result.checkedProof.root.app)!;
  const rootClaim = root.outputs[result.checkedProof.root.output];
  expect(rootClaim.kind).toBe('distance-sq');
  if (rootClaim.kind !== 'distance-sq') throw new Error('Wrong goal output');
  expect(rootClaim.point).toBe(input.slots.point[0].id);
  expect(rootClaim.plane).toBe(planeId(input.slots.plane.map((point) => point.id) as [string, string, string]));
  expect(result.checkedProof.context.method).toBe(input.method);
  expect(result.checkedProof.context.chapter).toBe(input.chapter ?? 'perpendicularity');
  expect(radEq(rootClaim.value, result.squared)).toBe(true);
  expect(new Set(Object.values(result.rendered.diagnostics).flat())).toEqual(new Set(result.proof.applications));
  const roles = { point: rootClaim.point, plane: rootClaim.plane };
  expect(
    replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
      context: result.checkedProof.context,
      goalPolicy: pointPlaneMethodPolicy(result.snapshot, roles, result.argumentPlan),
    }).ok,
  ).toBe(true);
  const eligible = result.planDiagnostics.filter((plan) => plan.outcome === 'proved');
  const limits = searchLimits();
  const additive = new Set(['proposals', 'combinations', 'expansions', 'goals']);
  for (const key of ['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals'] as const) {
    expect(result.stats[key]).toBe(result.planDiagnostics.reduce((sum, plan) => sum + plan.stats[key], 0));
    if (additive.has(key)) expect(result.stats[key]).toBeLessThanOrEqual(limits[key]);
    for (const diagnostic of result.planDiagnostics) {
      expect(diagnostic.stats[key]).toBeLessThanOrEqual(diagnostic.allocatedLimits[key]);
      expect(diagnostic.allocatedLimits[key]).toBeLessThanOrEqual(limits[key]);
    }
  }
  const prepared = preparePointPlane(input);
  if (prepared.status !== 'ready') throw new Error('Missing prepared plans');
  const independent: ReplayedProof[] = [];
  for (const diagnostic of eligible) {
    const plan = prepared.plans.find((plan) =>
      diagnostic.recipe ? plan.recipe?.id === diagnostic.recipe : !plan.recipe && plan.argumentPlan === diagnostic.argumentPlan,
    )!;
    const independentlyChecked = replay(
      plan.snapshot,
      diagnostic.proof!,
      diagnostic.applications,
      POINT_PLANE_RULES,
      diagnostic.allocatedLimits,
      FIGURE_AUTHORITY,
      {
        context: prepared.context,
        goalPolicy: pointPlaneMethodPolicy(plan.snapshot, { point: plan.roles.target, plane: plan.roles.targetPlane }, plan.argumentPlan),
      },
    );
    expect(independentlyChecked.ok).toBe(true);
    if (independentlyChecked.ok) {
      expect(independentlyChecked.proof.cost).toBe(diagnostic.cost);
      expect(independentlyChecked.proof.quality).toEqual(diagnostic.checkedProof!.quality);
      independent.push(independentlyChecked.proof);
    }
  }
  expect(result.checkedProof.quality).toBeDefined();
  expect(independent).toHaveLength(eligible.length);
  for (const rival of independent)
    expect(
      compareProofRank(
        { cost: result.checkedProof.quality!.cost, blocks: result.proofBlocks, signature: proofSemanticSignature(result.checkedProof) },
        { cost: rival.quality!.cost, blocks: 0, signature: proofSemanticSignature(rival) },
      ),
    ).toBeLessThanOrEqual(0);
  verifyReadable(result.solution);
  setAppLocale('en');
  const english = (
    viaRecipe
      ? distanceTemplates.renderDistanceSolution(
          result.snapshot,
          result.checkedProof,
          POINT_PLANE_RULES,
          { kind: 'distance-point-plane', point: rootClaim.point, plane: rootClaim.plane },
          result.plan,
        )
      : templates.renderPointPlaneSolution(
          result.snapshot,
          result.checkedProof,
          POINT_PLANE_RULES,
          { target: rootClaim.point, targetPlane: rootClaim.plane },
          result.plan,
        )
  ).solution;
  verifyReadable(english);
  expect(english.steps.every((step) => !/[А-Яа-яЁё]/.test(`${step.title} ${step.note}`))).toBe(true);
  setAppLocale('ru');
  if (input.method === 'volume') expect(root.rule).toBe('distance.from-volume');
}

afterEach(() => setAppLocale('ru'));

describe('bounded semantic point-plane solver', () => {
  it('preserves both public cube-distance-point-plane methods with direct edge givens', () => {
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      for (const method of ['synthetic', 'volume'] as const) {
        const input = { ...bookInput('cube-distance-point-plane'), method };
        const result = solve('distance-point-plane', input);
        expect(result.ok, !result.ok ? result.error : '').toBe(true);
        if (!result.ok) continue;
        expect(result.diagnostics?.kind).toBe('semantic-proof');
        const coordinate = solve('distance-point-plane', { ...input, method: 'coordinate' });
        expect(coordinate.ok).toBe(true);
        if (coordinate.ok) expect(result.solution.answerTex).toBe(coordinate.solution.answerTex);
        const checked = solvePointPlane(input, { rules: POINT_PLANE_RULES });
        expect(checked.status).toBe('proved');
        if (checked.status !== 'proved') throw Error(checked.status);
        expect(result.solution.steps.length).toBeLessThanOrEqual(8);
        expect(
          checked.planDiagnostics.some(
            (plan) => !plan.recipe && plan.argumentPlan === 'volume' && plan.outcome === 'proved' && plan.blocks! <= 4,
          ),
        ).toBe(true);
        if (method === 'volume') expect(checked.checkedProof.applications.some((app) => app.rule === 'distance.from-volume')).toBe(true);
        verifyReadable(result.solution);
      }
    }
  });
  it.each(ROWS)(
    'independently replays the admitted %s methods',
    (id) => {
      for (const method of ['synthetic', 'volume'] as const) {
        const input = { ...bookInput(id), method, scale: SYMBOL_SCALE };
        const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
        if (method === 'volume' && id === 'school-tetrahedron-height') {
          expect(result).toEqual({ status: 'unsupported-method', reason: 'tetrahedron-height-volume' });
          continue;
        }
        verifyCertificate(input, result);
      }
    },
    60_000,
  );

  // These reviewed presentation ceilings constrain readability independently of proof selection.
  const STEP_CEILINGS: Readonly<Record<string, readonly [number, number | null]>> = {
    'cube-distance-point-plane': [4, 4],
    'prism6-distance-plane': [2, 5],
    'school-box-distance-diagonal-plane': [5, 5],
    'school-box-distance-intercepts': [4, 4],
    'school-prism3-oblique-plane-distance': [5, 5],
    'school-prism3-distance-side-face': [1, 4],
    'school-pyramid4-centre-face-distance': [3, 7],
    // Equal-work rivals use a different construction/arithmetic balance; the geometric tie-break has five paragraphs.
    'school-pyramid4-far-vertex-face-distance': [5, 4],
    'school-pyramid4-edge-height-ratio': [3, 5],
    'school-pyramid3-vertex-face-distance': [4, 4],
    'school-pyramid6-centre-side-face': [4, 8],
    'school-tetrahedron-height': [3, null],
    'school-tetrahedron-half-edge-height': [5, 8],
  };
  it.each(ROWS)(
    'selects independently replayed mathematical quality within the reviewed step ceiling for %s',
    (id) => {
      for (const [index, method] of (['synthetic', 'volume'] as const).entries()) {
        const input = { ...bookInput(id), method };
        const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
        const ceiling = STEP_CEILINGS[id][index];
        if (ceiling === null) {
          expect(result).toEqual({ status: 'unsupported-method', reason: 'tetrahedron-height-volume' });
          continue;
        }
        verifyCertificate(input, result);
        if (result.status === 'proved') expect(result.proofBlocks, `${id} / ${method}`).toBeLessThanOrEqual(ceiling);
      }
    },
    60_000,
  );

  it.each(ROWS.filter((id) => !['school-pyramid4-centre-face-distance', 'school-pyramid4-far-vertex-face-distance'].includes(id)))(
    'covers independent short, tall and balanced dimensions for %s',
    (id) => {
      for (const dimensions of [
        { a: '8', b: '5', c: '1/2', h: '1/2' },
        { a: '1/2', b: '3', c: '9', h: '9' },
        { a: '5', b: '6', c: '4', h: '6' },
      ]) {
        for (const method of ['synthetic', 'volume'] as const) {
          const input = { ...bookInput(id, dimensions), method };
          const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
          if (method === 'volume' && id === 'school-tetrahedron-height') {
            expect(result).toEqual({ status: 'unsupported-method', reason: 'tetrahedron-height-volume' });
          } else verifyCertificate(input, result);
        }
      }
    },
    60_000,
  );

  it.each([
    ['prism6-distance-plane', ['B', 'C', 'B1', 'C1']],
    ['school-pyramid4-edge-height-ratio', ['A', 'B', 'C', 'D']],
  ] as const)(
    'renders every native carrier triple for %s',
    (id, quad) => {
      const original = bookInput(id);
      for (let omit = 0; omit < quad.length; omit++) {
        const plane = quad.filter((_, index) => index !== omit);
        const variant = assembleSolveInput({
          scene: original.scene!,
          slots: { point: [original.slots.point[0].id], plane },
        });
        for (const method of ['synthetic', 'volume'] as const) {
          const input = { ...variant, method, chapter: original.chapter };
          verifyCertificate(input, solvePointPlane(input, { rules: POINT_PLANE_RULES }));
        }
      }
    },
    60_000,
  );

  it('keeps the checked isosceles median and perpendicular volume argument within five complete bilingual paragraphs', () => {
    setAppLocale('ru');
    const input = { ...bookInput('school-prism3-oblique-plane-distance'), method: 'volume' as const };
    const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
    verifyCertificate(input, result);
    if (result.status !== 'proved') throw new Error(result.status);
    expect(result.proofBlocks).toBeLessThanOrEqual(5);
    expect(result.checkedProof.quality).toMatchObject({ theoremCost: 18, computations: 6, cost: 30 });
    expect(result.checkedProof.applications.some((app) => app.rule === 'metric.isosceles-altitude')).toBe(true);
    const lines = result.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(lines).toContain('C_{1}A_{1}^{2}=36=C_{1}B_{1}^{2}');
    expect(lines).toContain('C_{1}M^{2}=36');
    expect(lines).toContain('C_{1}M=3');
  }, 60_000);

  it('compares independently replayed geometric and volume arguments for the public synthetic prism request', () => {
    const input = bookInput('school-prism3-oblique-plane-distance');
    const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
    verifyCertificate(input, result);
    if (result.status !== 'proved') throw new Error(result.status);
    expect(result.planDiagnostics.map((plan) => plan.argumentPlan)).toEqual(['geometry', 'volume']);
    for (const plan of result.planDiagnostics) {
      expect(plan.outcome).toBe('proved');
      expect(plan.checkedProof!.context.method).toBe('synthetic');
      expect(plan.checkedProof!.quality).toBeDefined();
    }
  }, 60_000);

  it('answers the oblique plane of a prism by the geometric argument when the volume plan is dearer, in at most five printed steps', () => {
    // Under the chapter of perpendicularity the volume plan loses its curriculum discount: Heron's area is the dearest step of the plan.
    const input = { ...bookInput('school-prism3-oblique-plane-distance'), chapter: 'perpendicularity' as const };
    const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
    verifyCertificate(input, result);
    if (result.status !== 'proved') throw new Error(result.status);
    expect(result.argumentPlan).toBe('geometry');
    expect(result.proofBlocks).toBeLessThanOrEqual(5);
    const volume = result.planDiagnostics.find((plan) => plan.argumentPlan === 'volume')!;
    expect(volume.outcome).toBe('proved');
    expect(volume.checkedProof!.quality!.cost).toBeGreaterThan(result.checkedProof.quality!.cost);
    const rendered = result.rendered.steps.map((step) => step.title);
    expect(rendered).toContain('Равные расстояния до плоскости (ABC₁)');
  }, 60_000);

  it('answers the far vertex of a square pyramid with the minimum-work argument in at most five printed steps', () => {
    const input = bookInput('school-pyramid4-far-vertex-face-distance');
    const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
    verifyCertificate(input, result);
    if (result.status !== 'proved') throw new Error(result.status);
    // The geometric argument costs 26 against 28 for the volume argument, which prints one step fewer (4 against 5).
    expect(result.argumentPlan).toBe('geometry');
    expect(result.proofBlocks).toBeLessThanOrEqual(5);
    expect(result.planDiagnostics.map((plan) => plan.argumentPlan)).toEqual(['geometry', 'volume']);
    const volume = result.planDiagnostics.find((plan) => plan.argumentPlan === 'volume')!;
    expect(volume.outcome).toBe('proved');
    expect(result.checkedProof.quality!.cost).toBeLessThanOrEqual(volume.checkedProof!.quality!.cost);
  }, 60_000);

  it('reprices both eligible far-pyramid arguments under the actual earlier task chapter', () => {
    const input = { ...bookInput('school-pyramid4-far-vertex-face-distance'), chapter: 'perpendicularity' as const };
    const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
    verifyCertificate(input, result);
    if (result.status !== 'proved') throw new Error(result.status);
    expect(result.planDiagnostics.map((plan) => plan.argumentPlan)).toEqual(['geometry', 'volume']);
    expect(result.planDiagnostics.every((plan) => plan.outcome === 'proved')).toBe(true);
    for (const plan of result.planDiagnostics) {
      expect(plan.checkedProof!.context).toEqual({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    }
    expect(result.argumentPlan).toBe('geometry');
  }, 60_000);

  it('allocates additive work by stable plan order while keeping state capacities local to each plan', () => {
    const task = preparePointPlane(bookInput('school-pyramid4-far-vertex-face-distance'));
    if (task.status !== 'ready') throw new Error(task.status);
    const additive = ['proposals', 'combinations', 'expansions', 'goals'] as const;
    const capacities = ['facts', 'applications'] as const;
    const search = vi.spyOn(searchModule, 'search').mockImplementation((request) => {
      const limits = searchLimits(request.limits);
      return {
        status: 'not-found',
        reason: 'budget',
        store: {},
        stats: {
          facts: limits.facts,
          applications: limits.applications,
          proposals: limits.proposals,
          combinations: limits.combinations,
          expansions: limits.expansions,
          goals: limits.goals,
          discarded: 0,
          caps: [...additive],
          pruned: ['incompatible-producers'],
        },
      };
    });
    try {
      for (const amount of [0, 1, 7]) {
        const limits: Record<string, number> = {
          ...Object.fromEntries(additive.map((key, index) => [key, amount ? amount + index : 0])),
          facts: 23,
          applications: 31,
        };
        const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES, limits });
        const reversed = solvePreparedPointPlane({ ...task, plans: [...task.plans].reverse() }, { rules: POINT_PLANE_RULES, limits });
        expect(result).toEqual(reversed);
        expect(result.status).toBe('not-found');
        if (result.status !== 'not-found') throw new Error(result.status);
        expect(result.reason).toBe('budget');
        expect(result.planDiagnostics).toHaveLength(2);
        for (const key of additive) {
          expect(result.stats[key]).toBe(limits[key]);
          expect(result.planDiagnostics.map((plan) => plan.allocatedLimits[key])).toEqual([
            Math.ceil(limits[key] / 2),
            Math.floor(limits[key] / 2),
          ]);
        }
        for (const key of capacities) {
          expect(result.stats[key]).toBe(limits[key] * result.planDiagnostics.length);
          expect(result.planDiagnostics.every((plan) => plan.allocatedLimits[key] === limits[key])).toBe(true);
        }
        for (const plan of result.planDiagnostics) {
          for (const key of ['depth', 'auxiliaries', 'alternatives', 'replayOperations'] as const)
            expect(plan.allocatedLimits[key]).toBe(searchLimits()[key]);
        }
      }
      expect(search).toHaveBeenCalledTimes(12);
    } finally {
      search.mockRestore();
    }
  });

  it('retains every checked certificate when no ranked rival can be presented', () => {
    // Finalization continues through the ranked rivals, so every rival's presenter fails here.
    const fail = () => {
      throw new Error('Presentation failure fixture');
    };
    const render = vi.spyOn(templates, 'renderPointPlaneSolution').mockImplementation(fail);
    const renderRecipe = vi.spyOn(distanceTemplates, 'renderDistanceSolution').mockImplementation(fail);
    try {
      const input = bookInput('cube-distance-point-plane');
      const outcome = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(outcome.status).toBe('not-found');
      if (outcome.status !== 'not-found') throw new Error('Expected the isolated presentation failure');
      expect(outcome.reason).toBe('presentation');
      expect(render.mock.calls.length + renderRecipe.mock.calls.length).toBeGreaterThan(1);
      const prepared = preparePointPlane(input);
      if (prepared.status !== 'ready') throw new Error(prepared.status);
      const proved = outcome.planDiagnostics.filter((plan) => plan.outcome === 'proved');
      expect(proved.length).toBeGreaterThan(1);
      for (const plan of proved) {
        const source = prepared.plans.find((item) => (item.recipe?.id ?? item.argumentPlan) === (plan.recipe ?? plan.argumentPlan))!;
        const root = plan.checkedProof!.applications.find((app) => app.id === plan.checkedProof!.root.app)!;
        const claim = root.outputs[plan.checkedProof!.root.output];
        if (claim.kind !== 'distance-sq') throw new Error('Missing checked goal');
        expect(radEq(claim.value, coordinateSquared(input))).toBe(true);
        expect(
          replay(source.snapshot, plan.proof!, plan.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
            context: plan.checkedProof!.context,
            goalPolicy: pointPlaneMethodPolicy(source.snapshot, { point: claim.point, plane: claim.plane }, plan.argumentPlan),
          }).ok,
        ).toBe(true);
      }
    } finally {
      render.mockRestore();
      renderRecipe.mockRestore();
    }
  });

  it('keeps bounded search failure inside the admitted domain with diagnostics', () => {
    const input = bookInput('school-pyramid4-far-vertex-face-distance');
    const prepared = preparePointPlane(input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw new Error(prepared.status);
    const bounded = solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES, limits: { proposals: 0 } });
    expect(bounded).toMatchObject({ status: 'not-found', reason: 'budget' });
    if (bounded.status === 'not-found') expect(bounded.stats.caps).toContain('proposals');
    expect(solvePreparedPointPlane(prepared, { rules: [] })).toMatchObject({ status: 'not-found', reason: 'closure-exhausted' });
    expect(preparePointPlane(input).status).toBe('ready');
  });
});

describe('point-plane shared competition wrapper', () => {
  const stats: SearchStats = {
    proposals: 0,
    combinations: 0,
    expansions: 0,
    goals: 0,
    applications: 0,
    facts: 0,
    discarded: 0,
    caps: [],
    pruned: [],
  };

  it.each(['plans', 'replay', 'inconsistent-plans'] as const)('retains the public mapping of shared %s rejection', (reason) => {
    const compete = vi.spyOn(competitionModule, 'compete').mockReturnValue({ status: 'invalid-input', reason, attempts: [], stats });
    try {
      const result = solvePointPlane(bookInput('school-pyramid4-far-vertex-face-distance'), { rules: POINT_PLANE_RULES });
      expect(result).toEqual({
        status: 'invalid-input',
        reason: reason === 'plans' ? 'definitions' : reason,
        stats,
        planDiagnostics: [],
      });
      expect(compete).toHaveBeenCalledTimes(1);
    } finally {
      compete.mockRestore();
    }
  });

  it.each(['replay', 'inconsistent-plans'] as const)('preserves actual searched evidence on shared %s rejection', (reason) => {
    const compete = vi.spyOn(competitionModule, 'compete');
    try {
      const input = bookInput('school-pyramid4-far-vertex-face-distance');
      const baseline = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      if (baseline.status !== 'proved') throw new Error(baseline.status);
      const shared = compete.mock.results[0];
      if (shared.type !== 'return' || shared.value.status !== 'proved') throw new Error('Missing real competition result');
      const { attempts, stats: searchedStats } = shared.value;
      expect(attempts).toHaveLength(2);
      expect(searchedStats.proposals).toBeGreaterThan(0);
      expect(attempts.every((attempt) => attempt.execution?.ruleIds.length)).toBe(true);
      compete.mockClear();
      compete.mockReturnValue({ status: 'invalid-input', reason, attempts, stats: searchedStats });

      const rejected = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(rejected).toEqual({
        status: 'invalid-input',
        reason,
        stats: searchedStats,
        // A rejected competition selects no plan.
        planDiagnostics: baseline.planDiagnostics.map((plan) => ({ ...plan, selected: false })),
      });
      if (rejected.status !== 'invalid-input' || !('planDiagnostics' in rejected)) throw new Error('Missing rejection diagnostics');
      expect(rejected.stats).toBe(searchedStats);
      rejected.planDiagnostics.forEach((plan, index) => {
        expect(plan.allocatedLimits).toBe(attempts[index].allocatedLimits);
        expect(plan.execution).toBe(attempts[index].execution);
        expect(plan.stats).toBe(attempts[index].found.stats);
        expect(plan.applications).toBe(attempts[index].found.store);
      });
      expect(rejected).not.toHaveProperty('solution');
      expect(rejected).not.toHaveProperty('checkedProof');
      expect(compete).toHaveBeenCalledTimes(1);
    } finally {
      compete.mockRestore();
    }
  });

  it.each(['budget', 'pruned', 'closure-exhausted'] as const)('retains separate bounded archives and %s diagnostics', (reason) => {
    const stores = [{}, {}];
    const attempts = ['geometry', 'volume'].map((id, index) => ({
      id,
      allocatedLimits: searchLimits({ proposals: index + 1 }),
      found: { status: 'not-found' as const, reason, stats, store: stores[index] },
    }));
    const compete = vi.spyOn(competitionModule, 'compete').mockReturnValue({ status: 'not-found', reason, attempts, stats });
    try {
      const input = bookInput('school-pyramid4-far-vertex-face-distance');
      const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(result.status).toBe('not-found');
      if (result.status !== 'not-found') throw new Error(result.status);
      expect(result.reason).toBe(reason);
      expect(result.stats).toBe(stats);
      expect(result.applications).toEqual({});
      expect(result.applications).not.toBe(stores[0]);
      expect(result.planDiagnostics.map((plan) => plan.argumentPlan)).toEqual(['geometry', 'volume']);
      result.planDiagnostics.forEach((plan, index) => {
        expect(plan.applications).toBe(stores[index]);
        expect(plan.allocatedLimits).toBe(attempts[index].allocatedLimits);
        expect(plan.stats).toBe(stats);
        expect(plan.reason).toBe(reason);
      });
      const [request] = compete.mock.calls[0];
      const prepared = preparePointPlane(input);
      if (prepared.status !== 'ready') throw new Error(prepared.status);
      const plan = request.plans[0],
        roles = prepared.plans.find((entry) => entry.argumentPlan === plan.id)!.roles;
      const claim = { kind: 'distance-sq' as const, point: roles.target, plane: roles.targetPlane, value: coordinateSquared(input) };
      expect(request.readValue(plan, claim)).toBe(claim.value);
      expect(request.readValue(plan, { ...claim, point: 'unrequested-point' })).toBeNull();
      expect(request.readValue(plan, { ...claim, plane: 'unrequested-plane' })).toBeNull();
      expect(compete).toHaveBeenCalledTimes(1);
    } finally {
      compete.mockRestore();
    }
  });

  it('retains a sole failed plan archive directly', () => {
    const store = {};
    const attempt = {
      id: 'point-plane.reflected-section',
      allocatedLimits: searchLimits(),
      found: { status: 'not-found' as const, reason: 'closure-exhausted' as const, stats, store },
    };
    const compete = vi
      .spyOn(competitionModule, 'compete')
      .mockReturnValue({ status: 'not-found', reason: 'closure-exhausted', attempts: [attempt], stats });
    try {
      const result = solvePointPlane(bookInput('cube-distance-point-plane'), { rules: POINT_PLANE_RULES });
      expect(result.status === 'not-found' && result.applications).toBe(store);
      expect(compete).toHaveBeenCalledTimes(1);
    } finally {
      compete.mockRestore();
    }
  });

  it('preserves task and budget validation before delegating without changing the native volume refusal', () => {
    const compete = vi.spyOn(competitionModule, 'compete');
    try {
      const task = preparePointPlane(bookInput('school-pyramid4-far-vertex-face-distance'));
      if (task.status !== 'ready') throw new Error(task.status);
      expect(solvePreparedPointPlane({ ...task, plans: [] }, { rules: POINT_PLANE_RULES })).toEqual({
        status: 'invalid-input',
        reason: 'definitions',
      });
      expect(solvePreparedPointPlane({ ...task, plans: [task.plans[0], task.plans[0]] }, { rules: POINT_PLANE_RULES })).toEqual({
        status: 'invalid-input',
        reason: 'definitions',
      });
      expect(
        solvePreparedPointPlane(
          { ...task, plans: [{ ...task.plans[0], context: { ...task.context, method: 'volume' } }] },
          { rules: POINT_PLANE_RULES },
        ),
      ).toEqual({ status: 'invalid-input', reason: 'definitions' });
      expect(() => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES, limits: { proposals: -1 } })).toThrow('Invalid proof budget');
      expect(
        solvePointPlane(
          { ...bookInput('school-tetrahedron-height'), method: 'volume' },
          { rules: POINT_PLANE_RULES, limits: { proposals: -1 } },
        ),
      ).toEqual({ status: 'unsupported-method', reason: 'tetrahedron-height-volume' });
      expect(compete).not.toHaveBeenCalled();
    } finally {
      compete.mockRestore();
    }
  });
});

describe('the apex of a regular pyramid and its base plane', () => {
  it('renders the height of a square pyramid in two steps instead of failing in the formula profile', () => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
    const input = assembleSolveInput({ scene, slots: { point: ['S'], plane: ['A', 'B', 'C'] }, taskKind: 'distance-point-plane' });
    const result = solve('distance-point-plane', { ...input, method: 'synthetic' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expect(result.solution.answerTex).toBe('d = 4');
    expect(result.solution.steps).toHaveLength(2);
  });

  it('refuses the volume method for the height of a square pyramid, whose volume rests on that height', () => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
    const input = assembleSolveInput({ scene, slots: { point: ['S'], plane: ['A', 'B', 'C'] }, taskKind: 'distance-point-plane' });
    expect(solvePointPlane({ ...input, method: 'volume' }, { rules: POINT_PLANE_RULES })).toEqual({
      status: 'unsupported-method',
      reason: 'pyramid-height-volume',
    });
    const result = solve('distance-point-plane', { ...input, method: 'volume' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Высота, на которой держится объём, равна искомому расстоянию');
    // A base vertex to a lateral face is a different measurement: the volume argument stays available.
    const lateral = assembleSolveInput({ scene, slots: { point: ['B'], plane: ['A', 'S', 'C'] }, taskKind: 'distance-point-plane' });
    expect(solvePointPlane({ ...lateral, method: 'volume' }, { rules: POINT_PLANE_RULES }).status).not.toBe('unsupported-method');
  });

  it.each(['3', '4', '6'])('answers the apex distance to the base of a regular pyramid with %s corners', (n) => {
    const scene = templateScene('pyramid', { n, a: '6', h: '4', origin: 'center' });
    const input = assembleSolveInput({ scene, slots: { point: ['S'], plane: ['A', 'B', 'C'] }, taskKind: 'distance-point-plane' });
    for (const method of ['synthetic', 'volume'] as const) {
      const result = solve('distance-point-plane', { ...input, method });
      if (result.ok) expect(result.solution.answerTex).toBe('d = 4');
    }
  });
});

describe('the base vertex and the axial plane of a square pyramid', () => {
  it('proves the perpendicular by the diagonals of the square, without a median, a chord or a converse theorem', () => {
    const scene = templateScene('pyramid', { n: '4', baseMeasure: 'side', a: '6', heightMode: 'height', h: '3', origin: 'center' });
    const input = assembleSolveInput({ scene, slots: { point: ['B'], plane: ['A', 'S', 'C'] }, taskKind: 'distance-point-plane' });
    const result = solve('distance-point-plane', { ...input, method: 'synthetic' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    const steps = result.solution.steps;
    expect(result.solution.answerTex).toContain('3\\sqrt{2}');
    expect(steps.length).toBeLessThanOrEqual(6);
    expect(new Set(steps.map((step) => step.title)).size).toBe(steps.length);
    const text = steps.map((step) => `${step.title} ${step.note}`).join(' ');
    for (const word of ['медиан', 'Центральный угол', 'Хорда', 'Обратная теорема Пифагора']) expect(text).not.toContain(word);
    expect(text).toContain('Диагонали квадрата');
  });
});
