import { describe, expect, it } from 'vitest';
import { markId, sceneMarks, type NewMark } from './markDefinition';
import { drawnMarks, markRefusal, marksTruth } from './marks';
import { resolveScene } from './resolveScene';
import { rebuildFromTemplate } from './sceneTemplate';
import { withMark, withoutPoint } from './sceneObjects';
import type { Scene, SceneMark } from './types';
import { templateScene } from '../test/scenes';

const box = (a: string, b: string, c: string): Scene => templateScene('box', { a, b, c });

const truthOf = (scene: Scene, mark: SceneMark) => marksTruth(scene, resolveScene(scene), [mark]).get(mark.id)?.state;

const make = (mark: NewMark): SceneMark => ({ ...mark, id: markId(mark) }) as SceneMark;

/** Claims that hold on every box, whatever its three dimensions (opposite edges, faces at right angles). */
const ALWAYS: NewMark[] = [
  { kind: 'right-angle', at: 'A', a: 'B', b: 'D' },
  { kind: 'right-angle', at: 'A', a: 'B', b: 'A1' },
  {
    kind: 'equal',
    lines: [
      ['A', 'B'],
      ['D', 'C'],
    ],
    ticks: 1,
  },
  {
    kind: 'equal',
    lines: [
      ['A', 'B'],
      ['D', 'C'],
      ['A1', 'B1'],
      ['D1', 'C1'],
    ],
    ticks: 2,
  },
  {
    kind: 'parallel',
    lines: [
      ['A', 'B'],
      ['D', 'C'],
    ],
    arrows: 1,
  },
  {
    kind: 'parallel',
    lines: [
      ['A', 'A1'],
      ['B', 'B1'],
      ['C', 'C1'],
    ],
    arrows: 2,
  },
  { kind: 'angle', at: 'A', a: 'B', b: 'D', arcs: 1 },
  { kind: 'angle', at: 'C', a: 'B', b: 'D', arcs: 1 },
];

