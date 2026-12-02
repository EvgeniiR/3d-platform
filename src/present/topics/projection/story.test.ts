import { describe, expect, it } from 'vitest';
import english from '../../../i18n/en.json';
import { compile, stateAt, type Timeline } from '../../engine/timeline';
import { advance, compileShow, goToPart, opening, pressBack, pressNext, settle, shellOf, stateOf } from '../../engine/player';
import { caption, rangeOf } from './claims';
import { sunNameRoom } from './model';
import { HOME, PYRAMID_SUN } from './story';
import { topic } from './topic';

const catalog: Record<string, string> = english;
const show = compileShow(topic);
const wordsOf = (actions: (typeof topic.steps)[number]['actions']) =>
  actions
    .flatMap((action) => (action.kind === 'say' || action.kind === 'ask' || action.kind === 'hold' ? [action.text ?? null] : []))
    .filter((text) => text !== null);

describe('the projection story', () => {
  it('fits its limits: eighteen presses, three of them for a guess, and four minutes', () => {
    const holds = show.timelines.reduce((sum, timeline) => sum + timeline.holds.length, 0);
    expect(topic.steps.length - 1 + holds).toBe(18);
    const seconds = show.timelines.reduce((sum, timeline) => sum + timeline.duration, 0);
    expect(seconds).toBeLessThan(240);
  });

  it('keeps three parts in order, and asks the same question first and last', () => {
    const parts = topic.steps.map((step) => step.part);
    expect(parts).toEqual([...parts].sort((a, b) => a - b));
    expect(new Set(parts)).toEqual(new Set(topic.parts.keys()));
    expect(topic.steps.at(-1)!.question).toBe(topic.steps[0].question);
  });

  it('opens each heading on its own prepared question and rewinds to that frame', () => {
    const openingRest = opening(show);
    const entries = [
      { id: 'open', question: topic.steps[0].question, setup: { ink: 1, sunVis: 0, table: 0 } },
      { id: 'len', question: 'Тень ребра такой же длины, как ребро?', setup: { fLen: 1, sunVis: 1, table: 0, grip: 0 } },
      {
        id: 'trap',
        question: 'На листе прямые пересекаются. А на самом деле?',
        setup: { fTrap: 1, trapRay: 0, real: 0, row_cross: 0, row_ratio: 1, grip: 0 },
      },
    ];
    const dirty = settle(show, { ...openingRest, step: 3, time: show.timelines[3].duration }, { u: 0.5, v: 0.2 }, 'A dragged answer.');
    entries.forEach(({ id, question, setup }, part) => {
      const start = goToPart(show, openingRest, part);
      expect(goToPart(show, dirty, part)).toEqual(start);
      expect(shellOf(show, start)).toMatchObject({
        stepId: id,
        part,
        entering: true,
        question,
        questionOpacity: 1,
        answer: null,
        progress: [0, 0, 0],
        canGoBack: false,
      });
      expect(stateOf(show, start)).toMatchObject(setup);
      const playing = pressNext(show, start);
      expect(stateOf(show, playing)).toEqual(stateOf(show, start));
      expect(pressNext(show, playing)).toBe(playing);
      const stop = advance(show, playing, 100);
      expect(advance(show, pressBack(show, stop), 100)).toEqual(start);
    });
  });

  it('keeps the linear transitions before the prepared questions', () => {
    for (const part of [1, 2]) {
      const entry = goToPart(show, opening(show), part);
      const previous = { ...opening(show), step: entry.step - 1, time: show.timelines[entry.step - 1].duration };
      const playing = pressNext(show, previous);
      expect(playing.time).toBe(0);
      expect(entry.time).toBeGreaterThan(playing.time);
      expect(advance(show, pressBack(show, advance(show, playing, 100)), 100).step).toBe(previous.step);
    }
  });

  it('gives every step an id of its own and an answer at its end', () => {
    expect(new Set(topic.steps.map((step) => step.id)).size).toBe(topic.steps.length);
    for (const timeline of show.timelines) expect(timeline.answers.at(-1)?.text).toBeTruthy();
  });

  it('offers only branches that exist, and uses all of them', () => {
    const offered = topic.steps.flatMap((step) => step.branches ?? []);
    expect([...offered].sort()).toEqual(Object.keys(topic.branches).sort());
  });

  it('compiles every branch over the rest of its step', () => {
    topic.steps.forEach((step, index) => {
      for (const id of step.branches ?? []) {
        const start = show.timelines[index].end;
        const branch = compile(topic.branches[id].actions, start);
        expect(stateAt(branch, 0)).toEqual(start);
      }
    });
  });

  it('starts at the first frame of the show', () => {
    expect(opening(show).step).toBe(0);
  });

  it('gives the hexagon as an example, and so does not deny what the table keeps for figures parallel to the sheet', () => {
    const hexagon = wordsOf(topic.steps.find((step) => step.id === 'hex')!.actions).at(-1)!;
    expect(hexagon).toMatch(/^Например,/);
    expect(catalog[hexagon]).toMatch(/, for one:/);
  });

  it('has reviewed English for every sentence on the screen', () => {
    const sources = [
      topic.title,
      ...topic.parts,
      topic.table.condition,
      ...topic.table.columns.flatMap((column) => [
        column.title,
        ...column.rows.flatMap((row) => [row.name, ...(row.note ? [row.note] : [])]),
      ]),
      ...topic.steps.flatMap((step) => [step.question, ...wordsOf(step.actions)]),
      ...Object.values(topic.branches).flatMap((branch) => [branch.label, branch.question, ...wordsOf(branch.actions)]),
    ];
    expect(sources.filter((source) => !catalog[source]?.trim())).toEqual([]);
  });
});

