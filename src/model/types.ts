import type { V3 } from '../math/vec3';
import type { SegmentColor } from '../scene/palette';
import type { PlaneForm } from './planeRef';

/** Способ задания точки. Всё, кроме 'coords', вычисляется из других точек. */
export type PointDef =
  | { kind: 'coords'; x: string; y: string; z: string }
  /** Середина отрезка AB. */
  | { kind: 'midpoint'; a: string; b: string }
  /** Точка, делящая AB в отношении m : n, считая от A. */
  | { kind: 'ratio'; a: string; b: string; m: string; n: string }
  /** A centre whose mathematical meaning is verified from the referenced vertices. */
  | {
      kind: 'polyhedron-center';
      refs: string[];
      definition: 'center-of-symmetry' | 'regular-tetrahedron-center';
    }
  /** Однозначно определённый центр настоящей грани многогранника. */
  | {
      kind: 'face-center';
      /** Вершины настоящей грани в порядке обхода. */
      refs: string[];
      definition: 'triangle-medians' | 'parallelogram-diagonals' | 'regular-polygon-symmetry';
    }
  /**
   * Centre of the circle inscribed in a face, or of the one through its vertices.
   *
   * Kept apart from 'face-center' on purpose: that one names a single point in three
   * ways, while these are two other points — for a scalene triangle all three stand
   * apart, and it is these two that answer «основание высоты конуса».
   */
  | { kind: 'face-incenter'; refs: string[] }
  | { kind: 'face-circumcenter'; refs: string[] }
  /** Both circle-centre properties must remain true after every geometry edit. */
  | { kind: 'face-common-circle-center'; refs: string[] }
  /**
   * Точка на грани: P = A + u·(B−A) + v·(D−A), где A, B и D — первая, вторая
   * и последняя вершины грани, то есть два ребра, выходящие из одного угла.
   * `refs` — все вершины грани по кругу, как в гранях, найденных оболочкой.
   */
  | { kind: 'on-face'; refs: string[]; u: string; v: string }
  /** An exact relative point on an authored face circle. */
  | { kind: 'on-circle'; circleId: string; chart: 'positive' | 'negative'; u: string }
  /**
   * Точка на прямой AB: P = A + t·(B−A). В отличие от 'ratio' коэффициент любой,
   * в том числе больше единицы и отрицательный, — так задаётся точка на продолжении.
   */
  | { kind: 'on-line'; a: string; b: string; t: string }
  /** Exact rational chart coordinates on a round solid's surface. */
  | {
      kind: 'on-body';
      bodyId: string;
      surface: 'base' | 'top' | 'side' | 'sphere';
      chart?: 'positive' | 'negative';
      u: string;
      v: string;
      t?: string;
    }
  /** An exact line-circle intersection, ordered along the directed line A → B. */
  | { kind: 'cross-circle'; circleId: string; a: string; b: string; branch: 'first' | 'second' }
  /** Точка пересечения прямых AB и CD. */
  | { kind: 'cross-lines'; a: string; b: string; along?: undefined; c: string; d: string }
  /** The same, the first line being «through A, parallel to the line `along[0]along[1]`». */
  | { kind: 'cross-lines'; a: string; b?: undefined; along: [string, string]; c: string; d: string }
  /**
   * Основание перпендикуляра из точки на плоскость грани — её проекция.
   * Считается точно: частное на скалярный квадрат нормали остаётся в наших радикалах.
   * Этим же определением задаётся точка касания вписанного шара с гранью.
   *
   * The plane is `refs` read with `form`, as every plane of a record is (D-097,
   * `PlaneRef`); without a form it is the plane through the first three refs.
   */
  | { kind: 'foot-plane'; point: string; refs: string[]; form?: PlaneForm }
  /** Основание перпендикуляра из точки на прямую AB — её проекция на прямую. */
  | { kind: 'foot-line'; point: string; a: string; b: string }
  /** Точка, симметричная данной относительно точки: диаметрально противоположная. */
  | { kind: 'reflect-point'; point: string; center: string }
  /** Точка, симметричная данной относительно плоскости грани; плоскость — как у `foot-plane`. */
  | { kind: 'reflect-plane'; point: string; refs: string[]; form?: PlaneForm }
  /**
   * Точка окружности основания круглого тела под заданным углом.
   *
   * Угол отсчитывается от того же нулевого направления, что и карта поверхности тела,
   * поэтому 0° — ровно та точка, которую ставит кнопка «точка на окружности основания».
   * Точен для углов, кратных 15°: у остальных косинус не записывается радикалами.
   */
  | { kind: 'rim-angle'; bodyId: string; cap: 'base' | 'top'; angle: string }
  /**
   * A sphere point at a named latitude and longitude.
   *
   * Latitude starts at the horizontal great circle through the centre; longitude starts
   * at the task coordinate frame's Ox axis (D-083). A surface chart can locate the same
   * point but cannot assert “latitude 45°”. Because a point name is an assertion (D-013),
   * this is a distinct definition rather than an alias (D-039). Multiples of 15° resolve
   * exactly in the supported radical field.
   */
  | { kind: 'sphere-angle'; bodyId: string; latitude: string; longitude: string }
  /**
   * A cylinder or cone lateral point: angle around the axis and height share.
   *
   * The angle uses the same zero direction as `rim-angle`, so equal angles lie on one
   * generatrix. The height share starts at the base and divides that generatrix in the
   * ratio `t : (1-t)`.
   */
  | { kind: 'side-angle'; bodyId: string; angle: string; t: string }
  /**
   * Точка пересечения прямой AB с плоскостью грани (первые три вершины задают плоскость),
   * or with any plane a record can write: `refs` read with `form` (D-097, `PlaneRef`), so a
   * corner of a section given by parallelism is written against that very construction.
   *
   * `shift` moves that plane parallel to itself, the way a section's «Параллельный перенос»
   * moves its own (`SceneSection.shift`): the same rational share of the polyhedron's extent
   * across the plane, so a corner built on a moved section is written against the very
   * plane the section draws. Absent means the plane through the three points itself.
   */
  | { kind: 'cross-plane'; a: string; b: string; along?: undefined; refs: string[]; form?: PlaneForm; shift?: string }
  /** The same, the line being «through A, parallel to the line `along[0]along[1]`»: a projection along it. */
  | { kind: 'cross-plane'; a: string; b?: undefined; along: [string, string]; refs: string[]; form?: PlaneForm; shift?: string };

