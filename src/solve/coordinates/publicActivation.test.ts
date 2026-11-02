import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serialize } from 'node:v8';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import katex from 'katex';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { displayName } from '../../math/format';
import { parseExact } from '../../math/parse';
import { radAdd, radFromInt, radMul, radSquare, type Rad } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { stableKey } from '../claim/identity';
import { inspectCoordinateProofDiagnostics, serializeCoordinateProofDiagnostics } from '../bench/coordinateProofDiagnostics';
import * as legacy from '../coordinate';
import * as lettering from '../cueLabels';
import * as dimensions from '../dimensions';
import * as questions from '../question';
import * as views from '../stepViews';
import { solve } from '../solvers';
import type { CoordinateProofDiagnostics, Solution, SolveInput, SolveOutcome } from '../types';
import { solveCoordinateSection } from './sections';
import * as admission from './sources';
import * as planner from './plan';
import * as replay from './replay';
import { COORDINATE_SECTION_ACTIVATION_ENABLED } from './publicAdapter';
import { coordinateScalarKey } from './presentationScalars';
import { coordinatePhysicalRows, coordinateScalarNames } from './templates';
import type { CheckedCoordinateProof } from './types';
import { copyPublicAnswer } from '../bench/answerDefinitions';

// Optional acceptance artifacts live outside the repository. Normal regression tests need no cache.
const sourceCache = process.env.COORDINATE_PUBLIC_SOURCE_CACHE;
const certificates: Record<string, CheckedCoordinateProof> = sourceCache
  ? JSON.parse(readFileSync(sourceCache, 'utf8'), (_key, value) =>
      value && Object.keys(value).length === 1 && typeof value.bigint === 'string' ? BigInt(value.bigint) : value,
    ).certificates
  : {};
const outcomes: { id: string; input: SolveInput; outcome: SolveOutcome }[] = [];
const report: object[] = [];
afterAll(() => {
  const directory = process.env.COORDINATE_PUBLIC_ACCEPTANCE_DIR;
  if (!directory) return;
  mkdirSync(directory, { recursive: true });
  // Replayable exact runtime cache is separate from the compact, JSON-safe public evidence.
  writeFileSync(join(directory, 'outcomes.bin'), serialize(outcomes));
  writeFileSync(join(directory, 'report.json'), JSON.stringify({ schema: 1, report }, null, 2));
});
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

const small: {
  id: string;
  template: string;
  params: Record<string, string>;
  refs: string[];
  cost: number;
  blocks: number;
  squared: string;
  exact: string;
  answer: string;
}[] = [
  {
    id: 'school-box-diagonal-section',
    template: 'box',
    params: { a: '3', b: '4', c: '12' },
    refs: ['A', 'C', 'A1'],
    cost: 57,
    blocks: 8,
    squared: '3600',
    exact: '60',
    answer: 'S = 60',
  },
  {
    id: 'cube-section-triangle',
    template: 'cube',
    params: { a: '4' },
    refs: ['B', 'D', 'A1'],
    cost: 53,
    blocks: 7,
    squared: '192',
    exact: '8*sqrt(3)',
    answer: 'S = 8\\sqrt{3} \\approx 13,8564',
  },
  {
    id: 'school-box-triangular-section',
    template: 'box',
    params: { a: '3', b: '4', c: '12' },
    refs: ['B', 'D', 'A1'],
    cost: 53,
    blocks: 7,
    squared: '936',
    exact: '6*sqrt(26)',
    answer: 'S = 6\\sqrt{26} \\approx 30,5941',
  },
  {
    id: 'supplement1-cube-abc1d1',
    template: 'cube',
    params: { a: '4' },
    refs: ['A', 'B', 'C1'],
    cost: 57,
    blocks: 8,
    squared: '512',
    exact: '16*sqrt(2)',
    answer: 'S = 16\\sqrt{2} \\approx 22,6274',
  },
  {
    id: 'supplement1-box-adc1b1',
    template: 'box',
    params: { a: '4', b: '3', c: '6' },
    refs: ['A', 'D', 'C1'],
    cost: 57,
    blocks: 8,
    squared: '468',
    exact: '6*sqrt(13)',
    answer: 'S = 6\\sqrt{13} \\approx 21,6333',
  },
  {
    id: 'renamed-radical-box',
    template: 'box',
    params: { a: '2/3', b: 'sqrt(2)', c: '3/2' },
    refs: ['A', 'C', 'A1'],
    cost: 57,
    blocks: 8,
    squared: '11/2',
    exact: 'sqrt(22)/2',
    answer: 'S = \\dfrac{\\sqrt{22}}{2} \\approx 2,3452',
  },
];

