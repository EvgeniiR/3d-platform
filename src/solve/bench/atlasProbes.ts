/**
 * Structural probes for the coverage atlas: authored configurations that the task book and the
 * generic configuration matrix do not enumerate, each with an independent coordinate-oracle
 * expectation and the roadmap package (P07-P10) whose gap it would expose. Enumeration never runs a
 * solver. A probe is a structure, not a parameter variant: numeric sizes are fixed per figure and
 * the structure key carries none of them.
 */
import type { LibraryExtraPoint, LibrarySlotValue, LibraryTask } from '../../tasks/library';
import type { TaskKind } from '../types';
import {
  atlasGeometry,
  classifyCorners,
  dist,
  hullFaces,
  hullMeasures,
  type PolygonClass,
  lineLineDistance,
  lineLineRelation,
  linePlaneAngle,
  linePlaneRelation,
  planeNormal,
  planeSection,
  POLYGON_WORDS,
  segmentPlaneParameter,
  sub,
  type AtlasExpectation,
  type AtlasGeometry,
  type Vec,
  WEAKER_CLASSES,
} from './atlasOracle';

export type ProbePackage = 'P07' | 'P08-A' | 'P08-B' | 'P09' | 'P10';
export type ProbeFamily =
  | 'equivalent-authoring'
  | 'segment-plane'
  | 'line-plane-angle'
  | 'skew-distance'
  | 'selected-body'
  | 'section-classification'
  | 'body-classification'
  | 'line-incidence';

export interface AtlasProbe {
  readonly id: string;
  readonly package: ProbePackage;
  readonly family: ProbeFamily;
  /** Figure frame of the probe; part of the domain denominator. */
  readonly figure: string;
  /** Stable structural identity without numeric parameter values. */
  readonly structure: string;
  /** Probes of one group author the same mathematical situation in different ways and share one expectation. */
  readonly group?: string;
  readonly variant?: string;
  readonly expectation: AtlasExpectation;
  readonly task: LibraryTask;
}

export const ATLAS_PROBE_DOMAIN = {
  version: 1,
  figures: ['cube', 'box', 'pyramid-4', 'prism-3', 'tetrahedron'],
  sizes: 'one fixed exact size per figure; sizes are parameter variants and never separate structures',
  families: {
    'equivalent-authoring':
      'midpoint, ratio, reversed ratio and on-line authoring of one point; face-centre and diagonal-midpoint authoring; four equivalent plane carriers',
    'segment-plane':
      'segment-plane ratio and length for a three-point corner plane and a mid-layer plane; inside, endpoint, outside and parallel segments',
    'line-plane-angle': 'vertex-pair lines against base, lateral, diagonal and authored-point planes, deduplicated by metric signature',
    'skew-distance':
      'vertex and authored-point line pairs, deduplicated by metric signature; meeting and parallel pairs as contract probes',
    'selected-body': 'authored corner, slab, frustum, half-prism, apex-in-face and face-centre bodies: volume and surface area',
    'section-classification': 'section polygons of planes through vertex and edge-midpoint triples, up to two per polygon class',
    'body-classification': 'authored bodies with a known school name',
    'line-incidence': 'line relations, true and false parallel/skew/perpendicular statements',
  },
  boundary: 'A finite representative set over five figures, not exhaustive coverage of convex polyhedra.',
} as const;

interface Frame {
  readonly id: string;
  readonly template: LibraryTask['template'];
  readonly ring: readonly string[];
  readonly top?: readonly string[];
  readonly apex?: string;
}
const ring4 = ['A', 'B', 'C', 'D'];
const topOf = (ring: readonly string[]) => ring.map((name) => `${name}1`);
const FRAMES: readonly Frame[] = [
  { id: 'cube', template: { id: 'cube', params: { a: '3' } }, ring: ring4, top: topOf(ring4) },
  { id: 'box', template: { id: 'box', params: { a: '3', b: '4', c: '5' } }, ring: ring4, top: topOf(ring4) },
  { id: 'pyramid-4', template: { id: 'pyramid', params: { n: '4', a: '3', h: '5', origin: 'vertex' } }, ring: ring4, apex: 'S' },
  {
    id: 'prism-3',
    template: { id: 'prism', params: { n: '3', a: '3', h: '5', origin: 'vertex' } },
    ring: ['A', 'B', 'C'],
    top: topOf(['A', 'B', 'C']),
  },
  { id: 'tetrahedron', template: { id: 'tetrahedron', params: { a: '3' } }, ring: ['A', 'B', 'C'], apex: 'D' },
];
const vertices = (f: Frame): string[] => [...f.ring, ...(f.top ?? []), ...(f.apex ? [f.apex] : [])];
/** The three neighbours of vertex A. */
const corner = (f: Frame): [string, string, string] => [f.ring[1], f.ring[f.ring.length - 1], f.top?.[0] ?? f.apex!];
/** The point that stands above (or opposite) ring vertex i: a top vertex or the apex. */
const lift = (f: Frame, i: number): string => f.top?.[i] ?? f.apex!;

