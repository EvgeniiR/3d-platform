import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tr } from '../../i18n/messages';
import { setAppLocale } from '../../i18n/locale';
import { rootSumValue } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import * as competition from '../claim/competition';
import { applicationShape, compare, factKey, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { regularRadiusIntroductionGroup } from '../claim/regularIntroductionGroup';
import { replay, searchLimits } from '../claim/replay';
import type { Candidate } from '../claim/types';
import { solidEstablishedOctahedronHeights, solidMeasuresProfile } from '../templates/solidMeasures';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareSolid } from './prepare';
import { SOLID_RULES } from './registry';
import { createSolidRenderPolicy, solidBlockProfile, solidHexagonRadiusPairs } from './renderPolicy';
import { solidGoal, solidGoalPolicy, solvePreparedSolid } from './solve';
import { renderSolidSolution } from './templates';
import { triangularPyramidGroups, triangularPyramidProfile } from './triangularPyramidTeaching';
import type { PreparedSolidTask, SolidKind, SolidValue } from './types';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});
const cases: readonly { id: string; kind: SolidKind; expected?: string; family?: string; n?: number }[] = [
  { id: 'prism6-volume', kind: 'solid-volume', expected: '54*sqrt(3)' },
  { id: 'prism6-surface-area', kind: 'solid-surface-area', expected: '60+12*sqrt(3)' },
  { id: 'school-octahedron-volume', kind: 'solid-volume', expected: '9*sqrt(2)' },
  { id: 'school-octahedron-surface-area', kind: 'solid-surface-area', expected: '32*sqrt(3)' },
  { id: 'prism3-volume', kind: 'solid-volume', family: 'prism', n: 3, expected: '3*sqrt(3)' },
  { id: 'school-prism8-volume', kind: 'solid-volume', expected: '24+24*sqrt(2)' },
  { id: 'pyramid3-volume', kind: 'solid-volume', family: 'pyramid', n: 3, expected: 'sqrt(3)' },
  { id: 'school-pyramid8-volume', kind: 'solid-volume', expected: '8+8*sqrt(2)' },
  { id: 'tetra-volume', kind: 'solid-volume', family: 'tetrahedron', expected: '2*sqrt(2)/3' },
  { id: 'cube-surface', kind: 'solid-surface-area', family: 'cube', expected: '24' },
  { id: 'box-surface', kind: 'solid-surface-area', family: 'box', expected: '62' },
  { id: 'school-prism8-surface', kind: 'solid-surface-area', expected: '64+16*sqrt(2)' },
  { id: 'pyramid3-surface', kind: 'solid-surface-area', family: 'pyramid', n: 3, expected: 'sqrt(3)+2*sqrt(21)' },
  { id: 'pyramid8-surface', kind: 'solid-surface-area', family: 'pyramid', n: 8 },
  { id: 'tetra-surface', kind: 'solid-surface-area', family: 'tetrahedron', expected: '4*sqrt(3)' },
];
function goals(task: PreparedSolidTask, outcome: competition.CompetitionResult<SolidValue>) {
  return outcome.attempts.flatMap((attempt) =>
    Object.values(attempt.found.store).flatMap((app) =>
      app.outputs.flatMap((claim, output) => {
        if (!solidGoal(task.question)(claim)) return [];
        const reached = new Set<string>(),
          store = attempt.found.store;
        const visit = (id: string) => {
          if (reached.has(id)) return;
          reached.add(id);
          store[id].premises.forEach((ref) => visit(ref.app));
        };
        visit(app.id);
        const candidate: Candidate = { root: { app: app.id, output, fact: factKey(claim) }, applications: [...reached].sort() };
        return [{ planId: attempt.id, candidate }];
      }),
    ),
  );
}
interface Cache {
  task: PreparedSolidTask;
  outcome: competition.CompetitionResult<SolidValue>;
  goals: ReturnType<typeof goals>;
}

