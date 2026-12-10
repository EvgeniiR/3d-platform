import { describe, expect, it } from 'vitest';
import { createInitialState, reducer } from '../app/store';
import { givenRoundBodyHeight, statementBodyText } from './bodyStatement';
import { createSceneStatement, generatedStatementWarning, statementParts, statementText } from './statement';
import { dimensionalPlain, PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { slotIds } from '../solve/types';

for (const template of ['cylinder', 'cone', 'sphere'] as const) {
  describe(`generated ${template} task givens`, () => {
    for (const kind of ['solid-volume', 'solid-surface-area', 'section'] as const) {
      it(`names its live target once and preserves declared dimensions for ${kind}`, () => {
        for (const r of ['1/3', '√2', '7'])
          for (const h of ['1/2', '√3', '11']) {
            let state = reducer(createInitialState(), { type: 'set-template', id: template });
            state = reducer(state, { type: 'set-template-param', key: 'r', value: r });
            if (template !== 'sphere') state = reducer(state, { type: 'set-template-param', key: 'h', value: h });
            state = reducer(state, { type: 'set-task-kind', kind });
            const text = statementText(state);
            const noun = template === 'cylinder' ? 'цилиндр' : template === 'cone' ? 'конус' : 'шар';
            expect(text.split(noun).length - 1).toBe(1);
            expect(text).toContain(r);
            if (template !== 'sphere') expect(text).toContain(`высота равна ${h}`);
            expect(statementParts(state).some((part) => part.kind === 'reference' && part.reference.kind === 'taskField')).toBe(true);
            expect(text).not.toMatch(/объём равен|площадь равна|Ответ/);
          }
      });
    }
  });
}

it('states slant height separately in the live target and retains the ordinary body caption', () => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cone' });
  state = reducer(state, { type: 'set-template-param', key: 'r', value: '3' });
  state = reducer(state, { type: 'set-template-param', key: 'heightMode', value: 'slant' });
  state = reducer(state, { type: 'set-template-param', key: 'slantHeight', value: '5' });
  state = reducer(state, { type: 'set-scale', scale: unitScale('cm') });
  state = reducer(state, { type: 'set-task-kind', kind: 'section' });
  expect(statementText(state)).toMatch(/радиусом 3\sсм\. Образующая равна 5\sсм\./);
  if (state.statement.mode !== 'scene') throw new Error('Expected a linked statement');
  const authored = reducer(state, { type: 'set-scene-statement', nodes: state.statement.nodes });
  expect(statementText(authored)).toBe(statementText(state));
  expect(statementBodyText(state.scene, state.scene.bodies[0], state.scale)).toMatch(/радиусом 3\sсм, а образующая равна 5\sсм/);
});

it('does not turn a redefined or moved axis height into an authored given', () => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
  state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
  const body = state.scene.bodies[0];
  expect(givenRoundBodyHeight(state.scene, body)).toBe('5');
  state = reducer(state, { type: 'set-point-coord', id: 'O1', axis: 'z', value: '7' });
  expect(givenRoundBodyHeight(state.scene, state.scene.bodies[0])).toBeNull();
  expect(statementText(state)).not.toContain('высота равна');
  expect(statementText(state)).toContain('O₁(0; 0; 7)');
  expect(generatedStatementWarning(state)).toBeNull();
});

it('keeps the given height through a renamed axis and switches the stated target coherently', () => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
  state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
  state = reducer(state, { type: 'rename-point', id: 'O1', name: 'T' });
  expect(statementText(state)).toContain('цилиндр OT');
  expect(statementText(state)).toContain('высота равна 5');
  const scene = {
    ...state.scene,
    bodies: [...state.scene.bodies, { id: 'other', kind: 'sphere' as const, center: 'O', radius: { kind: 'expr' as const, value: '3' } }],
  };
  state = { ...state, scene };
  state = reducer(state, { type: 'set-slot-target', key: 'body', value: 'other' });
  expect(statementText(state)).toContain('шар с центром O');
  expect(statementText(state)).not.toContain('цилиндр');
  expect(statementText(state)).not.toContain('высота');
});

for (const template of ['cylinder', 'cone'] as const) {
  it(`states authored axis coordinates instead of an inferred height for a moved ${template}`, () => {
    for (const x of ['0', '3', '1/2'])
      for (const y of ['0', '-2'])
        for (const z of ['4', '√3']) {
          let state = reducer(createInitialState(), { type: 'set-template', id: template });
          state = reducer(state, { type: 'set-task-kind', kind: 'solid-surface-area' });
          const body = state.scene.bodies[0];
          const id = body.kind === 'cylinder' ? body.top : body.kind === 'cone' ? body.apex : '';
          for (const [axis, value] of [
            ['x', x],
            ['y', y],
            ['z', z],
          ] as const) {
            state = reducer(state, { type: 'set-point-coord', id, axis, value });
          }
          expect(statementText(state)).toContain(`(${x}; ${y}; ${z})`);
          expect(statementText(state)).toContain('O(0; 0; 0)');
          expect(statementText(state)).not.toContain('высота равна');
          expect(generatedStatementWarning(state)).toBeNull();
        }
  });
}

