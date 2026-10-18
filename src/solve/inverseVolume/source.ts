/** Original inverse givens are admitted separately from direct-size figure sources. */
import { exactCubeRoot } from '../../math/cubeRoot';
import { cosDeg, sinDeg } from '../../math/parse';
import {
  RAD_ONE,
  radAdd,
  radDiv,
  radEq,
  radFromInt,
  radFromRat,
  radMul,
  radSign,
  radSqrt,
  radSquare,
  radSub,
  type Rad,
} from '../../math/rad';
import { rat } from '../../math/rational';
import { resolveScene } from '../../model/resolveScene';
import { figureFollowsTemplate } from '../../model/sceneTemplate';
import { templateNativeSlots } from '../../model/templateNativeSlots';
import { getTemplate, templateBuildContext } from '../../model/templates';
import { volumeDimensionKeys } from '../../model/templateVolume';
import type { Scene } from '../../model/types';
import { canonicalLine, freezeSnapshot, immutable, isImmutableData, stableKey } from '../claim/identity';
import type { Claim, LineRef, PlaneRecord, PointRecord, ProofSnapshot, SourceAuthority, SourceFact } from '../claim/types';
import { authoredDivision, selectedDefinitionClosure } from '../rules/figureSources';

export interface InverseVolumeSource {
  readonly template: string;
  readonly unknown: string;
  readonly volume: Rad;
  readonly known: Readonly<Record<string, Rad>>;
  readonly coefficient: Rad;
  readonly native: readonly string[];
  readonly segment: LineRef;
  readonly heightFoot?: string;
  readonly sourceKeys: readonly string[];
}
const same = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
const positive = (value: Rad) => radSign(value) > 0;
const square = radSquare;
const divide = (a: Rad, b: Rad): Rad | null => (positive(b) ? radDiv(a, b) : null);

/** The regular base formula is n·a²·cot(π/n)/4; pyramids take one third of base times height. */
function coefficient(id: string, n: number, angle: number): Rad | null {
  if (id === 'box' || id === 'cube') return RAD_ONE;
  if (id === 'tetrahedron') return radMul(radSqrt(radFromInt(2))!, radFromRat(rat(1, 12)));
  if (id === 'octahedron') return radMul(radSqrt(radFromInt(2))!, radFromRat(rat(1, 3)));
  if (id === 'prism' || id === 'pyramid') {
    if (![3, 4, 6, 8, 12].includes(n)) return null;
    const root2 = radSqrt(radFromInt(2))!,
      root3 = radSqrt(radFromInt(3))!;
    const cotangent =
      n === 3
        ? radDiv(RAD_ONE, root3)!
        : n === 4
          ? RAD_ONE
          : n === 6
            ? root3
            : n === 8
              ? radAdd(RAD_ONE, root2)
              : radAdd(radFromInt(2), root3);
    return radMul(cotangent, radFromRat(rat(n, id === 'pyramid' ? 12 : 4)));
  }
  const triangle = ['general-prism', 'general-triangular-pyramid', 'general-tetrahedron'].includes(id);
  const pyramid = ['parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'].includes(id);
  if (!triangle && !pyramid && id !== 'parallelepiped') return null;
  return radMul(sinDeg(rat(angle)), radFromRat(rat(1, (triangle ? 2 : 1) * (pyramid ? 3 : 1))));
}

export function recoveredInverseLength(source: InverseVolumeSource): Rad | null {
  const { template: id, unknown, volume, known, coefficient: k } = source;
  let result: Rad | null;
  if (id === 'trapezoid-prism') {
    if (unknown === 'a' || unknown === 'b') {
      const sum = divide(radMul(radFromInt(2), volume), radMul(known.k, known.h));
      result = sum && radSub(sum, known[unknown === 'a' ? 'b' : 'a']);
    } else result = divide(radMul(radFromInt(2), volume), radMul(radAdd(known.a, known.b), known[unknown === 'k' ? 'h' : 'k']));
  } else if (['cube', 'tetrahedron', 'octahedron'].includes(id)) {
    const cube = divide(volume, k);
    result = cube && exactCubeRoot(cube);
  } else if (id === 'prism' || id === 'pyramid') {
    result =
      unknown === 'h'
        ? divide(volume, radMul(k, square(known.a)))
        : (() => {
            const value = divide(volume, radMul(k, known.h));
            return value && radSqrt(value);
          })();
  } else result = divide(volume, Object.values(known).reduce(radMul, k));
  return result && positive(result) ? result : null;
}