describe('the truth of a mark', () => {
  it('holds for the claims that are true of every box, over a sweep of its dimensions', () => {
    for (const a of ['1', '2', '3', '7/2', '5'])
      for (const b of ['1', '2', '4', '9/2'])
        for (const c of ['1', '3', '6']) {
          const scene = ALWAYS.reduce((built, mark) => withMark(built, mark), box(a, b, c));
          const truth = marksTruth(scene, resolveScene(scene));
          for (const mark of sceneMarks(scene)) expect(truth.get(mark.id)?.state, `${mark.id} in ${a}×${b}×${c}`).toBe('true');
          expect(drawnMarks(scene, resolveScene(scene))).toHaveLength(sceneMarks(scene).length);
        }
  });

  it('refuses a claim that is false, in words, and says nothing of one that is true', () => {
    const scene = box('2', '3', '5');
    const resolved = resolveScene(scene);
    expect(
      markRefusal(scene, resolved, {
        kind: 'equal',
        lines: [
          ['A', 'B'],
          ['A', 'D'],
        ],
        ticks: 1,
      }),
    ).toMatch(/AB.*AD.*не равны/);
    expect(markRefusal(scene, resolved, { kind: 'right-angle', at: 'A', a: 'C', b: 'B' })).toMatch(/не прямой/);
    expect(
      markRefusal(scene, resolved, {
        kind: 'parallel',
        lines: [
          ['A', 'B'],
          ['A', 'D'],
        ],
        arrows: 1,
      }),
    ).toMatch(/не параллельны/);
    expect(
      markRefusal(scene, resolved, {
        kind: 'parallel',
        lines: [
          ['A', 'B'],
          ['B', 'A'],
        ],
        arrows: 1,
      }),
    ).toMatch(/совпадают/);
    expect(markRefusal(scene, resolved, { kind: 'angle', at: 'A', a: 'B', b: 'D', arcs: 1 })).toBeNull();
    expect(markRefusal(scene, resolved, { kind: 'right-angle', at: 'A', a: 'B', b: 'D' })).toBeNull();
  });

  it('tells a claim a resize made false from one that stays true, over a sweep', () => {
    // On a cube AB = AD; on a box it holds only when the two sides are equal.
    const claim = make({
      kind: 'equal',
      lines: [
        ['A', 'B'],
        ['A', 'D'],
      ],
      ticks: 1,
    });
    for (const a of ['1', '2', '3', '5/2'])
      for (const b of ['1', '2', '3', '5/2']) expect(truthOf(box(a, b, '4'), claim) === 'true', `${a} ${b}`).toBe(a === b);
  });

  it('compares angles by their cosine and its sign, so an angle is never equal to its supplement', () => {
    const scene = box('2', '2', '2');
    const resolved = resolveScene(scene);
    // ∠ABC = ∠BCD = 90°; the angle ∠B A C of a face square is 45° and ∠B D C too.
    expect(markRefusal(scene, resolved, { kind: 'angle', at: 'B', a: 'A', b: 'C', arcs: 1 })).toBeNull();
    const both = withMark(withMark(scene, { kind: 'angle', at: 'A', a: 'B', b: 'C', arcs: 2 }), {
      kind: 'angle',
      at: 'C',
      a: 'D',
      b: 'A',
      arcs: 2,
    });
    expect([...marksTruth(both, resolveScene(both)).values()].map((t) => t.state)).toEqual(['true', 'true']);
    // Same arcs claim equal angles: ∠BAC (45°) against ∠ABC (90°) is false, ∠BAC against its supplement ∠DAC' too.
    expect(markRefusal(both, resolveScene(both), { kind: 'angle', at: 'B', a: 'A', b: 'C', arcs: 2 })).toMatch(/не равен/);
    // Other arcs make a different claim.
    expect(markRefusal(both, resolveScene(both), { kind: 'angle', at: 'B', a: 'A', b: 'C', arcs: 3 })).toBeNull();
  });

  it('is one mark for one claim, whatever the order of its parts', () => {
    expect(markId({ kind: 'angle', at: 'A', a: 'B', b: 'D' })).toBe(markId({ kind: 'angle', at: 'A', a: 'D', b: 'B' }));
    expect(
      markId({
        kind: 'equal',
        lines: [
          ['A', 'B'],
          ['C', 'D'],
        ],
      }),
    ).toBe(
      markId({
        kind: 'equal',
        lines: [
          ['D', 'C'],
          ['B', 'A'],
        ],
      }),
    );
    expect(
      markId({
        kind: 'equal',
        lines: [
          ['A', 'B'],
          ['C', 'D'],
        ],
      }),
    ).not.toBe(
      markId({
        kind: 'parallel',
        lines: [
          ['A', 'B'],
          ['C', 'D'],
        ],
      }),
    );
    const once = withMark(box('1', '1', '1'), { kind: 'right-angle', at: 'A', a: 'B', b: 'D' });
    expect(sceneMarks(withMark(once, { kind: 'right-angle', at: 'A', a: 'D', b: 'B' }))).toHaveLength(1);
  });

  it('does not draw a mark a dimension change made false, nor one that is hidden, and says why', () => {
    const cube = withMark(box('2', '2', '2'), {
      kind: 'equal',
      lines: [
        ['A', 'B'],
        ['A', 'D'],
      ],
      ticks: 1,
    });
    const hiddenOne = { ...cube, marks: [{ ...sceneMarks(cube)[0], hidden: true as const }] };
    expect(drawnMarks(hiddenOne, resolveScene(hiddenOne))).toHaveLength(0);
    const rebuilt = rebuildFromTemplate(cube, 'box', { a: '2', b: '3', c: '2' }, { keepWork: true });
    if (!rebuilt.ok) throw new Error(rebuilt.error);
    expect(sceneMarks(rebuilt.rebuilt.scene)).toHaveLength(1);
    const after = rebuilt.rebuilt.scene;
    expect(drawnMarks(after, resolveScene(after))).toHaveLength(0);
    const verdict = marksTruth(after, resolveScene(after)).get(sceneMarks(after)[0].id);
    expect(verdict).toMatchObject({ state: 'false' });
  });

  it('goes with any of its points', () => {
    const scene = withMark(box('1', '1', '1'), {
      kind: 'parallel',
      lines: [
        ['A', 'B'],
        ['D', 'C'],
      ],
      arrows: 1,
    });
    expect(sceneMarks(withoutPoint(scene, 'C'))).toHaveLength(0);
    expect(sceneMarks(withoutPoint(scene, 'A1'))).toHaveLength(1);
  });
});
