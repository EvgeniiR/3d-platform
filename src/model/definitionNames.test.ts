/**
 * A point's definition names a line the way the figure does.
 *
 * “One object, two names” was closed for the lines themselves, and the sentence a point's
 * definition is written as was the row standing next to them: it read the order stored in the
 * definition, so “midpoint of CA” stood one row away, in the very same list of “All objects”,
 * from the segment that row above called AC. That is why the sweep over every ordered pair of
 * points lives beside the other surfaces rather than here — `surfaceNames` in
 * `src/app/segmentNames.test.ts` compares these sentences with the strip, the heading, the
 * statement and the messages in one comparison, which is the only way «one row away from each
 * other» can be checked at all.
 *
 * What is left here is what only the model can say. A face reaches a definition as a
 * traversal and not as a pair, so the two basis edges of a point on a face are named out of
 * one; and three definitions carry a direction, where the sentence keeps it in words instead
 * of in the order of the letters — a ratio names the end it counts from, a point on a line
 * stays a vector equation — and those sentences are read back as arithmetic to show they
 * still land on the point the definition builds. The last block reads every kind of
 * definition letter by letter and refuses any letter the figure did not give out.
 */

import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { topologyEdgeKeys } from './figure';
import { resolveScene } from './resolveScene';
import { faceName, faceRefsForDisplay, lineNameForDisplay, pointName } from './sceneNames';
import { addPoint, withBody, withSection } from './sceneObjects';
import { sceneFromTemplate } from './sceneTemplate';
import { describeDefinition } from './sceneWording';
import { SPACE_TARGET, type BodyRadius, type PointDef, type Scene } from './types';
import { facesOf } from '../test/scenes';

/**
 * A cube plus two constructed points whose names run against the order they were built in:
 * M is built first and K second, so “by creation order” and “by name” disagree, and a
 * definition over the pair tells the two rules apart.
 */
function figure(): Scene {
  const built = sceneFromTemplate('cube', { a: '2' });
  if (!built.ok) throw new Error(built.error);
  const face = facesOf(built.scene)[0].ids;
  const middle = addPoint(built.scene, {
    name: 'M',
    role: 'aux',
    def: { kind: 'midpoint', a: face[0], b: face[2] },
  });
  return addPoint(middle.scene, {
    name: 'K',
    role: 'aux',
    def: { kind: 'on-face', refs: face, u: '1/3', v: '1/4' },
  }).scene;
}

function edgesOf(scene: Scene): Set<string> {
  return topologyEdgeKeys(facesOf(scene));
}

/** Ordered pairs of points: the sentence must not depend on which end came first. */
function pointPairs(scene: Scene): [string, string][] {
  const ids = scene.points.map((point) => point.id);
  const pairs: [string, string][] = [];
  for (const a of ids) for (const b of ids) if (a !== b) pairs.push([a, b]);
  return pairs;
}

describe('every definition names a line the same way', () => {
  /**
   * The two basis edges a point on a face is measured along — “on face ABCD: 1/3 along AB, 1/4 along AD” — are the one place a definition writes a line out of a traversal instead of
   * out of a pair. They already agree, because the display traversal of a face starts at its
   * smallest name and both edges leaving it are therefore spelled the way the figure spells
   * them; this is what would say so if that ever stopped holding.
   */
  it('agrees about the basis edges a point on a face is measured along', () => {
    const scene = figure();
    const edges = edgesOf(scene);
    let checked = 0;
    for (const face of facesOf(scene)) {
      for (const refs of [face.ids, [...face.ids].reverse()]) {
        const text = describeDefinition(scene, edges, { kind: 'on-face', refs, u: '1/3', v: '1/4' });
        const read = /^на грани \S+: \S+ по (\S+), \S+ по (\S+)$/.exec(text);
        expect(read, text).not.toBeNull();
        if (!read) continue;
        const shown = faceRefsForDisplay(scene, refs);
        expect(read[1], text).toBe(lineNameForDisplay(scene, shown[0], shown[1]));
        expect(read[2], text).toBe(lineNameForDisplay(scene, shown[0], shown[shown.length - 1]));
        checked += 1;
      }
    }
    // Six faces of the cube, each walked in both directions.
    expect(checked).toBe(12);
  });
});

