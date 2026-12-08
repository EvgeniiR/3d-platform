import { describe, expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

describe('affine coordinates in a shared plane of an extrusion', () => {
  it.each([false, true])('finds the base crossing and preserves the requested direction, reversed %s', (reversed) => {
    let scene = templateScene('box', { a: '7/2', b: '5', c: '9' });
    scene = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'B', t: '1/3' } }).scene;
    scene = addPoint(scene, { name: 'V', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }).scene;
    const input = assembleSolveInput({
      scene,
      taskKind: 'segment-plane-ratio',
      slots: {
        from: [reversed ? 'C1' : 'A'],
        to: [reversed ? 'A' : 'C1'],
        plane: { form: 'parallel-plane', refs: reversed ? ['A1', 'V', 'U', 'D'] : ['A1', 'D', 'U', 'V'] },
      },
    });
    const outcome = solve('segment-plane-ratio', { ...input, method: 'coordinate' });
    if (!outcome.ok) throw Error(outcome.error);
    expect(outcome.solution.coordinateFrame).toBe('affine');
    expect(outcome.solution.answerTex).toContain(reversed ? '4:9' : '9:4');
    const [reference, trace, ratio] = outcome.solution.steps;
    expect([reference.id, trace.id, ratio.id]).toEqual(['affine-reference-base-meeting', 'affine-plane-meeting', 'affine-division-ratio']);
    expect(reference.defines).toBe('T');
    expect(reference.lines).toContain(reversed ? 'u=\\dfrac{1}{4}' : 'u=\\dfrac{3}{4}');
    expect(trace.lines).toContain(reversed ? 't=\\dfrac{4}{13}' : 't=\\dfrac{9}{13}');
    expect(trace.lines.join(' ')).toContain(reversed ? '\\overrightarrow{CA}' : '\\overrightarrow{AC}');
    expect(trace.lines.find((line) => line.includes('=\\left(') && line.includes('\\right)=\\left('))).toContain(
      reversed ? '=\\left(1-\\dfrac{3}{4}s;\\ 1-\\dfrac{1}{3}s\\right)' : '=\\left(\\dfrac{3}{4}s;\\ 1-\\dfrac{1}{3}s\\right)',
    );
  });

  it('uses two reference points already in the lateral prism face', () => {
    let scene = templateScene('prism', { n: '3', a: '11/3', h: '7', origin: 'center' });
    scene = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: '2/5' } }).scene;
    const input = assembleSolveInput({
      scene,
      taskKind: 'segment-plane-ratio',
      slots: { from: ['A'], to: ['C1'], plane: { form: 'parallel-plane', refs: ['A1', 'B', 'C', 'U'] } },
    });
    const outcome = solve('segment-plane-ratio', { ...input, method: 'coordinate' });
    if (!outcome.ok) throw Error(outcome.error);
    expect(outcome.solution.answerTex).toContain('5:2');
    expect(outcome.solution.steps.map(({ id }) => id)).toEqual(['affine-plane-meeting', 'affine-division-ratio']);
    expect(outcome.solution.steps[0].lines).toContain('t=\\dfrac{5}{7}');
    expect(outcome.solution.steps[0].lines.join(' ')).toContain('=\\left(-s;\\ 1+\\dfrac{2}{5}s\\right)');
  });

  it('uses a direct trace for a plane given by three points', () => {
    let scene = templateScene('box', { a: '7/2', b: '5', c: '9' });
    scene = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'D', t: '2/3' } }).scene;
    scene = addPoint(scene, { name: 'V', role: 'aux', def: { kind: 'on-line', a: 'C1', b: 'C', t: '2/3' } }).scene;
    const input = assembleSolveInput({
      scene,
      taskKind: 'segment-plane-ratio',
      slots: { from: ['A1'], to: ['C'], plane: ['V', 'U', 'B'] },
    });
    const outcome = solve('segment-plane-ratio', { ...input, method: 'coordinate' });
    if (!outcome.ok) throw Error(outcome.error);
    expect(outcome.solution.answerTex).toContain('11:3');
    expect(outcome.solution.steps[0].id).toBe('affine-reference-base-meeting');
    expect(outcome.solution.steps[1].lines).toContain('t=\\dfrac{11}{14}');
    expect(outcome.solution.steps[1].lines.join(' ')).toContain('=\\left(1-\\dfrac{3}{5}s;\\ \\dfrac{1}{3}-\\dfrac{1}{3}s\\right)');
  });
});
