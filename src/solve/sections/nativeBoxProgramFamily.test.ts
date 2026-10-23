import { describe, expect, it } from 'vitest';
import { radFromInt, radIsZero } from '../../math/rad';
import { v3int, vCross, vDot, vIsZero, vLen, vScale, vSub } from '../../math/vec3';
import type { FigureSource, Square, Triple } from '../claim/types';
import { recognizeNativeBoxProgramFamily } from './nativeBoxProgramFamily';

type Box = Extract<FigureSource, { kind: 'box' }>;
const NATIVE_IDS = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'];

function boxFixture(dimensions: readonly [number, number, number], ids: readonly string[]) {
  const [a, b, c] = dimensions;
  const points = [
    v3int(0, 0, 0),
    v3int(a, 0, 0),
    v3int(a, b, 0),
    v3int(0, b, 0),
    v3int(0, 0, c),
    v3int(a, 0, c),
    v3int(a, b, c),
    v3int(0, b, c),
  ];
  const figure: Box = {
    kind: 'box',
    mode: 'edges',
    bottom: [ids[0], ids[1], ids[2], ids[3]],
    top: [ids[4], ids[5], ids[6], ids[7]],
    edges: [radFromInt(a), radFromInt(b), radFromInt(c)],
  };
  return { figure, ids: [...ids], positions: new Map(ids.map((id, index) => [id, points[index]])), centreTwice: v3int(a, b, c) };
}

function orderedTriples(ids: readonly string[]): Triple[] {
  const result: Triple[] = [];
  for (let a = 0; a < ids.length; a++)
    for (let b = 0; b < ids.length; b++)
      for (let c = 0; c < ids.length; c++) if (a !== b && a !== c && b !== c) result.push([ids[a], ids[b], ids[c]]);
  return result;
}

/** Independent exact geometric oracle: a native plane is vertical and passes through the box centre. */
function exactOracle(fixture: ReturnType<typeof boxFixture>, triple: Triple) {
  const [a, b, c] = triple.map((id) => fixture.positions.get(id)!);
  const normal = vCross(vSub(b, a), vSub(c, a));
  const noncollinear = !vIsZero(normal);
  const matches = noncollinear && radIsZero(normal.z) && radIsZero(vDot(normal, vSub(fixture.centreTwice, vScale(a, radFromInt(2)))));
  const vertices = matches ? fixture.ids.filter((id) => radIsZero(vDot(normal, vSub(fixture.positions.get(id)!, a)))) : [];
  return { noncollinear, matches, vertices };
}

function reframed(fixture: ReturnType<typeof boxFixture>, shift: number, direction: number, swap: boolean): Box {
  const cycle = (ring: Square): Square => [
    ring[shift],
    ring[(shift + direction + 4) % 4],
    ring[(shift + 2 * direction + 4) % 4],
    ring[(shift + 3 * direction + 4) % 4],
  ];
  const bottom = cycle(swap ? fixture.figure.top : fixture.figure.bottom),
    top = cycle(swap ? fixture.figure.bottom : fixture.figure.top);
  const length = (a: string, b: string) => {
    const value = vLen(vSub(fixture.positions.get(a)!, fixture.positions.get(b)!));
    if (!value) throw Error('A native fixture edge must have an exact positive length');
    return value;
  };
  return {
    kind: 'box',
    mode: 'edges',
    bottom,
    top,
    edges: [length(bottom[0], bottom[1]), length(bottom[0], bottom[3]), length(bottom[0], top[0])],
  };
}

const FIXTURES = [
  { label: 'cube', dimensions: [6, 6, 6] as const, ids: NATIVE_IDS },
  {
    label: 'unequal box with arbitrary exact identifiers',
    dimensions: [3, 5, 7] as const,
    ids: ['node17', 'edge_2', 'Π', '__proto__', 'Q9', 'name with spaces', 'constructor', 'toString'],
  },
  {
    label: 'elongated renamed box',
    dimensions: [1, 11, 37] as const,
    ids: ['z:7', 'a/3', 'point-09', 'Ω', 'z:7:top', 'upper/2', '0', '最后'],
  },
];

