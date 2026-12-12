import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { solutionFocus, type SolutionScene } from '../app/solutionFocus';
import { createInitialState, reducer, type AppState } from '../app/store';
import { modelOf } from '../app/workspaceView/model.testSupport';
import { v3int, vEq } from '../math/vec3';
import { polygonId } from '../model/polygons';
import { polyhedronId } from '../model/polyhedra';
import { segmentId } from '../model/sceneObjects';
import type { Cue, Solution, SolutionMethod } from '../solve/types';
import { findLibraryTask } from '../tasks/library';
import { librarySolve } from '../tasks/libraryCorpus.testSupport';
import { linkedFormula } from './formulaReferences';
import { notationRanges, solutionNotation } from './solutionNotation';

function sceneOf(state: AppState = createInitialState()): SolutionScene {
  const { geometry, hidden, polyhedra, sections } = modelOf(state);
  return { scene: state.scene, ...geometry, hidden, polyhedra, sections };
}

function lesson(id: string, method: SolutionMethod) {
  const task = findLibraryTask(id)!;
  const result = librarySolve(task, method);
  if (!result.ok) throw Error(id);
  const state = reducer(createInitialState(), { type: 'load-library-task', task });
  const scene = sceneOf(state);
  const { solution } = result;
  const open = (index: number) =>
    solutionNotation(scene, solution, {
      ...state,
      walkthroughSource: 'solver',
      revealed: index + 1,
      index,
      revealedStage: 'full',
      question: true,
      answer: false,
    });
  return { solution, open, scene, state };
}

function permutations<T>(items: T[]): T[][] {
  if (!items.length) return [[]];
  return items.flatMap((item, i) => permutations(items.filter((_, j) => j !== i)).map((rest) => [item, ...rest]));
}

