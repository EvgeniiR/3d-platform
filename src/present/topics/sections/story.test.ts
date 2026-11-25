import { expect, it } from 'vitest';
import { compile, stateAt } from '../../engine/timeline';
import { cubeFrame } from './cubeFrame';
import { BASE, BRANCHES, OPEN_CUT_ANSWER, STEPS } from './story';

it('keeps the completed cut and the external trace behind their class predictions', () => {
  let state = BASE;
  for (const step of STEPS) {
    const timeline = compile(step.actions, step.entry ?? state);
    if (step.id === 'open-cut') {
      const prediction = stateAt(timeline, timeline.holds[0].at);
      expect(prediction.guess).toBe(1);
      expect(prediction.split).toBe(0);
      expect(prediction.cut).toBe(0);
      expect(timeline.end.split).toBeGreaterThan(0.5);
    }
    if (step.id === 'closed-contour') {
      expect(timeline.holds.map(({ at }) => stateAt(timeline, at).trace)).toEqual([4, 5]);
      expect(timeline.end.trace).toBe(6);
    }
    if (step.id === 'bottom-trace') {
      const prediction = stateAt(timeline, timeline.holds[0].at);
      expect(prediction.extension).toBe(1);
      expect(prediction.trace).toBe(0);
    }
    if (step.id === 'tilt') {
      expect(stateAt(timeline, timeline.holds[0].at).tilt).toBe(0);
      expect(timeline.end.tilt).toBe(1);
    }
    if (step.id === 'fourth') {
      expect(stateAt(timeline, timeline.holds[0].at).tetraAcross).toBe(0);
      expect(timeline.end.tetraFill).toBe(1);
    }
    for (const id of step.branches ?? []) {
      const branch = compile(BRANCHES[id].actions, timeline.end);
      expect(branch.duration).toBeGreaterThan(1);
      expect(branch.start).toEqual(timeline.end);
    }
    state = timeline.end;
  }
});

it('reports only cuts exposed at the teacher’s chosen opening and closes the halves exactly', () => {
  const opened = { ...BASE, guess: 1, split: 0.92, cut: 1 };
  const handle = cubeFrame(opened, 'open-cut').views[0].handles![0];
  const settle = (split: number) => handle.settle!({ ...opened, split });
  const contours = (split: number) => cubeFrame(settle(split).held, 'open-cut').views[0].lines!.filter((line) => line.points.length === 7);
  expect(settle(0.019).held.split).toBe(0);
  expect(contours(0.019)).toHaveLength(0);
  expect(contours(0.35)).toHaveLength(1);
  expect(contours(0.92)).toHaveLength(2);
  expect(settle(0.92).answer).toBe(OPEN_CUT_ANSWER);
  expect(new Set([settle(0.019).answer, settle(0.35).answer, settle(0.92).answer]).size).toBe(3);
});
