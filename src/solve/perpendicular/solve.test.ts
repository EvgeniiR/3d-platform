import { finalizeCachedCompetition } from '../claim/competition.testSupport';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { RAD_ZERO } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { PERPENDICULAR_REFERENCES } from '../bench/references.perpendicular';
import { validatePerpendicularReference } from '../bench/references.phase4-validation';
import { application, candidate } from '../claim/core.testSupport';
import { immutable, stableKey } from '../claim/identity';
import { buildRenderPlan, renderProof } from '../claim/render';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import * as competition from '../claim/competition';
import * as search from '../claim/search';
import type { Claim, SearchStats } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { preparePerpendicular } from './prepare';
import { perpendicularFragmentProfile, createPerpendicularFragments } from './fragments';
import { PERPENDICULAR_RULES } from './registry';
import { PERPENDICULAR_RENDER_POLICY } from './renderPolicy';
import { perpendicularGoalPolicy, solvePreparedPerpendicular } from './solve';
import { renderPerpendicularSolution } from './templates';
import * as templates from './templates';
import { requestedPerpendicular } from './types';
import { readyReference, referenceCertificate } from './reference.testSupport';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
const noSearch = () =>
  vi.spyOn(search, 'search').mockImplementation(() => {
    throw new Error('Common graph search is not authorized by this gate');
  });