describe('exact drawings behind a walkthrough', () => {
  it('links the same tetrahedron from the heading and volume, and separates the base from the plane', () => {
    const { open } = lesson('cube-distance-point-plane', 'synthetic');
    const first = open(0);
    const volume = first.titles[0][0].id;
    expect(first.lines[1][0].id).toBe(volume);
    const tetrahedron = first.targets[volume].cues;
    expect(tetrahedron.filter((c) => c.kind === 'polygon' && c.filled)).toHaveLength(4);
    expect(tetrahedron.flatMap((c) => (c.kind === 'point' ? [c.label] : [])).sort()).toEqual(['A', 'B', 'C₁', 'D']);
    expect(tetrahedron.every((c) => c.color === 'focus')).toBe(true);
    expect(first.lines[0][0].id).toBe(first.lines[1][1].id);
    expect(first.targets[first.lines[0][0].id].cues.filter((c) => c.kind === 'polygon')).toHaveLength(1);
    const second = open(1);
    expect(second.targets[second.titles[1].at(-1)!.id].cues[0].kind).toBe('plane');
    expect(second.targets[second.lines[1][0].id].cues[0]).toMatchObject({ kind: 'polygon', filled: true });
    expect(second.targets[second.lines[2][0].id].cues[0].kind).toBe('segment');
  });

  it('takes the complete boundary in any vertex order, including indexed vertices', () => {
    const scene = sceneOf();
    const resolve = solutionFocus(scene, null, []);
    for (const order of permutations(['C1', 'A', 'B', 'D'])) {
      const faces = resolve(order.join(''), 'solid', [])!.cues.filter((c) => c.kind === 'polygon');
      expect(faces).toHaveLength(4);
      for (const { points } of faces) expect(points).toHaveLength(3);
      const vertices = resolve(order.join(''), 'name', [])!.cues.filter((c) => c.kind === 'point');
      for (const point of vertices) expect(faces.filter((f) => f.points.some((p) => vEq(p, point.at)))).toHaveLength(3);
    }
    expect(resolve('ABCDA1B1C1D1', 'solid', [])?.cues.filter((c) => c.kind === 'polygon')).toHaveLength(6);
    const base = resolve('AB…D', 'name', [])?.cues[0];
    expect(base?.kind === 'polygon' && base.points.length).toBe(4);
    expect(resolve('ABCD', 'solid', [])).toBeNull();
    expect(resolve('ACBD', 'polygon', [])).toBeNull();
    expect(resolve('C1ABD', 'plane', [])).toBeNull();
    expect(resolve('AAB', 'angle', [])).toBeNull();
  });

  it('does not guess at hidden, unknown, colliding or multiply readable names', () => {
    const scene = sceneOf();
    const a = scene.points.find((p) => p.name === 'A')!;
    const ambiguous = { ...scene, points: [...scene.points, { ...a, id: 'other', name: 'AB' }] };
    expect(solutionFocus(ambiguous, null, [])('AB', 'name', [])).toBeNull();
    expect(solutionFocus(scene, null, [{ kind: 'point', label: 'A', at: v3int(8, 6, 2), color: 'a' }])('ABC', 'name', [])).toBeNull();
    const hidden = { ...scene, hidden: { ...scene.hidden, points: new Set([a.id]) } };
    const resolve = solutionFocus(hidden, null, [{ kind: 'point', label: 'A', at: a.position, color: 'a' }]);
    expect(resolve('AB', 'name', [])).toBeNull();
    expect(resolve('BCX', 'name', [])).toBeNull();
    expect(resolve('BC', 'name', [])?.cues[0].kind).toBe('segment');
    expect(resolve('BC', 'vector', [])?.cues[0].kind).toBe('vector');
    expect(resolve('BC', 'line', [])?.cues[0].kind).toBe('line');
    expect(resolve('BCD', 'angle', [])?.cues.map((c) => c.kind)).toContain('angle');
  });

  it('does not read ahead to acquire names or reveal a calculation, a note or an answer', () => {
    const scene = sceneOf();
    const options = {
      ...createInitialState(),
      walkthroughSource: 'teacher' as const,
      index: 0,
      revealed: 1,
      question: false,
      answer: false,
    };
    const solution: Solution = {
      question: '',
      answerTex: 'AP',
      warnings: [],
      cues: [],
      steps: [
        { id: 'one', title: 'AP', lines: ['AB'], note: 'AC', cues: [] },
        { id: 'two', title: 'P', lines: [], cues: [{ kind: 'point', label: 'P', color: 'a', at: v3int(1, 2, 3) }] },
      ],
    };
    const question = solutionNotation(scene, solution, { ...options, revealedStage: 'question' });
    expect(question.targets).toHaveLength(0);
    expect(question.titles).toEqual([[]]);
    expect(question.lines).toEqual([]);
    expect(question.note).toEqual([]);
    const opened = solutionNotation(scene, solution, { ...options, revealedStage: 'full' });
    expect(opened.lines[0]).toHaveLength(1);
    expect(opened.answerTex).toEqual([]);
    const complete = solutionNotation(scene, solution, { ...options, revealedStage: 'full', revealed: 2, answer: true });
    expect(complete.answerTex[0].id).toBe(complete.titles[0][0].id);
  });

  it('keeps teacher constructions staged when their vertices are already visible', () => {
    const scene = sceneOf();
    const [a, b, c, d, apex] = ['A', 'B', 'C', 'D', 'C1'].map((name) => scene.points.find((p) => p.name === name)!.id);
    const hidden = {
      ...scene.hidden,
      segments: new Set([segmentId(a, c)]),
      polygons: new Set([polygonId([a, b, d])]),
      polyhedra: new Set([polyhedronId([a, b, d, apex])]),
    };
    const resolve = solutionFocus({ ...scene, hidden }, null, []);
    expect(resolve('CA', 'name', [])).toBeNull();
    expect(resolve('DBA', 'name', [])).toBeNull();
    expect(resolve('C1ABD', 'solid', [])).toBeNull();
    expect(resolve('ABD', 'plane', [])?.cues[0].kind).toBe('plane');
    expect(resolve('ABC', 'polygon', [])?.cues[0].kind).toBe('polygon');
  });

  it('keeps a local name attached to its own step when different steps use it', () => {
    const at = v3int(0, 0, 0);
    const steps = [1, 2].map((i) => ({
      id: String(i),
      title: 'h',
      lines: ['h'],
      cues: [{ kind: 'segment', from: at, to: v3int(0, 0, i), label: 'h', color: 'a' } as Cue],
    }));
    const refs = solutionNotation(
      sceneOf(),
      { question: '', answerTex: '', warnings: [], cues: [], steps },
      {
        ...createInitialState(),
        walkthroughSource: 'teacher',
        index: 1,
        revealed: 2,
        question: false,
        answer: false,
        revealedStage: 'full',
      },
    );
    expect(refs.titles[0][0].id).not.toBe(refs.titles[1][0].id);
    expect(refs.lines[0][0].id).toBe(refs.titles[1][0].id);
  });

  it('draws the entire hexagonal section for its area even when the plane has three defining points', () => {
    const { scene, state, solution } = lesson('cube-section-hexagon', 'coordinate');
    const resolve = solutionFocus(
      scene,
      state,
      solution.steps.flatMap((step) => step.cues),
    );
    const cut = resolve('S', 'measure', solution.cues)!.cues[0];
    expect(cut.kind === 'polygon' && cut.points.length).toBe(6);
    expect(resolve('XYZ', 'section', solution.cues)).toBeNull();
  });

  it('distinguishes the two pyramids subtracted to measure a frustum', () => {
    const { solution, open } = lesson('school-frustum-pyramid-volume', 'coordinate');
    const refs = open(solution.steps.length - 1);
    const parts = refs.lines.at(-1)!.map(({ id }) => refs.targets[id].cues.filter((c) => c.kind === 'polygon'));
    expect(parts.map((p) => p.length)).toEqual([6, 5, 5]);
    expect(parts[1][0].points).not.toEqual(parts[2][0].points);
    expect(parts[1][1].points[2]).toEqual(parts[2][1].points[2]);
  });

  it('reads an indexed auxiliary centre and shows the perimeter as a contour', () => {
    const { solution, open } = lesson('prism6-surface-area', 'coordinate');
    const index = solution.steps.findIndex((step) => step.cues.some((c) => c.kind === 'point' && c.label === 'O_1'));
    expect(open(index).targets.some((t) => t.cues.some((c) => c.kind === 'point' && c.label === 'O₁'))).toBe(true);
    const refs = open(solution.steps.length - 1);
    const perimeter = refs.targets[refs.lines[0][2].id].cues;
    expect(perimeter).toHaveLength(1);
    expect(perimeter[0].kind === 'polygon' && !perimeter[0].filled && perimeter[0].points.length).toBe(6);
  });

  it('keeps the common base and the two opposite poles from a checked volume argument', () => {
    const { solution, open } = lesson('supplement1-box-polyhedron-volume-face-centres', 'synthetic');
    const index = solution.steps.findIndex((step) => step.lines.some((line) => line.includes('V_1+V_2')));
    const { targets } = open(index);
    const [first, second] = ['V₁', 'V₂'].map((label) => targets.find((t) => t.label === label)!.cues.filter((c) => c.kind === 'polygon'));
    expect(first).toHaveLength(5);
    expect(second).toHaveLength(5);
    expect(first[0].points).toEqual(second[0].points);
    expect(first[1].points[2]).not.toEqual(second[1].points[2]);
  });

  it('can inspect an intermediate distance while the goal is an angle', () => {
    const { solution, open } = lesson('cube-line-plane', 'volume');
    const index = solution.steps.findIndex((step) => step.lines.some((line) => line.startsWith('d(')));
    const refs = open(index);
    const line = solution.steps[index].lines.findIndex((s) => s.startsWith('d('));
    expect(refs.lines[line].map(({ id }) => refs.targets[id].cues[0].kind).slice(0, 3)).toEqual(['segment', 'point', 'plane']);
    expect(refs.targets.some((t) => t.cues.some((c) => c.kind === 'angle'))).toBe(true);
  });

  it('draws both named vectors with arrows, and both lengths without arrows in the ratio', () => {
    const { solution, open } = lesson('supplement1-tetrahedron-pq-parallel-cm', 'coordinate');
    const index = solution.steps.length - 1;
    const { titles, lines, targets } = open(index);
    const types = (refs: { id: number }[]) => refs.map(({ id }) => targets[id].cues[0].kind);
    expect(types(titles[index])).toEqual(['vector', 'vector']);
    expect(titles[index].map(({ id }) => id)).toEqual(lines[0].map(({ id }) => id));
    expect(types(lines[1])).toEqual(['segment', 'segment']);
  });
});

