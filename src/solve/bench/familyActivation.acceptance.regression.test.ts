/** Real source/search acceptance; the separate public component tests inject checked certificates. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { radToPlain } from '../../math/format';
import { RAD_ZERO, radEq, radSquare } from '../../math/rad';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { GoalProofPolicy, RuleRegistry, SourceAuthority } from '../claim/types';
import { partSourceAuthority } from '../parts/authority';
import { preparePartSource } from '../parts/prepare';
import { PART_RULES } from '../parts/registry';
import { createPartRenderPolicy } from '../parts/renderPolicy';
import { partGoalPolicy, solvePreparedPartSource } from '../parts/solve';
import { renderPartSolution } from '../parts/templates';
import { preparePerpendicular } from '../perpendicular/prepare';
import { PERPENDICULAR_RULES } from '../perpendicular/registry';
import { perpendicularGoalPolicy, solvePreparedPerpendicular } from '../perpendicular/solve';
import { renderPerpendicularSolution } from '../perpendicular/templates';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import type { Solution, SolveInput, TaskKind } from '../types';
import { PART_REFERENCES } from './references.parts';
import { PERPENDICULAR_REFERENCES } from './references.perpendicular';
import { PART_FIXTURES, PERPENDICULAR_FIXTURES, type Phase4Fixture } from './references.phase4-fixtures';
import { validatePartReference, validatePerpendicularReference } from './references.phase4-validation';
import type { PartReference, PerpendicularReference } from './references.future';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const gates = vi.hoisted(() => ({ enabled: false, perpendicularProduction: true, partsProduction: true }));
vi.mock('../perpendicularPublic', async (original) => {
  const actual = await original<typeof import('../perpendicularPublic')>();
  gates.perpendicularProduction = actual.PERPENDICULAR_ACTIVATION_ENABLED;
  return {
    ...actual,
    perpendicularOutcome: (kind: TaskKind, input: SolveInput) => actual.perpendicularOutcome(kind, input, gates.enabled),
  };
});
vi.mock('../partsPublic', async (original) => {
  const actual = await original<typeof import('../partsPublic')>();
  gates.partsProduction = actual.PARTS_ACTIVATION_ENABLED;
  return { ...actual, partsOutcome: (kind: TaskKind, input: SolveInput) => actual.partsOutcome(kind, input, gates.enabled) };
});
afterEach(() => {
  gates.enabled = false;
  setAppLocale('ru');
  vi.restoreAllMocks();
});

function sourceScene(fixture: Phase4Fixture) {
  const source = fixture.source;
  if (!source.template) throw Error('A real template source is required');
  let scene = templateScene(source.template, Object.fromEntries(['a', 'b', 'c'].map((key, i) => [key, radToPlain(source.dimensions[i])])));
  for (const division of source.divisions)
    scene.points.push({
      id: division.point,
      name: division.point,
      role: 'aux',
      def: { kind: 'on-line', a: division.a, b: division.b, t: radToPlain(division.share) },
    });
  for (const vertices of Object.values(source.selections)) scene = withPolyhedron(scene, vertices);
  return scene;
}
function perpendicularInput(reference: PerpendicularReference): SolveInput {
  const fixture = PERPENDICULAR_FIXTURES.find((f) => f.id === reference.fixture)!;
  const q = reference.question;
  const slots: Record<string, string[]> =
    q.kind === 'prove-lines-perpendicular'
      ? { l1: [...q.first], l2: [...q.second] }
      : q.kind === 'prove-line-plane-perpendicular'
        ? { line: [...q.line], plane: [...q.plane] }
        : { plane1: [...q.first], plane2: [...q.second] };
  return { ...assembleSolveInput({ scene: sourceScene(fixture), taskKind: q.kind, slots }), method: 'synthetic' };
}
function partInput(reference: PartReference): SolveInput {
  const fixture = PART_FIXTURES.find((f) => f.id === reference.fixture)!;
  const q = reference.question,
    target = (name: string) => [polyhedronId(fixture.source.selections[name])];
  const slots: Record<string, string[]> =
    q.kind === 'solid-volume' ? { body: target(q.body) } : { numerator: target(q.numerator), denominator: target(q.denominator) };
  return {
    ...assembleSolveInput({ scene: sourceScene(fixture), taskKind: q.kind === 'solid-volume' ? q.kind : 'volume-ratio', slots }),
    method: 'synthetic',
    ...(fixture.source.scale === 'a' ? { scale: SYMBOL_SCALE } : {}),
  };
}
function physicalAcceptance(solution: Solution) {
  expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
  for (const step of solution.steps) {
    expect(step.note?.trim().length).toBeGreaterThan(0);
    expect(step.note!.length).toBeLessThanOrEqual(340);
    expect(step.lines.length).toBeGreaterThan(0);
    expect(step.lines.reduce((n, row) => n + row.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
    expect(step.cues.length).toBeGreaterThan(0);
    for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
  }
}
type Certificate = Extract<
  ReturnType<typeof solvePreparedPartSource> | ReturnType<typeof solvePreparedPerpendicular>,
  { status: 'proved' }
>;
function independentReplay(outcome: Certificate, registry: RuleRegistry, authority: SourceAuthority, goalPolicy: GoalProofPolicy) {
  const options = { context: outcome.proof.context, goalPolicy };
  const checked = replay(outcome.snapshot, outcome.candidate, outcome.store, registry, undefined, authority, options);
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  if (!checked.ok) throw Error(checked.error);
  expect(checked.proof).toEqual(outcome.proof);
  // Every actual selected reason must be present; no coordinate-true root bypasses its ancestry.
  for (const app of outcome.proof.applications) {
    const { [app.id]: _removed, ...missing } = outcome.store;
    expect(replay(outcome.snapshot, outcome.candidate, missing, registry, undefined, authority, options).ok).toBe(false);
  }
  // Rehashing the entire snapshot cannot promote a forged original given into authority.
  const { id: _id, ...data } = structuredClone(outcome.snapshot);
  const key = Object.keys(data.sources)[0],
    original = data.sources[key];
  if (original.claim.kind !== 'length-sq') throw Error('Expected a native original length');
  const forged = freezeSnapshot({
    ...data,
    sources: { ...data.sources, [key]: { ...original, claim: { ...original.claim, value: RAD_ZERO } } },
  });
  expect(authority.validate(forged)).toBe(false);
  expect(replay(forged, outcome.candidate, outcome.store, registry, undefined, authority, options).ok).toBe(false);
  return checked.proof;
}

describe('family actual source activation acceptance', () => {
  it('opens both production gates and retains the complete frozen reference sets', () => {
    expect(gates.perpendicularProduction).toBe(true);
    expect(gates.partsProduction).toBe(true);
    expect(PERPENDICULAR_REFERENCES).toHaveLength(12);
    expect(PART_REFERENCES).toHaveLength(21);
  });
  it.each(PERPENDICULAR_REFERENCES)('$task: real source, search, fresh replay and enabled public RU/EN', (reference) => {
    const fixture = PERPENDICULAR_FIXTURES.find((f) => f.id === reference.fixture)!;
    expect(validatePerpendicularReference(reference, fixture).every((check) => check.holds)).toBe(true);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const input = perpendicularInput(reference),
        task = preparePerpendicular(reference.question.kind, input);
      expect(task.status).toBe('ready');
      if (task.status !== 'ready') throw Error(task.reason);
      const outcome = solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES });
      expect(outcome.status, stableKey(outcome.status === 'not-found' ? outcome : outcome.status)).toBe('proved');
      if (outcome.status !== 'proved') return;
      expect(outcome.stats.proposals).toBeGreaterThan(0);
      const checked = independentReplay(
        outcome,
        PERPENDICULAR_RULES,
        FIGURE_AUTHORITY,
        perpendicularGoalPolicy(outcome.snapshot, task.question),
      );
      expect(renderPerpendicularSolution(outcome.snapshot, checked, PERPENDICULAR_RULES, task.question).solution).toEqual(outcome.solution);
      expect(outcome.proof.cost).toBeLessThanOrEqual(reference.cost.contexts[0].ceiling);
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(reference.cost.visibleBlockEnvelope);
      gates.enabled = true;
      const publicResult = solve(reference.question.kind, input);
      expect(publicResult.ok, !publicResult.ok ? publicResult.error : '').toBe(true);
      if (!publicResult.ok) return;
      expect(publicResult.diagnostics?.proof).toEqual(outcome.proof);
      expect(publicResult.solution.answerTex).toBe(outcome.solution.answerTex);
      expect(publicResult.solution.steps.length).toBeLessThanOrEqual(reference.cost.visibleBlockEnvelope);
      physicalAcceptance(publicResult.solution);
      if (locale === 'en') expect(stableKey(publicResult.solution)).not.toMatch(/[А-Яа-яЁё]/u);
    }
  });
  it.each(PART_REFERENCES)('$task: real source, search, ordered exact value, fresh replay and enabled public RU/EN', (reference) => {
    const fixture = PART_FIXTURES.find((f) => f.id === reference.fixture)!;
    expect(validatePartReference(reference, fixture).every((check) => check.holds)).toBe(true);
    for (const { context, ceiling } of reference.cost.contexts)
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const input = { ...partInput(reference), chapter: context.chapter },
          task = preparePartSource(reference.question.kind, input);
        expect(task.status).toBe('ready');
        if (task.status !== 'ready') throw Error(task.reason);
        const outcome = solvePreparedPartSource(task, { rules: PART_RULES });
        expect(outcome.status, outcome.status === 'render-error' ? outcome.error : outcome.status).toBe('proved');
        if (outcome.status !== 'proved') return;
        expect(outcome.stats.proposals).toBeGreaterThan(0);
        expect(
          radEq(
            'squared' in outcome.value ? outcome.value.squared : 'ratio' in outcome.value ? radSquare(outcome.value.ratio) : RAD_ZERO,
            reference.expected.squared,
          ),
        ).toBe(true);
        const checked = independentReplay(
          outcome,
          PART_RULES,
          partSourceAuthority(task.question),
          partGoalPolicy(outcome.snapshot, task.question),
        );
        expect(
          renderPartSolution(outcome.snapshot, checked, PART_RULES, task.question, createPartRenderPolicy([outcome.snapshot])).solution,
        ).toEqual(outcome.solution);
        expect(outcome.proof.cost).toBeLessThanOrEqual(ceiling);
        expect(outcome.solution.steps.length).toBeLessThanOrEqual(reference.cost.visibleBlockEnvelope);
        gates.enabled = true;
        const publicResult = solve(reference.question.kind === 'solid-volume' ? reference.question.kind : 'volume-ratio', input);
        expect(publicResult.ok, !publicResult.ok ? publicResult.error : '').toBe(true);
        if (!publicResult.ok) return;
        if (publicResult.diagnostics?.kind !== 'semantic-proof') throw Error('The selected part needs checked semantic evidence');
        expect(publicResult.diagnostics?.proof).toEqual(outcome.proof);
        expect(publicResult.solution.steps.length).toBeLessThanOrEqual(
          reference.cost.visibleBlockEnvelope + (reference.scalePower ? 2 : 0),
        );
        expect(publicResult.solution.steps.filter((s) => s.id === 'scale-restore').length).toBe(reference.scalePower ? 1 : 0);
        if (reference.scalePower) expect(publicResult.solution.answerTex).toContain('a^{3}');
        else expect(publicResult.solution.answerTex).toBe(outcome.solution.answerTex);
        physicalAcceptance(publicResult.solution);
        if (locale === 'en') expect(stableKey(publicResult.solution)).not.toMatch(/[А-Яа-яЁё]/u);
      }
  });
});
