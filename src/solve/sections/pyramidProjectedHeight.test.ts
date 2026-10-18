import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { Window } from 'happy-dom';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { vEq } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radAdd, radDiv, radEq, radFromInt, radMul, radSquare, radSub } from '../../math/rad';
import { setAppLocale } from '../../i18n/locale';
import { application, ref } from '../claim/core.testSupport';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds, resolvePoint } from '../claim/truth';
import { applyMeasureScale } from '../dimensions';
import type { Application, EvidenceRef, FactEntry, ProofContext, ProofSnapshot } from '../claim/types';
import { checkedProofQuality as proofQuality } from '../claim/proofQuality';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { parallelFaceSectionCorners } from './parallelFaceSectionStrategies';
import { extendParallelFaceSectionAreaRecipes } from './parallelFaceSectionAreaStrategies';
import { extendPyramidProjectedHeightRecipe } from './pyramidProjectedHeightStrategies';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS, SECTION_RULES as RULES } from './registry';
import { solveSection } from './solve';
import { pyramidProjectedHeightTeachingModel } from './pyramidProjectedHeightTeaching';
import type { SectionPlanner, SectionPlanRecipe } from './types';

const planner: SectionPlanner = (input) =>
  parallelFaceSectionCorners(input).flatMap((c) => {
    const recipe = extendPyramidProjectedHeightRecipe(input.base, input.context, c);
    return recipe ? [recipe] : [];
  });
afterEach(() => setAppLocale('ru'));
function input(a = '6', h = '4', t = '1/2', turn = 0, reverse = false) {
  const cycle = ['A', 'B', 'C', 'D'];
  const [A, B, C] = [0, 1, 2].map((i) => cycle[(i + turn) % 4]);
  let scene = templateScene('pyramid', { n: '4', a, h });
  scene = addPoint(scene, {
    name: 'M',
    role: 'aux',
    def: { kind: 'on-line', a: reverse ? C : 'S', b: reverse ? 'S' : C, t: reverse ? `1-(${t})` : t },
  }).scene;
  if (reverse) {
    scene.points.reverse();
    scene.points.forEach((p, i) => {
      p.name = `Z${i}`;
    });
  }
  return {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: reverse ? ['M', B, A] : [A, B, 'M'] } }),
    chapter: 'polyhedra' as const,
    method: 'synthetic' as const,
  };
}
function checkedRecipe(snapshot: ProofSnapshot, recipe: SectionPlanRecipe, context: ProofContext) {
  const ordered = [...RULES].sort((a, b) => a.cost - b.cost);
  const rules = focusRules(snapshot, recipe.demands, ordered, recipe.ruleIds, { finiteOnly: true });
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>();
  const applied = new Set<string>();
  let root: EvidenceRef | undefined,
    charges = 0;
  for (let round = 0; round < 30 && !root; round++) {
    let progress = false;
    for (const rule of rules)
      for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => ++charges <= 200000 })) {
        const key = stableKey(proposal.binding);
        if (applied.has(key)) continue;
        const premises = proposal.premises.map((key) => facts.get(key)!.claim);
        const checked = rule.check(snapshot, proposal.binding, premises);
        expect(checked, key).not.toBeNull();
        applied.add(key);
        if (checked!.outputs.every((claim) => facts.has(factKey(claim)))) continue;
        const app = application(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => evidence.get(key)!),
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
          if (claim.kind === 'section-area-sq') root = ref(app, i);
        });
        progress = true;
      }
    if (!progress) break;
  }
  if (!root)
    throw new Error(
      `Unresolved parallel-face recipe (${charges} charges): ${recipe.demands
        .filter((d) => !applied.has(stableKey(d.binding)))
        .map((d) => JSON.stringify(d.binding, (_key, value) => (typeof value === 'bigint' ? String(value) : value)))
        .join('\n')}`,
    );
  const used = new Set<string>();
  const visit = (r: EvidenceRef) => {
    if (used.has(r.app)) return;
    used.add(r.app);
    apps.get(r.app)!.premises.forEach(visit);
  };
  visit(root);
  const candidate = { root, applications: [...used] },
    store = Object.fromEntries(apps);
  const answer = replay(snapshot, candidate, store, RULES, { auxiliaries: 3, goalCorners: recipe.goalCorners.length }, SECTION_AUTHORITY, {
    context,
    goalPolicy: sectionGoalPolicy(snapshot, context),
  });
  if (!answer.ok) throw new Error(answer.error);
  const claim = apps.get(root.app)!.outputs[root.output];
  if (claim.kind !== 'section-area-sq') throw new Error('Expected area root');
  return { proof: answer.proof, store, candidate, claim, charges };
}
function run(request = input()) {
  const ready = prepareSection(request, 'section', planner);
  expect(ready.status).toBe('ready');
  if (ready.status !== 'ready') throw Error(ready.reason);
  const plan = ready.plans.find((p) => p.recipe.id.endsWith('.projected-height'));
  if (!plan) throw Error('Missing projected-height candidate');
  const checked = checkedRecipe(plan.snapshot, plan.recipe, ready.context);
  return { ...checked, ...plan, context: ready.context };
}
function expected(a: string, h: string, t: string) {
  const sum = radAdd(RAD_ONE, q(t)),
    rest = radSub(RAD_ONE, q(t));
  const height2 = radAdd(radMul(radSquare(q(h)), radSquare(rest)), radDiv(radMul(radSquare(q(a)), radSquare(sum)), radFromInt(4))!);
  return radDiv(radMul(radMul(radSquare(q(a)), radSquare(sum)), height2), radFromInt(4))!;
}

