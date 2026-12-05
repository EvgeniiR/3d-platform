/** Open polygon and whole-solid theorem roles; every row is checked by its original rule. */
import { parseExact } from '../../math/parse';
import { canonicalLine, factKey, planeId } from '../claim/identity';
import { figureFaces, figureVertices } from '../claim/sectionTruth';
import { holds } from '../claim/truth';
import { sameLine } from './pilotIncidence';
import type { Claim, ClaimPattern, Cycle, LineRef, RuleBinding, Square, Triple } from '../claim/types';
import { figureStructure } from '../planning/structure/figureStructure';
import { centreId } from '../planning/structure/virtualPoints';
import type { IncrementalGeometryCursor, IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';
import {
  congruentRepresentative,
  nativeCongruentFaceObligations,
  solidSurfaceObligations,
  solidVolumeObligations,
} from './solidObligations';
import { acquireMeasureVirtualPoint } from './incrementalMeasures';
import { regularFanCovers } from './polygonMetricProposals';

const HALF = parseExact('1/2');
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: canonicalLine([a, b]) });
const member = (point: string, plane: string): Extract<Claim, { kind: 'in-plane' }> => ({ kind: 'in-plane', point, plane });
const sameCycle = (a: Cycle, b: Cycle) => factKey({ kind: 'convex-polygon', cycle: a }) === factKey({ kind: 'convex-polygon', cycle: b });
const row = (binding: RuleBinding, premises: readonly ClaimPattern[]): IncrementalGeometryEvent => ({
  kind: 'row',
  obligation: { binding, premises, conditions: [] },
});

function* centre(view: IncrementalGeometryView, cycle: Cycle): Generator<IncrementalGeometryEvent, string | null, string | null> {
  const id = centreId(cycle);
  return id ? yield* acquireMeasureVirtualPoint(view, id, 'O') : null;
}
function* carrier(view: IncrementalGeometryView, cycle: Cycle): Generator<IncrementalGeometryEvent, string | null, string | null> {
  const triple = cycle.slice(0, 3) as unknown as Triple,
    id = planeId(triple);
  if (view.snapshot().planes[id]) return id;
  for (const [plane] of Object.entries(view.snapshot().planes)) {
    if (!view.spend()) return null;
    if (cycle.every((point) => holds(view.snapshot(), member(point, plane)))) return plane;
  }
  return yield { kind: 'acquire', request: { kind: 'plane', triple } };
}

function* nativeDeclarations(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const snapshot = view.snapshot(),
    figure = snapshot.figure,
    goal = view.goal;
  if (!figure) return;
  if (goal.kind === 'convex-polygon') {
    for (const cycle of figureFaces(figure)) {
      if (!view.spend()) return;
      if (!sameCycle(cycle, goal.cycle)) continue;
      const plane = yield* carrier(view, cycle);
      if (plane) yield row({ kind: 'section.native-face', cycle, plane }, []);
    }
  }
  if (goal.kind === 'shape' && goal.property === 'rectangle' && goal.cycle.length === 4)
    yield row({ kind: 'definition.native-rectangle', cycle: goal.cycle as Square }, []);
}

function* polygonAreas(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal;
  if (goal.kind !== 'polygon-area-sq') return;
  const cycle = goal.cycle;
  if (cycle.length < 3 || cycle.length > 40 || new Set(cycle).size !== cycle.length) return;
  // The faces of an orbit take their area from its representative, so a rectangular representative goes straight to its own sides.
  if (congruentRepresentative(view.snapshot(), cycle) || !holds(view.snapshot(), { kind: 'shape', cycle, property: 'rectangle' }))
    for (const obligation of nativeCongruentFaceObligations(view.snapshot(), cycle, view.spend)) yield { kind: 'row', obligation };
  // A native square uses its sides for area. A rival that omits the side-product rule can open the fan.
  if (
    cycle.length === 4 &&
    view.rules?.some(({ id }) => id === 'section.area-rectangle') &&
    regularFanCovers(view.snapshot(), cycle)
  )
    return;
  // A checked regular section has its own constructible centre, even when it is not a native figure ring.
  const regular = (view.factsOfKinds?.('regular-polygon') ?? view.facts?.() ?? []).find(
    (claim) => claim.kind === 'regular-polygon' && sameCycle(claim.cycle, cycle),
  );
  if (!regular || ![4, 6, 8, 12].includes(cycle.length) || !view.spend()) return;
  const opposite = cycle[cycle.length / 2];
  const point = yield { kind: 'acquire', request: { kind: 'midpoint', a: cycle[0], b: opposite, preferredName: 'O', structural: true } };
  if (!point) return;
  yield row({ kind: 'regular.centre', cycle, centre: point }, [regular, { kind: 'division', point, a: cycle[0], b: opposite, t: HALF }]);
  if (cycle.length === 6)
    yield row({ kind: 'area.equilateral', triangle: [point, cycle[0], cycle[1]] }, [
      length(point, cycle[0]),
      length(cycle[0], cycle[1]),
      length(cycle[1], point),
    ]);
  yield row({ kind: 'area.regular-fan', cycle, centre: point }, [
    regular,
    { kind: 'polygon-centre', point, cycle },
    { kind: 'triangle-area-sq', triangle: [point, cycle[0], cycle[1]] },
  ]);
}

