/** Pure native and selected-body formula roles shared by original checkers and untrusted inverse discovery. */
import { canonicalLine, compare, factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import { figureFaces } from '../claim/sectionTruth';
import type {
  BackwardObligation,
  Claim,
  ClaimPattern,
  Cycle,
  FigureSource,
  LineRef,
  ProofSnapshot,
  RuleBinding,
  Square,
} from '../claim/types';
import { figureCapabilities, tetrahedronRegularityPremises } from './figureCapabilities';
import { prismLateralFace } from './bodyShapeFrames';
const line = (a: string, b: string): LineRef => canonicalLine([a, b]);
const sameCycle = (first: Cycle, second: Cycle) => cycleKey(first) === cycleKey(second);
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every((point) => b.includes(point));
const verticesOf = (figure: FigureSource) => [...new Set(figureFaces(figure).flat())].sort(compare);
const faceSet = (first: readonly Cycle[], second: readonly Cycle[]) => sameSet(first.map(cycleKey), second.map(cycleKey));
export type SolidId = 'solid.prism-volume' | 'solid.pyramid-volume';
export type SolidBinding = Extract<RuleBinding, { kind: SolidId }>;
export const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
export const nativeVertices = (figure: FigureSource) => [...new Set(figureFaces(figure).flat())].sort(compare);
export const sameVertices = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every((point) => b.includes(point));

const setOf = (points: readonly string[]) => new Set(points);
const sameVertexSets = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((point) => b.has(point));

/**
 * The vertex set of a selected body is exactly its base and either the translate of that base or one apex;
 * the premises below make the remaining hull-shape claim, never a coordinate coincidence.
 */
export const topOf = (binding: SolidBinding): Cycle | undefined => (binding.kind === 'solid.prism-volume' ? binding.top : undefined);
export function selectedShape(binding: SolidBinding): 'prism' | 'pyramid' | null {
  const base = setOf(binding.base);
  if (base.size < 3 || base.size !== binding.base.length || base.has(binding.apex) || binding.apex === binding.foot) return null;
  const vertices = setOf(binding.vertices);
  if (binding.kind === 'solid.pyramid-volume')
    return vertices.size === base.size + 1 && vertices.has(binding.apex) && [...base].every((point) => vertices.has(point))
      ? 'pyramid'
      : null;
  const top = topOf(binding);
  if (!top || top.length !== binding.base.length || top[0] !== binding.apex || binding.base[0] !== binding.foot) return null;
  const all = setOf([...binding.base, ...top]);
  return all.size === 2 * base.size && sameVertexSets(all, vertices) ? 'prism' : null;
}
/** The complete vertex set and the actual native base exclude selected hulls and diagonal sections. */
export function nativeShape(figure: FigureSource, binding: SolidBinding): boolean {
  const vertices = nativeVertices(figure);
  if (!sameVertices(binding.vertices, vertices) || binding.base.length < 3 || new Set(binding.base).size !== binding.base.length)
    return false;
  const key = cycleKey(binding.base);
  if (binding.kind === 'solid.prism-volume') {
    if (figure.kind === 'general-prism') return key === cycleKey(figure.base.cycle) && figure.top.includes(binding.apex);
    if (figure.kind !== 'box' && figure.kind !== 'regular-prism') return false;
    const bases = figure.kind === 'box' ? figureFaces(figure) : [figure.bottom, figure.top];
    return bases.some((base) => cycleKey(base) === key) && vertices.includes(binding.apex) && !binding.base.includes(binding.apex);
  }
  if (figure.kind === 'general-pyramid') return binding.apex === figure.apex && key === cycleKey(figure.base.cycle);
  if (figure.kind === 'regular-pyramid') return binding.apex === figure.apex && key === cycleKey(figure.base);
  return (
    (figure.kind === 'regular-tetrahedron' || figure.kind === 'six-edge-tetrahedron') &&
    figure.vertices.includes(binding.apex) &&
    figureFaces(figure).some((base) => !base.includes(binding.apex) && cycleKey(base) === key)
  );
}

/** Shared inverse formula schema; source/selected-body certificates remain independently open hypotheses. */
export function* solidVolumeObligations(
  snapshot: ProofSnapshot,
  binding: SolidBinding,
  spend: () => boolean,
): Iterable<BackwardObligation> {
  const figure = snapshot.figure;
  if (!figure || !spend()) return;
  const area: ClaimPattern = { kind: 'polygon-area-sq', cycle: binding.base };
  const remaining: ClaimPattern[] = [
    ...[...new Set([...binding.base, binding.foot])].map((point): ClaimPattern => ({ kind: 'in-plane', point, plane: binding.basePlane })),
    { kind: 'line-perp-plane', line: line(binding.apex, binding.foot), plane: binding.basePlane },
    { kind: 'length-sq', segment: line(binding.apex, binding.foot) },
  ];
  if (nativeShape(figure, binding)) {
    yield { binding, premises: [area, ...remaining], conditions: [] };
    return;
  }
  const selected = selectedShape(binding);
  if (selected) {
    const body: ClaimPattern =
      selected === 'prism'
        ? { kind: 'prism-body', base: binding.base, top: topOf(binding)! }
        : { kind: 'pyramid-body', base: binding.base, apex: binding.apex };
    yield { binding, premises: [area, body, ...remaining], conditions: [] };
  }
  if (
    binding.kind === 'solid.pyramid-volume' &&
    binding.base.length === 4 &&
    sameVertices(binding.vertices, [binding.apex, ...binding.base])
  )
    for (const other of Object.keys(snapshot.points)) {
      if (!spend()) return;
      if (binding.base.includes(other) || other === binding.apex) continue;
      // Exact realization rejects impossible role proposals; the partition remains an open checked premise.
      if (
        !holds(snapshot, {
          kind: 'bipyramid-partition',
          equator: binding.base as Square,
          poles: [binding.apex, other],
          centre: binding.foot,
          plane: binding.basePlane,
        })
      )
        continue;
      yield {
        binding,
        premises: [
          area,
          {
            kind: 'bipyramid-partition',
            equator: binding.base as Square,
            poles: [binding.apex, other],
            centre: binding.foot,
            plane: binding.basePlane,
          },
          ...remaining,
        ],
        conditions: [],
      };
    }
}

/** The orbit is topological and definitional, never selected by equal computed areas. */
export function nativeOrbits(figure: FigureSource): readonly (readonly Cycle[])[] {
  const faces = figureFaces(figure);
  switch (figure.kind) {
    case 'six-edge-tetrahedron':
    case 'general-prism':
    case 'general-pyramid':
    case 'parallelogram-base':
      return [];
    case 'box':
      return [[faces[0], faces[1]], [faces[2], faces[4]], [faces[3], faces[5]], faces];
    case 'regular-prism':
      return [faces.slice(0, 2), faces.slice(2)];
    case 'regular-pyramid':
      return [faces.slice(1)];
    case 'regular-tetrahedron':
    case 'regular-octahedron':
      return [faces];
  }
}
/** Whether `cycle` is a face of the body itself, not a section of it. */
export function isBodyFace(snapshot: ProofSnapshot, cycle: Cycle): boolean {
  const figure = figureCapabilities(snapshot.figure);
  return !!figure && figureFaces(figure).some((face) => sameCycle(face, cycle));
}
/**
 * The first face of the smallest native orbit containing `cycle`, when `cycle` is another face of it: the area of `cycle` is
 * that face's area by congruence, so its own derivation would only repeat the first one's.
 */
export function congruentRepresentative(snapshot: ProofSnapshot, cycle: Cycle): Cycle | null {
  const figure = figureCapabilities(snapshot.figure);
  if (!figure) return null;
  const orbit = nativeOrbits(figure)
    .filter((faces) => faces.some((face) => sameCycle(face, cycle)))
    .sort((a, b) => a.length - b.length)[0];
  return orbit && orbit.length > 1 && !sameCycle(orbit[0], cycle) ? orbit[0] : null;
}
/** Existing native face orbits expose area transfers without a preassembled surface proof. */
export function* nativeCongruentFaceObligations(
  snapshot: ProofSnapshot,
  target: Cycle,
  spend: () => boolean,
): Iterable<BackwardObligation> {
  const figure = figureCapabilities(snapshot.figure);
  if (!figure) return;
  for (const orbit of nativeOrbits(figure)) {
    if (!spend()) return;
    if (!orbit.some((face) => sameCycle(face, target))) continue;
    for (const representative of orbit) {
      if (!spend()) return;
      if (sameCycle(representative, target)) continue;
      const metrics: ClaimPattern[] =
        figure.kind === 'box' && orbit.length === 6
          ? [figure.bottom[1], figure.bottom[3], figure.top[0]].map((point) => ({ kind: 'length-sq', segment: [figure.bottom[0], point] }))
          : [...tetrahedronRegularityPremises(snapshot)];
      yield {
        binding: { kind: 'area.native-congruent-faces', representative, faces: orbit },
        premises: [{ kind: 'polygon-area-sq', cycle: representative }, ...metrics],
        conditions: [],
      };
    }
  }
}
/** The faces of a certified selected body, each once: the prism's two bases and sides, the pyramid's base and triangles. */
export function selectedBodyFaces(body: Claim): readonly Cycle[] | null {
  if (body.kind === 'prism-body') return [body.base, body.top, ...body.base.map((_, at) => prismLateralFace(body.base, body.top, at))];
  if (body.kind === 'pyramid-body')
    return [body.base, ...body.base.map((id, at): Cycle => [body.apex, id, body.base[(at + 1) % body.base.length]])];
  return null;
}
export const selectedBodyVertices = (body: Claim): readonly string[] =>
  body.kind === 'prism-body' ? [...body.base, ...body.top] : body.kind === 'pyramid-body' ? [...body.base, body.apex] : [];

/** The native or certified selected-body face partition supplies the same open area operands. */
export function* solidSurfaceObligations(
  snapshot: ProofSnapshot,
  binding: Extract<RuleBinding, { kind: 'solid.surface-sum' }>,
  spend: () => boolean,
): Iterable<BackwardObligation> {
  const figure = snapshot.figure;
  if (!figure || figure.kind === 'parallelogram-base' || !spend()) return;
  const areas: ClaimPattern[] = binding.faces.map((cycle) => ({ kind: 'polygon-area-sq', cycle }));
  if (sameSet(binding.vertices, verticesOf(figure)) && faceSet(binding.faces, figureFaces(figure))) {
    yield { binding, premises: areas, conditions: [] };
    return;
  }
  const emit = (body: Extract<Claim, { kind: 'prism-body' | 'pyramid-body' }>): BackwardObligation | null => {
    const faces = selectedBodyFaces(body);
    return faces && sameSet(binding.vertices, selectedBodyVertices(body)) && faceSet(binding.faces, faces)
      ? { binding, premises: [body, ...areas], conditions: [] }
      : null;
  };
  for (const base of binding.faces) {
    if (!spend()) return;
    const other = binding.vertices.filter((point) => !base.includes(point));
    if (other.length === 1) {
      const candidate = emit({ kind: 'pyramid-body', base, apex: other[0] });
      if (candidate) yield candidate;
    }
    if (other.length !== base.length) continue;
    for (const face of binding.faces) {
      if (!spend()) return;
      if (face.length !== base.length || !sameSet(face, other)) continue;
      for (const order of [face, [...face].reverse()])
        for (let at = 0; at < order.length; at++) {
          if (!spend()) return;
          const candidate = emit({ kind: 'prism-body', base, top: [...order.slice(at), ...order.slice(0, at)] });
          if (candidate) yield candidate;
        }
    }
  }
}
