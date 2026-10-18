import { describe, expect, it } from 'vitest';
import { v3int, type V3 } from '../math/vec3';
import { inTaskPlaneOrder } from './planeNameOrder';
import type { Pt, Solution } from './types';

const pt = (name: string, position: V3): Pt => ({ id: name, name, position });
const A = pt('A', v3int(0, 0, 0)),
  B = pt('B', v3int(1, 0, 0)),
  C = pt('C', v3int(0, 1, 0)),
  D1 = pt('D1', v3int(0, 1, 1));

const solution = (...lines: string[]): Solution =>
  ({
    question: '',
    method: 'synthetic',
    answerTex: '',
    steps: [{ title: lines[0], lines, note: lines[0], cues: [{ kind: 'point', at: v3int(0, 0, 0), label: 'CBA', color: 'a' }] }],
  }) as unknown as Solution;

describe('the order a task writes a plane in', () => {
  const input = { planeNames: [[A, B, C]], faces: [] };
  it('replaces another cyclic order of the letters in titles, formulas, notes and cue labels', () => {
    const [step] = inTaskPlaneOrder(solution('Area CBA', 'S_{BCA}=1'), input).steps;
    expect(step.title).toBe('Area ABC');
    expect(step.lines[1]).toBe('S_{ABC}=1');
    expect(step.note).toBe('Area ABC');
    expect(step.cues[0]).toMatchObject({ label: 'ABC' });
  });
  it('keeps the name the task writes, an angle named from its vertex, a longer run and other letters', () => {
    const text = 'ABC \\angle BAC ∠CAB ABCD ABD';
    expect(inTaskPlaneOrder(solution(text), input).steps[0].lines[0]).toBe(text);
  });
  it('writes an index in the spelling of the run it replaces', () => {
    const indexed = { planeNames: [[A, D1, C]], faces: [] };
    const [step] = inTaskPlaneOrder(solution('S_{CD_{1}A}', 'CD₁A'), indexed).steps;
    expect(step.lines).toEqual(['S_{AD_{1}C}', 'AD₁C']);
  });
  it('does not rename a source that does not go round the face it spells', () => {
    const square = [A, B, pt('E', v3int(1, 1, 0)), C];
    const crossed = { planeNames: [[A, B, C, square[2]]], faces: [square.map((p) => p.position)] };
    expect(inTaskPlaneOrder(solution('ACEB'), crossed).steps[0].lines[0]).toBe('ACEB');
  });
});

describe('the rewrite is display only', () => {
  it('leaves its input, the answer, the figure cues and every step view untouched', () => {
    const input = { planeNames: [[A, B, C]], faces: [] };
    const original = {
      ...solution('Area CBA'),
      answerTex: 'S = CBA',
    } as Solution;
    const frozen = JSON.stringify(original);
    const rewritten = inTaskPlaneOrder(original, input);
    expect(JSON.stringify(original)).toBe(frozen);
    expect(rewritten.answerTex).toBe(original.answerTex);
    expect(rewritten.steps[0].cues[0]).toMatchObject({
      kind: 'point',
      at: original.steps[0].cues[0].kind === 'point' ? original.steps[0].cues[0].at : null,
    });
    expect(inTaskPlaneOrder(rewritten, input)).toEqual(rewritten);
  });
});
