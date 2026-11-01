import { afterEach, describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { focusRules } from '../planning/focus';
import { factKey, stableKey } from '../claim/identity';
import { application, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { setAppLocale } from '../../i18n/locale';
import { renderToString } from 'katex';
import { renderSectionSolution } from './templates';
import { createSectionRenderPolicy } from './renderPolicy';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS, SECTION_KIND_PLANNERS, SECTION_RULES } from './registry';
import { solvePreparedSection } from './solve';
import { hexagonalPrismContourTeachingModel } from './hexagonalPrismTeaching';
import { sectionTeachingModel } from './teachingModel';

afterEach(() => setAppLocale('ru'));

describe('opposite-edge section of a regular hexagonal prism', () => {
  it.each([
    { a: '2', h: '3', anchors: ['A1', 'B1', 'D'], production: true },
    { a: '1/2', h: '5/3', anchors: ['B1', 'C1', 'E'], production: false },
    { a: 'sqrt(2)', h: 'sqrt(3)', anchors: ['A', 'B', 'D1'], production: false },
    { a: '2', h: '7/2', anchors: ['F1', 'E1', 'B'], production: false },
  ])('completes the school proof for side $a and height $h', ({ a, h, anchors, production }) => {
    const source = assembleSolveInput({
      scene: templateScene('prism', { n: '6', a, h }),
      taskKind: 'section',
      slots: { plane: anchors },
    });
    if (!production) source.scene!.points.forEach((point, at) => (point.name = `Teacher${at + 1}`));
    const prepared = prepareSection({ ...source, method: 'synthetic', chapter: 'perpendicularity' }, 'section', SECTION_AREA_PLANNERS);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    expect(prepared.capability).toMatchObject({ family: 'midpoint-section', orbit: 'prism6-opposite-edge-hexagon' });
    expect(prepared.plans[0].recipe.goalCorners).toHaveLength(2);
    const { snapshot, recipe } = prepared.plans[0];
    const rules = focusRules(snapshot, recipe.demands, SECTION_RULES, recipe.ruleIds);
    const facts = new Map<string, FactEntry>(),
      evidence = new Map<string, EvidenceRef>(),
      apps = new Map<string, Application>();
    const applied = new Set<string>();
    for (let round = 0; round < 30; round++) {
      let progress = false;
      for (const rule of rules)
        for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => true })) {
          const key = stableKey(proposal.binding);
          if (applied.has(key)) continue;
          const checked = rule.check(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => facts.get(key)!.claim),
          );
          if (!checked) throw Error(`Unchecked ${rule.id}`);
          applied.add(key);
          const app = application(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => evidence.get(key)!),
            checked.outputs,
            checked.introduces,
          );
          apps.set(app.id, app);
          checked.outputs.forEach((claim, at) => {
            const key = factKey(claim);
            if (!facts.has(key)) {
              facts.set(key, { key, claim });
              evidence.set(key, ref(app, at));
              progress = true;
            }
          });
        }
      if (!progress) break;
    }
    const unresolved = recipe.demands.filter((d) => !applied.has(stableKey(d.binding)));
    if (unresolved.length) throw Error(`Unresolved: ${unresolved.map((d) => JSON.stringify(d.binding)).join('; ')}`);
    const root = [...facts.values()].find(({ claim }) => claim.kind === 'section-area-sq')!;
    expect(root).toBeDefined();
    const reached = new Set<string>();
    const visit = (entry: EvidenceRef) => {
      if (reached.has(entry.app)) return;
      reached.add(entry.app);
      apps.get(entry.app)!.premises.forEach(visit);
    };
    visit(evidence.get(root.key)!);
    const replayed = replay(
      snapshot,
      { root: evidence.get(root.key)!, applications: [...reached] },
      Object.fromEntries(apps),
      SECTION_RULES,
      prepared.plans[0].limits,
      SECTION_AUTHORITY,
      { context: prepared.context, goalPolicy: sectionGoalPolicy(snapshot, prepared.context) },
    );
    if (!replayed.ok) throw Error(replayed.error);
    const prefix = hexagonalPrismContourTeachingModel(snapshot, replayed.proof);
    expect(prefix?.stages).toHaveLength(2);
    const owned = prefix!.stages.flatMap((stage) => stage.applications);
    expect(new Set(owned).size).toBe(owned.length);
    const reversed = hexagonalPrismContourTeachingModel(snapshot, {
      ...replayed.proof,
      applications: [...replayed.proof.applications].reverse(),
    });
    expect(reversed?.stages.map((stage) => new Set(stage.applications))).toEqual(
      prefix!.stages.map((stage) => new Set(stage.applications)),
    );
    const boundary = replayed.proof.applications.find((app) => app.rule === 'section.boundary')!;
    const ancestors = new Set<string>();
    const collect = (app: Application) => {
      if (ancestors.has(app.id)) return;
      ancestors.add(app.id);
      app.premises.forEach((ref) => collect(apps.get(ref.app)!));
    };
    collect(boundary);
    expect(new Set(owned)).toEqual(ancestors);
    // Independent baseline: the projected base is a regular hexagon; its height share
    // gives S² = 9a²(3a²+h²)/4, without section coordinates or solver output.
    const a2 = radSquare(parseExact(a)),
      h2 = radSquare(parseExact(h));
    const expected = radDiv(radMul(radFromInt(9), radMul(a2, radAdd(radMul(radFromInt(3), a2), h2))), radFromInt(4))!;
    expect(root.claim.kind === 'section-area-sq' && radEq(root.claim.value, expected)).toBe(true);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const printed = renderSectionSolution(snapshot, replayed.proof, SECTION_RULES, recipe, createSectionRenderPolicy([snapshot]));
      expect(printed.solution.steps.length).toBeGreaterThan(0);
      expect(Object.values(printed.rendered.diagnostics).flat()).toHaveLength(replayed.proof.applications.length);
      const definitions = printed.solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
      expect(new Set(definitions).size).toBe(definitions.length);
      for (const step of printed.solution.steps) {
        expect(step.cues.length).toBeGreaterThan(0);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        expect(step.lines.reduce((total, line) => total + line.split('\\\\').length, 0)).toBeLessThanOrEqual(10);
        step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
        if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
      }
    }
    if (!production) return;
    setAppLocale('ru');
    const outcome = solvePreparedSection(prepared);
    if (outcome.status !== 'proved') throw Error(`${outcome.status}: ${'reason' in outcome ? outcome.reason : ''}`);
    expect(outcome.kind).toBe('section');
    if (outcome.kind !== 'section') return;
    expect(outcome.proof.quality!.cost).toBeLessThanOrEqual(replayed.proof.quality!.cost);
    expect(
      outcome.proof.applications.some((app) =>
        ['section.area-fan', 'section.area-projection', 'section.area-trapezoid-strip', 'section.area-partition'].includes(app.rule),
      ),
    ).toBe(true);
    const model = sectionTeachingModel(outcome.snapshot, outcome.proof);
    if (model) expect(model.stages.length).toBeLessThanOrEqual(10);
    expect(new Set(Object.values(outcome.rendered.diagnostics).flat())).toEqual(new Set(outcome.proof.applications.map((app) => app.id)));
    expect(outcome.solution.steps.length).toBeLessThanOrEqual(10);
    const selected = prepared.plans.find((plan) => plan.recipe.id === outcome.planId)!;
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const displayed = renderSectionSolution(
        outcome.snapshot,
        outcome.proof,
        SECTION_RULES,
        selected.recipe,
        createSectionRenderPolicy([outcome.snapshot]),
      );
      expect(displayed.solution.steps.length).toBeLessThanOrEqual(10);
      expect(displayed.gaps).toEqual([]);
      expect(Object.values(displayed.rendered.diagnostics).flat()).toHaveLength(outcome.proof.applications.length);
      for (const step of displayed.solution.steps) {
        expect(step.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0)).toBeLessThanOrEqual(10);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        step.lines.forEach((line) => expect(() => renderToString(line, { throwOnError: true })).not.toThrow());
        if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
    expect(outcome.squaredArea.terms.length).toBeGreaterThan(0);
    expect(radEq(outcome.squaredArea, expected)).toBe(true);
  });
});

it.each([
  ['2', '3'],
  ['1/2', '5/3'],
  ['sqrt(2)', 'sqrt(3)'],
])('proves an irregular hexagon for side %s and height %s', (a, h) => {
  const input = {
    ...assembleSolveInput({
      scene: templateScene('prism', { n: '6', a, h }),
      taskKind: 'section-kind',
      slots: { plane: ['A1', 'B1', 'D'] },
    }),
    method: 'synthetic' as const,
  };
  const prepared = prepareSection(input, 'section-kind', SECTION_KIND_PLANNERS);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved' || outcome.kind !== 'section-kind') throw Error(outcome.status);
  expect(outcome.sectionKind).toBe('polygon');
  expect(outcome.solution.answerText).toContain('шестиугольник');
  expect(new Set(Object.values(outcome.rendered.diagnostics).flat())).toEqual(new Set(outcome.proof.applications.map((app) => app.id)));
  // Two exterior chord meetings and their nonparallel witnesses precede the two
  // signed face similarities, the side metric, full contour and strict kind reading.
  expect(outcome.solution.steps.length).toBeLessThanOrEqual(14);
  expect(outcome.proof.applications.some((app) => app.rule === 'metric.pythagoras')).toBe(true);
});
