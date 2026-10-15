import { describe, expect, it } from 'vitest';
import { vDot, vEq, vIsZero, vSub, v3int } from '../math/vec3';
import { radIsZero } from '../math/rad';
import { createInitialState, reducer, type Action, type AppState } from '../app/store';
import { getMethodOptions } from './methods';
import { solutionQuestion } from './question';
import { solveSchool } from './school';
import { planeOfSlot, solve } from './solvers';
import { threePointPlaneOnly, type Pt, type SlotValue, type SolveInput } from './types';
import { assembleSolveInput } from '../tasks/taskSolveInput';

/**
 * The solver's side of a plane field (D-097): a plane given by parallelism reaches every
 * method as its construction (`GivenPlane`), a field of three points keeps reaching it as it
 * always did, and a method that has not learned a form refuses it in its own words instead of
 * reading three points it was not given.
 */

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

const idOf = (state: AppState, name: string): string => state.scene.points.find((point) => point.name === name)?.id ?? '';

/** A cube with K the midpoint of AB and L the midpoint of BC. */
function cube() {
  const start = createInitialState();
  const mid = (a: string, b: string): Action => ({
    type: 'add-derived-point',
    def: { kind: 'midpoint', a: idOf(start, a), b: idOf(start, b) },
  });
  const state = run(start, mid('A', 'B'), mid('B', 'C'));
  const [k, l] = state.scene.points.slice(-2).map((point) => point.id);
  return { state, k, l, id: (name: string) => idOf(state, name) };
}

/** The input the workspace builds for this state, through the same pipeline. */
function inputOf(state: AppState, slots: Record<string, SlotValue> = state.slots): SolveInput {
  return assembleSolveInput({ ...state, slots });
}

describe('planeOfSlot', () => {
  it('reads a field of three points as it always was, for every hand-built input', () => {
    const at = (name: string, x: number, y: number, z: number): Pt => ({ id: name, name, position: v3int(x, y, z) });
    const input: SolveInput = { slots: { plane: [at('A', 0, 0, 0), at('B', 1, 0, 0), at('C1', 0, 1, 1)] } };
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw new Error(given);
    expect(given.form).toBe('points');
    expect(given.through.map((point) => point.name)).toEqual(['A', 'B', 'C1']);
    expect(given.lines).toEqual([]);
    expect(given.parallelTo).toBeNull();
    expect(given.name).toEqual({ display: 'ABC₁', tex: 'ABC_{1}' });
    for (const point of given.through) expect(radIsZero(vDot(given.plane.normal, vSub(point.position, given.plane.point)))).toBe(true);

    const collinear: SolveInput = { slots: { plane: [at('A', 0, 0, 0), at('B', 1, 0, 0), at('C', 2, 0, 0)] } };
    expect(typeof planeOfSlot(collinear, 'plane')).toBe('string');
  });

  it('reads a plane given by parallelism as its construction', () => {
    const { state, k, l, id } = cube();
    const input = inputOf(state, { plane: { refs: [k, l, id('B'), id('B1')], form: 'parallel-line' } });
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw new Error(given);
    expect(given.form).toBe('parallel-line');
    // The field's points are the ones the plane passes through; the line is its premise.
    expect(input.slots.plane.map((point) => point.id)).toEqual([k, l]);
    expect(given.through.map((point) => point.id)).toEqual([k, l]);
    expect(given.lines.map((line) => line.map((point) => point.name))).toEqual([['B', 'B1']]);
    expect(given.name.display).toBe(`(${given.through[0].name}, ${given.through[1].name} ∥ BB₁)`);
    expect(given.name.tex).toContain('\\parallel BB_{1}');
    // Exact: both points on the plane, the direction across its normal.
    const [p, q] = given.through.map((point) => point.position);
    const [a, b] = given.lines[0].map((point) => point.position);
    expect(radIsZero(vDot(given.plane.normal, vSub(q, p)))).toBe(true);
    expect(radIsZero(vDot(given.plane.normal, vSub(b, a)))).toBe(true);
    expect(vIsZero(given.plane.normal)).toBe(false);
    expect(vEq(given.plane.point, p)).toBe(true);
  });
});

