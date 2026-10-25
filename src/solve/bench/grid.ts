/**
 * The measurement grid (`grid.md`): every simple question of the supported figures, reduced modulo the symmetry
 * group of the figure, with its structural class and the teacher's step estimate. Enumeration and classification
 * never solve anything; `gridRecord.ts` and `tools/solve/grid.mjs` measure the solver on what is enumerated here.
 */
import type { LibraryExtraPoint, LibrarySlotValue, LibraryTask } from '../../tasks/library';
import type { TaskKind } from '../types';
import { cross, deriveExpectation, dot, norm, sub, type AtlasExpectation } from './atlasOracle';
import {
  classifyLinePlane,
  classifyLines,
  classifyPlanes,
  classifyPointLine,
  classifyPointPlane,
  classifySkew,
  classifyTetra,
  classifyTriangle,
  gridContext,
  lineOfRefs,
  lineRelation,
  planeOfRefs,
  type Closing,
  type GridClass,
  type GridContext,
} from './gridClasses';
import {
  GRID_FIGURES,
  TOL,
  buildFigure,
  isVertexRef,
  isZero,
  mapRef,
  near,
  parallel,
  refIndices,
  refOrder,
  refPosition,
  vRef,
  type GridFigure,
  type GridFigureDef,
  type Ref,
  type Vec,
} from './gridGeometry';

export { GRID_FIGURES };
export const GRID_KINDS = [
  'angle-lines',
  'angle-line-plane',
  'angle-planes',
  'dihedral-edge',
  'distance-point-line',
  'distance-point-plane',
  'distance-skew-lines',
  'lines-position',
  'prove-lines-perpendicular',
  'prove-planes-parallel',
  'triangle-area',
  'tetrahedron-volume',
] as const;
export type GridKind = (typeof GRID_KINDS)[number];
/** `core`: native vertices. `mid`: core plus one constructed point. `full`: `mid` over every dimension set. */
export type GridTier = 'core' | 'mid' | 'full';

/** Slot keys of the task kind and which slot pair is unordered. */
const SLOTS: Record<GridKind, { readonly keys: readonly string[]; readonly unordered?: readonly [number, number] }> = {
  'angle-lines': { keys: ['l1', 'l2'], unordered: [0, 1] },
  'angle-line-plane': { keys: ['line', 'plane'] },
  'angle-planes': { keys: ['plane1', 'plane2'], unordered: [0, 1] },
  'dihedral-edge': { keys: ['edge', 'p1', 'p2'], unordered: [1, 2] },
  'distance-point-line': { keys: ['point', 'line'] },
  'distance-point-plane': { keys: ['point', 'plane'] },
  'distance-skew-lines': { keys: ['l1', 'l2'], unordered: [0, 1] },
  'lines-position': { keys: ['l1', 'l2'], unordered: [0, 1] },
  'prove-lines-perpendicular': { keys: ['l1', 'l2'], unordered: [0, 1] },
  'prove-planes-parallel': { keys: ['plane1', 'plane2'], unordered: [0, 1] },
  'triangle-area': { keys: ['tri'] },
  'tetrahedron-volume': { keys: ['tetra'] },
};

/** A question is a tuple of point sets: a point, a line or a plane is the set of domain points it contains. */
export interface GridQuestion {
  readonly kind: GridKind;
  readonly slots: readonly (readonly Ref[])[];
}
const byString = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const questionKey = (q: GridQuestion): string => `${q.kind}|${q.slots.map((s) => s.join(',')).join('|')}`;

// ---- objects of a domain ----------------------------------------------------------------------

interface Obj {
  readonly refs: readonly Ref[];
}
const posOf = (fig: GridFigure, ref: Ref): Vec => refPosition(fig, ref);

function rank(fig: GridFigure, refs: readonly Ref[]): number {
  const pts = refs.map((r) => posOf(fig, r));
  if (!pts.length) return 0;
  const dir = pts.find((p) => !near(p, pts[0]));
  if (!dir) return 1;
  const d = sub(dir, pts[0]);
  const n = pts.map((p) => cross(d, sub(p, pts[0]))).find((v) => !isZero(v));
  if (!n) return 2;
  return pts.some((p) => Math.abs(dot(sub(p, pts[0]), n)) > TOL * Math.max(1, norm(n))) ? 4 : 3;
}
const collinear = (fig: GridFigure, refs: readonly Ref[]): boolean => rank(fig, refs) <= 2;
const coplanar = (fig: GridFigure, refs: readonly Ref[]): boolean => rank(fig, refs) <= 3;

