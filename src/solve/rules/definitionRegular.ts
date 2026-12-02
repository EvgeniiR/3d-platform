import { centreId } from '../planning/structure/virtualPoints';
import { acquireIndexedDefinition } from './incrementalObjects';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from './incrementalGeometry';
import { tetrahedronEdges } from '../claim/sectionTruth';
import { radEq, radSign } from '../../math/rad';
import { figureCapabilities, tetrahedronRegularityPremises } from './figureCapabilities';
import { planeTriple } from '../claim/planes';
import { compare, factKey } from '../claim/identity';
import type { Claim, Cycle, FigureSource, ProofSnapshot, Square } from '../claim/types';
import { makeRule, line, result, findClaim, orthogonal } from './pilotIncidence';
import { validateFigureSource } from './figureSources';
import { declarationPlaneEntries, nativeFaceIncidence, sourceDeclarationPlanes } from './definitionBoxPrism';
export { pyramidStatedHeight } from './pilotSquarePyramid';

function cycles(figure: FigureSource | null): readonly Cycle[] {
  if (!figure) return [];
  if (figure.kind === 'regular-prism') return [figure.bottom, figure.top];
  if (figure.kind === 'regular-pyramid') return [figure.base];
  if (figure.kind === 'regular-tetrahedron')
    return figure.vertices.map((_point, omitted) => figure.vertices.filter((_entry, at) => at !== omitted));
  return [];
}
const sameCycle = (a: Cycle, b: Cycle): boolean =>
  factKey({ kind: 'regular-polygon', cycle: a }) === factKey({ kind: 'regular-polygon', cycle: b });
/** Source-native centre roles acquire a definition only; regularity, incidence and every metric stay open. */
function* regularCentreAcquisition(view: IncrementalGeometryView): IncrementalGeometryCursor {
  const figure = figureCapabilities(view.snapshot().figure),
    goal = view.goal;
  if (!figure) return;
  for (const cycle of cycles(figure)) {
    if (!view.spend()) return;
    const id = centreId(cycle);
    if (!id) continue;
    const needsCentre = goal.kind === 'polygon-centre' && goal.point === id && sameCycle(goal.cycle, cycle);
    const needsLateralMetric =
      figure.kind === 'regular-pyramid' &&
      goal.kind === 'length-sq' &&
      goal.segment.includes(figure.apex) &&
      goal.segment.some((point) => cycle.includes(point));
    // Every lateral length of a regular pyramid goes through the centre, so it does not wait for another branch of the search. A
    // section's queue drains and brings the centre in its turn; asked at once, the centre's metric goals outrun the forward rules.
    if (needsCentre || needsLateralMetric)
      yield* acquireIndexedDefinition(view, id, 'O', undefined, true, needsLateralMetric && !view.snapshot().section);
  }
}

