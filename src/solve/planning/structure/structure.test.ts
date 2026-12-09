import { describe, expect, it } from 'vitest';
import { addPoint } from '../../../model/sceneObjects';
import { radEq, radIsZero } from '../../../math/rad';
import { vDot, vEq, vLenSq, vParallel, vSub, type V3 } from '../../../math/vec3';
import { templateScene } from '../../../test/scenes';
import { auxiliaryId, canonicalLine } from '../../claim/identity';
import type { LineRef, ProofSnapshot, Triple } from '../../claim/types';
import { createFigureSnapshot } from '../../rules/figureSources';
import { figureStructure } from './figureStructure';
import { INDEX_POINT_CAP, structuralIndex } from './index';
import { centreId } from './virtualPoints';
import { planeFromPoints } from '../../../geometry/section';

type Case = readonly [label: string, template: string, params: Record<string, string>];
const CORE: readonly Case[] = [
  ['cube', 'cube', { a: '2' }],
  ['box', 'box', { a: '3', b: '4', c: '5' }],
  ['prism 3', 'prism', { n: '3', a: '2', h: '3' }],
  ['prism 4', 'prism', { n: '4', a: '2', h: '3' }],
  ['prism 6', 'prism', { n: '6', a: '2', h: '3' }],
  ['pyramid 3', 'pyramid', { n: '3', a: '4', h: '5' }],
  ['pyramid 4', 'pyramid', { n: '4', a: '6', h: '4' }],
  ['pyramid 6', 'pyramid', { n: '6', a: '2', h: '3' }],
  ['pyramid 4 lateral edge', 'pyramid', { n: '4', a: '6', heightMode: 'lateral-edge', lateralEdge: '7' }],
  ['pyramid 4 apothem', 'pyramid', { n: '4', a: '6', heightMode: 'apothem', apothem: '5' }],
  ['tetrahedron', 'tetrahedron', { a: '4' }],
  ['octahedron', 'octahedron', { a: '4' }],
];
const GENERAL: readonly Case[] = [
  ['parallelepiped', 'parallelepiped', { a: '6', b: '4', h: '9', angle: '60', foot: 'A' }],
  ['general prism', 'general-prism', { a: '6', b: '4', h: '9', angle: '90', foot: 'A' }],
  ['parallelogram pyramid', 'parallelogram-pyramid', { a: '6', b: '4', h: '9', angle: '60', foot: 'center' }],
  ['general tetrahedron', 'general-tetrahedron', { a: '6', b: '4', h: '9', angle: '90', foot: 'A' }],
];
const BIG: readonly Case[] = [
  ['prism 12', 'prism', { n: '12', a: '2', h: '3' }],
  ['pyramid 12', 'pyramid', { n: '12', a: '2', h: '3' }],
];
const base = ([, template, params]: Case, selected: readonly string[] = []): ProofSnapshot => {
  const result = createFigureSnapshot(templateScene(template, params), selected, {}, {});
  if (!result) throw new Error(`no snapshot for ${template}`);
  return result;
};
const line = (a: string, b: string): LineRef => canonicalLine([a, b]);
const find = (label: string) => CORE.find((c) => c[0] === label)!;
const named = (cases: readonly Case[], label: string) => base(cases.find((c) => c[0] === label)!);