export interface ScenePoint {
  id: string;
  name: string;
  /** 'vertex' — вершина многогранника, 'aux' — вспомогательная точка (середина ребра и т. п.). */
  role: 'vertex' | 'aux';
  def: PointDef;
  /** Точка появилась как конец построения и удаляется, когда больше ничему не нужна. */
  origin?: 'segment';
  /**
   * Taken off every drawing while it stays in the document (D-055).
   *
   * Only a construction carries this field. A vertex of the polyhedron never does: the
   * figure *is* its vertices, so a hidden one would describe a different body.
   */
  hidden?: true;
}

/**
 * Отрезок: ребро самого многогранника либо построенный отрезок между вершинами.
 *
 * Оформление — стрелка, цвет, жирность — необязательное: без него отрезок выглядит
 * ровно как раньше, поэтому прежние сохранённые задачи и ссылки читаются без изменений.
 */
export interface Segment {
  id: string;
  a: string;
  b: string;
  kind: 'edge' | 'drawn';
  /** Продолжать ли прямую за концы: пунктиром, и по нему можно ставить точки. */
  extend?: boolean;
  /** Стрелка у конца b — отрезок становится вектором. */
  arrow?: boolean;
  /** Имя цвета из `SEGMENT_COLORS`; без него — цвет своего вида. */
  color?: SegmentColor;
  /** Жирная линия. */
  bold?: boolean;
  /** Убран с чертежей, но остался в документе (D-055). Только у `kind: 'drawn'`. */
  hidden?: true;
}