function independentRows(lines: readonly string[]) {
  return lines.reduce((total, line) => {
    const environments = [...line.matchAll(/\\begin\{(vmatrix|aligned)\}([\s\S]*?)\\end\{\1\}/g)];
    return total + (environments.length ? environments.reduce((rows, match) => rows + 1 + [...match[2].matchAll(/\\\\/g)].length, 0) : 1);
  }, 0);
}

function checkAliases(diagnostics: CoordinateProofDiagnostics, solution: Solution) {
  const { proof, presentation, blocks } = diagnostics;
  const names = coordinateScalarNames(
    presentation,
    Object.values(proof.source.points).map((point) => point.name),
  );
  const definitionBlock = new Map<string, number>();
  for (const [index, step] of solution.steps.entries()) {
    for (const node of blocks[step.id] ?? [])
      for (const symbol of presentation.metadata.get(node)!.symbolDefinitions) definitionBlock.set(symbol, index);
  }
  for (const [symbol, name] of names) {
    const at = definitionBlock.get(symbol);
    expect(at, symbol).toBeDefined();
    expect(
      solution.steps[at!].lines.some((line) => line.includes(`${name.tex}=`)),
      name.tex,
    ).toBe(true);
    for (const [index, step] of solution.steps.entries()) {
      if (step.lines.some((line) => line.includes(name.tex))) expect(index, name.tex).toBeGreaterThanOrEqual(at!);
      expect([step.defines, ...(step.definedPoints ?? [])]).not.toContain(name.plain);
    }
    if (solution.answerTex.includes(name.tex)) expect(at!).toBeLessThan(solution.steps.length);
  }
  const root = proof.candidate.root.app;
  const slot = { owner: root, kind: proof.value.exact === null ? 'area.squared' : 'root.exact' } as const;
  const alias = presentation.aliases.get(coordinateScalarKey(slot));
  if (alias) {
    expect(solution.answerTex).toContain(names.get(alias.symbol)!.tex);
    expect(presentation.scalars.get(coordinateScalarKey(slot))!.value).toEqual(proof.value.exact ?? proof.value.squared);
    expect(presentation.completion.has(root)).toBe(true);
  }
}

