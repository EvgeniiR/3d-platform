import { tr } from '../i18n/messages';
import { crossPlane } from '../geometry/cross';
import { crossSection } from '../geometry/section';
import { plainName } from '../math/format';
import { type V3, vCross, vEq, vIsZero, vSub } from '../math/vec3';
import { parallelFaceIndices, parallelFacesReason, readFigure } from './figureParallels';
import { namedPlane, planeLabel, sectionInNamedOrder } from './planeNames';
import { labelPolygon, nameLabel, type PolygonLabel } from './helpers';
import { routeLabels } from './routes';
import { auxiliaryCarrierMembership, traceAuxiliaryCarriers } from './traceAuxiliaryCarriers';
import { standardSections } from './standardSections';
import { planeOfSlot } from './givenPlane';
import { type Cue, type Pt, type SolutionStep, type SolveInput } from './types';
import {
  CHOOSE_COORDINATE,
  Face,
  FaceEdge,
  Introduced,
  MISMATCH_TEXT,
  Membership,
  NAME_ORDER,
  Premise,
  Segment,
  Side,
  TraceContext,
  TraceRoute,
  Work,
  chooseOtherMethods,
  mismatchFor,
} from './traceTypes';
import { chainSides, figureLabel, inPlane, joinNames, membership, pointKey, readFaces, withinSegment } from './traceFaces';
import { membershipLine } from './traceSentences';
import { inAlpha, segmentName } from './traceDirections';

/**
 * The setup of the trace method for one task: the letters of the section, the cutting plane's premises,
 * the points the task gives and the faces they lie in, the sides of the section and the figure's
 * parallels. A plane that is a face plane is argued here, in one step, without a walk.
 */

/** Auxiliary trace points: one family, its base letter chosen so that the family starts at the bare letter. */
const AUX_FAMILIES = ['X', 'Y', 'Z', 'T', 'L', 'W'];

