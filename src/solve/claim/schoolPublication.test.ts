import { angleLinesDirections } from '../rules/angleMetric';
import { application, candidate, fixtureAuthority, graphRule, ref, world } from './core.testSupport';
import { freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { buildRenderPlan } from './render';
import { replay } from './replay';
import { auditSemanticPublication, renderSemanticProof } from './semanticPublication';
import type { Claim } from './types';
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { vEq } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';
import { auditPublishedSolution } from './presentationFinalize';

afterEach(() => setAppLocale('ru'));

it.each(['ru', 'en'] as const)('publishes the structural cube perpendicularity argument without reading its own answer in %s', (locale) => {
  setAppLocale(locale);
  const task = findLibraryTask('cube-diagonals-perpendicular')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked perpendicularity argument');
  expect(result.diagnostics.proof.applications.some((application) => application.rule === 'angle.lines-directions')).toBe(true);
  expect(result.solution.answerTex).toContain('90');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  expect(result.solution.steps.every((step) => step.cues.length && step.note?.length)).toBe(true);
});

it.each(['orthogonal-directions', 'parallel-directions'] as const)(
  'derives a terminal angle from checked %s without a self-referential scalar leaf',
  (kind) => {
    const base = world();
    const relation: Claim =
      kind === 'orthogonal-directions' ? { kind, first: ['A', 'B'], second: ['A', 'C'] } : { kind, first: ['A', 'B'], second: ['B', 'A'] };
    const snapshot = freezeSnapshot({
      ...base,
      points: Object.fromEntries(Object.entries(base.points).map(([id, record]) => [id, { ...record, name: id }])),
      sources: { relation: { claim: relation, origin: { kind: 'template', clause: 'directions' } } },
    });
    const binding = { kind: 'angle.lines-directions' as const, first: relation.first, second: relation.second };
    const leaf = application(snapshot, { kind: 'source.admit', source: 'relation' }, [], [relation]);
    const checked = angleLinesDirections.check(snapshot, binding, [relation]);
    if (!checked) throw Error('Original direction theorem rejected the relation');
    const root = application(snapshot, binding, [ref(leaf)], checked.outputs);
    const graph = candidate([leaf, root]);
    const rules = [graphRule(leaf.binding, [], [relation]), angleLinesDirections];
    const replayed = replay(snapshot, graph.candidate, graph.store, rules, undefined, fixtureAuthority, { context: PILOT_PROOF_CONTEXT });
    if (!replayed.ok) throw Error(replayed.error);
    const plan = buildRenderPlan(snapshot, replayed.proof, rules);
    const { rendered } = renderSemanticProof(snapshot, replayed.proof, plan);
    expect(auditSemanticPublication(snapshot, replayed.proof, rendered, rendered.steps)?.gaps).toEqual([]);
    expect(rendered.steps.flatMap((step) => step.lines).join(' ')).toContain(kind === 'orthogonal-directions' ? '90' : '0');
  },
);

it.each(['ru', 'en'] as const)('explains the short-diagonal prism section by causal mathematical stages in %s', (locale) => {
  setAppLocale(locale);
  const task = findLibraryTask('school-prism6-short-diagonal-section')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked prism section');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  const diagnostics = result.diagnostics;
  const stageFor = (rule: string) => {
    const application = diagnostics.proof.applications.find((app) => app.rule === rule);
    if (!application) throw Error(`Missing checked stage theorem ${rule}`);
    const block = Object.entries(diagnostics.blocks).find(([, owners]) => owners.includes(application.id))?.[0];
    const at = result.solution.steps.findIndex((step) => step.id === block);
    if (at < 0) throw Error(`Missing displayed stage for ${rule}`);
    return at;
  };
  const contour = stageFor('section.boundary'),
    shape = stageFor('section.shape'),
    metric = stageFor('regular.side-altitude'),
    area = stageFor('section.area-rectangle');
  expect(contour).toBeLessThan(shape);
  // The figure's kind and its lengths may share a step; the boundary and the area stand alone.
  expect(shape).toBeLessThanOrEqual(metric);
  expect(metric).toBeLessThan(area);
  expect(result.solution.steps[contour].note).toContain('CC₁');
  expect(result.solution.steps[shape].note).toContain('AA₁ ⟂ AC');
  const points = diagnostics.proof.points;
  expect(
    result.solution.steps[shape].cues.some(
      (cue) =>
        cue.kind === 'angle' &&
        vEq(cue.at, points.A) &&
        ((vEq(cue.toward1, points.A1) && vEq(cue.toward2, points.C)) || (vEq(cue.toward1, points.C) && vEq(cue.toward2, points.A1))),
    ),
  ).toBe(true);
  expect(
    result.solution.steps[contour].cues.some(
      (cue) =>
        cue.kind === 'angle' &&
        vEq(cue.at, points.A) &&
        ((vEq(cue.toward1, points.A1) && vEq(cue.toward2, points.C)) || (vEq(cue.toward1, points.C) && vEq(cue.toward2, points.A1))),
    ),
  ).toBe(false);
  expect(result.solution.steps[shape].note).toMatch(locale === 'ru' ? /параллелограмм/ : /parallelogram/);
  expect(result.solution.steps[metric].note).toContain('√3');
  expect(result.solution.steps[metric].note).toMatch(locale === 'ru' ? /мал[а-я]+ диагональ/i : /Short diagonal/);
  expect(result.solution.answerTex.split('\\approx')[0].trim()).toBe('S = 12\\sqrt{3}');
});

it.each(['ru', 'en'] as const)(
  'publishes the cube three-midpoint section with checked regularity and six-triangle area in %s',
  (locale) => {
    setAppLocale(locale);
    let scene = templateScene('cube', { a: '4' });
    for (const [name, a, b] of [
      ['M', 'A', 'B'],
      ['N', 'B', 'C'],
      ['K', 'C', 'C1'],
    ])
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'midpoint', a, b } }).scene;
    const result = solve('section', {
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['M', 'N', 'K'] } }),
      method: 'synthetic',
    });
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked midpoint section');
    const diagnostics = result.diagnostics;
    expect(auditPublishedSolution(result.solution, diagnostics).gaps).toEqual([]);
    expect(result.solution.answerTex.split('\\approx')[0].trim()).toBe('S = 12\\sqrt{3}');
    const stageFor = (rule: string) => {
      const app = diagnostics.proof.applications.find((app) => app.rule === rule);
      if (!app) throw Error(`Missing checked theorem ${rule}`);
      const id = Object.entries(diagnostics.blocks).find(([, owners]) => owners.includes(app.id))?.[0];
      const stage = result.solution.steps.find((step) => step.id === id);
      if (!stage) throw Error(`Missing theorem stage ${rule}`);
      return { app, stage };
    };
    const chords = stageFor('section.cube-midpoint-chords');
    expect(chords.app.outputs.filter((claim) => claim.kind === 'equal-length')).toHaveLength(10);
    expect(chords.stage.lines).toHaveLength(2);
    expect(chords.stage.note).toMatch(locale === 'ru' ? /отражением в плоскости/ : /reflection in the plane/);
    expect(chords.stage.lines.every((line) => line.split('=').length === 6)).toBe(true);
    const regular = stageFor('section.kind-goal');
    expect(regular.stage.note).toContain('120°');
    expect(regular.stage.note).toMatch(locale === 'ru' ? /по трём сторонам/ : /SSS/);
    expect(stageFor('area.regular-hexagon').stage.note).toMatch(locale === 'ru' ? /шесть равносторонних/ : /six equilateral/);
    for (const { stage } of [chords, regular, stageFor('area.regular-hexagon')]) {
      expect(stage.note!.length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect(stage.note).not.toMatch(/[А-Яа-яЁё]/);
    }
  },
  30_000,
);

it.each(['ru', 'en'] as const)('writes the three Pythagorean sides of a box triangle section in one step in %s', (locale) => {
  setAppLocale(locale);
  const task = findLibraryTask('school-box-triangular-section')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked box section');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
  expect(result.solution.steps[0].lines.join(' ')).toMatch(/\\cap .+=\\triangle/u);
  // The boundary, the sides and the area of the section: the sides share one step.
  expect(result.solution.steps).toHaveLength(3);
  for (const step of result.solution.steps) expect(step.note!.length).toBeLessThanOrEqual(340);
});

it.each(['ru', 'en'] as const)('explains the area ratio of a polygonal midsection from its common center in %s', (locale) => {
  setAppLocale(locale);
  const task = findLibraryTask('school-pyramid4-parallel-midsection')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked midsection');
  const note = result.solution.steps.at(-1)?.note;
  expect(note).toContain(locale === 'ru' ? 'Гомотетия с центром S и коэффициентом 1/2' : 'dilation about S with factor 1/2');
  expect(result.solution.answerTex).toBe('S = 9');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
});
