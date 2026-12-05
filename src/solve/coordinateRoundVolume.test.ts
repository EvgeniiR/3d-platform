import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { loadLibraryTask, type LibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { replayCoordinateOperations } from './coordinateOperations';
import { solve } from './solvers';

function solveTask(task: LibraryTask) {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  const input = assembleSolveInput({ scene, taskKind: task.kind, slots });
  const result = solve(task.kind, { ...input, method: 'coordinate' });
  if (!result.ok) throw new Error(result.error);
  return { solution: result.solution, input };
}

function sphereTask(latitude: number): LibraryTask {
  return {
    id: 'round-base-sphere',
    title: 'Square pyramid in a sphere',
    statement: 'Find the volume of the selected pyramid.',
    template: { id: 'sphere', params: { r: '8' } },
    kind: 'solid-volume',
    extras: [
      ...['D', 'B', 'C', 'A'].map((name, i) => ({
        name,
        def: {
          kind: 'sphere-angle' as const,
          bodyId: 'body-1',
          latitude: String(latitude),
          longitude: String([285, 105, 195, 15][i]),
        },
      })),
      { name: 'S', def: { kind: 'sphere-angle', bodyId: 'body-1', latitude: '-90', longitude: '0' } },
      { name: 'N', def: { kind: 'sphere-angle', bodyId: 'body-1', latitude: '90', longitude: '0' } },
      { name: 'H', def: { kind: 'midpoint', a: 'O', b: latitude > 0 ? 'N' : 'S' } },
    ],
    polyhedra: [['C', 'S', 'A', 'D', 'B']],
    slots: { body: ['polyhedron-1'] },
  };
}

function coneTask(count: number, finalShift = 0): LibraryTask {
  const names = 'ABCDEF'.slice(0, count).split('');
  return {
    id: 'round-base-cone',
    title: 'Regular pyramid in a cone',
    statement: 'Find the volume of the selected pyramid.',
    template: { id: 'cone', params: { r: '6', h: '7' } },
    kind: 'solid-volume',
    extras: names.map((name, i) => ({
      name,
      def: { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle: String(15 + (360 * i) / count + (i === count - 1 ? finalShift : 0)) },
    })),
    polyhedra: [[...names.reverse(), 'S']],
    slots: { body: ['polyhedron-1'] },
  };
}

function cylinderTask(reverse: boolean, phase = 15): LibraryTask {
  const base = ['A', 'B', 'C', 'D'];
  const top = base.map((name) => name + '1');
  return {
    id: 'round-base-cylinder',
    title: 'An inscribed tetrahedron and prism',
    statement: 'Find the ordered volume ratio.',
    template: { id: 'cylinder', params: { r: '5', h: '6' } },
    kind: 'volume-ratio',
    extras: [...base, ...top].map((name, i) => ({
      name,
      def: { kind: 'rim-angle', bodyId: 'body-1', cap: i < 4 ? 'base' : 'top', angle: String(phase + 90 * (i % 4) + (i < 4 ? 0 : 360)) },
    })),
    polyhedra: [
      ['D1', 'A', 'B1', 'C'],
      [...top, ...base],
    ],
    slots: { numerator: [reverse ? 'polyhedron-2' : 'polyhedron-1'], denominator: [reverse ? 'polyhedron-1' : 'polyhedron-2'] },
  };
}

describe('coordinate volume from an exact round-body circle', () => {
  it.each([
    [30, 384],
    [-30, 128],
  ])('reads one sphere level at latitude %s and labels the height foot', (latitude, expected) => {
    const { solution, input } = solveTask(sphereTask(latitude));
    expect(solution.answerTex).toBe(`V = ${expected}`);
    const { steps } = solution;
    const circle = steps.find(({ id }) => id === 'polyhedron-round-circle');
    expect(circle?.lines.join(' ')).toContain(String.raw`R^2=r^2-z_{H}^2`);
    expect(steps.find(({ id }) => id === 'polyhedron-height')?.cues.some((cue) => cue.kind === 'segment' && cue.label === 'SH')).toBe(true);
    expect(steps).toHaveLength(4);
    expect(
      replayCoordinateOperations(
        solution.coordinateOperations!,
        steps.map(({ id }) => id),
        input,
      ),
    ).toBe(true);
  });

  it('groups the exact radical axial coordinate before squaring it', () => {
    const { solution } = solveTask(sphereTask(45));
    const circle = solution.steps.find(({ id }) => id === 'polyhedron-round-circle');
    expect(circle?.lines.join(' ')).toContain(String.raw`8^2-\left(4\sqrt{2}\right)^2=32`);
  });

  it('uses the cone rim directly for a regular hexagon and keeps the general argument for an irregular rim', () => {
    const regular = solveTask(coneTask(6)).solution;
    expect(regular.answerTex).toContain(String.raw`V = 126\sqrt{3}`);
    expect(regular.steps).toHaveLength(4);
    expect(regular.steps.some(({ id }) => id === 'polyhedron-round-base-area')).toBe(true);
    expect(solveTask(coneTask(6, 15)).solution.steps.some(({ id }) => id === 'polyhedron-round-base-area')).toBe(false);
  });

  it('uses the general proof for a regular contour without an authored azimuth', () => {
    const task = coneTask(4);
    const direction = [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ];
    task.extras = task.extras!.map(({ name }, i) => ({
      name,
      def: { kind: 'on-body', bodyId: 'body-1', surface: 'base', u: String(direction[i][0]), v: String(direction[i][1]) },
    }));
    const { solution } = solveTask(task);
    expect(solution.answerTex).toBe('V = 168');
    expect(solution.steps.some(({ id }) => id === 'polyhedron-round-base-area')).toBe(false);
  });

  it('uses the general prism proof if an upper vertex has no authored azimuth', () => {
    const task = cylinderTask(false, 0);
    task.kind = 'solid-volume';
    task.slots = { body: ['polyhedron-2'] };
    task.extras = task.extras!.map((extra) =>
      extra.name === 'A1' ? { name: extra.name, def: { kind: 'on-body', bodyId: 'body-1', surface: 'top', u: '1', v: '0' } } : extra,
    );
    const { solution } = solveTask(task);
    expect(solution.answerTex).toBe('V = 300');
    expect(solution.steps.some(({ id }) => id === 'polyhedron-round-base-area')).toBe(false);
  });

  it.each([false, true])('combines the determinant and axial translation in the selected ratio order, reversed %s', (reverse) => {
    setAppLocale('en');
    try {
      const { solution, input } = solveTask(cylinderTask(reverse));
      expect(solution.answerTex.endsWith(reverse ? '=3' : String.raw`=\dfrac{1}{3}`)).toBe(true);
      expect(solution.steps).toHaveLength(7);
      expect(solution.steps.some(({ id }) => id.startsWith('polyhedron-cap-tetrahedron-volume'))).toBe(true);
      const translation = solution.steps.find(({ title }) => title.endsWith('Base translation and height of the prism'));
      expect(translation?.lines).toHaveLength(4);
      expect(translation?.lines[0]).toMatch(/\\theta_.*\\equiv.*(?:15|105|195|285)\^\\circ/);
      expect(translation?.cues.some((cue) => cue.kind === 'vector' && cue.label)).toBe(true);
      expect(solution.steps.flatMap(({ title, note }) => [title, note]).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      expect(
        replayCoordinateOperations(
          solution.coordinateOperations!,
          solution.steps.map(({ id }) => id),
          input,
        ),
      ).toBe(true);
      for (const step of solution.steps) {
        for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
      }
    } finally {
      setAppLocale('ru');
    }
  });
});