type Def = LibraryExtraPoint['def'];
const ratio = (a: string, b: string, m: number, n: number): Def => ({ kind: 'ratio', a, b, m: String(m), n: String(n) });
const onLine = (a: string, b: string, t: string): Def => ({ kind: 'on-line', a, b, t });
const mid = (a: string, b: string): Def => ({ kind: 'midpoint', a, b });

type Extras = Record<string, Def>;
function makeTask(
  id: string,
  f: Frame,
  kind: TaskKind,
  slots: Record<string, LibrarySlotValue>,
  extras: Extras,
  polyhedra?: string[][],
  keepAll = false,
): LibraryTask {
  // Keep only the authored points the slots and bodies name, plus the points they are defined from.
  const needed = new Set<string>([...Object.values(slots).flatMap((v) => (Array.isArray(v) ? v : v.refs)), ...(polyhedra ?? []).flat()]);
  const order = Object.keys(extras);
  const defRefs = (def: Def): string[] => {
    const loose = def as unknown as Record<string, unknown>;
    return [
      ...(Array.isArray(loose.refs) ? (loose.refs as string[]) : []),
      ...['a', 'b', 'c', 'd'].flatMap((key) => (typeof loose[key] === 'string' ? [loose[key] as string] : [])),
    ];
  };
  for (let changed = true; changed;) {
    changed = false;
    for (const name of order)
      if (needed.has(name)) for (const ref of defRefs(extras[name])) if (!needed.has(ref)) (needed.add(ref), (changed = true));
  }
  return {
    id,
    title: id,
    statement: 'Atlas probe: explore the selected exact configuration.',
    template: f.template,
    extras: order.filter((name) => keepAll || needed.has(name)).map((name) => ({ name, def: extras[name] })),
    ...(polyhedra ? { polyhedra } : {}),
    kind,
    slots,
    methods: ['synthetic', 'traces', 'volume', 'coordinate'],
  };
}
const value = (quantity: 'angle-degrees' | 'length' | 'ratio' | 'area' | 'volume', v: number): AtlasExpectation => ({
  type: 'value',
  quantity,
  value: v,
  source: 'coordinate-oracle',
});
const round = (v: number, digits = 5): number => Math.round(v * 10 ** digits) / 10 ** digits;
const RELATION_WORDS: Record<string, string> = {
  parallel: 'параллельны',
  intersecting: 'пересекаются',
  skew: 'скрещиваются',
  coincident: 'совпадают',
};

/** The corner points M, N, K at ratio 1:2 from A, the generic authored-point set of a frame. */
function cornerExtras(f: Frame): Extras {
  const [x, y, z] = corner(f);
  return { M: ratio('A', x, 1, 2), N: ratio('A', y, 1, 2), K: ratio('A', z, 1, 2) };
}
/** One midpoint per hull edge, named E1..En in a fixed order. */
function edgeMidpoints(f: Frame, geometry: AtlasGeometry): Extras {
  const names = vertices(f);
  const points = names.map((n) => geometry.point(n));
  const edges = new Map<string, [string, string]>();
  for (const face of hullFaces(points))
    face.ring.forEach((a, i) => {
      const b = face.ring[(i + 1) % face.ring.length];
      const pair: [string, string] = names[a] < names[b] ? [names[a], names[b]] : [names[b], names[a]];
      edges.set(pair.join('/'), pair);
    });
  return Object.fromEntries([...edges.values()].sort().map(([a, b], i) => [`E${i + 1}`, mid(a, b)]));
}
function frameGeometry(f: Frame, extras: Extras): AtlasGeometry {
  return atlasGeometry(makeTask('frame', f, 'segment-length', { segment: ['A', 'B'] }, extras, undefined, true));
}
const unique = <T>(items: readonly T[], key: (item: T) => string): T[] => {
  const seen = new Set<string>();
  return items.filter((item) => (seen.has(key(item)) ? false : (seen.add(key(item)), true)));
};
const pairs = <T>(items: readonly T[]): [T, T][] => items.flatMap((a, i) => items.slice(i + 1).map((b): [T, T] => [a, b]));

// ---- P07: equivalent authoring ----------------------------------------------------------------

type Variant = readonly [name: string, build: (a: string, b: string, m: number, n: number) => Def];
/** Every way the task book can author the point dividing a→b in m:n; each must lead to the same proof. */
const DIVISION_VARIANTS: readonly Variant[] = [
  ['ratio', (a, b, m, n) => ratio(a, b, m, n)],
  ['reversed-ratio', (a, b, m, n) => ratio(b, a, n, m)],
  ['on-line', (a, b, m, n) => onLine(a, b, `${m}/${m + n}`)],
  ['reversed-on-line', (a, b, m, n) => onLine(b, a, `${n}/${m + n}`)],
];
const MIDPOINT_VARIANTS: readonly Variant[] = [
  ['midpoint', (a, b) => mid(a, b)],
  ['ratio-1-1', (a, b) => ratio(a, b, 1, 1)],
  ['reversed-ratio-1-1', (a, b) => ratio(b, a, 1, 1)],
  ['on-line-half', (a, b) => onLine(a, b, '1/2')],
  ['reversed-midpoint', (a, b) => mid(b, a)],
];

