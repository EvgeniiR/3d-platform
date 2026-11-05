/** Test-only activation covers final solve dispatch and its shared positive-scale finishing. */
import { appendFileSync } from 'node:fs';
import katex from 'katex';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { plainName } from '../../math/format';
import { polyhedronId, withPolyhedron } from '../../model/polyhedra';
import { loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import type * as competition from '../claim/competition';
import * as ordinaryFamily from '../claim/ordinaryFamily';
import { replay } from '../claim/replay';
import { SOLID_QUALITY_FIXTURES } from '../bench/references.solid-quality-fixtures';
import * as dimensions from '../dimensions';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { stepDefinedLabels } from '../solutionLabels';
import { solve } from '../solvers';
import { expectMeasurementStepsEqual } from '../measurementSteps.testSupport';
import * as views from '../stepViews';
import { NOTE_BUDGET } from '../types';
import { prepareSolid } from './prepare';
import * as adapter from './publicAdapter';
import { SOLID_RULES } from './registry';
import { solidGoalPolicy } from './solve';
import type { SolidValue } from './types';
import { localesFor } from '../../test/deep.testSupport';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

const activation = vi.hoisted(() => ({ enabled: false, production: true }));
vi.mock('./registry', async (original) => {
  const actual = await original<typeof import('./registry')>();
  activation.production = actual.SOLID_ACTIVATION_ENABLED;
  return {
    ...actual,
    get SOLID_ACTIVATION_ENABLED() {
      return activation.enabled;
    },
  };
});
afterEach(() => {
  activation.enabled = false;
  setAppLocale('ru');
  vi.restoreAllMocks();
});

describe('whole-solid actual public dispatch under local activation', () => {
  it.each(['prism6-volume', 'pyramid8-surface'] as const)(
    'finishes $0 once in the shared positive scale in both languages',
    (id) => {
      activation.enabled = true;
      expect(activation.production).toBe(true);
      const fixture = SOLID_QUALITY_FIXTURES[id];
      for (const locale of localesFor(localeTurn++)) {
        setAppLocale(locale);
        const loaded = loadLibraryTask(fixture.source);
        if (!loaded.ok) throw Error(loaded.error);
        loaded.loaded.scene.points.forEach((point, at) => (point.name = `X${at + 1}`));
        loaded.loaded.scene.points.reverse();
        const input = taskSolveInput({
          scene: loaded.loaded.scene,
          slots: loaded.loaded.slots,
          scale: SYMBOL_SCALE,
          taskKind: fixture.source.kind,
          statement: {
            mode: 'scene',
            edited: false,
            nodes: loaded.loaded.statement,
            ...(fixture.origin === 'library' ? { generator: { kind: 'library' as const, taskId: id } } : {}),
          },
        });
        if (!input || (fixture.source.kind !== 'solid-volume' && fixture.source.kind !== 'solid-surface-area'))
          throw Error('Missing source');
        const request = { ...input, method: 'synthetic' as const, scale: SYMBOL_SCALE },
          prepared = prepareSolid(fixture.source.kind, request);
        if (prepared.status !== 'ready') throw Error(prepared.status);
        const actualCompetition = vi.spyOn(ordinaryFamily, 'solveOrdinaryFamily'),
          publicAdapter = vi.spyOn(adapter, 'solidOutcome'),
          actualViews = vi.spyOn(views, 'withStepViews'),
          actualScale = vi.spyOn(dimensions, 'applyMeasureScale');
        const result = solve(fixture.source.kind, request);
        if (!result.ok || result.diagnostics?.kind !== 'semantic-proof')
          throw Error(!result.ok ? result.error : 'Missing checked diagnostics');
        expect(actualCompetition).toHaveBeenCalled();
        expect(publicAdapter).toHaveBeenCalledTimes(1);
        expect(actualViews).toHaveBeenCalledTimes(1);
        expect(actualScale).toHaveBeenCalledTimes(1);
        expect(actualScale.mock.calls[0][2]).toEqual(SYMBOL_SCALE);
        const found = actualCompetition.mock.results[0].value as competition.CompetitionResult<SolidValue>;
        if (found.status !== 'proved') throw Error(found.status);
        expect(
          replay(found.snapshot, found.candidate, found.store, SOLID_RULES, undefined, FIGURE_AUTHORITY, {
            context: found.proof.context,
            goalPolicy: solidGoalPolicy(found.snapshot, prepared.question),
          }).ok,
        ).toBe(true);
        const raw = publicAdapter.mock.results[0].value;
        if (!raw?.ok) throw Error('Missing actual adapter result');
        const solution = result.solution,
          power = id === 'prism6-volume' ? 3 : 2;
        expect(solution.steps.length).toBe(raw.solution.steps.length + 2);
        expect(solution.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(1);
        expect(solution.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(1);
        expectMeasurementStepsEqual(solution.steps.slice(1, -1), SYMBOL_SCALE, actualViews.mock.results[0].value.steps, 'raw');
        expect(solution.steps[0].id).toBe('scale-normalization');
        expect(solution.steps.at(-1)!.id).toBe('scale-restore');
        expect((solution.answerTex.split(' \\approx ')[0].match(new RegExp(`a\\^\\{${power}\\}`, 'g')) ?? []).length).toBe(1);
        if (power === 3) expect(solution.answerTex).toContain('54\\sqrt{3}');
        else {
          expect(solution.answerTex).toContain('8\\sqrt{12+2\\sqrt{2}}');
          expect(solution.answerTex).toContain('8+8\\sqrt{2}');
        }
        const introduced = new Set(solution.steps.flatMap(stepDefinedLabels).map(plainName));
        // The hexagonal prism volume is the base area times the height, with no constructed point.
        expect(introduced.size).toBe(id === 'prism6-volume' ? 0 : 2);
        // Without a constructed point the normalization carries the figure of the first proof paragraph; otherwise only the
        // source bodies and points, none of them announcing a point before its defining paragraph.
        if (!introduced.size) expect(solution.steps[0].cues).toEqual(solution.steps[1].cues);
        else
          expect(
            solution.steps[0].cues.every(
              (cue) => cue.kind === 'body' || (cue.kind === 'point' && !!cue.label && !introduced.has(plainName(cue.label))),
            ),
          ).toBe(true);
        for (const step of solution.steps) {
          expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
          expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
          expect(step.cues.length).toBeGreaterThan(0);
          step.lines.forEach((line) => expect(() => katex.renderToString(line, { throwOnError: true, strict: 'ignore' })).not.toThrow());
          if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
        }
        const receipt = process.env.SOLVER_NATIVE_DISPATCH_RECEIPT;
        if (receipt)
          appendFileSync(
            receipt,
            JSON.stringify(
              {
                task: id,
                locale,
                scale: SYMBOL_SCALE,
                coreSteps: raw.solution.steps.length,
                steps: solution.steps,
                answer: solution.answerTex,
                checkedReplay: true,
                proofSearch: found.search,
              },
              (_key, value: unknown) => (typeof value === 'bigint' ? String(value) : value),
            ) + '\n',
          );
        vi.restoreAllMocks();
      }
    },
    180000,
  );
  it('keeps a selected body outside the whole-figure adapter without searching for the whole figure', () => {
    activation.enabled = true;
    const source = SOLID_QUALITY_FIXTURES['prism6-volume'].source,
      loaded = loadLibraryTask(source);
    if (!loaded.ok) throw Error(loaded.error);
    // The tetrahedron ABFA1 stands on a named foot and is measured by the selected-body route; this pyramid over a
    // lateral face has no named foot below its apex and stays outside.
    const refs = ['A', 'B', 'C', 'A1', 'B1'],
      scene = withPolyhedron(loaded.loaded.scene, refs),
      input = taskSolveInput({
        scene,
        slots: { body: [polyhedronId(refs)] },
        scale: SYMBOL_SCALE,
        taskKind: 'solid-volume',
        statement: { mode: 'scene', edited: false, nodes: [] },
      });
    if (!input) throw Error('Missing selected source');
    expect(input.targets?.['solid-volume']).toBe(polyhedronId(refs));
    expect(solve('solid-volume', { ...input, method: 'synthetic', scale: SYMBOL_SCALE }).ok).toBe(false);
    // The whole-solid adapter never answers for a selected body.
    expect(adapter.solidOutcome('solid-volume', { ...input, method: 'synthetic', scale: SYMBOL_SCALE }, true)).toBeNull();
  });
});
