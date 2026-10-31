import { distancePlanDescriptor } from '../planning/goalPlan';
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serialize } from 'node:v8';
import { createHash } from 'node:crypto';
import { RAD_ZERO } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import type { Scene } from '../../model/types';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { canonicalAngleTarget, factKey, planeId, stableKey } from '../claim/identity';
import { searchLimits, replay } from '../claim/replay';
import { search } from '../claim/search';
import { holds } from '../claim/truth';
import type { AngleTarget, PlaneRecord, ProofContext, ProofSnapshot, ReplayedProof, RuleRegistry, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { TRANSLATION_RULES } from '../rules/translation';
import { ELEMENTARY_METRIC_RULES } from '../rules/elementaryMetric';
import { definitionOctahedron } from '../rules/definitionOctahedron';
import { regularCentralAngle, regularChord } from '../rules/regularPolygon';
import { LINEAR_ANGLE_RULES } from '../rules/linearAngle';
import { angleDihedralRealization } from '../rules/dihedralRealization';
import { perpendicularThree } from '../rules/angleProjection';
import { sectionNativeFace, sectionNoncollinear } from '../rules/sectionIncidence';
import { sectionThalesConverse } from '../rules/sectionRatios';
import { focusAngleRules } from './demands';
import { planDihedral } from './dihedralStrategies';
import { angleMethodPolicy } from './methodPolicy';
import { checkedTeachingQuality, scoreTeachingQuality, TEACHING_WEIGHTS } from '../claim/teachingQuality';
import { repeatedFactApplications } from '../claim/teachingObjective';
import { ANGLE_RULES } from './registry';
import { ANGLE_RENDER_POLICY } from './renderPolicy';
import { prepareAngle } from './prepare';
import { solvePreparedAngle } from './solve';
import type { AngleQuestion, AngleStrategyInput } from './types';

const context: ProofContext = { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false };
const rules: RuleRegistry = [
  ...new Map(
    [
      ...POINT_PLANE_RULES,
      ...ANGLE_METRIC_RULES,
      ...TRANSLATION_RULES,
      ...ELEMENTARY_METRIC_RULES,
      definitionOctahedron,
      regularCentralAngle,
      regularChord,
      ...LINEAR_ANGLE_RULES,
      angleDihedralRealization,
      perpendicularThree,
      sectionNativeFace,
      sectionNoncollinear,
      sectionThalesConverse,
    ].map((rule) => [rule.id, rule]),
  ).values(),
];
const targetKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
function book(id: string): AngleStrategyInput {
  const task = findLibraryTask(id)!,
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const slots = loaded.loaded.slots;
  const ids = (key: string) => {
    const value = slots[key];
    if (!Array.isArray(value)) throw Error('Expected point fields');
    return value;
  };
  const planes: Record<string, PlaneRecord> = {};
  let question: AngleQuestion;
  if (task.kind === 'dihedral-edge')
    question = {
      kind: task.kind,
      target: { kind: 'dihedral', edge: ids('edge') as unknown as readonly [string, string], first: ids('p1')[0], second: ids('p2')[0] },
    };
  else {
    const first = ids('plane1') as unknown as Triple,
      second = ids('plane2') as unknown as Triple;
    planes[planeId(first)] = { triple: first };
    planes[planeId(second)] = { triple: second };
    question = { kind: 'angle-planes', target: { kind: 'planes', first: planeId(first), second: planeId(second) } };
  }
  const selected = Object.values(slots).flatMap((value) => (Array.isArray(value) ? value : []));
  const base = createFigureSnapshot(loaded.loaded.scene, selected, planes, {});
  if (!base) throw Error('Expected direct source');
  return { question, base, context };
}
function attempt(input: AngleStrategyInput, pick: number | string = 0, production = false) {
  const recipes = planDihedral(input);
  expect(recipes.length).toBeGreaterThanOrEqual(1);
  expect(recipes.length).toBeLessThanOrEqual(2);
  // Alternatives are ordered by identity, so a recipe is named rather than indexed when several apply.
  const recipe = typeof pick === 'string' ? recipes.find((item) => item.id === pick)! : recipes[pick],
    admission = input.base.admission!;
  expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(3);
  const snapshot = createFigureSnapshot(admission.scene, [...admission.selected, ...recipe.witnesses], recipe.planes, recipe.auxiliaries)!;
  expect(snapshot).not.toBeNull();
  const policy = angleMethodPolicy(snapshot, input.question, recipe.argument);
  const limits = { ...searchLimits() };
  // This helper certifies one independent recipe, rather than allocating a production competition.
  const found = search({
    snapshot,
    rules: focusAngleRules({ recipe, snapshot }, production ? ANGLE_RULES : rules),
    context,
    authority: FIGURE_AUTHORITY,
    limits,
    goalPolicy: policy,
    ...(production ? { renderPolicy: ANGLE_RENDER_POLICY } : {}),
    goal: (claim) => claim.kind === 'angle' && targetKey(claim.target) === targetKey(input.question.target),
  });
  return { recipe, found, snapshot, policy, limits };
}

function nativeInput(scene: Scene, first: Triple | string, second: Triple | string, edge?: readonly [string, string]): AngleStrategyInput {
  const planes: Record<string, PlaneRecord> = {};
  let question: AngleQuestion;
  if (typeof first === 'string' && typeof second === 'string' && edge) {
    question = { kind: 'dihedral-edge', target: { kind: 'dihedral', edge, first, second } };
    for (const side of [first, second]) {
      const triple: Triple = [...edge, side];
      planes[planeId(triple)] = { triple };
    }
  } else if (typeof first !== 'string' && typeof second !== 'string') {
    planes[planeId(first)] = { triple: first };
    planes[planeId(second)] = { triple: second };
    question = { kind: 'angle-planes', target: { kind: 'planes', first: planeId(first), second: planeId(second) } };
  } else throw Error('Invalid native question fixture');
  const selected = Object.values(planes).flatMap((record) => ('triple' in record ? [...record.triple] : []));
  const base = createFigureSnapshot(scene, selected, planes, {})!;
  if (!base) throw Error('Native source fixture rejected');
  return { base, question, context };
}

/** `expectedCaps` is the retention state of the search: the plane-section recipes find more alternatives than the search keeps. */
function proveNative(input: AngleStrategyInput, expectedCost: number, expectedCaps: readonly string[] = [], pick: number | string = 0) {
  const result = attempt(input, pick, true),
    checked = checkedAttempt(result);
  expect(checked.found.proof.cost).toBeLessThanOrEqual(expectedCost);
  expect(checked.found.stats.caps).toEqual(expectedCaps);
  expect(checked.found.proof.context).toEqual(input.context);
  expect(targetKey(checked.root.kind === 'angle' ? checked.root.target : input.question.target)).toBe(targetKey(input.question.target));
  expect(
    replay(checked.snapshot, checked.found.candidate, checked.found.store, ANGLE_RULES, result.limits, FIGURE_AUTHORITY, {
      context: input.context,
      goalPolicy: result.policy,
    }).ok,
  ).toBe(true);
  const directory = process.env.DIHEDRAL_CLOSURE_CERTIFICATES_DIR;
  if (directory) {
    mkdirSync(directory, { recursive: true });
    const id = createHash('sha256')
      .update(stableKey([input.question, checked.snapshot.id]))
      .digest('hex');
    const { policy: _policy, ...attempt } = result;
    writeFileSync(
      `${directory}/${id}.bin`,
      serialize({ input, attempts: [attempt], goals: goalApplications(checked.found.store, input.question) }),
    );
  }
  return checked;
}

function goalApplications(store: ReturnType<typeof search>['store'], question: AngleQuestion) {
  return Object.values(store).flatMap((app) =>
    app.outputs.flatMap((claim, output) =>
      claim.kind === 'angle' && targetKey(claim.target) === targetKey(question.target)
        ? [{ app: app.id, output, fact: factKey(claim) }]
        : [],
    ),
  );
}

function deleteCriticalPremises(result: { readonly snapshot: ProofSnapshot; readonly found: { readonly proof: ReplayedProof } }) {
  const byId = new Map(result.found.proof.applications.map((app) => [app.id, app]));
  const critical = new Set([
    'angle.dihedral-realization',
    'angle.linear-dihedral',
    'angle.planes',
    'angle.right-ratio',
    'metric.pythagoras',
    'metric.isosceles-altitude',
    'perpendicular.plane-direction',
    'projection.foot-line',
  ]);
  for (const app of byId.values()) {
    if (!critical.has(app.rule)) continue;
    const rule = ANGLE_RULES.find((rule) => rule.id === app.rule)!;
    const premises = app.premises.map((ref) => byId.get(ref.app)!.outputs[ref.output]);
    expect(rule.check(result.snapshot, app.binding, premises)).not.toBeNull();
    for (let i = 0; i < premises.length; i++)
      expect(
        rule.check(
          result.snapshot,
          app.binding,
          premises.filter((_, j) => i !== j),
        ),
        `${app.rule} premise ${i}`,
      ).toBeNull();
  }
}

describe('native box dihedral closure', () => {
  it.each([
    ['cube-dihedral-abc1', 'dihedral.native-box-transport', 2],
    ['cube-planes-angle', 'dihedral.native-box-plane-section', 4],
  ] as const)(
    'checks the actual book competition for %s: its printed steps and strict quality advantage over the independent rival',
    (id, winner, steps) => {
      const task = findLibraryTask(id)!,
        loaded = loadLibraryTask(task);
      if (!loaded.ok || (task.kind !== 'dihedral-edge' && task.kind !== 'angle-planes')) throw Error('Expected angle book fixture');
      const input = {
        ...assembleSolveInput({
          ...loaded.loaded,
          taskKind: task.kind,
          statement: {
            mode: 'scene' as const,
            nodes: loaded.loaded.statement,
            edited: false,
            generator: { kind: 'library' as const, taskId: id },
          },
        }),
        method: 'synthetic' as const,
      };
      const prepared = prepareAngle(task.kind, input);
      expect(prepared.status).toBe('ready');
      if (prepared.status !== 'ready') throw Error(prepared.reason);
      const independentWinner = checkedAttempt(attempt(book(id), winner, true));
      const independentRival = checkedAttempt(
        attempt(book(id), task.kind === 'angle-planes' ? 'dihedral.common-perpendicular' : 'dihedral.translated-perpendicular', true),
      );
      const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
      const directory = process.env.DIHEDRAL_CLOSURE_CERTIFICATES_DIR;
      if (directory && 'attempts' in outcome) {
        mkdirSync(directory, { recursive: true });
        writeFileSync(
          `${directory}/${id}.bin`,
          serialize({
            id,
            prepared,
            outcome,
            goals: outcome.attempts.map((attempt) => ({
              planId: attempt.id,
              refs: goalApplications(attempt.found.store, prepared.question),
            })),
          }),
        );
      }
      expect(outcome.status, 'error' in outcome ? outcome.error : 'reason' in outcome ? outcome.reason : outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.planId).toBe('ordinary.angle.acyclic-v1');
      expect(outcome.solution.steps).toHaveLength(steps);
      // The angle domains rank by the teaching objective, so "cheaper" is the ranking score, not the base cost.
      const selection = outcome.selection;
      expect(selection?.mode).toBe('teaching');
      for (const rival of selection?.scores ?? [])
        if (rival.plan !== outcome.planId) expect(selection!.score, `${rival.plan} is dearer`).toBeLessThan(rival.score);
      const qualityScore = (snapshot: ProofSnapshot, proof: ReplayedProof) => {
        const rated = scoreTeachingQuality(checkedTeachingQuality(snapshot, proof, ANGLE_RULES), TEACHING_WEIGHTS);
        expect(rated).not.toBeNull();
        if (!rated) throw Error('Unmeasured independently checked argument');
        return rated.score + repeatedFactApplications(proof);
      };
      expect(qualityScore(outcome.snapshot, outcome.proof)).toBeLessThanOrEqual(
        qualityScore(independentWinner.snapshot, independentWinner.found.proof),
      );
      expect(qualityScore(outcome.snapshot, outcome.proof)).toBeLessThan(
        qualityScore(independentRival.snapshot, independentRival.found.proof),
      );
      expect(outcome.solution.answerTex).toBe(task.expected);
      expect(outcome.proof.context).toEqual(prepared.context);
      expect(outcome.attempts).toHaveLength(1);
      for (const key of ['proposals', 'combinations', 'expansions', 'goals'] as const)
        expect(outcome.stats[key]).toBeLessThanOrEqual(searchLimits()[key]);
      for (const attempt of outcome.attempts) {
        expect(attempt.found.stats.proposals).toBeLessThanOrEqual(attempt.allocatedLimits.proposals);
        expect(attempt.allocatedLimits.auxiliaries).toBe(3);
      }
      const policy = angleMethodPolicy(outcome.snapshot, prepared.question, 'geometry');
      expect(
        replay(outcome.snapshot, outcome.candidate, outcome.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy: policy,
        }).ok,
      ).toBe(true);
      const root = outcome.proof.applications.find((application) => application.id === outcome.proof.root.app)!.outputs[
        outcome.proof.root.output
      ];
      expect(holds(outcome.snapshot, root)).toBe(true);
      deleteCriticalPremises({ snapshot: outcome.snapshot, found: outcome });
      // A dihedral target is unordered: the proof may spell its two sides in either order.
      expect(root.kind === 'angle' && stableKey(canonicalAngleTarget(root.target))).toBe(
        stableKey(canonicalAngleTarget(prepared.question.target)),
      );
    },
  );
  it('proves the signed native transport without a constructed or substituted side', () => {
    const input = nativeInput(templateScene('cube', { a: '3' }), 'D', 'C1', ['A', 'B']);
    const result = proveNative(input, 3);
    expect(distancePlanDescriptor(result, 'angle').id).toBe('dihedral.native-box-transport');
    expect(result.recipe.auxiliaries).toEqual({});
    expect(result.root.kind === 'angle' && result.root.target).toEqual(input.question.target);
    deleteCriticalPremises(result);
  });
  it('chooses the unsigned native plane witness below the lifted corner', () => {
    const input = nativeInput(templateScene('cube', { a: '3' }), ['A', 'B', 'C'], ['B', 'D', 'C1']);
    const result = proveNative(input, 13, ['alternatives'], 'dihedral.native-box-plane-section');
    expect(distancePlanDescriptor(result, 'angle').id).toBe('dihedral.native-box-plane-section');
    expect(Object.keys(result.recipe.auxiliaries)).toHaveLength(1);
    expect(result.found.proof.applications.filter((app) => app.rule === 'metric.pythagoras')).toHaveLength(3);
    expect(result.found.proof.applications.some((app) => app.rule === 'angle.cosine')).toBe(false);
    deleteCriticalPremises(result);
  });
  it('preserves signed witnesses across native face roles, edge reversal, side exchange and renames', () => {
    const frames = [
      [
        ['A', 'B', 'C', 'D'],
        ['A1', 'B1', 'C1', 'D1'],
      ],
      [
        ['A1', 'B1', 'C1', 'D1'],
        ['A', 'B', 'C', 'D'],
      ],
      [
        ['A', 'B', 'B1', 'A1'],
        ['D', 'C', 'C1', 'D1'],
      ],
      [
        ['B', 'C', 'C1', 'B1'],
        ['A', 'D', 'D1', 'A1'],
      ],
      [
        ['C', 'D', 'D1', 'C1'],
        ['B', 'A', 'A1', 'B1'],
      ],
      [
        ['D', 'A', 'A1', 'D1'],
        ['C', 'B', 'B1', 'C1'],
      ],
    ];
    for (const [frame, opposite] of frames)
      for (const at of [0, 1, 2, 3]) {
        const renamed = at % 2 === 1,
          id = (p: string) => (renamed ? `native-${p}` : p);
        const scene = templateScene('box', { a: '2', b: '3', c: '5' });
        scene.points = scene.points.map((point) => ({ ...point, id: id(point.id), name: `Teacher ${point.name}` }));
        const edge = [id(frame[at]), id(frame[(at + 1) % 4])] as const;
        const side = id(frame[(at + 3) % 4]),
          raised = id(opposite[(at + 2) % 4]);
        const input = nativeInput(scene, at % 2 ? raised : side, at % 2 ? side : raised, at % 2 ? [edge[1], edge[0]] : edge);
        const result = proveNative(input, 3);
        expect(result.recipe.auxiliaries).toEqual({});
        const root = result.found.proof.applications.find((app) => app.id === result.found.proof.root.app)!;
        expect(root.binding.kind).toBe('angle.dihedral-realization');
        if (input.question.kind !== 'dihedral-edge' || root.binding.kind !== 'angle.dihedral-realization')
          throw Error('Expected signed target');
        expect([root.binding.first, root.binding.second]).toEqual([input.question.target.first, input.question.target.second]);
        const reordered = {
          ...input,
          base: {
            ...input.base,
            points: Object.fromEntries(Object.entries(input.base.points).reverse()),
            sources: Object.fromEntries(Object.entries(input.base.sources).reverse()),
          },
        };
        expect(stableKey(planDihedral(reordered))).toBe(stableKey(planDihedral(input)));
      }
  });
  it('selects unsigned witnesses on every square native face with either plane order and diagonal', () => {
    const frames = [
      [
        ['A', 'B', 'C', 'D'],
        ['A1', 'B1', 'C1', 'D1'],
      ],
      [
        ['A1', 'B1', 'C1', 'D1'],
        ['A', 'B', 'C', 'D'],
      ],
      [
        ['A', 'B', 'B1', 'A1'],
        ['D', 'C', 'C1', 'D1'],
      ],
      [
        ['B', 'C', 'C1', 'B1'],
        ['A', 'D', 'D1', 'A1'],
      ],
      [
        ['C', 'D', 'D1', 'C1'],
        ['B', 'A', 'A1', 'B1'],
      ],
      [
        ['D', 'A', 'A1', 'D1'],
        ['C', 'B', 'B1', 'C1'],
      ],
    ];
    for (const [frame, opposite] of frames)
      for (const at of [0, 1, 2, 3]) {
        const id = (p: string) => (at % 2 ? `renamed-${p}` : p);
        const scene = templateScene('cube', { a: 'sqrt(3)' });
        scene.points = scene.points.map((p) => ({ ...p, id: id(p.id), name: `Teacher ${p.name}` }));
        const base: Triple = [id(frame[(at + 2) % 4]), id(frame[(at + 1) % 4]), id(frame[(at + 3) % 4])];
        const oblique: Triple = [id(frame[(at + 3) % 4]), id(opposite[at]), id(frame[(at + 1) % 4])];
        const input = nativeInput(scene, at % 2 ? oblique : base, at % 2 ? base : oblique);
        const result = proveNative(input, 13, ['alternatives'], 'dihedral.native-box-plane-section');
        const root = result.found.proof.applications.find((app) => app.id === result.found.proof.root.app)!;
        expect(root.binding.kind).toBe('angle.planes');
        if (root.binding.kind !== 'angle.planes') throw Error('Expected planes');
        expect([root.binding.firstSide, root.binding.secondSide]).toEqual(
          at % 2 ? [id(opposite[at]), id(frame[at])] : [id(frame[at]), id(opposite[at])],
        );
      }
  });
  it('keeps the native routes exact over positive dimensions and rejects semantic aliases', () => {
    for (const [a, b, h] of [
      ['1/7', '1/7', '11'],
      ['sqrt(2)', 'sqrt(2)', 'sqrt(3)'],
      ['13', '13', '1/17'],
    ]) {
      const scene = templateScene('box', { a, b, c: h });
      proveNative(nativeInput(scene, 'D', 'C1', ['B', 'A']), 3);
      proveNative(nativeInput(scene, ['D', 'A', 'B'], ['D', 'C1', 'B']), 13, ['alternatives']);
    }
    const scene = templateScene('cube', { a: '3' });
    scene.points.push({ id: 'alias-D', name: 'Authored D', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'D', t: '1' } });
    const alias = nativeInput(scene, 'alias-D', 'C1', ['A', 'B']);
    expect(planDihedral(alias).some((recipe) => recipe.id === 'dihedral.native-box-transport')).toBe(false);
    const unsignedAlias = nativeInput(scene, ['A', 'B', 'C'], ['B', 'D', 'A1']);
    expect(planDihedral(unsignedAlias)[0].demands.some((d) => d.binding.kind === 'angle.linear-dihedral' && d.binding.first === 'A')).toBe(
      true,
    );
    const signedOpposite = nativeInput(scene, 'A', 'C1', ['B', 'D']);
    expect(planDihedral(signedOpposite).some((recipe) => recipe.id.startsWith('dihedral.native-box-'))).toBe(false);
    const rectangle = nativeInput(templateScene('box', { a: '2', b: '3', c: '4' }), ['A', 'B', 'C'], ['B', 'D', 'C1']);
    expect(planDihedral(rectangle).some((recipe) => recipe.id === 'dihedral.native-box-plane-section')).toBe(false);
  });
});
function checkedAttempt(result: ReturnType<typeof attempt>) {
  const { recipe, found, snapshot, policy, limits } = result;
  expect(found.status, JSON.stringify(found.stats)).toBe('proved');
  if (found.status !== 'proved') throw Error(found.reason);
  expect(replay(snapshot, found.candidate, found.store, rules, limits, FIGURE_AUTHORITY, { context, goalPolicy: policy }).ok).toBe(true);
  const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!.outputs[found.proof.root.output];
  expect(holds(snapshot, root)).toBe(true);
  expect(recipe.demands.some((d) => d.binding.kind === 'angle.linear-dihedral' || d.binding.kind === 'angle.dihedral-realization')).toBe(
    true,
  );
  return { recipe, found, root, snapshot };
}
function prove(input: AngleStrategyInput, index = 0) {
  return checkedAttempt(attempt(input, index));
}