function equivalentAuthoring(): AtlasProbe[] {
  const result: AtlasProbe[] = [];
  const add = (
    f: Frame,
    scenario: string,
    _set: string,
    variant: string,
    kind: TaskKind,
    slots: Record<string, LibrarySlotValue>,
    extras: Extras,
    expectation: AtlasExpectation,
  ) =>
    result.push({
      id: `atlas/${f.id}/equivalent/${scenario}/${variant}/${kind}`,
      package: 'P07',
      family: 'equivalent-authoring',
      figure: f.id,
      structure: `equivalent/${f.id}/${scenario}/${variant}/${kind}`,
      group: `${f.id}/${scenario}/${kind}`,
      variant,
      expectation,
      task: makeTask(`atlas/${f.id}/equivalent/${scenario}/${variant}/${kind}`, f, kind, slots, extras),
    });
  for (const f of FRAMES) {
    const [x, y, z] = corner(f);
    // Midline of the corner triangle: the three-point authoring of M, N must lead to MN ∥ xy.
    for (const [name, build] of MIDPOINT_VARIANTS) {
      const extras = { M: build('A', x, 1, 1), N: build('A', y, 1, 1) };
      add(f, 'midline-position', 'midline', name, 'lines-position', { l1: ['M', 'N'], l2: [x, y] }, extras, {
        type: 'text',
        anyOf: [RELATION_WORDS.parallel],
        source: 'construction',
      });
      add(f, 'midline-parallel', 'midline', name, 'prove-lines-parallel', { l1: ['M', 'N'], l2: [x, y] }, extras, {
        type: 'verdict',
        holds: true,
        source: 'construction',
      });
      add(f, 'midline-ratio', 'midline', name, 'segment-ratio', { s1: ['M', 'N'], s2: [x, y] }, extras, value('ratio', 0.5));
    }
    for (const [name, build] of DIVISION_VARIANTS) {
      const extras = { M: build('A', x, 1, 2), N: build('A', y, 1, 2) };
      add(f, 'third-position', 'third', name, 'lines-position', { l1: ['M', 'N'], l2: [x, y] }, extras, {
        type: 'text',
        anyOf: [RELATION_WORDS.parallel],
        source: 'construction',
      });
      add(f, 'third-ratio', 'third', name, 'segment-ratio', { s1: ['M', 'N'], s2: [x, y] }, extras, value('ratio', 1 / 3));
      // Section through three points of one authoring family, classified by the coordinate oracle.
      const withK = { ...extras, K: build('A', z, 1, 2) };
      const geometry = frameGeometry(f, withK);
      const polygon = planeSection(
        vertices(f).map((n) => geometry.point(n)),
        geometry.point('M'),
        planeNormal(geometry.point('M'), geometry.point('N'), geometry.point('K')),
      );
      add(
        f,
        'third-section-kind',
        'third',
        name,
        'section-kind',
        { plane: ['M', 'N', 'K'] },
        withK,
        polygonExpectation(classifyCorners(polygon)),
      );
      const o = geometry.point(f.apex ?? f.top![0]);
      add(
        f,
        'third-distance',
        'third',
        name,
        'distance-point-plane',
        { point: [f.apex ?? f.top![0]], plane: ['M', 'N', 'K'] },
        withK,
        value(
          'length',
          Math.abs(distanceToPlane(o, geometry.point('M'), planeNormal(geometry.point('M'), geometry.point('N'), geometry.point('K')))),
        ),
      );
    }
    // The centre of the base face: a face-centre point and the midpoints of its diagonals are one point.
    const [r0, r1, r2] = f.ring;
    const centres: [string, Extras][] = [
      ['face-center', { O: { kind: 'face-center', refs: [...f.ring] } }],
      ...(f.ring.length === 4
        ? ([
            ['diagonal-midpoint-ac', { O: mid(r0, r2) }],
            ['diagonal-midpoint-bd', { O: mid(r1, f.ring[3]) }],
            ['diagonals-cross', { O: { kind: 'cross-lines', a: r0, b: r2, c: r1, d: f.ring[3] } }],
          ] as [string, Extras][])
        : ([
            ['third-of-median', { H: mid(r1, r2), O: ratio('H', r0, 1, 2) }],
            ['medians-cross', { H: mid(r1, r2), G: mid(r0, r2), O: { kind: 'cross-lines', a: r0, b: 'H', c: r1, d: 'G' } }],
          ] as [string, Extras][])),
    ];
    for (const [name, extras] of centres) {
      const geometry = frameGeometry(f, extras);
      const target = f.apex ?? f.top![0];
      add(
        f,
        'base-centre-segment',
        'centre',
        name,
        'segment-length',
        { segment: ['O', target] },
        extras,
        value('length', dist(geometry.point('O'), geometry.point(target))),
      );
    }
    // Four carriers of one plane, from which the same segment is cut in the same ratio.
    for (const probe of layerPlaneProbes(f)) result.push(probe);
  }
  return result;
}
function distanceToPlane(p: Vec, planePoint: Vec, normal: Vec): number {
  const length = Math.hypot(...normal);
  return Math.abs(sub(p, planePoint).reduce((s, c, i) => s + c * normal[i], 0)) / length;
}
function polygonExpectation(code: PolygonClass): AtlasExpectation {
  return {
    type: 'text',
    anyOf: [POLYGON_WORDS[code]],
    weaker: WEAKER_CLASSES[code].map((weaker) => POLYGON_WORDS[weaker]),
    source: 'coordinate-oracle',
  };
}