function* solidMeasures(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const goal = view.goal,
    snapshot = view.snapshot(),
    figure = snapshot.figure;
  if (!figure || (goal.kind !== 'solid-volume-sq' && goal.kind !== 'solid-surface-area')) return;
  const vertices = figureVertices(figure);
  if (goal.vertices.length !== vertices.length || !goal.vertices.every((point) => vertices.includes(point))) return;
  if (goal.kind === 'solid-surface-area') {
    const faces = figureFaces(figure);
    for (const obligation of solidSurfaceObligations(view.snapshot(), { kind: 'solid.surface-sum', vertices, faces }, view.spend))
      yield { kind: 'row', obligation };
    return;
  }
  if (figure.kind === 'regular-pyramid' && figure.mode === 'side-height' && view.spend())
    yield row({ kind: 'solid.pyramid-stated-height-volume', base: figure.base, apex: figure.apex }, [
      { kind: 'polygon-area-sq', cycle: figure.base },
    ]);
  if (vertices.length === 4) {
    yield row({ kind: 'solid.tetrahedron-volume', vertices: vertices as import('../claim/types').Tetra }, [
      { kind: 'tetra-volume-sq', tetra: vertices as import('../claim/types').Tetra },
    ]);
    return;
  }
  const structure = figureStructure(figure),
    proposed = new Set<string>();
  for (const normal of structure.normals) {
    if (!view.spend()) return;
    // Edges of one class of equal parallel edges stand on a ring alike, so the first of them carries the height for all.
    const equalClass = structure.equalClasses.findIndex((edges) => edges.some((edge) => sameLine(edge, normal.line))),
      key = `${factKey({ kind: 'convex-polygon', cycle: normal.ring })}|${equalClass >= 0 ? equalClass : normal.line.join()}`;
    if (proposed.has(key)) continue;
    proposed.add(key);
    const plane = yield* carrier(view, normal.ring);
    if (!plane) continue;
    const foot = normal.foot === 'centre' ? yield* centre(view, normal.ring) : normal.foot;
    if (!foot) continue;
    const apex = normal.line.find((point) => point !== centreId(normal.ring) && point !== foot);
    if (!apex || !view.snapshot().points[apex]) continue;
    const pyramid = figure.kind === 'regular-pyramid' || figure.kind === 'general-pyramid';
    const binding: Extract<RuleBinding, { kind: 'solid.prism-volume' | 'solid.pyramid-volume' }> = {
      kind: pyramid ? 'solid.pyramid-volume' : 'solid.prism-volume',
      vertices,
      base: normal.ring,
      basePlane: plane,
      apex,
      foot,
    };
    for (const obligation of solidVolumeObligations(view.snapshot(), binding, view.spend)) yield { kind: 'row', obligation };
  }
  if (figure.kind === 'regular-octahedron')
    for (const ring of structure.rings) {
      if (!view.spend()) return;
      const cycle = ring.cycle as Square,
        poles = vertices.filter((point) => !cycle.includes(point)) as unknown as LineRef;
      const plane = yield* carrier(view, cycle),
        point = yield* centre(view, cycle);
      if (!plane || !point) continue;
      yield row({ kind: 'solid.octahedron-volume', vertices, equator: cycle, poles, centre: point, plane }, [
        { kind: 'polygon-area-sq', cycle },
        ...[...cycle, point].map((id) => member(id, plane)),
        { kind: 'line-perp-plane', line: canonicalLine([poles[0], point]), plane },
        length(poles[0], point),
        { kind: 'line-perp-plane', line: canonicalLine([poles[1], point]), plane },
        length(poles[1], point),
      ]);
    }
}

function* octahedralAxes(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const figure = view.snapshot().figure,
    goal = view.goal;
  if (figure?.kind !== 'regular-octahedron' || !['line-perp-plane', 'polygon-centre', 'in-plane', 'on-line'].includes(goal.kind)) return;
  if ((goal.kind === 'in-plane' || goal.kind === 'on-line') && figureVertices(figure).includes(goal.point)) return;
  for (const ring of figureStructure(figure).rings) {
    if (!view.spend()) return;
    const cycle = ring.cycle as Square,
      plane = yield* carrier(view, cycle);
    if (!plane || ('plane' in goal && goal.plane !== plane)) continue;
    const point = yield* centre(view, cycle);
    if (!point) continue;
    const poles = figureVertices(figure).filter((id) => !cycle.includes(id)) as unknown as LineRef;
    yield row({ kind: 'octahedron.central-axes', equator: cycle, poles, centre: point, plane }, [
      { kind: 'square', cycle },
      { kind: 'square', cycle: [poles[0], cycle[0], poles[1], cycle[2]] },
      { kind: 'square', cycle: [poles[0], cycle[1], poles[1], cycle[3]] },
      { kind: 'division', point, a: cycle[0], b: cycle[2], t: HALF },
      ...cycle.map((id) => member(id, plane)),
    ]);
  }
}

export function* incrementalSolidGeometry(view: IncrementalGeometryView): IncrementalGeometryCursor {
  yield* nativeDeclarations(view);
  yield* solidMeasures(view);
  yield* polygonAreas(view);
  yield* octahedralAxes(view);
}
