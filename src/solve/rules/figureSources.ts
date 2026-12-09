import { validPlaneRecord } from '../claim/planes';
import { classifyCrossing } from './authoredCrossings';
/** Semantic figure admission: coordinates reject stale declarations, never create givens. */
import { cosDeg } from '../../math/parse';
import { radDiv, radEq, radFromInt, radMul, radSign, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { vEq, type V3 } from '../../math/vec3';
import { definitionRefs } from '../../model/definitions';
import { resolveScene } from '../../model/resolveScene';
import { figureFollowsTemplate } from '../../model/sceneTemplate';
import { templateNativeSlots } from '../../model/templateNativeSlots';
import { getTemplate, templateBuildContext, resolveTemplateDimensions } from '../../model/templates';
import { BASE_ANGLES } from '../../model/templatesGeneral';
import type { Scene } from '../../model/types';
import { auxiliaryId, compare, freezeSnapshot, immutable, isImmutableData, planeId, stableKey } from '../claim/identity';
import { figureFaces, figureVertices, tetrahedronEdges } from '../claim/sectionTruth';
import { faceCentrePosition, holds } from '../claim/truth';
import type {
  Claim,
  FigureSource,
  GeneralBaseGiven,
  GeneralFigureSource,
  PlaneRecord,
  PointDefinition,
  PointRecord,
  ProofSnapshot,
  SourceAuthority,
  SourceFact,
  Square,
  Tetra,
  Triple,
} from '../claim/types';
import { line, planeNormal, position } from './pilotIncidence';
import { authoredRelativeDefinition, definitionPlanes } from '../definitions/declarations';
import { sourceAdmissionSnapshot } from '../claim/snapshotReadFootprint';
import { hasGeneralBase } from './figureCapabilities';

type FigureScope = NonNullable<ProofSnapshot['admission']>['scope'];

const BASE_ANGLE_VALUES = new Map(
  BASE_ANGLES.map((angle) => {
    const cosine = cosDeg(rat(BigInt(angle)));
    return [angle, { cosSquared: radMul(cosine, cosine), cosSign: radSign(cosine) }];
  }),
);

const GENERAL_TEMPLATES = [
  'parallelogram-pyramid',
  'parallelepiped',
  'general-prism',
  'general-triangular-pyramid',
  'general-tetrahedron',
] as const;

/** General heights refer to an actual native base, never a relative plane with coincident anchors. */
function generalBasePlane(base: readonly string[], planes: Readonly<Record<string, PlaneRecord>>): string | null {
  const native = (record: PlaneRecord) =>
    'triple' in record &&
    validPlaneRecord(record) &&
    new Set(record.triple).size === 3 &&
    record.triple.every((point) => base.includes(point));
  const fallback = planeId([base[0], base[1], base[2]]);
  return planes[fallback] && !native(planes[fallback]) ? null : fallback;
}

/** Active authored modes select source givens before rebuilt geometry is inspected. */
export function checkedFigureSource(
  input: Scene,
  planes: Readonly<Record<string, PlaneRecord>> = {},
  scope?: FigureScope,
): FigureSource | null {
  const scene = structuredClone(input);
  const id = scene.template?.id;
  const volumeUnknown = scene.template?.params.volumeUnknown;
  if (volumeUnknown && volumeUnknown !== 'none' && (scope !== 'parallelogram-base' || volumeUnknown !== 'h')) return null;
  if (
    !id ||
    !['cube', 'box', 'prism', 'pyramid', 'tetrahedron', 'octahedron', ...GENERAL_TEMPLATES].includes(id) ||
    new Set(scene.points.map((point) => point.id)).size !== scene.points.length
  )
    return null;
  const template = getTemplate(id)!;
  try {
    const context = templateBuildContext(template, scene.template!.params);
    const sixEdges = id === 'general-tetrahedron' && context.choice('baseMode') === 'six-edges';
    let generalMode: 'sas' | 'sss' | undefined;
    let generalAngle: '60' | '90' | undefined;
    if (scope !== undefined && (scope !== 'parallelogram-base' || (id !== 'parallelepiped' && id !== 'parallelogram-pyramid'))) return null;
    if (!sixEdges && GENERAL_TEMPLATES.some((candidate) => candidate === id)) {
      // Mode selection uses authored parameters before any resolved dimensions.
      // With inverse height the template always uses its default SAS base; both base sides and the angle are still stated.
      const mode = volumeUnknown === 'h' ? 'sas' : context.choice('baseMode');
      if (
        mode !== 'sas' &&
        !(mode === 'sss' && (id === 'general-prism' || id === 'general-triangular-pyramid' || id === 'general-tetrahedron'))
      )
        return null;
      generalMode = mode;
      if (scope === undefined) {
        if (context.choice('verticalMode') !== 'height') return null;
        if (id === 'parallelogram-pyramid' ? !['center', 'A'].includes(context.choice('foot')) : context.choice('foot') !== 'A')
          return null;
      }
      if (scope === undefined && mode === 'sas') {
        const angle = context.choice('angle');
        if (angle !== '60' && angle !== '90') return null;
        generalAngle = angle;
      }
    }
    const n = id === 'prism' || id === 'pyramid' ? Number(context.choice('n')) : 4;
    const boxMode = id === 'cube' || id === 'box' ? context.choice('definition') : undefined;
    if (id === 'cube' && !['edge', 'face-diagonal', 'space-diagonal'].includes(boxMode!)) return null;
    if (id === 'box' && !['edges', 'space-diagonal', 'face-diagonals'].includes(boxMode!)) return null;
    if ((id === 'prism' || id === 'pyramid') && ![3, 4, 6, 8, 12].includes(n)) return null;
    if (
      ((id === 'prism' || id === 'pyramid') && context.choice('baseMeasure') !== 'side') ||
      (id === 'pyramid' && !['height', 'lateral-edge', 'apothem'].includes(context.choice('heightMode')))
    )
      return null;
    const slots = templateNativeSlots(template, scene);
    if (!slots || (scope === undefined && (!slots.complete || !figureFollowsTemplate(scene)))) return null;
    const checkedSlots = scope === 'parallelogram-base' ? slots.points.slice(0, 4) : slots.points;
    const resolved = resolveScene(scene);
    if (
      checkedSlots.some(
        (point, at) =>
          !point ||
          point.def.kind !== 'coords' ||
          !resolved.byId.get(point.id)?.position ||
          !vEq(resolved.byId.get(point.id)!.position!, slots.built.points[at].position),
      )
    )
      return null;
    const ids = checkedSlots.map((point) => point!.id);
    const positive = (key: string): Rad => {
      const value = context.value(key);
      if (radSign(value) <= 0) throw new Error('A stated length must be positive');
      return value;
    };
    if (scope === 'parallelogram-base') {
      const angle = context.choice('angle');
      const givenAngle = BASE_ANGLES.find((option) => option === angle);
      if (ids.length !== 4 || !givenAngle) return null;
      const cycle = ids as unknown as Square;
      const basePlane = generalBasePlane(cycle, planes);
      if (!basePlane) return null;
      return immutable({
        kind: 'parallelogram-base',
        base: { kind: 'parallelogram', cycle, given: { mode: 'sas', a: positive('a'), b: positive('b'), angle: givenAngle } },
        basePlane,
      });
    }
    let source: FigureSource;
    if (sixEdges) {
      if (ids.length !== 4) return null;
      source = {
        kind: 'six-edge-tetrahedron',
        templateId: 'general-tetrahedron',
        mode: 'six-edges',
        vertices: ids as unknown as Tetra,
        edges: [positive('a'), positive('b'), positive('c'), positive('d'), positive('e'), positive('f')],
      };
    } else if (generalMode !== undefined) {
      const parallelogram = id === 'parallelogram-pyramid' || id === 'parallelepiped';
      const prism = id === 'parallelepiped' || id === 'general-prism';
      const count = parallelogram ? 4 : 3;
      if (ids.length !== (prism ? 2 * count : count + 1)) return null;
      const a = positive('a'),
        b = positive('b');
      let base: GeneralBaseGiven;
      if (generalMode === 'sss') {
        if (parallelogram) return null;
        base = { kind: 'triangle', cycle: [ids[0], ids[1], ids[2]], given: { mode: 'sss', a, b, c: positive('c') } };
      } else {
        if (!generalAngle) return null;
        const given = { mode: 'sas' as const, a, b, angle: generalAngle };
        base = parallelogram
          ? { kind: 'parallelogram', cycle: [ids[0], ids[1], ids[2], ids[3]], given }
          : { kind: 'triangle', cycle: [ids[0], ids[1], ids[2]], given };
      }
      const basePlane = generalBasePlane(base.cycle, planes);
      if (basePlane === null) return null;
      const vertical: GeneralFigureSource['vertical'] = {
        mode: 'height',
        value: positive('h'),
        foot:
          id === 'parallelogram-pyramid' && context.choice('foot') === 'center' && base.kind === 'parallelogram'
            ? { kind: 'parallelogram-centre', cycle: base.cycle }
            : { kind: 'base-vertex', point: base.cycle[0] },
      };
      if (id === 'parallelepiped' || id === 'general-prism') {
        source = {
          kind: 'general-prism',
          templateId: id,
          base,
          top: count === 4 ? [ids[4], ids[5], ids[6], ids[7]] : [ids[3], ids[4], ids[5]],
          basePlane,
          vertical,
        };
      } else if (id === 'parallelogram-pyramid' || id === 'general-triangular-pyramid' || id === 'general-tetrahedron') {
        source = { kind: 'general-pyramid', templateId: id, base, apex: ids[count], basePlane, vertical };
      } else return null;
    } else if (id === 'cube' || id === 'box') {
      if (ids.length !== 8) return null;
      const direct = boxMode === 'edge' || boxMode === 'edges';
      const dimensions = resolveTemplateDimensions(id, scene.template!.params);
      const a = dimensions.a;
      if (!a) return null;
      const given = direct
        ? undefined
        : id === 'cube'
          ? boxMode === 'face-diagonal'
            ? { mode: 'cube-face-diagonal' as const, diagonal: positive('faceDiagonal') }
            : { mode: 'cube-space-diagonal' as const, diagonal: positive('spaceDiagonal') }
          : boxMode === 'space-diagonal'
            ? { mode: 'space-diagonal' as const, a: positive('a'), b: positive('b'), diagonal: positive('spaceDiagonal') }
            : {
                mode: 'face-diagonals' as const,
                base: positive('baseDiagonal'),
                first: positive('faceDiagonalAB'),
                second: positive('faceDiagonalAD'),
              };
      const geometry = {
        kind: 'box' as const,
        bottom: ids.slice(0, 4) as unknown as Square,
        top: ids.slice(4) as unknown as Square,
        edges: (id === 'cube' ? [a, a, a] : [a, dimensions.b, dimensions.c]) as readonly [Rad, Rad, Rad],
      };
      switch (given?.mode) {
        case 'cube-face-diagonal':
          source = { ...geometry, mode: given.mode, given };
          break;
        case 'cube-space-diagonal':
          source = { ...geometry, mode: given.mode, given };
          break;
        case 'space-diagonal':
          source = { ...geometry, mode: given.mode, given };
          break;
        case 'face-diagonals':
          source = { ...geometry, mode: given.mode, given };
          break;
        default:
          source = { ...geometry, mode: 'edges' };
      }
    } else if (id === 'prism') {
      if (ids.length !== 2 * n) return null;
      source = {
        kind: 'regular-prism',
        bottom: ids.slice(0, n),
        top: ids.slice(n),
        side: positive('a'),
        height: positive('h'),
        mode: 'side-height',
      };
    } else if (id === 'pyramid') {
      if (ids.length !== n + 1) return null;
      const base = ids.slice(0, n);
      const basePlane = planeId(base.slice(0, 3) as unknown as Triple);
      const geometry = { kind: 'regular-pyramid' as const, base, basePlane, apex: ids[n], side: positive('a') };
      const mode = context.choice('heightMode');
      source =
        mode === 'height'
          ? { ...geometry, height: positive('h'), mode: 'side-height' }
          : mode === 'lateral-edge'
            ? { ...geometry, lateralEdge: positive('lateralEdge'), mode: 'side-lateral-edge' }
            : { ...geometry, apothem: positive('apothem'), mode: 'side-apothem' };
    } else if (id === 'octahedron') {
      if (ids.length !== 6) return null;
      source = {
        kind: 'regular-octahedron',
        equator: ids.slice(0, 4) as unknown as Square,
        poles: [ids[4], ids[5]],
        edge: positive('a'),
        mode: 'edge',
      };
    } else {
      if (ids.length !== 4) return null;
      source = { kind: 'regular-tetrahedron', vertices: ids as unknown as Tetra, edge: positive('a'), mode: 'edge' };
    }
    return immutable(source);
  } catch {
    return null;
  }
}

/** Frozen source snapshots share one authored-point index and exact resolution across all admission checks. */
interface SceneSourceIndex {
  readonly points: ReadonlyMap<string, Scene['points'][number]>;
  resolved?: ReturnType<typeof resolveScene>;
}
const sourceIndexes = new WeakMap<Scene, SceneSourceIndex>();
function sceneSourceIndex(scene: Scene): SceneSourceIndex {
  const frozen = isImmutableData(scene);
  const known = frozen ? sourceIndexes.get(scene) : undefined;
  if (known) return known;
  const made: SceneSourceIndex = { points: new Map(scene.points.map((point) => [point.id, point])) };
  if (frozen) sourceIndexes.set(scene, made);
  return made;
}
function resolvedSourceScene(scene: Scene): ReturnType<typeof resolveScene> {
  const index = sceneSourceIndex(scene);
  return (index.resolved ??= resolveScene(structuredClone(scene)));
}

/** Only the requested points and their semantic ancestors can authorize definitions. */
export function selectedDefinitionClosure(scene: Scene, selected: readonly string[]): ReadonlySet<string> | null {
  const points = sceneSourceIndex(scene).points;
  if (points.size !== scene.points.length) return null;
  const done = new Set<string>();
  const visiting = new Set<string>();
  function visit(id: string): boolean {
    if (done.has(id)) return true;
    const point = points.get(id);
    if (!point || visiting.has(id) || done.size + visiting.size >= 512) return false;
    visiting.add(id);
    if (!definitionRefs(point.def).every(visit)) return false;
    visiting.delete(id);
    done.add(id);
    return true;
  }
  return selected.every(visit) ? done : null;
}

/** Base-only authority admits derived objects whose complete authored ancestry stays in that base. */
export function sourceClosureEligible(scene: Scene, closure: ReadonlySet<string>, figure: FigureSource): boolean {
  if (figure.kind !== 'parallelogram-base') return true;
  const points = sceneSourceIndex(scene).points;
  return [...closure].every((point) => {
    const definition = points.get(point)?.def;
    return figure.base.cycle.includes(point) || (definition !== undefined && definition.kind !== 'coords');
  });
}

export function authoredDivision(scene: Scene, selected: ReadonlySet<string>, point: string): { a: string; b: string; t: Rad } | null {
  if (!selected.has(point)) return null;
  const authored = sceneSourceIndex(scene).points.get(point)?.def;
  const definition = authored && authoredRelativeDefinition(authored);
  return definition?.kind === 'division' ? { a: definition.a, b: definition.b, t: definition.t } : null;
}

/** The caller supplies a freshly checked figure and the actual selected ancestor closure. */
export function authoredFaceCentre(
  scene: Scene,
  selected: ReadonlySet<string>,
  figure: FigureSource,
  point: string,
): {
  definition: Extract<PointDefinition, { kind: 'face-center' }>;
  claim: Extract<Claim, { kind: 'triangle-centroid' | 'parallelogram-centre' }>;
} | null {
  if (!selected.has(point)) return null;
  const authored = sceneSourceIndex(scene).points.get(point)?.def;
  if (authored?.kind !== 'face-center') return null;
  const { refs, definition: mode } = authored;
  if (mode !== 'triangle-medians' && mode !== 'parallelogram-diagonals') return null;
  const arity = mode === 'triangle-medians' ? 3 : 4;
  if (refs.length !== arity || new Set(refs).size !== arity || !refs.every((id) => selected.has(id))) return null;
  const nativeFace = figureFaces(figure).some((face) => {
    const start = face.indexOf(refs[0]);
    return (
      face.length === arity &&
      start >= 0 &&
      [1, arity - 1].some((direction) => refs.every((id, at) => face[(start + at * direction) % arity] === id))
    );
  });
  if (!nativeFace) return null;
  const resolved = resolvedSourceScene(scene);
  const actual = resolved.byId.get(point)?.position;
  const positions = refs.map((id) => resolved.byId.get(id)?.position);
  if (!actual || !positions.every((value): value is V3 => !!value)) return null;
  // Exact checks only reject a stale/degenerate declaration; they supply no metric premise.
  const centre = faceCentrePosition(mode, positions);
  if (!centre || !vEq(actual, centre)) return null;
  if (mode === 'triangle-medians') {
    const triangle: Triple = [refs[0], refs[1], refs[2]];
    return immutable({
      definition: { kind: 'face-center', definition: mode, refs: triangle },
      claim: { kind: 'triangle-centroid', point, triangle },
    });
  }
  const cycle: Square = [refs[0], refs[1], refs[2], refs[3]];
  return immutable({
    definition: { kind: 'face-center', definition: 'parallelogram-diagonals', refs: cycle },
    claim: { kind: 'parallelogram-centre', point, cycle },
  });
}

/** The ends of the segment of which an authored point is the midpoint, read from its definition. */
function authoredHalf(scene: Scene, selected: ReadonlySet<string>, point: string): readonly [string, string] | null {
  const division = authoredDivision(scene, selected, point);
  return division && radEq(division.t, radDiv(radFromInt(1), radFromInt(2))!) ? [division.a, division.b] : null;
}
/**
 * Only unshifted, uniquely resolvable authored line/plane intersections in the admitted tetrahedron family, and the crossings
 * of two diagonals or two medians of a native face in any figure: those have a theorem that places the point.
 */
function authoredIntersection(
  scene: Scene,
  selected: ReadonlySet<string>,
  figure: FigureSource,
  point: string,
): Extract<PointDefinition, { kind: 'authored-intersection' }> | null {
  if (!selected.has(point)) return null;
  const definition = sceneSourceIndex(scene).points.get(point)?.def;
  if (!definition || (definition.kind !== 'cross-lines' && definition.kind !== 'cross-plane')) return null;
  if (!['regular-tetrahedron', 'six-edge-tetrahedron'].includes(figure.kind)) {
    if (definition.kind !== 'cross-lines' || !definition.b || !definitionRefs(definition).every((id) => selected.has(id))) return null;
    if (
      !classifyCrossing(figure, { a: definition.a, b: definition.b, c: definition.c, d: definition.d }, (id) =>
        authoredHalf(scene, selected, id),
      )
    )
      return null;
    return { kind: 'authored-intersection', definition: structuredClone(definition) };
  }
  if (definition.kind === 'cross-plane' && definition.shift !== undefined) return null;
  if (!definitionRefs(definition).every((id) => selected.has(id))) return null;
  return { kind: 'authored-intersection', definition: structuredClone(definition) };
}
function authoredIntersectionPlane(
  definition: Extract<PointDefinition, { kind: 'authored-intersection' }>,
): { id: string; record: PlaneRecord } | null {
  const d = definition.definition;
  if (d.kind !== 'cross-plane') return null;
  const r = d.refs;
  const record: PlaneRecord | null =
    d.form === undefined && r.length === 3
      ? { triple: [r[0], r[1], r[2]] }
      : d.form === 'parallel-line' && r.length === 4
        ? { definition: { form: d.form, points: [r[0], r[1]], line: [r[2], r[3]] } }
        : d.form === 'parallel-lines' && r.length === 5
          ? {
              definition: {
                form: d.form,
                point: r[0],
                lines: [
                  [r[1], r[2]],
                  [r[3], r[4]],
                ],
              },
            }
          : d.form === 'parallel-plane' && r.length === 4
            ? { definition: { form: d.form, point: r[0], reference: [r[1], r[2], r[3]] } }
            : null;
  return record && validPlaneRecord(record) ? { id: `authored-plane:${stableKey({ refs: d.refs, form: d.form })}`, record } : null;
}

/** Figure-specific centre/intersection certificates complement the common relative-definition package. */
export function authoredFigureDefinition(
  scene: Scene,
  closure: ReadonlySet<string>,
  figure: FigureSource,
  point: string,
): PointDefinition | null {
  if (!closure.has(point)) return null;
  const authored = sceneSourceIndex(scene).points.get(point)?.def;
  return (
    (authored && authoredRelativeDefinition(authored)) ||
    authoredFaceCentre(scene, closure, figure, point)?.definition ||
    authoredIntersection(scene, closure, figure, point)
  );
}

function sourceTable(scene: Scene, selected: ReadonlySet<string>, figure: FigureSource): Record<string, SourceFact> {
  const sources: Record<string, SourceFact> = {};
  const edge = (a: string, b: string, value: Rad, clause: string) => {
    sources[`figure.edge.${stableKey(line(a, b))}`] = {
      claim: { kind: 'length-sq', segment: line(a, b), value: radMul(value, value) },
      origin: { kind: 'template', clause },
    };
  };
  if (figure.kind === 'six-edge-tetrahedron') {
    tetrahedronEdges(figure.vertices).forEach(([a, b], at) => edge(a, b, figure.edges[at], 'stated-tetrahedron-edge'));
  } else if (hasGeneralBase(figure)) {
    const { cycle, given } = figure.base;
    const [at, first] = cycle;
    const second = figure.base.kind === 'triangle' ? figure.base.cycle[2] : figure.base.cycle[3];
    edge(at, first, given.a, 'stated-base-edge');
    edge(at, second, given.b, 'stated-base-edge');
    if (given.mode === 'sss') edge(first, second, given.c, 'stated-base-edge');
    // Only an authored SAS angle can authorize a ray-angle premise.
    if (given.mode === 'sas') {
      const target = { kind: 'rays' as const, at, first, second };
      sources[`figure.angle.${stableKey(target)}`] = {
        claim: {
          kind: 'angle',
          target,
          value: BASE_ANGLE_VALUES.get(given.angle)!,
        },
        origin: { kind: 'template', clause: 'stated-base-angle' },
      };
      if (given.angle === '90')
        sources[`figure.right-angle.${stableKey(target)}`] = {
          claim: { kind: 'orthogonal-directions', first: line(at, first), second: line(at, second) },
          origin: { kind: 'template', clause: 'stated-base-right-angle' },
        };
    }
  } else if (figure.kind === 'box') {
    const b = figure.bottom,
      t = figure.top,
      given = figure.given;
    if (figure.mode === 'edges') {
      for (const cycle of [b, t]) for (let i = 0; i < 4; i++) edge(cycle[i], cycle[(i + 1) % 4], figure.edges[i % 2], 'stated-box-edge');
      for (let i = 0; i < 4; i++) edge(b[i], t[i], figure.edges[2], 'stated-box-edge');
    } else if (given?.mode === 'cube-face-diagonal') edge(b[0], b[2], given.diagonal, 'stated-face-diagonal');
    else if (given?.mode === 'cube-space-diagonal') edge(b[0], t[2], given.diagonal, 'stated-space-diagonal');
    else if (given?.mode === 'space-diagonal') {
      edge(b[0], b[1], given.a, 'stated-box-edge');
      edge(b[0], b[3], given.b, 'stated-box-edge');
      edge(b[0], t[2], given.diagonal, 'stated-space-diagonal');
    } else if (given?.mode === 'face-diagonals') {
      edge(b[0], b[2], given.base, 'stated-face-diagonal');
      edge(b[0], t[1], given.first, 'stated-face-diagonal');
      edge(b[0], t[3], given.second, 'stated-face-diagonal');
    }
  } else if (figure.kind === 'regular-prism') {
    for (const cycle of [figure.bottom, figure.top])
      for (let i = 0; i < cycle.length; i++) edge(cycle[i], cycle[(i + 1) % cycle.length], figure.side, 'stated-side');
    for (let i = 0; i < figure.bottom.length; i++) edge(figure.bottom[i], figure.top[i], figure.height, 'stated-lateral-edge');
  } else if (figure.kind === 'regular-tetrahedron') {
    for (let i = 0; i < 4; i++)
      for (let j = i + 1; j < 4; j++) edge(figure.vertices[i], figure.vertices[j], figure.edge, 'stated-tetrahedron-edge');
  } else if (figure.kind === 'regular-octahedron') {
    for (let i = 0; i < 4; i++) {
      edge(figure.equator[i], figure.equator[(i + 1) % 4], figure.edge, 'stated-octahedron-edge');
      for (const pole of figure.poles) edge(pole, figure.equator[i], figure.edge, 'stated-octahedron-edge');
    }
  } else if (figure.kind === 'regular-pyramid' && figure.base.length !== 4) {
    for (let i = 0; i < figure.base.length; i++)
      edge(figure.base[i], figure.base[(i + 1) % figure.base.length], figure.side, 'stated-side');
  }

  if (figure.kind === 'regular-pyramid' && figure.mode === 'side-lateral-edge')
    for (const point of figure.base) edge(figure.apex, point, figure.lateralEdge, 'stated-lateral-edge');

  // The compatibility clauses keep the pilot's exact source identities while sharing admission.
  if (figure.kind === 'regular-pyramid' && figure.base.length === 4) {
    sources['template.square'] = {
      claim: { kind: 'square', cycle: figure.base as Square },
      origin: { kind: 'template', clause: 'square-base' },
    };
    figure.base.forEach((point, at) => {
      sources[`template.base.${at}`] = {
        claim: { kind: 'in-plane', point, plane: figure.basePlane },
        origin: { kind: 'template', clause: 'base-incidence' },
      };
      sources[`template.side.${at}`] = {
        claim: { kind: 'length-sq', segment: line(point, figure.base[(at + 1) % 4]), value: radMul(figure.side, figure.side) },
        origin: { kind: 'template', clause: 'stated-side' },
      };
    });
  }
  for (const point of [...selected].sort(compare)) {
    const division = authoredDivision(scene, selected, point);
    if (division)
      sources[`definition.${point}`] = { claim: { kind: 'division', point, ...division }, origin: { kind: 'point-definition', point } };
    const intersection = authoredIntersection(scene, selected, figure, point);
    if (intersection) {
      const d = intersection.definition;
      const add = (suffix: string, claim: Claim) => {
        sources[`definition.${point}.${suffix}`] = { claim, origin: { kind: 'point-definition', point } };
      };
      if (d.b) add('first', { kind: 'on-line', point, line: [d.a, d.b] });
      else add('parallel', { kind: 'parallel-directions', first: [d.a, point], second: d.along! });
      if (d.kind === 'cross-lines') add('second', { kind: 'on-line', point, line: [d.c, d.d] });
      else {
        const plane = authoredIntersectionPlane(intersection);
        if (plane) add('plane', { kind: 'in-plane', point, plane: plane.id });
      }
    }
    const centre = authoredFaceCentre(scene, selected, figure, point);
    if (centre) sources[`definition.${point}`] = { claim: centre.claim, origin: { kind: 'point-definition', point } };
  }
  return sources;
}
interface CheckedAdmission {
  readonly figure: FigureSource;
  readonly sources: Readonly<Record<string, SourceFact>>;
}
const checked = new WeakMap<ProofSnapshot, CheckedAdmission | null>();
function admission(snapshot: ProofSnapshot): CheckedAdmission | null {
  snapshot = sourceAdmissionSnapshot(snapshot);
  if (checked.has(snapshot)) return checked.get(snapshot)!;
  const result = checkAdmission(snapshot);
  if (isImmutableData(snapshot)) checked.set(snapshot, result);
  return result;
}
/**
 * The scene-only part of an admission check. Frozen scenes and selections are immutable data, so the
 * result is a pure function of their identity (plus the plane registry and figure key it is indexed by);
 * the many snapshots of one task, each with its own auxiliaries, share it.
 */
interface SceneAdmission {
  readonly closure: ReadonlySet<string> | null;
  readonly rebuiltKeys: Map<string, string | null>;
  readonly sources: Map<string, { readonly table: Readonly<Record<string, SourceFact>>; readonly key: string }>;
}
const sceneAdmissions = new WeakMap<object, WeakMap<object, SceneAdmission>>();
function sceneAdmission(original: NonNullable<ProofSnapshot['admission']>): SceneAdmission {
  const frozen = isImmutableData(original.scene) && isImmutableData(original.selected);
  const bySelection = frozen ? (sceneAdmissions.get(original.scene) ?? new WeakMap<object, SceneAdmission>()) : null;
  if (bySelection) sceneAdmissions.set(original.scene, bySelection);
  const known = bySelection?.get(original.selected);
  if (known) return known;
  const made: SceneAdmission = {
    closure: selectedDefinitionClosure(original.scene, original.selected),
    rebuiltKeys: new Map(),
    sources: new Map(),
  };
  bySelection?.set(original.selected, made);
  return made;
}
function checkAdmission(snapshot: ProofSnapshot): CheckedAdmission | null {
  const original = snapshot.admission,
    figure = snapshot.figure;
  if (!original || !figure) return null;
  const common = sceneAdmission(original),
    planesKey = original.scope ? stableKey([original.scope, snapshot.planes]) : stableKey(snapshot.planes);
  if (!common.rebuiltKeys.has(planesKey)) {
    const rebuilt = checkedFigureSource(original.scene, snapshot.planes, original.scope);
    common.rebuiltKeys.set(planesKey, rebuilt ? stableKey(rebuilt) : null);
  }
  const figureKey = stableKey(figure);
  if (common.rebuiltKeys.get(planesKey) !== figureKey) return null;
  const closure = common.closure;
  if (!closure || !sourceClosureEligible(original.scene, closure, figure)) return null;
  const native = new Set(figureVertices(figure)),
    allowed = new Set([...native, ...closure]);
  const resolved = resolvedSourceScene(original.scene);
  for (const [point, record] of Object.entries(snapshot.points)) {
    if (record.origin !== 'given') continue;
    if (!allowed.has(point)) return null;
    const authored = sceneSourceIndex(original.scene).points.get(point),
      actual = resolved.byId.get(point)?.position;
    if (!authored || !actual || record.name !== authored.name) return null;
    if (native.has(point) || authored.def.kind === 'coords') {
      if (record.definition.kind !== 'fixed' || !vEq(record.definition.position, actual)) return null;
    } else {
      const intersection = authoredIntersection(original.scene, closure, figure, point);
      if (intersection?.definition.kind === 'cross-plane') {
        const plane = authoredIntersectionPlane(intersection);
        if (!plane || stableKey(snapshot.planes[plane.id]) !== stableKey(plane.record)) return null;
      }
      const definition = authoredFigureDefinition(original.scene, closure, figure, point);
      if (!definition || stableKey(record.definition) !== stableKey(definition)) return null;
    }
  }
  if ([...allowed].some((point) => snapshot.points[point]?.origin !== 'given')) return null;
  if (stableKey([...snapshot.reservedNames].sort(compare)) !== stableKey(original.scene.points.map((point) => point.name).sort(compare)))
    return null;
  for (const [point, record] of Object.entries(snapshot.points)) {
    if (
      record.origin === 'auxiliary' &&
      (original.scene.points.some((entry) => entry.id === point) ||
        record.definition.kind === 'fixed' ||
        record.definition.kind === 'face-center' ||
        record.definition.kind === 'authored-intersection' ||
        auxiliaryId(record.definition) !== point)
    )
      return null;
    const retained = position(snapshot, point);
    if (!retained) return null;
    if (record.origin === 'given') {
      const actual = resolved.byId.get(point)?.position;
      if (!actual || !vEq(retained, actual)) return null;
    }
  }
  for (const [plane, record] of Object.entries(snapshot.planes)) {
    if (!validPlaneRecord(record) || !planeNormal(snapshot, plane)) return null;
  }
  if (figure.kind === 'regular-pyramid' && !snapshot.planes[figure.basePlane]) return null;
  if (hasGeneralBase(figure)) {
    const base = snapshot.planes[figure.basePlane];
    if (!base || !('triple' in base) || !base.triple.every((point) => figure.base.cycle.includes(point))) return null;
  }
  let offered = common.sources.get(figureKey);
  if (!offered) {
    const table = sourceTable(original.scene, closure, figure);
    offered = { table, key: stableKey(table) };
    common.sources.set(figureKey, offered);
  }
  const sources = offered.table;
  // Every offered source is independently authorized, even if the selected proof never reads it.
  if (offered.key !== stableKey(snapshot.sources)) return null;
  for (const source of Object.values(sources))
    if (
      source.origin.kind === 'point-definition' &&
      authoredIntersection(original.scene, closure, figure, source.origin.point) &&
      !holds(snapshot, source.claim)
    )
      return null;
  return { figure, sources };
}
export function validateFigureSource(snapshot: ProofSnapshot): FigureSource | null {
  return admission(snapshot)?.figure ?? null;
}
export const FIGURE_AUTHORITY: SourceAuthority = Object.freeze({ validate: (snapshot: ProofSnapshot) => admission(snapshot) !== null });
export function checkedSourceFact(snapshot: ProofSnapshot, source: string): SourceFact | null {
  return admission(snapshot)?.sources[source] ?? null;
}

export function createFigureSnapshot(
  scene: Scene,
  selected: readonly string[],
  requestedPlanes: Readonly<Record<string, PlaneRecord>>,
  auxiliaries: Readonly<Record<string, PointRecord>>,
  lifecycle?: 'definition-arena-v1',
  scope?: FigureScope,
): ProofSnapshot | null {
  const figure = checkedFigureSource(scene, requestedPlanes, scope),
    closure = selectedDefinitionClosure(scene, selected);
  if (!figure || !closure || !sourceClosureEligible(scene, closure, figure)) return null;
  const planes: Record<string, PlaneRecord> = { ...requestedPlanes };
  if (figure.kind === 'regular-pyramid' && !planes[figure.basePlane])
    planes[figure.basePlane] = { triple: figure.base.slice(0, 3) as unknown as Triple };
  if (hasGeneralBase(figure) && !planes[figure.basePlane]) {
    const [a, b, c] = figure.base.cycle;
    planes[figure.basePlane] = { triple: [a, b, c] };
  }
  for (const point of closure) {
    const relative = authoredFigureDefinition(scene, closure, figure, point);
    if (relative) for (const [id, plane] of Object.entries(definitionPlanes(relative))) planes[id] ??= plane;
    const intersection = authoredIntersection(scene, closure, figure, point);
    if (intersection?.definition.kind === 'cross-plane') {
      const plane = authoredIntersectionPlane(intersection);
      if (!plane || (planes[plane.id] && stableKey(planes[plane.id]) !== stableKey(plane.record))) return null;
      planes[plane.id] = plane.record;
    }
  }
  const resolved = resolvedSourceScene(scene),
    native = new Set(figureVertices(figure)),
    points: Record<string, PointRecord> = {};
  for (const point of [...new Set([...native, ...closure])].sort(compare)) {
    const authored = sceneSourceIndex(scene).points.get(point),
      actual = resolved.byId.get(point)?.position;
    if (!authored || !actual) return null;
    const definition = authoredFigureDefinition(scene, closure, figure, point);
    if (!native.has(point) && authored.def.kind !== 'coords' && !definition) return null;
    points[point] = {
      origin: 'given',
      name: authored.name,
      definition: !native.has(point) && definition ? definition : { kind: 'fixed', position: actual },
    };
  }
  for (const [point, record] of Object.entries(auxiliaries).sort(([a], [b]) => compare(a, b))) {
    if (
      scene.points.some((entry) => entry.id === point) ||
      record.origin !== 'auxiliary' ||
      record.definition.kind === 'fixed' ||
      record.definition.kind === 'face-center' ||
      record.definition.kind === 'authored-intersection' ||
      auxiliaryId(record.definition) !== point
    )
      return null;
    points[point] = record;
  }
  const snapshot = freezeSnapshot({
    points,
    planes,
    sources: sourceTable(scene, closure, figure),
    figure,
    reservedNames: scene.points.map((point) => point.name),
    admission: { scene, selected, ...(lifecycle ? { lifecycle, initialSelected: selected } : {}), ...(scope ? { scope } : {}) },
  });
  return admission(snapshot) ? snapshot : null;
}
