import { boundaryInventoryCycle, sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
/** Finite trace proposals and a read-only view of already replayed boundary evidence. */
import { auxiliaryId, compare, factKey, immutable, planeId, stableKey } from '../claim/identity';
import type {
  Application,
  Cycle,
  FigureSource,
  LineRef,
  Placement,
  PlaneRecord,
  PointRecord,
  ProofContext,
  ProofSnapshot,
  ReplayedProof,
  Triple,
} from '../claim/types';
import { homotheticSectionCycle, parallelFaceSectionCycle, traceSectionCycle, sectionCapability } from '../rules/sectionSources';
import { sectionNativeFaces } from '../rules/sectionIncidence';
import type { SectionPlanRecipe, SectionTraceEvent } from './types';
import { sectionArgumentFrame } from './argumentSource';

export type CubeCornerFrame = Readonly<Record<'A' | 'B' | 'C' | 'D' | 'A1' | 'B1' | 'C1' | 'D1' | 'K', string>>;
type Auxiliary = PointRecord & { readonly origin: 'auxiliary' };
export interface CubeCornerInventory {
  readonly points: CubeCornerFrame & Readonly<Record<'P' | 'Q' | 'R' | 'U' | 'V', string>>;
  /** Source-topology canonical traversal, also used by the boundary proposer. */
  readonly cycle: Cycle;
  readonly placements: readonly Placement[];
  readonly goalCorners: readonly Placement[];
  readonly faces: readonly Cycle[];
  readonly facePlanes: readonly [string, string, string, string, string, string];
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly auxiliaries: Readonly<Record<string, Auxiliary>>;
  readonly traceEvents: readonly SectionTraceEvent[];
  /** Reserved semantic definitions only: absent from the boundary recipe's auxiliary inventory. */
  readonly areaTail: {
    readonly points: Readonly<Record<'U0' | 'V0' | 'H', string>>;
    readonly auxiliaries: Readonly<Record<string, Auxiliary>>;
  };
}
const faceKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
const edgeKey = (edge: LineRef) => stableKey([...edge].sort(compare));

/** Native roles, not coordinates or book IDs, determine this one five-meet orbit. */
export function cubeCornerInventory(frame: CubeCornerFrame, figure: Extract<FigureSource, { kind: 'box' }>): CubeCornerInventory {
  const { A, B, C, D, A1, B1, C1, D1, K } = frame;
  const auxiliaries: Record<string, Auxiliary> = {};
  const meet = (through: string, direction: LineRef, carrier: LineRef, preferredName: string) => {
    const definition = { kind: 'parallel-intersection', through, direction, carrier } as const;
    const point = auxiliaryId(definition);
    auxiliaries[point] = { origin: 'auxiliary', definition, preferredName };
    return point;
  };
  const P = meet(K, [A1, B], [A, B], 'P');
  const Q = meet(P, [A, C], [B, C], 'Q');
  const R = meet(Q, [B, C1], [C, C1], 'R');
  const U = meet(R, [C, D1], [D1, C1], 'U');
  const V = meet(U, [A1, C1], [A1, D1], 'V');
  const walk = [K, P, Q, R, U, V];
  const native = sectionNativeFaces(figure);
  const wanted = [
    [A, B, B1, A1],
    [A, B, C, D],
    [B, C, C1, B1],
    [C, D, D1, C1],
    [A1, B1, C1, D1],
    [D, A, A1, D1],
  ];
  const supports = wanted.map((f) => {
    const found = native.find((g) => faceKey(f) === faceKey(g));
    if (!found) throw new Error('Cube frame must follow native face topology');
    return found;
  });
  const facePlanes = supports.map((f) => planeId(f.slice(0, 3) as unknown as Triple)) as unknown as CubeCornerInventory['facePlanes'];
  const planes = Object.fromEntries(supports.map((f, i) => [facePlanes[i], { triple: f.slice(0, 3) as unknown as Triple }]));
  const start = walk.indexOf([...walk].sort(compare)[0]);
  const forward = native.indexOf(supports[start]) < native.indexOf(supports[(start + 5) % 6]);
  const cycle = walk.map((_p, i) => walk[(start + (forward ? i : -i) + 6) % 6]);
  const faces = cycle.map(
    (p, i) => supports[walk.findIndex((a, j) => edgeKey([a, walk[(j + 1) % 6]]) === edgeKey([p, cycle[(i + 1) % 6]]))],
  );
  const placements: readonly Placement[] = [
    { point: K, edge: [A, A1] },
    { point: P, edge: [A, B] },
    { point: Q, edge: [B, C] },
    { point: R, edge: [C, C1] },
    { point: U, edge: [D1, C1] },
    { point: V, edge: [A1, D1] },
  ];
  const traceEvents: SectionTraceEvent[] = [P, Q, R, U, V].map((target, i) => {
    const d = auxiliaries[target].definition;
    if (d.kind !== 'parallel-intersection') throw new Error('Expected a parallel meet');
    return { kind: 'parallel', carrier: facePlanes[i], through: d.through, along: d.direction, target, edge: d.carrier };
  });
  // The closing join reaches the already authored K; it creates no sixth point.
  traceEvents.push({ kind: 'join', carrier: facePlanes[5], through: [V, K], target: K, edge: [A, A1] });
  const areaAuxiliaries: Record<string, Auxiliary> = {};
  const foot = (point: string, line: LineRef, preferredName: string) => {
    const definition = { kind: 'foot-line', point, line } as const,
      id = auxiliaryId(definition);
    areaAuxiliaries[id] = { origin: 'auxiliary', definition, preferredName };
    return id;
  };
  const U0 = foot(U, [D, C], 'U0'),
    V0 = foot(V, [A, D], 'V0'),
    H = foot(A, [P, Q], 'H');
  return immutable({
    points: { ...frame, P, Q, R, U, V },
    cycle,
    placements,
    goalCorners: placements.slice(1),
    faces,
    facePlanes,
    planes,
    auxiliaries,
    traceEvents,
    areaTail: { points: { U0, V0, H }, auxiliaries: areaAuxiliaries },
  });
}

export type PyramidCornerFrame = Readonly<Record<'A' | 'B' | 'C' | 'D' | 'S' | 'M', string>>;
export interface PyramidCornerInventory {
  readonly points: PyramidCornerFrame & Readonly<Record<'N' | 'O' | 'T' | 'E' | 'P', string>>;
  readonly auxiliaries: Readonly<Record<string, Auxiliary>>;
  readonly cycle: Cycle;
  readonly faces: readonly Cycle[];
  readonly goalCorners: readonly Placement[];
  readonly nativePlacement: Placement;
  readonly planes: Readonly<Record<string, PlaneRecord>>;
  readonly firstDiagonal: string;
  readonly secondDiagonal: string;
  readonly traceEvents: readonly SectionTraceEvent[];
}
/** Two relative corners and three ordinary midpoint definitions, with native diagonal carriers. */
export function pyramidCornerInventory(
  frame: PyramidCornerFrame,
  figure: Extract<FigureSource, { kind: 'regular-pyramid' }>,
): PyramidCornerInventory {
  const { A, B, C, D, S, M } = frame;
  const auxiliaries: Record<string, Auxiliary> = {};
  const add = (definition: Auxiliary['definition'], preferredName: string) => {
    const point = auxiliaryId(definition);
    auxiliaries[point] = { origin: 'auxiliary', definition, preferredName };
    return point;
  };
  const N = add({ kind: 'parallel-intersection', through: M, direction: [B, D], carrier: [S, D] }, 'N');
  // Match the shared metric spine's native base centre; the diagonal-midpoint theorem
  // then certifies both role diagonals. Coincident midpoint aliases are never introduced.
  const O = add({ kind: 'midpoint', a: figure.base[0], b: figure.base[2] }, 'O');
  const T = add({ kind: 'midpoint', a: M, b: N }, 'T');
  const E = add({ kind: 'midpoint', a: S, b: A }, 'E');
  const P = add({ kind: 'line-intersection', first: [C, T], second: [S, A] }, 'P');
  const native = sectionNativeFaces(figure),
    walk = [P, M, C, N];
  const supports = [
    [S, A, B],
    [S, B, C],
    [S, C, D],
    [S, D, A],
  ].map((f) => {
    const found = native.find((g) => faceKey(f) === faceKey(g));
    if (!found) throw new Error('Pyramid frame must follow native face topology');
    return found;
  });
  const start = walk.indexOf([...walk].sort(compare)[0]);
  const forward = native.indexOf(supports[start]) < native.indexOf(supports[(start + 3) % 4]);
  const cycle = walk.map((_p, i) => walk[(start + (forward ? i : -i) + 4) % 4]);
  const faces = cycle.map(
    (p, i) => supports[walk.findIndex((a, j) => edgeKey([a, walk[(j + 1) % 4]]) === edgeKey([p, cycle[(i + 1) % 4]]))],
  );
  const first: Triple = [S, B, D],
    second: Triple = [S, A, C];
  const firstDiagonal = planeId(first),
    secondDiagonal = planeId(second);
  const planes: Record<string, PlaneRecord> = { [firstDiagonal]: { triple: first }, [secondDiagonal]: { triple: second } };
  const at = figure.base.indexOf(C);
  return immutable({
    points: { ...frame, N, O, T, E, P },
    auxiliaries,
    cycle,
    faces,
    goalCorners: [
      { point: N, edge: [S, D] },
      { point: P, edge: [S, A] },
    ],
    nativePlacement: { point: C, edge: [C, figure.base[(at + 1) % 4]] },
    planes,
    firstDiagonal,
    secondDiagonal,
    traceEvents: [
      { kind: 'parallel', carrier: firstDiagonal, through: M, along: [B, D], target: N, edge: [S, D] },
      { kind: 'join', carrier: secondDiagonal, through: [C, T], target: P, edge: [S, A] },
    ],
  });
}

export interface SectionTraceCertificate {
  readonly snapshot: string;
  readonly method: 'synthetic' | 'traces';
  readonly context: ProofContext;
  readonly plane: string;
  readonly cycle: Cycle;
  readonly boundaryApplication: string;
  readonly events: readonly { readonly event: SectionTraceEvent; readonly application: string }[];
}
/** A read-only trace of original boundary evidence; neither discovery labels nor proposed events authorize it. */
export function sectionTraceProofCertificate(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTraceCertificate | null {
  if (proof.snapshot !== snapshot.id || proof.context.method === 'volume') return null;
  let frame: ReturnType<typeof sectionArgumentFrame>;
  try {
    frame = sectionArgumentFrame(snapshot, proof);
  } catch {
    return null;
  }
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  const used = new Set<string>(),
    pending = [proof.root];
  while (pending.length) {
    const ref = pending.pop()!,
      app = byId.get(ref.app);
    if (!app || !app.outputs[ref.output] || factKey(app.outputs[ref.output]) !== ref.fact) return null;
    if (used.has(app.id)) continue;
    used.add(app.id);
    pending.push(...app.premises);
  }
  const boundaryKey = factKey({ kind: 'section-boundary', plane: frame.question.plane, cycle: frame.cycle });
  const boundary = proof.applications.find(
    (app) => used.has(app.id) && app.rule === 'section.boundary' && app.outputs.some((claim) => factKey(claim) === boundaryKey),
  );
  if (!boundary || boundary.binding.kind !== 'section.boundary') return null;
  const ancestors = new Set<string>(),
    queue = [boundary.id];
  while (queue.length) {
    const id = queue.pop()!;
    if (ancestors.has(id)) continue;
    const app = byId.get(id);
    if (!app) return null;
    ancestors.add(id);
    queue.push(...app.premises.map((ref) => ref.app));
  }
  const events: { event: SectionTraceEvent; application: string }[] = [];
  for (const app of proof.applications) {
    if (!ancestors.has(app.id)) continue;
    const binding = app.binding;
    if (binding.kind === 'construction.parallel-intersection')
      events.push({
        application: app.id,
        event: {
          kind: 'parallel',
          carrier: binding.plane,
          through: binding.through,
          along: binding.direction,
          target: binding.point,
          edge: binding.carrier,
        },
      });
    else if (binding.kind === 'construction.line-intersection') {
      const placement = boundary.binding.placements.find((role) => role.point === binding.point);
      if (!placement) continue;
      const through =
        edgeKey(binding.first) === edgeKey(placement.edge)
          ? binding.second
          : edgeKey(binding.second) === edgeKey(placement.edge)
            ? binding.first
            : null;
      if (through)
        events.push({
          application: app.id,
          event: { kind: 'join', carrier: binding.plane, through, target: binding.point, edge: placement.edge },
        });
    }
  }
  for (const [index, point] of boundary.binding.cycle.entries()) {
    const next = boundary.binding.cycle[(index + 1) % boundary.binding.cycle.length];
    const face = boundary.binding.faces[index];
    const placement = boundary.binding.placements.find((role) => role.point === next);
    const carrier = Object.entries(snapshot.planes).find(
      ([, record]) => 'triple' in record && record.triple.every((id) => face.includes(id)),
    );
    if (!placement || !carrier) return null;
    events.push({
      application: boundary.id,
      event: { kind: 'join', carrier: carrier[0], through: [point, next], target: next, edge: placement.edge },
    });
  }
  return immutable({
    snapshot: snapshot.id,
    method: proof.context.method,
    context: proof.context,
    plane: frame.question.plane,
    cycle: frame.cycle,
    boundaryApplication: boundary.id,
    events,
  });
}
/** Face-trace certificates also retain exterior intersections used to reach the boundary. */
function extendedFaceEvents(
  snapshot: ProofSnapshot,
  recipe: SectionPlanRecipe,
  used: ReadonlyMap<string, Application>,
  boundary: Application,
): readonly { readonly event: SectionTraceEvent; readonly application: string }[] | null {
  if (boundary.binding.kind !== 'section.boundary' || !snapshot.figure) return null;
  const binding = boundary.binding;
  const native = sectionNativeFaces(snapshot.figure);
  const edges = new Set(native.flatMap((face) => face.map((p, i) => edgeKey([p, face[(i + 1) % face.length]]))));
  const vertices = new Set(native.flat());
  const facts = new Set([...used.values()].flatMap((app) => app.outputs.map(factKey)));
  const inAlpha = (point: string) => facts.has(factKey({ kind: 'in-plane', point, plane: recipe.question.plane }));
  const on = (point: string, line: LineRef) => line.includes(point) || facts.has(factKey({ kind: 'on-line', point, line }));
  const boundaryAncestors = new Set([boundary.id, ...ancestors(boundary)]);
  const constructors = new Map(
    [...used.values()]
      .filter((app) => boundaryAncestors.has(app.id))
      .flatMap((app) =>
        app.binding.kind === 'construction.parallel-intersection' || app.binding.kind === 'construction.line-intersection'
          ? app.introduces.filter(inAlpha).map((point) => [point, app] as const)
          : [],
      ),
  );
  const introductions = new Set<string>();
  const covered = new Set<number>();
  const seen = new Set<string>();
  const events: { event: SectionTraceEvent; application: string }[] = [];
  const given = new Set(
    Object.entries(snapshot.points)
      .filter(([, point]) => point.origin === 'given')
      .map(([id]) => id),
  );
  function ancestors(app: Application): Set<string> {
    const reached = new Set<string>(),
      pending = app.premises.map((ref) => ref.app);
    while (pending.length) {
      const id = pending.pop()!;
      if (reached.has(id)) continue;
      const parent = used.get(id);
      if (!parent) return new Set();
      reached.add(id);
      pending.push(...parent.premises.map((ref) => ref.app));
    }
    return reached;
  }
  for (const event of recipe.traceEvents) {
    const key = stableKey(event);
    if (seen.has(key) || !inAlpha(event.target) || !edges.has(edgeKey(event.edge))) return null;
    if (
      event.kind === 'parallel'
        ? !inAlpha(event.through) || !facts.has(factKey({ kind: 'direction-in-plane', line: event.along, plane: recipe.question.plane }))
        : !event.through.every(inAlpha)
    )
      return null;
    seen.add(key);
    const carrier = snapshot.planes[event.carrier];
    if (!carrier || !('triple' in carrier) || new Set(carrier.triple).size !== 3) return null;
    const face = native.find((face) => carrier.triple.every((point) => face.includes(point)));
    if (!face || (!(vertices.has(event.target) && event.edge.includes(event.target)) && !event.edge.every((point) => face.includes(point))))
      return null;
    const placement = binding.placements.find((placement) => placement.point === event.target);
    if (placement && !(vertices.has(event.target) && event.edge.includes(event.target)) && edgeKey(placement.edge) !== edgeKey(event.edge))
      return null;
    const owner = constructors.get(event.target);
    let application = boundary.id;
    if (owner && !introductions.has(event.target)) {
      const available = new Set(given);
      for (const id of ancestors(owner))
        for (const point of used.get(id)!.introduces) {
          if (constructors.has(point) && !introductions.has(point)) return null;
          available.add(point);
        }
      const b = owner.binding;
      if (event.kind === 'parallel') {
        if (
          b.kind !== 'construction.parallel-intersection' ||
          b.point !== event.target ||
          b.through !== event.through ||
          b.plane !== event.carrier ||
          edgeKey(b.direction) !== edgeKey(event.along) ||
          edgeKey(b.carrier) !== edgeKey(event.edge) ||
          !available.has(event.through)
        )
          return null;
      } else if (
        b.kind !== 'construction.line-intersection' ||
        b.point !== event.target ||
        b.plane !== event.carrier ||
        !event.through.every((point) => available.has(point)) ||
        !(
          (edgeKey(b.first) === edgeKey(event.through) && edgeKey(b.second) === edgeKey(event.edge)) ||
          (edgeKey(b.second) === edgeKey(event.through) && edgeKey(b.first) === edgeKey(event.edge))
        )
      )
        return null;
      introductions.add(event.target);
      application = owner.id;
    } else {
      // A reached native vertex or a closing chord has its own checked incidence.
      if (
        event.kind !== 'join' ||
        !recipe.cycle.includes(event.target) ||
        !event.through.every((point) => given.has(point) || introductions.has(point)) ||
        !on(event.target, event.through) ||
        !event.through.every(inAlpha)
      )
        return null;
      if (!event.through.includes(event.target)) {
        const incidence = [...used.values()].find(
          (app) =>
            app.binding.kind === 'incidence.point-on-contained-line' &&
            app.binding.point === event.target &&
            app.binding.plane === recipe.question.plane &&
            edgeKey(app.binding.line) === edgeKey(event.through),
        );
        if (!incidence) return null;
        application = incidence.id;
      }
      const supportedInFace = (point: string) => {
        if (face.includes(point) || facts.has(factKey({ kind: 'in-plane', point, plane: event.carrier }))) return true;
        const placement = binding.placements.find((placement) => placement.point === point);
        if (placement && placement.edge.every((vertex) => face.includes(vertex))) return true;
        const b = constructors.get(point)?.binding;
        return b?.kind === 'construction.parallel-intersection'
          ? b.carrier.every((vertex) => face.includes(vertex))
          : b?.kind === 'construction.line-intersection' &&
              [b.first, b.second].some((line) => line.every((vertex) => face.includes(vertex)));
      };
      if (![event.target, ...event.through].every(supportedInFace)) return null;
      if (
        !facts.has(factKey({ kind: 'line-in-plane', line: event.through, plane: recipe.question.plane })) &&
        !event.through.every((point) => binding.cycle.includes(point))
      )
        return null;
    }
    const trace: LineRef = event.kind === 'parallel' ? [event.through, event.target] : event.through;
    for (let i = 0; i < binding.cycle.length; i++) {
      if (!carrier.triple.every((point) => binding.faces[i].includes(point))) continue;
      if ([binding.cycle[i], binding.cycle[(i + 1) % binding.cycle.length]].every((point) => on(point, trace))) covered.add(i);
    }
    events.push({ event, application });
  }
  if (
    introductions.size !== constructors.size ||
    recipe.goalCorners.some((goal) => !introductions.has(goal.point)) ||
    covered.size !== recipe.cycle.length
  )
    return null;
  return events;
}

/**
 * This consumes a publicly replayed proof; it is neither source authority nor a theorem premise.
 * Proposed trace events alone never certify incidence, shares, or a complete section boundary.
 */
export function sectionTraceCertificate(
  snapshot: ProofSnapshot,
  recipe: SectionPlanRecipe,
  proof: ReplayedProof,
): SectionTraceCertificate | null {
  if (
    proof.snapshot !== snapshot.id ||
    proof.context.method === 'volume' ||
    snapshot.section?.plane !== recipe.question.plane ||
    snapshot.section.kind !== recipe.question.kind
  )
    return null;
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  const used = new Map<string, Application>();
  const pending = [proof.root];
  while (pending.length) {
    const ref = pending.pop()!,
      app = byId.get(ref.app);
    if (!app || !app.outputs[ref.output] || factKey(app.outputs[ref.output]) !== ref.fact) return null;
    if (used.has(app.id)) continue;
    used.set(app.id, app);
    pending.push(...app.premises);
  }
  const boundaryKey = factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle });
  const boundary = [...used.values()].find((app) => app.rule === 'section.boundary' && app.outputs.some((c) => factKey(c) === boundaryKey));
  if (!boundary || boundary.binding.kind !== 'section.boundary') return null;
  const binding = boundary.binding;
  const facts = new Set([...used.values()].flatMap((app) => app.outputs.map(factKey)));
  const cap = sectionCapability(snapshot);
  if (!cap) return null;
  if (cap.family === 'trace-section' || cap.family === 'parallel-face-section' || cap.family === 'source-boundary') {
    const expected =
      cap.family === 'trace-section'
        ? traceSectionCycle(cap, recipe.goalCorners)
        : cap.family === 'parallel-face-section'
          ? parallelFaceSectionCycle(cap, recipe.goalCorners)
          : boundaryInventoryCycle(sectionBoundaryInventory(snapshot)!, recipe.goalCorners, recipe.cycle);
    if (!expected || faceKey(expected) !== faceKey(recipe.cycle)) return null;
    const events = extendedFaceEvents(snapshot, recipe, used, boundary);
    return (
      events &&
      immutable({
        snapshot: snapshot.id,
        method: proof.context.method,
        context: proof.context,
        plane: recipe.question.plane,
        cycle: recipe.cycle,
        boundaryApplication: boundary.id,
        events,
      })
    );
  }
  if (cap.family === 'midpoint-section') {
    // A midpoint construction has already defined each corner before its native-face
    // join. Its incidence is certified by the complete replayed boundary, rather
    // than relabelling that midpoint as a line-intersection construction.
    const native = sectionNativeFaces(snapshot.figure!);
    const events: { event: SectionTraceEvent; application: string }[] = [];
    const chords = new Set<string>();
    for (const event of recipe.traceEvents) {
      if (event.kind !== 'join' || !event.through.includes(event.target)) return null;
      const at = binding.cycle.findIndex((p, i) => edgeKey([p, binding.cycle[(i + 1) % binding.cycle.length]]) === edgeKey(event.through));
      const carrier = snapshot.planes[event.carrier],
        face = binding.faces[at];
      if (
        at < 0 ||
        !carrier ||
        !('triple' in carrier) ||
        !face ||
        !native.some((f) => faceKey(f) === faceKey(face)) ||
        !carrier.triple.every((p) => face.includes(p)) ||
        chords.has(edgeKey(event.through))
      )
        return null;
      for (const point of event.through) {
        const placement = binding.placements.find((p) => p.point === point);
        if (
          !placement ||
          !placement.edge.every((p) => face.includes(p)) ||
          !facts.has(factKey({ kind: 'in-plane', point, plane: recipe.question.plane }))
        )
          return null;
        if (recipe.goalCorners.some((g) => g.point === point)) {
          const own = [...used.values()].find((a) => a.introduces.includes(point));
          if (own?.binding.kind !== 'construction.midpoint' || edgeKey([own.binding.a, own.binding.b]) !== edgeKey(placement.edge))
            return null;
        }
      }
      const target = binding.placements.find((p) => p.point === event.target);
      if (!target || edgeKey(target.edge) !== edgeKey(event.edge)) return null;
      chords.add(edgeKey(event.through));
      events.push({ event, application: boundary.id });
    }
    return events.length === binding.cycle.length
      ? immutable({
          snapshot: snapshot.id,
          method: proof.context.method,
          context: proof.context,
          plane: recipe.question.plane,
          cycle: recipe.cycle,
          boundaryApplication: boundary.id,
          events,
        })
      : null;
  }
  if (cap.family === 'native-section' && (recipe.goalCorners.length !== 0 || faceKey(recipe.cycle) !== faceKey(cap.cycle))) return null;
  if (cap.family === 'homothetic-section') {
    const expected = homotheticSectionCycle(cap, recipe.goalCorners);
    if (!expected || faceKey(expected) !== faceKey(recipe.cycle)) return null;
  }
  const boundaryPremises = new Set(boundary.premises.map((ref) => ref.fact));
  const events: { event: SectionTraceEvent; application: string }[] = [];
  const introduced = new Set<string>(),
    visitedChords = new Set<string>();
  const goals = new Set(recipe.goalCorners.map((p) => p.point));
  const given = new Set(
    Object.entries(snapshot.points)
      .filter(([, p]) => p.origin === 'given')
      .map(([id]) => id),
  );
  const predecessors = (app: Application): Set<string> => {
    const result = new Set<string>(),
      pending = [...app.premises];
    while (pending.length) {
      const id = pending.pop()!.app;
      if (result.has(id)) continue;
      result.add(id);
      pending.push(...used.get(id)!.premises);
    }
    return result;
  };
  for (const event of recipe.traceEvents) {
    if (!recipe.cycle.includes(event.target)) return null;
    const placement = binding.placements.find((p) => p.point === event.target);
    if (!placement || edgeKey(placement.edge) !== edgeKey(event.edge)) return null;
    const carrier = snapshot.planes[event.carrier];
    if (!carrier || !('triple' in carrier)) return null;
    const chord: LineRef = event.kind === 'parallel' ? [event.through, event.target] : event.through;
    const at = binding.cycle.findIndex((p, i) => edgeKey([p, binding.cycle[(i + 1) % binding.cycle.length]]) === edgeKey(chord));
    const face = at < 0 ? undefined : binding.faces[at];
    if (visitedChords.has(edgeKey(chord))) return null;
    if (
      (cap.family === 'cube-parallel-triangle' || cap.family === 'homothetic-section') &&
      (!face || new Set(carrier.triple).size !== 3 || !carrier.triple.every((p) => face.includes(p)))
    )
      return null;
    visitedChords.add(edgeKey(chord));
    const app = [...used.values()].find((app) => app.introduces.includes(event.target));
    if (app && !(cap.family === 'homothetic-section' && introduced.has(event.target) && event.kind === 'join')) {
      if (introduced.has(event.target)) return null;
      // Ordinary midpoint introductions remain explicit proof applications. They may
      // precede a trace event only through that event's actual premise ancestry.
      const available = new Set(given);
      for (const id of predecessors(app))
        for (const point of used.get(id)!.introduces) {
          if (goals.has(point) && !introduced.has(point)) return null;
          available.add(point);
        }
      const b = app.binding;
      if (event.kind === 'parallel') {
        if (
          b.kind !== 'construction.parallel-intersection' ||
          !available.has(event.through) ||
          b.point !== event.target ||
          b.through !== event.through ||
          b.plane !== event.carrier ||
          edgeKey(b.direction) !== edgeKey(event.along) ||
          edgeKey(b.carrier) !== edgeKey(event.edge)
        )
          return null;
      } else {
        if (
          b.kind !== 'construction.line-intersection' ||
          !event.through.every((p) => available.has(p)) ||
          b.point !== event.target ||
          b.plane !== event.carrier ||
          !(
            (edgeKey(b.first) === edgeKey(event.through) && edgeKey(b.second) === edgeKey(event.edge)) ||
            (edgeKey(b.second) === edgeKey(event.through) && edgeKey(b.first) === edgeKey(event.edge))
          )
        )
          return null;
      }
      if (!facts.has(factKey({ kind: 'in-plane', point: event.target, plane: recipe.question.plane }))) return null;
      introduced.add(event.target);
      events.push({ event, application: app.id });
    } else {
      // A closing face join reaches an already available point; it never creates a point.
      if (
        event.kind !== 'join' ||
        (!given.has(event.target) && !(cap.family === 'homothetic-section' && introduced.has(event.target))) ||
        !event.through.includes(event.target) ||
        !event.through.every((p) => given.has(p) || introduced.has(p)) ||
        !face ||
        !carrier.triple.every((p) => face.includes(p)) ||
        (cap.family === 'native-section' || cap.family === 'homothetic-section'
          ? new Set(carrier.triple).size !== 3 ||
            !event.through.every((point) => boundaryPremises.has(factKey({ kind: 'in-plane', point, plane: recipe.question.plane })))
          : !facts.has(factKey({ kind: 'line-in-plane', line: event.through, plane: recipe.question.plane })))
      )
        return null;
      events.push({ event, application: boundary.id });
    }
  }
  const expectedEvents = cap.family === 'pyramid-midpoint-diagonal' ? recipe.goalCorners.length : recipe.cycle.length;
  if (
    events.length !== expectedEvents ||
    introduced.size !== recipe.goalCorners.length ||
    recipe.goalCorners.some((p) => !introduced.has(p.point))
  )
    return null;
  return immutable({
    snapshot: snapshot.id,
    method: proof.context.method,
    context: proof.context,
    plane: recipe.question.plane,
    cycle: recipe.cycle,
    boundaryApplication: boundary.id,
    events,
  });
}