describe('regular square pyramid projected-height candidate', () => {
  it('replays the whole projected school proof and prices every actual auxiliary', () => {
    const r = run();
    expect(radEq(r.claim.value, q('7857/16'))).toBe(true);
    const kinds = r.proof.applications.map((a) => a.rule);
    expect(kinds).toContain('perpendicular.three');
    expect(kinds).toContain('section.division-solve');
    expect(kinds).not.toContain('metric.affine-length');
    expect(kinds).not.toContain('metric.foot-line-lengths');
    expect(kinds.filter((k) => k === 'metric.pythagoras')).toHaveLength(1);
    for (const app of r.proof.applications) for (const claim of app.outputs) expect(holds(r.snapshot, claim), factKey(claim)).toBe(true);
    const quality = proofQuality(r.snapshot, r.proof, RULES);
    expect(quality.auxiliaryPoints).toBe(4);
    const foot = r.proof.applications.find((a) => a.binding.kind === 'perpendicular.three')!;
    if (foot.binding.kind !== 'perpendicular.three') throw Error('Missing height');
    const measured = (a: string, b: string) =>
      r.proof.applications
        .flatMap((app) => app.outputs)
        .find((c) => c.kind === 'length-sq' && factKey({ ...c, segment: [a, b] }) === factKey(c));
    expect(measured('M', foot.binding.projection)).toMatchObject({ value: q('4') });
    expect(measured(foot.binding.projection, foot.binding.foot)).toMatchObject({ value: q('81/4') });
    expect(measured('M', foot.binding.foot)).toMatchObject({ value: q('97/4') });
  });
  it('sweeps rational dimensions and interior shares close to either boundary', () => {
    for (const a of ['2/3', '6', '11/2'])
      for (const h of ['3/4', '4'])
        for (const t of ['1/100', '1/3', '1/2', '4/5', '99/100']) {
          const r = run(input(a, h, t));
          expect(radEq(r.claim.value, expected(a, h, t)), `${a}/${h}/${t}`).toBe(true);
        }
  });
  it('retains the proof under cyclic base changes, renamed points, reversed shares and point order', () => {
    for (let turn = 0; turn < 4; turn++) {
      const r = run(input('7/3', '5/2', '2/5', turn, true));
      expect(radEq(r.claim.value, expected('7/3', '5/2', '2/5'))).toBe(true);
    }
  });
  it('does not apply the four-corner candidate at degenerate endpoints or to broken givens', () => {
    for (const t of ['0', '1', '-1/10', '11/10']) {
      const p = prepareSection(input('6', '4', t), 'section', planner);
      expect(p.status !== 'ready' || p.plans.every((p) => !p.recipe.id.endsWith('.projected-height'))).toBe(true);
    }
    const r = run();
    const changed = { ...r.snapshot, figure: { ...r.snapshot.figure!, height: q('5') } } as ProofSnapshot;
    expect(
      replay(changed, r.candidate, r.store, RULES, { auxiliaries: 3, goalCorners: 1 }, SECTION_AUTHORITY, {
        context: r.context,
        goalPolicy: sectionGoalPolicy(r.snapshot, r.context),
      }).ok,
    ).toBe(false);
    for (const app of r.proof.applications.filter((a) =>
      [
        'section.thales',
        'section.thales-converse',
        'section.division-solve',
        'perpendicular.parallel-normal',
        'perpendicular.three',
        'metric.pythagoras',
      ].includes(a.rule),
    )) {
      const rule = RULES.find((rule) => rule.id === app.rule)!;
      const premises = app.premises.map((ref) => r.store[ref.app].outputs[ref.output]);
      for (let i = 0; i < premises.length; i++)
        expect(
          rule.check(
            r.snapshot,
            app.binding,
            premises.filter((_, j) => i !== j),
          ),
        ).toBeNull();
      const bad = {
        ...app,
        outputs: app.outputs.map((c) =>
          c.kind === 'length-sq'
            ? { ...c, value: radAdd(c.value, RAD_ONE) }
            : c.kind === 'division'
              ? { ...c, t: radAdd(c.t, RAD_ONE) }
              : c,
        ),
      };
      if (stableKey(bad.outputs) !== stableKey(app.outputs))
        expect(
          replay(r.snapshot, r.candidate, { ...r.store, [app.id]: bad }, RULES, { auxiliaries: 3, goalCorners: 1 }, SECTION_AUTHORITY, {
            context: r.context,
            goalPolicy: sectionGoalPolicy(r.snapshot, r.context),
          }).ok,
        ).toBe(false);
    }
  });
  it('selects the projected proof for a renamed, rotated non-midpoint public input', () => {
    const result = solveSection(input('7/3', '5/2', '2/5', 2, true), 'section', { planners: SECTION_AREA_PLANNERS });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, expected('7/3', '5/2', '2/5'))).toBe(true);
    expect(result.proof.applications.some((app) => app.rule === 'perpendicular.three')).toBe(true);
    expect(result.visibleSteps).toBe(5);
  });
  it('competes as an ordinary school candidate alongside the existing area route', () => {
    const request = input();
    const ready = prepareSection(request, 'section', (i) =>
      parallelFaceSectionCorners(i).flatMap((c) => extendParallelFaceSectionAreaRecipes(i.base, i.context, c)),
    );
    if (ready.status !== 'ready') throw Error(ready.reason);
    const prior = checkedRecipe(ready.plans[0].snapshot, ready.plans[0].recipe, ready.context);
    const next = run(request);
    expect(pyramidProjectedHeightTeachingModel(next.snapshot, next.proof)).not.toBeNull();
    expect(proofQuality(next.snapshot, next.proof, RULES).cost).toBeLessThan(
      proofQuality(ready.plans[0].snapshot, prior.proof, RULES).cost,
    );
    const publicResult = solveSection(request, 'section', { planners: SECTION_AREA_PLANNERS });
    expect(
      publicResult.status,
      JSON.stringify(
        'attempts' in publicResult
          ? publicResult.attempts.map((a) => ({
              id: a.id,
              status: a.found.status,
              stats: a.found.stats,
              rejected: a.found.agenda?.renderRejected,
            }))
          : publicResult,
      ),
    ).toBe('proved');
    if (publicResult.status !== 'proved') throw Error(publicResult.status);
    expect(publicResult.proof.applications.some((a) => a.rule === 'perpendicular.three')).toBe(true);
    expect(radEq(publicResult.squaredArea, next.claim.value)).toBe(true);
    const model = pyramidProjectedHeightTeachingModel(publicResult.snapshot, publicResult.proof)!;
    expect(model).not.toBeNull();
    expect(publicResult.visibleSteps).toBe(5);
    for (const [i, stage] of model.stages.entries()) {
      const cues = publicResult.solution.steps[i].cues;
      for (const witness of stage.witnesses?.segments ?? []) {
        const [a, b] = witness.line.map((p) => resolvePoint(publicResult.snapshot, p)!);
        expect(
          cues.some((cue) => cue.kind === 'segment' && ((vEq(cue.from, a) && vEq(cue.to, b)) || (vEq(cue.from, b) && vEq(cue.to, a)))),
        ).toBe(true);
      }
    }
    const scaled = applyMeasureScale(publicResult.solution, 'section', SYMBOL_SCALE);
    expect(scaled.answerTex).toContain('a^{2}');
    expect(scaled.steps[0].id).toBe('scale-normalization');
    for (const unit of ['mm', 'cm', 'dm', 'm'] as const) {
      const physical = applyMeasureScale(publicResult.solution, 'section', unitScale(unit));
      expect(physical.answerTex).not.toBe(publicResult.solution.answerTex);
      expect(physical.steps).toBe(publicResult.solution.steps);
    }
    setAppLocale('en');
    const english = solveSection(request, 'section', { planners: SECTION_AREA_PLANNERS });
    expect(english.status).toBe('proved');
    if (english.status !== 'proved') throw Error(english.status);
    expect(english.solution.steps.flatMap((s) => [s.title, s.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
    const document = new Window().document;
    for (const solution of [publicResult.solution, english.solution])
      for (const step of solution.steps) {
        expect(step.lines.length).toBeLessThanOrEqual(9);
        for (const line of step.lines) {
          const frame = document.createElement('div');
          frame.innerHTML = renderToString(line, { throwOnError: true, output: 'mathml' });
          expect([...frame.querySelectorAll('mfrac')].some((fraction) => fraction.parentElement?.closest('mfrac'))).toBe(false);
        }
      }
  }, 20000);
});