function lineObjects(fig: GridFigure, refs: readonly Ref[]): Obj[] {
  const seen = new Set<string>();
  const out: Obj[] = [];
  for (let i = 0; i < refs.length; i += 1)
    for (let j = i + 1; j < refs.length; j += 1) {
      const members = refs.filter((r) => collinear(fig, [refs[i], refs[j], r]));
      const key = members.slice().sort(byString).join(',');
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ refs: members.slice().sort(byString) });
      }
    }
  return out;
}
function planeObjects(fig: GridFigure, refs: readonly Ref[]): Obj[] {
  const seen = new Set<string>();
  const out: Obj[] = [];
  for (let i = 0; i < refs.length; i += 1)
    for (let j = i + 1; j < refs.length; j += 1)
      for (let k = j + 1; k < refs.length; k += 1) {
        if (collinear(fig, [refs[i], refs[j], refs[k]])) continue;
        const members = refs.filter((r) => coplanar(fig, [refs[i], refs[j], refs[k], r]));
        const key = members.slice().sort(byString).join(',');
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ refs: members.slice().sort(byString) });
        }
      }
  return out;
}

/** Objects of the vertex domain, plus (with a constructed point c) the objects that need c. */
interface Domain {
  readonly fig: GridFigure;
  readonly c: Ref | null;
  readonly points: readonly Ref[];
  readonly lines: readonly Obj[];
  readonly planes: readonly Obj[];
}
function buildDomain(fig: GridFigure, c: Ref | null): Domain {
  const vertices = fig.names.map((_, i) => vRef(i));
  const withC = c ? [...vertices, c] : vertices;
  const needsC = (o: Obj, spans: (refs: readonly Ref[]) => boolean) => !!c && o.refs.includes(c) && !spans(o.refs.filter((r) => r !== c));
  const lines = [...lineObjects(fig, vertices), ...(c ? lineObjects(fig, withC).filter((o) => needsC(o, (r) => rank(fig, r) >= 2)) : [])];
  const planes = [
    ...planeObjects(fig, vertices),
    ...(c ? planeObjects(fig, withC).filter((o) => needsC(o, (r) => rank(fig, r) >= 3)) : []),
  ];
  return { fig, c, points: c ? [...vertices, c] : vertices, lines, planes };
}

// ---- enumeration of the raw questions --------------------------------------------------------

export interface DropCounts {
  [reason: string]: number;
}

function halfPlanes(fig: GridFigure, edge: readonly [number, number], domain: Domain): Obj[] {
  const [i, j] = edge;
  const e = sub(fig.pos[j], fig.pos[i]);
  const normalOf = (ref: Ref): Vec | null => {
    const n = cross(e, sub(posOf(fig, ref), fig.pos[i]));
    return isZero(n) ? null : n;
  };
  const group = (refs: readonly Ref[]): Obj[] => {
    const groups: { n: Vec; refs: Ref[] }[] = [];
    for (const ref of refs) {
      const n = normalOf(ref);
      if (!n) continue;
      const found = groups.find((g) => parallel(g.n, n) && dot(g.n, n) > 0);
      if (found) found.refs.push(ref);
      else groups.push({ n, refs: [ref] });
    }
    return groups.map((g) => ({ refs: g.refs.sort(byString) }));
  };
  const core = group(fig.names.map((_, k) => vRef(k)));
  if (!domain.c) return core;
  const withC = group([...fig.names.map((_, k) => vRef(k)), domain.c]);
  return [...core, ...withC.filter((o) => o.refs.length === 1 && o.refs[0] === domain.c)];
}

