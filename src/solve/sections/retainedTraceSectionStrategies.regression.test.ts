import { afterEach, describe, expect, it } from 'vitest';
import { yieldSweep } from '../../test/sweep';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { buildRenderPlan, renderProof } from '../claim/render';
import { createSectionRenderPolicy } from './renderPolicy';
import { createSectionMathTemplate } from './templates';
import { sweepSize, localesFor } from '../../test/deep.testSupport';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, ref } from '../claim/core.testSupport';
import { factKey, stableKey } from '../claim/identity';
import { search } from '../claim/search';
import { holds } from '../claim/truth';
import { rebuild } from './prepare.testSupport';
import { replay } from '../claim/replay';
import type { Application, EvidenceRef, FactEntry, GoalProofPolicy, ProofContext, ProofSnapshot } from '../claim/types';
import { focusRules } from '../planning/focus';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { PARALLEL_PROPERTY_RULES } from '../rules/parallelProperties';
import { composeSectionRules, SECTION_RULES } from './registry';
import { prepareSection } from './prepare';
import { retainedTraceSectionCorners } from './retainedTraceSectionStrategies';
import type { SectionPlanRecipe } from './types';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;
afterEach(() => setAppLocale('ru'));
const registry = composeSectionRules(SECTION_RULES, PARALLEL_PROPERTY_RULES);
const boundaryOnly: GoalProofPolicy = {
  id: 'test.trace-boundary',
  accept: (_s, p) => p.applications.find((a) => a.id === p.root.app)?.outputs[p.root.output].kind === 'section-boundary',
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
  if (!answer.ok) {
    const self = [...used].flatMap((id) => {
      const a = apps.get(id)!;
      return a.outputs.some((out) => a.premises.some((p) => factKey(store[p.app].outputs[p.output]) === factKey(out)))
        ? [a.rule + ': ' + stableKey(a.binding)]
        : [];
    });
    throw new Error(answer.error + ' ' + self.join('\n'));
  }
  expect(answer).toMatchObject({ ok: true });
  return { proof: answer.proof, candidate, store, charges };
}

const sourceIds = [
  'supplement1-cube-klm',
  'supplement1-prism-parallel-a1n-mb',
  'supplement1-cube-parallel-bc1',
  'supplement1-cube-parallel-d1cek',
  GENERAL_BOOK_FIXTURES[3].id,
];
function sourceTask(id: string) {
  return LIBRARY.find((t) => t.id === id) ?? GENERAL_BOOK_FIXTURES.find((t) => t.id === id)!;
}
function prepare(source: LibraryTask, reverse = false) {
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  if (reverse) {
    scene.points.reverse();
    scene.points.forEach((p, i) => {
      p.name = `T${i}`;
    });
  }
  const field = slots.plane;
  if (reverse) {
    if (Array.isArray(field)) slots.plane = [...field].reverse();
    else if (field && typeof field === 'object' && 'refs' in field) {
      const refs = [...field.refs];
      if (field.form === 'parallel-line') slots.plane = { ...field, refs: [refs[1], refs[0], refs[3], refs[2]] };
      if (field.form === 'parallel-lines') slots.plane = { ...field, refs: [refs[0], refs[4], refs[3], refs[2], refs[1]] };
      if (field.form === 'parallel-plane') slots.plane = { ...field, refs: [refs[0], ...refs.slice(1).reverse()] };
    }
  }
  return prepareSection(
    { ...assembleSolveInput({ scene, taskKind: 'section', slots }), method: 'traces' },
    'section',
    retainedTraceSectionCorners,
  );
}
describe('retained complete trace boundaries', () => {
  it.each([
    'supplement1-cube-klm',
    'supplement1-prism-parallel-a1n-mb',
    'supplement1-cube-parallel-bc1',
    'supplement1-cube-parallel-d1cek',
    GENERAL_BOOK_FIXTURES[3].id,
  ])('independently replays %s', (id) => {
    const source = LIBRARY.find((t) => t.id === id) ?? GENERAL_BOOK_FIXTURES.find((t) => t.id === id)!;
    const loaded = loadLibraryTask(source);
    if (!loaded.ok) throw Error(loaded.error);
    const input = assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots });
    const task = prepareSection({ ...input, method: 'traces' }, 'section', retainedTraceSectionCorners);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.reason);
    const { snapshot, recipe } = task.plans[0];
    const { proof } = replayRecipe(snapshot, recipe, task.context);
    expect(proof.applications.at(-1)?.outputs.some((c) => c.kind === 'section-boundary')).toBe(true);
  });
});