export function traceContext(
  input: SolveInput,
  names: readonly { at: V3; name: string }[],
  target: readonly V3[] | null,
  auxiliaryCarrierLimit?: number,
): { stop: Work } | { ctx: TraceContext } {
  const ctx = { names, target, input } as TraceContext;
  const faces = input.faces ?? [];
  if (faces.length === 0) {
    return {
      stop: {
        ok: false,
        error: input.surfaceError ?? tr('Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин'),
      },
    };
  }
  const fieldOrError = planeOfSlot(input, 'plane');
  if (typeof fieldOrError === 'string') return { stop: { ok: false, error: fieldOrError } };
  const field = fieldOrError;
  ctx.field = field;
  const given = field.through;
  const alpha = field.plane;
  ctx.alpha = alpha;
  const byParallel = field.form !== 'points';
  ctx.byParallel = byParallel;
  const chooseOther = byParallel ? CHOOSE_COORDINATE : chooseOtherMethods();
  ctx.chooseOther = chooseOther;
  const mismatch = byParallel ? `${MISMATCH_TEXT} ${CHOOSE_COORDINATE}` : mismatchFor();
  ctx.mismatch = mismatch;
  const cut = crossSection(faces, alpha);
  if (!cut.ok) return { stop: { ok: false, error: cut.error } };
  if (cut.section.kind !== 'polygon') {
    return {
      stop: {
        ok: false,
        error: tr(
          'Плоскость касается многогранника {{0}}: невырожденного многоугольника нет. Для объяснения этого случая выберите координатно-векторный метод.',
          [cut.section.kind === 'point' ? tr('в точке') : tr('по ребру')],
        ),
      },
    };
  }
  const readOutcome = readFaces(input, faces, chooseOther);
  if (!readOutcome.ok) return { stop: readOutcome };
  const read = readOutcome;
  ctx.read = read;
  const polygon = sectionInNamedOrder(cut.section.polygon, input.planeNames);
  ctx.polygon = polygon;

  // ─── letters ───
  const known: Pt[] = [...(input.allPoints ?? [])];
  ctx.known = known;
  for (const point of given) if (!known.some((p) => p.id === point.id)) known.push(point);
  const reserved = new Set([...known.map((point) => point.name), ...names.map((entry) => entry.name)].map(plainName));
  ctx.reserved = reserved;
  const sectionLabels = labelPolygon(
    polygon,
    (at) => known.find((point) => vEq(point.position, at))?.name ?? names.find((entry) => vEq(entry.at, at))?.name ?? null,
    reserved,
  );
  ctx.sectionLabels = sectionLabels;
  const labelAt = new Map(polygon.map((at, index) => [pointKey(at), sectionLabels[index]]));
  ctx.labelAt = labelAt;
  const figureName = figureLabel(faces, known);
  ctx.figureName = figureName;
  for (const label of sectionLabels) reserved.add(plainName(label.display));
  const family = AUX_FAMILIES.find((letter) => !reserved.has(letter)) ?? AUX_FAMILIES[0];
  ctx.family = family;
  // A plane given by parallelism is written as the field writes it, «(K, L ∥ SC)», brackets included.
  const alphaTex = byParallel ? field.name.tex : `(${field.name.tex})`;
  ctx.alphaTex = alphaTex;
  const alphaDisplay = field.name.display;
  ctx.alphaDisplay = alphaDisplay;
  const premises: Premise[] = field.lines.map(([p, q]) => ({
    from: p.position,
    to: q.position,
    name: joinNames([nameLabel(p.name), nameLabel(q.name)]),
  }));
  ctx.premises = premises;
  if (field.parallelTo) {
    // Consecutive points of β: the sides of its triangle, or the edges of a face given as its cycle.
    const refs = field.parallelTo;
    const plane = joinNames(refs.map((point) => nameLabel(point.name)));
    for (const [index, p] of refs.entries()) {
      const q = refs[(index + 1) % refs.length];
      // Named as the figure names its segments, so that a line of β which is an edge reads as that edge.
      const [first, second] = NAME_ORDER.compare(plainName(p.name), plainName(q.name)) <= 0 ? [p, q] : [q, p];
      if (!vEq(p.position, q.position))
        premises.push({ from: p.position, to: q.position, name: joinNames([nameLabel(first.name), nameLabel(second.name)]), plane });
    }
  }

  // ─── the given points and where they are known to lie ───
  const introduced = new Map<string, Introduced>();
  ctx.introduced = introduced;
  const vertexKeys = new Set(faces.flat().map(pointKey));
  ctx.vertexKeys = vertexKeys;
  const givenIntro: Introduced[] = given.map((point) => {
    const memberships = new Map<number, Membership>();
    for (const face of read.faces) {
      const where = membership(face, point.position);
      if (where) memberships.set(face.index, where);
    }
    const intro: Introduced = {
      at: point.position,
      key: pointKey(point.position),
      label: nameLabel(point.name),
      vertex: vertexKeys.has(pointKey(point.position)),
      given: { point, memberships },
    };
    introduced.set(intro.key, intro);
    return intro;
  });
  ctx.givenIntro = givenIntro;

  // ─── the plane through a face: the section is that face ───
  // A plane given by parallelism that is a face plane is argued once the figure's parallel faces are read.
  let coincident: Face | null = null;
  if (cut.section.coincidesWithFace) {
    const face = read.faces.find(
      (candidate) =>
        candidate.vertices.every((v) => polygon.some((p) => vEq(p, v))) && polygon.every((p) => candidate.vertices.some((v) => vEq(p, v))),
    );
    if (!face) return { stop: { ok: false, error: mismatch } };
    coincident = face;
  }
  if (coincident && !byParallel) {
    const face = coincident;
    const outside = givenIntro.find((intro) => !intro.given!.memberships.has(face.index));
    if (outside) {
      return {
        stop: {
          ok: false,
          error: tr(
            'Плоскость совпадает с плоскостью грани {{0}}, но точка {{1}} не лежит ни на этой грани, ни на прямой её ребра, поэтому метод следов не может обосновать это совпадение. Выберите координатно-векторный метод.',
            [face.name.display, outside.label.display],
          ),
        },
      };
    }
    const step: SolutionStep = {
      id: 'traces-face',
      title: tr('Плоскость совпадает с плоскостью грани {{0}}', [face.name.display]),
      lines: [
        `\\alpha=${alphaTex}`,
        ...givenIntro.map((intro) => membershipLine(intro, face)),
        figureName ? `\\alpha=(${face.name.tex}),\\qquad ${cutLine(ctx, face.name.tex)}` : `\\alpha=(${face.name.tex})`,
      ],
      note: tr(
        'Три точки секущей плоскости лежат в плоскости грани {{0}}, а через три точки, не лежащие на одной прямой, проходит единственная плоскость — значит, α совпадает с плоскостью этой грани. Выпуклый многогранник лежит по одну сторону от плоскости грани, поэтому сечение — сама грань {{1}}.',
        [face.name.display, face.name.display],
      ),
      cues: [
        { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
        ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: sectionLabels[index].display, color: 'result' })),
      ],
    };
    return { stop: coincidence(ctx, step) };
  }

  // ─── where α meets the line of every edge ───
  const edgePoints = new Map<string, V3 | null>();
  ctx.edgePoints = edgePoints;
  ctx.inexpressible = false;
  for (const face of read.faces) {
    for (const edge of face.edges) {
      if (edgePoints.has(edge.key)) continue;
      const hit = crossPlane(edge.from, vSub(edge.to, edge.from), alpha);
      if (hit.ok) edgePoints.set(edge.key, hit.at);
      else {
        if (hit.why === 'inexpressible') ctx.inexpressible = true;
        edgePoints.set(edge.key, null);
      }
    }
  }
  const sideOf = new Map<number, [V3, V3]>();
  ctx.sideOf = sideOf;
  const sides: Side[] = [];
  for (const face of read.faces) {
    const inside: V3[] = [];
    for (const edge of face.edges) {
      const at = edgePoints.get(edge.key);
      if (at && withinSegment(edge, at) && !inside.some((p) => vEq(p, at))) inside.push(at);
    }
    if (inside.length !== 2) continue;
    sideOf.set(face.index, [inside[0], inside[1]]);
    const twin = sides.find(
      (side) => (vEq(side.a, inside[0]) && vEq(side.b, inside[1])) || (vEq(side.a, inside[1]) && vEq(side.b, inside[0])),
    );
    if (twin) twin.faces.push(face.index);
    else sides.push({ a: inside[0], b: inside[1], faces: [face.index] });
  }

  // ─── the parallels the figure states by its definition ───
  const figure = readFigure(input.scene, faces);
  ctx.figure = figure;
  const parallelFaces = new Map<number, { other: Face; reason: string }[]>();
  ctx.parallelFaces = parallelFaces;
  if (figure) {
    const faceAt = (indices: readonly number[]) =>
      read.faces.find(
        (face) =>
          face.vertices.length === indices.length && indices.every((index) => face.vertices.some((v) => vEq(v, figure.vertices[index]))),
      );
    for (const [one, two] of parallelFaceIndices(figure.templateId, figure.vertices.length, true)) {
      const first = faceAt(one);
      const second = faceAt(two);
      if (!first || !second) continue;
      const reason = parallelFacesReason(figure, one);
      parallelFaces.set(first.index, [...(parallelFaces.get(first.index) ?? []), { other: second, reason }]);
      parallelFaces.set(second.index, [...(parallelFaces.get(second.index) ?? []), { other: first, reason }]);
    }
  }
  if (coincident) {
    const face = coincident;
    // Through a point there is one plane parallel to a given one: when β lies in the plane of
    // a face the figure makes parallel to the face through M, α is that face's plane. Any
    // other coincidence would be a theorem about the premises, not a trace to draw.
    const point = givenIntro[0];
    const beta = field.parallelTo;
    const across =
      beta && givenIntro.length === 1 && point.given!.memberships.has(face.index)
        ? (parallelFaces.get(face.index) ?? []).find(({ other }) => beta.every((ref) => inPlane(other, ref.position)))
        : undefined;
    if (!across) {
      return {
        stop: {
          ok: false,
          error: tr('Секущая плоскость совпадает с плоскостью грани {{0}}: сечение — сама эта грань, следов у него нет. {{1}}', [
            face.name.display,
            CHOOSE_COORDINATE,
          ]),
        },
      };
    }
    const betaName = joinNames(beta!.map((ref) => nameLabel(ref.name)));
    const step: SolutionStep = {
      id: 'traces-face',
      title: tr('Плоскость совпадает с плоскостью грани {{0}}', [face.name.display]),
      lines: [
        `\\alpha=${alphaTex}`,
        membershipLine(point, face),
        `(${betaName.tex})=(${across.other.name.tex})\\parallel(${face.name.tex})`,
        figureName ? `\\alpha=(${face.name.tex}),\\qquad ${cutLine(ctx, face.name.tex)}` : `\\alpha=(${face.name.tex})`,
      ],
      note: tr(
        'Плоскость ({{0}}) — это плоскость грани {{1}}, а она параллельна грани {{2}} ({{3}}), плоскость которой проходит через {{4}}. Через точку проходит единственная плоскость, параллельная данной, поэтому α — плоскость грани {{5}}, и сечение — сама эта грань.',
        [betaName.display, across.other.name.display, face.name.display, across.reason, point.label.display, face.name.display],
      ),
      cues: [
        { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
        { kind: 'polygon', points: across.other.vertices, color: 'aux' },
        ...polygon.map((at, index): Cue => ({ kind: 'point', at, label: sectionLabels[index].display, color: 'result' })),
      ],
    };
    return { stop: coincidence(ctx, step) };
  }
  const alphaChords: { chord: Segment; owners: Face[] }[] = [];
  ctx.alphaChords = alphaChords;
  for (const face of read.faces) {
    const corners = face.vertices.filter((p) => inAlpha(ctx, p));
    for (let i = 0; i < corners.length; i += 1) {
      for (let j = i + 1; j < corners.length; j += 1) {
        const existing = alphaChords.find(
          ({ chord }) =>
            (vEq(chord.from, corners[i]) && vEq(chord.to, corners[j])) || (vEq(chord.from, corners[j]) && vEq(chord.to, corners[i])),
        );
        if (existing) existing.owners.push(face);
        else
          alphaChords.push({ chord: { from: corners[i], to: corners[j], name: segmentName(ctx, corners[i], corners[j]) }, owners: [face] });
      }
    }
  }

  // Template sections accelerate the general incidence carriers. A parallel plane or a
  // side already contained in alpha supplies no additional trace incidence.
  const sections: Face[] = [];
  const alphaSections: Face[] = [];
  ctx.sections = sections;
  ctx.alphaSections = alphaSections;
  const figureCorners = figure ? figure.vertices.map((at) => known.find((point) => vEq(point.position, at))) : [];
  if (figure && figureCorners.every((point) => point !== undefined)) {
    const cornerPts = figureCorners as Pt[];
    const edgeByKey = new Map<string, FaceEdge>();
    for (const face of read.faces) for (const edge of face.edges) if (!edgeByKey.has(edge.key)) edgeByKey.set(edge.key, edge);
    for (const section of standardSections(figure, faces, (index) => nameLabel(cornerPts[index].name))) {
      const parallelPlane = vIsZero(vCross(section.plane.normal, alpha.normal));
      const edges = section.sides.map(({ from, to }): FaceEdge => {
        const [p, q] = [figure.vertices[from], figure.vertices[to]];
        const key = [pointKey(p), pointKey(q)].sort().join('#');
        const edge = edgeByKey.get(key);
        if (edge) return { ...edge, other: -1 };
        const [first, second] =
          NAME_ORDER.compare(plainName(cornerPts[from].name), plainName(cornerPts[to].name)) <= 0
            ? [cornerPts[from], cornerPts[to]]
            : [cornerPts[to], cornerPts[from]];
        return {
          key,
          from: p,
          to: q,
          name: joinNames([nameLabel(first.name), nameLabel(second.name)]),
          fromName: nameLabel(cornerPts[from].name),
          toName: nameLabel(cornerPts[to].name),
          other: -1,
          diagonal: true,
        };
      });
      const refs = namedPlane(section.vertices, input.planeNames) ?? section.indices.map((index) => cornerPts[index]);
      const name = planeLabel(section.vertices, input) ?? section.name;
      // A section through two parallel edges is a parallelogram by its definition; a pyramid's
      // holds a diagonal of the base.
      const pair = edges
        .filter((edge) => !edge.diagonal)
        .sort((p, q) => NAME_ORDER.compare(plainName(p.name.display), plainName(q.name.display)));
      const parallelogram = edges.length === 4 && pair.length === 2 ? pair : null;
      const diagonal = edges.find((edge) => edge.diagonal);
      const fact = parallelogram
        ? `${parallelogram[0].name.tex}\\parallel ${parallelogram[1].name.tex},\\ ${parallelogram[0].name.tex}=${parallelogram[1].name.tex}`
        : `${diagonal?.name.tex ?? ''}\\subset(${name.tex})`;
      const built = (index: number): Face => ({
        index,
        vertices: section.vertices,
        plane: section.plane,
        edges,
        name,
        refs,
        section: {
          reason: section.reason,
          fact,
          ...(parallelogram
            ? {
                parallelogram: tr('{{0}} ∥ {{1}} и {{2}} = {{3}}', [
                  parallelogram[0].name.display,
                  parallelogram[1].name.display,
                  parallelogram[0].name.display,
                  parallelogram[1].name.display,
                ]),
              }
            : {}),
        },
      });
      // The section that is α itself is no carrier of a trace, but it is the reason a trace lands on a vertex.
      if (parallelogram && edges.every((edge) => inAlpha(ctx, edge.from) && inAlpha(ctx, edge.to))) alphaSections.push(built(-1));
      // A section parallel to α, or holding a line of α among its sides, has no trace to add.
      if (parallelPlane || edges.some((edge) => inAlpha(ctx, edge.from) && inAlpha(ctx, edge.to))) continue;
      for (const edge of edges) {
        if (edgePoints.has(edge.key)) continue;
        const hit = crossPlane(edge.from, vSub(edge.to, edge.from), alpha);
        edgePoints.set(edge.key, hit.ok ? hit.at : null);
      }
      sections.push(built(read.faces.length + sections.length));
    }
  }
  const generated = traceAuxiliaryCarriers(input, ctx, auxiliaryCarrierLimit);
  ctx.carrierGeneration = generated.generation;
  for (const carrier of generated.carriers) {
    for (const edge of carrier.edges) {
      if (edgePoints.has(edge.key)) continue;
      const hit = crossPlane(edge.from, vSub(edge.to, edge.from), alpha);
      edgePoints.set(edge.key, hit.ok ? hit.at : null);
    }
    sections.push(carrier);
  }
  // A given point stands in a section as a corner or on the line of a side, never inside it:
  // inside, only coordinates would say it lies there.
  for (const intro of givenIntro) {
    for (const section of sections) {
      const where = section.section?.auxiliary ? auxiliaryCarrierMembership(input, section, intro) : membership(section, intro.at);
      if (where && where.kind !== 'face') intro.given!.memberships.set(section.index, where);
    }
  }

  const chained = chainSides(sides);
  ctx.chained = chained;
  ctx.faceRounds = null;
  return { ctx };
}

