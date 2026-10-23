import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radDiv } from '../../math/rad';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import type { Scene } from '../../model/types';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { factKey, stableKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { search } from '../claim/search';
import { replay, searchLimits } from '../claim/replay';
import { resolvePoint } from '../claim/truth';
import type { LineRef, ProofSnapshot } from '../claim/types';
import type { DistanceRecipe } from '../planning/distanceTypes';
import { focusRules } from '../planning/focus';
import { recipeFamily } from '../planning/recipeAlternatives';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { DISTANCE_READING_RULES } from '../rules/distanceReadings';
import { DIVISION_PAIR_RULES } from '../rules/divisionPair';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { regularCentralAngle, regularChord } from '../rules/regularPolygon';
import { perpendicularThree } from '../rules/angleProjection';
import { parallelOnLine } from '../rules/angleMetric';
import { planPointLine } from './strategies';
import { preparePointLine } from './prepare';
import { POINT_LINE_RULES } from './registry';
import { pointLineGoalPolicy, solvePreparedPointLine } from './solve';

const registry = [
  ...new Map(
    [
      ...POINT_PLANE_RULES,
      ...ELEMENTARY_METRIC_RULES,
      ...DISTANCE_READING_RULES,
      ...DIVISION_PAIR_RULES,
      definitionOctahedron,
      regularCentralAngle,
      regularChord,
      perpendicularThree,
      parallelOnLine,
    ].map((rule) => [rule.id, rule]),
  ).values(),
];
const BOOK = [
  'cube-distance-point-line',
  'school-box-vertex-base-line',
  'school-box-altitude-space-triangle',
  'school-prism3-upper-point-base-edge',
  'school-prism3-point-face-diagonal',
  'school-prism6-triangle-altitude',
  'school-pyramid4-apothem-distance',
];
function plans(scene: Scene, point: string, line: LineRef) {
  const base = createFigureSnapshot(scene, [point, ...line], {}, {})!;
  expect(base).not.toBeNull();
  const recipes = planPointLine({ base, question: { kind: 'distance-point-line', point, line }, context: PILOT_PROOF_CONTEXT });
  expect(recipes.length).toBeGreaterThan(0);
  // At most the four finite sources (endpoint hexagon altitude, measured foot, square apothem, three perpendiculars).
  expect(recipes.length).toBeLessThanOrEqual(4);
  for (const recipe of recipes) {
    expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(3);
    expect(recipe.argument).toBe('geometry');
    expect(recipe.auxiliaryAllowance).toBeUndefined();
  }
  return { base, recipes };
}
function certify(base: ProofSnapshot, recipe: DistanceRecipe, point: string, line: LineRef) {
  const snapshot = createFigureSnapshot(base.admission!.scene, base.admission!.selected, recipe.planes, recipe.auxiliaries)!;
  const found = search({
    snapshot,
    context: PILOT_PROOF_CONTEXT,
    authority: FIGURE_AUTHORITY,
    rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds),
    goal: (claim) => claim.kind === 'distance-to-line-sq' && claim.point === point && factKey(claim) === factKey({ ...claim, line }),
  });
  expect(
    found.status,
    `${base.figure?.kind} ${point}->${line} ${recipe.id} ${JSON.stringify(found.stats)} rules=${Object.values(found.store).map((app) => app.rule)}`,
  ).toBe('proved');
  if (found.status !== 'proved') throw new Error(found.reason);
  const checked = replay(snapshot, found.candidate, found.store, registry, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT });
  expect(checked.ok).toBe(true);
  const [p, a, b] = [point, ...line].map((id) => resolvePoint(snapshot, id)!);
  const expected = radDiv(vLenSq(vCross(vSub(p, a), vSub(b, a))), vLenSq(vSub(b, a)))!;
  const claim = found.store[found.candidate.root.app].outputs[found.candidate.root.output];
  expect(claim.kind === 'distance-to-line-sq' && claim.value).toEqual(expected);
  return { found, snapshot, claim };
}

