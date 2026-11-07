import { describe, expect, it } from 'vitest';
import { SOLVED_LINE, captureRequestOf, nextPointPrompt, stripStatus, type CaptureInput, type StripInput } from './statusStrip';

/** A board at rest: nothing started, nothing selected, a task that is not set up yet. */
function resting(): StripInput {
  return {
    resolveError: null,
    figureInvalid: null,
    templateError: null,
    notesEditing: false,
    statementPickActive: false,
    bodyTargetPickActive: false,
    collecting: null,
    figureWarning: null,
    sketchFocused: false,
    withFigure: true,
    mode: 'select',
    faceSnap: true,
    dragAxis: 'plane',
    facesShown: true,
    gridTarget: false,
    pendingSegmentStart: null,
    sketch: { relationPick: null, pendingLineStart: false, pendingAnglePoints: 0, selectionCount: 0 },
    waitingField: null,
    selectionStatus: () => null,
    task: { ready: false, methodUnavailable: false, solutionReadable: false },
    nameOf: (id) => id.toUpperCase(),
    taskPanelHint: (action) => `hint:${action}`,
    bothColumnsOpen: true,
  };
}

/** Every condition at once: peeling them one by one walks down the precedence order. */
const everything: Partial<StripInput> = {
  resolveError: { name: 'p', message: 'bad' },
  figureInvalid: { message: 'invalid' },
  templateError: 'template',
  notesEditing: true,
  statementPickActive: true,
  bodyTargetPickActive: true,
  collecting: { title: 'Request', prompt: 'Pick' },
  figureWarning: { message: 'warn', incomplete: false },
  sketchFocused: true,
  mode: 'points',
  waitingField: { label: 'Field', count: 3, chosenIds: [] },
  task: { ready: true, methodUnavailable: true, solutionReadable: true },
};