// ---- P07-B: segment-plane over four equivalent plane carriers -----------------------------------

/** Mid-layer plane parallel to the base at one third of the lifting edges, authored four ways. */
function layerPlaneProbes(f: Frame): AtlasProbe[] {
  const extras: Extras = Object.fromEntries(f.ring.map((name, i) => [`P${i + 1}`, ratio(name, lift(f, i), 1, 2)]));
  const geometry = frameGeometry(f, extras);
  const plane: [string, string, string] = ['P1', 'P2', 'P3'];
  const origin = geometry.point('P1');
  const normal = planeNormal(origin, geometry.point('P2'), geometry.point('P3'));
  const carriers: [string, LibrarySlotValue][] = [
    ['three-points', plane],
    ['parallel-plane', { refs: ['P1', f.ring[0], f.ring[1], f.ring[2]], form: 'parallel-plane' }],
    ['parallel-line', { refs: ['P1', 'P2', f.ring[1], f.ring[2]], form: 'parallel-line' }],
    ['parallel-lines', { refs: ['P1', f.ring[0], f.ring[1], f.ring[1], f.ring[2]], form: 'parallel-lines' }],
  ];
  const names = vertices(f);
  const candidates = pairs(names).flatMap(([from, to]) => {
    const t = segmentPlaneParameter(geometry.point(from), geometry.point(to), origin, normal);
    return t === null ? [] : [{ from, to, t }];
  });
  // One segment per distinct parameter, inside first: the structures differ in where the plane cuts.
  const chosen = unique(
    candidates.sort((a, b) => Number(!(a.t > 0 && a.t < 1)) - Number(!(b.t > 0 && b.t < 1)) || a.from.localeCompare(b.from)),
    (c) => String(round(c.t)),
  ).slice(0, 4);
  const result: AtlasProbe[] = [];
  for (const { from, to, t } of chosen) {
    const inside = t > 1e-9 && t < 1 - 1e-9;
    const lengthKinds: TaskKind[] = inside ? ['segment-plane-ratio', 'segment-plane-length'] : ['segment-plane-ratio'];
    for (const kind of lengthKinds)
      for (const [variant, slot] of carriers) {
        const id = `atlas/${f.id}/segment-plane/${from}-${to}/${variant}/${kind}`;
        const expectation: AtlasExpectation = inside
          ? kind === 'segment-plane-ratio'
            ? value('ratio', t / (1 - t))
            : value('length', t * dist(geometry.point(from), geometry.point(to)))
          : { type: 'contract-probe', note: t < 0 || t > 1 ? 'intersection outside the segment' : 'plane through an endpoint', oracle: t };
        result.push({
          id,
          package: 'P07',
          family: 'segment-plane',
          figure: f.id,
          structure: `segment-plane/${f.id}/${inside ? 'inside' : t < 0 || t > 1 ? 'outside' : 'endpoint'}/${variant}/${kind}`,
          group: `${f.id}/segment-plane/${from}-${to}/${kind}`,
          variant,
          expectation,
          task: makeTask(id, f, kind, { plane: slot, from: [from], to: [to] }, extras),
        });
      }
  }
  return result;
}

/** Segment-plane for a plane through the three corner points M, N, K (the standard authoring). */
function cornerPlaneSegments(): AtlasProbe[] {
  const result: AtlasProbe[] = [];
  for (const f of FRAMES) {
    const extras = cornerExtras(f);
    const geometry = frameGeometry(f, extras);
    const origin = geometry.point('M');
    const normal = planeNormal(origin, geometry.point('N'), geometry.point('K'));
    const candidates = pairs(vertices(f)).flatMap(([from, to]) => {
      const t = segmentPlaneParameter(geometry.point(from), geometry.point(to), origin, normal);
      return t === null ? [] : [{ from, to, t }];
    });
    const chosen = unique(candidates, (c) => String(round(c.t))).slice(0, 5);
    for (const { from, to, t } of chosen) {
      const inside = t > 1e-9 && t < 1 - 1e-9;
      for (const kind of (inside ? ['segment-plane-ratio', 'segment-plane-length'] : ['segment-plane-ratio']) as TaskKind[]) {
        const id = `atlas/${f.id}/segment-plane/corner/${from}-${to}/${kind}`;
        result.push({
          id,
          package: 'P07',
          family: 'segment-plane',
          figure: f.id,
          structure: `segment-plane/${f.id}/corner-plane/${inside ? 'inside' : t < 0 || t > 1 ? 'outside' : 'endpoint'}/${kind}`,
          expectation: inside
            ? kind === 'segment-plane-ratio'
              ? value('ratio', t / (1 - t))
              : value('length', t * dist(geometry.point(from), geometry.point(to)))
            : {
                type: 'contract-probe',
                note: t < 0 || t > 1 ? 'intersection outside the segment' : 'plane through an endpoint',
                oracle: t,
              },
          task: makeTask(id, f, kind, { plane: ['M', 'N', 'K'], from: [from], to: [to] }, extras),
        });
      }
    }
  }
  return result;
}

