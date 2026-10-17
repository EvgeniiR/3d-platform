import { afterAll, describe, expect, it } from 'vitest';
import { setAppLocale } from './locale';

// The browser resolves its language before importing static task metadata.
setAppLocale('en');
const { LIBRARY, libraryStatementText } = await import('../tasks/library');
const { libraryInput } = await import('../tasks/libraryCorpus.testSupport');
const { solve } = await import('../solve/solvers');
const { isClaimKind } = await import('../solve/claims');
const { LIBRARY_LEVELS, LIBRARY_COLLECTIONS, LIBRARY_METHODS, LIBRARY_FIGURES } = await import('../tasks/catalogMetadata');
const { createInitialState, reducer } = await import('../app/store');
const { documentDisplayTitle } = await import('../app/displayTitle');
const { statementText } = await import('../tasks/statement');
const { tr } = await import('./messages');
const { radFromInt } = await import('../math/rad');
const { v3int } = await import('../math/vec3');

afterAll(() => setAppLocale('ru'));

function strings(value: unknown, path: string): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => strings(child, `${path}.${key}`));
}

describe('the complete international problem library', () => {
  it('renders every built-in title, statement, learning note and filter without Russian text or unfamiliar exam names', () => {
    const rendered: [string, string][] = strings({ LIBRARY_LEVELS, LIBRARY_COLLECTIONS, LIBRARY_METHODS, LIBRARY_FIGURES }, 'filters');
    for (const task of LIBRARY) {
      const state = reducer(createInitialState(), { type: 'load-library-task', task });
      rendered.push(
        [`${task.id}.title`, documentDisplayTitle(state)],
        [`${task.id}.preview`, libraryStatementText(task)],
        [`${task.id}.statement`, statementText(state)],
      );
      if (task.focus) rendered.push([`${task.id}.focus`, tr(task.focus)]);
    }
    expect(rendered.filter(([, text]) => !text.trim() || /[А-Яа-яЁё]|\b(?:EGE|FIPI)\b|Unified State Exam/i.test(text))).toEqual([]);
  });

  it('renders every declared solution method, including step titles, explanations, views and answers, entirely in English', () => {
    const failures: [string, string][] = [];
    for (const task of LIBRARY) {
      const prepared = libraryInput(task);
      for (const method of task.methods ?? ['coordinate' as const]) {
        const path = `${task.id}/${method}`;
        const result = solve(task.kind, { ...prepared.input, method });
        if (!result.ok) failures.push([path, result.error]);
        else {
          failures.push(
            ...strings(result.solution, path).filter(([, text]) => /[А-Яа-яЁё]|\b(?:EGE|FIPI)\b|Unified State Exam/i.test(text)),
          );
          // Polygon certificates may name the same sides in a different traversal order.
          if (
            task.expected &&
            task.kind !== 'section-kind' &&
            ((!isClaimKind(task.kind) && task.kind !== 'lines-position') || method === (task.method ?? 'coordinate'))
          ) {
            // Fixtures use Russian decimal commas; the exact expression stays unchanged.
            expect(result.solution.answerTex, path).toBe(task.expected.replace(/(\\approx\s+[−-]?\d+),(\d+)/g, '$1.$2'));
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('names round solids naturally in statements and measurement headings', () => {
    for (const template of ['cylinder', 'cone'] as const) {
      for (const kind of ['solid-volume', 'solid-surface-area'] as const) {
        let state = reducer(createInitialState(), { type: 'set-template', id: template });
        state = reducer(state, { type: 'set-task-kind', kind });
        expect(statementText(state)).toMatch(/radius 2 and height 5/);
      }
    }
    for (const id of ['cylinder-volume', 'cone-surface-area', 'sphere-volume']) {
      const task = LIBRARY.find((task) => task.id === id)!;
      const { input } = libraryInput(task);
      const result = solve(task.kind, input);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.solution.question).toMatch(/^(Volume|Total surface area) of /);
    }
  });

  it('names the face or section when explaining a vertex membership', () => {
    for (const task of LIBRARY.filter((task) => task.methods?.includes('traces'))) {
      const { input } = libraryInput(task);
      const result = solve(task.kind, { ...input, method: 'traces' });
      if (result.ok) {
        for (const step of result.solution.steps) {
          expect(step.note).not.toMatch(/is a vertex of (?:face|section)[,:]/);
        }
      }
    }
  }, 120_000);

  it('keeps tangency and empty context sections separate from unsupported-operation warnings in either language', () => {
    const plane = [v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 1, 0)].map((position, index) => ({
      id: `plane-${index}`,
      name: ['P', 'Q', 'R'][index],
      position,
    }));
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        for (let offset = -7; offset <= 7; offset++) {
          const result = solve('section', {
            slots: { plane },
            targets: { section: 'primary' },
            bodies: [0, offset].map((height, index) => ({
              id: index === 0 ? 'primary' : 'context',
              label: index === 0 ? 'Main sphere' : 'Other sphere',
              geometry: { kind: 'sphere', center: v3int(0, 0, height), radiusSq: radFromInt(25) },
            })),
          });
          expect(result.ok, `${locale}/${offset}`).toBe(true);
          if (!result.ok) continue;
          expect(result.solution.warnings, `${locale}/${offset}`).toEqual([]);
          expect(result.solution.cues.filter((cue) => cue.kind === 'circle' && cue.color === 'aux')).toHaveLength(
            Math.abs(offset) < 5 ? 1 : 0,
          );
        }
      }
    } finally {
      setAppLocale('en');
    }
  });
});

describe('perpendicularity public catalog', () => {
  it('renders the three public kinds, linked questions and unavailable methods entirely in English', async () => {
    const { getTaskSpec } = await import('../solve/types');
    const { getMethodOptions } = await import('../solve/methods');
    const { assembleSolveInput } = await import('../tasks/taskSolveInput');
    const { solutionQuestion } = await import('../solve/question');
    const kinds = ['prove-lines-perpendicular', 'prove-line-plane-perpendicular', 'prove-planes-perpendicular'] as const;
    for (const kind of kinds) {
      const state = reducer(createInitialState(), { type: 'set-task-kind', kind });
      const slots: Record<string, string[]> =
        kind === 'prove-lines-perpendicular'
          ? { l1: ['A', 'B'], l2: ['A', 'A1'] }
          : kind === 'prove-line-plane-perpendicular'
            ? { line: ['A', 'A1'], plane: ['A', 'B', 'C'] }
            : { plane1: ['A', 'B', 'B1'], plane2: ['A', 'B', 'C'] };
      const input = { ...assembleSolveInput({ ...state, slots }), method: 'synthetic' as const };
      const spec = getTaskSpec(kind);
      const text = [
        spec.title,
        spec.method,
        ...spec.slots.flatMap((slot) => [slot.label, slot.hint ?? '']),
        statementText({ ...state, slots }),
        solutionQuestion(kind, input, ''),
        ...getMethodOptions(kind, input).flatMap((option) => [option.label, option.description, option.reason ?? '']),
      ].join(' ');
      expect(text).toContain('perpendicular');
      expect(text).not.toMatch(/[А-Яа-яЁё]/);
      expect(state.solutionMethod).toBe('synthetic');
    }
  });
});

describe('volume ratio public catalog', () => {
  it('renders ordered body fields, defaults, linked statement and method refusals in English', async () => {
    const { referencePartInput } = await import('../solve/parts/testSupport');
    const { assembleSolveInput } = await import('../tasks/taskSolveInput');
    const { getTaskSpec } = await import('../solve/types');
    const { getMethodOptions } = await import('../solve/methods');
    const { solutionQuestion } = await import('../solve/question');
    const source = referencePartInput('parts-box', { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'W' });
    const state = reducer({ ...createInitialState(), scene: source.scene! }, { type: 'set-task-kind', kind: 'volume-ratio' });
    const slots = Object.fromEntries(Object.entries(source.targetSlots!).map(([key, id]) => [key, [id]]));
    const task = { ...state, slots },
      input = { ...assembleSolveInput(task), method: 'synthetic' as const };
    const spec = getTaskSpec('volume-ratio');
    const text = [
      spec.title,
      spec.method,
      ...spec.slots.map((slot) => slot.label),
      statementText(task),
      statementText(state),
      solutionQuestion('volume-ratio', input, ''),
      ...getMethodOptions('volume-ratio', input).flatMap((method) => [method.label, method.description, method.reason ?? '']),
    ].join(' ');
    expect(text).toContain('volume');
    expect(text).not.toMatch(/[А-Яа-яЁё]/);
  });
});