describe('the precedence of the strip', () => {
  it('reads the errors of the scene first, in order, over everything else', () => {
    let input: StripInput = { ...resting(), ...everything };
    expect(stripStatus(input)).toMatchObject({ kind: 'error', message: expect.stringContaining(': bad') });
    input = { ...input, resolveError: null };
    expect(stripStatus(input)).toMatchObject({ kind: 'error', message: 'invalid' });
    input = { ...input, figureInvalid: null };
    expect(stripStatus(input)).toMatchObject({ kind: 'error', message: 'template' });
  });

  it('then what the teacher has started, one rung at a time', () => {
    const peeled: Partial<StripInput>[] = [
      { notesEditing: false },
      { statementPickActive: false },
      { bodyTargetPickActive: false },
      { collecting: null },
    ];
    const modes: (string | null)[] = [];
    let input: StripInput = { ...resting(), ...everything, resolveError: null, figureInvalid: null, templateError: null };
    modes.push(stripStatus(input).mode);
    for (const change of peeled) {
      input = { ...input, ...change };
      modes.push(stripStatus(input).mode);
    }
    // Notes, the statement, the body, the request, then the figure's own warning.
    expect(modes).toEqual(['Рисовать поверх', 'Условие', 'Тело', 'Request', 'Фигура']);
  });

  it('puts the figure warning above the tools and softens it while the figure is merely unfinished', () => {
    const base = { ...resting(), mode: 'points' as const };
    expect(stripStatus({ ...base, figureWarning: { message: 'w', incomplete: false } })).toEqual({
      mode: 'Фигура',
      message: 'w',
      kind: 'warning',
    });
    expect(stripStatus({ ...base, figureWarning: { message: 'w', incomplete: true } }).kind).toBe('action');
  });

  it('gives a sketch its own vocabulary, ahead of the exact model tools and the task', () => {
    const input = {
      ...resting(),
      sketchFocused: true,
      mode: 'points' as const,
      task: { ready: true, methodUnavailable: false, solutionReadable: true },
    };
    expect(stripStatus(input).mode).toBe('Точка');
    expect(stripStatus({ ...input, withFigure: false }).message).not.toBe(stripStatus(input).message);
    expect(stripStatus({ ...input, mode: 'pan' }).mode).toBe('Обзор');
    expect(stripStatus({ ...input, mode: 'pan', sketch: { ...input.sketch, pendingLineStart: true } }).mode).toBeNull();
    expect(stripStatus({ ...input, sketch: { ...input.sketch, relationPick: 'occlusion' } }).mode).toBe('Линия за плоскостью');
    expect(stripStatus({ ...input, sketch: { ...input.sketch, relationPick: 'perpendicular' } }).mode).toBe('Перпендикуляр к плоскости');
  });

  it.each([
    ['select', 2, 'Группа'],
    ['select', 1, 'Набросок'],
    ['select', 0, null],
  ] as const)('speaks of the sketch selection in mode %s with %i selected', (mode, count, expected) => {
    const status = stripStatus({
      ...resting(),
      sketchFocused: true,
      mode,
      sketch: { relationPick: null, pendingLineStart: false, pendingAnglePoints: 0, selectionCount: count },
    });
    expect(status.mode).toBe(expected);
  });

  it('walks the angle tool through its three presses', () => {
    const at = (picked: number) =>
      stripStatus({
        ...resting(),
        sketchFocused: true,
        mode: 'angle',
        sketch: { relationPick: null, pendingLineStart: false, pendingAnglePoints: picked, selectionCount: 0 },
      });
    expect(at(0).mode).toBe('Угол');
    expect(at(1).mode).toBeNull();
    expect(at(1).message).not.toBe(at(2).message);
  });

  it('explains the transfer tool, and refuses it without a figure beside the drawing', () => {
    expect(stripStatus({ ...resting(), mode: 'move' })).toMatchObject({ mode: 'Перенос', kind: 'default' });
    expect(stripStatus({ ...resting(), mode: 'move', withFigure: false })).toMatchObject({ mode: 'Перенос', kind: 'warning' });
    expect(stripStatus({ ...resting(), mode: 'move', dragAxis: 'vertical' }).message).toContain('вверх');
    expect(stripStatus({ ...resting(), mode: 'move', faceSnap: false }).message).toContain('привязка выключена');
  });

  it('does not offer horizontal or vertical travel to points that travel along a plane or a line', () => {
    const move = (moveFreedom: { free: boolean; plane: boolean; line: boolean }, dragAxis: 'plane' | 'vertical' = 'plane') =>
      stripStatus({ ...resting(), mode: 'move', dragAxis, moveFreedom }).message;
    // Only points of a plane can be moved: no horizontal, no vertical, but where they go.
    expect(move({ free: false, plane: true, line: false })).toContain('по своей плоскости');
    expect(move({ free: false, plane: true, line: false })).not.toContain('горизонтали');
    expect(move({ free: false, plane: true, line: false }, 'vertical')).not.toContain('вверх');
    expect(move({ free: false, plane: false, line: true })).toContain('по своей прямой');
    expect(move({ free: false, plane: true, line: true })).toContain('плоскости или прямой');
    // A free point keeps its hint, and the points bound to something are named after it.
    expect(move({ free: true, plane: false, line: false })).toContain('по горизонтали');
    expect(move({ free: true, plane: true, line: false }, 'vertical')).toMatch(/вверх или вниз.*по ней/);
  });

  it('names the first end of an unfinished segment, and the wireframe variant of the hint', () => {
    expect(stripStatus({ ...resting(), mode: 'draw', pendingSegmentStart: 'a' })).toMatchObject({ mode: null, kind: 'action' });
    expect(stripStatus({ ...resting(), mode: 'draw', pendingSegmentStart: 'a' }).message).toContain('A');
    expect(stripStatus({ ...resting(), mode: 'draw', facesShown: false }).message).toContain('Каркас');
    expect(stripStatus({ ...resting(), mode: 'points', facesShown: false }).message).toContain('Каркас');
  });

  it('says the grid is a target where the scene has no figure, for the Point tool and the segment tool', () => {
    for (const mode of ['points', 'draw'] as const) {
      expect(stripStatus({ ...resting(), mode, gridTarget: true }).message).toContain('сетк');
      expect(stripStatus({ ...resting(), mode, gridTarget: false }).message).not.toContain('сетк');
    }
    expect(stripStatus({ ...resting(), mode: 'points', gridTarget: true }).message).toMatch(/ос[ьи]/);
    // A plane of the scene is a target the hint names, and no hint asks for a mouse: a touch is a press as well.
    for (const mode of ['points', 'draw'] as const) {
      for (const gridTarget of [true, false]) {
        const withPlane = stripStatus({ ...resting(), mode, gridTarget, hasPlanes: true, facesShown: true }).message;
        const without = stripStatus({ ...resting(), mode, gridTarget, facesShown: true }).message;
        expect(withPlane, `${mode} ${gridTarget}`).toContain('плоскост');
        expect(without, `${mode} ${gridTarget}`).not.toBe(withPlane);
        expect(`${withPlane}${without}`).not.toContain('Щёлкните');
      }
    }
  });

  it('asks for the next point of a waiting task field, before the selection and the task', () => {
    const input = {
      ...resting(),
      waitingField: { label: 'Плоскость', count: 3, chosenIds: ['a'] },
      selectionStatus: () => ({ mode: null, message: 'selected' }),
      task: { ready: true, methodUnavailable: false, solutionReadable: false },
    };
    expect(stripStatus(input)).toMatchObject({ mode: 'Выбор', kind: 'action' });
    expect(stripStatus(input).message).toContain('A');
  });

  it('asks the selection only in the selecting mode', () => {
    let asked = 0;
    const input = {
      ...resting(),
      selectionStatus: () => {
        asked++;
        return { mode: 'M', message: 'selected' };
      },
    };
    expect(stripStatus(input)).toEqual({ mode: 'M', message: 'selected', kind: 'action' });
    expect(stripStatus({ ...input, mode: 'pan' })).not.toMatchObject({ message: 'selected' });
    expect(asked).toBe(1);
  });

  it('explains a pending solution without asking for a different method', () => {
    expect(stripStatus({ ...resting(), task: { ready: true, pending: true, methodUnavailable: false, solutionReadable: false } })).toEqual({
      mode: null,
      message: 'Подготавливаем решение…',
      kind: 'default',
      taskFallback: true,
    });
  });

  it('ends with the task: method warning, the solved line, the hint to open the solution, the default', () => {
    const ready = { ready: true, methodUnavailable: false, solutionReadable: false };
    expect(stripStatus({ ...resting(), task: { ...ready, methodUnavailable: true } })).toEqual({
      mode: null,
      message: 'hint:Выберите доступный метод',
      kind: 'warning',
    });
    expect(stripStatus({ ...resting(), task: { ...ready, solutionReadable: true } }).message).toBe(SOLVED_LINE);
    expect(stripStatus({ ...resting(), task: ready }).message).toBe('hint:«Разбор решения»');
    expect(stripStatus(resting()).message).toContain('вкладку «Построение» или «Задача» справа');
    expect(stripStatus({ ...resting(), bothColumnsOpen: false }).message).toBe('Выберите задачу или построение');
  });

  it('marks ordinary task guidance without marking warnings, tools or selection instructions', () => {
    const task = { ready: true, methodUnavailable: false, solutionReadable: true };
    expect(stripStatus({ ...resting(), task }).taskFallback).toBe(true);
    expect(stripStatus({ ...resting(), task: { ...task, solutionReadable: false } }).taskFallback).toBe(true);
    for (const changes of [
      { task: { ...task, methodUnavailable: true } },
      { templateError: 'Invalid source' },
      { mode: 'points' as const },
      { mode: 'draw' as const, pendingSegmentStart: 'a' },
      { selectionStatus: () => ({ mode: 'Selection', message: 'Selected point' }) },
    ]) {
      expect(stripStatus({ ...resting(), task, ...changes }).taskFallback).toBeUndefined();
    }
  });
});

