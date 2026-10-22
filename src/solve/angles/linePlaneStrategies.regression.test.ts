import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { factKey, planeId } from '../claim/identity';
import { compete } from '../claim/competition';
import { search } from '../claim/search';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { AngleTarget, Claim, LineRef, ProofContext, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { ANGLE_RULES } from './registry';
import { ANGLE_RENDER_POLICY } from './renderPolicy';
import { focusAngleRules } from './demands';
import { angleMethodPolicy } from './methodPolicy';
import { planLinePlane } from './linePlaneStrategies';
import type { AngleQuestion, AngleStrategyInput } from './types';

const rules = ANGLE_RULES;
const context: ProofContext = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false };
function input(
  template = 'box',
  params: Record<string, string> = { a: '3', b: '4', c: '5' },
  line: LineRef = ['A', 'C1'],
  triple: Triple = ['A', 'B', 'C'],
  t?: string,
): AngleStrategyInput {
  const scene = templateScene(template, params);
  if (t !== undefined) scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'C1', t } });
  const plane = planeId(triple),
    base = createFigureSnapshot(scene, [...line, ...triple], { [plane]: { triple } }, {})!;
  expect(base).not.toBeNull();
  return { base, question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line, plane } }, context };
}
const targetKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: parseExact('0'), cosSign: 0 } });
function prove(task: AngleStrategyInput, argument: 'geometry' | 'volume') {
  const recipes = planLinePlane(task),
    recipe = recipes.find((recipe) => recipe.argument === argument);
  expect(recipe, argument).toBeDefined();
  const snapshot = createFigureSnapshot(task.base.admission!.scene, task.base.admission!.selected, recipe!.planes, recipe!.auxiliaries)!;
  expect(snapshot).not.toBeNull();
  const policy = angleMethodPolicy(snapshot, task.question, argument);
  const goal = (claim: Claim) => claim.kind === 'angle' && targetKey(claim.target) === targetKey(task.question.target);
  const found = search({
    snapshot,
    rules: focusAngleRules({ snapshot, recipe: recipe! }, rules),
    authority: FIGURE_AUTHORITY,
    context: task.context,
    goalPolicy: policy,
    goal,
  });
  expect(
    found.status,
    `${argument} ${JSON.stringify(found.stats)} ${Object.values(found.store)
      .map((app) => app.rule)
      .join(',')}`,
  ).toBe('proved');
  if (found.status !== 'proved') throw new Error(found.reason);
  const checked = replay(snapshot, found.candidate, found.store, rules, undefined, FIGURE_AUTHORITY, {
    context: task.context,
    goalPolicy: policy,
  });
  expect(checked.ok).toBe(true);
  const root = found.store[found.candidate.root.app].outputs[found.candidate.root.output];
  expect(holds(snapshot, root)).toBe(true);
  expect(goal(root)).toBe(true);
  return { found, snapshot, recipe: recipe!, root };
}
describe('finite line-plane source recipes', () => {
  it('replays box projection and an independently measured lateral volume in the same proof', () => {
    const task = input(),
      geometry = prove(task, 'geometry'),
      volume = prove({ ...task, context: { ...context, method: 'volume' } }, 'volume');
    expect(geometry.root).toEqual(volume.root);
    expect(volume.found.proof.applications.some((app) => app.rule === 'volume.base-height')).toBe(true);
    expect(volume.found.proof.applications.some((app) => app.rule === 'distance.from-volume')).toBe(true);
    expect(volume.found.proof.applications.at(-1)!.rule).toBe('angle.line-plane-distance');
  });
  it('replays box geometry and lateral volume for every carrier order and reversed endpoints', () => {
    for (const triple of [
      ['A', 'B', 'C'],
      ['A', 'C', 'B'],
      ['B', 'A', 'C'],
      ['B', 'C', 'A'],
      ['C', 'A', 'B'],
      ['C', 'B', 'A'],
    ] as const)
      for (const pair of [
        ['A', 'C1'],
        ['C1', 'A'],
      ] as const) {
        const task = input('box', { a: '3', b: '4', c: '5' }, pair, triple);
        const geometry = prove(task, 'geometry'),
          volume = prove({ ...task, context: { ...context, method: 'volume' } }, 'volume');
        expect(geometry.root).toEqual(volume.root);
      }
  });
  it('replays a selected signed normal-edge point and retains point-definition authority', () => {
    const task = input('prism', { n: '3', a: '3', h: '4' }, ['A', 'M'], ['A', 'B', 'C'], '-1/2');
    const proof = prove(task, 'geometry');
    expect(proof.found.proof.applications.some((app) => app.binding.kind === 'source.admit' && app.binding.source === 'definition.M')).toBe(
      true,
    );
  });
  it('replays native tetrahedron and triangular-pyramid heights, side faces, and collapsed projections', () => {
    prove(input('tetrahedron', { a: '6' }, ['A', 'D']), 'geometry');
    prove(input('pyramid', { n: '3', a: '6', h: '4' }, ['A', 'S']), 'geometry');
    prove(input('box', { a: '3', b: '4', c: '5' }, ['A', 'C1'], ['A', 'B', 'B1']), 'geometry');
    for (const template of ['box', 'prism']) {
      const task = input(template, template === 'box' ? { a: '3', b: '4', c: '5' } : { n: '3', a: '3', h: '4' }, ['C', 'C1']);
      const proof = prove(task, 'geometry');
      expect(proof.root.kind === 'angle' && proof.root.value.cosSquared).toEqual(parseExact('0'));
    }
  });
  it('replays a square-pyramid base angle through the shared lateral volume spine', () => {
    const task = input('pyramid', { n: '4', a: '6', h: '4' }, ['A', 'S']);
    const geometry = prove(task, 'geometry'),
      volume = prove({ ...task, context: { ...context, method: 'volume' } }, 'volume');
    expect(geometry.root).toEqual(volume.root);
    expect(Object.keys(volume.recipe.auxiliaries)).toHaveLength(3);
  });
  it('replays the same pyramid angle for every ordered base carrier and an alternate native triple', () => {
    let expected: Claim | undefined;
    for (const triple of [
      ['A', 'B', 'C'],
      ['A', 'C', 'B'],
      ['B', 'A', 'C'],
      ['B', 'C', 'A'],
      ['C', 'A', 'B'],
      ['C', 'B', 'A'],
      ['A', 'D', 'C'],
    ] as const) {
      const task = input('pyramid', { n: '4', a: '6', h: '4' }, ['A', 'S'], triple);
      const geometry = prove(task, 'geometry'),
        volume = prove({ ...task, context: { ...context, method: 'volume' } }, 'volume');
      expect(geometry.root).toEqual(volume.root);
      if (expected?.kind === 'angle' && volume.root.kind === 'angle') expect(volume.root.value).toEqual(expected.value);
      expected = volume.root;
    }
  });
  it('keeps plane and endpoint order, source dimensions, and normal-edge shares in finite partitions', () => {
    for (const triple of [
      ['A', 'B', 'C'],
      ['A', 'C', 'B'],
      ['B', 'A', 'C'],
      ['B', 'C', 'A'],
      ['C', 'A', 'B'],
      ['C', 'B', 'A'],
    ] as const)
      for (const pair of [
        ['A', 'C1'],
        ['C1', 'A'],
      ] as const) {
        const plans = planLinePlane(input('box', { a: '1/7', b: 'sqrt(2)', c: '9' }, pair, triple));
        expect(plans.length).toBeGreaterThan(0);
        expect(plans.length).toBeLessThanOrEqual(2);
        for (const plan of plans) expect(Object.keys(plan.auxiliaries).length).toBeLessThanOrEqual(3);
      }
    for (const n of ['3', '4', '6', '8', '12']) {
      const task = input('pyramid', { n, a: '3', h: '7' }, ['A', 'S']);
      const plans = planLinePlane(task);
      expect(plans[0]?.argument).toBe('geometry');
      expect(Object.keys(plans[0].auxiliaries).length).toBeLessThanOrEqual(3);
    }
    for (const t of ['-3', '-1/2', '1/3', '1', '2'])
      expect(planLinePlane(input('box', { a: '3', b: '4', c: '5' }, ['A', 'M'], ['A', 'B', 'C'], t)).length).toBeGreaterThan(0);
  });
  it('keeps unsupported roles, explicit route pins, and unaudited source configurations outside before search', () => {
    const task = input();
    expect(planLinePlane({ ...task, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toEqual([]);
    expect(planLinePlane({ ...task, base: { ...task.base, admission: undefined } })).toEqual([]);
    expect(
      planLinePlane({ ...task, question: { kind: 'angle-lines', target: { kind: 'lines', first: ['A', 'B'], second: ['A', 'C'] } } }),
    ).toEqual([]);
    expect(planLinePlane(input('cube', { a: '4' }, ['A', 'B1'], ['B', 'D', 'C1']))).toEqual([]);
    expect(planLinePlane({ ...input('tetrahedron', { a: '6' }, ['A', 'D']), context: { ...context, method: 'volume' } })).toEqual([]);
    expect(
      planLinePlane({ ...input('prism', { n: '3', a: '3', h: '4' }, ['A', 'C1']), context: { ...context, method: 'volume' } }),
    ).toEqual([]);
  });
  it('does not coalesce authored coordinate points with the source projection witnesses', () => {
    const task = input(),
      scene = structuredClone(task.base.admission!.scene);
    scene.points.push({ id: 'X', name: 'X', role: 'aux', def: { kind: 'coords', x: '3', y: '4', z: '5' } });
    const question: AngleQuestion = {
      kind: 'angle-line-plane',
      target: { kind: 'line-plane', line: ['A', 'X'], plane: task.question.target.kind === 'line-plane' ? task.question.target.plane : '' },
    };
    const base = createFigureSnapshot(scene, ['A', 'X', 'B', 'C'], task.base.planes, {})!;
    expect(planLinePlane({ ...task, base, question })).toEqual([]);
  });
});

function competeNative(task: AngleStrategyInput, expectedCaps: readonly string[] = []) {
  const recipes = planLinePlane(task);
  expect(recipes.length).toBeGreaterThan(0);
  expect(recipes.length).toBeLessThanOrEqual(2);
  const goal = (claim: Claim) => claim.kind === 'angle' && targetKey(claim.target) === targetKey(task.question.target);
  const found = compete({
    plans: recipes.map((recipe) => {
      // The volume argument and the perpendicular section each construct one auxiliary point; the native projection none.
      expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(
        recipe.argument === 'volume' || recipe.id.startsWith('line-plane.perpendicular-section') ? 1 : 0,
      );
      const snapshot = createFigureSnapshot(task.base.admission!.scene, task.base.admission!.selected, recipe.planes, recipe.auxiliaries)!;
      return {
        id: recipe.id,
        snapshot,
        rules: focusAngleRules({ snapshot, recipe }, rules),
        goal,
        goalPolicy: angleMethodPolicy(snapshot, task.question, recipe.argument),
      };
    }),
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: rules,
    renderPolicy: ANGLE_RENDER_POLICY,
    readValue: (_plan, claim) => (goal(claim) ? factKey(claim) : null),
    equalValues: (a, b) => a === b,
  });
  expect(found.status, JSON.stringify(found.stats)).toBe('proved');
  if (found.status !== 'proved') throw Error(found.status);
  expect(found.proof.context).toEqual(task.context);
  expect(found.attempts).toHaveLength(recipes.length);
  expect(found.stats.caps).toEqual(expectedCaps);
  for (const attempt of found.attempts) expect(attempt.allocatedLimits.auxiliaries).toBe(3);
  const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!;
  expect(holds(found.snapshot, root.outputs[found.proof.root.output])).toBe(true);
  return { ...found, root };
}

describe('A1 native box carried line-plane recipes', () => {
  it('derives the oblique cube angle from the actual parallel edge and independent lateral volume', () => {
    const task = input('cube', { a: '6' }, ['A', 'A1'], ['B', 'D', 'C1']);
    // The public volume method keeps the independent volume recipe alone (it needs about 6900 proposals).
    const found = competeNative({ ...task, context: { ...context, method: 'volume' } }, ['alternatives']),
      root = found.root;
    expect(root.binding).toMatchObject({
      kind: 'angle.line-plane-distance',
      line: ['A', 'A1'],
      plane: planeId(['B', 'D', 'C1']),
      at: 'B',
      far: 'B1',
    });
    expect(root.outputs[0].kind === 'angle' && root.outputs[0].value.cosSquared).toEqual(parseExact('2/3'));
    const volume = found.proof.applications.find((app) => app.rule === 'volume.base-height')!;
    expect(volume.binding).toMatchObject({ apex: 'D', foot: 'C' });
    expect(found.proof.applications.some((app) => app.rule === 'area.equilateral')).toBe(true);
    const claims = root.premises.map((ref) => found.store[ref.app].outputs[ref.output]);
    expect(claims.some((claim) => claim.kind === 'parallel-directions')).toBe(true);
    for (const app of found.proof.applications.filter((app) =>
      ['angle.line-plane-distance', 'volume.base-height', 'distance.from-volume', 'area.equilateral'].includes(app.rule),
    )) {
      const rule = rules.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((ref) => found.store[ref.app].outputs[ref.output]);
      premises.forEach((_claim, omitted) =>
        expect(
          rule.check(
            found.snapshot,
            app.binding,
            premises.filter((_claim, i) => i !== omitted),
          ),
        ).toBeNull(),
      );
      const archive = { ...found.store };
      delete archive[app.id];
      expect(
        replay(found.snapshot, found.candidate, archive, rules, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: angleMethodPolicy(found.snapshot, task.question, 'volume'),
        }).ok,
      ).toBe(false);
    }
  });
  it('prefers the perpendicular section to the lateral-volume proof when both are admitted', () => {
    const found = competeNative(input('cube', { a: '6' }, ['A', 'A1'], ['B', 'D', 'C1']), ['alternatives', 'proposals']);
    // Without the volume method the diagonal-section perpendicular costs 13, the volume proof 15 (two proved rivals).
    expect(found.planId).toBe('line-plane.perpendicular-section.0');
    expect(found.proof.cost).toBe(13);
    expect(found.attempts.map((attempt) => [attempt.id, attempt.found.status === 'proved' ? attempt.found.proof.cost : null])).toEqual([
      ['line-plane.box-lateral-volume', 15],
      ['line-plane.perpendicular-section.0', 13],
    ]);
    expect(found.root.outputs[0].kind === 'angle' && found.root.outputs[0].value.cosSquared).toEqual(parseExact('2/3'));
  });
  it('uses measured unequal face diagonals and Heron under the original public volume context', () => {
    const task = input('box', { a: '2', b: '3', c: '5' }, ['A', 'A1'], ['B', 'D', 'C1']);
    const found = competeNative({ ...task, context: { ...context, method: 'volume' } }, ['alternatives']);
    expect(found.root.outputs[0].kind === 'angle' && found.root.outputs[0].value.cosSquared).toEqual(parseExact('325/361'));
    expect(found.proof.applications.some((app) => app.rule === 'area.heron')).toBe(true);
    expect(found.proof.applications.some((app) => app.rule === 'area.equilateral')).toBe(false);
  });
  it('proves a carried zero through an in-plane native edge and refuses the public volume route', () => {
    const task = input('box', { a: '2', b: '3', c: '5' }, ['A1', 'B1'], ['A', 'B', 'C']);
    const found = competeNative(task);
    expect(found.root.outputs[0].kind === 'angle' && found.root.outputs[0].value.cosSquared).toEqual(parseExact('1'));
    expect(found.proof.applications.some((app) => app.rule === 'distance.zero')).toBe(true);
    expect(planLinePlane({ ...task, context: { ...context, method: 'volume' } })).toEqual([]);
  });
  it('retains the cheaper native projection beside the independently allocated volume recipe', () => {
    const found = competeNative(input(), ['alternatives', 'proposals']);
    expect(found.planId).toBe('line-plane.native-projection');
    expect(found.attempts).toHaveLength(2);
    for (const key of ['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals'] as const)
      expect(found.attempts[0].allocatedLimits[key]).toBe(found.attempts[1].allocatedLimits[key]);
  });
  it('replays axis permutations, reflected carriers, reversal and renamed native roles', () => {
    const cases: readonly [LineRef, Triple][] = [
      [
        ['A', 'A1'],
        ['C1', 'D', 'B'],
      ],
      [
        ['B', 'A'],
        ['A1', 'D', 'C1'],
      ],
      [
        ['D', 'A'],
        ['B', 'A1', 'C1'],
      ],
      [
        ['B1', 'B'],
        ['A', 'C', 'D1'],
      ],
      [
        ['D', 'D1'],
        ['C', 'A', 'B1'],
      ],
      [
        ['A1', 'A'],
        ['B1', 'D1', 'C'],
      ],
    ];
    for (const [at, [carrier, triple]] of cases.entries()) {
      const scene = templateScene('box', at === 2 ? { a: '1/7', b: 'sqrt(2)', c: '9' } : { a: '2', b: '3', c: '5' });
      const renamed = new Map(scene.points.map((point, i) => [point.id, `vertex-${7 - i}`]));
      scene.points.forEach((point, i) => {
        point.id = renamed.get(point.id)!;
        point.name = `Teacher${i}`;
      });
      scene.points.reverse();
      const selected = carrier.map((id) => renamed.get(id)!) as unknown as LineRef,
        target = triple.map((id) => renamed.get(id)!) as unknown as Triple,
        plane = planeId(target),
        base = createFigureSnapshot(scene, [...selected, ...target], { [plane]: { triple: target } }, {})!;
      const task: AngleStrategyInput = {
        base,
        question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line: selected, plane } },
        context: { ...context, method: at % 2 ? 'volume' : 'synthetic' },
      };
      const found = competeNative(task, ['alternatives']);
      expect(targetKey(found.root.outputs[0].kind === 'angle' ? found.root.outputs[0].target : task.question.target)).toBe(
        targetKey(task.question.target),
      );
    }
  });
  it('keeps relative planes, authored-coordinate aliases and unsupported carried diagonals outside', () => {
    const task = input('box', { a: '2', b: '3', c: '5' }, ['A', 'A1'], ['B', 'D', 'C1']);
    const relative = { definition: { form: 'parallel-plane' as const, point: 'A', reference: ['B', 'D', 'C1'] as Triple } };
    expect(
      planLinePlane({
        ...task,
        base: {
          ...task.base,
          planes: { ...task.base.planes, [task.question.target.kind === 'line-plane' ? task.question.target.plane : '']: relative },
        },
      }),
    ).toEqual([]);
    expect(planLinePlane({ ...task, base: { ...task.base, admission: undefined } })).toEqual([]);
    expect(planLinePlane({ ...task, route: { kind: 'plane', points: ['B', 'D', 'C1'] } })).toEqual([]);
    expect(planLinePlane(input('box', { a: '2', b: '3', c: '5' }, ['A', 'B1'], ['B', 'D', 'C1']))).toEqual([]);
    const scene = structuredClone(task.base.admission!.scene);
    scene.points.push({ id: 'X', name: 'X', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    const base = createFigureSnapshot(scene, ['X', 'A1', 'B', 'D', 'C1'], task.base.planes, {})!;
    expect(
      planLinePlane({
        ...task,
        base,
        question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line: ['X', 'A1'], plane: planeId(['B', 'D', 'C1']) } },
      }),
    ).toEqual([]);
  });
});