/** All raw questions of the kind over the domain; in a constructed-point domain only those that use the point. */
function rawQuestions(domain: Domain, kind: GridKind, drops: DropCounts): GridQuestion[] {
  const { fig, c } = domain;
  const out: GridQuestion[] = [];
  const keep = (slots: (readonly Ref[])[]) => {
    if (c && !slots.some((s) => s.includes(c))) return;
    out.push({ kind, slots });
  };
  const drop = (reason: string) => {
    drops[`${kind}:${reason}`] = (drops[`${kind}:${reason}`] ?? 0) + 1;
  };
  const unorderedPairs = (objs: readonly Obj[], test: (a: Obj, b: Obj) => string | null) => {
    for (let i = 0; i < objs.length; i += 1)
      for (let j = i + 1; j < objs.length; j += 1) {
        // An object that does not need the constructed point is a core object: skip pairs that avoid it.
        if (c && !objs[i].refs.includes(c) && !objs[j].refs.includes(c)) continue;
        const why = test(objs[i], objs[j]);
        if (why) drop(why);
        else keep([objs[i].refs, objs[j].refs]);
      }
  };
  const lineOf = (o: Obj) => lineOfRefs(fig, o.refs);
  const planeOf = (o: Obj) => planeOfRefs(fig, o.refs);
  switch (kind) {
    case 'angle-lines':
    case 'lines-position':
      unorderedPairs(domain.lines, () => null);
      break;
    case 'prove-lines-perpendicular':
      unorderedPairs(domain.lines, (a, b) => {
        const [u, v] = [lineOf(a).d, lineOf(b).d];
        return Math.abs(dot(u, v)) <= TOL * norm(u) * norm(v) && !parallel(u, v) ? null : 'not-perpendicular';
      });
      break;
    case 'distance-skew-lines':
      unorderedPairs(domain.lines, (a, b) => (lineRelation(lineOf(a), lineOf(b)) === 'skew' ? null : 'not-skew'));
      break;
    case 'angle-planes':
      unorderedPairs(domain.planes, () => null);
      break;
    case 'prove-planes-parallel':
      unorderedPairs(domain.planes, (a, b) => (parallel(planeOf(a).n, planeOf(b).n) ? null : 'not-parallel'));
      break;
    case 'angle-line-plane':
      for (const l of domain.lines) for (const p of domain.planes) keep([l.refs, p.refs]);
      break;
    case 'distance-point-line':
      for (const p of domain.points) for (const l of domain.lines) keep([[p], l.refs]);
      break;
    case 'distance-point-plane':
      for (const p of domain.points) for (const pl of domain.planes) keep([[p], pl.refs]);
      break;
    case 'dihedral-edge':
      for (const edge of fig.edges) {
        const planes = halfPlanes(fig, edge, domain);
        const e = sub(fig.pos[edge[1]], fig.pos[edge[0]]);
        const ends = [vRef(edge[0]), vRef(edge[1])];
        for (let i = 0; i < planes.length; i += 1)
          for (let j = i + 1; j < planes.length; j += 1) {
            if (c && !planes[i].refs.includes(c) && !planes[j].refs.includes(c)) continue;
            const [n1, n2] = [planes[i], planes[j]].map((o) => cross(e, sub(posOf(fig, o.refs[0]), fig.pos[edge[0]])));
            if (parallel(n1, n2) && dot(n1, n2) < 0) drop('flat');
            else keep([ends, planes[i].refs, planes[j].refs]);
          }
      }
      break;
    case 'triangle-area': {
      const pts = domain.points;
      for (let i = 0; i < pts.length; i += 1)
        for (let j = i + 1; j < pts.length; j += 1)
          for (let k = j + 1; k < pts.length; k += 1) {
            if (c && ![pts[i], pts[j], pts[k]].includes(c)) continue;
            if (collinear(fig, [pts[i], pts[j], pts[k]])) drop('collinear');
            else keep([[pts[i], pts[j], pts[k]].sort(byString)]);
          }
      break;
    }
    case 'tetrahedron-volume': {
      const pts = domain.points;
      for (let i = 0; i < pts.length; i += 1)
        for (let j = i + 1; j < pts.length; j += 1)
          for (let k = j + 1; k < pts.length; k += 1)
            for (let m = k + 1; m < pts.length; m += 1) {
              const four = [pts[i], pts[j], pts[k], pts[m]];
              if (c && !four.includes(c)) continue;
              if (coplanar(fig, four)) drop('coplanar');
              else keep([four.sort(byString)]);
            }
      break;
    }
  }
  return out;
}

// ---- orbits ---------------------------------------------------------------------------------