/**
 * A definition whose ends carry a direction still says where its point is.
 *
 * The line in a definition is written the way the figure names it — “on segment AC”, never
 * “on segment CA” — because the row above it in the same catalogue calls that line AC. Two
 * definitions counted the direction of the pair instead of just naming it: a ratio is
 * measured from one end, and a point on a line is written as a vector equation along it. So
 * the sentence has to carry that end in words of its own, and here it is read back as
 * arithmetic: every ordered pair of vertices, several coefficients, and the point the
 * sentence describes has to be the point the definition builds.
 */
describe('a directed definition still says where its point is', () => {
  const at = (scene: Scene, id: string): number[] => {
    const position = resolveScene(scene).byId.get(id)?.position;
    if (!position) throw new Error(`point ${id} was not computed`);
    return [radToNumber(position.x), radToNumber(position.y), radToNumber(position.z)];
  };

  /** Every point name of the scene, longest first, so «A₁» is read before «A». */
  const names = (scene: Scene): string =>
    scene.points
      .map((point) => pointName(scene, point.id))
      .sort((left, right) => right.length - left.length)
      .join('|');

  const idOf = (scene: Scene, shown: string): string => {
    const point = scene.points.find((candidate) => pointName(scene, candidate.id) === shown);
    if (!point) throw new Error(`the scene has no point ${shown}`);
    return point.id;
  };

  /** `-1/2`, `2`, `1/3` — the same plain fractions the definition accepts. */
  const value = (text: string): number => {
    const [top, bottom] = text.split('/');
    return Number(top) / (bottom === undefined ? 1 : Number(bottom));
  };

  const along = (from: number[], to: number[], t: number): number[] =>
    from.map((coordinate, axis) => coordinate + t * (to[axis] - from[axis]));

  const close = (left: number[], right: number[]): void => {
    for (let axis = 0; axis < 3; axis += 1) expect(left[axis]).toBeCloseTo(right[axis], 12);
  };

  it('reads a ratio back onto the point it builds', () => {
    const scene = figure();
    const name = names(scene);
    const pattern = new RegExp(`^на (?:ребре|отрезке) (${name})(${name}), (\\d+) : (\\d+) от (${name})$`);
    const sentences = new Map<string, string>();
    for (const [a, b] of pointPairs(scene)) {
      for (const [m, n] of [
        ['1', '3'],
        ['2', '1'],
      ]) {
        const built = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'ratio', a, b, m, n } });
        const text = describeDefinition(built.scene, edgesOf(built.scene), built.scene.points.at(-1)!.def);
        const read = pattern.exec(text);
        expect(read, text).not.toBeNull();
        if (!read) continue;
        const [, first, second, share, rest, from] = read;
        // The line is named as the figure names it — the same word the drawn segment, the
        // status strip and the statement use for it.
        expect(`${first}${second}`, text).toBe(lineNameForDisplay(scene, a, b));
        // And the end the ratio is counted from is named separately, so the sentence still
        // picks out one point of that line and not its mirror.
        const ends = [first, second];
        expect(ends, text).toContain(from);
        const other = ends[0] === from ? ends[1] : ends[0];
        const t = Number(share) / (Number(share) + Number(rest));
        close(at(built.scene, built.id), along(at(scene, idOf(scene, from)), at(scene, idOf(scene, other)), t));
        // Two different points are never written as one sentence.
        const seen = sentences.get(text);
        expect(seen === undefined || seen === `${a}|${b}|${m}|${n}`, text).toBe(true);
        sentences.set(text, `${a}|${b}|${m}|${n}`);
      }
    }
  });

  it('reads a point on a line back onto the point it builds, and names that point', () => {
    const scene = figure();
    for (const [a, b] of pointPairs(scene)) {
      for (const t of ['1/3', '-1/2', '2']) {
        const built = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'on-line', a, b, t } });
        // The alternation is read off the scene the sentence is written about, Q included:
        // the letter to the left of the equals sign has to be a name of that scene, and the
        // fixed «P» this once printed is a name of no scene at all.
        const name = names(built.scene);
        const pattern = new RegExp(`^на прямой (${name})(${name}), (${name})(${name}) = (\\S+)·(${name})(${name})$`);
        const text = describeDefinition(built.scene, edgesOf(built.scene), built.scene.points.at(-1)!.def, built.id);
        const read = pattern.exec(text);
        expect(read, text).not.toBeNull();
        if (!read) continue;
        const [, first, second, origin, subject, factor, from, to] = read;
        expect(`${first}${second}`, text).toBe(lineNameForDisplay(scene, a, b));
        // The sentence is about one point, and the point it is about is the one it names.
        expect(subject, text).toBe(pointName(built.scene, built.id));
        // The equation is directed and stays as it is: the point is measured from `origin`
        // along the vector written after the coefficient, and reading it that way lands on it.
        const start = at(scene, idOf(scene, origin));
        const tail = at(scene, idOf(scene, from));
        const head = at(scene, idOf(scene, to));
        close(
          at(built.scene, built.id),
          start.map((coordinate, axis) => coordinate + value(factor) * (head[axis] - tail[axis])),
        );
      }
    }
  });

  /**
   * A ghost under the cursor is described before it is a point, so there is no name to put
   * on the left of the equals sign — and none is invented. The sentence then states the same
   * fact the way the ratio row does, and it still lands on the place the click would fill.
   */
  it('says where an unnamed point on a line would go without naming it', () => {
    const scene = figure();
    const name = names(scene);
    const pattern = new RegExp(`^на прямой (${name})(${name}), (\\S+)·(${name})(${name}) от (${name})$`);
    for (const [a, b] of pointPairs(scene)) {
      for (const t of ['1/3', '-1/2', '2']) {
        const text = describeDefinition(scene, edgesOf(scene), { kind: 'on-line', a, b, t });
        const read = pattern.exec(text);
        expect(read, text).not.toBeNull();
        if (!read) continue;
        const [, first, second, factor, from, to, origin] = read;
        expect(`${first}${second}`, text).toBe(lineNameForDisplay(scene, a, b));
        const built = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'on-line', a, b, t } });
        const start = at(scene, idOf(scene, origin));
        const tail = at(scene, idOf(scene, from));
        const head = at(scene, idOf(scene, to));
        close(
          at(built.scene, built.id),
          start.map((coordinate, axis) => coordinate + value(factor) * (head[axis] - tail[axis])),
        );
      }
    }
  });
});