// ---- P08-A / P08-B ----------------------------------------------------------------------------

function pool(f: Frame): { names: string[]; extras: Extras; geometry: AtlasGeometry } {
  const extras = cornerExtras(f);
  return { names: [...vertices(f), 'M', 'N', 'K'], extras, geometry: frameGeometry(f, extras) };
}
function lineAngleProbes(): AtlasProbe[] {
  const result: AtlasProbe[] = [];
  for (const f of FRAMES) {
    const { names, extras, geometry } = pool(f);
    const diagonalPlane = [f.ring[0], f.ring[2], f.top?.[2] ?? f.apex ?? 'D'];
    const planes: [string, string[]][] = [
      ['base', [f.ring[0], f.ring[1], f.ring[2]]],
      ['lateral', [f.ring[0], f.ring[1], f.top?.[1] ?? f.apex!]],
      ['diagonal-section', diagonalPlane],
      ['authored-plane', ['M', 'N', 'K']],
    ];
    const seenPlanes = new Set<string>();
    for (const [label, triple] of planes) {
      const [a, b, c] = triple.map((n) => geometry.point(n));
      const normal = planeNormal(a, b, c);
      const planeKey = label === 'authored-plane' ? 'authored' : triple.slice().sort().join('');
      if (seenPlanes.has(planeKey)) continue;
      seenPlanes.add(planeKey);
      const lines = pairs(names).flatMap(([p, q]) => {
        const relation = linePlaneRelation(geometry.point(p), geometry.point(q), a, normal);
        const angle = linePlaneAngle(geometry.point(p), geometry.point(q), normal);
        const inPlane = [p, q].filter(
          (n) => Math.abs((sub(geometry.point(n), a) as Vec).reduce((s, v, i) => s + v * normal[i], 0)) < 1e-7,
        ).length;
        const authored = [p, q].filter((n) => 'MNK'.includes(n)).length;
        const sig = [relation, round(dist(geometry.point(p), geometry.point(q)) ** 2, 4), round(angle, 4), inPlane, authored].join('|');
        return [{ p, q, relation, angle, sig, authored, inPlane }];
      });
      const reps = unique(
        lines.sort((x, y) => x.authored - y.authored || x.sig.localeCompare(y.sig)),
        (l) => l.sig,
      );
      // Crossing lines first (they have a defined angle), then a bounded sample of degenerate relations.
      const crossing = reps.filter((l) => l.relation === 'crossing').slice(0, 7);
      const degenerate = reps.filter((l) => l.relation !== 'crossing').slice(0, 2);
      for (const line of [...crossing, ...degenerate]) {
        const id = `atlas/${f.id}/line-plane/${label}/${line.p}${line.q}`;
        result.push({
          id,
          package: 'P08-A',
          family: 'line-plane-angle',
          figure: f.id,
          structure: `line-plane/${f.id}/${label}/${line.relation}/${line.authored}-authored/${line.inPlane}-on-plane/${round(line.angle, 3)}deg`,
          expectation:
            line.relation === 'crossing'
              ? value('angle-degrees', line.angle)
              : { type: 'contract-probe', note: `line ${line.relation} to the plane`, oracle: line.angle },
          task: makeTask(id, f, 'angle-line-plane', { line: [line.p, line.q], plane: triple }, extras),
        });
      }
    }
  }
  return result;
}
function skewProbes(): AtlasProbe[] {
  const result: AtlasProbe[] = [];
  for (const f of FRAMES) {
    const { names, extras, geometry } = pool(f);
    const lines = pairs(names).filter(([p, q]) => dist(geometry.point(p), geometry.point(q)) > 1e-9);
    const rows = pairs(lines).flatMap(([[p1, p2], [q1, q2]]) => {
      if (new Set([p1, p2, q1, q2]).size < 4) return [];
      const [a, b, c, d] = [p1, p2, q1, q2].map((n) => geometry.point(n));
      const relation = lineLineRelation(a, b, c, d);
      const distance = lineLineDistance(a, b, c, d);
      const authored = [p1, p2, q1, q2].filter((n) => 'MNK'.includes(n)).length;
      const lengths = [dist(a, b) ** 2, dist(c, d) ** 2].map((v) => round(v, 4)).sort();
      const cosine = Math.abs(sub(b, a).reduce((s, v, i) => s + v * sub(d, c)[i], 0)) / (dist(a, b) * dist(c, d));
      const sig = [relation, ...lengths, round(distance ** 2, 4), round(cosine ** 2, 4), authored].join('|');
      return [{ p1, p2, q1, q2, relation, distance, authored, sig }];
    });
    const reps = unique(
      rows.sort((x, y) => x.authored - y.authored || x.sig.localeCompare(y.sig)),
      (r) => r.sig,
    );
    const skew = reps.filter((r) => r.relation === 'skew').slice(0, 9);
    const other = ['intersecting', 'parallel'].flatMap((relation) => reps.filter((r) => r.relation === relation).slice(0, 2));
    for (const row of [...skew, ...other]) {
      const id = `atlas/${f.id}/skew/${row.p1}${row.p2}-${row.q1}${row.q2}`;
      result.push({
        id,
        package: 'P08-B',
        family: 'skew-distance',
        figure: f.id,
        structure: `skew/${f.id}/${row.relation}/${row.authored}-authored/${row.sig}`,
        expectation:
          row.relation === 'skew'
            ? value('length', row.distance)
            : { type: 'contract-probe', note: `lines are ${row.relation}`, oracle: row.distance },
        task: makeTask(id, f, 'distance-skew-lines', { l1: [row.p1, row.p2], l2: [row.q1, row.q2] }, extras),
      });
    }
  }
  return result;
}