const imageMemo = new WeakMap<GridFigure, Map<Ref, Ref[]>>();
function imagesOf(fig: GridFigure, ref: Ref): Ref[] {
  let memo = imageMemo.get(fig);
  if (!memo) imageMemo.set(fig, (memo = new Map()));
  let images = memo.get(ref);
  if (!images) memo.set(ref, (images = fig.group.map((perm) => mapRef(ref, perm))));
  return images;
}
/** The image of a question under the g-th symmetry; unordered slot pairs are put in canonical order. */
export function imageQuestion(fig: GridFigure, q: GridQuestion, g: number): GridQuestion {
  const slots = q.slots.map((s) => s.map((r) => imagesOf(fig, r)[g]).sort(byString));
  const pair = SLOTS[q.kind].unordered;
  if (pair && slots[pair[0]].join(',') > slots[pair[1]].join(',')) [slots[pair[0]], slots[pair[1]]] = [slots[pair[1]], slots[pair[0]]];
  return { kind: q.kind, slots };
}

export interface GridCase {
  readonly figure: string;
  readonly variant: string;
  readonly kind: GridKind;
  readonly question: GridQuestion;
  readonly key: string;
  /** Number of distinct questions in the orbit under the symmetry group. */
  readonly orbitSize: number;
  /** A non-identity image of the question, for the symmetry check (every fifth orbit with size above one). */
  readonly image: GridQuestion | null;
  readonly cls: string;
  readonly estimate: number | null;
  readonly closing: Closing | null;
}
export interface GridEnumeration {
  readonly cases: readonly GridCase[];
  readonly drops: DropCounts;
  /** Questions kept before the reduction modulo symmetry (only meaningful for the vertex domain). */
  readonly raw: number;
}

export function constructedOf(q: GridQuestion): Ref | null {
  return q.slots.flat().find((r) => !isVertexRef(r)) ?? null;
}

export function classifyQuestion(fig: GridFigure, q: GridQuestion): GridClass {
  const ctx: GridContext = gridContext(fig, constructedOf(q));
  const [a, b, c] = q.slots;
  const line = (refs: readonly Ref[]) => lineOfRefs(fig, refs);
  const plane = (refs: readonly Ref[]) => planeOfRefs(fig, refs);
  const at = (refs: readonly Ref[]) => posOf(fig, refs[0]);
  switch (q.kind) {
    case 'angle-lines':
    case 'prove-lines-perpendicular':
      return classifyLines(ctx, line(a), line(b));
    case 'lines-position': {
      const relation = lineRelation(line(a), line(b));
      return { cls: relation, estimate: relation === 'skew' ? 3 : 2, closing: null };
    }
    case 'angle-planes':
      return classifyPlanes(ctx, plane(a), plane(b));
    case 'dihedral-edge': {
      const e = line(a);
      const half = (refs: readonly Ref[]) => ({ p: e.p, n: cross(e.d, sub(at(refs), e.p)) });
      return classifyPlanes(ctx, half(b), half(c));
    }
    case 'angle-line-plane':
      return classifyLinePlane(ctx, line(a), plane(b));
    case 'distance-point-plane':
      return classifyPointPlane(ctx, at(a), plane(b));
    case 'distance-point-line':
      return classifyPointLine(ctx, at(a), line(b));
    case 'distance-skew-lines':
      return classifySkew(ctx, line(a), line(b));
    case 'prove-planes-parallel':
      return { cls: 'two-lines', estimate: 4, closing: null };
    case 'triangle-area':
      return classifyTriangle(ctx, ...(a.map((r) => posOf(fig, r)) as [Vec, Vec, Vec]));
    case 'tetrahedron-volume':
      return classifyTetra(
        ctx,
        a.map((r) => posOf(fig, r)),
      );
  }
}