describe('figure structure', () => {
  it('states what each definition admits, with no label or size in it', () => {
    const cube = figureStructure(named(CORE, 'cube').figure);
    expect(cube.faces).toHaveLength(6);
    expect(cube.rings.every((ring) => ring.square && ring.regular)).toBe(true);
    expect(cube.normals).toHaveLength(24);
    expect(cube.normals.every((n) => n.source === 'box-edge' && n.ring.includes(n.foot as string))).toBe(true);
    expect(cube.parallelClasses.map((c) => c.length)).toEqual([4, 4, 4]);
    const box = figureStructure(named(CORE, 'box').figure);
    expect(box.rings.map((ring) => ring.square)).toEqual([false, false, false, false, false, false]);
    const prism = figureStructure(named(CORE, 'prism 6').figure);
    expect(prism.rings.map((ring) => ring.cycle.length)).toEqual([6, 6]);
    expect(prism.normals).toHaveLength(12);
    expect(prism.normals.every((n) => n.source === 'prism-lateral')).toBe(true);
    expect(prism.parallelClasses).toHaveLength(7);
    expect(prism.equalClasses.map((c) => c.length)).toEqual([6, 12]);
    expect(figureStructure(named(CORE, 'prism 4').figure).rings.every((ring) => ring.square)).toBe(true);
    const pyramid = figureStructure(named(CORE, 'pyramid 6').figure);
    expect(pyramid.normals).toEqual([
      {
        line: line('S', auxiliaryId({ kind: 'midpoint', a: 'A', b: 'D' })),
        ring: ['A', 'B', 'C', 'D', 'E', 'F'],
        foot: 'centre',
        source: 'pyramid-axis',
      },
    ]);
    expect(figureStructure(named(CORE, 'pyramid 3').figure).normals[0].line[1]).toMatch(/^aux:.*division/);
    expect(figureStructure(named(CORE, 'tetrahedron').figure).equalClasses.map((c) => c.length)).toEqual([6]);
    expect(figureStructure(named(CORE, 'octahedron').figure).rings.every((ring) => ring.square)).toBe(true);
    expect(figureStructure(named(CORE, 'octahedron').figure).rings).toHaveLength(3);
  });
  it('marks the bases and the rings the definition states regular, and lists the lateral edges', () => {
    const roles = (label: string) => figureStructure(named(CORE, label).figure).rings.map((ring) => [ring.base, ring.stated] as const);
    expect(roles('cube').every(([, stated]) => !stated)).toBe(true);
    expect(roles('cube').filter(([base]) => base)).toHaveLength(2);
    expect(roles('prism 6')).toEqual([
      [true, true],
      [true, true],
    ]);
    expect(roles('pyramid 4')).toEqual([[true, true]]);
    expect(roles('tetrahedron')).toEqual([false, false, false, false].map(() => [false, true]));
    expect(roles('octahedron')).toEqual([false, false, false].map(() => [false, true]));
    const prism = figureStructure(named(CORE, 'prism 3').figure);
    expect(prism.laterals).toEqual(prism.rings[0].cycle.map((p, i) => [p, prism.rings[1].cycle[i]]));
    expect(figureStructure(named(CORE, 'cube').figure).laterals).toHaveLength(4);
    expect(figureStructure(named(CORE, 'pyramid 4').figure).laterals).toEqual([]);
    const general = figureStructure(named(GENERAL, 'general prism').figure);
    expect(general.laterals).toHaveLength(general.rings[0].cycle.length);
    expect(general.rings.map((ring) => [ring.base, ring.stated])).toEqual([[true, false]]);
  });
  it('exposes corresponding prism edges and stated parallelogram opposites as ordinary roles', () => {
    const prism = figureStructure(named(GENERAL, 'parallelepiped').figure);
    for (const group of [
      [line('A', 'B'), line('A1', 'B1')],
      [line('A', 'B'), line('C', 'D')],
      [line('B', 'C'), line('A', 'D')],
    ]) {
      expect(prism.parallelClasses).toContainEqual(group);
      expect(prism.equalClasses).toContainEqual(group);
    }
    const pyramid = figureStructure(named(GENERAL, 'parallelogram pyramid').figure);
    expect(pyramid.parallelClasses).toContainEqual([line('A', 'B'), line('C', 'D')]);
    const triangle = figureStructure(named(GENERAL, 'general prism').figure);
    expect(triangle.parallelClasses).toContainEqual([line('A', 'B'), line('A1', 'B1')]);
    expect(triangle.parallelClasses).not.toContainEqual([line('A', 'B'), line('B', 'C')]);
  });
  it('has no canonical centre for a polygon beyond a triangle with an odd number of sides', () => {
    expect(centreId(['A', 'B', 'C', 'D', 'E'])).toBeNull();
    expect(centreId(['A', 'B', 'C'])).not.toBeNull();
    expect(centreId(['A', 'B', 'C', 'D', 'E', 'F'])).toBe(auxiliaryId({ kind: 'midpoint', a: 'A', b: 'D' }));
    expect(figureStructure(null).faces).toEqual([]);
  });
  it('names the height of a general figure by its foot', () => {
    const prismNormals = figureStructure(named(GENERAL, 'general prism').figure).normals;
    expect(prismNormals).toHaveLength(1);
    expect(prismNormals[0]).toMatchObject({ source: 'general-height', foot: 'A' });
    expect(figureStructure(named(GENERAL, 'parallelogram pyramid').figure).normals[0].foot).toBe('centre');
    expect(figureStructure(named(GENERAL, 'general tetrahedron').figure).normals[0].source).toBe('general-height');
  });
  it('is exact truth: classes are parallel and equal, normals are perpendicular to their ring, for every figure', () => {
    for (const c of [...CORE, ...GENERAL, ...BIG]) {
      const snapshot = base(c),
        index = structuralIndex(snapshot),
        s = index.structure,
        at = (id: string) => index.position(id)!;
      const direction = ([a, b]: LineRef) => vSub(at(b), at(a));
      for (const group of s.parallelClasses)
        for (const other of group) expect(vParallel(direction(group[0]), direction(other)), `${c[0]} parallel`).toBe(true);
      for (const group of s.equalClasses)
        for (const other of group) expect(radEq(vLenSq(direction(group[0])), vLenSq(direction(other))), `${c[0]} equal`).toBe(true);
      for (const n of s.normals) {
        const plane = planeFromPoints(at(n.ring[0]), at(n.ring[1]), at(n.ring[2]))!;
        expect(vParallel(direction(n.line), plane.normal), `${c[0]} ${n.line}`).toBe(true);
        const foot = n.foot === 'centre' ? n.line.find((id) => id.startsWith('aux:'))! : n.foot;
        expect(n.line).toContain(foot);
        expect(radIsZero(vDot(plane.normal, vSub(at(foot), plane.point))), `${c[0]} foot ${foot}`).toBe(true);
        // The index finds every admitted normal by geometry alone.
        const found = index.normals(n.ring.slice(0, 3) as unknown as Triple);
        expect(found.some((entry) => index.onLine(entry.line).includes(n.line[0]) && index.onLine(entry.line).includes(n.line[1]))).toBe(
          true,
        );
      }
    }
  });
});