/**
 * A circle drawn on a face of the figure.
 *
 * Like every construction in the scene it is stored by what it means, not by where it
 * ended up: the vertices of its face and which of the two circles it is. Resizing the
 * figure moves the circle with it instead of leaving a ring of stale numbers behind.
 */
export interface SceneCircle {
  id: string;
  kind: 'face-incircle' | 'face-circumcircle';
  /** Вершины грани по обходу — как в `on-face` и в гранях, найденных оболочкой. */
  refs: string[];
  /** Имя цвета из `SEGMENT_COLORS`; без него — свой цвет построения. */
  color?: SegmentColor;
  bold?: boolean;
  /** Убрана с чертежей, но осталась в документе (D-055). */
  hidden?: true;
}

/**
 * A convex polyhedron spanned by chosen points of the scene: stored as those points, its
 * faces derived (D-030). It is drawn and measured, never cut, unfolded or pointed on
 * (D-001), so it is not a second figure.
 */
export interface ScenePolyhedron {
  /** Derived from the definition: `polyhedron-` + the ref ids sorted and joined with `+` (D-039). */
  id: string;
  /** Point ids, in the order the teacher chose them: the order names it, «многогранник MNKPQR». */
  refs: string[];
  /** Имя цвета из `SEGMENT_COLORS`; без него — цвет построения. */
  color?: SegmentColor;
  bold?: boolean;
  /** Убран с чертежей, но остался в документе (D-055). */
  hidden?: true;
}

/**
 * A plane section of the figure, stored as the cutting plane rather than as its polygon.
 *
 * The scene keeps what the object *is* — the construction fixing the plane — and the polygon
 * is recomputed from the current figure every time, exactly as a face circle is
 * (`SceneCircle` → `resolveCircles`). A frozen list of intersection points would be a
 * snapshot of an answer: move a vertex, and the plane lands on a different set of edges
 * while the drawing goes on showing the old closed chain (D-092).
 */
export interface SceneSection {
  /**
   * Derived from the definition, like `segmentId` and `circleId`: the same plane asked for
   * twice is the same section rather than a second one (D-039).
   */
  id: string;
  /**
   * The cutting plane as the teacher gave it (D-097): the point ids of its construction,
   * laid out as `PlaneRef.refs` for `form` (`src/model/planeRef.ts`). Without a form these
   * are exactly three points in the order the teacher named them — the order is what the
   * name «сечение MNK» is read from.
   */
  plane: string[];
  /** How `plane` fixes the plane; absent means through its three points. */
  form?: PlaneForm;
  /**
   * What is cut. Absent means the polyhedron, exactly as an empty task field does.
   *
   * A round solid is named here by its id, and the parser checks that the scene holds it.
   * The polyhedron keeps the absent field it always had, so a document written before
   * round cuts existed keeps the section ids it was written with (`sectionId`).
   */
  target?: string;
  /**
   * The plane moved parallel to itself: a rational share `s` of the cut body's extent
   * across the plane, written in the platform's exact notation (`"-1/8"`, `"5/24"`).
   *
   * With n the normal of the definition (`resolvePlaneDef`: (P₂ − P₁) × (P₃ − P₁) for three
   * points), P its first through point, and lo, hi the least and greatest n·x over the body,
   * the cutting plane is n·x = n·P + s·(hi − lo). A share rather than a distance, so the plane
   * follows the figure proportionally when its dimensions change: the object is its
   * definition, not a position (D-039). Absent means 0 — the plane of the definition itself,
   * which is the only plane a task field can name (`sectionOfTaskField`).
   */
  shift?: string;
  /** Имя цвета из `SEGMENT_COLORS`; без него — свой цвет построения. */
  color?: SegmentColor;
  bold?: boolean;
  /** Убрано с чертежей, но осталось в документе (D-055). */
  hidden?: true;
}

/**
 * Радиус круглого тела. Как и всё в сцене, он задан смыслом, а не числом: «радиус
 * вписанной окружности основания» переживает изменение размеров пирамиды, а
 * записанное вместо него число — нет.
 */