describe('retained trace source search and adversarial boundaries', () => {
  it.each(sourceIds)('searches the original complete boundary for %s', (id) => {
    const task = prepare(sourceTask(id));
    if (task.status !== 'ready') throw Error(task.reason);
    const { snapshot, recipe } = task.plans[0];
    const result = search({
      snapshot,
      rules: focusRules(snapshot, recipe.demands, registry, recipe.ruleIds, { gated: true }),
      goal: (c) => c.kind === 'section-boundary',
      context: task.context,
      authority: SECTION_AUTHORITY,
      goalPolicy: boundaryOnly,
      producers: 'first',
      limits: { goalCorners: recipe.goalCorners.length },
    });
    expect(result.status, JSON.stringify(result.stats)).toBe('proved');
    if (result.status !== 'proved') throw Error(result.reason);
    expect(
      replay(snapshot, result.candidate, result.store, registry, { goalCorners: recipe.goalCorners.length }, SECTION_AUTHORITY, {
        context: task.context,
        goalPolicy: boundaryOnly,
      }).ok,
    ).toBe(true);
    for (const app of result.proof.applications) {
      app.outputs.forEach((c) => expect(holds(snapshot, c), factKey(c)).toBe(true));
      if (app.rule !== 'section.menelaus') continue;
      const rule = registry.find((r) => r.id === app.rule)!,
        premises = app.premises.map((p) => result.store[p.app].outputs[p.output]);
      for (let i = 0; i < premises.length; i++)
        expect(
          rule.check(
            snapshot,
            app.binding,
            premises.filter((_, j) => j !== i),
          ),
        ).toBeNull();
    }
    const original = snapshot.admission!,
      forged = structuredClone(original.scene);
    const parameter = Object.keys(forged.template!.params).find((p) => ['a', 'h'].includes(p))!;
    forged.template!.params[parameter] = '123';
    expect(SECTION_AUTHORITY.validate(rebuild(snapshot, { admission: { ...original, scene: forged } }))).toBe(false);
    const sources = { ...snapshot.sources };
    delete sources[Object.keys(sources)[0]];
    expect(SECTION_AUTHORITY.validate(rebuild(snapshot, { sources }))).toBe(false);
  });
  // The default tier takes two shares of each three and one of each two; `DEEP=1` takes all.
  it('sweeps strict ordered shares, names and source order through independent boundary replay', async () => {
    for (const k of sweepSize(['1/4', '2/3'], ['1/4', '1/2', '2/3']))
      for (const l of sweepSize(['1/2', '3/4'], ['1/2', '2/3', '3/4'])) {
        const source = {
          ...sourceTask('supplement1-cube-klm'),
          extras: [
            { name: 'K', def: { kind: 'on-line' as const, a: 'D1', b: 'A1', t: `1-(${k})` } },
            { name: 'L', def: { kind: 'on-line' as const, a: 'C1', b: 'D1', t: `1-(${l})` } },
            { name: 'M', def: { kind: 'midpoint' as const, a: 'D', b: 'C' } },
          ],
        };
        await yieldSweep();
        const task = prepare(source, true);
        if (task.status !== 'ready') throw Error(task.reason);
        replayRecipe(task.plans[0].snapshot, task.plans[0].recipe, task.context);
      }
    for (const e of sweepSize(['1/4', '3/4'], ['1/4', '1/2', '3/4']))
      for (const k of sweepSize(['1/3', '1/2'], ['1/4', '1/3', '1/2'])) {
        const source = {
          ...sourceTask('supplement1-cube-parallel-d1cek'),
          extras: [
            { name: 'E', def: { kind: 'on-line' as const, a: 'B', b: 'A', t: `1-(${e})` } },
            { name: 'K', def: { kind: 'on-line' as const, a: 'D1', b: 'D', t: `1-(${k})` } },
          ],
        };
        await yieldSweep();
        const task = prepare(source, true);
        if (task.status !== 'ready') throw Error(task.reason);
        replayRecipe(task.plans[0].snapshot, task.plans[0].recipe, task.context);
      }
    for (const m of sweepSize(['1/3', '2/3'], ['1/3', '1/2', '2/3']))
      for (const n of sweepSize(['1/5'], ['1/5', '1/4']))
        for (const k of ['1/3', '1/2']) {
          const source = {
            ...sourceTask(GENERAL_BOOK_FIXTURES[3].id),
            extras: [
              { name: 'M', def: { kind: 'on-line' as const, a: 'B', b: 'A', t: `1-(${m})` } },
              { name: 'N', def: { kind: 'on-line' as const, a: 'C', b: 'B', t: `1-(${n})` } },
              { name: 'K', def: { kind: 'on-line' as const, a: 'D', b: 'C', t: `1-(${k})` } },
            ],
          };
          await yieldSweep();
          const task = prepare(source, true);
          if (task.status !== 'ready') throw Error(task.reason);
          replayRecipe(task.plans[0].snapshot, task.plans[0].recipe, task.context);
        }
  }, 60000);
  it('preserves direct and inverse cube dimensions and prism dimensions without metric premises', async () => {
    for (const id of sourceIds)
      for (const reverse of [false, true]) {
        await yieldSweep();
        const original = sourceTask(id),
          source = {
            ...original,
            template: {
              ...original.template,
              params:
                original.template.id === 'cube'
                  ? reverse
                    ? { definition: 'space-diagonal', spaceDiagonal: '5*sqrt(3)' }
                    : { definition: 'face-diagonal', faceDiagonal: '3*sqrt(2)' }
                  : original.template.id === 'prism'
                    ? { n: '3', a: '5/2', h: '7/3', origin: 'vertex' }
                    : original.template.params,
            },
          };
        const task = prepare(source, reverse);
        if (task.status !== 'ready') throw Error(task.reason);
        replayRecipe(task.plans[0].snapshot, task.plans[0].recipe, task.context);
      }
  }, 60000);
});

describe('signed Menelaus boundary presentation', () => {
  it('renders signed exterior intercepts in Russian and English from the independently replayed proof', () => {
    const task = prepare(GENERAL_BOOK_FIXTURES[3]);
    if (task.status !== 'ready') throw Error(task.reason);
    const { snapshot, recipe } = task.plans[0],
      { proof } = replayRecipe(snapshot, recipe, task.context),
      policy = createSectionRenderPolicy([snapshot]),
      plan = buildRenderPlan(snapshot, proof, registry, { policy });
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const rendered = renderProof(snapshot, proof, plan, createSectionMathTemplate(snapshot, proof));
      expect(rendered.steps.every((step) => step.note && step.note.length <= 340 && step.cues.length)).toBe(true);
      if (locale === 'en') expect(rendered.steps.flatMap((step) => [step.title, step.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
      for (const step of rendered.steps)
        for (const formula of step.lines) expect(() => renderToString(formula, { throwOnError: true })).not.toThrow();
      expect(rendered.steps.some((step) => step.title?.includes(locale === 'ru' ? 'Менелая' : 'Menelaus'))).toBe(true);
    }
  });
});