describe('solve() for a plane given by parallelism', () => {
  it('refuses it in a field that keeps three points, before any method', () => {
    const { state, k, l, id } = cube();
    const slots = { line: [id('A'), id('C1')], plane: { refs: [k, l, id('B'), id('B1')], form: 'parallel-line' as const } };
    const input = inputOf(run(state, { type: 'set-task-kind', kind: 'angle-line-plane' }), slots);
    for (const method of ['coordinate', 'synthetic', 'traces'] as const) {
      expect(solve('angle-line-plane', { ...input, method })).toEqual({ ok: false, error: threePointPlaneOnly({ label: 'Плоскость' }) });
    }
  });

  it("refuses a construction that fixes no plane by the resolution's own sentence, whatever the method", () => {
    const { state, k, l, id } = cube();
    // KL ∥ AC: through K and L pass many planes parallel to AC.
    const parallel = inputOf(state, { plane: { refs: [k, l, id('A'), id('C')], form: 'parallel-line' } });
    // AB passes through K: it lies in any plane through K and L that contains its direction.
    const lying = inputOf(state, { plane: { refs: [k, l, id('A'), id('B')], form: 'parallel-line' } });
    for (const method of ['coordinate', 'synthetic', 'traces'] as const) {
      const one = solve('section', { ...parallel, method });
      expect(one.ok).toBe(false);
      if (!one.ok) expect(one.error).toMatch(/^Прямые .+ и AC параллельны/);
      const two = solve('section', { ...lying, method });
      expect(two.ok).toBe(false);
      if (!two.ok) expect(two.error).toMatch(/^Прямая AB лежит в плоскости через/);
    }
  });

  it('each method answers for itself: coordinates, traces and the geometric method solve the form', () => {
    const { state, k, l, id } = cube();
    const built = run(state, { type: 'add-section', plane: { refs: [k, l, id('B'), id('B1')], form: 'parallel-line' } });
    const asked = run(built, { type: 'set-task-from-section', id: built.scene.sections[0].id });
    const options = getMethodOptions('section', inputOf(asked));
    const reason = (method: string) => options.find((option) => option.method === method)?.reason;
    // K and L share the base; BB₁ lies in the planes of the side faces through them.
    for (const method of ['coordinate', 'traces']) {
      expect(reason(method), method).toBeUndefined();
      expect(options.find((option) => option.method === method)?.available, method).toBe(true);
    }
    // The geometric method argues this section from its traces and is within the length limit (`sectionLimit.test.ts`).
    expect(options.find((option) => option.method === 'synthetic')?.available).toBe(true);
    expect(reason('synthetic')).toBeUndefined();
    // It locates every corner by the construction and prints the same area as the coordinates.
    const area = (method: 'coordinate' | 'synthetic') => {
      const outcome =
        method === 'synthetic' ? solveSchool('section', inputOf(asked), 'synthetic') : solve('section', { ...inputOf(asked), method });
      if (!outcome.ok) throw new Error(outcome.error);
      return outcome.solution.answerTex;
    };
    expect(area('synthetic')).toBe(area('coordinate'));
  });

  it('names the plane in the question as the field names it', () => {
    const { state, k, l, id } = cube();
    const input = inputOf(state, { plane: { refs: [k, l, id('B'), id('B1')], form: 'parallel-line' } });
    const [kName, lName] = input.slots.plane.map((point) => point.name);
    expect(solutionQuestion('section', input, '')).toBe(`Сечение плоскостью (${kName}, ${lName} ∥ BB₁)`);
  });

  it('leaves every three-point section task exactly as it was', () => {
    const { state, id } = cube();
    const built = run(state, { type: 'add-section', plane: { refs: [id('A'), id('B'), id('C1')] } });
    const asked = run(built, { type: 'set-task-from-section', id: built.scene.sections[0].id });
    const input = inputOf(asked);
    expect(input.planes).toEqual({});
    const outcome = solve('section', input);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.solution.question).toBe('Сечение плоскостью ABC₁');
  });
});