export type BodyRadius =
  /** Выражение: `2`, `5/2`, `√3`. */
  | { kind: 'expr'; value: string }
  /** Расстояние между двумя точками — так задаётся шар, описанный около многогранника. */
  | { kind: 'to-point'; from: string; to: string }
  /** Радиус вписанной или описанной окружности грани — так вписывают конус и цилиндр. */
  | { kind: 'face-incircle'; refs: string[] }
  | { kind: 'face-circumcircle'; refs: string[] };

/**
 * Круглое тело: цилиндр, конус или шар.
 *
 * Оно не описывается списком граней и потому живёт рядом с многогранником, а не внутри
 * него. Ось и центр задаются точками сцены: тогда «конус, вписанный в пирамиду» — это
 * вершина S, центр вписанной окружности основания и её же радиус, то есть ровно то, что
 * сказано в условии задачи.
 */
export type SceneBody =
  | {
      id: string;
      kind: 'cylinder';
      /** Центры оснований. */
      base: string;
      top: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Убрано с чертежей, но осталось в документе (D-055). */
      hidden?: true;
    }
  | {
      id: string;
      kind: 'cone';
      base: string;
      apex: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Убрано с чертежей, но осталось в документе (D-055). */
      hidden?: true;
    }
  | {
      id: string;
      kind: 'sphere';
      center: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Убрано с чертежей, но осталось в документе (D-055). */
      hidden?: true;
    };

/**
 * Тело до того, как получило имя. Условный тип распределяется по вариантам —
 * обычный `Omit` схлопнул бы размеченное объединение в один объект без различающего
 * поля, и `body.kind` перестал бы сужать тип.
 */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

export type NewBody = WithoutId<SceneBody>;

/**
 * How a topology edge is presented — the whole of what a teacher may say about an edge
 * without touching the figure.
 *
 * The edge itself is never stored: it comes out of the hull's faces (D-030), and this
 * record only dresses the line the hull already draws. That is also why a second, drawn
 * segment over an edge stays refused (`withSegment`): one line would then answer twice
 * about its colour, its thickness and its visibility. So the vocabulary an ordinary drawn
 * line has — a dashed continuation past both ends, and an arrowhead that makes it a
 * vector — lives here instead, in the edge's own presentation, and carries no claim that
 * the teacher built anything.
 */
export interface EdgeStyleOverride {
  /** Canonical key `minId|maxId`; the edge itself comes only from the hull's faces. */
  key: string;
  color?: SegmentColor;
  bold?: boolean;
  /** Continue the line past both ends: dashed, and points can be placed along it. */
  extend?: true;
  /**
   * The end that carries the arrowhead — the edge is read as a vector towards it.
   *
   * An end id and not a flag: the key is sorted by id and so says nothing about
   * direction, while `A → B` and `B → A` are two different vectors. Must be one of the
   * two ids in `key`, and excludes `extend`: a vector ends at its arrowhead.
   */
  arrowTo?: string;
}

/**
 * How a face of the hull is presented — a colour a teacher paints it with.
 *
 * The same shape, and the same reason, as `EdgeStyleOverride` above: the face itself is
 * never stored, it comes out of the hull (D-030), and this record only dresses the surface
 * the hull already draws. «Закрасить грань ABCD» is what a teacher does to point at one
 * without a laser pointer, and it carries no claim that anything was constructed.
 *
 * Unlike a section's fill, a face colour **goes away with «Заливка поверхностей»**: that
 * switch says the body is not opaque, and an unfilled face has no surface left to colour,
 * while a section is the teacher's own mark and stays. See `Scene.faceStyles` below and
 * the comment where the rule is applied.
 */
export interface FaceStyleOverride {
  /** Canonical key: the face's vertex ids sorted and joined — see `canonicalFaceKey`. */
  key: string;
  color: SegmentColor;
}

export interface TemplateState {
  id: string;
  params: Record<string, string>;
}