describe('structural index', () => {
  it('builds for every template within a few milliseconds, domain first, within the cap', () => {
    for (const c of [...CORE, ...GENERAL, ...BIG]) {
      const snapshot = base(c),
        start = performance.now(),
        index = structuralIndex(snapshot),
        total = index.all.length,
        elapsed = performance.now() - start;
      expect(elapsed, `${c[0]} build`).toBeLessThan(50); // about 2 ms measured locally
      expect(total).toBeLessThanOrEqual(INDEX_POINT_CAP);
      expect(index.all.slice(0, index.domain.length)).toEqual(index.domain);
      expect(index.domain).toEqual([...index.domain].sort());
      expect(structuralIndex(snapshot)).toBe(index);
    }
  });
  it('reads the normals of the base of a cube as its four lateral edges, with feet', () => {
    const index = structuralIndex(named(CORE, 'cube'));
    expect(index.normals(['A', 'B', 'C'])).toEqual([
      { line: ['A', 'A1'], foot: 'A' },
      { line: ['B', 'B1'], foot: 'B' },
      { line: ['C', 'C1'], foot: 'C' },
      { line: ['D', 'D1'], foot: 'D' },
    ]);
    expect(index.normals(['A1', 'B1', 'C1']).map((n) => n.foot)).toEqual(['A1', 'B1', 'C1', 'D1']);
  });
  it('leaves the foot of the space diagonal on a section plane open: the centroid is not a virtual point', () => {
    const index = structuralIndex(named(CORE, 'cube'));
    expect(index.foot('C1', ['A1', 'B', 'D'])).toBeNull();
    const normals = index.normals(['A1', 'B', 'D']);
    expect(normals).toContainEqual({ line: ['A', 'C1'], foot: null });
    expect(index.foot('A1', ['A1', 'B', 'D'])).toBe('A1');
  });
  it('puts the foot of the pyramid apex on the virtual centre of the base, in every source mode', () => {
    for (const label of ['pyramid 3', 'pyramid 4', 'pyramid 6', 'pyramid 4 lateral edge', 'pyramid 4 apothem']) {
      const snapshot = base(find(label)),
        index = structuralIndex(snapshot),
        figure = snapshot.figure as { base: readonly string[]; basePlane: string; apex: string };
      const centre = index.foot(figure.apex, figure.basePlane);
      expect(centre, label).not.toBeNull();
      expect(index.virtual.has(centre!), label).toBe(true);
      expect(centre).toBe(index.centre(figure.base));
      expect(index.structure.normals[0].line).toEqual(line(figure.apex, centre!));
      expect(index.normals(figure.basePlane)).toContainEqual({ line: line(figure.apex, centre!), foot: centre });
    }
    const hexagon = structuralIndex(named(CORE, 'pyramid 6'));
    expect(hexagon.virtual.get(hexagon.foot('S', ['A', 'B', 'C'])!)).toEqual({ kind: 'midpoint', a: 'A', b: 'D' });
  });
  it('lists the lines parallel to a side of the hexagonal prism, and the right angles of its base', () => {
    const index = structuralIndex(named(CORE, 'prism 6'));
    const parallels = index.parallels(['B', 'C']);
    expect(parallels).toContainEqual(['A', 'D']);
    expect(parallels).toContainEqual(['E', 'F']);
    expect(parallels).toContainEqual(['B1', 'C1']);
    expect(parallels).not.toContainEqual(['B', 'C']);
    const angles = index.rightAngles('C');
    expect(angles).toContainEqual([
      ['A', 'C'],
      ['C', 'D'],
    ]);
    expect(angles).toContainEqual([
      ['B', 'C'],
      ['C', 'C1'],
    ]);
    expect(angles.every(([a, b]) => a.includes('C') && b.includes('C'))).toBe(true);
  });
  it('lists points of a plane and a line, domain before virtual, including the endpoints', () => {
    const index = structuralIndex(named(CORE, 'cube'));
    const centre = index.centre(['A', 'B', 'C', 'D'])!;
    expect(index.onLine(['A', 'C'])).toEqual(['A', 'C', centre]);
    expect(index.onLine(['C', 'A'])).toEqual(['A', 'C', centre]);
    expect(index.onLine(['A', 'C1'])).toEqual(['A', 'C1']);
    const inBase = index.pointsIn(['A', 'B', 'C']);
    expect(inBase.slice(0, 4)).toEqual(['A', 'B', 'C', 'D']);
    expect(inBase).toHaveLength(9);
    expect(index.pointsIn('plane:unknown')).toEqual([]);
    expect(index.midpoint('A', 'C1')).toBeNull();
    expect(index.midpoint('A', 'B')).toBe(auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B' }));
  });
  it('lists segments of equal length, the sides of the cube first', () => {
    const index = structuralIndex(named(CORE, 'cube'));
    const equal = index.equalSegments(['A', 'B']);
    expect(equal.slice(0, 11)).toHaveLength(11);
    expect(equal.slice(0, 11).every(([a, b]) => index.domain.includes(a) && index.domain.includes(b))).toBe(true);
    expect(equal).not.toContainEqual(['A', 'B']);
    expect(
      equal.every(([a, b]) =>
        radEq(vLenSq(vSub(index.position(a)!, index.position(b)!)), vLenSq(vSub(index.position('A')!, index.position('B')!))),
      ),
    ).toBe(true);
  });
  it('tells the inside of the hull from outside, boundary included', () => {
    for (const c of [...CORE, ...GENERAL]) {
      const index = structuralIndex(base(c));
      for (const id of index.all) expect(index.inside(id), `${c[0]} ${id}`).toBe(true);
    }
    const index = structuralIndex(named(CORE, 'cube')),
      a = index.position('A')!,
      centre = index.position(index.centre(['A', 'B', 'C', 'D'])!)!;
    const outside: V3 = { x: vSub(a, vSub(centre, a)).x, y: vSub(a, vSub(centre, a)).y, z: a.z };
    expect(index.inside(outside)).toBe(false);
    expect(index.inside('nowhere')).toBe(false);
    // "Outside" is strict: boundary points and unknown points are not outside.
    expect(index.outside(outside)).toBe(true);
    expect(index.outside('nowhere')).toBe(false);
    for (const c of [...CORE, ...GENERAL]) {
      const all = structuralIndex(base(c));
      for (const id of all.all) expect(all.outside(id), `${c[0]} ${id}`).toBe(false);
    }
  });
  it('lets a given point stand for the construction it coincides with', () => {
    let scene = templateScene('cube', { a: '2' });
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const snapshot = createFigureSnapshot(scene, ['M'], {}, {})!,
      index = structuralIndex(snapshot),
      virtualId = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B' });
    expect(index.domain).toContain('M');
    expect(index.virtual.has(virtualId)).toBe(false);
    expect(index.canonical(virtualId)).toBe('M');
    expect(index.position(virtualId)).toEqual(index.position('M'));
    expect(index.midpoint('A', 'B')).toBe('M');
    // M is a domain point now: the line through it and the centre of the face ABB1A1 is a normal of the base.
    expect(index.normals(['A', 'B', 'C'])).toContainEqual({
      line: line('M', auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B1' })),
      foot: 'M',
    });
    expect(index.normals(['A', 'B', 'C'])).toHaveLength(5);
  });
  it('serves the points the question names first when the cap leaves no room for every midpoint', () => {
    const snapshot = base(BIG[0], ['E']),
      index = structuralIndex(snapshot);
    expect(index.all).toHaveLength(INDEX_POINT_CAP);
    expect(index.virtual.has(auxiliaryId({ kind: 'midpoint', a: 'E', b: 'F' }))).toBe(true);
    expect(index.virtual.has(auxiliaryId({ kind: 'midpoint', a: 'E', b: 'E1' }))).toBe(true);
    const plain = structuralIndex(base(BIG[0]));
    expect(plain.all).toHaveLength(INDEX_POINT_CAP);
    expect(plain.virtual.has(auxiliaryId({ kind: 'midpoint', a: 'E', b: 'F' }))).toBe(true);
  });
  it('is the same on every build and for every scale of the figure', () => {
    const shape = (size: string) => {
      const snapshot = createFigureSnapshot(templateScene('prism', { n: '6', a: size, h: size }), [], {}, {})!,
        index = structuralIndex(snapshot);
      return JSON.stringify({
        all: index.all,
        normals: index.normals(['A', 'B', 'C']),
        parallels: index.parallels(['B', 'C']),
        angles: index.rightAngles('C'),
        feet: [index.foot('A1', ['A', 'B', 'C']), index.footOnLine('A', ['B', 'C']), index.footOnLine('A', ['A', 'D'])],
      });
    };
    const reference = shape('2');
    for (const size of ['1', '2', '1/7', '3', 'sqrt(2)', '5/3', 'sqrt(3)']) expect(shape(size), size).toBe(reference);
  });
});

/** Brute force over all pairs with exact arithmetic only: the floating-point screens must lose nothing. */
describe('structural index against exact brute force', () => {
  it('decides near-endpoint incidence exactly in either line order', () => {
    for (const size of ['1', '1/7', 'sqrt(2)'])
      for (const n of ['99999999', '99999999999', '999999999999', '9999999999999999', '999999999999999999']) {
        let scene = templateScene('cube', { a: size });
        scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'D', m: '1', n } }).scene;
        scene = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'A', m: '1', n } }).scene;
        const index = structuralIndex(createFigureSnapshot(scene, ['M', 'N'], {}, {})!);
        const on = (a: string, b: string) =>
          index.all.filter((point) => {
            const start = index.position(a)!;
            return vParallel(vSub(index.position(b)!, start), vSub(index.position(point)!, start));
          });
        for (const [a, b] of [
          ['B', 'C'],
          ['B', 'D'],
        ] as const) {
          const expected = on(a, b);
          expect(index.onLine([a, b]), `${size}, ${n}, ${a}${b}`).toEqual(expected);
          expect(index.onLine([b, a]), `${size}, ${n}, ${b}${a}`).toEqual(expected);
        }
        expect(index.onLine(['B', 'D'])).toContain('M');
        expect(index.onLine(['B', 'C'])).not.toContain('N');
      }
  });

  it('keeps incidence and parallelism when the named direction is smaller than its approximation error', () => {
    let scene = templateScene('box', { a: '1', b: '2', c: '1' });
    scene = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'C', m: '7', n: '9999999999999999993' } }).scene;
    scene = addPoint(scene, { name: 'P', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'C', m: '13', n: '9999999999999999987' } }).scene;
    scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'P' } }).scene;
    scene = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'ratio', a: 'A', b: 'P', m: '3', n: '1' } }).scene;
    const index = structuralIndex(createFigureSnapshot(scene, ['M', 'P', 'K', 'N'], {}, {})!);
    const origin = index.position('A')!,
      diagonal = vSub(index.position('C')!, origin);
    const members = index.all.filter((point) => vParallel(diagonal, vSub(index.position(point)!, origin)));
    expect(members).toEqual(expect.arrayContaining(['C', 'K', 'M', 'N', 'P']));
    for (const end of ['C', 'M', 'P']) {
      expect(index.onLine(['A', end])).toEqual(members);
      expect(index.onLine([end, 'A'])).toEqual(members);
    }
    expect(index.parallels(['A', 'M'])).toContainEqual(line('A1', 'C1'));
  });

  it('keeps a right angle when rounding changes a very short ray direction', () => {
    let scene = templateScene('box', { a: '1', b: '2', c: '1' });
    for (const [name, x, y] of [
      ['P', '85', '180'],
      ['Q', '155', '320'],
      ['R', '285', '80'],
    ]) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x: `${x}/10^20`, y: `${y}/10^20`, z: '0' } }).scene;
    }
    const index = structuralIndex(createFigureSnapshot(scene, ['P', 'Q', 'R'], {}, {})!);
    const p = index.position('P')!,
      pq = vSub(index.position('Q')!, p),
      pr = vSub(index.position('R')!, p);
    expect(radIsZero(vDot(pq, pr))).toBe(true);
    expect(index.rightAngles('P')).toContainEqual([line('P', 'Q'), line('P', 'R')]);
  });

  for (const c of [...CORE, ...GENERAL]) {
    it(`${c[0]}: lines, planes and perpendiculars agree`, () => {
      const index = structuralIndex(base(c)),
        ids = index.all,
        pos = ids.map((id) => index.position(id)!),
        n = ids.length;
      const sub = (i: number, j: number) => vSub(pos[j], pos[i]);
      const distinct = (i: number, j: number) => !vEq(pos[i], pos[j]);
      // pointsIn / onLine
      const triple: Triple = [index.domain[0], index.domain[1], index.domain[2]];
      for (let k = 3; k < index.domain.length; k++) {
        const plane = planeFromPoints(pos[0], pos[1], pos[2]);
        if (!plane) continue;
        const expected = ids.filter((_, m) => radIsZero(vDot(plane.normal, vSub(pos[m], plane.point))));
        expect(index.pointsIn(triple)).toEqual(expected);
        break;
      }
      const carrierOf = (i: number, j: number) => ids.filter((_, k) => vParallel(sub(i, j), sub(i, k)));
      // The name of a carrier is its two lowest-ranked distinct points.
      const names = new Map<string, readonly [number, number]>();
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          if (!distinct(i, j)) continue;
          const carrier = carrierOf(i, j).map((id) => ids.indexOf(id));
          const first = carrier[0],
            second = carrier.find((k) => distinct(first, k))!;
          names.set(`${first}|${second}`, [first, second]);
        }
      const rank = (name: readonly [number, number]) => (ids[name[0]] ? line(ids[name[0]], ids[name[1]]) : null);
      // parallels, as a set and symmetric
      for (const [, name] of [...names].slice(0, 12)) {
        const here = rank(name)!;
        const expected = [...names.values()]
          .filter((other) => other !== name && vParallel(sub(...name), sub(...other)) && !carrierOf(...name).includes(ids[other[0]]))
          .map((other) => rank(other)!);
        const actual = index.parallels(here);
        expect([...actual].sort().map(String)).toEqual([...expected].sort().map(String));
        for (const other of actual) expect(index.parallels(other), `${c[0]} symmetric`).toContainEqual(here);
      }
      // normals of a face plane: exact perpendicular carriers anchored at a domain point
      const plane = planeFromPoints(pos[0], pos[1], pos[2]);
      if (plane) {
        const expected = [...names.values()]
          .filter((name) => name[0] < index.domain.length && vParallel(sub(...name), plane.normal))
          .map((name) => rank(name)!);
        expect(
          index
            .normals(triple)
            .map((entry) => entry.line)
            .sort()
            .map(String),
        ).toEqual([...expected].sort().map(String));
      }
      // rightAngles at a domain point: the perpendicular pairs of lines through it, counted exactly
      for (const at of index.domain.slice(0, 4)) {
        const through = [...names.values()].filter((name) => carrierOf(...name).includes(at)).map((name) => sub(...name));
        let expected = 0;
        for (let a = 0; a < through.length; a++)
          for (let b = a + 1; b < through.length; b++) if (radIsZero(vDot(through[a], through[b]))) expected++;
        const pairs = index.rightAngles(at);
        expect(pairs, `${c[0]} ${at}`).toHaveLength(expected);
        const o = ids.indexOf(at),
          other = (ray: LineRef) => ids.indexOf(ray.find((id) => id !== at)!);
        for (const [first, second] of pairs) expect(radIsZero(vDot(sub(o, other(first)), sub(o, other(second))))).toBe(true);
      }
    });
  }
});

describe('structural index feet', () => {
  it('gives the foot of a point on a plane or a line, exactly, when it is an index point', () => {
    const index = structuralIndex(named(CORE, 'box'));
    expect(index.foot('C1', ['A', 'B', 'C'])).toBe('C');
    expect(index.footOnLine('C', ['A', 'B'])).toBe('B');
    expect(index.footOnLine('A', ['A', 'B'])).toBe('A');
    expect(index.footOnLine('C1', ['A', 'C'])).toBe('C');
    const hex = structuralIndex(named(CORE, 'prism 6'));
    expect(hex.footOnLine('A', ['B', 'C'])).toBeNull();
    expect(hex.footOnLine('F', ['A', 'D'])).toBeNull();
    expect(hex.footOnLine('B', ['A', 'D'])).toBeNull();
    expect(hex.footOnLine('C', ['A', 'D'])).toBeNull();
  });
});