export const definitionRegularBase = makeRule({
  id: 'definition.regular-base',
  theorem: {
    inverse: regularCentreAcquisition,
    outputKinds: ['regular-polygon', 'square', 'orthogonal-directions', 'in-plane'],
    reads: ['regular-tetrahedron'],
    outputs: (_binding) => {
      return undefined;
    },
    dependencies: (binding) => (binding.planes === undefined ? undefined : { points: [...binding.cycle], planes: binding.planes }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    if (!view.snapshot.figure) return;
    for (const cycle of [...cycles(figureCapabilities(view.snapshot.figure)!)].sort((a, b) =>
      compare(factKey({ kind: 'regular-polygon', cycle: a }), factKey({ kind: 'regular-polygon', cycle: b })),
    ))
      yield { kind: 'definition.regular-base', source: 'figure', cycle, planes: sourceDeclarationPlanes(view.snapshot) };
  },
  bound: {
    domain(view, binding) {
      if (binding.source !== 'figure' || !view.snapshot.figure) return false;
      for (const cycle of cycles(figureCapabilities(view.snapshot.figure)!)) {
        if (!view.spend()) return false;
        // Pay for the variable native cycle before canonical comparison.
        for (const _point of cycle) if (!view.spend()) return false;
        for (const _point of binding.cycle) if (!view.spend()) return false;
        if (sameCycle(cycle, binding.cycle)) return true;
      }
      return false;
    },
    *select(view) {
      yield tetrahedronRegularityPremises(view.snapshot);
    },
  },
  hypotheses: (snapshot) => tetrahedronRegularityPremises(snapshot),
  conclude(snapshot, binding) {
    const figure = figureCapabilities(validateFigureSource(snapshot));
    if (!figure || binding.source !== 'figure' || !cycles(figure).some((cycle) => sameCycle(cycle, binding.cycle))) return null;
    if (!declarationPlaneEntries(snapshot, binding.planes)) return null;
    const claims: Claim[] = [
      { kind: 'regular-polygon', cycle: binding.cycle },
      ...nativeFaceIncidence(snapshot, binding.cycle, binding.planes),
    ];
    if (binding.cycle.length === 4) {
      claims.push({ kind: 'square', cycle: binding.cycle as Square });
      for (let at = 0; at < 4; at++)
        claims.push(
          orthogonal(line(binding.cycle[at], binding.cycle[(at + 1) % 4]), line(binding.cycle[(at + 1) % 4], binding.cycle[(at + 2) % 4])),
        );
    }
    // Preserve one producer for atomic givens shared by independent face arguments.
    const seeded = new Set(Object.values(snapshot.sources).map((source) => factKey(source.claim)));
    return result(...claims.filter((claim) => !seeded.has(factKey(claim))));
  },
});
function heightBase(snapshot: ProofSnapshot, apex: string, base: string): Cycle | null {
  const figure = figureCapabilities(validateFigureSource(snapshot)),
    triple = planeTriple(snapshot, base);
  if (!figure || !triple) return null;
  if (figure.kind === 'regular-pyramid' && figure.apex === apex && triple.every((point) => figure.base.includes(point))) return figure.base;
  if (figure.kind === 'regular-tetrahedron' && figure.vertices.includes(apex)) {
    const cycle = figure.vertices.filter((point) => point !== apex);
    if (triple.every((point) => cycle.includes(point))) return cycle;
  }
  return null;
}
export const pyramidHeightDirection = makeRule({
  id: 'pyramid.height-direction',
  theorem: {
    forwardFacts: true,
    backwardEarly: true,
    outputKinds: ['line-perp-plane'],
    reads: ['polygon-centre', 'centre', 'regular-tetrahedron'],
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  backwardKinds: ['line-perp-plane'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'line-perp-plane') return;
    const source = figureCapabilities(view.snapshot.figure);
    const face = planeTriple(view.snapshot, goal.plane);
    if (source?.kind !== 'regular-tetrahedron' || !face) return;
    for (const [apex, centre] of [goal.line, [goal.line[1], goal.line[0]]] as const) {
      const definition = view.snapshot.points[centre]?.definition;
      if (!view.spend()) return;
      if (definition?.kind !== 'division' || !source.vertices.includes(apex) || face.includes(apex)) continue;
      const cycle = source.vertices.filter((point) => point !== apex);
      if (!face.every((point) => cycle.includes(point))) continue;
      yield {
        binding: { kind: 'pyramid.height-direction', apex, centre, base: goal.plane },
        premises: [{ kind: 'polygon-centre', point: centre, cycle }, ...tetrahedronRegularityPremises(view.snapshot)],
        conditions: [],
      };
    }
  },
  *bindings(view) {
    const figure = figureCapabilities(view.snapshot.figure);
    if (!figure || (figure.kind !== 'regular-pyramid' && figure.kind !== 'regular-tetrahedron')) return;
    const centres = new Map<string, Set<string>>();
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind !== 'polygon-centre' && claim.kind !== 'centre') continue;
      const cycle = claim.kind === 'centre' ? claim.square : claim.cycle;
      const key = factKey({ kind: 'regular-polygon', cycle }),
        points = centres.get(key) ?? new Set<string>();
      points.add(claim.point);
      centres.set(key, points);
    }
    const apices = figure.kind === 'regular-pyramid' ? [figure.apex] : [...figure.vertices].sort(compare);
    for (const apex of apices)
      for (const base of Object.keys(view.snapshot.planes).sort(compare)) {
        if (!view.spend()) return;
        const cycle = heightBase(view.snapshot, apex, base);
        if (!cycle) continue;
        for (const centre of [...(centres.get(factKey({ kind: 'regular-polygon', cycle })) ?? [])].sort(compare))
          yield { kind: 'pyramid.height-direction', apex, centre, base };
      }
  },
  hypotheses(snapshot, binding, facts) {
    const cycle = heightBase(snapshot, binding.apex, binding.base);
    if (!cycle) return null;
    const legacy =
      cycle.length === 4
        ? findClaim(facts, 'centre', (claim) => claim.point === binding.centre && sameCycle(claim.square, cycle))
        : undefined;
    return [
      ...(legacy ? [legacy] : [{ kind: 'polygon-centre' as const, point: binding.centre, cycle }]),
      ...tetrahedronRegularityPremises(snapshot),
    ];
  },
  conclude: (_snapshot, binding) => result({ kind: 'line-perp-plane', line: line(binding.apex, binding.centre), plane: binding.base }),
});

/** The six authored metric premises establish regularity; coordinates can only reject. */
export const recognizeRegularTetrahedron = makeRule({
  id: 'recognition.regular-tetrahedron',
  theorem: {
    outputKinds: ['regular-tetrahedron'],
    reads: ['length-sq'],
    dependencies: (binding) => ({ points: [...binding.vertices], planes: [] }),
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const f = view.snapshot.figure;
    if (f?.kind === 'six-edge-tetrahedron') yield { kind: 'recognition.regular-tetrahedron', vertices: f.vertices };
  },
  hypotheses(snapshot, binding, facts) {
    const f = validateFigureSource(snapshot);
    if (
      f?.kind !== 'six-edge-tetrahedron' ||
      factKey({ kind: 'regular-tetrahedron', vertices: f.vertices }) !==
        factKey({ kind: 'regular-tetrahedron', vertices: binding.vertices })
    )
      return null;
    const lengths = tetrahedronEdges(f.vertices).map((segment) =>
      findClaim(facts, 'length-sq', (claim) => factKey({ ...claim, segment }) === factKey(claim) && radSign(claim.value) > 0),
    );
    if (lengths.some((claim) => !claim)) return null;
    const retained = lengths.filter((claim): claim is Extract<Claim, { kind: 'length-sq' }> => !!claim);
    return retained.every((claim) => radEq(claim.value, retained[0].value)) ? retained : null;
  },
  conclude: (_snapshot, binding) => result({ kind: 'regular-tetrahedron', vertices: binding.vertices }),
});
