/** Finite admitted native fixtures retain independent school arguments and absolute public-output ceilings. */
import katex from 'katex';
import { appendFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { plainName, radToPlain, rootSumValue, rootValue } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { DEEP, localesFor } from '../../test/deep.testSupport';
import { templateScene } from '../../test/scenes';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import type * as competition from '../claim/competition';
import { stableKey } from '../claim/identity';
import * as ordinaryFamily from '../claim/ordinaryFamily';
import { ORDINARY_WORK, REPAIR_WORK, RIVAL_WORK } from '../claim/ordinaryFamily';
import { replay, searchLimits } from '../claim/replay';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { stepDefinedLabels } from '../solutionLabels';
import { NOTE_BUDGET } from '../types';
import { prepareSolid } from './prepare';
import { solidOutcome } from './publicAdapter';
import { SOLID_RULES } from './registry';
import { solidGoalPolicy } from './solve';
import type { SolidValue } from './types';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

// Frozen from complete independent school arguments before observing the actual public outputs.
// Earlier source ceilings stay stricter where stated.
const fixtures = [
  {
    id: 'prism3-volume',
    source: {
      family: 'prism',
      params: {
        a: '2',
        b: '3',
        c: '5',
        h: '3',
        n: '3',
      },
    },
    quantity: 'volume',
    expected: '3*sqrt(3)',
    maxSteps: 3,
  },
  {
    id: 'pyramid3-volume',
    source: {
      family: 'pyramid',
      params: {
        a: '2',
        b: '3',
        c: '5',
        h: '3',
        n: '3',
      },
    },
    quantity: 'volume',
    expected: 'sqrt(3)',
    maxSteps: 3,
  },
  {
    id: 'school-pyramid8-volume',
    source: {
      library: 'school-pyramid8-volume',
    },
    quantity: 'volume',
    expected: '8+8*sqrt(2)',
    maxSteps: 3,
  },
  {
    id: 'tetra-volume',
    source: {
      family: 'tetrahedron',
      params: {
        a: '2',
        b: '3',
        c: '5',
        h: '3',
        n: '4',
      },
    },
    quantity: 'volume',
    expected: '2*sqrt(2)/3',
    maxSteps: 4,
  },
  {
    id: 'school-prism8-surface',
    source: {
      library: 'school-prism8-surface',
    },
    quantity: 'area',
    expected: '64+16*sqrt(2)',
    maxSteps: 5,
  },
  {
    id: 'tetra-surface',
    source: {
      family: 'tetrahedron',
      params: {
        a: '2',
        b: '3',
        c: '5',
        h: '3',
        n: '4',
      },
    },
    quantity: 'area',
    expected: '4*sqrt(3)',
    maxSteps: 3,
  },
  {
    id: 'school-octahedron-surface-area',
    source: {
      library: 'school-octahedron-surface-area',
    },
    quantity: 'area',
    expected: '32*sqrt(3)',
    maxSteps: 3,
  },
  {
    id: 'pyramid4-volume',
    source: {
      library: 'pyramid4-volume',
    },
    quantity: 'volume',
    expected: '48',
    maxSteps: 2,
  },
  {
    id: 'cube-native',
    source: {
      family: 'cube',
      params: {
        a: 'sqrt(2)',
      },
      renamed: 'P1...P8',
      reordered: true,
    },
    quantity: 'volume',
    expected: '2*sqrt(2)',
    maxSteps: 5,
  },
  {
    id: 'box-native-volume',
    source: {
      family: 'box',
      params: {
        a: '2',
        b: '3',
        c: '5',
      },
      renamed: 'P1...P8',
      reordered: true,
    },
    quantity: 'volume',
    expected: '30',
    maxSteps: 5,
  },
  {
    id: 'pyramid-native-volume',
    source: {
      family: 'pyramid',
      params: {
        n: '4',
        a: '3/2',
        h: '5/3',
      },
      renamed: 'P1...P5',
      reordered: true,
    },
    quantity: 'volume',
    expected: '5/4',
    maxSteps: 2,
  },
] as const;

// The slowest fixture (9 to 16 seconds a case) runs at scale 7/2 only in the default tier; `DEEP=1` runs every scale.
// The triangular pyramid surface (2, 3, 5, 3) is not proved within the ordinary allowance; the gap is recorded in the producer inventory.
const SLOW = new Set(['tetra-volume']);
const cases = fixtures.flatMap((fixture) =>
  ['1', '7/2'].filter((scale) => DEEP || !SLOW.has(fixture.id) || scale === '7/2').map((scale) => ({ fixture, id: fixture.id, scale })),
);
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

describe('finite retained whole-solid source acceptance', () => {
  it.each(cases)(
    'proves $id at scale $scale through the enabled public adapter in both languages',
    ({ fixture, scale }) => {
      const factor = parseExact(scale),
        square = radSquare(factor),
        kind = fixture.quantity === 'volume' ? ('solid-volume' as const) : ('solid-surface-area' as const);
      let scene;
      let statement: Parameters<typeof assembleSolveInput>[0]['statement'];
      if ('library' in fixture.source) {
        const source = findLibraryTask(fixture.source.library)!;
        const loaded = loadLibraryTask({
          ...source,
          template: {
            ...source.template,
            params: Object.fromEntries(
              Object.entries(source.template.params).map(([key, value]) => [
                key,
                key === 'n' ? value : radToPlain(radMul(parseExact(value), factor)),
              ]),
            ),
          },
        });
        if (!loaded.ok) throw Error(loaded.error);
        scene = loaded.loaded.scene;
        statement = { mode: 'scene', edited: false, nodes: loaded.loaded.statement, generator: { kind: 'library', taskId: source.id } };
      } else {
        const parameters = Object.fromEntries(
          Object.entries(fixture.source.params).map(([key, value]) => [
            key,
            key === 'n' ? value : radToPlain(radMul(parseExact(value), factor)),
          ]),
        );
        scene = templateScene(fixture.source.family, parameters);
        if ('renamed' in fixture.source) {
          scene.points.forEach((point, at) => (point.name = `P${at + 1}`));
          scene.points.reverse();
        }
      }
      if (scale !== '1') {
        scene.points.forEach((point, at) => (point.name = `X${at + 1}`));
        scene.points.reverse();
      }
      const input = { ...assembleSolveInput({ scene, taskKind: kind, slots: {}, statement }), method: 'synthetic' as const },
        prepared = prepareSolid(kind, input);
      if (prepared.status !== 'ready') throw Error(`${fixture.id}: ${prepared.status}`);
      expect(prepared.context.chapter).toBe(fixture.id === 'school-pyramid8-volume' ? 'volumes' : 'perpendicularity');
      const actualCompetition = vi.spyOn(ordinaryFamily, 'solveOrdinaryFamily');
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        actualCompetition.mockClear();
        const outcome = solidOutcome(kind, input, true);
        expect(actualCompetition).toHaveBeenCalled();
        const found = actualCompetition.mock.results[0].value as competition.CompetitionResult<SolidValue>;
        if (found.status !== 'proved' || !outcome?.ok || outcome.diagnostics?.kind !== 'semantic-proof')
          throw Error(`${fixture.id}/${locale}: ${found.status}`);
        const diagnostics = outcome.diagnostics;
        const fresh = replay(found.snapshot, found.candidate, found.store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
          context: found.proof.context,
          goalPolicy: solidGoalPolicy(found.snapshot, prepared.question),
        });
        expect(fresh.ok, fresh.ok ? '' : fresh.error).toBe(true);
        expect(stableKey(diagnostics.proof)).toBe(stableKey(found.proof));
        expect(found.search).toBe(
          found.stats.caps.length || found.stats.pruned.length || found.candidates?.capHit ? 'bounded' : 'exhausted',
        );
        // Each attempt has its own allowance; the work of all of them stays inside the stated total.
        expect(found.stats.proposals).toBeLessThanOrEqual(ORDINARY_WORK + RIVAL_WORK + REPAIR_WORK);
        const limits = searchLimits();
        for (const quota of ['proposals', 'combinations', 'expansions', 'goals'] as const)
          expect(found.attempts[0].found.stats[quota]).toBeLessThanOrEqual(quota === 'proposals' ? ORDINARY_WORK : limits[quota]);
        for (const attempt of found.attempts)
          for (const quota of ['proposals', 'combinations', 'expansions', 'goals', 'facts', 'applications'] as const)
            expect(attempt.found.stats[quota]).toBeLessThanOrEqual(attempt.allocatedLimits[quota]);
        expect(found.attempts.every((attempt) => attempt.allocatedLimits.auxiliaries === 3)).toBe(true);
        const root = found.proof.applications.find((app) => app.id === found.proof.root.app)!.outputs[found.proof.root.output],
          expected = radMul(parseExact(fixture.expected), fixture.quantity === 'volume' ? radMul(square, factor) : square);
        if (fixture.quantity === 'volume') {
          expect(root.kind === 'solid-volume-sq' && radEq(root.value, radSquare(expected))).toBe(true);
        } else {
          if (root.kind !== 'solid-surface-area') throw Error('Missing native surface root');
          expect(rootSumValue(root.terms).exact && radEq(rootSumValue(root.terms).exact!, expected)).toBe(true);
        }
        const solution = outcome.solution;
        // The public answer adds the approximation of an irrational value after the exact one.
        expect(solution.answerTex.split(' \\approx ')[0]).toBe(
          `${fixture.quantity === 'volume' ? 'V' : 'S'} = ${rootValue(radSquare(expected)).tex}`,
        );
        const profiles = solution.steps.map((step) => ({
          rows: step.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0),
          notes: step.note?.length ?? 0,
        }));
        const receipt = process.env.SOLVER_FINITE_SOLID_RECEIPT;
        if (receipt)
          appendFileSync(
            receipt,
            JSON.stringify(
              {
                id: fixture.id,
                scale,
                locale,
                source: fixture.source,
                maxSteps: fixture.maxSteps,
                expected: fixture.expected,
                steps: solution.steps,
                answer: solution.answerTex,
                blocks: diagnostics.blocks,
                snapshot: found.snapshot,
                proof: found.proof,
                profiles,
                checkedReplay: fresh.ok,
                search: found.search,
                aggregateStats: found.stats,
                allocatedLimits: found.attempts.map((attempt) => attempt.allocatedLimits),
                humanReview: 'pending',
              },
              (_key, value: unknown) => (typeof value === 'bigint' ? String(value) : value),
            ) + '\n',
          );
        expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
        expect(
          inspectProofDiagnostics(serializeProofDiagnostics(diagnostics, solution.steps, 'synthetic'), solution.steps, 'synthetic'),
        ).toMatchObject({ status: 'measured', structuralIssues: [], forwardReferences: 0 });
        const known = new Set(
          Object.values(found.snapshot.points).flatMap((point) => (point.origin === 'given' && point.name ? [plainName(point.name)] : [])),
        );
        for (const step of solution.steps) {
          stepDefinedLabels(step).forEach((name) => known.add(plainName(name)));
          for (const cue of step.cues)
            if (cue.kind === 'point' && cue.label)
              expect(known.has(plainName(cue.label)), `Define ${cue.label} before drawing it`).toBe(true);
          expect(step.note?.trim()).toBeTruthy();
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
          expect(step.cues.length).toBeGreaterThan(0);
          step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
        }
        // A central-triangle area calculation draws the actual altitude it uses in some step of the solution.
        for (const app of found.proof.applications)
          if (app.binding.kind === 'area.base-altitude') {
            const b = app.binding;
            expect(
              solution.steps.some((step) =>
                step.cues.some(
                  (cue) =>
                    cue.kind === 'segment' &&
                    ((vEq(cue.from, found.proof.points[b.vertex]) && vEq(cue.to, found.proof.points[b.foot])) ||
                      (vEq(cue.to, found.proof.points[b.vertex]) && vEq(cue.from, found.proof.points[b.foot]))),
                ),
              ),
              'Draw the altitude used by the triangle-area calculation',
            ).toBe(true);
          }
      }
    },
    180000,
  );
});