/** Orbit-reduced, classified questions of one figure and dimension set. */
export function enumerateGrid(
  def: GridFigureDef,
  variantId: string,
  options: { constructed: boolean; kinds?: readonly GridKind[] },
): GridEnumeration {
  const fig = buildFigure(def, variantId);
  const drops: DropCounts = {};
  const orbits = new Map<string, { question: GridQuestion; size: number; image: GridQuestion | null }>();
  let raw = 0;
  const domains = [buildDomain(fig, null), ...(options.constructed ? fig.constructedReps.map((c) => buildDomain(fig, c)) : [])];
  const seen = new Set<string>();
  for (const kind of options.kinds ?? GRID_KINDS)
    for (const domain of domains)
      for (const q of rawQuestions(domain, kind, drops)) {
        const own = questionKey(q);
        if (seen.has(own)) continue;
        seen.add(own);
        raw += 1;
        const images = fig.group.map((_, g) => imageQuestion(fig, q, g));
        const keys = images.map(questionKey);
        const canonical = keys.reduce((m, k) => (k < m ? k : m), keys[0]);
        if (orbits.has(canonical)) continue;
        const distinct = new Set(keys);
        const rep = images[keys.indexOf(canonical)];
        const otherKey = [...distinct].filter((k) => k !== canonical).sort(byString)[0];
        orbits.set(canonical, { question: rep, size: distinct.size, image: otherKey ? images[keys.indexOf(otherKey)] : null });
      }
  const cases: GridCase[] = [];
  let index = 0;
  for (const key of [...orbits.keys()].sort(byString)) {
    const { question, size, image } = orbits.get(key)!;
    const cls = classifyQuestion(fig, question);
    // Every fifth orbit with more than one question is also solved through one image.
    const sampled = size > 1 && index++ % 5 === 0;
    cases.push({
      figure: def.id,
      variant: variantId,
      kind: question.kind,
      question,
      key,
      orbitSize: size,
      image: sampled ? image : null,
      cls: cls.cls,
      estimate: cls.estimate,
      closing: cls.closing,
    });
  }
  return { cases, drops, raw };
}

export function variantsOf(def: GridFigureDef, tier: GridTier): readonly string[] {
  return def.variants.filter((v) => tier === 'full' || v.tier === 'core').map((v) => v.id);
}
export const gridConstructed = (tier: GridTier): boolean => tier !== 'core';
export function enumerateTier(
  tier: GridTier,
  options: { figures?: readonly string[]; kinds?: readonly GridKind[] } = {},
): GridEnumeration[] {
  return GRID_FIGURES.filter((def) => !options.figures || options.figures.includes(def.id)).flatMap((def) =>
    variantsOf(def, tier).map((variant) => enumerateGrid(def, variant, { constructed: gridConstructed(tier), kinds: options.kinds })),
  );
}

// ---- tasks ----------------------------------------------------------------------------------

function refName(fig: GridFigure, ref: Ref): string {
  switch (ref[0]) {
    case 'v':
      return fig.names[refIndices(ref)[0]];
    case 'm':
      return 'M';
    case 'k':
      return 'K';
    default:
      return 'O';
  }
}
const naming = (refs: readonly Ref[]): Ref[] => refs.slice().sort((a, b) => refOrder(a) - refOrder(b) || byString(a, b));

/** The task a question stands for: constructed points get the names M, K and O. */
export function gridTask(def: GridFigureDef, variantId: string, q: GridQuestion, id: string): LibraryTask {
  const fig = buildFigure(def, variantId);
  const c = constructedOf(q);
  const name = (r: Ref) => refName(fig, r);
  const first = (refs: readonly Ref[], count: number, spans: (pts: Ref[]) => boolean): string[] => {
    const ordered = naming(refs);
    if (count === 2) return ordered.slice(0, 2).map(name);
    for (let i = 0; i < ordered.length; i += 1)
      for (let j = i + 1; j < ordered.length; j += 1)
        for (let k = j + 1; k < ordered.length; k += 1)
          if (spans([ordered[i], ordered[j], ordered[k]])) return [ordered[i], ordered[j], ordered[k]].map(name);
    throw new Error('Grid object has no spanning points');
  };
  const spec = SLOTS[q.kind];
  const slots: Record<string, LibrarySlotValue> = {};
  spec.keys.forEach((key, index) => {
    const refs = q.slots[index];
    if (key === 'edge') slots[key] = naming(refs).map(name);
    else if (key === 'point' || key === 'p1' || key === 'p2') slots[key] = [name(naming(refs)[0])];
    else if (key === 'tri' || key === 'tetra') slots[key] = naming(refs).map(name);
    else if (key.startsWith('plane')) slots[key] = first(refs, 3, (pts) => !collinear(fig, pts));
    else slots[key] = first(refs, 2, () => true);
  });
  const extras: LibraryExtraPoint[] = [];
  if (c) {
    const ids = refIndices(c);
    extras.push({
      name: refName(fig, c),
      def:
        c[0] === 'm'
          ? { kind: 'midpoint', a: fig.names[ids[0]], b: fig.names[ids[1]] }
          : c[0] === 'k'
            ? { kind: 'ratio', a: fig.names[ids[0]], b: fig.names[ids[1]], m: '1', n: '2' }
            : { kind: 'face-center', refs: ids.map((i) => fig.names[i]) },
    });
  }
  return {
    id,
    title: id,
    statement: 'Grid question: {figure}',
    template: { id: def.template, params: { ...fig.variant.params } },
    ...(extras.length ? { extras } : {}),
    kind: q.kind as TaskKind,
    slots,
    methods: ['synthetic'],
    method: 'synthetic',
  };
}