// ---- P09 / P10: bodies ------------------------------------------------------------------------

interface BodySpec {
  readonly name: string;
  readonly extras: Extras;
  readonly points: string[];
  /** The school name of the body when known by construction, strongest class first. */
  readonly kind?: { readonly anyOf: readonly string[]; readonly weaker?: readonly string[] };
}
function bodies(f: Frame): BodySpec[] {
  const [x, y, z] = corner(f);
  const list: BodySpec[] = [];
  const corners = (build: (a: string, b: string) => Def): Extras => ({ M: build('A', x), N: build('A', y), K: build('A', z) });
  list.push({ name: 'corner-third', extras: corners((a, b) => ratio(a, b, 1, 2)), points: ['A', 'M', 'N', 'K'] });
  list.push({ name: 'corner-half', extras: corners(mid), points: ['A', 'M', 'N', 'K'] });
  const layer = Object.fromEntries(f.ring.map((name, i) => [`P${i + 1}`, mid(name, lift(f, i))]));
  const layerNames = f.ring.map((_, i) => `P${i + 1}`);
  list.push({ name: f.top ? 'half-slab' : 'frustum', extras: layer, points: [...f.ring, ...layerNames] });
  if (f.top) {
    const whole = f.ring.map((_, i) => f.ring[i]);
    list.push({ name: 'upper-slab', extras: layer, points: [...layerNames, ...f.top] });
    const prismBase = f.ring.length === 4 ? ['A', 'B', 'C'] : null;
    if (prismBase)
      list.push({
        name: 'half-prism',
        extras: {},
        points: [...prismBase, ...prismBase.map((n) => `${n}1`)],
        kind: { anyOf: ['прямая треугольная призма'], weaker: ['треугольная призма', 'призма'] },
      });
    if (f.ring.length === 4) {
      const centre: Extras = { O2: { kind: 'face-center', refs: [...f.top] } };
      list.push({
        name: 'pyramid-to-opposite-centre',
        extras: centre,
        points: [...whole, 'O2'],
        kind: {
          anyOf: f.id === 'cube' ? ['правильная четырёхугольная пирамида'] : ['четырёхугольная пирамида'],
          weaker: ['четырёхугольная пирамида', 'пирамида'],
        },
      });
    }
    const faces: [string, string[]][] = [
      ['Gb', [...f.ring]],
      ['Gt', [...f.top]],
      ...f.ring.map((name, i): [string, string[]] => {
        const j = (i + 1) % f.ring.length;
        return [`G${i + 1}`, [name, f.ring[j], f.top![j], f.top![i]]];
      }),
    ];
    const centres: Extras = Object.fromEntries(faces.map(([n, refs]) => [n, { kind: 'face-center', refs } as Def]));
    list.push({
      name: 'face-centre-bipyramid',
      extras: centres,
      points: faces.map(([n]) => n),
      ...(f.id === 'cube'
        ? { kind: { anyOf: ['правильный октаэдр'], weaker: ['октаэдр'] } }
        : f.id === 'box'
          ? { kind: { anyOf: ['октаэдр'] } }
          : {}),
    });
    if (f.id === 'cube')
      list.push({
        name: 'alternate-vertices',
        extras: {},
        points: ['A', 'C', 'B1', 'D1'],
        kind: { anyOf: ['правильный тетраэдр'], weaker: ['тетраэдр'] },
      });
  } else {
    const centres: Extras = {
      Gb: { kind: 'face-center', refs: [...f.ring] },
      ...Object.fromEntries(
        f.ring.map((name, i): [string, Def] => [
          `G${i + 1}`,
          { kind: 'face-center', refs: [name, f.ring[(i + 1) % f.ring.length], f.apex!] },
        ]),
      ),
    };
    list.push({
      name: 'face-centre-pyramid',
      extras: centres,
      points: ['Gb', ...f.ring.map((_, i) => `G${i + 1}`)],
      ...(f.id === 'tetrahedron' ? { kind: { anyOf: ['правильный тетраэдр'], weaker: ['тетраэдр'] } } : {}),
    });
  }
  return list;
}
function selectedBodyProbes(): AtlasProbe[] {
  const result: AtlasProbe[] = [];
  for (const f of FRAMES)
    for (const body of bodies(f)) {
      const geometry = frameGeometry(f, body.extras);
      const measures = hullMeasures(body.points.map((n) => geometry.point(n)));
      for (const kind of ['solid-volume', 'solid-surface-area'] as const) {
        const id = `atlas/${f.id}/body/${body.name}/${kind}`;
        result.push({
          id,
          package: 'P09',
          family: 'selected-body',
          figure: f.id,
          structure: `selected-body/${f.id}/${body.name}/${kind}`,
          expectation: value(kind === 'solid-volume' ? 'volume' : 'area', kind === 'solid-volume' ? measures.volume : measures.area),
          task: makeTask(id, f, kind, { body: ['polyhedron-1'] }, body.extras, [body.points]),
        });
      }
    }
  return result;
}
function bodyClassificationProbes(): AtlasProbe[] {
  const result: AtlasProbe[] = [];
  for (const f of FRAMES)
    for (const body of bodies(f))
      if (body.kind) {
        const id = `atlas/${f.id}/body/${body.name}/polyhedron-kind`;
        result.push({
          id,
          package: 'P10',
          family: 'body-classification',
          figure: f.id,
          structure: `body-classification/${f.id}/${body.name}`,
          expectation: {
            type: 'text',
            anyOf: body.kind.anyOf,
            ...(body.kind.weaker ? { weaker: body.kind.weaker } : {}),
            source: 'construction',
          },
          task: makeTask(id, f, 'polyhedron-kind', { body: ['polyhedron-1'] }, body.extras, [body.points]),
        });
      }
  return result;
}
function sectionClassificationProbes(): AtlasProbe[] {
  const result: AtlasProbe[] = [];
  for (const f of FRAMES) {
    const base = frameGeometry(f, {});
    const midpoints = edgeMidpoints(f, base);
    const geometry = frameGeometry(f, midpoints);
    const names = vertices(f);
    const points = names.map((n) => geometry.point(n));
    const poolNames = [...names, ...Object.keys(midpoints)];
    const seen = new Map<string, number>();
    const planeSeen = new Set<string>();
    for (const triple of triples(poolNames)) {
      const [a, b, c] = triple.map((n) => geometry.point(n));
      const normal = planeNormal(a, b, c);
      if (Math.hypot(...normal) < 1e-9) continue;
      const polygon = planeSection(points, a, normal);
      if (polygon.length < 3) continue;
      const code = classifyCorners(polygon);
      const authored = triple.filter((n) => n.startsWith('E')).length;
      const key = `${code}/${polygon.length}`;
      // Prefer the plane built from the fewest authored midpoints; at most two per class and corner count.
      const count = seen.get(key) ?? 0;
      const planeKey = polygon
        .map((p) => p.map((v) => round(v, 4)).join(','))
        .sort()
        .join(';');
      if (count >= 2 || planeSeen.has(planeKey)) continue;
      planeSeen.add(planeKey);
      seen.set(key, count + 1);
      const id = `atlas/${f.id}/section-kind/${triple.join('-')}`;
      result.push({
        id,
        package: 'P10',
        family: 'section-classification',
        figure: f.id,
        structure: `section-kind/${f.id}/${code}/${polygon.length}/${authored}-midpoints`,
        expectation: polygonExpectation(code),
        task: makeTask(id, f, 'section-kind', { plane: triple }, midpoints),
      });
    }
  }
  return result;
}
function triples(items: readonly string[]): string[][] {
  const result: string[][] = [];
  for (let i = 0; i < items.length; i += 1)
    for (let j = i + 1; j < items.length; j += 1) for (let k = j + 1; k < items.length; k += 1) result.push([items[i], items[j], items[k]]);
  // Fewest authored midpoints first, so that vertex-only planes are the preferred representatives.
  return result.sort((x, y) => x.filter((n) => n.startsWith('E')).length - y.filter((n) => n.startsWith('E')).length);
}

