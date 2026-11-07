import { describe, expect, it } from 'vitest';
import { surfaceMarkStrokes } from '../../geometry/markNet';
import { project, type FigureBase } from '../../geometry/project';
import { unfoldFigure } from '../../geometry/unfold';
import { dist, type Vec } from '../../geometry/vec';
import { createInitialState } from '../store';
import { run } from '../../test/storeHarness';
import { modelOf } from './model.testSupport';

const cube = run(
  createInitialState(),
  { type: 'add-mark', mark: { kind: 'right-angle', at: 'A', a: 'B', b: 'D' } },
  {
    type: 'add-mark',
    mark: {
      kind: 'equal',
      lines: [
        ['A', 'B'],
        ['D', 'C'],
        ['A1', 'B1'],
      ],
      ticks: 2,
    },
  },
  {
    type: 'add-mark',
    mark: {
      kind: 'parallel',
      lines: [
        ['A', 'B'],
        ['D', 'C'],
      ],
      arrows: 1,
    },
  },
  { type: 'add-mark', mark: { kind: 'angle', at: 'A', a: 'B', b: 'A1', arcs: 1 } },
);

describe('the marks on the orthographic drawing', () => {
  const { figure } = modelOf(cube);

  it('projects every mark into pieces from every base of the figure, and hides what is behind it by the rule that cuts a segment', () => {
    const bases: FigureBase[] = [
      ...figure.faces.map((face): FigureBase => ({ kind: 'face', ids: face.ids })),
      ...figure.points.filter((point) => point.role === 'vertex').map((point): FigureBase => ({ kind: 'vertex', id: point.id })),
    ];
    let anyHidden = false;
    let anyShown = false;
    for (const base of bases) {
      const projection = project(figure, base);
      expect(projection.marks.map((mark) => mark.id)).toEqual(figure.marks.map((mark) => mark.id));
      for (const mark of projection.marks) {
        expect(mark.pieces.length).toBeGreaterThan(0);
        for (const piece of mark.pieces) {
          expect(piece.a.every(Number.isFinite) && piece.b.every(Number.isFinite)).toBe(true);
          if (piece.hidden) anyHidden = true;
          else anyShown = true;
        }
      }
    }
    expect(anyShown).toBe(true);
    expect(anyHidden).toBe(true);
  });
});

describe('the marks on the net', () => {
  const { figure } = modelOf(cube);
  const unfolding = unfoldFigure(figure.faces.map((face) => ({ ids: face.ids, corners: face.corners as Vec[] })));
  const strokes = surfaceMarkStrokes(unfolding, figure.marks);
  const perMark = (index: number) => strokes.filter((stroke) => stroke.markId === figure.marks[index].id);

  it('puts each piece on every face that holds its points, shaped again on the sheet', () => {
    // The right angle at A between AB and AD lies in the base face: one corner of three points, with sides as in space.
    const corner = perMark(0);
    expect(corner.length).toBeGreaterThanOrEqual(1);
    const inSpace = figure.marks[0].strokes[0];
    for (const { stroke } of corner) {
      expect(stroke).toHaveLength(3);
      expect(dist([...stroke[0], 0] as Vec, [...stroke[1], 0] as Vec)).toBeCloseTo(dist(inSpace[0] as Vec, inSpace[1] as Vec), 9);
    }
    // The angle between AB and AA1 lies in a side face; ticks and chevrons stand on lines that lie on faces.
    expect(perMark(3).length).toBeGreaterThanOrEqual(1);
    expect(perMark(1).length).toBeGreaterThanOrEqual(3);
    expect(perMark(2).length).toBeGreaterThanOrEqual(2);
    for (const { stroke } of strokes) expect(stroke.flat().every(Number.isFinite)).toBe(true);
  });

  it('leaves out a piece whose points share no face', () => {
    // An angle across a face diagonal and an edge: its three points lie in no face of the cube.
    const parts = [
      {
        kind: 'angle' as const,
        points: [
          [0, 0, 0],
          [2, 0, 0],
          [2, 2, 2],
        ] as [Vec, Vec, Vec],
        arcs: 1,
      },
    ];
    const dropped = surfaceMarkStrokes(unfolding, [{ id: 'x', parts, size: 3 }]);
    expect(dropped).toEqual([]);
  });
});