describe('finite point-line strategy partitions', () => {
  it.each(BOOK)('replays the declared plans for %s', (id) => {
    const loaded = loadLibraryTask(findLibraryTask(id)!);
    if (!loaded.ok) throw new Error(loaded.error);
    const point = (loaded.loaded.slots.point as string[])[0],
      line = loaded.loaded.slots.line as [string, string];
    const { base, recipes } = plans(loaded.loaded.scene, point, line);
    for (const recipe of recipes) certify(base, recipe, point, line);
  });

  it('declares bounded native partitions across admitted source sizes and both origins', () => {
    const worlds: [string, Record<string, string>, string, LineRef][] = [
      ['box', { a: '3/2', b: '4', c: 'sqrt(2)' }, 'A1', ['B', 'D']],
      ...[3, 4, 6, 8, 12].flatMap((n): [string, Record<string, string>, string, LineRef][] => [
        ['prism', { n: String(n), a: '2/3', h: '3/2' }, 'A1', ['B', 'C']],
        ['pyramid', { n: String(n), a: '3/2', h: '2/3' }, 'S', ['A', 'B']],
      ]),
      ['tetrahedron', { a: 'sqrt(3)' }, 'D', ['A', 'B']],
      ['octahedron', { a: '3/2' }, 'A', ['S', 'S1']],
    ];
    for (const [kind, dimensions, point, line] of worlds)
      for (const origin of ['vertex', 'center']) {
        const scene = templateScene(kind, { ...dimensions, origin });
        const { recipes } = plans(scene, point, line);
        scene.points.reverse();
        scene.points.forEach((point, at) => {
          point.name = `Teacher${at}`;
        });
        const reversed = plans(scene, point, [line[1], line[0]]).recipes;
        expect(stableKey(reversed)).toBe(stableKey(recipes));
      }
  });

  it('replays external feet and same-carrier authored line endpoints without coordinate aliases', () => {
    const scene = templateScene('box', { a: '3/2', b: '4', c: '2' });
    scene.points.push(
      { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '1/3' } },
      { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: '-1/2' } },
    );
    const { base, recipes } = plans(scene, 'A1', ['M', 'N']);
    const { found, snapshot } = certify(
      base,
      recipes.find((recipe) => recipe.id === 'point-line.metric-foot')!,
      'A1',
      ['M', 'N'],
    );
    expect(found.proof.applications.some((app) => app.rule === 'metric.division-pair')).toBe(true);
    const measured = found.proof.applications.find((app) => app.rule === 'metric.foot-line-lengths')!;
    expect(measured.outputs).toContainEqual(expect.objectContaining({ kind: 'division', a: 'M', b: 'N', t: parseExact('-2/7') }));
    const introduced = found.proof.applications.flatMap((app) => app.introduces);
    expect(introduced).toHaveLength(1);
    expect(introduced[0]).not.toBe('A');
    const constructor = found.proof.applications.find((app) => app.introduces.includes(introduced[0]))!;
    const { [constructor.id]: _removed, ...withoutConstruction } = found.store;
    expect(
      replay(snapshot, found.candidate, withoutConstruction, registry, undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(false);
  });

  it('preserves endpoint-share zero identities and declares signed affine native-edge partitions', () => {
    for (const share of ['-1/3', '0', '1/3', '1', '3/2']) {
      const scene = templateScene('cube', { a: '2/3' });
      scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: share } });
      const { recipes } = plans(scene, 'P', ['B', 'C']);
      expect(recipes.some((recipe) => recipe.id === 'point-line.metric-foot')).toBe(true);
      if (share === '0' || share === '1') {
        const line: LineRef = share === '0' ? ['A', 'D'] : ['A1', 'D1'];
        const { base, recipes: zero } = plans(scene, 'P', line);
        expect(zero).toHaveLength(1);
        const { found, claim } = certify(base, zero[0], 'P', line);
        expect(claim).toEqual({ kind: 'distance-to-line-sq', point: 'P', line, value: parseExact('0') });
        expect(found.proof.applications.some((app) => app.binding.kind === 'distance.to-line' && app.binding.foot === 'P')).toBe(true);
        expect(found.proof.applications.some((app) => app.rule === 'construction.foot-line')).toBe(false);
      }
    }
  });

  it('reuses a proved midpoint and separates the collapsed projection from a right triangle', () => {
    const scene = templateScene('cube', { a: '2' });
    scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'D' } });
    // The original selected midpoint is included as a line endpoint, rather than read from an unrelated scene point.
    const { base, recipes } = plans(scene, 'A1', ['B', 'M']);
    const { found } = certify(base, recipes[0], 'A1', ['B', 'M']);
    expect(found.proof.applications.some((app) => app.binding.kind === 'projection.foot-line' && app.binding.foot === 'M')).toBe(true);
    expect(found.proof.applications.flatMap((app) => app.introduces)).not.toContain('M');
    const collapsed = plans(templateScene('cube'), 'A1', ['A', 'B']);
    const three = collapsed.recipes.find((recipe) => recipe.id === 'point-line.three-perpendiculars')!;
    const result = certify(collapsed.base, three, 'A1', ['A', 'B']);
    expect(result.found.proof.applications.some((app) => app.rule === 'perpendicular.three')).toBe(false);
    expect(result.found.proof.applications.some((app) => app.rule === 'projection.foot-line')).toBe(true);
  });

  it('refuses unsupported coordinates, collapsed carriers, routes and other distance families before search', () => {
    const base = createFigureSnapshot(templateScene('cube'), [], {}, {})!;
    const input = {
      base,
      question: { kind: 'distance-point-line' as const, point: 'A', line: ['A', 'B'] as const },
      context: PILOT_PROOF_CONTEXT,
    };
    expect(planPointLine({ ...input, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toEqual([]);
    expect(planPointLine({ ...input, question: { kind: 'distance-point-plane', point: 'A', plane: 'base' } })).toEqual([]);
    expect(planPointLine({ ...input, question: { ...input.question, line: ['A', 'A'] } })).toEqual([]);
    expect(
      planPointLine({
        ...input,
        base: {
          ...base,
          points: { ...base.points, X: { origin: 'given', definition: { kind: 'fixed', position: resolvePoint(base, 'A1')! } } },
        },
        question: { ...input.question, point: 'X' },
      }),
    ).toEqual([]);
  });
});

describe('direct regular point-line altitudes', () => {
  it('declares endpoint hexagon altitudes and square apothems across native roles and independent scales', () => {
    for (const [a, h] of [
      ['2/3', '7/2'],
      ['5', '1/3'],
      ['sqrt(2)', 'sqrt(3)'],
    ]) {
      const prism = templateScene('prism', { n: '6', a, h });
      for (const [point, line] of [
        ['A', ['C', 'F1']],
        ['B', ['D', 'A1']],
        ['A1', ['E1', 'B']],
      ] as const) {
        const { recipes } = plans(prism, point, line);
        // The measured foot and the endpoint altitude are retained as two alternatives of one family.
        const metric = recipes.find(
          (p) =>
            recipeFamily(p.id) === 'point-line.metric-foot' &&
            p.ruleIds.includes('regular.side-altitude') &&
            p.ruleIds.includes('metric.right-triangle-altitude'),
        )!;
        expect(Object.keys(metric.auxiliaries)).toHaveLength(1);
        expect(metric.ruleIds).not.toContain('regular.centre');
        expect(plans(prism, point, [line[1], line[0]]).recipes).toEqual(recipes);
      }
      const pyramid = templateScene('pyramid', { n: '4', a, h });
      for (const line of [
        ['A', 'B'],
        ['B', 'C'],
        ['D', 'C'],
        ['D', 'A'],
      ] as const) {
        const { recipes } = plans(pyramid, 'S', line);
        const three = recipes.find(
          (p) => recipeFamily(p.id) === 'point-line.three-perpendiculars' && p.ruleIds.includes('square.midpoint-radius'),
        )!;
        expect(Object.keys(three.auxiliaries)).toHaveLength(2);
        expect(three.ruleIds).not.toContain('metric.isosceles-altitude');
        expect(
          three.demands
            .flatMap((d) => d.facts)
            .some(
              (fact) =>
                fact.kind === 'length-sq' && fact.segment.includes('S') && fact.segment.some((p) => ['A', 'B', 'C', 'D'].includes(p)),
            ),
        ).toBe(false);
        expect(plans(pyramid, 'S', [line[1], line[0]]).recipes).toEqual(recipes);
      }
    }
  });

  it('keeps the triangular-prism rival and unrelated source roles outside the new recipes', () => {
    const prism = templateScene('prism', { n: '3', a: '4', h: '3' });
    const { recipes } = plans(prism, 'A1', ['B', 'C']);
    expect(recipes.map((r) => r.id)).toEqual(['point-line.metric-foot', 'point-line.three-perpendiculars']);
    expect(recipes.every((r) => !r.ruleIds.includes('square.midpoint-radius'))).toBe(true);
    const hex = plans(templateScene('prism', { n: '6', a: '4', h: '3' }), 'A', ['B', 'F1']);
    // The endpoint altitude needs a hexagon chord; the other line keeps only the measured foot, checked against the oracle.
    expect(hex.recipes.map((r) => r.id)).toEqual(['point-line.metric-foot']);
    expect(hex.recipes[0].ruleIds).not.toContain('metric.right-triangle-altitude');
    certify(hex.base, hex.recipes[0], 'A', ['B', 'F1']);
    const pyramid = plans(templateScene('pyramid', { n: '3', a: '4', h: '3' }), 'S', ['A', 'B']);
    expect(pyramid.recipes.every((r) => !r.ruleIds.includes('square.midpoint-radius'))).toBe(true);
    const base = createFigureSnapshot(prism, ['A1', 'B', 'C'], {}, {})!;
    expect(
      planPointLine({
        base: { ...base, admission: undefined },
        context: PILOT_PROOF_CONTEXT,
        question: { kind: 'distance-point-line', point: 'A1', line: ['B', 'C'] },
      }),
    ).toEqual([]);
  });

  it.each([
    [
      'hexagon-upper-rotated',
      'prism',
      { n: '6', a: '2/3', h: '7/2', origin: 'center' },
      'A1',
      ['B', 'E1'],
      8,
      ['alternatives', 'proposals'],
    ],
    ['square-rotated', 'pyramid', { n: '4', a: '5', h: '1/3', origin: 'center' }, 'S', ['C', 'B'], 9, ['alternatives']],
  ] as const)('certifies the independently scaled role %s', (id, kind, dimensions, point, line, cost, caps) => {
    const scene = templateScene(kind, dimensions);
    scene.points.reverse();
    scene.points.forEach((record, at) => {
      record.name = `Teacher${at}`;
    });
    const input = { ...assembleSolveInput({ scene, slots: { point: [point], line: [...line] } }), method: 'synthetic' as const };
    const prepared = preparePointLine(input);
    if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
    const outcome = solvePreparedPointLine(prepared, { rules: POINT_LINE_RULES });
    const directory = process.env.POINT_LINE_CLOSURE_CERTIFICATES;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, `${id}.bin`), serialize({ id, input, prepared, outcome }));
    }
    expect(['proved', 'render-error'], JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toContain(outcome.status);
    if (outcome.status !== 'proved' && outcome.status !== 'render-error') throw new Error(outcome.status);
    expect(outcome.proof.cost).toBe(cost);
    // On the hexagon prism the goal-driven alternative spends its whole proposal share beside the declared recipes.
    expect(outcome.stats.caps).toEqual(caps);
    const [p, a, b] = [point, ...line].map((name) => resolvePoint(outcome.snapshot, name)!);
    expect(outcome.value).toEqual(radDiv(vLenSq(vCross(vSub(p, a), vSub(b, a))), vLenSq(vSub(b, a))));
    expect(
      replay(outcome.snapshot, outcome.candidate, outcome.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: pointLineGoalPolicy(outcome.snapshot, prepared.question),
      }).ok,
    ).toBe(true);
  });

  it.each([
    ['school-prism6-triangle-altitude', 8, 1, 'regular.side-altitude'],
    ['school-pyramid4-apothem-distance', 9, 2, 'square.midpoint-radius'],
  ] as const)('certifies the cheaper book altitude for %s under the fixed public allocation', (id, cost, auxiliaryCount, rule) => {
    const loaded = loadLibraryTask(findLibraryTask(id)!);
    if (!loaded.ok) throw new Error(loaded.error);
    const input = { ...assembleSolveInput({ scene: loaded.loaded.scene, slots: loaded.loaded.slots }), method: 'synthetic' as const };
    const prepared = preparePointLine(input);
    if (prepared.status !== 'ready') throw new Error(JSON.stringify(prepared));
    const directory = process.env.POINT_LINE_CLOSURE_CERTIFICATES;
    const cached =
      process.env.POINT_LINE_CLOSURE_REPLAY === id && directory ? deserialize(readFileSync(join(directory, `${id}.bin`))) : undefined;
    if (cached) expect(cached.prepared).toEqual(prepared);
    const outcome: ReturnType<typeof solvePreparedPointLine> =
      cached?.outcome ?? solvePreparedPointLine(prepared, { rules: POINT_LINE_RULES });
    if (directory) {
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, `${id}.bin`), serialize({ id, input, prepared, outcome }));
    }
    expect(['proved', 'render-error'], JSON.stringify('stats' in outcome ? outcome.stats : outcome)).toContain(outcome.status);
    if (outcome.status !== 'proved' && outcome.status !== 'render-error') throw new Error(outcome.status);
    expect(outcome.proof.cost).toBe(cost);
    expect(outcome.proof.applications.flatMap((app) => app.introduces)).toHaveLength(auxiliaryCount);
    expect(outcome.proof.applications.some((app) => app.rule === rule)).toBe(true);
    expect(outcome.attempts).toHaveLength(prepared.plans.length);
    // The first scheduling round (at most three distinct approaches) shares the pool equally; later plans recycle the rest.
    const firstRound = Math.min(3, prepared.plans.length),
      shares = outcome.attempts.map((attempt) => attempt.allocatedLimits.proposals).sort((x, y) => y - x);
    expect(shares.slice(0, firstRound)).toEqual(Array(firstRound).fill(searchLimits().proposals / firstRound));
    expect(shares.slice(firstRound).every((share) => share <= shares[0])).toBe(true);
    expect(outcome.attempts.every((attempt) => attempt.allocatedLimits.auxiliaries === 3)).toBe(true);
    const [p, a, b] = [prepared.question.point, ...prepared.question.line].map((point) => resolvePoint(outcome.snapshot, point)!);
    expect(outcome.value).toEqual(radDiv(vLenSq(vCross(vSub(p, a), vSub(b, a))), vLenSq(vSub(b, a))));
    const options = { context: prepared.context, goalPolicy: pointLineGoalPolicy(outcome.snapshot, prepared.question) };
    expect(replay(outcome.snapshot, outcome.candidate, outcome.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(
      true,
    );
    // Deleting any dependency of the selected proof must invalidate the exact certificate.
    for (const app of outcome.proof.applications) {
      const { [app.id]: _removed, ...remaining } = outcome.store;
      expect(replay(outcome.snapshot, outcome.candidate, remaining, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
    }
    expect(
      replay(
        outcome.snapshot,
        outcome.candidate,
        outcome.store,
        POINT_LINE_RULES,
        undefined,
        { ...FIGURE_AUTHORITY, validate: () => false },
        options,
      ).ok,
    ).toBe(false);
    const altitude = outcome.proof.applications.find((app) => app.rule === rule)!;
    const checkedRule = POINT_LINE_RULES.find((entry) => entry.id === rule)!;
    const premises = altitude.premises.map((ref) => outcome.store[ref.app].outputs[ref.output]);
    for (let at = 0; at < premises.length; at++)
      expect(
        checkedRule.check(
          outcome.snapshot,
          altitude.binding,
          premises.filter((_, index) => index !== at),
        ),
      ).toBeNull();
  });
});