it('requires authored givens for dependent axes without promoting their resolved coordinates', () => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
  state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
  state = {
    ...state,
    scene: {
      ...state.scene,
      points: [
        ...state.scene.points.filter((point) => point.id !== 'O1'),
        { id: 'T', name: 'T', role: 'aux', def: { kind: 'coords', x: '6', y: '0', z: '8' } },
        { id: 'O1', name: 'O1', role: 'aux', def: { kind: 'midpoint', a: 'O', b: 'T' } },
      ],
    },
  };
  expect(statementText(state)).not.toContain('O₁(3; 0; 4)');
  expect(generatedStatementWarning(state)).toContain('положение центров оснований O и O₁');
  if (state.statement.mode !== 'scene') throw new Error('Expected linked wording');
  const authored = reducer(state, {
    type: 'set-scene-statement',
    nodes: [...state.statement.nodes, { id: 'given-axis', kind: 'text', text: ' OT = 10, O₁ — середина OT.' }],
  });
  expect(generatedStatementWarning(authored)).toBeNull();
  const plain = reducer(state, { type: 'set-statement-mode', mode: 'plain' });
  expect(generatedStatementWarning(plain)).toBeNull();
});

it('covers radius definitions for a sphere independently of its irrelevant centre position', () => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'sphere' });
  state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
  state = {
    ...state,
    scene: {
      ...state.scene,
      points: [...state.scene.points, { id: 'P', name: 'P', role: 'aux', def: { kind: 'coords', x: '3', y: '4', z: '0' } }],
      bodies: state.scene.bodies.map((body) => ({ ...body, radius: { kind: 'to-point', from: 'O', to: 'P' } })),
    },
  };
  expect(statementText(state)).toContain('O(0; 0; 0), P(3; 4; 0)');
  expect(generatedStatementWarning(state)).toBeNull();
  state = {
    ...state,
    scene: {
      ...state.scene,
      bodies: state.scene.bodies.map((body) => ({
        ...body,
        radius: { kind: 'face-incircle', refs: ['A', 'B', 'C'] },
      })),
    },
  };
  expect(generatedStatementWarning(state)).toContain('определяющей радиус');
});

it('asks only for necessary givens when a cylinder section is fixed by generator fractions', async () => {
  const { LIBRARY } = await import('./library');
  const task = LIBRARY.find((candidate) => candidate.id === 'cylinder-transverse-section')!;
  for (const share of ['0', '1/3', '1/2', '1']) {
    let state = reducer(createInitialState(), { type: 'load-library-task', task });
    state = {
      ...state,
      scene: {
        ...state.scene,
        points: [
          ...state.scene.points.map((point) =>
            point.id === 'O1'
              ? { ...point, def: { kind: 'midpoint' as const, a: 'O', b: 'T' } }
              : point.def.kind === 'side-angle' || point.def.kind === 'on-body'
                ? { ...point, def: { ...point.def, t: share } }
                : point,
          ),
          { id: 'T', name: 'T', role: 'aux', def: { kind: 'coords', x: '3', y: '0', z: '10' } },
        ],
      },
    };
    expect(generatedStatementWarning(state)).toBeNull();
    const volume = { ...state, taskKind: 'solid-volume' as const, slots: { body: [state.scene.bodies[0].id] } };
    expect(generatedStatementWarning(volume)).toContain('положение центров');
    const missingRadius = {
      ...state,
      scene: {
        ...state.scene,
        bodies: state.scene.bodies.map((body) => ({ ...body, radius: { kind: 'to-point' as const, from: 'O', to: 'O1' } })),
      },
    };
    expect(generatedStatementWarning(missingRadius)).toContain('длину радиуса');
    const undefinedPlane = { ...state, slots: { ...state.slots, plane: slotIds(state.slots.plane).slice(0, 2) } };
    expect(generatedStatementWarning(undefinedPlane)).toContain('положение центров');
  }
});

it('refreshes the bounded level-certificate notice after target, plane or definition changes', async () => {
  const { LIBRARY } = await import('./library');
  let state = reducer(createInitialState(), {
    type: 'load-library-task',
    task: LIBRARY.find((task) => task.id === 'cylinder-transverse-section')!,
  });
  const body = state.scene.bodies[0];
  state = {
    ...state,
    scene: {
      ...state.scene,
      bodies: [...state.scene.bodies, { ...body, id: 'second-cylinder' }],
      points: [
        ...state.scene.points.map((point) =>
          point.id === 'O1' ? { ...point, def: { kind: 'midpoint' as const, a: 'O', b: 'T' } } : point,
        ),
        { id: 'T', name: 'T', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '10' } },
      ],
    },
  };
  const warmed = generatedStatementWarning(state);
  expect(warmed).toBeNull();
  expect(generatedStatementWarning({ ...state, slots: { ...state.slots, target: ['second-cylinder'] } })).toContain('положение центров');
  expect(generatedStatementWarning(state)).toBeNull();
  expect(generatedStatementWarning({ ...state, slots: { ...state.slots, plane: ['M', 'M', 'K'] } })).toContain('положение центров');
  expect(generatedStatementWarning(state)).toBeNull();
  const renamed = {
    ...state,
    scene: { ...state.scene, points: state.scene.points.map((point) => ({ ...point, name: `X${point.name}` })) },
  };
  expect(generatedStatementWarning(renamed)).toBeNull();
  const changed = {
    ...state,
    scene: {
      ...state.scene,
      points: state.scene.points.map((point) =>
        point.id === 'M' && (point.def.kind === 'on-body' || point.def.kind === 'side-angle')
          ? { ...point, def: { ...point.def, t: '1/3' } }
          : point,
      ),
    },
  };
  expect(generatedStatementWarning(changed)).toContain('положение центров');
  expect(generatedStatementWarning(state)).toBeNull();
});