/** A stable id: figure, dimension set, kind and the slot names. */
export function gridCaseId(def: GridFigureDef, variantId: string, q: GridQuestion, tag = ''): string {
  const task = gridTask(def, variantId, q, 'x');
  const text = Object.values(task.slots)
    .map((v) => (Array.isArray(v) ? v.join('') : v.refs.join('')))
    .join('~');
  const extra = task.extras?.[0] ? `+${task.extras[0].name}${JSON.stringify(task.extras[0].def).replace(/[^A-Za-z0-9]/g, '')}` : '';
  return `grid/${def.id}/${variantId}/${q.kind}/${text}${extra}${tag}`;
}

/** The independent answer of the task. A line parallel to or inside a plane makes an angle of 0 degrees. */
export function gridExpectation(task: LibraryTask): AtlasExpectation | null {
  const derived = deriveExpectation(task);
  if (derived?.type === 'contract-probe' && task.kind === 'angle-line-plane' && derived.oracle !== undefined)
    return { type: 'value', quantity: 'angle-degrees', value: derived.oracle, source: 'coordinate-oracle' };
  return derived;
}

/**
 * The question a task-book style slot filling stands for, over the vertex domain plus an optional constructed
 * point: every line and plane becomes the full set of domain points on it. Used by tests and by the review group.
 */
export function questionOfNames(
  def: GridFigureDef,
  variantId: string,
  kind: GridKind,
  slots: Record<string, readonly string[]>,
  constructed: Ref | null = null,
): GridQuestion {
  const fig = buildFigure(def, variantId);
  const domain = buildDomain(fig, constructed);
  const nameOf = (r: Ref) => refName(fig, r);
  const ref = (name: string): Ref => {
    const found = domain.points.find((r) => nameOf(r) === name);
    if (!found) throw new Error(`Unknown point ${name}`);
    return found;
  };
  const expand = (names: readonly string[], objects: readonly Obj[]): Ref[] => {
    const refs = names.map(ref);
    const found = objects.find((o) => refs.every((r) => o.refs.includes(r)));
    if (!found) throw new Error(`No object through ${names.join('')}`);
    return [...found.refs];
  };
  const out = SLOTS[kind].keys.map((key): Ref[] => {
    const names = slots[key];
    if (key === 'edge') return names.map(ref).sort(byString);
    if (key === 'point' || key === 'tri' || key === 'tetra') return names.map(ref).sort(byString);
    if (key === 'p1' || key === 'p2') {
      const edge = slots.edge.map(ref).map((r) => refIndices(r)[0]);
      const half = halfPlanes(fig, [Math.min(...edge), Math.max(...edge)] as [number, number], domain);
      const found = half.find((o) => o.refs.includes(ref(names[0])));
      if (!found) throw new Error('No half-plane');
      return [...found.refs];
    }
    return expand(names, key.startsWith('plane') ? domain.planes : domain.lines);
  });
  const pair = SLOTS[kind].unordered;
  if (pair && out[pair[0]].join(',') > out[pair[1]].join(',')) [out[pair[0]], out[pair[1]]] = [out[pair[1]], out[pair[0]]];
  return { kind, slots: out };
}

/** The lines and planes (as point-reference sets) of the vertex domain, plus those that need a constructed point. */
export function domainObjects(def: GridFigureDef, variantId: string, constructed: Ref | null = null): { lines: Ref[][]; planes: Ref[][] } {
  const domain = buildDomain(buildFigure(def, variantId), constructed);
  return { lines: domain.lines.map((o) => [...o.refs]), planes: domain.planes.map((o) => [...o.refs]) };
}
