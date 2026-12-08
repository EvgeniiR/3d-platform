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
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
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
  const applications = diagnostics.proof.applications;
  const stageOf = (application: (typeof applications)[number]) => {
    const block = Object.entries(diagnostics.blocks).find(([, owners]) => owners.includes(application.id))?.[0];
    const at = result.solution.steps.findIndex((step) => step.id === block);
    if (at < 0) throw Error(`Missing displayed stage for ${application.rule}`);
    return at;
  };
  const stageFor = (rule: string) => {
    const application = applications.find((app) => app.rule === rule);
    if (!application) throw Error(`Missing checked stage theorem ${rule}`);
    return stageOf(application);
  };
  const rectangle = applications.find((app) => app.rule === 'section.area-rectangle');
  const diagonal = rectangle?.premises
    .map(({ app, output }) => ({ producer: applications.find(({ id }) => id === app)!, output }))
    .find(({ producer, output }) => {
      const claim = producer.outputs[output];
      return (
        claim.kind === 'length-sq' &&
        [
          ['A', 'C'],
          ['A1', 'C1'],
        ].some((ends) => ends.every((id) => claim.segment.includes(id)))
      );
    });
  if (!diagonal) throw Error('The checked area does not read a short diagonal of the section');
  const contour = stageFor('section.boundary'),
    shape = stageFor('section.shape'),
    metric = stageOf(diagonal.producer),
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
  expect(result.solution.steps[metric].note).toMatch(locale === 'ru' ? /мал[а-я]+ диагональ/i : /short diagonal/i);
  if (diagonal.producer.binding.kind === 'regular.hexagon-short-chords' && diagonal.output === 0)
    expect(result.solution.steps[metric].note).not.toMatch(locale === 'ru' ? /поворот/i : /rotation/i);
  expect(result.solution.answerTex.split('\\approx')[0].trim()).toBe('S = 12\\sqrt{3}');
});

