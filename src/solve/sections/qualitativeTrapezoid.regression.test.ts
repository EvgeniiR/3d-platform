import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { setAppLocale } from '../../i18n/locale';
import { candidate } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { freezeSnapshot } from '../claim/identity';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { solve } from '../solvers';
import { prepareSection } from './prepare';
import { solvePreparedSection } from './solve';
import { SECTION_KIND_PLANNERS, SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { planeOfSlot } from '../givenPlane';
import { crossSection } from '../../geometry/section';
import { classifyPolygon } from '../../geometry/polygonKind';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;
function input(a = '6', h = '6', t = '1/3', u = '1/2', reverse = false, renamed = false, renameId?: (index: number) => string) {
  const scene = templateScene('pyramid', { n: '3', a, h, origin: 'center' });
  scene.points.push(
    { id: 'K', name: 'TeacherK', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'A', t } },
    { id: 'L', name: 'TeacherL', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'B', t: u } },
  );
  const ids: Record<string, string> = {};
  if (renamed) {
    scene.points.forEach((p, i) => {
      ids[p.id] = renameId?.(i) ?? `teacher-${i}`;
    });
    scene.points.forEach((p, i) => {
      p.id = ids[p.id];
      p.name = `Q${i + 1}`;
      if (p.def.kind === 'on-line') p.def = { ...p.def, a: ids[p.def.a], b: ids[p.def.b] };
    });
    scene.points.reverse();
  }
  const refs = (reverse ? ['L', 'K', 'C', 'S'] : ['K', 'L', 'S', 'C']).map((id) => ids[id] ?? id);
  return {
    ...assembleSolveInput({ scene, taskKind: 'section-kind', slots: { plane: { form: 'parallel-line', refs } } }),
    method: 'synthetic' as const,
    chapter: 'polyhedra' as const,
  };
}
it('proves complete ordinary trapezoid classifications from relations before lateral lengths', () => {
  for (const [a, h, t, u, reverse, renamed] of [
    ['6', '6', '1/3', '1/2', false, false],
    ['3', '9/2', '1/4', '2/3', true, false],
    ['2/3', '2/3', '2/5', '3/4', false, false],
    ['3', '3', '1/5', '3/4', true, true],
  ] as const) {
    const source = input(a, h, t, u, reverse, renamed),
      prepared = prepareSection(source, 'section-kind', SECTION_KIND_PLANNERS);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    for (const locale of localesFor(localeTurn++)) {
      setAppLocale(locale);
      const result = solve('section-kind', source);
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('no certificate');
      const proof = result.diagnostics.proof,
        root = proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output];
      expect(root).toMatchObject({ kind: 'section-kind', value: 'trapezoid' });
      if (!renamed) {
        // A trapezoid is proved by its parallel bases alone: no exclusion of the more specific kinds is enumerated.
        expect(
          proof.applications.some((a) => a.rule === 'relation.hypotenuse-comparison' || a.rule === 'relation.plane-nonorthogonal'),
          `${a}/${h}/${t}/${u}/${reverse}/${locale}`,
        ).toBe(false);
        expect(proof.applications.some((a) => a.rule === 'regular.radius')).toBe(false);
      }
      // The renamed member also requires a complete public certificate; its qualitative
      // candidate can exhaust the unchanged combination limit before forming a goal.
      const plan = prepared.plans.find((p) => p.snapshot.id === proof.snapshot)!;
      const graph = candidate(proof.applications),
        policy = { context: prepared.context, goalPolicy: sectionGoalPolicy(plan.snapshot, prepared.context) };
      expect(replay(plan.snapshot, graph.candidate, graph.store, SECTION_RULES, plan.limits, SECTION_AUTHORITY, policy).ok).toBe(true);
      const wrong = freezeSnapshot({ ...plan.snapshot, section: { ...plan.snapshot.section!, plane: 'missing' } });
      expect(replay(wrong, graph.candidate, graph.store, SECTION_RULES, plan.limits, SECTION_AUTHORITY, policy).ok).toBe(false);
      for (const s of result.solution.steps) {
        expect(s.note?.length).toBeGreaterThan(0);
        expect(s.note!.length).toBeLessThanOrEqual(340);
        expect(s.cues.length).toBeGreaterThan(0);
      }
    }
  }
  setAppLocale('ru');
}, 180_000);
it('does not replace isosceles, right or equal-share classifications by an ordinary trapezoid', () => {
  for (const [h, t, u, kind] of [
    ['sqrt(24)', '1/3', '1/2', 'isosceles-trapezoid'],
    ['sqrt(6)', '1/3', '1/2', 'right-trapezoid'],
    ['6', '1/2', '1/2', 'rectangle'],
  ] as const) {
    const source = input('6', h, t, u),
      prepared = prepareSection(source, 'section-kind', SECTION_KIND_PLANNERS);
    if (prepared.status === 'ready') expect(prepared.plans.some((p) => p.recipe.id.endsWith('.qualitative'))).toBe(false);
    const school = solve('section-kind', source);
    if (school.ok && school.diagnostics?.kind === 'semantic-proof') {
      const proof = school.diagnostics.proof;
      expect(proof.applications.find((a) => a.id === proof.root.app)!.outputs[proof.root.output]).toMatchObject({
        kind: 'section-kind',
        value: kind,
      });
    }
    const result = solve('section-kind', { ...source, method: 'coordinate' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (result.ok) expect(result.solution.answerText).toBeTruthy();
    const plane = planeOfSlot(source, 'plane');
    if (typeof plane === 'string') throw Error(plane);
    const cut = crossSection(source.faces!, plane.plane);
    expect(cut.ok).toBe(true);
    if (cut.ok && cut.section.kind === 'polygon') expect(classifyPolygon(cut.section.polygon).code).toBe(kind);
    // Independent exact boundary names above follow equality of lateral/base edges,
    // the apex right angle, or the equal-share rectangle respectively.
  }
});

it('retains a bounded qualitative attempt under native-ID renaming with a complete public fallback', () => {
  const source = input('3', '3', '1/5', '3/4', true, true),
    prepared = prepareSection(source, 'section-kind', SECTION_KIND_PLANNERS);
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const qualitative = prepared.plans.find((p) => p.recipe.id.endsWith('.qualitative'))!;
  expect(qualitative.recipe.demands.some((d) => d.binding.kind === 'relation.hypotenuse-comparison')).toBe(true);
  const attempt = solvePreparedSection({ ...prepared, plans: [qualitative] });
  if (attempt.status !== 'proved') {
    expect(attempt.status).toBe('not-found');
    if (attempt.status === 'not-found') {
      expect(attempt.reason).toBe('budget');
      expect(attempt.attempts[0].allocatedLimits.combinations).toBe(8192);
      expect(attempt.attempts[0].found.agenda?.chargedGoals).toHaveLength(0);
      expect(attempt.attempts[0].found.agenda?.renderRejectedCount).toBe(0);
    }
  }
});

it('preserves the qualitative argument across native-ID bijections at the ordinary combination cap', () => {
  let referenceCost: number | undefined;
  for (const reverse of [false, true]) {
    for (const naming of ['original', 'indexed', 'reverse-indexed', 'opaque'] as const) {
      const rename =
        naming === 'reverse-indexed'
          ? (index: number) => `z-${20 - index}`
          : naming === 'opaque'
            ? (index: number) => ['rho', 'eta', 'beta', 'omega', 'nu', 'alpha', 'chi', 'psi', 'mu'][index]
            : undefined;
      const source = input('3', '3', '1/5', '3/4', reverse, naming !== 'original', rename);
      const prepared = prepareSection(source, 'section-kind', SECTION_KIND_PLANNERS);
      if (prepared.status !== 'ready') throw Error(prepared.status);
      const plan = prepared.plans.find((entry) => entry.recipe.id.endsWith('.qualitative'))!;
      const result = solvePreparedSection({ ...prepared, plans: [plan] });
      expect(result.status, `${naming}/${reverse}`).toBe('proved');
      if (result.status !== 'proved') throw Error(result.status);
      expect(result.attempts[0].allocatedLimits.combinations).toBe(8192);
      expect(result.attempts[0].found.agenda!.chargedGoals.some((goal) => goal.accepted)).toBe(true);
      const cost = result.proof.quality?.cost ?? result.proof.cost;
      referenceCost ??= cost;
      expect(cost, `${naming}/${reverse}`).toBeLessThanOrEqual(referenceCost);
      const graph = candidate(result.proof.applications);
      expect(
        replay(plan.snapshot, graph.candidate, graph.store, SECTION_RULES, plan.limits, SECTION_AUTHORITY, {
          context: prepared.context,
          goalPolicy: sectionGoalPolicy(plan.snapshot, prepared.context),
        }).ok,
      ).toBe(true);
    }
  }
}, 180_000);