/**
 * A definition writes no letter of its own.
 *
 * Every letter in these sentences stands for something the teacher can point at on the
 * drawing — a point, a face read as its points, a solid read as the points it stands on —
 * with one exception the platform decided on purpose: the coordinate frame a longitude is
 * measured against (D-083). A letter that is none of those is a letter the sentence made up,
 * and the reader has to guess what it means. That is what «на прямой AC, CP = 5/4·CA» did to
 * a point the catalogue had just named Q: `P` was a placeholder for «the point this row is
 * about», printed where a name belongs.
 *
 * So this reads every kind of definition back letter by letter instead of comparing wordings.
 * A kind added tomorrow has to appear in the table below — the type of the table says so —
 * and any placeholder it prints is caught here rather than in a screenshot.
 */
describe('every letter of a definition is a name the figure gave out', () => {
  /** Latin letter runs of a sentence: «на грани ABCD: 1/3 по AB» gives ABCD and AB. */
  const LETTERS = /[A-Za-z][A-Za-z₀-₉]*/g;

  /**
   * The only letters a definition may write that are not points: the coordinate frame — against
   * which a longitude on a sphere is stated (D-083) and a point on an axis is given (D-102) — and
   * the name of a coordinate along an axis.
   */
  const FRAME = new Set(['Ox', 'Oy', 'Oz', 'Oxy', 'Ozx', 'Oyz', 'x', 'y', 'z']);

  /** Can this run of letters be read as point names one after another — «ABCD», «CQ»? */
  const spellable = (names: readonly string[], token: string): boolean =>
    token === '' || names.some((name) => token.startsWith(name) && spellable(names, token.slice(name.length)));

  const strangers = (scene: Scene, text: string): string[] => {
    const shown = scene.points.map((point) => pointName(scene, point.id));
    return (text.match(LETTERS) ?? []).filter((token) => !FRAME.has(token) && !spellable(shown, token));
  };

  /** A cube with two constructed points and an axis, carrying all three round solids. */
  function figureWithSolids(): Scene {
    const base = addPoint(figure(), { name: 'O', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '0' } });
    const top = addPoint(base.scene, { name: 'O1', role: 'aux', def: { kind: 'coords', x: '1', y: '1', z: '2' } });
    const radius: BodyRadius = { kind: 'expr', value: '1' };
    let scene = withBody(top.scene, { kind: 'cylinder', base: base.id, top: top.id, radius });
    scene = withBody(scene, { kind: 'cone', base: base.id, apex: top.id, radius });
    return withBody(scene, { kind: 'sphere', center: base.id, radius });
  }

  /**
   * One sample of every kind of definition, over the same figure. The table is typed by the
   * kind, so a new kind of point cannot be added to the model without being described here.
   */
  function samples(scene: Scene): Record<PointDef['kind'], PointDef[]> {
    const [a, b, c, d] = scene.points.map((point) => point.id);
    const vertices = scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
    const face = facesOf(scene)[0].ids;
    const cylinder = scene.bodies.find((body) => body.kind === 'cylinder')?.id ?? '';
    const cone = scene.bodies.find((body) => body.kind === 'cone')?.id ?? '';
    const sphere = scene.bodies.find((body) => body.kind === 'sphere')?.id ?? '';
    return {
      coords: [{ kind: 'coords', x: '1', y: '2', z: '3' }],
      origin: [{ kind: 'origin' }],
      midpoint: [{ kind: 'midpoint', a, b }],
      ratio: [{ kind: 'ratio', a, b, m: '1', n: '3' }],
      'polyhedron-center': [{ kind: 'polyhedron-center', refs: vertices, definition: 'center-of-symmetry' }],
      'polyhedron-sphere-center': [
        { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: vertices },
        { kind: 'polyhedron-sphere-center', sphere: 'circumscribed', refs: vertices },
      ],
      'cone-sphere-center': [
        { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: cone },
        { kind: 'cone-sphere-center', sphere: 'circumscribed', bodyId: cone },
      ],
      'face-center': [{ kind: 'face-center', refs: face, definition: 'parallelogram-diagonals' }],
      'face-incenter': [{ kind: 'face-incenter', refs: face }],
      'face-circumcenter': [{ kind: 'face-circumcenter', refs: face }],
      'face-common-circle-center': [{ kind: 'face-common-circle-center', refs: face }],
      'on-face': [{ kind: 'on-face', refs: face, u: '1/3', v: '1/4' }],
      'on-line': [
        { kind: 'on-line', a, b, t: '5/4' },
        { kind: 'on-line', axis: 'y', t: '2' },
      ],
      'cross-sphere': [{ kind: 'cross-sphere', bodyId: sphere, a, b, branch: 'first' }],
      'cross-circle': [{ kind: 'cross-circle', circleId: '', a, b, branch: 'first' }],
      'on-circle': [{ kind: 'on-circle', circleId: '', chart: 'positive', u: '1/2' }],
      'on-body': [
        { kind: 'on-body', bodyId: cylinder, surface: 'base', u: '1/2', v: '0' },
        { kind: 'on-body', bodyId: cylinder, surface: 'top', u: '1', v: '0' },
        { kind: 'on-body', bodyId: cone, surface: 'side', u: '1/2', v: '0' },
        { kind: 'on-body', bodyId: sphere, surface: 'sphere', chart: 'positive', u: '0', v: '0' },
        { kind: 'on-body', bodyId: sphere, surface: 'sphere', chart: 'negative', u: '1/2', v: '0' },
      ],
      'cross-lines': [{ kind: 'cross-lines', a, b, c, d }],
      'on-plane': [{ kind: 'on-plane', refs: [a, b, c], solve: 'z', first: '1', second: '2' }],
      translate: [{ kind: 'translate', point: a, a: b, b: c }],
      'ray-length': [
        { kind: 'ray-length', a: b, b: a, length: { kind: 'to-point', from: c, to: d } },
        { kind: 'ray-length', a, b, length: { kind: 'expr', value: '5/2' } },
      ],
      'sss-point': [
        {
          kind: 'sss-point',
          a,
          b,
          plane: { kind: 'face', refs: face },
          fromA: { kind: 'to-point', from: c, to: d },
          fromB: { kind: 'expr', value: '3' },
          side: 1,
        },
      ],
      'tetrahedron-box': [{ kind: 'tetrahedron-box', plus: [a, b, c], minus: d }],
      'cross-plane': [
        { kind: 'cross-plane', a, b, refs: face },
        { kind: 'cross-plane', a, b, refs: [c, d, a, face[0]], form: 'parallel-line' },
        { kind: 'cross-plane', a, b, refs: [c, d, a, face[0]], form: 'parallel-line', shift: '1/4' },
      ],
      'cross-axis-plane': [
        { kind: 'cross-axis-plane', axis: 'z', plane: { refs: face } },
        { kind: 'cross-axis-plane', axis: 'x', plane: { form: 'equation', refs: [], equation: ['1', '2', '0', '3'] } },
      ],
      'cross-planes': [
        { kind: 'cross-planes', planes: [{ refs: face }, { refs: [], form: 'coordinate-xy' }], offset: 2 },
      ],
      'foot-plane': [
        { kind: 'foot-plane', point: c, refs: face },
        { kind: 'foot-plane', point: c, refs: [d, a, b, face[0], face[1]], form: 'parallel-lines' },
        { kind: 'foot-plane', point: c, refs: [], form: 'coordinate-zx' },
        { kind: 'foot-plane', point: c, refs: [d], form: 'axis-perpendicular-z' },
      ],
      'foot-line': [
        { kind: 'foot-line', point: c, a, b },
        { kind: 'foot-line', point: c, axis: 'x' },
      ],
      'normal-offset': [
        { kind: 'normal-offset', point: c, refs: face, length: { kind: 'expr', value: '2' }, toward: d },
        { kind: 'normal-offset', point: c, refs: face, length: { kind: 'to-point', from: a, to: b }, toward: d, opposite: true },
      ],
      'reflect-point': [{ kind: 'reflect-point', point: c, center: d }],
      homothety: [{ kind: 'homothety', point: c, center: d, factor: '-2' }],
      'reflect-plane': [
        { kind: 'reflect-plane', point: c, refs: face },
        { kind: 'reflect-plane', point: c, refs: [d, ...face], form: 'parallel-plane' },
      ],
      'triangle-point': [
        { kind: 'triangle-point', centre: 'centroid', refs: [a, b, c] },
        { kind: 'triangle-point', centre: 'incentre', refs: [a, b, c] },
        { kind: 'triangle-point', centre: 'circumcentre', refs: [a, b, c] },
        { kind: 'triangle-point', centre: 'orthocentre', refs: [a, b, c] },
      ],
      'bisector-foot': [{ kind: 'bisector-foot', at: a, a: b, b: c }],
      'common-perpendicular': [{ kind: 'common-perpendicular', on: [a, b], other: [c, d] }],
      'dihedral-arm': [{ kind: 'dihedral-arm', edge: [b, a], at: a, witness: d, divisor: 3 }],
      'surface-route-crossing': [{ kind: 'surface-route-crossing', firstFace: face, secondFace: facesOf(scene)[1].ids, from: a, to: b }],
      'rim-angle': [{ kind: 'rim-angle', bodyId: cylinder, cap: 'top', angle: '30' }],
      'sphere-angle': [
        { kind: 'sphere-angle', bodyId: sphere, latitude: '45', longitude: '30' },
        { kind: 'sphere-angle', bodyId: sphere, latitude: '0', longitude: '0' },
        { kind: 'sphere-angle', bodyId: sphere, latitude: '90', longitude: '0' },
      ],
      'side-angle': [{ kind: 'side-angle', bodyId: cone, angle: '30', t: '1/3' }],
    };
  }

  it('writes no letter that is not a point, a face or a solid of the scene', () => {
    const scene = figureWithSolids();
    const edges = edgesOf(scene);
    let checked = 0;
    for (const defs of Object.values(samples(scene))) {
      expect(defs.length).toBeGreaterThan(0);
      for (const def of defs) {
        // Both ways the sentence is asked for: about a point of the scene, and about a spot
        // that has none yet — the ghost under the cursor before the click that fixes it.
        const named = addPoint(scene, { name: 'Q', role: 'aux', def });
        for (const [where, text] of [
          ['о точке задачи', describeDefinition(named.scene, edges, def, named.id)] as const,
          ['о призраке под курсором', describeDefinition(scene, edges, def)] as const,
        ]) {
          const sentence = `${where}: ${text}`;
          expect(strangers(where === 'о точке задачи' ? named.scene : scene, text), sentence).toEqual([]);
          checked += 1;
        }
      }
    }
    expect(checked).toBe(2 * Object.values(samples(scene)).flat().length);
  });
});

