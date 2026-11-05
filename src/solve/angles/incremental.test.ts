import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { prepareAngle } from './prepare';
import { solvePreparedAngle } from './solve';
import { ANGLE_RULES } from './registry';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { angleMethodPolicy } from './methodPolicy';
import { freezeSnapshot } from '../claim/identity';
import { solve } from '../solvers';
import { INCREMENTAL_ANGLE_PLAN } from './incrementalCapability';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

it.each(incrementalGeometryFixtures.flatMap((fixture) => (['ru', 'en'] as const).map((locale) => ({ fixture, locale }))))(
  'publishes $fixture.id through the ordinary family boundary in $locale',
  ({ fixture, locale }) => {
    setAppLocale(locale);
    const input = fixture.input(),
      original = structuredClone(input.scene);
    const prepared = prepareAngle('angle-planes', input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.status);
    expect(prepared.incremental).toBeDefined();
    const outcome = solvePreparedAngle(prepared, { rules: ANGLE_RULES });
    expect(
      outcome.status,
      JSON.stringify({
        extraction: outcome.incremental?.extraction,
        rejected: outcome.incremental?.replayRejected,
        finalization: 'finalizationRejected' in outcome ? outcome.finalizationRejected : [],
      }),
    ).toBe('proved');
    if (outcome.status !== 'proved') throw Error(outcome.status);
    expect(outcome.incremental?.origin).toBe('search');
    expect(outcome.value.cosSquared).toEqual(fixture.cosineSquared);
    expect(outcome.derivation.gaps).toEqual([]);
    const centre = outcome.proof.applications.find(({ rule }) => rule === 'construction.midpoint');
    const foot = outcome.proof.applications.find(({ rule }) => rule === 'construction.foot-line');
    expect(centre).toBeDefined();
    expect(foot).toBeDefined();
    expect(outcome.proof.applications.indexOf(centre!)).toBeLessThan(outcome.proof.applications.indexOf(foot!));
    const centreStep = outcome.solution.steps.findIndex(({ defines }) => defines === 'O');
    const footStep = outcome.solution.steps.findIndex(({ defines }) => defines === 'H');
    expect(centreStep).toBeGreaterThanOrEqual(0);
    expect(footStep).toBeGreaterThan(centreStep);
    expect(
      replayOrdinaryAcyclicProgram(outcome.snapshot, outcome.candidate, outcome.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: angleMethodPolicy(outcome.snapshot, prepared.question, 'geometry'),
      }).ok,
    ).toBe(true);
    expect(input.scene).toEqual(original);
    if (locale === 'ru') {
      const ordinary = solve('angle-planes', fixture.input());
      expect(ordinary.ok).toBe(true);
      // A rival of the ordinary plan (its structural variant) may publish a proof the objective rates better; the plan family is the same.
      const winner = (ordinary.search?.status === 'searched' ? ordinary.search.winner : '') ?? '';
      expect(winner === INCREMENTAL_ANGLE_PLAN || winner.startsWith(`${INCREMENTAL_ANGLE_PLAN}.`)).toBe(true);
      if (ordinary.ok) expect(ordinary.solution.answerTex).toBe(outcome.solution.answerTex);
    }
    if (fixture.id === 'pyramid-lateral-symmetry' && locale === 'ru') {
      const check = (candidate = outcome.candidate, store = outcome.store, snapshot = outcome.snapshot, rules = ANGLE_RULES) =>
        replayOrdinaryAcyclicProgram(snapshot, candidate, store, rules, undefined, FIGURE_AUTHORITY, {
          context: prepared.context,
          goalPolicy: angleMethodPolicy(snapshot, prepared.question, 'geometry'),
        });
      expect(check({ ...outcome.candidate, root: { ...outcome.candidate.root, output: 99 } }).ok).toBe(false);
      expect(
        check(
          outcome.candidate,
          outcome.store,
          outcome.snapshot,
          ANGLE_RULES.filter(({ id }) => id !== 'construction.midpoint'),
        ).ok,
      ).toBe(false);
      const { id: _id, ...data } = outcome.snapshot;
      expect(check(outcome.candidate, outcome.store, freezeSnapshot({ ...data, sources: {} })).ok).toBe(false);
      const rootApp = outcome.store[outcome.candidate.root.app];
      const cyclic = { ...rootApp, premises: [...rootApp.premises, outcome.candidate.root] };
      const invalid = check(outcome.candidate, { ...outcome.store, [rootApp.id]: cyclic });
      expect(invalid.ok).toBe(false);
      if (!invalid.ok) expect(invalid.error).toBe('Circular application evidence');
    }
  },
);

it('does not start original angle discovery without a work allowance', () => {
  const prepared = prepareAngle('angle-lines', {
    ...assembleSolveInput({
      scene: templateScene('cube', { a: '7/3' }),
      taskKind: 'angle-lines',
      slots: { l1: ['A', 'B'], l2: ['A', 'C1'] },
    }),
    method: 'synthetic',
  });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const result = solvePreparedAngle(prepared, { rules: ANGLE_RULES, limits: { proposals: 0 } });
  expect(result).toMatchObject({ status: 'not-found', reason: 'budget' });
  expect(result.incremental?.agenda.checkedTuples).toBe(0);
});