describe('linking mathematical notation without rewriting it', () => {
  it.each([
    ['Vectors AB and DC are collinear', ['vector', 'vector']],
    ['Угол между прямыми AD и BB₁', ['line', 'line']],
    ['Planes ABC, BCD and ACD', ['plane', 'plane', 'plane']],
    ['Плоскость ABC и точка D₁', ['plane', 'point']],
    ['Вектор AB и отрезок CD', ['vector', 'segment']],
  ] as const)('respects the scope of the noun in %s', (source, expected) => {
    const resolve = solutionFocus(sceneOf(), null, []);
    const kinds: Cue['kind'][] = [];
    notationRanges(source, false, (word, role) => {
      const target = resolve(word, role, []);
      return target ? kinds.push(target.cues[0].kind) - 1 : null;
    });
    expect(kinds).toEqual(expected);
  });

  it('reads full TeX atoms and preserves text groups, multi-digit indices, punctuation and command names', () => {
    const tex = String.raw`\text{AC is not a label}\quad S_{AC_{12}D}+\angle ABC+\overrightarrow{C_{1}D}+(BDC_1)+AB^2`;
    const seen: string[] = [];
    const ranges = notationRanges(tex, true, (word, role) => seen.push(`${role}:${word}`) - 1);
    expect(seen).toEqual(['polygon:AC12D', 'angle:ABC', 'vector:C1D', 'plane:BDC1', 'name:AB']);
    const original = katex.renderToString(tex, { throwOnError: false, displayMode: true, strict: false });
    const linked = linkedFormula(tex, (x) => x, true, ranges);
    expect(linked.split('<span class="katex-html"')[0]).toEqual(original.split('<span class="katex-html"')[0]);
    expect(linked.match(/data-solution-ref=/g)).toHaveLength(seen.length);
  });

  it.each([
    String.raw`\htmlData{solution-ref=0}{AB}`,
    String.raw`\href{javascript:alert(1)}{AB}`,
    String.raw`\htmlStyle{color:red}{AB}`,
    String.raw`\frac{AB}{`,
    String.raw`\def\mine{AB}\mine`,
  ])('never grants trust to teacher markup in %s', (tex) => {
    const ranges = notationRanges(tex, true, () => 0);
    expect(linkedFormula(tex, (x) => x, false, ranges)).toBe(linkedFormula(tex, (x) => x, false));
  });
});
