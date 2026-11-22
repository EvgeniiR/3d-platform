import { tr } from '../i18n/messages';
/**
 * The scene's objects as the rows of the construction column's list, grouped by kind.
 *
 * The overview's Objects list, its “Figure elements” and the inspector's kind line read the
 * same rows, so the list and the inspector name an object alike.
 */

import { capitalize, displayName } from '../math/format';
import { sceneMarks } from '../model/markDefinition';
import { marksTruth } from '../model/marks';
import type { ResolvedBody } from '../model/bodies';
import type { ResolvedCircle } from '../model/circles';
import type { FigureFace } from '../model/figure';
import { describePolygon, polygonErrorText, resolvePolygons } from '../model/polygons';
import type { ResolvedPolyhedron } from '../model/polyhedra';
import { pyramidBaseNotice } from './pyramidActions';
import { polyhedronTitle, type PolyhedronTask } from './polyhedronConstructions';
import type { ResolvedSection } from '../model/sections';
import { faceName, pointName } from '../model/sceneNames';
import { canonicalEdgeKey } from '../model/sceneObjects';
import {
  bodyWord,
  describeBody,
  describeCircle,
  describeDefinition,
  describeMark,
  describeSection,
  markKindWord,
} from '../model/sceneWording';
import { SPACE_TARGET, type ResolvedScene, type Scene } from '../model/types';
import { bodyColor, cssColor, markColor, PALETTE, polyhedronColor, segmentColor } from '../scene/palette';
import { pointOffFace, unreachedLineWord } from './lineReach';
import { selectionKey, type SceneObjectSelection } from './selection';
import { edgeLine, lineNaming } from './segmentNames';

/** What kind of thing the object is: both the row's icon and the group's caption. */
type CatalogKind = 'point' | 'segment' | 'face' | 'circle' | 'polyhedron' | 'polygon' | 'section' | 'body' | 'mark';

/** Whether the user built it or it is a part of the figure itself. */
type CatalogOrigin = 'built' | 'figure';

interface CatalogRow {
  key: string;
  title: string;
  detail: string;
  error?: string | null;
  /** The error is a claim that stopped being true, not a broken object: a warning, not a failure. */
  warning?: boolean;
  /** Which of a group's icons the row wears when the group holds several kinds (the four marks). */
  variant?: string;
  color?: string;
  selection: SceneObjectSelection;
  testId?: string;
  titleTestId?: string;
  detailTestId?: string;
}

export interface CatalogGroup {
  id: string;
  title: string;
  origin: CatalogOrigin;
  kind: CatalogKind;
  rows: CatalogRow[];
}

/** What the list is built from: the scene and everything resolved from it. */
export interface CatalogInput {
  scene: Scene;
  resolved: ResolvedScene;
  circles: readonly ResolvedCircle[];
  polyhedra: readonly ResolvedPolyhedron[];
  sections: readonly ResolvedSection[];
  bodies: readonly ResolvedBody[];
  faces: readonly FigureFace[];
  edges: ReadonlySet<string>;
  /** The task, so a kind the task asks stays unsaid (D-059); without it the neutral name stands. */
  task?: PolyhedronTask;
}

/**
 * The scene's objects as rows, grouped by kind. The built groups (lines, circles, polyhedra,
 * sections, round bodies, auxiliary points) are the overview's Objects list; the figure's own
 * vertices, edges and faces are the groups of its “Figure elements” disclosure — there are
 * always dozens of them (a cube has 26 rows against three built ones).
 */
