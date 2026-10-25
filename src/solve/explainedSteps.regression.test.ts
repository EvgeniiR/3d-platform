import { yieldSweep } from '../test/sweep';
import { stepDefinedLabels } from './solutionLabels';
/**
 * Every step of every advertised solution says, in words, what it is doing.
 *
 * In the walkthrough the step counter is the class's only navigation: a step is a
 * screen of formulas and one sentence under them. A step without that sentence is bare
 * arithmetic — the teacher has to supply the reason from memory while the class watches
 * coordinates appear. The school generators have always written one; the coordinate
 * solvers used to leave it out wherever the formula "looked obvious", which is exactly
 * where a class stops following. The property is checked over the whole task book so
 * that a new solver branch cannot quietly reintroduce a silent step.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { type V3, vEq } from '../math/vec3';
import { crossSection, planeFromPoints } from '../geometry/section';
import { loadLibraryTask, type LibraryTask } from '../tasks/library';
import { libraryInput, sampledBook, supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';
import { answerKey, NOTE_BUDGET, type Solution, type SolutionMethod } from './types';

/** The default tier reads the first task of every (kind, figure) cell of the book; `DEEP=1` reads all of it. */
const BOOK = sampledBook();
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { sweepSize } from '../test/deep.testSupport';

function solution(task: LibraryTask, method: SolutionMethod) {
  const result = solve(task.kind, { ...libraryInput(task).input, method });
  expect(result.ok, `${task.id}/${method}: ${result.ok ? '' : result.error}`).toBe(true);
  if (!result.ok) throw new Error(result.error);
  return result.solution;
}

let explainedSteps = 0;
afterAll(() => expect(explainedSteps).toBeGreaterThan(sweepSize(150, 500)));
it.each(BOOK.map((task) => [task.id, task] as const))('%s explains every advertised step in words', (_id, task) => {
  for (const method of supportedLibraryMethods(task))
    for (const step of solution(task, method).steps) {
      explainedSteps += 1;
      expect((step.note ?? '').trim(), `${task.id}/${method}: ${step.title}`).not.toBe('');
    }
});
/**
 * An explanation is about the mathematics, not about the solver.
 *
 * A branch the solver took is at most a subordinate clause — «уравнение не выписываем, у
 * этой нормали нет целых координат» — and never the whole of what a step says. A note
 * that only reports a branch leaves the class with the formulas and no reason for them,
 * which is the same defect as no note at all, dressed as one.
 */
it('never reduces a step explanation to the branch the solver chose', () => {
  const branchOnly: string[] = [];
  for (const task of BOOK) {
    for (const method of supportedLibraryMethods(task)) {
      for (const step of solution(task, method).steps) {
        const note = (step.note ?? '').trim();
        // One sentence, and that sentence is about the form of the numbers rather than
        // about the geometry: nothing here tells the class why the step is true.
        const sentences = note.split(/(?<=[.!?])\s+/).filter((part) => part.length > 0);
        const aboutTheBranch = /иррационал|не выражается|удобнее считать|оставляем с корнями/i.test(note);
        if (sentences.length < 2 && aboutTheBranch) branchOnly.push(`${task.id}/${method}: ${step.title} — ${note}`);
      }
    }
  }
  expect(branchOnly).toEqual([]);
});

/**
 * A measured polygon shows its arithmetic, not only its symbol and its answer.
 *
 * «S = ½|Σ …| = 12√3» is a correct sentence and a closed box: the class is shown the
 * definition and the result with nothing in between to follow. Every step that ends at an
 * area therefore has to carry the intermediate numbers as well — the summands, the
 * vector, its length — which is what makes the count of lines the test's subject.
 */
