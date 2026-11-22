import { describe, expect, it } from 'vitest';
import type { StatementReference } from '../app/document';
import type { OperandKind } from '../app/selection';
import { chooseFlatObject } from './flatPicking';
import { pointInPolygon } from './polygonHit';

/**
 * What a press on the net or the orthographic drawing names.
 *
 * The rule is swept over the whole space it lives in — every reference under the pointer
 * against every arrangement of a circle, a section and a line around it, for every set of
 * objects a waiting request may accept — rather than over the arrangement that happened to
 * be tried. The defect this guards against lives exactly in a parameter: a circle whose
 * contour runs *slightly* nearer than the side it touches.
 */

const references: { name: string; value: StatementReference | null }[] = [
  { name: 'ничего', value: null },
  { name: 'точка', value: { kind: 'point', pointId: 'M' } },
  { name: 'прямая', value: { kind: 'line', a: 'A', b: 'B' } },
  { name: 'грань', value: { kind: 'face', refs: ['A', 'B', 'C', 'D'] } },
  { name: 'тело', value: { kind: 'body', bodyId: 'cyl' } },
];

const distances = [null, 2, 7];
const wantedSets: (readonly OperandKind[] | null)[] = [
  null,
  ['point'],
  ['line'],
  ['face'],
  ['circle'],
  ['point', 'line'],
  ['section'],
  ['face', 'section'],
  ['body'],
];

/** The mathematical operand a picked object stands for. */
function operandOf(kind: string): OperandKind | null {
  if (kind === 'point') return 'point';
  if (kind === 'line') return 'line';
  if (kind === 'face') return 'face';
  if (kind === 'circle') return 'circle';
  if (kind === 'section') return 'section';
  if (kind === 'body') return 'body';
  return null;
}

