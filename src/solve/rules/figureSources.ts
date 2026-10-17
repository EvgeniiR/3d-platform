import { planeTriple, validPlaneRecord } from '../claim/planes';
/** Semantic figure admission: coordinates reject stale declarations, never create givens. */
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radFromInt, radMul, radSign, radFromRat, type Rad } from '../../math/rad';
import { vEq, type V3 } from '../../math/vec3';
import { definitionRefs, parseRatioParts } from '../../model/definitions';
import { resolveScene } from '../../model/resolveScene';
import { figureFollowsTemplate } from '../../model/sceneTemplate';
import { templateNativeSlots } from '../../model/templateNativeSlots';
import { getTemplate, templateBuildContext } from '../../model/templates';
import type { Scene } from '../../model/types';
import { auxiliaryId, compare, freezeSnapshot, immutable, isImmutableData, planeId, stableKey } from '../claim/identity';
import { figureFaces, figureVertices } from '../claim/sectionTruth';
import { faceCentrePosition } from '../claim/truth';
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

const GENERAL_TEMPLATES = ['parallelogram-pyramid', 'parallelepiped', 'general-prism', 'general-tetrahedron'] as const;

/** General heights refer to an actual native base, never a relative plane with coincident anchors. */
function generalBasePlane(base: readonly string[], planes: Readonly<Record<string, PlaneRecord>>): string | null {
  const native = (record: PlaneRecord) =>
    'triple' in record &&
    validPlaneRecord(record) &&
    new Set(record.triple).size === 3 &&
    record.triple.every((point) => base.includes(point));
  const supplied = Object.keys(planes)
    .sort(compare)
    .find((plane) => native(planes[plane]));
  if (supplied) return supplied;
  const fallback = planeId([base[0], base[1], base[2]]);
  return planes[fallback] && !native(planes[fallback]) ? null : fallback;
}