it('derives every polygon area the coordinate method prints instead of stating it', () => {
  const bare: string[] = [];
  let measured = 0;
  for (const task of BOOK) {
    if (!(task.methods ?? ['coordinate']).includes('coordinate')) continue;
    for (const step of solution(task, 'coordinate').steps) {
      if (!/Площадь сечения|Площади граней/.test(step.title)) continue;
      measured += 1;
      // A coordinate area is half a norm, so its arithmetic is squared coordinates under
      // a root; a round section substitutes its radius into πR² or its axial dimensions
      // into a rectangle/triangle product. The arithmetic must include actual numbers.
      const derived = step.lines.some(
        (line) => /\^\{?2/.test(line) || /\\pi\\cdot/.test(line) || /^S(?:_\{\\alpha\})?=[^=]*\d[^=]*\\cdot[^=]*\d[^=]*=/.test(line),
      );
      if (!derived) bare.push(`${task.id}: ${step.title} — ${step.lines.join(' | ')}`);
    }
  }
  expect(bare).toEqual([]);
  expect(measured).toBeGreaterThan(sweepSize(3, 10));
});

/**
 * No explanation outgrows the column it is read in.
 *
 * The bound lives beside `SolutionStep.note`; what it caught here was a note that had
 * grown by accretion — a missing geometric reason added in front of the bookkeeping it
 * replaced, leaving five sentences where three of them were the step's own formulas said
 * again in words. At 535 characters that is a screen of prose over one formula on a
 * phone. The property is over the whole task book because the sentences are generated:
 * every plane normal in every coordinate solution shares one of them.
 */
it('keeps every step explanation inside the reading budget of the explanation column', () => {
  const long: string[] = [];
  for (const task of BOOK) {
    for (const method of supportedLibraryMethods(task)) {
      for (const step of solution(task, method).steps) {
        const note = step.note ?? '';
        if (note.length > NOTE_BUDGET) long.push(`${task.id}/${method}: ${step.title} — ${note.length} characters`);
      }
    }
  }
  expect(long).toEqual([]);
});

const LINEAR_ANGLE = 'Линейный угол двугранного угла';

/** Native authored carriers, with edge/plane order reversed, exercise the active public angle families. */
describe('the linear angle of a dihedral angle', () => {
  const found: Solution[] = [];
  const withLinearAngle = new Set<Solution>();
  beforeAll(async () => {
    for (const task of BOOK.filter((task) => task.kind === 'angle-planes' || task.kind === 'dihedral-edge')) {
      if (!supportedLibraryMethods(task).includes('synthetic')) continue;
      const input = libraryInput(task).input;
      for (const reverse of [false, true]) {
        await yieldSweep();
        const slots = Object.fromEntries(
          Object.entries(input.slots).map(([key, points]) => [key, reverse ? [...points].reverse() : points]),
        );
        const result = solve(task.kind, { ...input, slots, method: 'synthetic' });
        expect(result.ok, result.ok ? task.id : `${task.id}: ${result.error}`).toBe(true);
        if (!result.ok) throw new Error(result.error);
        // Supplementary-angle policy belongs to every public plane/dihedral conclusion,
        // including typed proofs whose linear-angle calculation shares a paragraph.
        found.push(result.solution);
        if (
          result.diagnostics?.kind === 'semantic-proof' &&
          result.diagnostics.proof.applications.some(
            (app) => app.rule === 'angle.linear-dihedral' || app.rule === 'angle.dihedral-realization',
          )
        )
          withLinearAngle.add(result.solution);
      }
    }
  }, 120_000);

  it('mentions carrying a perpendicular across only in the solutions that carry one', () => {
    const wrong: string[] = [];
    let linearAngleSteps = 0;
    for (const solved of found) {
      const step = solved.steps.find((candidate) => candidate.title === LINEAR_ANGLE);
      if (!step) continue;
      linearAngleSteps++;
      const carried = step.lines.some((line) => line.startsWith('\\overrightarrow'));
      if (/перенес/i.test(step.note ?? '') !== carried) {
        wrong.push(`${solved.question}: ${carried ? 'carries one, and does not say so' : 'says it carries one'}`);
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(linearAngleSteps).toBeGreaterThan(0);
  }, 120000);

  /**
   * The non-obtuse choice belongs to the angle between planes. A dihedral angle at an
   * edge is measured between the half-planes it was given and keeps its own linear angle,
   * obtuse included; telling the class to take the supplementary one stands directly
   * above an obtuse answer.
   */
  it('offers the supplementary angle only where the angle between planes is asked for', () => {
    const wrong: string[] = [];
    for (const solved of found) {
      // The choice of the smaller adjacent angle is the step that closes an angle between planes, after the linear angle.
      const offered = solved.steps.some((step) => /не больший из двух смежных/.test(step.note ?? ''));
      const betweenPlanes = /плоскостями/.test(solved.question);
      if ((offered && !betweenPlanes) || (betweenPlanes && withLinearAngle.has(solved) && !offered)) wrong.push(solved.question);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(found.some((solved) => /плоскостями/.test(solved.question))).toBe(true);
    expect(found.some((solved) => !/плоскостями/.test(solved.question))).toBe(true);
  }, 120000);
});

/** Retiring the legacy school engine leaves exact coordinate measurements available. */
describe('a regular octahedron under the activated school framework', () => {
  const scene = templateScene('octahedron', { a: '4' });
  const input = assembleSolveInput({ scene, slots: {} });
  it.each(['solid-surface-area', 'solid-volume'] as const)('proves %s geometrically and agrees with its coordinate proof', (kind) => {
    const school = solve(kind, { ...input, method: 'synthetic' });
    const coordinate = solve(kind, { ...input, method: 'coordinate' });
    expect(school.ok, school.ok ? '' : school.error).toBe(true);
    expect(coordinate.ok).toBe(true);
    if (school.ok && coordinate.ok) {
      expect(school.solution.steps.length).toBeGreaterThan(0);
      expect(coordinate.solution.steps.length).toBeGreaterThan(0);
      expect(answerKey(school.solution)).toBe(answerKey(coordinate.solution));
      if (kind === 'solid-surface-area') expect(coordinate.solution.answerTex).toBe('S = 32\\sqrt{3} \\approx 55,4256');
    }
  });
});

/**
 * A point is named only after the step that says where it is.
 *
 * Premises enter a school proof lazily — the step that builds a point is written where the
 * point is built and pulled into the solution by the first length that happens to need it —
 * and that is not where the class first reads the name. In the hexagonal section of a cube
 * the opposite vertices were named three times over, and the solution said that `P` is the
 * midpoint of `AA₁` only after the polygon had been closed. `defineBeforeUse`
 * (`src/solve/schoolFinish.ts`) is the one place that orders them; the property is over the whole
 * task book because the defect belongs to the lazy machinery rather than to the section.
 */
it('states where a constructed point lies before any step names it', () => {
  const early: string[] = [];
  let defined = 0;
  for (const task of BOOK) {
    for (const method of supportedLibraryMethods(task)) {
      if (method === 'coordinate') continue;
      const steps = solution(task, method).steps;
      // A point can be stated twice — two isosceles triangles over one base both land on
      // its midpoint — so the question is about the first of its definitions, not each.
      const names = new Set(steps.flatMap(stepDefinedLabels));
      for (const name of names) {
        defined += 1;
        // A trace step builds a point by declaring it or by writing its meeting: `P_{2}P_{3}\\cap A_{1}B_{1}=P_{3}`.
        const tex = name.replace(/[₀-₉]/g, (d) => `_\\{${'₀₁₂₃₄₅₆₇₈₉'.indexOf(d)}\\}`);
        const meeting = new RegExp(String.raw`\\cap [^=]*=${tex}$`);
        const built = steps.findIndex((step) => stepDefinedLabels(step).includes(name) || step.lines.some((line) => meeting.test(line)));
        const used = steps.findIndex((step) => step.cues.some((cue) => cue.kind === 'point' && cue.label === name));
        if (used >= 0 && used < built) {
          early.push(`${task.id}/${method}: ${name} named at step ${used + 1}, built at ${built + 1}`);
        }
      }
    }
  }
  expect(early).toEqual([]);
  expect(defined).toBeGreaterThan(sweepSize(8, 20));
});

/**
 * One section, one set of letters, whichever argument draws it.
 *
 * The teacher switches the method to compare two explanations of one task on the same
 * drawing, so a corner may not be `P` in the geometric argument and `P₁` in the coordinate
 * one — and `P₁` may not stand for two different corners, which is what the two independent
 * numberings used to do. `labelPolygon` (`src/solve/helpers.ts`) is the single rule; this
 * checks its two callers against each other over every section of the task book.
 */
/**
 * The auxiliary points are numbered without gaps.
 *
 * A name is reserved when a point is built, and a construction the proof abandons keeps
 * its reservation: one solution introduced a single auxiliary point and called it `H₃`,
 * another showed `M`, `M₂` and `M₃` and never an `M₁`. In the walkthrough the step
 * counter is the class's only navigation, so a hole in the numbering reads as a step
 * somebody skipped. The corners of a section keep their own numbering from one, shared
 * with the coordinate argument, and are not part of this.
 */
it('numbers the auxiliary points it shows without leaving a gap', () => {
  const SUBSCRIPTS = '\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089';
  const gaps: string[] = [];
  let families = 0;
  for (const task of BOOK) {
    for (const method of supportedLibraryMethods(task)) {
      if (method === 'coordinate') continue;
      // A point the task itself names is the task's own: it need not be shown for the others to be numbered.
      const given = new Set((libraryInput(task).input.allPoints ?? []).map((point) => point.name));
      const text = solution(task, method)
        .steps.flatMap((step) => [
          step.title,
          ...step.lines,
          step.note ?? '',
          ...step.cues.map((cue) => ('label' in cue && cue.label ? cue.label : '')),
        ])
        .join('\u0001');
      const seen = new Map<string, Set<number>>();
      for (const [, letter, digits] of text.matchAll(new RegExp(`([A-Z])([${SUBSCRIPTS}]*)`, 'g'))) {
        const index = digits === '' ? 0 : Number([...digits].map((digit) => SUBSCRIPTS.indexOf(digit)).join(''));
        (seen.get(letter) ?? seen.set(letter, new Set()).get(letter)!).add(index);
      }
      for (const [letter, indices] of seen) {
        // Section corners are `P₁, P₂, …` by `labelPolygon`, the rule both methods share.
        if (letter === 'P') continue;
        families += 1;
        const missing = [...Array(Math.max(...indices)).keys()].filter(
          (index) => !indices.has(index) && !given.has(index === 0 ? letter : `${letter}${index}`),
        );
        if (missing.length > 0)
          gaps.push(`${task.id}/${method}: ${letter} shows ${[...indices].sort().join(',')}, no ${missing.join(',')}`);
      }
    }
  }
  expect(gaps).toEqual([]);
  expect(families).toBeGreaterThan(sweepSize(60, 200));
});

/*
 * One set of letters per section across the arguments a teacher compares on one drawing.
 *
 * Two halves, each the failure `labelPolygon` was introduced against: a corner of the
 * section, or a point of the scene, is called the same in every argument; and no letter
 * stands for two different points across them. An auxiliary construction is each
 * argument's own — the geometric one may reach a point outside the figure as the fourth
 * vertex of a parallelogram while the trace method reaches the same place by continuing
 * an edge — so its letter is not compared by position, only held to the second half.
 */
it('names the vertices of a section the same way in both arguments', () => {
  const differing: string[] = [];
  let numbered = 0;
  for (const task of BOOK) {
    if (task.kind !== 'section') continue;
    const methods = supportedLibraryMethods(task).filter((method) => method !== 'volume');
    if (!methods.includes('coordinate') || methods.length < 2) continue;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw new Error(loaded.error);
    const figure = computeFigure(loaded.loaded.scene, resolveScene(loaded.loaded.scene));
    const points = toSolvePoints(figure);
    const plane = slotsToPoints(loaded.loaded.slots, points).slots.plane;
    const alpha = plane && plane.length === 3 ? planeFromPoints(plane[0].position, plane[1].position, plane[2].position) : null;
    const cut = alpha
      ? crossSection(
          figure.faces.map((face) => face.positions),
          alpha,
        )
      : null;
    const corners = cut?.ok && cut.section.kind === 'polygon' ? cut.section.polygon : [];
    const shared = (at: V3) => corners.some((corner) => vEq(corner, at)) || points.some((point) => vEq(point.position, at));
    const named = new Map<SolutionMethod, { at: V3; label: string }[]>();
    for (const method of methods) {
      const solved = solution(task, method);
      const labels: { at: V3; label: string }[] = [];
      for (const cue of [...solved.cues, ...solved.steps.flatMap((step) => step.cues)]) {
        if (cue.kind !== 'point' || !cue.label || labels.some((seen) => vEq(seen.at, cue.at))) continue;
        labels.push({ at: cue.at, label: cue.label });
      }
      named.set(method, labels);
    }
    for (const [index, first] of methods.entries()) {
      for (const method of methods.slice(index + 1)) {
        for (const { at, label } of named.get(method)!) {
          const byPlace = named.get(first)!.find((seen) => vEq(seen.at, at));
          if (byPlace && shared(at)) {
            // A corner the scene already names is shared between the two by construction; a
            // corner the solution had to name itself is what the two rules could disagree
            // about, so the sweep has to reach some of those.
            if (/^P[₀-₉]/.test(label)) numbered += 1;
            if (byPlace.label !== label) differing.push(`${task.id}: ${first} calls it ${byPlace.label}, ${method} calls it ${label}`);
          }
          const byName = named.get(first)!.find((seen) => seen.label === label && !vEq(seen.at, at));
          if (byName) differing.push(`${task.id}: ${label} is one point in ${first} and another in ${method}`);
        }
      }
    }
  }
  expect(differing).toEqual([]);
  expect(numbered).toBeGreaterThan(sweepSize(2, 5));
});

/**
 * A step that builds a point says which point it built.
 *
 * «Вспомогательное построение» was the title of every one of them, and in presentation
 * mode the counter is the class's only navigation: «шаг 8 из 17» under that title says
 * nothing at all, and three steps of one construction read alike. The reading is a
 * property of the directed share `t`, so it is swept rather than sampled — a title that
 * says nothing is the same title for all four kinds of position.
 */
describe('the title of a construction step', () => {
  // Coordinate derivation may evaluate a given point, but never introduces it as a new construction.
  it('prints no step for a point the statement defines by a share of a segment', () => {
    const built = sceneFromTemplate('tetrahedron', { a: '6' });
    if (!built.ok) throw new Error(built.error);
    for (const t of ['-1/2', '1/3', '1/2', '3/2']) {
      const scene = addPoint(built.scene, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'D', t } }).scene;
      const result = solve('distance-point-plane', {
        ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['M'], plane: ['A', 'B', 'C'] } }),
        method: 'coordinate',
      });
      expect(result.ok, result.ok ? '' : result.error).toBe(true);
      if (!result.ok) continue;
      expect(
        result.solution.steps.some((step) => step.defines === 'M'),
        `a step builds M for t = ${t}`,
      ).toBe(false);
    }
  });

  it('leaves no title in the task book made of service words alone', () => {
    // The phrases that used to stand in for a construction. Each says that the solver did
    // something and nothing about what the class is looking at.
    const empty = /^(Вспомогательное построение|Построение|Деление отрезка|Доказанное положение точки)(\s|$|\s—)/;
    const bare: string[] = [];
    for (const task of BOOK) {
      for (const method of supportedLibraryMethods(task)) {
        for (const step of solution(task, method).steps) if (empty.test(step.title)) bare.push(`${task.id}/${method}: ${step.title}`);
      }
    }
    expect(bare).toEqual([]);
  });
});
