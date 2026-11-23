import { describe, expect, it } from 'vitest';
import { advance, compileShow, hold, opening, pressNext, stateOf } from '../../engine/player';
import { reading } from '../../stage/diagram';
import { topic } from './topic';
import { compile, stateAt } from '../../engine/timeline';
import { viewCamera } from '../../stage/diagramGeometry';
import { frame } from './frame';
import { BASE, BRANCHES } from './story';

describe('what a class can read before checking a shortest-path answer', () => {
  it('waits for each exact threshold separately, even when the hand left the fly at the second threshold', () => {
    const sequence = compile(BRANCHES.thresholds.actions, { ...BASE, height: 78 / 25 });
    const [first, second] = sequence.holds;
    expect(sequence.holds).toHaveLength(2);
    const visible = (time: number) => {
      const picture = frame(stateAt(sequence, time), 'move-fly');
      return [...Object.values(picture.rows ?? {}), ...(picture.views[0].labels ?? []).map((label) => label.text)];
    };
    expect(visible(first.at)).not.toContain('78/49');
    expect(visible(first.at)).not.toContain('78/25');
    expect(visible(second.at)).toContain('78/49');
    expect(visible(second.at)).not.toContain('78/25');
    expect(visible(sequence.duration)).toEqual(expect.arrayContaining(['78/49', '78/25']));
  });
  it('lets the class count belt directions before showing the complete matrix', () => {
    const sequence = compile(BRANCHES.count.actions, BASE);
    expect(sequence.holds).toHaveLength(1);
    const held = frame(stateAt(sequence, sequence.holds[0].at), 'compare');
    expect(held.views[0].labels?.map((label) => label.text)).not.toContain('1600');
    const end = frame(sequence.end, 'compare');
    expect(end.views[0].labels?.filter((label) => label.text === '1600')).toHaveLength(2);
  });
  it('measures the visible strip at every height while a released fly returns to the original puzzle', () => {
    const show = compileShow(topic);
    const index = topic.steps.findIndex((step) => step.id === 'move-fly');
    const rest = { ...opening(show), step: index, time: show.timelines[index].duration };
    for (const height of [2, 3.12, 4, 6]) {
      let position = pressNext(show, hold(show, rest, { height }));
      for (let i = 0; i < 20; i++) {
        position = advance(show, position, 0.04);
        const state = stateOf(show, position);
        const rows = frame(state, 'finish').rows!;
        if (state.height === 1) {
          expect(rows).toMatchObject({ three: '42', four: '√1658', five: '40' });
        } else {
          expect(rows.three).toBe(reading(43 - state.height, 2));
          expect(rows.four).toBe(reading(Math.hypot(37, 18 - state.height), 2));
          expect(rows.five).toBe(reading(Math.hypot(31 + state.height, 24), 2));
        }
      }
    }
  });
  it('separates all four material crossings from the fold control and from both endpoints at classroom scales', () => {
    for (const [width, height] of [
      [900, 600],
      [1360, 625],
    ]) {
      const plate = { x: 0, y: 0, width, height };
      let minLink = Infinity,
        minGrip = Infinity;
      for (let i = 0; i <= 100; i++) {
        const picture = frame({ ...BASE, trace: 1, open: i / 100, seams: 4 }, 'fold-back');
        const [paper, control] = picture.views;
        const screen = viewCamera(plate, paper),
          ui = viewCamera(plate, control);
        const [a, b, ...crossings] = paper.points!.map((mark) => screen.project(mark.at));
        const grip = ui.project(control.handles![0].at);
        const gap = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
        expect(crossings).toHaveLength(4);
        minLink = Math.min(minLink, gap(a, crossings[0]), gap(b, crossings[3]));
        minGrip = Math.min(minGrip, ...crossings.map((p) => gap(p, grip)), gap(a, grip), gap(b, grip));
      }
      expect(minLink).toBeGreaterThan(12);
      expect(minGrip).toBeGreaterThan(34);
    }
  });
});
