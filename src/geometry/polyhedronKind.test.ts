import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { type V3, v3, v3int, vAdd, vEq, vSub } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { convexHullFaces } from './hull';
import { classifyPolyhedron, polyhedronKindLabel, type PolyhedronKind, type PolyhedronKindCode } from './polyhedronKind';
import { bodies, apply, orders, placements, ring } from './polyhedronKind.testSupport';

function classify(points: V3[]): { kind: PolyhedronKind; faces: number[][] } {
  const hull = convexHullFaces(points.map((position, i) => ({ id: String(i), position })));
  expect(hull.warning).toBeNull();
  expect(hull.onFace).toEqual([]);
  const faces = hull.faces.map((face) => face.map(Number));
  return { kind: classifyPolyhedron(points, faces), faces };
}

const sameSet = (a: number[], b: number[]): boolean => a.length === b.length && a.every((x) => b.includes(x));

/** base is a face, top is base moved by one vector, apex is the one vertex off the base. */
function expectConsistent(points: V3[], kind: PolyhedronKind, faces: number[][], context: string): void {
  if (kind.base.length === 0) {
    expect(kind.top, context).toEqual([]);
    expect(kind.apex, context).toBeNull();
    return;
  }
  expect(
    faces.some((f) => sameSet(f, kind.base)),
    context,
  ).toBe(true);
  expect(kind.base.length, context).toBe(kind.n);
  if (kind.apex !== null) {
    expect(kind.top, context).toEqual([]);
    expect(kind.base, context).not.toContain(kind.apex);
    expect(points.length, context).toBe(kind.n + 1);
    return;
  }
  expect(kind.top.length, context).toBe(kind.n);
  expect(
    faces.some((f) => sameSet(f, kind.top)),
    context,
  ).toBe(true);
  expect(
    kind.top.some((i) => kind.base.includes(i)),
    context,
  ).toBe(false);
  const shift = vSub(points[kind.top[0]], points[kind.base[0]]);
  kind.base.forEach((b, i) => expect(vEq(vSub(points[kind.top[i]], points[b]), shift), context).toBe(true));
}

describe('classifyPolyhedron on constructed bodies', () => {
  const places = placements();
  it.each(bodies.map((body) => [body.name] as const))('%s keeps its code under every placement and vertex order', (name) => {
    const body = bodies.find((b) => b.name === name)!;
    for (const place of places) {
      const moved = body.points.map((p) => vAdd(apply(place.matrix, p), place.shift));
      for (const [index, order] of orders(moved.length).entries()) {
        const points = order.map((k) => moved[k]);
        const context = `${place.name} order ${index}`;
        const { kind, faces } = classify(points);
        expect(kind.code, context).toBe(body.code);
        expect(kind.n, context).toBe(body.n);
        expect(kind.vertices, context).toBe(points.length);
        expect(kind.faces, context).toBe(faces.length);
        expectConsistent(points, kind, faces, context);
        if (body.apex && kind.apex !== null) {
          expect(vEq(points[kind.apex], vAdd(apply(place.matrix, body.apex), place.shift)), context).toBe(true);
        }
        if (body.apex) expect(kind.apex, context).not.toBeNull();
      }
    }
  });

  it('every code of the type is built by some body', () => {
    const built = new Set(bodies.map((b) => b.code));
    for (const code of [
      'regular-tetrahedron',
      'regular-triangular-pyramid',
      'tetrahedron',
      'regular-pyramid',
      'pyramid',
      'cube',
      'regular-prism',
      'rectangular-parallelepiped',
      'right-parallelepiped',
      'parallelepiped',
      'right-prism',
      'prism',
      'regular-octahedron',
      'octahedron',
      'polyhedron',
    ]) {
      expect(built.has(code as PolyhedronKindCode), code).toBe(true);
    }
  });

  it('does not let a near miss decide a name', () => {
    // Equal lateral edges over a square: regular...
    const base = ring(
      [
        [2, 2],
        [-2, 2],
        [-2, -2],
        [2, -2],
      ],
      0,
    );
    expect(classify([...base, v3int(0, 0, 3)]).kind.code).toBe('regular-pyramid');
    // ...but an apex one millionth off the axis is an ordinary pyramid.
    const off = v3(parseExact('1/1000000'), parseExact('0'), parseExact('3'));
    expect(classify([...base, off]).kind.code).toBe('pyramid');
    // A prism whose top is sheared by one millionth is not right.
    const top = ring(
      [
        [0, 0],
        [4, 0],
        [4, 4],
        [0, 4],
      ],
      7,
    ).map((p) => vAdd(p, v3(parseExact('1/1000000'), parseExact('1/1000000'), parseExact('0'))));
    expect(
      classify([
        ...ring(
          [
            [0, 0],
            [4, 0],
            [4, 4],
            [0, 4],
          ],
          0,
        ),
        ...top,
      ]).kind.code,
    ).toBe('parallelepiped');
  });
});