/**
 * A point on the flat «Набросок» (sketch) page — a schematic textbook-style drawing,
 * not a vertex of the figure.
 *
 * Its coordinates are plain numbers, not the `Rad` the rest of the scene uses for exact
 * algebra. That is a deliberate departure from the product note that first sketched this
 * shape (it asked for `Rad`, "one document format, one drag grid"): `Rad`'s terms carry
 * `bigint`, and the document travels through `JSON.stringify` whole and often — file
 * export, share links, cloud sync, and an undo/redo equality check on every step
 * (`questionScene` in `app/store.ts`) — none of which can serialize a `bigint`. A sketch
 * never needs exact algebra (D-013's radicals exist for lengths and angles a solver
 * proves; a sketch proves nothing), so a plain number loses nothing while staying
 * JSON-safe. It still snaps to a grid built on the same step a scene-point drag
 * uses (`COORD_STEP` in `model/drag.ts`) — the sketch's own grid subdivides and doubles
 * that step with the zoom (`ui/sketchGrid.ts`), so the two pages feel like one document
 * at the scale a sketch opens at.
 */
/**
 * Persisted placement of text that belongs to another sketch object.
 *
 * Offsets use sketch coordinates (positive Y points up), so the text follows its owner
 * while remaining adjustable. Missing means the renderer's automatic anchor and a
 * visible label. `hidden` stores only the exceptional value to keep old documents and
 * reset placements byte-small and semantically identical.
 */
export interface SketchLabelPlacement {
  offset?: [number, number];
  hidden?: true;
}

export interface SketchPoint {
  id: string;
  /** Own namespace, starting at «A» again — see `nextSketchPointName` in `model/sketch.ts`. */
  name: string;
  x: number;
  y: number;
  /**
   * The point appeared as a line's own endpoint and is deleted once nothing else needs
   * it — the sketch's own version of `ScenePoint.origin: 'segment'` above, set exactly
   * where that one is: tapping empty canvas with «Линия / ломаная» (`sketch-draw-at` in
   * `app/store.ts`), never «Поставить точку» (`add-sketch-point`) or a preset
   * (`model/sketchPresets.ts`, built from named points on purpose). See
   * `deleteSketchLineWithOwnedPoints` below for the "nothing else needs it" test.
   */
  origin?: 'line';
  /** Marked out in the accent colour — see `SketchAccent` below. */
  accent?: boolean;
  /** Manual adjustment of the point name; the point itself is never hidden. */
  labelPlacement?: SketchLabelPlacement;
}

/**
 * A line between two sketch points: solid or dashed (textbook shorthand for "hidden
 * behind the plane/body"), carrying the tick marks a schematic uses instead of measured
 * lengths — equal-length ticks and parallelism arrows.
 */
export interface SketchLine {
  id: string;
  /** Ids of two `SketchPoint`s — this sketch's own namespace, never a `ScenePoint`. */
  a: string;
  b: string;
  dashed: boolean;
  /**
   * How the two defining points are read. Missing means the legacy/default segment:
   * old v13 documents therefore keep exactly the same drawing after this feature lands.
   */
  kind?: 'segment' | 'ray' | 'line' | 'vector';
  /**
   * Plane clouds whose visible area hides this line. The renderer splits the stroke at
   * every named cloud: outside stays solid, inside becomes dashed. This is an explicit
   * schematic relation — geometric overlap alone cannot distinguish a line behind a
   * plane from a line lying in it.
   */
  occludedBy?: string[];
  /**
   * A teacher-authored perpendicular-to-plane mark at one defining point. As with every
   * sketch mark, this asserts the relation without asking the exact model to prove it.
   */
  perpendicularTo?: { blobId: string; at: 'a' | 'b' };
  /** Equal-length tick marks: none, or one to three strokes across the line. */
  equalMarks: 0 | 1 | 2 | 3;
  /** Parallelism arrows: none, single or double chevrons. */
  parallelMarks: 0 | 1 | 2;
  /**
   * A caption riding at the middle of the line — «a», «5 см», «h» — offset just off the
   * stroke so it never sits on it. Unlike a `SketchLabel`, which is placed at a spot of
   * its own and stays there, this one is stored on the line and therefore follows both
   * ends wherever they are dragged: the whole reason a length or a name written beside a
   * segment exists as its own field rather than as free text parked next to it.
   */
  caption?: string;
  /** Manual adjustment of `caption`; the line and its relation marks are unaffected. */
  labelPlacement?: SketchLabelPlacement;
  /** Marked out in the accent colour — see `SketchAccent` below. */
  accent?: boolean;
}

