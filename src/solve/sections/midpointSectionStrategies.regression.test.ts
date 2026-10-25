import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radDiv, radEq, radFromInt, radMul, radSquare } from '../../math/rad';
import { application, ref } from '../claim/core.testSupport';
import { factKey, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry, ProofContext, ProofSnapshot } from '../claim/types';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY, sectionCapability } from '../rules/sectionSources';
import { SECTION_RULES } from './registry';
import { prepareSection } from './prepare';
import { midpointSectionCorners, extendMidpointSectionMetricRecipes, extendMidpointSectionKindRecipes } from './midpointSectionStrategies';
import type { SectionPlanRecipe, SectionPlanner } from './types';
import { solveSection } from './solve';
import { renderSectionSolution } from './templates';
import { createSectionRenderPolicy } from './renderPolicy';
import { setAppLocale } from '../../i18n/locale';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { midpointSectionTeachingModel } from './midpointSectionTeaching';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

function input(
  a = '4',
  anchors = ['M', 'N', 'K'],
  edges = [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'C1'],
  ],
) {
  let scene = templateScene('cube', { a });
  for (const [i, name] of ['M', 'N', 'K'].entries())
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a: edges[i][0], b: edges[i][1] } }).scene;
  return { ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { plane: anchors } }), chapter: 'polyhedra' as const };
}
const planner: SectionPlanner = (args) =>
  midpointSectionCorners(args).flatMap((corner) => extendMidpointSectionMetricRecipes(args.base, args.context, corner));

function checkRecipe(snapshot: ProofSnapshot, recipe: SectionPlanRecipe, context: ProofContext) {
  const rules = focusRules(snapshot, recipe.demands, SECTION_RULES, recipe.ruleIds, { gated: true });
  const facts = new Map<string, FactEntry>(),
    evidence = new Map<string, EvidenceRef>(),
    apps = new Map<string, Application>();
  const applied = new Set<string>();
  let charges = 0;
  for (let round = 0; round < recipe.demands.length; round++) {
    let progress = false;
    for (const rule of rules)
      for (const proposal of rule.propose({ snapshot, facts: [...facts.values()], spend: () => ++charges < 500000 })) {
        const binding = stableKey(proposal.binding);
        if (applied.has(binding)) continue;
        const checked = rule.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((k) => facts.get(k)!.claim),
        );
        expect(checked).not.toBeNull();
        applied.add(binding);
        if (checked!.outputs.every((claim) => facts.has(factKey(claim)))) continue;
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
        });
        progress = true;
      }
    if (!progress) break;
  }
  const boundaryKey = factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle });
  expect(
    facts.has(boundaryKey),
    recipe.demands
      .filter((d) => !applied.has(stableKey(d.binding)))
      .map((d) => d.binding.kind)
      .join(','),
  ).toBe(true);
  const root = evidence.get(boundaryKey)!;
  const used = new Set<string>();
  function visit(r: EvidenceRef) {
    if (used.has(r.app)) return;
    used.add(r.app);
    apps.get(r.app)!.premises.forEach(visit);
  }
  visit(root);
  const checked = replay(
    snapshot,
    { root, applications: [...used] },
    Object.fromEntries(apps),
    SECTION_RULES,
    { auxiliaries: 3, goalCorners: 3 },
    SECTION_AUTHORITY,
    {
      context,
      goalPolicy: {
        id: 'test.midpoint-boundary',
        accept: (_s, p) => p.applications.find((a) => a.id === p.root.app)?.outputs[p.root.output].kind === 'section-boundary',
      },
    },
  );
  expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
  return { facts, apps: [...apps.values()], boundaryApps: [...used].map((id) => apps.get(id)!) };
}