describe('independent native perpendicular certificates without graph search', () => {
  it.each(PERPENDICULAR_REFERENCES)('checks SOURCE, finite proposals, replay and both languages: $task', (reference) => {
    const searchSpy = noSearch();
    const { fixture, task } = readyReference(reference.fixture, reference.question);
    expect(validatePerpendicularReference(reference, fixture).every((check) => check.holds)).toBe(true);
    for (const preparedPlan of task.plans) {
      const certificate = referenceCertificate(task, preparedPlan);
      const { snapshot, proof, candidate: goal, store, options } = certificate;
      expect(certificate.proposalWork).toBeGreaterThan(0);
      expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
      expect(proof.cost).toBeLessThanOrEqual(reference.cost.contexts[0].ceiling);
      expect(proof.applications.flatMap((app) => app.introduces)).toEqual([]);
      const root = store[goal.root.app].outputs[goal.root.output];
      expect(holds(snapshot, root)).toBe(true);
      expect(requestedPerpendicular(task.question, root)).not.toBeNull();
      for (const app of proof.applications) {
        const { [app.id]: _removed, ...remainder } = store;
        expect(replay(snapshot, goal, remainder, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
      }
      // The unused source table is still authoritative, even for a purely qualitative proof.
      const forged = structuredClone(snapshot),
        unused = Object.keys(forged.sources)[0];
      const source = forged.sources[unused];
      expect(source.claim.kind).toBe('length-sq');
      (forged.sources as Record<string, typeof source>)[unused] = { ...source, claim: { ...source.claim, value: RAD_ZERO } as Claim };
      expect(FIGURE_AUTHORITY.validate(forged)).toBe(false);
      expect(replay(forged, goal, store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(false);
      // A real source.admit leaf independently replays, but a metric given is never the verdict.
      const sourceBinding = { kind: 'source.admit' as const, source: unused };
      const given = sourceAdmit.check(snapshot, sourceBinding, [])!;
      const sourceGraph = candidate([application(snapshot, sourceBinding, [], given.outputs)]);
      expect(
        replay(snapshot, sourceGraph.candidate, sourceGraph.store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
        }).ok,
      ).toBe(true);
      expect(replay(snapshot, sourceGraph.candidate, sourceGraph.store, PERPENDICULAR_RULES, undefined, FIGURE_AUTHORITY, options).ok).toBe(
        false,
      );
      const plan = buildRenderPlan(snapshot, proof, PERPENDICULAR_RULES, { policy: PERPENDICULAR_RENDER_POLICY });
      expect(plan.cost).toBe(proof.cost);
      expect(plan.blocks).toHaveLength(1);
      expect(plan.blocks.length).toBeLessThanOrEqual(reference.cost.visibleBlockEnvelope);
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const { solution, rendered } = renderPerpendicularSolution(snapshot, proof, PERPENDICULAR_RULES, task.question, plan);
        expect(solution.method).toBe('synthetic');
        expect(solution.answerTex).toContain('\\perp');
        expect(solution.steps).toHaveLength(plan.blocks.length);
        expect(Object.values(rendered.diagnostics).flat().sort()).toEqual(proof.applications.map((app) => app.id).sort());
        for (const step of solution.steps) {
          expect(step.note!.length).toBeGreaterThan(0);
          expect(step.note!.length).toBeLessThanOrEqual(340);
          expect(step.lines.reduce((n, row) => n + row.split('\\\\').length, 0)).toBeLessThanOrEqual(9);
          expect(step.lines.every((line) => !/[+=]/.test(line))).toBe(true);
          expect(step.cues.length).toBeGreaterThan(0);
          expect(step.defines).toBeUndefined();
          if (locale === 'en') expect([solution.question, solution.answerText, step.title, step.note].join(' ')).not.toMatch(/[А-Яа-я]/);
        }
        // Profiles bound actual fragments in the same ordered naming contexts as display.
        const fragment = createPerpendicularFragments(snapshot, proof);
        renderProof(snapshot, proof, plan, (block, naming) => {
          const uses = new Set<string>();
          for (const app of block.applications) {
            const text = fragment(app, { block, naming: block.grouped ? naming.forApplication(app.id) : naming })!;
            text.uses.forEach((id) => uses.add(id));
            const profile = perpendicularFragmentProfile(app, proof);
            expect(text.lines.reduce((n, row) => n + row.split('\\\\').length, 0)).toBeLessThanOrEqual(profile.rows);
            expect(text.notes.join(' ').length).toBeLessThanOrEqual(profile.notes);
          }
          return {
            title: solution.steps[0].title,
            lines: solution.steps[0].lines,
            note: solution.steps[0].note!,
            cues: solution.steps[0].cues,
            uses: [...uses],
          };
        });
      }
    }
    expect(searchSpy).not.toHaveBeenCalled();
  });

  it('keeps reversed carriers, exchanged objects, long teacher names and nonuniform dimensions', () => {
    noSearch();
    for (const [kind, slots] of [
      ['prove-lines-perpendicular', { l1: ['C1', 'C'], l2: ['B', 'A'] }],
      ['prove-line-plane-perpendicular', { line: ['A1', 'A'], plane: ['C', 'B', 'A'] }],
      ['prove-planes-perpendicular', { plane1: ['C', 'B', 'A'], plane2: ['B1', 'B', 'A'] }],
    ] as const) {
      const scene = templateScene('box', { a: 'sqrt(2)', b: '7/3', c: '11' });
      scene.points.reverse();
      scene.points.forEach((point, i) => {
        point.name = `Teacher${i}LongName`;
      });
      const input = assembleSolveInput({ scene, slots: Object.fromEntries(Object.entries(slots).map(([key, ids]) => [key, [...ids]])) });
      const task = preparePerpendicular(kind, input);
      expect(task.status).toBe('ready');
      if (task.status !== 'ready') throw new Error(task.status);
      // The reference certificate states the native one-step criteria; technique plans are proved and printed by the search.
      for (const plan of task.plans.filter(({ recipe }) => !recipe.id.startsWith('technique.'))) {
        const { snapshot, proof } = referenceCertificate(task, plan);
        for (const locale of ['ru', 'en'] as const) {
          setAppLocale(locale);
          const { solution } = renderPerpendicularSolution(snapshot, proof, PERPENDICULAR_RULES, task.question);
          expect(solution.answerText).toContain('Teacher');
          expect(solution.steps).toHaveLength(1);
          expect(solution.steps[0].note!.length).toBeLessThanOrEqual(340);
        }
      }
    }
  });

  it('binds exact goal output, source snapshot and synthetic proof context', () => {
    noSearch();
    const reference = PERPENDICULAR_REFERENCES[4],
      { task } = readyReference(reference.fixture, reference.question);
    const cert = referenceCertificate(task, task.plans[0]),
      policy = perpendicularGoalPolicy(cert.snapshot, task.question);
    expect(policy.accept(cert.snapshot, cert.proof)).toBe(true);
    expect(policy.accept({ ...cert.snapshot, id: 'foreign' }, cert.proof)).toBe(false);
    expect(policy.accept(cert.snapshot, { ...cert.proof, context: { ...task.context, method: 'volume' } })).toBe(false);
    expect(policy.accept(cert.snapshot, { ...cert.proof, root: { ...cert.proof.root, output: 10000 } })).toBe(false);
    expect(policy.accept(cert.snapshot, { ...cert.proof, root: { ...cert.proof.root, fact: 'wrong' } })).toBe(false);
    const root = cert.proof.applications.at(-1)!.outputs[0];
    if (root.kind !== 'planes-perpendicular') throw new Error(root.kind);
    expect(requestedPerpendicular(task.question, { ...root, first: root.second, second: root.first })).not.toBeNull();
    expect(
      requestedPerpendicular(task.question, {
        kind: 'angle',
        target: { kind: 'planes', first: root.first, second: root.second },
        value: { cosSquared: RAD_ZERO, cosSign: 0 },
      }),
    ).toBeNull();
  });

  it('hands competition the original context and same render policy exactly once, retaining presentation failures', () => {
    noSearch();
    const reference = PERPENDICULAR_REFERENCES[1],
      { task } = readyReference(reference.fixture, reference.question);
    const cert = referenceCertificate(task, task.plans[0]);
    const renderPlan = buildRenderPlan(cert.snapshot, cert.proof, PERPENDICULAR_RULES, { policy: PERPENDICULAR_RENDER_POLICY });
    const stats: SearchStats = {
      proposals: 0,
      combinations: 0,
      expansions: 0,
      goals: 0,
      applications: 0,
      facts: 0,
      discarded: 0,
      caps: [],
      pruned: [],
    };
    const value = requestedPerpendicular(task.question, cert.store[cert.candidate.root.app].outputs[cert.candidate.root.output])!;
    const result = {
      ...cert,
      status: 'proved' as const,
      planId: task.plans[0].recipe.id,
      value,
      renderPlan,
      attempts: [],
      stats,
      search: 'exhausted' as const,
    };
    const execute = vi.spyOn(competition, 'compete').mockImplementation((request) => finalizeCachedCompetition(request, result));
    const limits = { proposals: 127 };
    const outcome = solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES, limits });
    expect(outcome).toMatchObject({ status: 'proved', finish: 'semantic-proof', proofBlocks: 1, visibleSteps: 1 });
    expect(execute).toHaveBeenCalledOnce();
    const request = execute.mock.calls[0][0];
    expect(request.context).toBe(task.context);
    expect(request.limits).toBe(limits);
    expect(request.renderPolicy).toBe(PERPENDICULAR_RENDER_POLICY);
    expect(request.authority).toBe(FIGURE_AUTHORITY);
    expect(request.plans).toHaveLength(task.plans.length);
    expect(
      request.plans.every((plan) => plan.rules.every((rule) => rule.check === PERPENDICULAR_RULES.find((r) => r.id === rule.id)?.check)),
    ).toBe(true);
    execute.mockClear();
    vi.spyOn(templates, 'renderPerpendicularSolution').mockImplementation(() => {
      throw new Error('Presentation boundary fixture');
    });
    const failed = solvePreparedPerpendicular(task, { rules: PERPENDICULAR_RULES });
    expect(failed).toMatchObject({ status: 'not-found', reason: 'presentation' });
    if (failed.status !== 'not-found') throw new Error(failed.status);
    expect(failed.finalizationRejected?.[0].root).toBe(result.proof.root);
    expect(execute).toHaveBeenCalledOnce();
    execute.mockClear();
    const badPlan = immutable({ ...task, plans: [{ ...task.plans[0], recipe: { ...task.plans[0].recipe, argument: 'volume' as const } }] });
    expect(solvePreparedPerpendicular(badPlan, { rules: PERPENDICULAR_RULES })).toMatchObject({ status: 'invalid-input' });
    expect(execute).not.toHaveBeenCalled();
    expect(stableKey(task.question)).toBe(stableKey(readyReference(reference.fixture, reference.question).task.question));
  });
});