/** How fast a class reads from a distance. */
const CHARS_PER_SECOND = 14;
/** The answer comes up over this long, and only then can it be read. */
const COMING_UP = 0.4;
/** The time a sentence needs in the longer of its two languages. */
const readingOf = (text: string | null) => (text === null ? 0 : Math.max(text.length, catalog[text]?.length ?? 0) / CHARS_PER_SECOND);

describe('the rules of the story', () => {
  const walksOf = (timeline: Timeline) => timeline.segments.filter((segment) => 'points' in segment);
  const longWalks = (timeline: Timeline) => walksOf(timeline).filter((walk) => walk.end - walk.start > 1.2);
  const spoken = (timeline: Timeline) => timeline.answers.filter((answer) => answer.text !== null);
  const lastAnswer = (timeline: Timeline) => spoken(timeline).at(-1)!.time;
  const stepIndex = (id: string) => topic.steps.findIndex((step) => step.id === id);
  const timelineOf = (id: string) => show.timelines[stepIndex(id)];
  const isOn = (id: string, row: string) =>
    timelineOf(id).segments.some((segment) => 'key' in segment && segment.key === `lit_${row}` && segment.to === 1);
  const steps = topic.steps.map((step, index) => [step.id, index] as const).slice(1);

  it('stays under four minutes with its pauses', () => {
    const seconds = show.timelines.reduce((sum, timeline) => sum + timeline.duration, 0);
    expect(seconds + 14 * 3.3 + 4).toBeLessThan(240);
  });

  it('brings every row of the table in the end, each from a point of the scene', () => {
    const end = show.timelines.at(-1)!.end;
    for (const row of topic.table.columns.flatMap((column) => column.rows)) expect(end[`row_${row.id}`]).toBe(1);
  });

  it.each(steps)('has no dead air inside %s', (_id, index) => {
    const timeline = show.timelines[index];
    const beats = [
      ...timeline.segments.filter((segment) => segment.end > segment.start).map((segment) => [segment.start, segment.end] as const),
      // A sentence being read is not dead air: the frame stands still for it on purpose.
      ...timeline.answers.map((answer) => [answer.time, answer.time + 0.45 + readingOf(answer.text)] as const),
      ...timeline.questions.map((question) => [question.time, question.time + 0.35] as const),
    ].sort((a, b) => a[0] - b[0]);
    let end = 0;
    let idle = 0;
    for (const [from, to] of beats) {
      idle = Math.max(idle, from - end);
      end = Math.max(end, to);
    }
    expect(idle).toBeLessThanOrEqual(2.4);
  });

  it.each(steps)('asks %s before the frame starts to answer', (_id, index) => {
    const timeline = show.timelines[index];
    expect(timeline.questions.length).toBeGreaterThan(0);
    expect(timeline.questions[0].time).toBeLessThanOrEqual(lastAnswer(timeline));
    for (const walk of longWalks(timeline)) expect(walk.start).toBeGreaterThanOrEqual(timeline.questions.at(-1)!.time);
  });

  it.each(steps)('stops the sun in %s before the answer, and moves no world while it walks', (id, index) => {
    const timeline = show.timelines[index];
    for (const walk of walksOf(timeline)) {
      if (id !== 'base') expect(walk.end).toBeLessThanOrEqual(lastAnswer(timeline) + 1e-9);
      for (const [from, to] of timeline.moves) expect(to <= walk.start || from >= walk.end).toBe(true);
    }
  });

  it.each(['len', 'ang', 'line', 'par', 'ratio'])('asks %s only when the scene is ready', (id) => {
    const timeline = timelineOf(id);
    // `par` turns back to the sheet once its sun has walked, for the answer: that move belongs to the answer, not to the opening.
    const walked = id === 'par' ? longWalks(timeline).at(-1)!.end : Infinity;
    for (const [from, to] of timeline.moves) if (from < walked) expect(to).toBeLessThanOrEqual(timeline.questions[0].time + 1e-9);
  });

  it('ends every walk of a step the hand can touch inside the range of the hand', () => {
    topic.steps.forEach((step, index) => {
      if (!step.drag) return;
      const range = rangeOf(step.id);
      const { u, v } = show.timelines[index].end;
      expect(u >= range.u0 && u <= range.u1 && v >= range.v0 && v <= range.v1).toBe(true);
    });
  });

  it.each(['rays', 'len', 'ang', 'line', 'par', 'ratio', 'base'])('walks the sun for 2.5 to 4.5 seconds in %s', (id) => {
    const seconds = longWalks(timelineOf(id)).reduce((sum, walk) => sum + walk.end - walk.start, 0);
    expect(seconds).toBeGreaterThanOrEqual(2.5);
    expect(seconds).toBeLessThanOrEqual(4.5);
  });

  it('keeps the sun at home at rest, and at the sun of the pyramid afterwards', () => {
    for (let index = 2; index < stepIndex('base'); index++) {
      if (topic.steps[index].id === 'hex') continue;
      expect([show.timelines[index].end.u, show.timelines[index].end.v]).toEqual([...HOME]);
    }
    for (const id of ['base', 'centre', 'edges']) expect([timelineOf(id).end.u, timelineOf(id).end.v]).toEqual([...PYRAMID_SUN]);
  });

  // Nothing lets the teacher hold a caption that replaces itself: Next in the middle of a step skips to the end.
  it.each([
    ...topic.steps.map((step, index) => [step.id, show.timelines[index]] as const),
    ...Object.entries(topic.branches).map(([id, branch]) => [id, compile(branch.actions, show.timelines[0].end)] as const),
  ])('leaves every caption of %s on the screen long enough to be read before it replaces itself', (_id, timeline) => {
    timeline.answers.forEach((said, i) => {
      const after = timeline.answers[i + 1];
      if (said.text === null || !after || after.text?.startsWith(said.text)) return;
      expect({ text: said.text, seconds: after.time - said.time - COMING_UP }).toEqual({
        text: said.text,
        seconds: expect.toSatisfy((seconds: number) => seconds >= readingOf(said.text)),
      });
    });
  });

  it('shows the ring of the disc at the rests where the sun can be taken, and only there', () => {
    topic.steps.forEach((step, index) => expect(show.timelines[index].end.grip).toBe(step.drag ? 1 : 0));
    const pulses = show.timelines.filter((timeline) =>
      timeline.segments.some((segment) => 'key' in segment && segment.key === 'gripPulse'),
    );
    expect(pulses).toHaveLength(1);
  });

  it('leaves the window to the picture until the first row of the table flies in', () => {
    const first = topic.steps.findIndex((step) => show.timelines[topic.steps.indexOf(step)].end.row_len === 1);
    expect(topic.steps[first].id).toBe('len');
    show.timelines.forEach((timeline, index) => expect(timeline.end.table).toBe(index < first ? 0 : 1));
    // It comes with that row, and not before it: the rest of the time the picture has the window.
    const moves = timelineOf('len').segments.filter(
      (segment) => 'key' in segment && (segment.key === 'row_len' || segment.key === 'table'),
    );
    expect(moves).toHaveLength(2);
    expect(moves[0].start).toBe(moves[1].start);
    expect(stateAt(timelineOf('len'), moves[0].start).table).toBe(0);
  });

  it.each(['ang', 'line', 'par', 'ratio', 'trap', 'hex'])(
    'opens %s with one move of the camera at most, before the question, and then stands',
    (id) => {
      const timeline = timelineOf(id);
      const camera = ['level', 'fan', 'ribbons', 'ladder'];
      const moves = timeline.segments.filter((segment) => 'key' in segment && camera.includes(segment.key));
      const starts = [...new Set(moves.map((segment) => segment.start))];
      // `par` shows its reason from aside and its result on the sheet: one more move, after the walk and before the answer.
      expect(starts).toHaveLength(id === 'par' ? 2 : 1);
      expect(moves[0].end).toBeLessThanOrEqual(timeline.questions[0].time);
      if (id === 'par') {
        const back = moves.filter((segment) => segment.start === starts[1]);
        expect(back[0].start).toBeGreaterThanOrEqual(longWalks(timeline).at(-1)!.end - 1e-9);
        expect(back[0].end).toBeLessThanOrEqual(lastAnswer(timeline) + 1e-9);
      }
    },
  );

  it('keeps the tags of `len` down after the landing until they have faded: no blink', () => {
    const timeline = timelineOf('len');
    let back = 0;
    for (let time = 0; time <= timeline.duration; time += 0.02) {
      const state = stateAt(timeline, time);
      if (state.lenBack !== back) expect(state.fLen).toBe(0);
      back = state.lenBack;
    }
    expect(back).toBe(1);
  });

  it('comes close for the part about what is kept and for the construction, and only by a move of the camera', () => {
    const close = topic.steps.filter((_, index) => show.timelines[index].end.close === 1).map((step) => step.id);
    expect(close).toEqual(['len', 'ang', 'hex', 'line', 'par', 'ratio', 'centre', 'edges']);
    for (const id of ['len', 'centre']) {
      const timeline = timelineOf(id);
      const move = timeline.segments.find((segment) => 'key' in segment && segment.key === 'close')!;
      expect(timeline.moves.some(([from, to]) => from <= move.start + 1e-9 && to >= move.end - 1e-9)).toBe(true);
    }
  });

  // A class that has read the line stares at what stands still: the time stays for the reading, and something true keeps moving in it.
  it.each(steps)('leaves nothing standing still for more than three seconds inside %s', (_id, index) => {
    const timeline = show.timelines[index];
    const moving = [
      ...timeline.segments.filter((segment) => segment.end > segment.start).map((segment) => [segment.start, segment.end] as const),
      // Words that change are something happening; a sentence that merely stands is not.
      ...[...timeline.answers, ...timeline.questions].map((words) => [words.time, words.time + 0.35] as const),
    ].sort((a, b) => a[0] - b[0]);
    const lastSaid = spoken(timeline).at(-1)!.time;
    let end = 0;
    let longest = 0;
    for (const [from, to] of moving) {
      if (from > lastSaid) break;
      longest = Math.max(longest, from - end);
      end = Math.max(end, to);
    }
    expect(Math.max(longest, lastSaid - end)).toBeLessThanOrEqual(3);
  });

  it('stops for a guess at the hexagon, the trap and the centre, and only there', () => {
    expect(topic.steps.filter((_, index) => show.timelines[index].holds.length).map((step) => step.id)).toEqual(['hex', 'trap', 'centre']);
    for (const branch of Object.values(topic.branches)) expect(branch.actions.some((action) => action.kind === 'hold')).toBe(false);
  });

  it.each(['hex', 'trap', 'centre'])('holds nothing of the answer in the frame where %s waits', (id) => {
    const timeline = timelineOf(id);
    const { at, text } = timeline.holds[0];
    const state = stateAt(timeline, at);
    const before = show.timelines[stepIndex(id) - 1].end;
    // No row, mark or word of the answer has come: everything the step adds to the table or the scene comes after the press.
    expect(timeline.answers.filter((said) => said.time <= at)).toEqual([]);
    for (const key of Object.keys(state).filter((name) => name.startsWith('row'))) expect(state[key]).toBe(before[key]);
    for (const key of ['fDiag', 'diagRay', 'fPoint', 'trapRay', 'real', 'pRay', 'pMid', 'perp', 'pMed', 'pO', 'two'])
      expect(state[key]).toBe(0);
    expect(text).not.toBe(topic.steps[stepIndex(id)].question);
  });

  it('takes the name of the sun away while a row flies, while the cube is turned, and at the midpoint, and only then', () => {
    show.timelines.forEach((timeline) => {
      expect(sunNameRoom(timeline.end) === 1).toBe(timeline.end.turn === 0 && timeline.end.fMid === 0);
    });
    const ang = timelineOf('ang');
    const flight = ang.segments.find((segment) => 'key' in segment && segment.key === 'row_flat')!;
    expect(sunNameRoom(stateAt(ang, (flight.start + flight.end) / 2))).toBe(0);
    expect(sunNameRoom(stateAt(ang, flight.end))).toBe(1);
  });

  it('goes from the question of the dashes to the answer in 15 seconds at most', () => {
    const timeline = timelineOf('dash');
    expect(timeline.answers.at(-1)!.time - timeline.questions.at(-1)!.time).toBeLessThanOrEqual(15);
  });

  it('lights in each construction step the row that is its reason', () => {
    expect(isOn('base', 'form') && isOn('centre', 'ratio') && isOn('edges', 'flat') && isOn('edges', 'line')).toBe(true);
  });

  it('has the lamp and the perpendicular on the path, not behind a button', () => {
    expect(stepIndex('lamp')).toBeGreaterThan(0);
    expect(Object.keys(topic.branches)).not.toContain('lamp');
    expect(Object.keys(topic.branches)).not.toContain('perp');
    expect(timelineOf('centre').segments.some((segment) => 'key' in segment && segment.key === 'perp')).toBe(true);
    for (const id of ['eyes', 'plates', 'real']) expect(Object.keys(topic.branches)).not.toContain(id);
  });

  it('starts every branch exactly on the frame it left', () => {
    for (const branch of Object.values(topic.branches)) {
      const start = show.timelines[0].end;
      expect(stateAt(compile(branch.actions, start), 0)).toEqual(start);
    }
  });

  it('claims in the last words what the table keeps, and no converse of parallelism', () => {
    const last = JSON.stringify(topic.steps.at(-1));
    for (const word of ['вдоль лучей', 'точку', 'отношения отрезков', 'параллельных прямых', 'совпасть']) expect(last).toContain(word);
    const table = topic.table.columns.flatMap((column) => column.rows.map((row) => row.name));
    expect(table).toEqual(expect.arrayContaining(['форма', 'прямые остаются прямыми', 'параллельны или совпадают', 'отношения на прямой']));
    expect(last).not.toMatch(/параллельны в пространстве/);
  });

  it('speaks the words of the table: nothing along or across the sheet', () => {
    const words = JSON.stringify([topic.steps, topic.table, caption('len', HOME[0], HOME[1])]);
    expect(words).not.toMatch(/вдоль листа|поперёк листа/);
  });

  it('leaves every answer at full strength for three seconds before the next step', () => {
    for (const timeline of show.timelines.slice(1)) expect(timeline.duration - lastAnswer(timeline) - 0.45 + 3.5).toBeGreaterThanOrEqual(3);
  });

  it('spells the answer of a step in one place, with its caption', () => {
    topic.steps.forEach((step, index) => {
      if (!step.drag) return;
      const { u, v } = show.timelines[index].end;
      expect(spoken(show.timelines[index]).at(-1)!.text).toBe(caption(step.id, u, v)?.answer);
    });
  });
});
