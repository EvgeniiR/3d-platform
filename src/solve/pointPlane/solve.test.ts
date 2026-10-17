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
import type { SearchStats } from '../claim/types';
import { planeId } from '../claim/identity';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { NOTE_BUDGET, type Solution, type SolveInput } from '../types';
import { preparePointPlane } from './prepare';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { templateScene } from '../../test/scenes';
import { solve } from '../solvers';
import { VOLUME_IDEA_ID } from '../templates/volumeIntro';
import { solvePointPlane, solvePreparedPointPlane } from './solve';
import * as templates from './templates';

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
  // The idea of the volume method is a printed step of its own that no block of the plan stands behind.
  const idea = result.solution.steps[0]?.id === VOLUME_IDEA_ID ? 1 : 0;
  expect(idea === 1, `${input.method}: the idea step belongs to the volume plan`).toBe(result.argumentPlan === 'volume');
  expect(result.rendered.steps).toHaveLength(result.proofBlocks);
  expect(result.visibleSteps).toBe(result.proofBlocks + idea);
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
  expect(result.checkedProof.cost).toBe(Math.min(...eligible.map((plan) => plan.cost!)));
  expect(result.proofBlocks).toBe(
    Math.min(...eligible.filter((plan) => plan.cost === result.checkedProof.cost).map((plan) => plan.blocks!)),
  );
  const limits = searchLimits();
  for (const key of ['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals'] as const) {
    expect(result.stats[key]).toBe(result.planDiagnostics.reduce((sum, plan) => sum + plan.stats[key], 0));
    expect(result.stats[key]).toBeLessThanOrEqual(limits[key]);
    expect(result.planDiagnostics.reduce((sum, plan) => sum + plan.allocatedLimits[key], 0)).toBe(limits[key]);
  }
  const prepared = preparePointPlane(input);
  if (prepared.status !== 'ready') throw new Error('Missing prepared plans');
  for (const diagnostic of eligible) {
    const plan = prepared.plans.find((plan) => plan.argumentPlan === diagnostic.argumentPlan)!;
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
    if (independentlyChecked.ok) expect(independentlyChecked.proof.cost).toBe(diagnostic.cost);
  }
  verifyReadable(result.solution);
  setAppLocale('en');
  const english = templates.renderPointPlaneSolution(
    result.snapshot,
    result.checkedProof,
    POINT_PLANE_RULES,
    {
      target: rootClaim.point,
      targetPlane: rootClaim.plane,
    },
    result.plan,
  ).solution;
  verifyReadable(english);
  expect(english.steps.every((step) => !/[А-Яа-яЁё]/.test(`${step.title} ${step.note}`))).toBe(true);
  setAppLocale('ru');
  if (input.method === 'volume') expect(root.rule).toBe('distance.from-volume');
}

afterEach(() => setAppLocale('ru'));