/**
 * A freehand stroke: whatever the teacher traced with «Карандаш», kept as the polyline
 * it was drawn as (thinned by `simplifyStroke` in `ui/sketchStroke.ts`, never resampled
 * into anything regular) and rendered as a smooth open curve.
 *
 * It names no points and nothing names it. That is the point of the tool: an arrow to
 * the thing being discussed, a wavy brace, a hatched corner — the marks a teacher makes
 * at the board that no object type in this model will ever have a name for. Being
 * nobody's endpoint, it moves and deletes as one whole, exactly like a `SketchBlob`.
 */
export interface SketchStroke {
  id: string;
  /** At least two points, in sketch coordinates. */
  path: [number, number][];
  dashed: boolean;
  /** Arrowhead on the final end turns a free stroke into a curved leader/connector. */
  arrow?: boolean;
  accent?: boolean;
}

/**
 * A circle or an ellipse — one type, because in a schematic they are the same object
 * seen from two places: head-on it is the circle of a planimetry problem, and tilted
 * away it is the foreshortened base of a cone or a cylinder, which a textbook draws as
 * an ellipse. Drawn out from its centre, so `rx` and `ry` are independent half-extents;
 * they are equal exactly when the teacher drew (or snapped to) a true circle.
 *
 * It has no centre point and no radius segment in the model. A circle here is a mark on
 * the page like every other sketch object, not a locus: nothing is computed from it, and
 * a point placed on its outline is placed there by the teacher's own hand.
 */
export interface SketchCircle {
  id: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Rotation in degrees. Optional so every existing circle remains an unrotated one. */
  rotation?: number;
  /**
   * `'solid'` — the whole outline; `'dashed'` — the whole outline hidden behind
   * something; `'far-dashed'` — the near half solid and the far half dashed, which is how
   * a textbook draws the base of a solid standing on the page. The three are one control
   * rather than a boolean plus an extra flag because they are three mutually exclusive
   * answers to one question: which part of this outline is hidden.
   */
  style: 'solid' | 'dashed' | 'far-dashed';
  accent?: boolean;
}

/**
 * An angle mark at a vertex: the arc (or the little square of a right angle) a textbook
 * draws between two rays, with an optional caption — «α», «30°», «?».
 *
 * It is written in terms of three existing sketch points, so it follows them when they
 * are dragged; deleting any of the three deletes the mark (`deleteSketchPoint` in
 * `model/sketch.ts`), the same way a line goes with its endpoint. The three points do
 * not have to be joined by lines — a teacher marks the angle between two rays that are
 * often only implied — and the mark asserts nothing: `square` is the teacher saying "this
 * is a right angle", not a measurement of the drawn coordinates, exactly as `equalMarks`
 * on a line asserts equality the drawing does not have to honour.
 */
export interface SketchAngle {
  id: string;
  /** Ids of three distinct `SketchPoint`s: the corner, and one point on each ray. */
  vertex: string;
  a: string;
  b: string;
  /** Free text at the mark — empty when the angle is left unnamed. */
  label: string;
  /** Manual adjustment of `label`; the arc/square remains visible. */
  labelPlacement?: SketchLabelPlacement;
  /** Draw the right-angle square instead of arcs. */
  square: boolean;
  /** How many concentric arcs, the angle counterpart of `equalMarks`: one to three. Ignored while `square`. */
  arcs: 1 | 2 | 3;
  accent?: boolean;
}

/** A closed face/section on the schematic, defined by existing sketch points. */
export interface SketchArea {
  id: string;
  /** Three or more distinct point ids in boundary order. */
  points: string[];
  /** Light wash or textbook hatch; the boundary remains visible in either style. */
  style: 'fill' | 'hatch';
  accent?: boolean;
}