describe('the point prompt', () => {
  const nameOf = (id: string) => id.toUpperCase();
  it('counts the points and drops the field name when the bar already shows it', () => {
    expect(nextPointPrompt(null, [], 3, nameOf)).toBe('Выберите первую точку');
    expect(nextPointPrompt(null, ['a'], 3, nameOf)).toContain('A');
    expect(nextPointPrompt('Плоскость', [], 3, nameOf)).toBe('Плоскость — выберите первую точку');
    expect(nextPointPrompt('Плоскость', ['a', 'b'], 3, nameOf)).toContain('третью');
  });
});

describe('the capture bar', () => {
  const idle: CaptureInput = {
    statementPickActive: false,
    bodyTargetPickActive: false,
    activeFieldLabel: null,
    collecting: null,
    waitingField: null,
    sceneHasPoints: 8,
    bodies: [],
    taskKind: 'section',
    nameOf: (id) => id.toUpperCase(),
  };

  it('is absent when nothing waits for a press', () => {
    expect(captureRequestOf(idle)).toBeNull();
  });

  it('puts a statement insertion above a body field above a request over several objects above a point field', () => {
    const field = { label: 'Плоскость', count: 3, chosenIds: ['a'] };
    const collecting = { title: 'Request', prompt: 'Pick', total: 3, atLeast: undefined, chosenCount: 1 };
    const full: CaptureInput = {
      ...idle,
      statementPickActive: true,
      bodyTargetPickActive: true,
      activeFieldLabel: 'Тело',
      collecting,
      waitingField: field,
    };
    expect(captureRequestOf(full)?.title).toBe('Вставка в условие');
    expect(captureRequestOf({ ...full, statementPickActive: false })?.title).toBe('Тело');
    expect(captureRequestOf({ ...full, statementPickActive: false, bodyTargetPickActive: false })).toMatchObject({
      title: 'Request',
      progress: '1 из 3',
    });
    expect(captureRequestOf({ ...full, statementPickActive: false, bodyTargetPickActive: false, collecting: null })).toMatchObject({
      title: 'Плоскость',
      progress: '1 из 3',
    });
  });

  it('words a request for the next object as the strip does, for the drawings that are visible, never naming a net the scene may not have', () => {
    const request = captureRequestOf({
      ...idle,
      collecting: { title: 'T', prompt: 'Укажите вторую вершину диагонали', total: 2, atLeast: undefined, chosenCount: 1 },
    });
    expect(request?.message).toBe('Укажите вторую вершину диагонали. Подойдёт любой видимый чертёж');
    expect(stripStatus({ ...resting(), collecting: { title: 'T', prompt: 'Укажите вторую вершину диагонали' } }).message).toBe(
      request?.message,
    );
  });

  it('counts an open-ended request by its own rule', () => {
    const progress = captureRequestOf({ ...idle, collecting: { title: 'T', prompt: 'P', total: 9, atLeast: 4, chosenCount: 2 } })?.progress;
    expect(progress).not.toBe('2 из 9');
  });

  it('says where to get the points when the scene has fewer than the field needs', () => {
    const field = { label: 'Плоскость', count: 3, chosenIds: [] as string[] };
    const crowded = captureRequestOf({ ...idle, waitingField: field, sceneHasPoints: 8, bodies: [{ kind: 'cylinder' }] });
    expect(crowded?.message).toBe('Выберите первую точку');
    const short = captureRequestOf({ ...idle, waitingField: field, sceneHasPoints: 2, bodies: [{ kind: 'cylinder' }] });
    expect(short?.message).toContain('поперечное сечение');
    const sphere = captureRequestOf({ ...idle, waitingField: field, sceneHasPoints: 1, bodies: [{ kind: 'sphere' }] });
    expect(sphere?.message).toContain('свойствах шара');
    const noBody = captureRequestOf({ ...idle, waitingField: field, sceneHasPoints: 1, bodies: [] });
    expect(noBody?.message).toBe('Выберите первую точку');
  });
});