describe('bounded semantic point-plane solver', () => {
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

  type Reference = readonly [argumentPlan: 'geometry' | 'volume', cost: number, blocks: number] | null;
  // The plan, cost and block count of the library rows when every plan was searched by the rule sweep.
  const REFERENCE: Readonly<Record<string, readonly [Reference, Reference]>> = {
    'cube-distance-point-plane': [
      ['volume', 10, 5],
      ['volume', 10, 5],
    ],
    'prism6-distance-plane': [
      ['geometry', 5, 2],
      ['volume', 11, 6],
    ],
    'school-box-distance-diagonal-plane': [
      ['volume', 7, 5],
      ['volume', 7, 5],
    ],
    'school-box-distance-intercepts': [
      ['volume', 12, 4],
      ['volume', 12, 4],
    ],
    'school-prism3-oblique-plane-distance': [
      ['volume', 20, 6],
      ['volume', 20, 6],
    ],
    'school-prism3-distance-side-face': [
      ['geometry', 5, 1],
      ['volume', 8, 4],
    ],
    'school-pyramid4-centre-face-distance': [
      ['geometry', 13, 3],
      ['volume', 24, 7],
    ],
    'school-pyramid4-far-vertex-face-distance': [
      ['geometry', 16, 5],
      ['volume', 19, 7],
    ],
    'school-pyramid4-edge-height-ratio': [
      ['geometry', 7, 3],
      ['volume', 27, 12],
    ],
    'school-pyramid3-vertex-face-distance': [
      ['geometry', 16, 6],
      ['volume', 21, 8],
    ],
    'school-pyramid6-centre-side-face': [
      ['geometry', 13, 5],
      ['volume', 19, 8],
    ],
    'school-tetrahedron-height': [['geometry', 8, 3], null],
    'school-tetrahedron-half-edge-height': [
      ['geometry', 12, 5],
      ['volume', 17, 8],
    ],
  };
  it.each(ROWS)(
    'finds the reference argument, cost and length of %s within the default budget',
    (id) => {
      for (const [index, method] of (['synthetic', 'volume'] as const).entries()) {
        const input = { ...bookInput(id), method };
        const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
        const expected = REFERENCE[id][index];
        if (!expected) {
          expect(result).toEqual({ status: 'unsupported-method', reason: 'tetrahedron-height-volume' });
          continue;
        }
        verifyCertificate(input, result);
        if (result.status !== 'proved') continue;
        expect([result.argumentPlan, result.checkedProof.cost, result.proofBlocks], `${id} / ${method}`).toEqual(expected);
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

  it('selects the cheaper independent volume argument for the public synthetic request school-prism3-oblique-plane-distance', () => {
    const input = bookInput('school-prism3-oblique-plane-distance');
    const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
    verifyCertificate(input, result);
    if (result.status !== 'proved') throw new Error(result.status);
    expect(result.argumentPlan).toBe('volume');
    expect(result.planDiagnostics.map((plan) => plan.argumentPlan)).toEqual(['geometry', 'volume']);
    const geometry = result.planDiagnostics.find((plan) => plan.argumentPlan === 'geometry')!;
    if (geometry.outcome === 'proved') expect(result.checkedProof.cost).toBeLessThan(geometry.cost!);
    else expect(geometry.reason).toBe('budget');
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
    expect(volume.cost!).toBeGreaterThan(result.checkedProof.cost);
    const rendered = result.rendered.steps.map((step) => step.title);
    expect(rendered).toContain('Равные расстояния до плоскости (ABC₁)');
  }, 60_000);

  it('answers the far vertex of a square pyramid by the geometric argument in at most five printed steps, the volume plan dearer', () => {
    const input = bookInput('school-pyramid4-far-vertex-face-distance');
    const result = solvePointPlane(input, { rules: POINT_PLANE_RULES });
    verifyCertificate(input, result);
    if (result.status !== 'proved') throw new Error(result.status);
    expect(result.argumentPlan).toBe('geometry');
    expect(result.proofBlocks).toBeLessThanOrEqual(5);
    expect(result.planDiagnostics.map((plan) => plan.argumentPlan)).toEqual(['geometry', 'volume']);
    const volume = result.planDiagnostics.find((plan) => plan.argumentPlan === 'volume')!;
    expect(volume.outcome).toBe('proved');
    expect(volume.cost!).toBeGreaterThan(result.checkedProof.cost);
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

  it('allocates additive caps once by stable plan order, including zero quotas and bounded failures', () => {
    const task = preparePointPlane(bookInput('school-pyramid4-far-vertex-face-distance'));
    if (task.status !== 'ready') throw new Error(task.status);
    const additive = ['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals'] as const;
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
        const limits = Object.fromEntries(additive.map((key, index) => [key, amount ? amount + index : 0]));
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

  it('retains the checked certificate and selected render plan when presentation fails', () => {
    const render = vi.spyOn(templates, 'renderPointPlaneSolution').mockImplementationOnce(() => {
      throw new Error('Presentation failure fixture');
    });
    try {
      const input = bookInput('cube-distance-point-plane');
      const outcome = solvePointPlane(input, { rules: POINT_PLANE_RULES });
      expect(outcome.status).toBe('render-error');
      if (outcome.status !== 'render-error') throw new Error('Expected the isolated presentation failure');
      expect(outcome.reason).toBe('presentation');
      expect(outcome.error).toContain('Presentation failure fixture');
      expect(render.mock.calls[0][4]).toBe(outcome.plan);
      expect(radEq(outcome.squared, coordinateSquared(input))).toBe(true);
      const root = outcome.checkedProof.applications.find((app) => app.id === outcome.checkedProof.root.app)!;
      const claim = root.outputs[outcome.checkedProof.root.output];
      if (claim.kind !== 'distance-sq') throw new Error('Missing checked goal');
      expect(
        replay(outcome.snapshot, outcome.proof, outcome.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: outcome.checkedProof.context,
          goalPolicy: pointPlaneMethodPolicy(outcome.snapshot, { point: claim.point, plane: claim.plane }),
        }).ok,
      ).toBe(true);
    } finally {
      render.mockRestore();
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
      expect(result).toEqual(
        reason === 'inconsistent-plans'
          ? { status: 'invalid-input', reason, stats, planDiagnostics: [] }
          : { status: 'invalid-input', reason: reason === 'plans' ? 'definitions' : 'replay' },
      );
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
      id: 'volume',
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