describe('labels', () => {
  it('names every kind in Russian', () => {
    const labels = new Map<PolyhedronKindCode, string>();
    for (const body of bodies) if (!labels.has(body.code)) labels.set(body.code, polyhedronKindLabel(classify(body.points).kind));
    expect(Object.fromEntries(labels)).toEqual({
      'regular-tetrahedron': 'правильный тетраэдр',
      tetrahedron: 'тетраэдр',
      'regular-triangular-pyramid': 'правильная треугольная пирамида',
      'regular-pyramid': 'правильная четырёхугольная пирамида',
      pyramid: 'четырёхугольная пирамида',
      cube: 'куб',
      'regular-prism': 'правильная четырёхугольная призма',
      'rectangular-parallelepiped': 'прямоугольный параллелепипед',
      'right-parallelepiped': 'прямой параллелепипед',
      parallelepiped: 'параллелепипед',
      'right-prism': 'прямая треугольная призма',
      prism: 'треугольная призма',
      'regular-octahedron': 'правильный октаэдр',
      octahedron: 'октаэдр',
      polyhedron: 'многогранник с 7 вершинами и 10 гранями',
    });
  });

  it('uses the ordinal form for large bases and the adjective for small ones', () => {
    const kind = (code: PolyhedronKindCode, n: number): PolyhedronKind => ({
      code,
      vertices: 0,
      faces: 0,
      n,
      base: [],
      top: [],
      apex: null,
    });
    expect(polyhedronKindLabel(kind('pyramid', 4))).toBe('четырёхугольная пирамида');
    expect(polyhedronKindLabel(kind('pyramid', 5))).toBe('пятиугольная пирамида');
    expect(polyhedronKindLabel(kind('regular-prism', 4))).toBe('правильная четырёхугольная призма');
    expect(polyhedronKindLabel(kind('prism', 9))).toBe('9-угольная призма');
    expect(polyhedronKindLabel({ ...kind('polyhedron', 0), vertices: 7, faces: 10 })).toBe('многогранник с 7 вершинами и 10 гранями');
  });

  it('declines the name of a kind for «вписать в» and «около»', () => {
    const kind = (code: PolyhedronKindCode, n: number): PolyhedronKind => ({
      code,
      vertices: 0,
      faces: 0,
      n,
      base: [],
      top: [],
      apex: null,
    });
    const cases = (value: PolyhedronKind) =>
      (['nominative', 'accusative', 'genitive'] as const).map((grammaticalCase) => polyhedronKindLabel(value, grammaticalCase));
    expect(cases(kind('cube', 0))).toEqual(['куб', 'куб', 'куба']);
    expect(cases(kind('regular-pyramid', 4))).toEqual([
      'правильная четырёхугольная пирамида',
      'правильную четырёхугольную пирамиду',
      'правильной четырёхугольной пирамиды',
    ]);
    expect(cases(kind('regular-prism', 3))).toEqual([
      'правильная треугольная призма',
      'правильную треугольную призму',
      'правильной треугольной призмы',
    ]);
    expect(cases(kind('prism', 9))).toEqual(['9-угольная призма', '9-угольную призму', '9-угольной призмы']);
    expect(cases(kind('regular-tetrahedron', 0))).toEqual(['правильный тетраэдр', 'правильный тетраэдр', 'правильного тетраэдра']);
    expect(cases(kind('rectangular-parallelepiped', 0))[2]).toBe('прямоугольного параллелепипеда');
    expect(cases(kind('regular-triangular-pyramid', 3))[1]).toBe('правильную треугольную пирамиду');
    expect(cases({ ...kind('polyhedron', 0), vertices: 7, faces: 10 })[2]).toBe('многогранника с 7 вершинами и 10 гранями');
  });
});

describe('the template figures', () => {
  const templates: [string, string, Record<string, string>, PolyhedronKindCode][] = [
    ['cube', 'cube', { a: '6' }, 'cube'],
    ['box', 'box', { a: '4', b: '3', c: '5' }, 'rectangular-parallelepiped'],
    ['prism n=3', 'prism', { n: '3', a: '2', h: '5' }, 'regular-prism'],
    ['prism n=4', 'prism', { n: '4', a: '2', h: '5' }, 'regular-prism'],
    ['prism n=6', 'prism', { n: '6', a: '2', h: '5' }, 'regular-prism'],
    ['prism n=8', 'prism', { n: '8', a: '2', h: '5' }, 'regular-prism'],
    ['pyramid n=3', 'pyramid', { n: '3', a: '6', h: '4' }, 'regular-triangular-pyramid'],
    ['pyramid n=4', 'pyramid', { n: '4', a: '6', h: '6' }, 'regular-pyramid'],
    ['pyramid n=6', 'pyramid', { n: '6', a: '2', h: '5' }, 'regular-pyramid'],
    ['tetrahedron', 'tetrahedron', { a: '4' }, 'regular-tetrahedron'],
    ['octahedron', 'octahedron', { a: '4' }, 'regular-octahedron'],
  ];
  it.each(templates)('%s', (_name, template, params, code) => {
    const built = sceneFromTemplate(template, params);
    if (!built.ok) throw new Error(built.error);
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    const index = new Map(figure.points.map((p, i) => [p.id, i]));
    const faces = figure.faces.map((face) => face.ids.map((id) => index.get(id)!));
    const kind = classifyPolyhedron(
      figure.points.map((p) => p.position),
      faces,
    );
    expect(kind.code).toBe(code);
    expectConsistent(
      figure.points.map((p) => p.position),
      kind,
      faces,
      _name,
    );
  });
});