/** «α ∩ ABCDA₁B₁C₁D₁ = …», or just « = …» when the figure is too long to write out. */
export function cutLine(ctx: TraceContext, result: string) {
  return ctx.figureName ? `\\alpha\\cap ${ctx.figureName.tex}=${result}` : result;
}

/** A fresh supply of auxiliary letters, one per walk: each tried walk names its points from the start. */
export function auxLetters(ctx: TraceContext): () => PolygonLabel {
  const taken = new Set(ctx.reserved);
  let auxIndex = 0;
  return () => {
    let name = ctx.family;
    while (taken.has(plainName(name))) name = `${ctx.family}${++auxIndex}`;
    taken.add(plainName(name));
    return nameLabel(name);
  };
}

/** The one-step argument of a plane through a face: one route, by that face. */
function coincidence(ctx: TraceContext, step: SolutionStep): Work {
  const route: TraceRoute = {
    code: { kind: 'traces', sections: [] },
    label: routeLabels.tracesFaces(),
    shape: ['trace'],
    steps: [step],
    built: [],
    known: [],
  };
  return {
    ok: true,
    full: {
      ok: true,
      steps: [step],
      polygon: ctx.polygon,
      labels: ctx.sectionLabels,
      built: [],
      known: [],
      code: route.code,
      shape: route.shape,
      routes: [route],
    },
  };
}