describe('cube midpoint section boundary and metric obligations', () => {
  it('renders the complete classification in eight checked bilingual steps: the boundary and lengths, then the angle witnesses', () => {
    const kindPlanner: SectionPlanner = (args) =>
      midpointSectionCorners(args).flatMap((corner) => extendMidpointSectionKindRecipes(args.base, args.context, corner));
    const prepared = prepareSection(input(), 'section-kind', kindPlanner);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const result = solveSection(input(), 'section-kind', { planners: kindPlanner });
    expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.sectionKind).toBe('regular-polygon');
    expect(result.visibleSteps).toBeLessThanOrEqual(16);
    const model = midpointSectionTeachingModel(result.snapshot, result.proof)!;
    // The three stages of the construction and the lengths are followed by the angle witnesses of the structural proof.
    expect(model.stages.map((stage) => stage.rows.length)).toEqual([3, 8, 9, 8, 3, 6, 6, 7]);
    // A forged squared length in any of the three kinds of metric application the structural proof uses is refused.
    for (const rule of ['metric.pythagoras', 'section.scale-length', 'metric.equal-segment']) {
      const changedMetric = result.proof.applications.find(
        (app) => app.rule === rule && app.outputs.some((claim) => claim.kind === 'length-sq'),
      )!;
      expect(changedMetric, rule).toBeDefined();
      expect(
        midpointSectionTeachingModel(result.snapshot, {
          ...result.proof,
          applications: result.proof.applications.map((app) =>
            app === changedMetric
              ? { ...app, outputs: app.outputs.map((claim) => (claim.kind === 'length-sq' ? { ...claim, value: radFromInt(100) } : claim)) }
              : app,
          ),
        }),
        rule,
      ).toBeNull();
    }
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const rendered = renderSectionSolution(
        result.snapshot,
        result.proof,
        SECTION_RULES,
        prepared.plans[0].recipe,
        createSectionRenderPolicy([result.snapshot]),
        result.renderPlan,
      );
      for (const step of rendered.solution.steps) {
        expect(step.lines.reduce((n, l) => n + 1 + (l.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect([step.title, step.note, ...step.lines].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
    setAppLocale('ru');
  }, 120000);

  it('keeps the retained source and reflected exact-scale configurations inside the same ceiling', () => {
    const kindPlanner: SectionPlanner = (args) =>
      midpointSectionCorners(args).flatMap((corner) => extendMidpointSectionKindRecipes(args.base, args.context, corner));
    const source = LIBRARY.find((task) => task.id === 'supplement1-cube-kind-klm')!;
    for (const original of [
      libraryInput(source).input,
      input('1/3'),
      input(
        'sqrt(2)',
        ['K', 'M', 'N'],
        [
          ['D1', 'C1'],
          ['C1', 'B1'],
          ['B1', 'B'],
        ],
      ),
    ]) {
      const result = solveSection({ ...original, chapter: 'polyhedra' }, 'section-kind', { planners: kindPlanner });
      expect(result.status, result.status === 'render-error' ? result.error : result.status).toBe('proved');
      if (result.status !== 'proved') continue;
      expect(result.visibleSteps).toBeLessThanOrEqual(16);
      expect(result.sectionKind).toBe('regular-polygon');
    }
  }, 120000);
  it('independently replays all three constructed corners and every side and short diagonal', () => {
    const task = prepareSection(input(), 'section-kind', planner);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    const { snapshot, recipe } = task.plans[0];
    const checked = checkRecipe(snapshot, recipe, task.context);
    expect(recipe.goalCorners).toHaveLength(3);
    expect(Object.keys(recipe.auxiliaries)).toHaveLength(4);
    expect(checked.boundaryApps.filter((a) => a.rule === 'construction.midpoint')).toHaveLength(4);
    const cap = sectionCapability(snapshot);
    if (cap?.family !== 'midpoint-section' || snapshot.figure?.kind !== 'box') throw Error('Expected midpoint cube');
    const edgeSquare = radSquare(snapshot.figure.edges[0]);
    for (let i = 0; i < recipe.cycle.length; i++)
      for (const offset of [1, 2]) {
        const a = recipe.cycle[i],
          b = recipe.cycle[(i + offset) % recipe.cycle.length];
        const claim = [...checked.facts.values()]
          .map((f) => f.claim)
          .find((c) => c.kind === 'length-sq' && c.segment.includes(a) && c.segment.includes(b));
        expect(claim, `${i}:${offset}`).toBeDefined();
        if (claim?.kind === 'length-sq')
          expect(radEq(claim.value, radDiv(offset === 1 ? edgeSquare : radMul(radFromInt(3), edgeSquare), radFromInt(2))!)).toBe(true);
      }
  }, 120000);

  it('sweeps native edge roles, plane orders and exact scales without coordinate aliases', () => {
    for (const a of ['1/3', 'sqrt(2)'])
      for (const edges of [
        [
          ['A', 'B'],
          ['B', 'C'],
          ['C', 'C1'],
        ],
        [
          ['D1', 'C1'],
          ['C1', 'B1'],
          ['B1', 'B'],
        ],
        [
          ['A', 'A1'],
          ['A1', 'B1'],
          ['B1', 'C1'],
        ],
      ])
        for (const anchors of [
          ['M', 'N', 'K'],
          ['K', 'N', 'M'],
        ]) {
          const task = prepareSection(input(a, anchors, edges), 'section-kind', midpointSectionCorners);
          expect(task.status, `${a}:${edges}:${anchors}`).toBe('ready');
          if (task.status !== 'ready') continue;
          const { snapshot, recipe } = task.plans[0];
          checkRecipe(snapshot, recipe, task.context);
          expect(recipe.demands.some((d) => d.binding.kind.startsWith('metric.'))).toBe(false);
        }
  }, 120000);
});