describe('finite dihedral argument recipes', () => {
  it.each(['pyramid-dihedral-base', 'school-pyramid4-base-dihedral'])('native pyramid midline competes for %s', (id) => {
    const input = book(id),
      recipes = planDihedral(input);
    expect(recipes.map((r) => r.id)).toEqual(['dihedral.native-pyramid-midline', 'dihedral.translated-perpendicular']);
    const attempts = [attempt(input), attempt(input, 1)];
    const short = checkedAttempt(attempts[0]);
    const directory = process.env.PYRAMID_DIHEDRAL_CERTIFICATES_DIR;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      writeFileSync(`${directory}/${id}.bin`, serialize({ input, attempts: attempts.map(({ policy: _policy, ...rest }) => rest) }));
    }
    expect(Object.keys(short.recipe.auxiliaries)).toHaveLength(2);
    expect(short.found.proof.cost).toBeLessThan(34);
    if (attempts[1].found.status === 'proved') {
      const translated = checkedAttempt(attempts[1]);
      expect(short.found.proof.cost).toBeLessThan(translated.found.proof.cost);
      expect(short.root).toEqual(translated.root);
    }
    expect(short.found.stats.caps.every((cap) => cap === 'alternatives')).toBe(true);
    expect(short.found.proof.applications.some((a) => a.rule === 'section.thales-converse')).toBe(true);
    expect(short.found.proof.applications.some((a) => a.rule === 'perpendicular.three')).toBe(true);
    expect(short.found.proof.applications.some((a) => a.rule === 'construction.translation')).toBe(false);
  });
  it('native pyramid midline covers the native side orbits, edge reversal and side exchange', () => {
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    const base = createFigureSnapshot(scene, ['A', 'B', 'C', 'D', 'S'], {}, {})!;
    if (base.figure?.kind !== 'regular-pyramid') throw Error('Expected pyramid');
    const cycle = base.figure.base,
      apex = base.figure.apex;
    for (let at = 0; at < 4; at++)
      for (const reverse of [false, true]) {
        const edge = [cycle[at], cycle[(at + 1) % 4]] as const;
        for (const point of cycle.filter((p) => !edge.includes(p)))
          for (const swap of [false, true]) {
            const input: AngleStrategyInput = {
              base,
              context,
              question: {
                kind: 'dihedral-edge',
                target: {
                  kind: 'dihedral',
                  edge: reverse ? [edge[1], edge[0]] : edge,
                  first: swap ? apex : point,
                  second: swap ? point : apex,
                },
              },
            };
            const result = prove(input);
            expect(distancePlanDescriptor(result, 'angle').id).toBe('dihedral.native-pyramid-midline');
            expect(result.found.proof.cost).toBe(12);
            expect(result.found.stats.caps.every((cap) => cap === 'alternatives')).toBe(true);
            expect(targetKey(result.root.kind === 'angle' ? result.root.target : input.question.target)).toBe(
              targetKey(input.question.target),
            );
            const reordered = {
              ...input,
              base: {
                ...base,
                points: Object.fromEntries(Object.entries(base.points).reverse()),
                sources: Object.fromEntries(Object.entries(base.sources).reverse()),
              },
            };
            expect(stableKey(planDihedral(reordered))).toBe(stableKey(planDihedral(input)));
          }
      }
  });
  it('native pyramid midline uses the two actual leg metrics over positive dimensions', () => {
    for (const [a, h] of [
      ['1/7', '9'],
      ['11', '1/13'],
      ['sqrt(2)', 'sqrt(3)'],
    ]) {
      const scene = templateScene('pyramid', { n: '4', a, h });
      for (const side of ['C', 'D']) {
        const base = createFigureSnapshot(scene, ['A', 'B', side, 'S'], {}, {})!;
        const input: AngleStrategyInput = {
          base,
          context,
          question: { kind: 'dihedral-edge', target: { kind: 'dihedral', edge: ['A', 'B'], first: side, second: 'S' } },
        };
        const { found, recipe } = prove(input);
        expect(found.proof.cost).toBe(12);
        expect(found.stats.caps.every((cap) => cap === 'alternatives')).toBe(true);
        expect(
          recipe.demands.some((d) => d.binding.kind === 'metric.affine-length' || d.binding.kind === 'metric.translation-length'),
        ).toBe(false);
      }
    }
  });
  it('native pyramid midline never broadens source, route or method eligibility', () => {
    const input = book('pyramid-dihedral-base');
    for (const excluded of [
      { ...input, context: { ...context, method: 'volume' as const } },
      { ...input, route: { kind: 'plane' as const, points: ['A', 'B', 'C'] } },
      book('school-pyramid3-base-dihedral'),
    ])
      expect(planDihedral(excluded).some((r) => r.id === 'dihedral.native-pyramid-midline')).toBe(false);
  });
  it.each([
    'cube-planes-angle',
    'cube-dihedral-abc1',
    'pyramid-dihedral-base',
    'tetrahedron-dihedral',
    'school-box-oblique-plane',
    'school-pyramid4-base-dihedral',
    'school-pyramid3-base-dihedral',
    'school-octahedron-obtuse-dihedral',
  ])('replays the independently measured transverse triangle for %s', (id) => {
    const input = book(id),
      { root } = prove(input);
    if (root.kind !== 'angle') throw Error('Expected angle');
    expect(root.value.cosSign).toBe(id === 'school-octahedron-obtuse-dihedral' ? -1 : 1);
  });
  it('keeps role recipes stable under edge reversal and source record order', () => {
    const input = book('tetrahedron-dihedral');
    if (input.question.kind !== 'dihedral-edge') throw Error('Expected edge');
    const reversed: AngleStrategyInput = {
      ...input,
      question: {
        ...input.question,
        target: { ...input.question.target, edge: [...input.question.target.edge].reverse() as unknown as readonly [string, string] },
      },
      base: {
        ...input.base,
        points: Object.fromEntries(Object.entries(input.base.points).reverse()),
        sources: Object.fromEntries(Object.entries(input.base.sources).reverse()),
      },
    };
    expect(stableKey(planDihedral(reversed))).toBe(stableKey(planDihedral(input)));
    const { root } = prove(reversed);
    if (root.kind !== 'angle') throw Error('Expected angle');
    expect(targetKey(root.target)).toBe(targetKey(input.question.target));
  });
  it('refuses parallel planes, missing common witnesses, public volume and unmapped routes before search', () => {
    for (const second of [
      ['A1', 'B1', 'C1'],
      ['A1', 'C1', 'D'],
    ] as const) {
      const first: Triple = ['A', 'B', 'C'],
        planes = { first: { triple: first }, second: { triple: second } };
      const base = createFigureSnapshot(templateScene('cube', { a: '4' }), [...first, ...second], planes, {})!;
      expect(
        planDihedral({ base, context, question: { kind: 'angle-planes', target: { kind: 'planes', first: 'first', second: 'second' } } }),
      ).toEqual([]);
    }
    const input = book('tetrahedron-dihedral');
    expect(planDihedral({ ...input, context: { ...context, method: 'volume' } })).toEqual([]);
    expect(planDihedral({ ...input, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toEqual([]);
  });
});