function accepted(id: string, input: SolveInput, squared: Rad, cost: number) {
  const prepare = vi.spyOn(admission, 'prepareCoordinate'),
    plan = vi.spyOn(planner, 'planCoordinate'),
    checked = vi.spyOn(replay, 'replayCoordinateCandidates');
  const view = vi.spyOn(views, 'withStepViews'),
    question = vi.spyOn(questions, 'solutionQuestion');
  const scale = vi.spyOn(dimensions, 'applyMeasureScale'),
    letter = vi.spyOn(lettering, 'letterBuiltPoints');
  const old = vi.spyOn(legacy, 'solveCoordinate').mockImplementation(() => {
    throw Error('Unexpected legacy coordinate solve');
  });
  expect(COORDINATE_SECTION_ACTIVATION_ENABLED).toBe(true);
  const outcome = solve('section', input);
  outcomes.push({ id, input, outcome });
  expect(outcome.ok, id).toBe(true);
  if (!outcome.ok || outcome.diagnostics?.kind !== 'coordinate-proof') throw Error(outcome.ok ? 'Missing native evidence' : outcome.error);
  const { solution, diagnostics } = outcome;
  const { proof, presentation } = diagnostics;
  for (const spy of [prepare, plan, view, question]) expect(spy, id).toHaveBeenCalledTimes(1);
  // The request budget reserves every retained candidate for one fresh batch replay.
  expect(checked).toHaveBeenCalledTimes(1);
  expect(scale).toHaveBeenCalledTimes(1);
  expect(scale.mock.calls[0][2]).toEqual(input.scale ?? PLAIN_SCALE);
  for (const spy of [old, letter]) expect(spy).not.toHaveBeenCalled();
  expect(solution.method).toBe('coordinate');
  expect(proof.cost).toBe(cost);
  expect(proof.candidate.root.kind).toBe('area');
  const root = proof.applications.find((app) => app.id === proof.candidate.root.app)!.output;
  expect(root.kind).toBe('area');
  if (root.kind !== 'area') throw Error('Wrong typed root');
  expect(root.squared).toEqual(squared);
  expect(proof.value.squared).toEqual(squared);
  expect(solution.cues.some((cue) => cue.kind === 'plane')).toBe(true);
  expect(solution.cues.some((cue) => cue.kind === 'polygon' && cue.color === 'result' && cue.filled)).toBe(true);
  expect(solution.steps.some((step) => step.view?.trueShape)).toBe(true);
  for (const point of input.slots.plane) expect(solution.question).toContain(displayName(point.name));
  for (const [point, value] of Object.entries(proof.source.points))
    expect(value.name).toBe(input.scene!.points.find((p) => p.id === point)!.name);
  const symbolic = input.scale?.kind === 'symbol';
  expect(solution.steps.filter((step) => step.id === 'scale-normalization')).toHaveLength(symbolic ? 1 : 0);
  expect(solution.steps.filter((step) => step.id === 'scale-restore')).toHaveLength(symbolic ? 1 : 0);
  for (const step of solution.steps) {
    expect(independentRows(step.lines)).toBe(coordinatePhysicalRows(step.lines));
    expect(independentRows(step.lines), step.id).toBeLessThanOrEqual(9);
    expect(step.note?.length, step.id).toBeGreaterThan(0);
    expect(step.note!.length, step.id).toBeLessThanOrEqual(340);
    expect(step.cues.length, step.id).toBeGreaterThan(0);
    if (appLocale() === 'en') expect(step.note! + step.title).not.toMatch(/[А-Яа-яЁё]/);
    for (const line of step.lines) katex.renderToString(line, { throwOnError: true, strict: 'error' });
  }
  katex.renderToString(solution.answerTex, { throwOnError: true, strict: 'error' });
  checkAliases(diagnostics, solution);
  // Numeric definitions are bound to the public answer that carries them, as the corpus and scorer do.
  const data = serializeCoordinateProofDiagnostics(diagnostics, solution.steps, 'coordinate', solution);
  const json = JSON.stringify(data);
  expect(json).not.toContain('originalScene');
  expect(json).not.toContain(proof.source.fingerprint);
  const inspected = inspectCoordinateProofDiagnostics(JSON.parse(json), solution.steps, 'coordinate', copyPublicAnswer(solution));
  expect(inspected.structuralIssues, id).toEqual([]);
  expect(inspected).toMatchObject({ status: 'measured', cost, scaleWrapperCount: symbolic ? 2 : 0 });
  expect(inspected.presentationNodeCount).toBe(presentation.nodes.length);
  const memo = solve('section', { ...input });
  expect(memo).toEqual(outcome);
  if (!memo.ok) throw Error(memo.error);
  expect(memo.diagnostics).toBe(diagnostics);
  for (const spy of [prepare, plan, view, question]) expect(spy).toHaveBeenCalledTimes(1);
  expect(checked).toHaveBeenCalledTimes(1);
  expect(scale).toHaveBeenCalledTimes(2);
  expect(scale.mock.calls[1][2]).toEqual(input.scale ?? PLAIN_SCALE);
  const cached = certificates[id];
  if (cached) {
    expect(proof.source).toEqual(cached.source);

    expect(proof.value).toEqual(cached.value);
    expect(proof.cost).toBeLessThanOrEqual(
      cached.cost + 2 * cached.applications.filter((app) => app.binding.kind === 'area.fan-cross').length,
    );
  }
  report.push({
    id,
    locale: appLocale(),
    sourceCacheMatched: !!cached,
    cost,
    root: proof.candidate.root,
    exactIdentity: stableKey(proof.value),
    typedRootIdentity: stableKey(root),
    assessment: inspected,
    rows: solution.steps.map((step) => independentRows(step.lines)),
    notes: solution.steps.map((step) => step.note!.length),
    viewSteps: solution.steps.filter((step) => step.view).map((step) => step.id),
    answer: solution.answerTex,
    mathematicalRuns: 1,
    memoReused: true,
    diagnostics: data,
    steps: solution.steps.map(({ id, title, lines, note, defines, definedPoints, dependsOn }) => ({
      id,
      title,
      lines,
      note,
      defines,
      definedPoints,
      dependsOn,
    })),
  });
  return { solution, diagnostics };
}