function buildSource(scene: Scene, segment: LineRef): { source: InverseVolumeSource; snapshot: ProofSnapshot } | null {
  const state = scene.template,
    template = state && getTemplate(state.id);
  if (!state || !template || !template.volumeUnknowns?.includes(state.params.volumeUnknown)) return null;
  if (new Set(scene.points.map((p) => p.id)).size !== scene.points.length || !figureFollowsTemplate(scene)) return null;
  const slots = templateNativeSlots(template, scene);
  if (!slots?.complete || slots.points.length > 40) return null;
  const native = slots.points.map((p) => p!.id),
    id = state.id,
    unknown = state.params.volumeUnknown;
  const context = templateBuildContext(template, state.params),
    keys = id === 'trapezoid-prism' ? ['a', 'b', 'k', 'h'] : volumeDimensionKeys(id);
  if (!keys.includes(unknown)) return null;
  const volume = context.value('volume'),
    known = Object.fromEntries(keys.filter((key) => key !== unknown).map((key) => [key, context.value(key)]));
  if (!positive(volume) || Object.values(known).some((value) => !positive(value))) return null;
  const regular = id === 'prism' || id === 'pyramid',
    n = regular ? Number(context.choice('n')) : 4;
  const general = [
    'parallelepiped',
    'general-prism',
    'parallelogram-pyramid',
    'general-triangular-pyramid',
    'general-tetrahedron',
  ].includes(id);
  const angle = general ? Number(context.choice('angle')) : 90;
  const k = id === 'trapezoid-prism' ? RAD_ONE : coefficient(id, n, angle);
  if (!k || !positive(k)) return null;
  const prism = ['prism', 'box', 'cube', 'parallelepiped', 'general-prism', 'trapezoid-prism'].includes(id);
  const count =
    id === 'prism' || id === 'pyramid'
      ? n
      : id === 'general-prism' || id === 'general-triangular-pyramid' || id === 'general-tetrahedron' || id === 'tetrahedron'
        ? 3
        : 4;
  const base = native.slice(0, count),
    top = prism ? native.slice(count) : [];
  const apex = prism ? top[0] : native[count];
  const cycleEdges = (cycle: readonly string[]): LineRef[] => cycle.map((p, i) => [p, cycle[(i + 1) % cycle.length]]);
  const axes: Record<string, LineRef[]> = {};
  if (id === 'box' || id === 'cube') {
    axes.a = [
      [base[0], base[1]],
      [base[3], base[2]],
      [top[0], top[1]],
      [top[3], top[2]],
    ];
    axes.b = [
      [base[0], base[3]],
      [base[1], base[2]],
      [top[0], top[3]],
      [top[1], top[2]],
    ];
    axes.c = base.map((p, i) => [p, top[i]]);
    if (id === 'cube') axes.a = [...axes.a, ...axes.b, ...axes.c];
  } else if (id === 'tetrahedron') axes.a = native.flatMap((a, i) => native.slice(i + 1).map((b): LineRef => [a, b]));
  else if (id === 'octahedron') axes.a = [...cycleEdges(base), ...native.slice(4).flatMap((pole) => base.map((p): LineRef => [pole, p]))];
  else if (regular) {
    axes.a = [...cycleEdges(base), ...(prism ? cycleEdges(top) : [])];
    if (prism) axes.h = base.map((p, i) => [p, top[i]]);
  } else if (id === 'trapezoid-prism') {
    axes.a = [
      [base[0], base[1]],
      [top[0], top[1]],
    ];
    axes.b = [
      [base[2], base[3]],
      [top[2], top[3]],
    ];
    axes.h = base.map((p, i) => [p, top[i]]);
  } else if (general) {
    const b = count === 3 ? 2 : 3;
    axes.a = [[base[0], base[1]], ...(prism ? [[top[0], top[1]] as LineRef] : [])];
    axes.b = [[base[0], base[b]], ...(prism ? [[top[0], top[b]] as LineRef] : [])];
  }
  const closure = selectedDefinitionClosure(scene, segment);
  if (!closure) return null;
  const resolved = resolveScene(scene),
    points: Record<string, PointRecord> = {};
  for (const point of [...new Set([...native, ...closure])]) {
    const authored = scene.points.find((p) => p.id === point),
      actual = resolved.byId.get(point)?.position;
    if (!authored || !actual) return null;
    const division = authoredDivision(scene, closure, point);
    const face =
      authored.def.kind === 'face-center' &&
      ((authored.def.refs.length === 3 && authored.def.definition === 'triangle-medians') ||
        (authored.def.refs.length === 4 && authored.def.definition === 'parallelogram-diagonals') ||
        (regular && [3, 4].includes(authored.def.refs.length) && authored.def.definition === 'regular-polygon-symmetry'))
        ? authored.def
        : null;
    if (!native.includes(point) && !division && !face) return null;
    points[point] = {
      origin: 'given',
      name: authored.name,
      definition: native.includes(point)
        ? { kind: 'fixed', position: actual }
        : division
          ? { kind: 'division', ...division }
          : {
              kind: 'face-center',
              definition: face!.refs.length === 3 ? 'triangle-medians' : 'parallelogram-diagonals',
              refs: face!.refs as never,
            },
    };
  }
  let heightFoot: string | undefined;
  if (!axes[unknown]?.some((line) => same(line, segment)) && unknown === 'h' && apex && segment.includes(apex)) {
    const foot = segment.find((p) => p !== apex)!;
    const d = points[foot]?.definition;
    const footCode = id === 'pyramid' ? 'center' : general ? context.choice('foot') : 'A';
    const isMidpoint = (a: string, b: string) =>
      !!d && (d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, radFromRat(rat(1, 2))))) && same([d.a, d.b], [a, b]);
    const centre =
      ((id === 'pyramid' || (general && count === 4)) &&
        count % 2 === 0 &&
        base.some((a, i) => isMidpoint(a, base[(i + count / 2) % count]))) ||
      (!!d && d.kind === 'face-center' && d.refs.length === count && d.refs.every((p) => base.includes(p)));
    const nativeFoot = slots.built.points.slice(0, count).findIndex((p) => p.name === footCode);
    const midpointNames = footCode.startsWith('mid-') ? footCode.slice(4).split('') : [];
    const midpointIds = midpointNames
      .map((name) => slots.built.points.slice(0, count).findIndex((p) => p.name === name))
      .map((index) => base[index]);
    const permitted =
      nativeFoot >= 0
        ? foot === base[nativeFoot]
        : footCode === 'center' || footCode === 'centroid'
          ? centre
          : midpointIds.length === 2 && midpointIds.every(Boolean)
            ? isMidpoint(midpointIds[0], midpointIds[1])
            : false;
    if (permitted) {
      axes.h = [segment];
      heightFoot = foot;
    }
  }
  if (!axes[unknown]?.some((line) => same(line, segment))) return null;
  const planes: Record<string, PlaneRecord> = { base: { triple: [base[0], base[1], base[2]] } },
    sources: Record<string, SourceFact> = {};
  const add = (key: string, claim: Claim) => {
    sources[key] = { claim, origin: { kind: 'template', clause: `inverse-volume:${key}` } };
  };
  add('volume', { kind: 'polyhedron-volume-sq', vertices: native, value: square(volume) });
  for (const [key, value] of Object.entries(known)) {
    const line = axes[key]?.[0];
    if (line) add(key, { kind: 'length-sq', segment: line, value: square(value) });
    else if (key === 'h') add(key, { kind: 'distance-sq', point: apex, plane: 'base', value: square(value) });
    else if (key === 'k' && id === 'trapezoid-prism') {
      add(key, { kind: 'distance-to-line-sq', point: base[3], line: [base[0], base[1]], value: square(value) });
    } else return null;
  }
  if (general) {
    const cosine = cosDeg(rat(angle));
    add('angle', {
      kind: 'angle',
      target: { kind: 'rays', at: base[0], first: base[1], second: base[count === 3 ? 2 : 3] },
      value: { cosSquared: square(cosine), cosSign: radSign(cosine) },
    });
  }
  if (heightFoot && !native.includes(heightFoot)) {
    const d = points[heightFoot].definition;
    if (d.kind === 'division' || d.kind === 'midpoint')
      add('foot', { kind: 'division', point: heightFoot, a: d.a, b: d.b, t: d.kind === 'midpoint' ? radFromRat(rat(1, 2)) : d.t });
    else if (d.kind === 'face-center')
      add(
        'foot',
        d.refs.length === 3
          ? { kind: 'triangle-centroid', point: heightFoot, triangle: d.refs as never }
          : { kind: 'parallelogram-centre', point: heightFoot, cycle: d.refs as never },
      );
  }
  const snapshot = freezeSnapshot({
    points,
    planes,
    sources,
    reservedNames: scene.points.map((p) => p.name),
    admission: { scene, selected: segment },
  });
  return {
    snapshot,
    source: immutable({
      template: id,
      unknown,
      volume,
      known,
      coefficient: k,
      native,
      segment,
      ...(heightFoot ? { heightFoot } : {}),
      sourceKeys: Object.keys(sources),
    }),
  };
}

export function prepareInverseSnapshot(scene: Scene, segment: LineRef) {
  try {
    return buildSource(structuredClone(scene), segment);
  } catch {
    return null;
  }
}
const admitted = new WeakMap<ProofSnapshot, InverseVolumeSource | null>();
export function inverseSource(snapshot: ProofSnapshot): InverseVolumeSource | null {
  if (isImmutableData(snapshot) && admitted.has(snapshot)) return admitted.get(snapshot)!;
  if (!snapshot.admission || snapshot.admission.selected.length !== 2 || snapshot.figure || snapshot.section) return null;
  const rebuilt = prepareInverseSnapshot(snapshot.admission.scene, snapshot.admission.selected as unknown as LineRef);
  const result = rebuilt && stableKey(rebuilt.snapshot) === stableKey(snapshot) ? rebuilt.source : null;
  if (isImmutableData(snapshot)) admitted.set(snapshot, result);
  return result;
}
export const INVERSE_VOLUME_AUTHORITY: SourceAuthority = Object.freeze({
  validate: (snapshot: ProofSnapshot) => inverseSource(snapshot) !== null,
});