it.each(['ru', 'en'] as const)(
  'publishes the cube three-midpoint section with checked regularity and six-triangle area in %s',
  (locale) => {
    setAppLocale(locale);
    let scene = templateScene('cube', { a: locale === 'ru' ? '4' : '6' });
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
    expect(result.solution.answerTex.split('\\approx')[0].trim()).toBe(locale === 'ru' ? 'S = 12\\sqrt{3}' : 'S = 27\\sqrt{3}');
    const stageFor = (rule: string) => {
      const app = diagnostics.proof.applications.find((app) => app.rule === rule);
      if (!app) throw Error(`Missing checked theorem ${rule}`);
      const id = Object.entries(diagnostics.blocks).find(([, owners]) => owners.includes(app.id))?.[0];
      const stage = result.solution.steps.find((step) => step.id === id);
      if (!stage) throw Error(`Missing theorem stage ${rule}`);
      return { app, stage };
    };
    const reflected = diagnostics.proof.applications.filter(({ binding }) => binding.kind === 'section.parallelogram-bimedian');
    expect(reflected).toHaveLength(3);
    for (const app of reflected) {
      const id = Object.entries(diagnostics.blocks).find(([, owners]) => owners.includes(app.id))?.[0];
      const stage = result.solution.steps.find((step) => step.id === id);
      if (!stage) throw Error('Missing opposite midpoint stage');
      if (app.binding.kind !== 'section.parallelogram-bimedian') throw Error('Missing opposite midpoint witness');
      const { first, second } = app.binding;
      const a = diagnostics.proof.points[first];
      const b = diagnostics.proof.points[second];
      expect(
        stage.cues.some(
          (cue) => cue.kind === 'segment' && !!cue.label && ((vEq(cue.from, a) && vEq(cue.to, b)) || (vEq(cue.from, b) && vEq(cue.to, a))),
        ),
      ).toBe(true);
    }
    const chords = stageFor('section.cube-midpoint-chords');
    expect(chords.app.outputs.filter((claim) => claim.kind === 'equal-length')).toHaveLength(10);
    expect(chords.stage.lines).toHaveLength(2);
    expect(chords.stage.note).toMatch(locale === 'ru' ? /равноудалены от центра куба/ : /equidistant from the center of the cube/);
    expect(chords.stage.lines[0].split('=')).toHaveLength(6);
    expect(chords.stage.lines[1]).toContain('60^\\circ');
    const regular = stageFor('section.kind-goal');
    expect(regular.stage.id).toBe(chords.stage.id);
    expect(regular.stage.note).toContain('120°');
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

it.each(['ru', 'en'] as const)('shows the supporting traces of a cube triangle section in %s', (locale) => {
  setAppLocale(locale);
  const task = findLibraryTask('cube-section-triangle')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked cube section');
  const step = result.solution.steps[0];
  expect(step.note).toContain(locale === 'ru' ? 'полные следы' : 'complete traces');
  expect(step.note).toContain(locale === 'ru' ? 'границу выпуклого сечения' : 'boundary of the convex section');
  expect(step.cues.filter((cue) => cue.kind === 'segment').map(({ label }) => label)).toEqual(expect.arrayContaining(['A₁B', 'BD', 'DA₁']));
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
});

it('draws both nonparallel lines when a trace meets the extension of a cube edge', () => {
  const loaded = loadLibraryTask(findLibraryTask('supplement1-cube-parallel-bc1')!);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  const variant = {
    ...scene,
    points: scene.points.map((point) =>
      point.name === 'M' && point.def.kind === 'midpoint'
        ? { ...point, def: { kind: 'ratio' as const, a: point.def.a, b: point.def.b, m: '2', n: '3' } }
        : point,
    ),
  };
  const input = assembleSolveInput({ scene: variant, slots, taskKind: 'section' });
  const result = solve('section', { ...input, method: 'traces' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked trace proof');
  const { proof, blocks } = result.diagnostics;
  const direction = proof.applications.find(({ binding }) => binding.kind === 'section.parallelogram-trace-direction');
  const relation = direction?.outputs.find((claim) => claim.kind === 'not-parallel-directions');
  if (!direction || !relation) throw Error('Missing checked nonparallel directions');
  const block = Object.entries(blocks).find(([, owners]) => owners.includes(direction.id))?.[0];
  const step = result.solution.steps.find(({ id }) => id === block);
  if (!step) throw Error('Missing trace direction stage');
  for (const [a, b] of [relation.first, relation.second]) {
    const from = proof.points[a];
    const to = proof.points[b];
    expect(
      step.cues.some(
        (cue) =>
          cue.kind === 'segment' && cue.label && ((vEq(cue.from, from) && vEq(cue.to, to)) || (vEq(cue.from, to) && vEq(cue.to, from))),
      ),
    ).toBe(true);
  }
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
});

it.each(['ru', 'en'] as const)('shows the shared translation of the triangular prism bases in %s', (locale) => {
  setAppLocale(locale);
  const task = findLibraryTask('supplement1-box-polyhedron-kind-triangular-prism')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Missing checked prism proof');
  const { proof } = result.diagnostics;
  const body = proof.applications.find(({ binding }) => binding.kind === 'body.prism');
  if (body?.binding.kind !== 'body.prism') throw Error('Missing checked prism translation');
  const step = result.solution.steps.find(
    ({ id }) => result.diagnostics?.kind === 'semantic-proof' && result.diagnostics.blocks[id].includes(body.id),
  )!;
  expect(step.note).toContain(locale === 'ru' ? 'перенос на вектор' : 'translation by');
  expect(step.lines).toContain('DD_{1}\\perp (DBA)');
  const { base, top } = body.binding;
  for (const [at, vertex] of base.entries()) {
    const from = proof.points[vertex],
      to = proof.points[top[at]];
    expect(step.cues).toContainEqual(expect.objectContaining({ kind: 'segment', from, to }));
  }
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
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

it.each([
  ['supplement1-cube-kind-abc1', 'прямоугольник'],
  ['supplement1-pyramid-kind-kl-parallel-sc', 'трапеция'],
  ['supplement1-cube-kind-klc1', 'пятиугольник'],
] as const)('classifies the named section contour in one row for %s', (id, kind) => {
  setAppLocale('ru');
  const task = findLibraryTask(id)!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked section classification');
  const { proof, blocks } = result.diagnostics;
  const contour = result.solution.steps.flatMap(({ lines }) => lines).find((line) => line.startsWith('\\text{многогранник}\\cap '));
  const name = contour?.split('=').at(-1);
  if (!name) throw Error('Expected a named section contour');
  const classification = result.solution.steps.find(({ id }) => blocks[id].includes(proof.root.app));
  const label = `\\text{ — ${kind}}`;
  expect(classification?.lines.filter((line) => line.endsWith(label))).toEqual([`${name}${label}`]);
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
});

it('states the exact section area once when the same block already computed it', () => {
  const task = findLibraryTask('school-pyramid12-axial-section')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked section area');
  const rows = result.solution.steps.at(-1)?.lines.filter((line) => line.startsWith('S_{') && line.endsWith('=3\\sqrt{2}+3\\sqrt{6}'));
  expect(rows).toHaveLength(1);
  expect(rows?.[0]).toContain('\\cdot');
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
});

it('keeps the corresponding homothetic vertices in the named section order', () => {
  setAppLocale('ru');
  const task = findLibraryTask('supplement1-pyramid-mn-parallel-sa')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked homothetic section');
  const area = result.solution.steps.at(-1);
  expect(area?.note).toContain('переводит треугольник BAS в NP₁M');
  expect(area?.lines[0]).toMatch(/^S_\{NP_\{1\}M\}=S_\{BAS\}/);
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
});

it('uses the same corresponding polygons from construction through the area of a common-base section', () => {
  setAppLocale('ru');
  const task = findLibraryTask('school-pyramid6-parallel-section')!;
  const result = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked common-base homothety');
  const [construction, base, area] = result.solution.steps;
  const section = 'NMP_{1}P_{2}P_{3}K';
  expect(result.solution.steps).toHaveLength(3);
  expect(construction.note).toContain('переводит BAFEDC в NMP₁P₂P₃K');
  expect(construction.lines.at(-1)).toContain(`=${section}`);
  expect(base.title).toContain('BAFEDC');
  expect(base.lines[0]).toMatch(/^S_\{BAFEDC\}=/);
  expect(area.note).toContain('переводит BAFEDC в NMP₁P₂P₃K');
  expect(area.lines[0]).toContain(`S_{${section}}=S_{BAFEDC}\\cdot `);
  expect(auditPublishedSolution(result.solution, result.diagnostics).gaps).toEqual([]);
});