it.each([
  ['cylinder-transverse-section', 'on-body', 't', ['0', '1/3', '1/2', '1'], 'доля высоты от нижнего основания равна ', '1/2'],
  ['school-cone-half-height-section', 'side-angle', 't', ['0', '1/3', '1/2', '2/3'], 'доля высоты от основания равна ', '1'],
  ['school-sphere-latitude-section', 'sphere-angle', 'latitude', ['-60', '-15', '0', '30', '60'], 'на широте ', '90'],
] as const)(
  'states the certified section given for %s in a teacher scene',
  async (id, definition, parameter, values, prefix, degenerate) => {
    const { LIBRARY } = await import('./library');
    const task = LIBRARY.find((entry) => entry.id === id)!;
    const loaded = reducer(createInitialState(), { type: 'load-library-task', task });
    const at = (value: string, firstValue = value) => {
      const scene = {
        ...loaded.scene,
        points: loaded.scene.points.map((point) =>
          point.def.kind === definition ? { ...point, def: { ...point.def, [parameter]: point.id === 'M' ? firstValue : value } } : point,
        ),
      };
      const state = { ...loaded, scene };
      return { ...state, statement: createSceneStatement(state) };
    };
    for (const value of values) {
      const state = at(value);
      const text = statementText(state);
      expect(text).toContain(`${prefix}${value.replace('-', '−')}`);
      expect(text).toContain(definition === 'sphere-angle' ? 'попарно различны' : 'трёх различных образующих');
      expect(text).toContain('M, N и K');
      if (definition === 'sphere-angle') expect(text).toContain('горизонтальной плоскости через центр');
      const points = statementParts(state).filter((part) => part.kind === 'reference' && part.reference.kind === 'point');
      expect(points.filter((part) => ['M', 'N', 'K'].includes(part.text))).toHaveLength(3);
      expect(generatedStatementWarning(state)).toBeNull();
    }
    // A moved point at a different level or latitude invalidates the common premise.
    expect(generatedStatementWarning(at(values[1], degenerate))).not.toBeNull();
  },
);

/*
 * A stated size is a given, and a given is written in the magnitude its answer will carry.
 *
 * The three body kinds word the radius differently — «цилиндр OO₁ радиуса 2», «…и радиусом
 * 2» — so the sweep reads whatever follows the word rather than matching one sentence, and
 * it runs every scale against a whole number and a radical: `dimensionalPlain` brackets a
 * compound value, and a rule checked on «2» alone would not see that.
 */
for (const template of ['cylinder', 'cone', 'sphere'] as const) {
  it(`states the sizes of a ${template} in the document's own magnitude`, () => {
    for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, unitScale('cm')]) {
      for (const r of ['2', '√2']) {
        let state = reducer(createInitialState(), { type: 'set-template', id: template });
        state = reducer(state, { type: 'set-template-param', key: 'r', value: r });
        if (template !== 'sphere') state = reducer(state, { type: 'set-template-param', key: 'h', value: '5' });
        state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
        state = reducer(state, { type: 'set-scale', scale });
        const text = statementText(state);
        expect(text.match(/радиус(?:а|ом) ([^,.]+)/)?.[1]).toBe(dimensionalPlain(r, 1, scale));
        if (template !== 'sphere') expect(text).toContain(`высота равна ${dimensionalPlain('5', 1, scale)}`);
      }
    }
  });
}

it('leaves a coordinate of the frame bare while the sizes beside it carry the unit', () => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
  state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
  state = reducer(state, { type: 'set-scale', scale: unitScale('cm') });
  // A redefined axis drops the declared height (D-012) and states the point instead.
  state = reducer(state, { type: 'set-point-coord', id: 'O1', axis: 'z', value: '7' });
  const text = statementText(state);
  const radius = state.scene.bodies[0].radius;
  expect(radius.kind).toBe('expr');
  expect(text).toContain('O₁(0; 0; 7)');
  expect(text).toContain(`радиуса ${dimensionalPlain(radius.kind === 'expr' ? radius.value : '', 1, unitScale('cm'))}`);
  expect(text).not.toContain('высота равна');
});