describe('native total measure proof partitions', () => {
  it.each(cases)(
    'certifies $id with every cached goal in both locales',
    ({ id, kind, expected, family, n }) => {
      const path = process.env.SOLID_S1_CACHE && `${process.env.SOLID_S1_CACHE}/${id}.bin`,
        capture = process.env.SOLID_S1_CAPTURE && `${process.env.SOLID_S1_CAPTURE}/${id}.bin`;
      let cache: Cache;
      if (path) {
        if (!existsSync(path)) throw Error(`Required immutable cache missing: ${path}`);
        cache = deserialize(readFileSync(path)) as Cache;
        vi.spyOn(competition, 'compete').mockImplementation(() => {
          throw Error('Cache verification must not search');
        });
      } else {
        const input = family
          ? assembleSolveInput({
              scene: templateScene(family, { a: '2', b: '3', c: '5', h: '3', n: String(n ?? 4) }),
              taskKind: kind,
              slots: {},
            })
          : libraryInput(findLibraryTask(id)!).input;
        const task = prepareSolid(kind, { ...input, method: 'synthetic' });
        expect(task.status).toBe('ready');
        if (task.status !== 'ready') throw Error(task.reason);
        const original = competition.compete;
        // Capture the actual competition archive before the adapter renders anything.
        vi.spyOn(competition, 'compete').mockImplementation((request) => {
          const outcome = original(request);
          cache = {
            task,
            outcome: outcome as competition.CompetitionResult<SolidValue>,
            goals: goals(task, outcome as competition.CompetitionResult<SolidValue>),
          };
          if (capture) writeFileSync(capture, serialize(cache));
          return outcome;
        });
        solvePreparedSolid(task);
        vi.restoreAllMocks();
      }
      const unchanged = serialize(cache!);
      const { task, outcome, goals: savedGoals } = cache!;
      expect(outcome.status, JSON.stringify(outcome.stats)).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(
        solidGoalPolicy(outcome.snapshot, { ...task.question, vertices: task.question.vertices.slice(1) }).accept(
          outcome.snapshot,
          outcome.proof,
        ),
      ).toBe(false);
      expect(
        solidGoalPolicy(outcome.snapshot, { ...task.question, vertices: [...task.question.vertices, task.question.vertices[0]] }).accept(
          outcome.snapshot,
          outcome.proof,
        ),
      ).toBe(false);
      if (kind === 'solid-surface-area')
        expect(
          solidGoalPolicy(outcome.snapshot, task.question).accept(outcome.snapshot, {
            ...outcome.proof,
            context: { ...outcome.proof.context, method: 'volume' },
          }),
        ).toBe(false);
      expect(outcome.attempts.every((attempt) => attempt.allocatedLimits.auxiliaries === 3)).toBe(true);
      for (const quota of ['proposals', 'combinations', 'expansions', 'goals'] as const)
        expect(outcome.stats[quota]).toBeLessThanOrEqual(searchLimits()[quota]);
      for (const attempt of outcome.attempts)
        for (const quota of ['facts', 'applications'] as const)
          expect(attempt.found.stats[quota]).toBeLessThanOrEqual(attempt.allocatedLimits[quota]);
      expect(savedGoals.length).toBeGreaterThan(0);
      // In each attempt the application that reaches the goal limit is archived before its search stops.
      expect(savedGoals.length).toBeGreaterThanOrEqual(outcome.stats.goals);
      expect(savedGoals.length).toBeLessThanOrEqual(
        outcome.stats.goals + outcome.attempts.filter((attempt) => attempt.found.stats.caps.includes('goals')).length,
      );
      expect(outcome.search).toBe(
        outcome.stats.caps.length || outcome.stats.pruned.length || outcome.candidates?.capHit ? 'bounded' : 'exhausted',
      );
      if (expected) {
        if ('squared' in outcome.value) expect(outcome.value.squared).toEqual(radSquare(parseExact(expected)));
        else expect(rootSumValue(outcome.value.terms).exact).toEqual(parseExact(expected));
      } else {
        if (!('terms' in outcome.value)) throw Error('Expected exact surface terms');
        expect(outcome.value.terms).toHaveLength(2);
        expect(
          outcome.value.terms.some(
            (term) => stableKey(term.radicand) === stableKey(parseExact('12+2*sqrt(2)')) && term.coefficient.n === 8n,
          ),
        ).toBe(true);
      }
      const policy = createSolidRenderPolicy(task.plans.map((p) => p.snapshot));
      // search archives in insertion order before charging the goal counter. These leaves
      // have one matching output per app, so only the exact charged prefix entered ranking.
      // Public SearchResult returns the winner, not this reconstructed candidate set.
      const charged = new Set(
        outcome.attempts.flatMap((attempt) => {
          const matching = Object.values(attempt.found.store).filter((app) => {
            const outputs = app.outputs.filter(solidGoal(task.question));
            expect(outputs.length).toBeLessThanOrEqual(1);
            return outputs.length === 1;
          });
          expect(matching.length).toBeGreaterThanOrEqual(attempt.found.stats.goals);
          return matching.slice(0, attempt.found.stats.goals).map((app) => stableKey([attempt.id, app.id]));
        }),
      );
      let maxRows = 0,
        maxNote = 0,
        independentMetricReasons = 0;

      const winner = stableKey(outcome.candidate);
      const replayed =
        savedGoals.length > 24 ? savedGoals.concat(savedGoals.filter((goal) => stableKey(goal.candidate) === winner)) : savedGoals;
      const ranked = [...new Set(replayed)]
        .map(({ planId, candidate }) => {
          const snapshot = task.plans.find((p) => p.recipe.id === planId)!.snapshot,
            store = outcome.attempts.find((a) => a.id === planId)!.found.store,
            checked = replay(snapshot, candidate, store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
              context: task.context,
              goalPolicy: solidGoalPolicy(snapshot, task.question),
            });
          expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
          if (!checked.ok) throw Error(checked.error);
          const plan = buildRenderPlan(snapshot, checked.proof, SOLID_RULES, { policy });
          const archive = new Map(checked.proof.applications.map((app) => [app.id, app])),
            ancestry = new Map<string, Set<string>>();
          const ancestors = (id: string): Set<string> => {
            const known = ancestry.get(id);
            if (known) return known;
            const parents = new Set(archive.get(id)!.premises.flatMap((ref) => [ref.app, ...ancestors(ref.app)]));
            ancestry.set(id, parents);
            return parents;
          };
          checked.proof.applications.forEach((app) => ancestors(app.id));
          expect(
            plan.blocks.every(
              (block) =>
                block.applications.flatMap((app) => app.introduces).length <= 1 ||
                regularRadiusIntroductionGroup(snapshot, block.applications, ancestry),
            ),
          ).toBe(true);
          const octa = checked.proof.applications.find((app) => app.binding.kind === 'solid.octahedron-volume');
          if (octa) {
            expect(solidEstablishedOctahedronHeights(octa, checked.proof)).toBe(true);
            expect(solidMeasuresProfile(octa, new Map(), checked.proof)).toBe(5);
            expect(solidEstablishedOctahedronHeights({ ...octa, premises: octa.premises.slice(1) }, checked.proof)).toBe(false);
            const ref = octa.premises[6],
              corrupt = { ...octa, premises: octa.premises.map((edge, at) => (at === 6 ? { ...ref, fact: 'forged' } : edge)) };
            expect(solidEstablishedOctahedronHeights(corrupt, checked.proof)).toBe(false);
          }
          for (const pair of solidHexagonRadiusPairs(
            plan.blocks.flatMap((block) => block.applications),
            checked.proof,
          )) {
            const changed = { ...pair[1], premises: [] },
              apps = [pair[0], changed];
            const changedProof = {
              ...checked.proof,
              applications: checked.proof.applications.map((app) => (app === pair[1] ? changed : app)),
            };
            expect(solidHexagonRadiusPairs(apps, changedProof)).toEqual([]);
          }
          for (const locale of localesFor(localeTurn++)) {
            setAppLocale(locale);
            const rendered = renderSolidSolution(snapshot, checked.proof, SOLID_RULES, task.question, policy, plan);
            expect(Object.values(rendered.rendered.diagnostics).flat().sort()).toEqual(
              checked.proof.applications.map((app) => app.id).sort(),
            );
            for (const [at, step] of rendered.solution.steps.entries()) {
              const rows = step.lines.reduce((count, line) => count + 1 + (line.match(/\\\\/g)?.length ?? 0), 0),
                profile = solidBlockProfile(plan.blocks[at].applications, snapshot, checked.proof);
              if (triangularPyramidGroups(snapshot, checked.proof))
                for (const app of plan.blocks[at].applications)
                  if (app.binding.kind === 'metric.pythagoras' && triangularPyramidProfile(app, snapshot, checked.proof) === null) {
                    expect(step.note).toContain(tr('Треугольник прямоугольный; по теореме Пифагора.'));
                    independentMetricReasons++;
                  }
              maxRows = Math.max(maxRows, rows);
              maxNote = Math.max(maxNote, (step.note ?? '').length);
              expect((step.note ?? '').split(tr('Указанные свойства заданы условием.')).length).toBeLessThanOrEqual(2);
              expect(rows).toBeLessThanOrEqual(Math.min(9, profile.rows));
              expect(
                (step.note ?? '').length,
                JSON.stringify({ locale, rules: plan.blocks[at].applications.map((app) => app.rule), note: step.note }),
              ).toBeLessThanOrEqual(Math.min(340, profile.notes));
              expect(step.cues.length).toBeGreaterThan(0);
              if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
            }
          }
          const signature = stableKey([
            applicationShape(store[candidate.root.app]),
            candidate.root.output,
            plan.blocks.find((block) => block.applications.some((app) => app.id === candidate.root.app))!.id,
            [...plan.blocks].sort((a, b) => compare(a.id, b.id)).map((block) => [block.id, [...block.dependsOn].sort(compare)]),
          ]);
          return {
            candidate,
            planId,
            charged: charged.has(stableKey([planId, candidate.root.app])),
            cost: checked.proof.quality!.cost,
            blocks: plan.blocks.length,
            signature,
          };
        })
        .filter((entry) => entry.charged)
        .sort((a, b) => a.cost - b.cost || compare(a.signature, b.signature) || compare(a.planId, b.planId));
      if (id === 'pyramid3-surface') expect(independentMetricReasons).toBeGreaterThan(0);
      expect(outcome.proof.quality!.cost).toBe(ranked[0].cost);
      expect(ranked.some((entry) => stableKey(entry.candidate) === winner)).toBe(true);
      expect(serialize(cache!)).toEqual(unchanged);
      const report = process.env.SOLID_S1_REPORT;
      if (report)
        writeFileSync(
          `${report}/${id}.json`,
          JSON.stringify(
            {
              id,
              cost: outcome.proof.cost,
              applications: outcome.proof.applications.length,
              blocks: ranked[0].blocks,
              goals: savedGoals.length,
              inferredChargedPrefix: charged.size,
              diagnosticOnlyRoots: savedGoals.length - charged.size,
              stats: outcome.stats,
              search: outcome.search,
              ruEn: true,
              maxRows,
              maxNote,
              independentMetricReasons,
              publicWinnerPreserved: stableKey(ranked[0].candidate) === stableKey(outcome.candidate),
            },
            null,
            2,
          ),
        );
    },
    120_000,
  );
});