export function catalogGroups({ scene, resolved, circles, polyhedra, sections, bodies, faces, edges, task }: CatalogInput): CatalogGroup[] {
  const nameOf = (id: string) => pointName(scene, id);
  const errorOf = (id: string) => resolved.byId.get(id)?.error ?? null;

  const drawn: CatalogRow[] = scene.segments
    .filter((segment) => segment.kind === 'drawn')
    .map((segment) => {
      // Noun and letters from the one rule (`src/app/segmentNames.ts`): a segment drawn
      // from C to A stands here under the name the strip and the statement give it — AC —
      // while a vector drawn the same way stands under CA, where its arrow points.
      const { noun, name } = lineNaming(scene, segment);
      return {
        key: `segment:${segment.id}`,
        title: name,
        // What line this is and how it is styled — the mark by which two rows of the same name
        // are told apart. An arrow is named by its ends: the direction reads without the drawing.
        detail: [
          `${noun.built} ${noun.one}`,
          segment.arrow ? `${nameOf(segment.a)} → ${nameOf(segment.b)}` : null,
          segment.bold ? noun.bold : null,
        ]
          .filter((part): part is string => part !== null)
          .join(' · '),
        error: resolved.faceTraceErrors.get(segment.id),
        color: cssColor(segmentColor(segment.kind, segment.color)),
        selection: { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] } as const,
        testId: 'segment-row',
      };
    });

  const circleRows: CatalogRow[] = circles.map((circle) => ({
    key: `circle:${circle.id}`,
    title: describeCircle(scene, circle),
    detail: circle.faceIds ? tr('окружность грани') : tr('окружность'),
    error: circle.error,
    color: cssColor(segmentColor('drawn', circle.color)),
    selection: { kind: 'circle', id: circle.id },
    testId: 'circle-row',
    titleTestId: 'circle-def',
  }));

  const polyhedronRows: CatalogRow[] = polyhedra.flatMap((polyhedron) => {
    const stored = scene.polyhedra.find((candidate) => candidate.id === polyhedron.id);
    if (!stored) return [];
    const staleBase = polyhedron.pyramidBase === 'stale' ? pyramidBaseNotice(scene, stored, polyhedron) : null;
    return [
      {
        key: `polyhedron:${polyhedron.id}`,
        title: polyhedronTitle(scene, stored, task).label,
        // Poured water is a body the teacher did not span on chosen points, so it is not called one.
        detail:
          stored.color === 'water'
            ? tr('заполненная часть тела')
            : polyhedron.error === null
              ? tr('многогранник на точках · вершин: {{0}}, граней: {{1}}', [stored.refs.length, polyhedron.faces.length])
              : tr('многогранник на точках'),
        error: polyhedron.error ?? staleBase,
        warning: !polyhedron.error && staleBase !== null,
        color: cssColor(polyhedronColor(stored.color)),
        selection: { kind: 'polyhedron', id: polyhedron.id } as const,
        testId: 'polyhedron-row',
        titleTestId: 'polyhedron-def',
      },
    ];
  });

  const polygonRows: CatalogRow[] = resolvePolygons(scene, resolved).map((polygon) => ({
    key: `polygon:${polygon.id}`,
    title: capitalize(describePolygon(scene, polygon)),
    detail: tr('вершин: {{0}}', [polygon.refs.length]),
    error: polygon.error ? polygonErrorText(polygon.error) : null,
    color: cssColor(segmentColor('drawn', polygon.color)),
    selection: { kind: 'polygon', id: polygon.id },
    testId: 'polygon-row',
    titleTestId: 'polygon-def',
  }));

  // A plane in space is listed as a plane, never as a section (D-103).
  const spacePlane = (section: ResolvedSection): boolean =>
    scene.sections.some((item) => item.id === section.id && item.target === SPACE_TARGET);
  const planeRows: CatalogRow[] = sections.filter(spacePlane).map((section) => ({
    key: `section:${section.id}`,
    title: describeSection(scene, section),
    detail: tr('плоскость в пространстве'),
    error: section.error,
    color: cssColor(segmentColor('drawn', section.color)),
    selection: { kind: 'section', id: section.id },
    testId: 'plane-row',
    titleTestId: 'plane-def',
  }));
  const sectionRows: CatalogRow[] = sections
    .filter((section) => !spacePlane(section))
    .map((section) => ({
      key: `section:${section.id}`,
      title: describeSection(scene, section),
      // A plane that only touches the figure says so in place of the usual detail — «плоскость
      // касается многогранника в вершине A» is the answer to «почему ничего не нарисовалось»,
      // and it is an answer, not an error. A section that cannot be built at all keeps its
      // row and says why.
      detail: section.contact?.text ?? tr('сечение плоскостью'),
      error: section.error,
      color: cssColor(segmentColor('drawn', section.color)),
      selection: { kind: 'section', id: section.id },
      testId: 'section-row',
      titleTestId: 'section-def',
    }));

  const bodyRows: CatalogRow[] = bodies.map((body) => {
    const sceneBody = scene.bodies.find((candidate) => candidate.id === body.id);
    return {
      key: `body:${body.id}`,
      title: sceneBody ? describeBody(scene, sceneBody) : bodyWord(body.kind),
      detail: tr('круглое тело'),
      error: body.error,
      color: cssColor(bodyColor(body.color)),
      selection: { kind: 'body', id: body.id },
      testId: 'body-row',
      titleTestId: 'body-def',
    };
  });

  // A mark stays in the list whatever the figure does to it. One an edit made false is not on the drawing, and its row
  // says why in the words of the exact model — the answer to «where did the tick go» (`marksTruth`).
  const truth = marksTruth(scene, resolved);
  const markRows: CatalogRow[] = sceneMarks(scene).map((mark) => {
    const verdict = truth.get(mark.id);
    return {
      key: `mark:${mark.id}`,
      title: capitalize(describeMark(scene, mark)),
      detail: markKindWord(mark),
      error: verdict && verdict.state !== 'true' ? tr('не нарисована: {{0}}', [verdict.reason]) : null,
      warning: true,
      variant: mark.kind,
      color: cssColor(markColor(mark.color)),
      selection: { kind: 'mark', id: mark.id },
      testId: 'mark-row',
      titleTestId: 'mark-def',
    };
  });

  const auxRows: CatalogRow[] = scene.points
    .filter((point) => point.role === 'aux')
    .map((point) => ({
      key: `point:${point.id}`,
      title: displayName(point.name),
      detail: describeDefinition(scene, edges, point.def, point.id),
      // One word for what the drawing does not show: the point stands beyond the ends of
      // a line that does not reach it. The word is the line's own — «вне отрезка», «вне
      // ребра» — so that the row and the object's heading call one line by one name.
      error: errorOf(point.id) ?? (pointOffFace(point.def, resolved) ? tr('вне грани') : unreachedLineWord(scene, edges, resolved, point)),
      color: cssColor(PALETTE.aux),
      selection: { kind: 'point', id: point.id },
      testId: 'point-row',
      detailTestId: 'point-def',
    }));

  const vertexRows: CatalogRow[] = scene.points
    .filter((point) => point.role === 'vertex')
    .map((point) => ({
      key: `vertex:${point.id}`,
      title: displayName(point.name),
      detail: tr('вершина многогранника'),
      error: errorOf(point.id),
      selection: { kind: 'point', id: point.id },
    }));

  const edgePairs = new Map<string, [string, string]>();
  for (const face of faces) {
    for (let index = 0; index < face.ids.length; index += 1) {
      const a = face.ids[index];
      const b = face.ids[(index + 1) % face.ids.length];
      edgePairs.set(canonicalEdgeKey(a, b), [a, b]);
    }
  }
  const edgeRows: CatalogRow[] = [...edgePairs].map(([key, pointIds]) => {
    const style = scene.edgeStyles.find((candidate) => candidate.key === key);
    // The same one rule a drawn line's row asks: an edge continued past its vertices
    // stands here as «прямая» and one with an arrow as «вектор», because that is what
    // the heading the row opens calls it.
    const { noun, name } = lineNaming(scene, edgeLine(pointIds, style));
    return {
      key: `edge:${key}`,
      // The pair came out of a face traversal, and a traversal runs whichever way the
      // face winds — the list used to show DA and B₁B where the heading it opens said
      // “Edge AD”. The row is a row about the edge itself, so it takes the edge's name.
      title: name,
      detail: [noun.one, style?.bold ? noun.bold : null].filter((part) => part !== null).join(' · '),
      color: style ? cssColor(segmentColor('edge', style.color)) : undefined,
      selection: { kind: 'edge', key, pointIds },
    };
  });

  const faceRows: CatalogRow[] = faces.map((face) => ({
    key: `face:${face.ids.join('|')}`,
    title: faceName(scene, face.ids),
    detail: tr('грань, вершин: {{0}}', [face.ids.length]),
    selection: { kind: 'face', ids: [...face.ids] },
  }));

  return [
    { id: 'drawn', title: tr('Линии'), origin: 'built', kind: 'segment', rows: drawn },
    { id: 'circles', title: tr('Окружности'), origin: 'built', kind: 'circle', rows: circleRows },
    { id: 'polyhedra', title: tr('Многогранники'), origin: 'built', kind: 'polyhedron', rows: polyhedronRows },
    { id: 'polygons', title: tr('Многоугольники'), origin: 'built', kind: 'polygon', rows: polygonRows },
    { id: 'sections', title: tr('Сечения'), origin: 'built', kind: 'section', rows: sectionRows },
    { id: 'planes', title: tr('Плоскости'), origin: 'built', kind: 'section', rows: planeRows },
    { id: 'bodies', title: tr('Круглые тела'), origin: 'built', kind: 'body', rows: bodyRows },
    { id: 'marks', title: tr('Отметки на чертеже'), origin: 'built', kind: 'mark', rows: markRows },
    { id: 'aux', title: tr('Дополнительные точки'), origin: 'built', kind: 'point', rows: auxRows },
    { id: 'vertices', title: tr('Вершины'), origin: 'figure', kind: 'point', rows: vertexRows },
    { id: 'edges', title: tr('Рёбра'), origin: 'figure', kind: 'segment', rows: edgeRows },
    { id: 'faces', title: tr('Грани'), origin: 'figure', kind: 'face', rows: faceRows },
  ];
}

/**
 * The line under an object's name in its inspector: what kind of thing it is. It is the very
 * detail the object's row of the overview list carries, so the list and the inspector name the
 * object alike; a point's and a section's rows say more than a kind (a definition, a contact), and
 * their inspectors state that elsewhere, so they get the plain word.
 */
export function selectionKindLine(
  groups: readonly CatalogGroup[],
  role: 'vertex' | 'aux' | undefined,
  selection: SceneObjectSelection,
): string | null {
  if (selection.kind === 'polyhedron-face') return tr('грань многогранника');
  if (selection.kind === 'point') return role === 'aux' ? tr('дополнительная точка') : tr('вершина многогранника');
  const key = selectionKey(selection);
  if (selection.kind === 'section') {
    const plane = groups.find((group) => group.id === 'planes')?.rows.some((row) => selectionKey(row.selection) === key);
    return plane ? tr('плоскость в пространстве') : tr('сечение плоскостью');
  }
  for (const group of groups) {
    const row = group.rows.find((candidate) => selectionKey(candidate.selection) === key);
    if (row) return row.detail;
  }
  return null;
}