/** Line relations and true/false statements, keyed by what the oracle knows about each pair. */
function incidenceProbes(): AtlasProbe[] {
  const result: AtlasProbe[] = [];
  for (const f of FRAMES) {
    const { names, extras, geometry } = pool(f);
    const lines = pairs(names).filter(([p, q]) => dist(geometry.point(p), geometry.point(q)) > 1e-9);
    const rows = pairs(lines).flatMap(([[p1, p2], [q1, q2]]) => {
      if (new Set([p1, p2, q1, q2]).size < 4) return [];
      const [a, b, c, d] = [p1, p2, q1, q2].map((n) => geometry.point(n));
      const relation = lineLineRelation(a, b, c, d);
      const perpendicular = Math.abs(sub(b, a).reduce((s, v, i) => s + v * sub(d, c)[i], 0)) < 1e-7 * dist(a, b) * dist(c, d);
      const authored = [p1, p2, q1, q2].filter((n) => 'MNK'.includes(n)).length;
      return [
        {
          p1,
          p2,
          q1,
          q2,
          relation,
          perpendicular,
          authored,
          sig: `${relation}|${perpendicular}|${authored}|${round(dist(a, b) ** 2, 3)}|${round(dist(c, d) ** 2, 3)}`,
        },
      ];
    });
    const reps = unique(
      rows.sort((x, y) => x.authored - y.authored || x.sig.localeCompare(y.sig)),
      (r) => r.sig,
    );
    for (const relation of ['parallel', 'intersecting', 'skew'] as const) {
      const sample = reps.filter((r) => r.relation === relation).slice(0, 2);
      for (const row of sample) {
        const slots = { l1: [row.p1, row.p2], l2: [row.q1, row.q2] };
        const tag = `${row.p1}${row.p2}-${row.q1}${row.q2}`;
        const add = (kind: TaskKind, expectation: AtlasExpectation, label: string) =>
          result.push({
            id: `atlas/${f.id}/incidence/${kind}/${tag}`,
            package: 'P10',
            family: 'line-incidence',
            figure: f.id,
            structure: `incidence/${f.id}/${kind}/${label}/${row.authored}-authored/${row.perpendicular ? 'perpendicular' : 'oblique'}/${row.sig}`,
            expectation,
            task: makeTask(`atlas/${f.id}/incidence/${kind}/${tag}`, f, kind, slots, extras),
          });
        add('lines-position', { type: 'text', anyOf: [RELATION_WORDS[relation]], source: 'coordinate-oracle' }, relation);
        add('prove-lines-parallel', { type: 'verdict', holds: relation === 'parallel', source: 'coordinate-oracle' }, `${relation}-claim`);
        add('prove-lines-skew', { type: 'verdict', holds: relation === 'skew', source: 'coordinate-oracle' }, `${relation}-claim`);
        if (relation !== 'parallel')
          add('prove-lines-perpendicular', { type: 'verdict', holds: row.perpendicular, source: 'coordinate-oracle' }, `${relation}-claim`);
      }
    }
    // Line against plane and plane against plane: statements whose truth the oracle decides.
    const planeTriples = [
      [f.ring[0], f.ring[1], f.ring[2]],
      ['M', 'N', 'K'],
      [f.ring[0], f.ring[2], lift(f, 2)],
    ];
    const seenLinePlane = new Set<string>();
    for (const triple of planeTriples) {
      const [a, b, c] = triple.map((n) => geometry.point(n));
      const normal = planeNormal(a, b, c);
      for (const [p, q] of pairs(names)) {
        const relation = linePlaneRelation(geometry.point(p), geometry.point(q), a, normal);
        const perpendicular = linePlaneAngle(geometry.point(p), geometry.point(q), normal) > 90 - 1e-7;
        const sig = `${triple.join('')}|${relation}|${perpendicular}|${[p, q].filter((n) => 'MNK'.includes(n)).length}`;
        if (seenLinePlane.has(sig) || (relation === 'crossing' && !perpendicular && seenLinePlane.size > 24)) continue;
        seenLinePlane.add(sig);
        const id = (kind: string) => `atlas/${f.id}/incidence/${kind}/${p}${q}-${triple.join('')}`;
        const slots = { line: [p, q], plane: triple };
        result.push({
          id: id('prove-line-plane-parallel'),
          package: 'P10',
          family: 'line-incidence',
          figure: f.id,
          structure: `incidence/${f.id}/prove-line-plane-parallel/${relation}/${triple[0] === 'M' ? 'authored' : 'vertex'}-plane/${perpendicular}`,
          expectation: { type: 'verdict', holds: relation === 'parallel', source: 'coordinate-oracle' },
          task: makeTask(id('prove-line-plane-parallel'), f, 'prove-line-plane-parallel', slots, extras),
        });
        if (perpendicular || relation === 'contained')
          result.push({
            id: id('prove-line-plane-perpendicular'),
            package: 'P10',
            family: 'line-incidence',
            figure: f.id,
            structure: `incidence/${f.id}/prove-line-plane-perpendicular/${relation}/${triple[0] === 'M' ? 'authored' : 'vertex'}-plane/${perpendicular}`,
            expectation: { type: 'verdict', holds: perpendicular, source: 'coordinate-oracle' },
            task: makeTask(id('prove-line-plane-perpendicular'), f, 'prove-line-plane-perpendicular', slots, extras),
          });
      }
    }
  }
  return result;
}

/** All probes in one deterministic order; ids are unique and stable between revisions. */
export function enumerateAtlasProbes(): AtlasProbe[] {
  const probes = [
    ...equivalentAuthoring(),
    ...cornerPlaneSegments(),
    ...lineAngleProbes(),
    ...skewProbes(),
    ...selectedBodyProbes(),
    ...bodyClassificationProbes(),
    ...sectionClassificationProbes(),
    ...incidenceProbes(),
  ];
  const ids = new Set<string>();
  for (const probe of probes) {
    if (ids.has(probe.id)) throw new Error(`Duplicate atlas probe ${probe.id}`);
    ids.add(probe.id);
  }
  return probes;
}
