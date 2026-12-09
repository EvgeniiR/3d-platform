import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { plainName } from '../math/format';
import { addPoint } from '../model/sceneObjects';
import { findLibraryTask } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { createArgumentOperation } from './argumentSelection/operation';
import { captureArgument, reconstructArgument } from './argumentSelection/reconstruct';
import { proofSemanticSignature } from './claim/proofQuality';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';
import { solve } from './solvers';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { solveTraces } from './traces';
import type { Solution, SolveOutcome } from './types';

function solved(outcome: SolveOutcome): Solution {
  if (!outcome.ok) throw Error(outcome.error);
  return outcome.solution;
}

function expectHomotheticArea(solution: Solution, expected: string, reference: string) {
  const ids = solution.steps.map(({ id }) => id);
  const closed = ids.indexOf('traces-close');
  expect(closed).toBe(0);
  expect(ids.indexOf('traces-reference-altitude-projection')).toBeGreaterThan(closed);
  expect(ids).not.toContain('traces-reference-vectors');
  expect(ids.some((id) => id.startsWith('traces-coordinate-'))).toBe(false);
  expect(ids).not.toContain('traces-section-corners');
  const referenceStep = solution.steps.find(({ id }) => id === 'traces-reference-area-1')!;
  expect(referenceStep.lines.join(' ')).toContain(reference);
  expect(physicalRows(referenceStep.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
  const area = solution.steps.at(-1)!;
  expect(area.lines.join(' ')).toContain('\\lambda^2');
  expect(area.cues.filter((cue) => cue.kind === 'polygon')).toHaveLength(2);
  expect(
    new Set(area.cues.flatMap((cue) => (cue.kind === 'point' && cue.label ? [plainName(cue.label)] : []))).size,
  ).toBeGreaterThanOrEqual(7);
  expect(solution.answerTex?.split(' \\approx')[0]).toBe(expected);
}

describe('trace area from a homothetic reference triangle', () => {
  it('closes the homothetic image before projecting the reference altitude and applying the square of the scale', () => {
    setAppLocale('en');
    try {
      const task = findLibraryTask('supplement1-pyramid-parallel-ak-bk')!;
      const input = { ...libraryInput(task).input, method: 'traces' as const };
      const legacy = solveTraces('section', input, measureTraceSection, proveTraceVertices);
      const solution = solved(legacy);
      expect(captureArgument('section', input, legacy, createArgumentOperation()).status).toBe('unsupported');
      expectHomotheticArea(solution, 'S = \\dfrac{\\sqrt{21}}{3}', 'S_{ABK}');
      const projection = solution.steps.find(({ id }) => id === 'traces-reference-altitude-projection')!;
      expect(projection.lines).toContain('HJ\\perp AB\\quad\\Rightarrow\\quad KH\\perp AB');
      expect(projection.title + projection.note).not.toMatch(/[А-Яа-яЁё]/);
      expect(solution.steps[0].note).toContain('Homothety about S');
      expect(solution.steps).toHaveLength(4);
    } finally {
      setAppLocale('ru');
    }
  });

  it.each(['ru', 'en'] as const)('replays the original section and its reference triangle in %s', (locale) => {
    setAppLocale(locale);
    try {
      const task = findLibraryTask('supplement1-pyramid-parallel-ak-bk')!;
      const input = { ...libraryInput(task).input, method: 'traces' as const };
      const outcome = solve('section', input);
      if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked trace area');
      expect(outcome.solution.answerTex?.split(' \\approx')[0]).toBe('S = \\dfrac{\\sqrt{21}}{3}');
      const { proof, derivation } = outcome.diagnostics;
      expect(proof.context.method).toBe('traces');
      expect(proof.quality?.cost ?? Infinity).toBeLessThanOrEqual(66);
      expect(derivation?.gaps).toEqual([]);
      const root = proof.applications.find(({ id }) => id === proof.root.app);
      const boundary = root?.premises.some(({ app }) =>
        proof.applications.some(({ id, rule }) => id === app && rule === 'section.boundary'),
      );
      expect(boundary).toBe(true);
      expect(proof.applications.some(({ rule }) => rule === 'section.area-homothety')).toBe(true);
      const capture = captureArgument('section', input, outcome, createArgumentOperation());
      if (capture.status !== 'ready') throw Error(capture.reason);
      const stored = JSON.parse(JSON.stringify(capture.intent));
      expect(stored.selectedRoute).toEqual(outcome.solution.route);
      const restored = reconstructArgument('section', input, stored, createArgumentOperation());
      if (restored.status !== 'published') throw Error(restored.reason);
      expect(restored.solution).toMatchObject({
        answerTex: outcome.solution.answerTex,
        route: outcome.solution.route,
        routeLabel: outcome.solution.routeLabel,
      });
      expect(proofSemanticSignature(restored.diagnostics.proof)).toBe(proofSemanticSignature(proof));
      if (locale === 'ru') {
        const selectedInput = { ...input, route: outcome.solution.route };
        const explicitlySelected = captureArgument('section', selectedInput, outcome, createArgumentOperation());
        if (explicitlySelected.status !== 'ready') throw Error(explicitlySelected.reason);
        expect(explicitlySelected.intent.route).toEqual(outcome.solution.route);
        expect(reconstructArgument('section', selectedInput, explicitlySelected.intent, createArgumentOperation()).status).toBe(
          'published',
        );
        const forged = { ...stored, selectedRoute: { kind: 'traces', sections: [['A', 'B', 'C']] } };
        expect(reconstructArgument('section', input, forged, createArgumentOperation())).toMatchObject({ status: 'invalid' });
        const changed = libraryInput({ ...task, template: { ...task.template, params: { ...task.template.params, h: '7' } } }).input;
        expect(reconstructArgument('section', { ...changed, method: 'traces' }, stored, createArgumentOperation()).status).not.toBe(
          'published',
        );
      }
      for (const step of outcome.solution.steps) {
        expect(step.cues.length).toBeGreaterThan(0);
        if (locale === 'en') expect(step.title + (step.note ?? '')).not.toMatch(/[А-Яа-яЁё]/);
      }
    } finally {
      setAppLocale('ru');
    }
  });

  it.each([
    { form: 'parallel-lines' as const, from: 'S', to: 'C', m: '1', n: '3', expected: 'S = \\dfrac{9\\sqrt{3}}{4}' },
    { form: 'parallel-plane' as const, from: 'C', to: 'S', m: '1', n: '3', expected: 'S = \\dfrac{3\\sqrt{21}}{4}' },
  ])('uses the actual reference share with $form and the authored orientation', ({ form, from, to, m, n, expected }) => {
    let scene = templateScene('pyramid', { n: '3', a: '6', h: '6', origin: 'vertex' });
    scene = addPoint(scene, { name: 'J', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'S' } }).scene;
    scene = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'ratio', a: from, b: to, m, n } }).scene;
    const refs = form === 'parallel-lines' ? ['J', 'B', 'Q', 'Q', 'A'] : ['J', 'B', 'Q', 'A'];
    const input = assembleSolveInput({ scene, taskKind: 'section', slots: { plane: { refs, form } } });
    const solution = solved(solveTraces('section', { ...input, method: 'traces' }, measureTraceSection, proveTraceVertices));
    expectHomotheticArea(solution, expected, 'S_{');
  });
});