describe('native box program geometric family', () => {
  it.each(FIXTURES)('recognizes exactly 48 of all 336 ordered native triples for $label', ({ dimensions, ids }) => {
    const fixture = boxFixture(dimensions, ids);
    const cases = orderedTriples(ids).map((triple) => ({ triple, ...exactOracle(fixture, triple) }));
    expect(cases).toHaveLength(336);
    expect(cases.every(({ noncollinear }) => noncollinear)).toBe(true);
    expect(cases.filter(({ matches }) => matches)).toHaveLength(48);
    for (const swap of [false, true])
      for (const direction of [1, -1])
        for (let shift = 0; shift < 4; shift++) {
          const figure = reframed(fixture, shift, direction, swap),
            before = structuredClone(figure);
          let accepted = 0;
          for (const { triple, matches, vertices } of cases) {
            const incoming = Object.freeze([...triple]);
            const actual = recognizeNativeBoxProgramFamily(figure, incoming);
            expect(actual !== null, `triple ${JSON.stringify(triple)}, shift ${shift}, direction ${direction}, swap ${swap}`).toBe(matches);
            if (actual) {
              accepted++;
              expect(actual.family).toBe('vertical-diagonal');
              expect([...actual.vertices].sort()).toEqual([...vertices].sort());
            }
            expect(incoming).toEqual(triple);
          }
          expect(accepted).toBe(48);
          expect(figure).toEqual(before);
        }
  });

  it('retains the exact incoming plane order and the original vertex identifiers', () => {
    const { figure } = boxFixture([3, 5, 7], NATIVE_IDS);
    const triple: Triple = Object.freeze(['C1', 'A1', 'A'] as const);
    const plane = Object.freeze({ triple, displayOrder: ['A', 'C1', 'A1'] as const });
    const before = structuredClone(plane);
    const actual = recognizeNativeBoxProgramFamily(figure, plane.triple);
    expect(actual).toEqual({ family: 'vertical-diagonal', vertices: ['A', 'C', 'C1', 'A1'] });
    expect(plane).toEqual(before);
    expect(plane.triple).toBe(triple);
    expect(Object.isFrozen(actual)).toBe(true);
    expect(Object.isFrozen(actual?.vertices)).toBe(true);
  });

  it('refuses horizontal, side-face, oblique and mixed diagonal native triples', () => {
    const { figure } = boxFixture([3, 5, 7], NATIVE_IDS);
    for (const triple of [
      ['A', 'B', 'C'],
      ['A', 'B', 'B1'],
      ['A', 'B', 'C1'],
      ['A', 'C', 'B1'],
    ])
      expect(recognizeNativeBoxProgramFamily(figure, triple)).toBeNull();
  });

  it('requires original native identity even for a geometrically coincident point in another world', () => {
    const fixture = boxFixture([3, 5, 7], NATIVE_IDS);
    fixture.positions.set('coincident-A', fixture.positions.get('A')!);
    const triple: Triple = ['coincident-A', 'C', 'C1'];
    expect(exactOracle(fixture, triple).matches).toBe(true);
    expect(recognizeNativeBoxProgramFamily(fixture.figure, triple)).toBeNull();
    const other = boxFixture(
      [3, 5, 7],
      NATIVE_IDS.map((id) => `other:${id}`),
    );
    expect(recognizeNativeBoxProgramFamily(other.figure, ['A', 'C', 'C1'])).toBeNull();
  });

  it('refuses a missing or nonbox source even when a prism has the same ring shape', () => {
    const { figure } = boxFixture([6, 6, 6], NATIVE_IDS);
    const prism: FigureSource = {
      kind: 'regular-prism',
      mode: 'side-height',
      bottom: figure.bottom,
      top: figure.top,
      side: radFromInt(6),
      height: radFromInt(6),
    };
    expect(recognizeNativeBoxProgramFamily(undefined, ['A', 'C', 'C1'])).toBeNull();
    expect(recognizeNativeBoxProgramFamily(prism, ['A', 'C', 'C1'])).toBeNull();
  });

  it('refuses incomplete rings, repeated pairing identities and malformed ordered triples', () => {
    const { figure } = boxFixture([3, 5, 7], NATIVE_IDS);
    const sparse = ['A', 'B', 'C', 'D'];
    delete sparse[2];
    for (const malformed of [
      { ...figure, bottom: ['A', 'B', 'C'] },
      { ...figure, top: ['A1', 'B1', 'C1', 'D1', 'E1'] },
      { ...figure, bottom: ['A', 'B', 'C', 'C'] },
      { ...figure, top: ['A', 'B1', 'C1', 'D1'] },
      { ...figure, top: ['A1', 'B1', 'C1', ''] },
      { ...figure, bottom: sparse },
      { ...figure, top: undefined },
      { ...figure, top: ['A1', 'B1', 'C1', 17] },
    ])
      expect(recognizeNativeBoxProgramFamily(malformed as unknown as FigureSource, ['A', 'C', 'C1'])).toBeNull();
    const sparseTriple = ['A', 'C', 'C1'];
    delete sparseTriple[1];
    for (const triple of [
      [],
      ['A', 'C'],
      ['A', 'C', 'C1', 'A1'],
      ['A', 'A', 'A1'],
      ['A', 'C', ''],
      ['A', 'C', 'foreign'],
      ['A', 'C', 17],
      sparseTriple,
      { 0: 'A', 1: 'C', 2: 'C1', length: 3 },
      undefined,
    ])
      expect(recognizeNativeBoxProgramFamily(figure, triple as unknown as readonly string[])).toBeNull();
  });
});