describe('a plane given by parallelism is spoken in its field style', () => {
  it('names the construction inside every sentence that says “by the plane”', () => {
    const built = sceneFromTemplate('pyramid', { n: '3', a: '6', h: '4' });
    if (!built.ok) throw new Error(built.error);
    const idOf = (name: string) => built.scene.points.find((point) => point.name === name)?.id ?? name;
    let scene = addPoint(built.scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: idOf('A'), b: idOf('S') } }).scene;
    scene = addPoint(scene, { name: 'L', role: 'aux', def: { kind: 'midpoint', a: idOf('B'), b: idOf('S') } }).scene;
    const edges = edgesOf(scene);
    const plane = { refs: ['K', 'L', idOf('S'), idOf('C')], form: 'parallel-line' as const };
    expect(describeDefinition(scene, edges, { kind: 'cross-plane', a: idOf('A'), b: idOf('C'), ...plane })).toBe(
      'пересечение AC с плоскостью (K, L ∥ SC)',
    );
    expect(describeDefinition(scene, edges, { kind: 'cross-plane', a: idOf('A'), b: idOf('C'), ...plane, shift: '1/8' })).toBe(
      'пересечение AC с плоскостью, параллельной (K, L ∥ SC)',
    );
    expect(
      describeDefinition(scene, edges, {
        kind: 'foot-plane',
        point: idOf('A'),
        refs: ['K', idOf('A'), idOf('B'), idOf('B'), idOf('C')],
        form: 'parallel-lines',
      }),
    ).toBe('проекция A на плоскость (K ∥ AB, BC)');
    expect(
      describeDefinition(scene, edges, {
        kind: 'reflect-plane',
        point: idOf('S'),
        refs: ['K', idOf('A'), idOf('B'), idOf('C')],
        form: 'parallel-plane',
      }),
    ).toBe('симметрична S относительно плоскости (K ∥ ABC)');
  });
});