/** Direct mode selection precedes rebuilding, so inverse-mode resolved dimensions cannot leak in. */
export function checkedFigureSource(input: Scene, planes: Readonly<Record<string, PlaneRecord>> = {}): FigureSource | null {
  const scene = structuredClone(input);
  const id = scene.template?.id;
  if (
    !id ||
    !['cube', 'box', 'prism', 'pyramid', 'tetrahedron', 'octahedron', ...GENERAL_TEMPLATES].includes(id) ||
    new Set(scene.points.map((point) => point.id)).size !== scene.points.length
  )
    return null;
  const template = getTemplate(id)!;
  try {
    const context = templateBuildContext(template, scene.template!.params);
    let generalMode: 'sas' | 'sss' | undefined;
    let generalAngle: '60' | '90' | undefined;
    if (GENERAL_TEMPLATES.some((candidate) => candidate === id)) {
      // Mode selection uses authored parameters before any resolved dimensions.
      const mode = context.choice('baseMode');
      if (mode !== 'sas' && !(mode === 'sss' && (id === 'general-prism' || id === 'general-tetrahedron'))) return null;
      if (context.choice('verticalMode') !== 'height') return null;
      generalMode = mode;
      if (context.choice('foot') !== (id === 'parallelogram-pyramid' ? 'center' : 'A')) return null;
      if (mode === 'sas') {
        const angle = context.choice('angle');
        if (angle !== '60' && angle !== '90') return null;
        generalAngle = angle;
      }
    }
    const n = id === 'prism' || id === 'pyramid' ? Number(context.choice('n')) : 4;
    if ((id === 'cube' && context.choice('definition') !== 'edge') || (id === 'box' && context.choice('definition') !== 'edges'))
      return null;
    if ((id === 'prism' || id === 'pyramid') && ![3, 4, 6, 8, 12].includes(n)) return null;
    if (
      ((id === 'prism' || id === 'pyramid') && context.choice('baseMeasure') !== 'side') ||
      (id === 'pyramid' && context.choice('heightMode') !== 'height')
    )
      return null;
    const slots = templateNativeSlots(template, scene);
    if (!slots?.complete || !figureFollowsTemplate(scene)) return null;
    const resolved = resolveScene(scene);
    if (
      slots.points.some(
        (point, at) =>
          !point ||
          point.def.kind !== 'coords' ||
          !resolved.byId.get(point.id)?.position ||
          !vEq(resolved.byId.get(point.id)!.position!, slots.built.points[at].position),
      )
    )
      return null;
    const ids = slots.points.map((point) => point!.id);
    const positive = (key: string): Rad => {
      const value = context.value(key);
      if (radSign(value) <= 0) throw new Error('A stated length must be positive');
      return value;
    };
    let source: FigureSource;
    if (generalMode !== undefined) {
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
          id === 'parallelogram-pyramid' && base.kind === 'parallelogram'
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
      } else if (id === 'parallelogram-pyramid' || id === 'general-tetrahedron') {
        source = { kind: 'general-pyramid', templateId: id, base, apex: ids[count], basePlane, vertical };
      } else return null;
    } else if (id === 'cube' || id === 'box') {
      if (ids.length !== 8) return null;
      const a = positive('a');
      source = {
        kind: 'box',
        bottom: ids.slice(0, 4) as unknown as Square,
        top: ids.slice(4) as unknown as Square,
        edges: id === 'cube' ? [a, a, a] : [a, positive('b'), positive('c')],
        mode: 'edges',
      };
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
      const basePlane =
        Object.keys(planes)
          .sort(compare)
          .find((plane) => validPlaneRecord(planes[plane]) && planeTriple({ planes }, plane)?.every((point) => base.includes(point))) ??
        planeId(base.slice(0, 3) as unknown as Triple);
      source = { kind: 'regular-pyramid', base, basePlane, apex: ids[n], side: positive('a'), height: positive('h'), mode: 'side-height' };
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

/** Only the requested points and their semantic ancestors can authorize definitions. */
export function selectedDefinitionClosure(scene: Scene, selected: readonly string[]): ReadonlySet<string> | null {
  const points = new Map(scene.points.map((point) => [point.id, point]));
  if (points.size !== scene.points.length) return null;
  const done = new Set<string>();
  const visiting = new Set<string>();
  function visit(id: string): boolean {
    if (done.has(id)) return true;
    const point = points.get(id);
    if (!point || visiting.has(id) || visiting.size >= 32 || done.size + visiting.size >= 512) return false;
    visiting.add(id);
    if (!definitionRefs(point.def).every(visit)) return false;
    visiting.delete(id);
    done.add(id);
    return true;
  }
  return selected.every(visit) ? done : null;
}

export function authoredDivision(scene: Scene, selected: ReadonlySet<string>, point: string): { a: string; b: string; t: Rad } | null {
  if (!selected.has(point)) return null;
  const definition = scene.points.find((entry) => entry.id === point)?.def;
  if (!definition || !('a' in definition) || !('b' in definition) || typeof definition.b !== 'string') return null;
  try {
    if (definition.kind === 'midpoint') return { a: definition.a, b: definition.b, t: radDiv(radFromInt(1), radFromInt(2))! };
    if (definition.kind === 'on-line') return { a: definition.a, b: definition.b, t: parseExact(definition.t) };
    if (definition.kind === 'ratio') {
      const { m, n, bothZero } = parseRatioParts(definition.m, definition.n);
      if (!m.ok || !n.ok || bothZero) return null;
      const numerator = radFromRat(m.value);
      const denominator = radAdd(numerator, radFromRat(n.value));
      const t = radDiv(numerator, denominator);
      return t ? { a: definition.a, b: definition.b, t } : null;
    }
  } catch {
    /* Unsupported authored arithmetic cannot become a premise. */
  }
  return null;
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
  const authored = scene.points.find((entry) => entry.id === point)?.def;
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
  const resolved = resolveScene(structuredClone(scene));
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

function sourceTable(scene: Scene, selected: ReadonlySet<string>, figure: FigureSource): Record<string, SourceFact> {
  const sources: Record<string, SourceFact> = {};
  const edge = (a: string, b: string, value: Rad, clause: string) => {
    sources[`figure.edge.${stableKey(line(a, b))}`] = {
      claim: { kind: 'length-sq', segment: line(a, b), value: radMul(value, value) },
      origin: { kind: 'template', clause },
    };
  };
  if (figure.kind === 'general-prism' || figure.kind === 'general-pyramid') {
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
          value:
            given.angle === '60'
              ? { cosSquared: radDiv(radFromInt(1), radFromInt(4))!, cosSign: 1 }
              : { cosSquared: radFromInt(0), cosSign: 0 },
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
    for (const cycle of [figure.bottom, figure.top])
      for (let i = 0; i < 4; i++) edge(cycle[i], cycle[(i + 1) % 4], figure.edges[i % 2], 'stated-box-edge');
    for (let i = 0; i < 4; i++) edge(figure.bottom[i], figure.top[i], figure.edges[2], 'stated-box-edge');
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
  if (checked.has(snapshot)) return checked.get(snapshot)!;
  const result = checkAdmission(snapshot);
  if (isImmutableData(snapshot)) checked.set(snapshot, result);
  return result;
}
function checkAdmission(snapshot: ProofSnapshot): CheckedAdmission | null {
  const original = snapshot.admission,
    figure = snapshot.figure;
  if (!original || !figure) return null;
  const rebuilt = checkedFigureSource(original.scene, snapshot.planes);
  if (!rebuilt || stableKey(rebuilt) !== stableKey(figure)) return null;
  const closure = selectedDefinitionClosure(original.scene, original.selected);
  if (!closure) return null;
  const native = new Set(figureVertices(figure)),
    allowed = new Set([...native, ...closure]);
  const resolved = resolveScene(structuredClone(original.scene));
  for (const [point, record] of Object.entries(snapshot.points)) {
    if (record.origin !== 'given') continue;
    if (!allowed.has(point)) return null;
    const authored = original.scene.points.find((entry) => entry.id === point),
      actual = resolved.byId.get(point)?.position;
    if (!authored || !actual || record.name !== authored.name) return null;
    if (native.has(point) || authored.def.kind === 'coords') {
      if (record.definition.kind !== 'fixed' || !vEq(record.definition.position, actual)) return null;
    } else {
      const division = authoredDivision(original.scene, closure, point);
      const centre = authoredFaceCentre(original.scene, closure, figure, point);
      const definition = division ? { kind: 'division', ...division } : centre?.definition;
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
        auxiliaryId(record.definition) !== point)
    )
      return null;
    if (!position(snapshot, point)) return null;
  }
  for (const [plane, record] of Object.entries(snapshot.planes)) {
    if (!validPlaneRecord(record) || !planeNormal(snapshot, plane)) return null;
  }
  if (figure.kind === 'regular-pyramid' && !snapshot.planes[figure.basePlane]) return null;
  if (figure.kind === 'general-prism' || figure.kind === 'general-pyramid') {
    const base = snapshot.planes[figure.basePlane];
    if (!base || !('triple' in base) || !base.triple.every((point) => figure.base.cycle.includes(point))) return null;
  }
  const sources = sourceTable(original.scene, closure, figure);
  // Every offered source is independently authorized, even if the selected proof never reads it.
  if (stableKey(sources) !== stableKey(snapshot.sources)) return null;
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
): ProofSnapshot | null {
  const figure = checkedFigureSource(scene, requestedPlanes),
    closure = selectedDefinitionClosure(scene, selected);
  if (!figure || !closure) return null;
  const planes: Record<string, PlaneRecord> = { ...requestedPlanes };
  if (figure.kind === 'regular-pyramid' && !planes[figure.basePlane])
    planes[figure.basePlane] = { triple: figure.base.slice(0, 3) as unknown as Triple };
  if ((figure.kind === 'general-prism' || figure.kind === 'general-pyramid') && !planes[figure.basePlane]) {
    const [a, b, c] = figure.base.cycle;
    planes[figure.basePlane] = { triple: [a, b, c] };
  }
  const resolved = resolveScene(structuredClone(scene)),
    native = new Set(figureVertices(figure)),
    points: Record<string, PointRecord> = {};
  for (const point of [...new Set([...native, ...closure])].sort(compare)) {
    const authored = scene.points.find((entry) => entry.id === point),
      actual = resolved.byId.get(point)?.position;
    if (!authored || !actual) return null;
    const division = authoredDivision(scene, closure, point);
    const centre = authoredFaceCentre(scene, closure, figure, point);
    if (!native.has(point) && authored.def.kind !== 'coords' && !division && !centre) return null;
    points[point] = {
      origin: 'given',
      name: authored.name,
      definition:
        !native.has(point) && division ? { kind: 'division', ...division } : (centre?.definition ?? { kind: 'fixed', position: actual }),
    };
  }
  for (const [point, record] of Object.entries(auxiliaries).sort(([a], [b]) => compare(a, b))) {
    if (
      scene.points.some((entry) => entry.id === point) ||
      record.origin !== 'auxiliary' ||
      record.definition.kind === 'fixed' ||
      record.definition.kind === 'face-center' ||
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
    admission: { scene, selected },
  });
  return admission(snapshot) ? snapshot : null;
}