describe('a press on a flat drawing names only what the waiting request can take', () => {
  it('never returns an object the request cannot accept — except a point, which always answers', () => {
    let checked = 0;
    for (const reference of references) {
      for (const circle of distances) {
        for (const section of distances) {
          for (const line of distances) {
            for (const wanted of wantedSets) {
              for (const area of [null, { id: 'area' }]) {
                const picked = chooseFlatObject(
                  reference.value,
                  circle === null ? null : { id: 'c', distance: circle },
                  section === null ? null : { id: 's', distance: section },
                  line === null ? null : { distance: line },
                  wanted,
                  area,
                );
                checked += 1;
                if (!picked || wanted === null) continue;
                const operand = operandOf(picked.kind);
                // A point is the one object that takes the press whatever was asked for: it
                // is visibly hit, and “a line is required” beside it is honest.
                if (picked.kind === 'point') continue;
                expect(operand, `${reference.name} → ${picked.kind} при запросе ${wanted.join('+')}`).not.toBeNull();
                expect(wanted).toContain(operand);
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(400);
  });

  it('accepts a visible derived face when that face is an explicit operand', () => {
    const main: StatementReference = { kind: 'face', refs: ['A', 'B', 'C'] };
    const derived = { id: 'inner', ids: ['L', 'M', 'N'] };
    expect(chooseFlatObject(main, null, null, null, ['face', 'polyhedron-face'], null, derived)).toEqual({
      kind: 'polyhedron-face',
      polyhedronId: 'inner',
      ids: derived.ids,
    });
    expect(chooseFlatObject(main, null, null, null, ['face'], null, derived)).toEqual({ kind: 'face', refs: main.refs });
  });

  it('leaves ordinary work exactly as it was: the nearest drawn thing wins', () => {
    const line: StatementReference = { kind: 'line', a: 'A', b: 'B' };
    // The contact of an inscribed circle with the side it touches: the contour runs a
    // little nearer to the pointer than the side does.
    expect(chooseFlatObject(line, { id: 'c', distance: 3 }, null, { distance: 5 }, null)).toEqual({ kind: 'circle', id: 'c' });
    expect(chooseFlatObject(line, { id: 'c', distance: 5 }, null, { distance: 3 }, null)).toEqual({ kind: 'line', a: 'A', b: 'B' });
    // A point under the pointer beats both, as it always has.
    expect(chooseFlatObject({ kind: 'point', pointId: 'M' }, { id: 'c', distance: 0 }, null, null, null)).toEqual({
      kind: 'point',
      id: 'M',
    });
  });

  it('gives the side to a request that asked for a line, contact or no contact', () => {
    const line: StatementReference = { kind: 'line', a: 'A', b: 'B' };
    for (const contact of [0, 1, 3, 5, 9]) {
      expect(chooseFlatObject(line, { id: 'c', distance: contact }, null, { distance: 5 }, ['line'])).toEqual({
        kind: 'line',
        a: 'A',
        b: 'B',
      });
    }
  });

  it('keeps a section and a round solid out of a request they could not answer', () => {
    const body: StatementReference = { kind: 'body', bodyId: 'cyl' };
    expect(chooseFlatObject(body, null, null, null, null)).toEqual({ kind: 'body', id: 'cyl' });
    expect(chooseFlatObject(body, null, null, null, ['line'])).toBeNull();
    expect(chooseFlatObject(null, null, { id: 's', distance: 1 }, null, null)).toEqual({ kind: 'section', id: 's' });
    expect(chooseFlatObject(null, null, { id: 's', distance: 1 }, null, ['face'])).toBeNull();
    // A request that names a section takes it, and a solid still answers nothing.
    expect(chooseFlatObject(null, null, { id: 's', distance: 1 }, null, ['face', 'section'])).toEqual({ kind: 'section', id: 's' });
    expect(chooseFlatObject(body, null, null, null, ['section'])).toBeNull();
  });
});

/**
 * Inside a section, the cut comes before the surface it is drawn over.
 *
 * On the drawing the cut is on top of the face, so that is what a press inside it names —
 * the order the spatial scene follows among its fills, said here for the flat drawings so
 * that one of them does not name the cut where the other names the face under it (D-092).
 * It is an area and not a thin target: every line and point over the polygon is still
 * reached first.
 */
describe('a press inside a section', () => {
  const face: StatementReference = { kind: 'face', refs: ['A', 'B', 'C', 'D'] };
  const area = { id: 'cut' };

  it('names the cut rather than the face beneath it', () => {
    expect(chooseFlatObject(face, null, null, null, null, area)).toEqual({ kind: 'section', id: 'cut' });
    expect(chooseFlatObject(face, null, null, null, null, null)).toEqual({ kind: 'face', refs: ['A', 'B', 'C', 'D'] });
  });

  it('gives way to everything thin over it', () => {
    const line: StatementReference = { kind: 'line', a: 'A', b: 'B' };
    expect(chooseFlatObject(line, null, null, { distance: 4 }, null, area)).toEqual({ kind: 'line', a: 'A', b: 'B' });
    expect(chooseFlatObject({ kind: 'point', pointId: 'M' }, null, null, null, null, area)).toEqual({ kind: 'point', id: 'M' });
    expect(chooseFlatObject(face, { id: 'c', distance: 2 }, null, null, null, area)).toEqual({ kind: 'circle', id: 'c' });
    expect(chooseFlatObject(face, null, { id: 's', distance: 2 }, null, null, area)).toEqual({ kind: 'section', id: 's' });
  });

  it('answers a request over several objects only when that request takes a section', () => {
    for (const wanted of wantedSets) {
      if (wanted === null) continue;
      const picked = chooseFlatObject(face, null, null, null, wanted, area);
      if (wanted.includes('section')) expect(picked).toEqual({ kind: 'section', id: 'cut' });
      else expect(picked).not.toMatchObject({ kind: 'section' });
    }
  });
});

/**
 * The region test itself, swept rather than sampled: a square, its inside, its outside and
 * the corners, so that «внутри» means the same thing at every point of the plane.
 */
describe('point in polygon', () => {
  const square: [number, number][] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it('agrees with the square at every point of a grid over it', () => {
    for (let x = -3; x <= 13; x += 0.5) {
      for (let y = -3; y <= 13; y += 0.5) {
        const strictlyInside = x > 0 && x < 10 && y > 0 && y < 10;
        if (x === 0 || x === 10 || y === 0 || y === 10) continue;
        expect(pointInPolygon([x, y], square), `(${x}, ${y})`).toBe(strictlyInside);
      }
    }
  });

  it('reads a non-convex outline the way it is drawn', () => {
    // An L: the notch in the top-right corner is outside, the arms are inside.
    const ell: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 4],
      [4, 4],
      [4, 10],
      [0, 10],
    ];
    expect(pointInPolygon([2, 2], ell)).toBe(true);
    expect(pointInPolygon([8, 2], ell)).toBe(true);
    expect(pointInPolygon([2, 8], ell)).toBe(true);
    expect(pointInPolygon([8, 8], ell)).toBe(false);
  });
});

/**
 * Inside the fill of a polyhedron on points, the whole object comes after the cut and before the
 * face under it, and answers no request over several objects (D-073).
 */
describe('a press inside a polyhedron on points', () => {
  const face: StatementReference = { kind: 'face', refs: ['A', 'B', 'C', 'D'] };
  const cut = { id: 'cut' };
  const inner = { id: 'poly' };

  it('order: point, line, circle, section outline, section area, polyhedron area, face', () => {
    expect(chooseFlatObject(face, null, null, null, null, null, inner)).toEqual({ kind: 'polyhedron', id: 'poly' });
    expect(chooseFlatObject(face, null, null, null, null, null, null)).toEqual({ kind: 'face', refs: ['A', 'B', 'C', 'D'] });
    expect(chooseFlatObject(face, null, null, null, null, cut, inner)).toEqual({ kind: 'section', id: 'cut' });
    expect(chooseFlatObject({ kind: 'point', pointId: 'M' }, null, null, null, null, null, inner)).toEqual({ kind: 'point', id: 'M' });
    const line: StatementReference = { kind: 'line', a: 'A', b: 'B' };
    expect(chooseFlatObject(line, null, null, { distance: 4 }, null, null, inner)).toEqual({ kind: 'line', a: 'A', b: 'B' });
    expect(chooseFlatObject(face, { id: 'c', distance: 2 }, null, null, null, null, inner)).toEqual({ kind: 'circle', id: 'c' });
  });

  it('answers nothing while a request over several objects waits, and works with no reference under it', () => {
    expect(chooseFlatObject(face, null, null, null, ['face'], null, inner)).toEqual({ kind: 'face', refs: ['A', 'B', 'C', 'D'] });
    expect(chooseFlatObject(null, null, null, null, ['line'], null, inner)).toBeNull();
    expect(chooseFlatObject(null, null, null, null, null, null, inner)).toEqual({ kind: 'polyhedron', id: 'poly' });
  });
});

it('retains the owning secondary face in its displayed layer and keeps unsupported captures on the main figure', () => {
  const face = { kind: 'face' as const, refs: ['A', 'B', 'C', 'D'] };
  const area = { id: 'inner', ids: ['P', 'Q', 'R', 'T'] };
  expect(chooseFlatObject(face, null, null, null, null, null, area)).toEqual({
    kind: 'polyhedron-face',
    polyhedronId: 'inner',
    ids: area.ids,
  });
  expect(chooseFlatObject(face, null, null, null, ['face'], null, area)).toEqual({ kind: 'face', refs: face.refs });
  expect(chooseFlatObject(face, null, null, null, null, { id: 'cut' }, area)).toEqual({ kind: 'section', id: 'cut' });
});