describe('the sentences of the coordinate frame (D-102)', () => {
  it('speak the origin, an axis and the frame planes in the textbook notation', () => {
    const scene = figure();
    const edges = edgesOf(scene);
    const idOf = (name: string) => scene.points.find((point) => point.name === name)!.id;
    const say = (def: PointDef) => describeDefinition(scene, edges, def);
    expect(say({ kind: 'origin' })).toBe('начало координат');
    expect(say({ kind: 'on-line', axis: 'y', t: '2' })).toBe('на оси Oy, y = 2');
    expect(say({ kind: 'foot-line', point: idOf('M'), axis: 'z' })).toBe('проекция M на ось Oz');
    expect(say({ kind: 'foot-plane', point: idOf('M'), refs: [], form: 'coordinate-zx' })).toBe('проекция M на плоскость Ozx');
    expect(say({ kind: 'foot-plane', point: idOf('M'), refs: [idOf('K')], form: 'axis-perpendicular-x' })).toBe(
      'проекция M на плоскость через K параллельно Oyz',
    );
  });
});

describe('the defining roles stay visible in construction names', () => {
  it('names the start of the ray separately from the segment supplying its length', () => {
    const scene = figure();
    const edges = edgesOf(scene);
    const say = (a: string, b: string, from: string, to: string) =>
      describeDefinition(scene, edges, { kind: 'ray-length', a, b, length: { kind: 'to-point', from, to } });
    const forward = say('M', 'K', 'A1', 'B1');
    expect(forward).toContain('на луче MK');
    expect(forward).toContain('на расстоянии A₁B₁ от M');
    expect(say('M', 'K', 'B1', 'A1')).toBe(forward);
    const backward = say('K', 'M', 'A1', 'B1');
    expect(backward).toContain('на луче KM');
    expect(backward).toContain('на расстоянии A₁B₁ от K');
  });

  it('pairs each distance with its vertex and spells out the selected triangle plane', () => {
    const scene = figure();
    const edges = edgesOf(scene);
    const refs = facesOf(scene).find(({ ids }) => ids.includes('A') && ids.includes('B') && ids.includes('C'))!.ids;
    const apex: PointDef = {
      kind: 'sss-point',
      a: 'A',
      b: 'B',
      plane: { kind: 'face', refs },
      fromA: { kind: 'to-point', from: 'A1', to: 'D1' },
      fromB: { kind: 'expr', value: '3' },
      side: 1,
    };
    const text = describeDefinition(scene, edges, apex);
    expect(text).toContain(`в плоскости ${faceName(scene, refs)}`);
    expect(text).toContain('на расстоянии A₁D₁ от A');
    expect(text).toContain('3 от B');
    const reversed = describeDefinition(scene, edges, { ...apex, a: 'B', b: 'A', fromA: apex.fromB, fromB: apex.fromA, side: -1 });
    expect(reversed).toContain('на расстоянии 3 от B');
    expect(reversed).toContain('A₁D₁ от A');
  });

  it('uses the name of an equation plane in both an axis intersection and a plane intersection', () => {
    const scene = withSection(figure(), { refs: [], form: 'equation', equation: ['1', '0', '0', '2'] }, SPACE_TARGET);
    const edges = edgesOf(scene);
    const equation = { refs: [], form: 'equation', equation: ['-3', '0', '0', '-6'] } as const;
    const axis = describeDefinition(scene, edges, { kind: 'cross-axis-plane', axis: 'x', plane: equation });
    expect(axis).toContain('оси Ox');
    expect(axis).toContain('с плоскостью α');
    const line = describeDefinition(scene, edges, {
      kind: 'cross-planes',
      planes: [{ refs: [], form: 'coordinate-xy' }, equation],
      offset: 2,
    });
    expect(line).toContain('общей прямой плоскостей');
    expect(line).toContain('Oxy и α');
  });

  it('names the undirected hinge, the vertex, the half-plane witness and the distance share of a dihedral arm', () => {
    const scene = figure();
    const edges = edgesOf(scene);
    const arm: PointDef = { kind: 'dihedral-arm', edge: ['B', 'A'], at: 'A', witness: 'A1', divisor: 3 };
    const text = describeDefinition(scene, edges, arm);
    expect(text).toContain('луче из A, перпендикулярном ребру AB');
    expect(text).toContain('в полуплоскости точки A₁');
    expect(text).toContain('1/3 расстояния от A₁ до прямой ребра');
    expect(describeDefinition(scene, edges, { ...arm, edge: ['A', 'B'] })).toBe(text);
    expect(describeDefinition(scene, edges, { ...arm, witness: 'D1', divisor: 2 })).toContain('1/2 расстояния от D₁');
  });
});
