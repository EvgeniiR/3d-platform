import { describe, expect, it } from 'vitest';
import { advance, choose, closeBranch, compileShow, hold, openBranch, opening, pressNext, shellOf, stateOf } from '../../engine/player';
import { reading } from '../../stage/diagram';
import { topic } from './topic';
import { compile, stateAt } from '../../engine/timeline';
import { viewCamera } from '../../stage/diagramGeometry';
import { frame } from './frame';
import { FIRST_TIE, SECOND_TIE, fly, foldedPrefix, foldedRoute } from './model';
import { auditCandidate, WALL_NAMES } from './proofDiagrams';
import { BASE, BRANCHES } from './story';

describe('what a class can read before checking a shortest-path answer', () => {
  it('waits for each exact threshold separately, even when the hand left the fly at the second threshold', () => {
    const sequence = compile(BRANCHES.thresholds.actions, { ...BASE, height: 78 / 25 });
    const [first, second] = sequence.holds;
    expect(sequence.holds).toHaveLength(2);
    const visible = (time: number) => {
      const picture = frame(stateAt(sequence, time), 'move-fly', 'thresholds');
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
    const held = frame(stateAt(sequence, sequence.holds[0].at), 'compare', 'count');
    expect(held.views[2].labels?.filter((label) => label.opacity !== 0).map((label) => label.text)).not.toContain('1600');
    const end = frame(sequence.end, 'compare', 'count');
    expect(end.views[2].labels?.filter((label) => label.text === '1600')).toHaveLength(2);
  });
  it('keeps a selected strip through Check, exposes all 28 candidates and restores the parent on Return', () => {
    const show = compileShow(topic);
    const step = topic.steps.findIndex(({ id }) => id === 'compare');
    const parent = { ...opening(show), entering: undefined, step, time: show.timelines[step].duration };
    let pos = advance(show, openBranch(show, parent, 'count'), 2);
    pos = choose(show, pos, { firstWall: 2 });
    pos = choose(show, pos, { continuation: 5 });
    expect(shellOf(show, pos).answer).toBeNull();
    const heldState = stateOf(show, pos);
    expect(heldState).toMatchObject({ firstWall: 2, continuation: 5, reveal: 0 });
    const held = frame(heldState, 'compare', 'count');
    expect(held.rows).toEqual({});
    expect(held.instruction).toBeUndefined();
    expect(held.views[1].lines?.some((line) => line.tone === 'red')).toBe(false);
    expect(held.views[1].labels?.some(({ text }) => text === 'X')).toBe(false);
    expect(held.views[0].labels?.some(({ text }) => text === 'X')).toBe(false);
    pos = advance(show, pressNext(show, pos), 3);
    expect(stateOf(show, pos)).toMatchObject({ firstWall: 2, continuation: 5, reveal: 1 });
    for (let firstWall = 0; firstWall < 4; firstWall++)
      for (let continuation = 0; continuation < 7; continuation++) {
        const selected = choose(show, choose(show, pos, { firstWall }), { continuation });
        const picture = frame(stateOf(show, selected), 'compare', 'count');
        const candidate = auditCandidate(firstWall, continuation);
        const verdict = shellOf(show, selected).answer;
        const [room, paper, row] = picture.views;
        const cross = (view: typeof room) => view.labels?.filter((label) => String(label.text).startsWith('C')) ?? [];
        const exit = paper.labels?.find(({ text }) => text === 'X');
        const gap = paper.lines?.find(({ tone }) => tone === 'red');
        expect(picture.rows?.square).toBe(String(candidate.length2));
        expect(picture.views[1].faces).toHaveLength(candidate.strip.net.faces.length);
        expect(row.labels?.filter(({ text }) => WALL_NAMES.includes(String(text))).map(({ text }) => text)).toEqual([
          WALL_NAMES[firstWall],
        ]);
        expect(cross(room).map((label) => label.text)).toEqual(cross(paper).map((label) => label.text));
        if (candidate.valid) {
          expect(verdict).toMatchObject({ values: [candidate.length2] });
          expect(exit).toBeUndefined();
          expect(gap).toBeUndefined();
          expect(picture.instruction).toBe('Найдите на комнате и развёртке те же точки A, B и переходы через рёбра.');
          expect(cross(room).map((label) => label.at)).toEqual(foldedRoute(candidate, 0).route.slice(1, -1));
          expect(cross(paper).map((label) => label.at)).toEqual(candidate.points.slice(1, -1).map(([u, v]) => [u, v, 0]));
        } else {
          expect(verdict).toContain('X');
          const prefix = foldedPrefix(candidate)!;
          expect(cross(room)).toHaveLength(0);
          expect(gap?.dashed).toBe(true);
          expect(exit?.at).toEqual(gap?.points[0]);
          const spatialExit = room.labels!.find(({ text }) => text === 'X')!;
          expect(spatialExit.at).toEqual(prefix.route.at(-1));
          const camera = viewCamera({ x: 0, y: 0, width: 900, height: 500 }, room);
          const y = camera.project(spatialExit.at)[1] + spatialExit.offset![1];
          expect(Math.abs(y - camera.project(fly(1))[1])).toBeGreaterThanOrEqual(21.9);
          expect(room.lines?.find(({ width }) => width === 4.3)?.points).toEqual(prefix.route);
          expect(room.lines?.filter(({ tone }) => tone === 'red').map(({ points }) => points)).toEqual(prefix.edges);
          expect(picture.instruction).toBe(
            'Найдите X на комнате и развёртке. До X путь идёт по граням. Красный штриховой участок выходит за край полосы.',
          );
        }
        for (const view of [room, paper]) {
          for (const endpoint of ['A', 'B']) expect(view.labels?.some(({ text }) => text === endpoint)).toBe(true);
        }
      }
    expect(closeBranch(show, pos)).toEqual(parent);
  });
  it('shows both developments at each exact tie and keeps the transfer length behind its branch', () => {
    for (const [height, first, second] of [
      [FIRST_TIE, 4, 5],
      [SECOND_TIE, 3, 4],
    ]) {
      const picture = frame({ ...BASE, height, trace: 1, reveal: 1 }, 'move-fly');
      expect(picture.views.slice(1, -1).map((view) => view.faces?.length)).toEqual([first, second]);
      expect(picture.choices?.[0].options.filter((option) => option.selected)).toHaveLength(1);
    }
    const workspace = { ...BASE, open: 1, trace: 1, reveal: 1 };
    expect(frame(workspace, 'workspace').rows?.ceilingLength).toBeUndefined();
    expect(frame({ ...workspace, proof: 1 }, 'workspace', 'dimensions').rows?.ceilingLength).toBe('35/4');
  });
  it('restores the original height after the experiment and opens the folded route in the summary', () => {
    const show = compileShow(topic);
    const index = topic.steps.findIndex((step) => step.id === 'move-fly');
    const rest = { ...opening(show), entering: undefined, step: index, time: show.timelines[index].duration };
    for (const height of [2, 3.12, 4, 6]) {
      const experiment = hold(show, rest, { height });
      const rows = frame(stateOf(show, experiment), 'move-fly').rows;
      expect(rows).toMatchObject({
        three: reading(43 - height, 2),
        four: reading(Math.hypot(37, 18 - height), 2),
        five: reading(Math.hypot(31 + height, 24), 2),
      });
      const proof = advance(show, pressNext(show, experiment), 2);
      const summary = advance(show, pressNext(show, proof), 2);
      const state = stateOf(show, summary);
      expect(state).toMatchObject({ height: 1, open: 1 });
      expect(frame(state, 'finish').rows).toMatchObject({ three: '42', four: '√1658', five: '40' });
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
