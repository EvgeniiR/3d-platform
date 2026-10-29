import { afterEach, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import * as goalPlans from '../planning/goalPlan';
import { withTechniques } from '../planning/techniques/registry';
import { withMetricFamilyLegacy } from '../planning/metricFamilyGoals';
import { prepareAngle } from './prepare';
import { solvePreparedAngle } from './solve';
import { ANGLE_RULES } from './registry';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { angleMethodPolicy } from './methodPolicy';
import { withCompetitionScope } from '../claim/competitionScope';
import { freezeSnapshot } from '../claim/identity';
import type { TransferredCandidate } from '../claim/competition';
import { solve } from '../solvers';
import { INCREMENTAL_ANGLE_PLAN } from './incrementalCapability';
import * as sessions from './incrementalSession';
import * as angleTemplates from './templates';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

it('returns an honest publication failure when retained mathematical supports cannot make further progress', () => {
  const task = prepareAngle('angle-planes', incrementalGeometryFixtures[0].input());
  if (task.status !== 'ready') throw Error('Missing ordinary source');
  const owner = sessions.incrementalAngleSession(task, { rules: ANGLE_RULES });
  for (let turn = 0; turn < 512 && !owner.supports.length; turn++) owner.advance(64);
  expect(owner.supports.length).toBeGreaterThan(0);
  const before = owner.diagnostics();
  const advance = vi.fn();
  vi.spyOn(sessions, 'incrementalAngleSession').mockReturnValue({ ...owner, advance });
  vi.spyOn(angleTemplates, 'renderAngleSolution').mockImplementation(() => {
    throw Error('Unsupported mathematical display fixture');
  });
  const outcome = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(outcome.status).toBe('not-found');
  if (outcome.status !== 'not-found') throw Error(outcome.status);
  expect(outcome.reason).toBe('presentation');
  expect(outcome.finalizationRejected?.length).toBeGreaterThan(0);
  expect(advance).toHaveBeenCalledTimes(1);
  expect(owner.diagnostics().agenda.work).toBe(before.agenda.work);
  expect(owner.diagnostics().extraction.stats.work).toBe(before.extraction.stats.work);
});

it.each(incrementalGeometryFixtures.flatMap((fixture) => (['ru', 'en'] as const).map((locale) => ({ fixture, locale }))))(
  'publishes $fixture.id through the ordinary family boundary in $locale',
  ({ fixture, locale }) => {
    setAppLocale(locale);
    const input = fixture.input(),
      original = structuredClone(input.scene);
    vi.spyOn(goalPlans, 'prepareGoalPlans').mockImplementation(() => {
      throw Error('Incremental enrollment must precede technique compilation');
    });
    const prepared = withTechniques([], () => withMetricFamilyLegacy(false, () => prepareAngle('angle-planes', input)));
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
      expect(ordinary.search?.status === 'searched' && ordinary.search.winner).toBe(INCREMENTAL_ANGLE_PLAN);
      if (ordinary.ok) expect(ordinary.solution.answerTex).toBe(outcome.solution.answerTex);
    }
    if (fixture.id === 'pyramid-lateral-symmetry' && locale === 'ru') {
      const unopened = solvePreparedAngle(prepared, { rules: ANGLE_RULES, candidateBudget: 0 });
      expect(unopened.status).toBe('not-found');
      if (unopened.status === 'not-found') expect(unopened.reason).toBe('budget');
      expect(unopened.incremental?.agenda.checkedTuples).toBe(outcome.incremental?.agenda.checkedTuples);
      expect(unopened.incremental?.session.turns).toBe(outcome.incremental?.session.turns);
      const transfer: TransferredCandidate = {
        snapshot: outcome.snapshot,
        plan: outcome.planId,
        candidate: outcome.candidate,
        store: outcome.store,
        limits: outcome.attempts[0].allocatedLimits,
      };
      const adopt = (candidate: TransferredCandidate, rules = ANGLE_RULES) =>
        withCompetitionScope({ id: 'incremental-adoption', inject: () => candidate }, () => solvePreparedAngle(prepared, { rules }));
      const adopted = adopt(transfer);
      expect(adopted.status).toBe('proved');
      expect(adopted.incremental?.origin).toBe('adopted-candidate');
      expect(adopted.incremental?.session.turns).toBe(outcome.incremental?.session.turns);
      expect(adopt({ ...transfer, candidate: { ...outcome.candidate, root: { ...outcome.candidate.root, output: 99 } } }).status).not.toBe(
        'proved',
      );
      expect(
        adopt(
          transfer,
          ANGLE_RULES.filter(({ id }) => id !== 'construction.midpoint'),
        ).status,
      ).not.toBe('proved');
      const constrained = withCompetitionScope({ id: 'incremental-path', inject: () => transfer, accept: () => false }, () =>
        solvePreparedAngle(prepared, { rules: ANGLE_RULES }),
      );
      expect(constrained.status).not.toBe('proved');
      const { id: _id, ...data } = outcome.snapshot;
      expect(adopt({ ...transfer, snapshot: freezeSnapshot({ ...data, sources: {} }) }).status).toBe('invalid-input');
      const rootApp = outcome.store[outcome.candidate.root.app];
      const cyclic = { ...rootApp, premises: [...rootApp.premises, outcome.candidate.root] };
      const invalid = adopt({ ...transfer, store: { ...outcome.store, [rootApp.id]: cyclic } });
      expect(invalid.status).not.toBe('proved');
      expect(invalid.incremental?.replayRejected).toContain('Circular application evidence');
    }
  },
);