describe('active C2 public coordinate sections with retained C1 controls', () => {
  it.each(small)('preserves the cached exact result and public proof for $id', (test) => {
    setAppLocale('ru');
    const cached = certificates[test.id];
    const scene = cached ? structuredClone(cached.source.originalScene) : templateScene(test.template, test.params);
    if (!cached && test.id === 'renamed-radical-box')
      scene.points = scene.points.map((point) => ({ ...point, name: `Teacher ${point.name}` }));
    const input = { ...assembleSolveInput({ scene, slots: { plane: test.refs }, taskKind: 'section' }), method: 'coordinate' as const };
    const result = accepted(test.id, input, parseExact(test.squared), test.cost === 57 ? 55 : test.cost + 2);
    expect(result.solution.answerTex).toBe(test.answer);
    expect(result.solution.steps.length).toBeLessThanOrEqual(test.blocks);
    const c1 = solveCoordinateSection(input);
    expect(c1.status).toBe('proved');
    if (c1.status !== 'proved') throw Error('Retained C1 control failed');
    expect(c1.cost).toBe(test.cost);
    expect(c1.solution.steps).toHaveLength(test.blocks);
    if (cached) expect(c1.proof.candidate).toEqual(cached.candidate);
    expect(result.diagnostics.proof.value.exact).toEqual(parseExact(test.exact));
  });

  it.each([
    { id: 'three-term-symbolic-context', a: '1+sqrt(2)+sqrt(3)', scale: SYMBOL_SCALE, face: false, locale: 'ru' as const, context: true },
    {
      id: 'twelve-term-unit',
      a: '1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)+sqrt(13)+sqrt(17)+sqrt(19)+sqrt(23)+sqrt(29)+sqrt(31)',
      scale: unitScale('cm'),
      face: false,
      locale: 'en' as const,
      context: false,
    },
    { id: 'exact-area-alias', a: '1+sqrt(2)', scale: SYMBOL_SCALE, face: true, locale: 'ru' as const, context: false },
  ])('finishes the exact scalar presentation once for $id', (test) => {
    setAppLocale(test.locale);
    const scene = templateScene('box', { a: test.a, b: '2', c: '3' });
    if (test.context) scene.points = scene.points.map((point) => ({ ...point, name: `Vertex${point.name}` }));
    const input: SolveInput = {
      ...assembleSolveInput({ scene, slots: { plane: test.face ? ['A', 'B', 'C'] : ['A', 'C', 'A1'] }, taskKind: 'section' }),
      method: 'coordinate',
      scale: test.scale,
      ...(test.context
        ? {
            bodies: [
              {
                id: 'sphere',
                label: 'Teacher sphere',
                geometry: { kind: 'sphere' as const, center: v3int(0, 0, 0), radiusSq: radFromInt(1) },
              },
            ],
          }
        : {}),
    };
    const a = parseExact(test.a);
    const squared = test.face ? radSquare(radMul(radFromInt(2), a)) : radMul(radFromInt(9), radAdd(radSquare(a), radFromInt(4)));
    const result = accepted(test.id, input, squared, 55);
    expect(result.diagnostics.presentation.counts.scalarNodes).toBeGreaterThan(0);
    expect(result.solution.answerTex).toContain(test.face ? '\\sigma_' : '\\sqrt{Q_');
    expect(result.solution.answerTex).toContain(test.scale.kind === 'symbol' ? 'a^{2}' : '\\text{cm}^{2}');
    const lines = result.solution.steps.flatMap((step) => step.lines).join(' ');
    expect(lines).toContain(test.scale.kind === 'symbol' ? 'f(X,Y,Z)' : 'f(x,y,z)');
    if (test.context) expect(result.solution.cues.some((cue) => cue.kind === 'circle' && cue.color === 'aux')).toBe(true);
    if (test.face) expect(result.diagnostics.proof.value.exact).toEqual(radMul(radFromInt(2), a));
    else expect(result.diagnostics.proof.value.exact).toBeNull();
  });
});