/**
 * The freehand "cloud" a textbook draws for an unspecified plane: a labelled area, not
 * a polygon with vertices that participate in anything. `path` is display-only — moving
 * or reshaping the blob never touches a point or a line.
 */
export interface SketchBlob {
  id: string;
  /** A Greek letter the teacher typed in, e.g. «α» — not a computed name. */
  label: string;
  path: [number, number][];
  /**
   * Accumulated visual rotation in degrees. The turn is already baked into `path` and
   * must not be applied again by a renderer; this value records the local frame for the
   * next transform. Width and height are derived after removing it, so numeric fields
   * and direct handles share the cloud's intrinsic axes.
   */
  rotation?: number;
  /** Manual adjustment of `label`; the plane cloud remains visible. */
  labelPlacement?: SketchLabelPlacement;
  accent?: boolean;
}

/** Free text placed and dragged like a point. */
export interface SketchLabel {
  id: string;
  x: number;
  y: number;
  text: string;
  accent?: boolean;
}

/**
 * The «Набросок» page: a schematic, textbook-style drawing kept beside the exact scene.
 *
 * This is the hard boundary the product decision drew (schematic-diagrams-proposal,
 * "Граница с точной моделью"): a sketch has no expressions, no convex hull, and never
 * resolves to `ResolvedScene`. It never enters a solver, never appears in a
 * `StatementReference`, and is never exported as coordinates — illustrating a problem
 * statement is not the same claim as measuring one, and the platform must not blur the
 * two (AGENTS.md: "не выдавайте приближённую визуализацию за точную математику").
 */
export interface Sketch {
  points: SketchPoint[];
  lines: SketchLine[];
  blobs: SketchBlob[];
  labels: SketchLabel[];
  strokes: SketchStroke[];
  circles: SketchCircle[];
  angles: SketchAngle[];
  areas: SketchArea[];
}

/**
 * Every sketch object carries an optional `accent` flag, and it means one thing
 * everywhere: «это то, о чём идёт речь». A schematic is read at a distance, in one look,
 * and the one thing a teacher needs to do to it that the pencil palette cannot express is
 * to lift a part of it out of the rest — the segment being proved equal, the plane the
 * section cuts. It is deliberately a flag and not a colour: a palette would invite a
 * drawing in five colours that means nothing in particular, while one accent keeps the
 * page readable and keeps the choice of colour with the theme rather than with the
 * document.
 */
export type SketchAccent = boolean;

export interface Scene {
  title: string;
  /** Шаблон, из которого получена фигура (для повторной генерации по параметрам). */
  template: TemplateState | null;
  points: ScenePoint[];
  segments: Segment[];
  circles: SceneCircle[];
  /** Многогранники на выбранных точках: хранятся точки, грани считаются заново (D-030). */
  polyhedra: ScenePolyhedron[];
  /** Сечения плоскостью: хранится плоскость, многоугольник считается заново (D-092). */
  sections: SceneSection[];
  /** Круглые тела рядом с многогранником: он остаётся телом вершин, они — своим. */
  bodies: SceneBody[];
  edgeStyles: EdgeStyleOverride[];
  /**
   * Colours a teacher painted faces with. Keyed canonically, like `edgeStyles`: a face
   * that stops existing simply stops being drawn, and its stale entry is ignored.
   */
  faceStyles: FaceStyleOverride[];
  /** The flat schematic page beside the exact figure — see `Sketch` for the boundary. */
  sketch: Sketch;
}

export interface ResolvedPoint {
  id: string;
  name: string;
  role: 'vertex' | 'aux';
  /** Точная позиция либо null, если в определении ошибка. */
  position: V3 | null;
  error: string | null;
}

export interface ResolvedScene {
  points: ResolvedPoint[];
  byId: Map<string, ResolvedPoint>;
  /** Точки с корректными координатами — с ними работают решатели. */
  valid: (ResolvedPoint & { position: V3 })[];
  errors: { pointId: string; name: string; message: string }[];
}
