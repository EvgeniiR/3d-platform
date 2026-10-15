import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { radEq, radIsZero } from '../math/rad';
import { type V3, vIsZero, vParallel, vSub } from '../math/vec3';
import { parallelFacesReason, parallelSegmentsPremise, type FigureReading, type ParallelSegmentsPremise } from './figureParallels';
import { segmentTitle } from './schoolText';
import type { Pt } from './types';

/** The three squares of a regular octahedron, as indices of its vertices in cycle order (the order of `edgesOf` in `figureParallels.ts`). */
const OCTAHEDRON_SQUARES: readonly (readonly number[])[] = [
  [0, 1, 2, 3],
  [0, 4, 2, 5],
  [1, 4, 3, 5],
];

/**
 * What the definition of a template figure states about its own vertices: right angles, rectangles,
 * parallels, the squares of an octahedron, the rings of a regular base. It is read from a
 * `FigureReading` (`figureParallels.ts`) and the figure's vertices as points, writes nothing and
 * holds no proof state, so a proof asks it for a premise and then writes the step that cites it.
 * Every question is asked about native vertices only: a constructed point has no definition to quote (D-091).
 */
export class FigureFacts {
  private readonly nativeIds: ReadonlySet<string>;
  /**
   * `reading` is the figure as `readFigure` reads it; `vertices` are its points, in the same order;
   * `written` names a polygon's points in the order the task writes it.
   */
  constructor(
    readonly reading: FigureReading,
    readonly vertices: readonly Pt[],
    private readonly written: (points: readonly Pt[]) => Pt[],
  ) {
    this.nativeIds = new Set(vertices.map((point) => point.id));
  }
  /**
   * The facts of the template figure whose vertices are `vertices`, in the template's order. A proof reads only the
   * regular prism and pyramid by their sides (`n`); every other body, a general one included, has none (D-091).
   */
  static of(templateId: string, vertices: readonly Pt[], written: (points: readonly Pt[]) => Pt[]): FigureFacts {
    const reading: FigureReading = {
      templateId: templateId as FigureReading['templateId'],
      n: templateId === 'prism' ? vertices.length / 2 : templateId === 'pyramid' ? vertices.length - 1 : 0,
      vertices: vertices.map((point) => point.position),
    };
    return new FigureFacts(reading, vertices, written);
  }
  get templateId(): FigureReading['templateId'] {
    return this.reading.templateId;
  }
  isNative(point: Pt): boolean {
    return this.nativeIds.has(point.id);
  }
  octahedralBase(apex: Pt): { opposite: Pt; base: Pt[] } | null {
    const index = this.vertices.findIndex((p) => p.id === apex.id);
    if (this.templateId !== 'octahedron' || index < 0) return null;
    const opposites = [2, 3, 0, 1, 5, 4],
      squares = [
        [1, 4, 3, 5],
        [0, 4, 2, 5],
        [1, 4, 3, 5],
        [0, 4, 2, 5],
        [0, 1, 2, 3],
        [0, 1, 2, 3],
      ];
    return { opposite: this.vertices[opposites[index]], base: squares[index].map((i) => this.vertices[i]) };
  }
  isRight(origin: Pt, a: Pt, b: Pt): boolean {
    return this.rightNote(origin, a, b) !== null;
  }
  /** The rings of a regular base: one for a pyramid, both bases for a prism. */
  get baseRings(): Pt[][] {
    if (this.templateId !== 'prism' && this.templateId !== 'pyramid') return [];
    const { n } = this.reading;
    return this.templateId === 'prism' ? [this.vertices.slice(0, n), this.vertices.slice(n)] : [this.vertices.slice(0, n)];
  }
  /** Two sides of a square base meeting at one of its vertices. */
  private isSquareBaseCorner(origin: Pt, a: Pt, b: Pt): boolean {
    return this.baseRings.some((ring) => {
      if (ring.length !== 4) return false;
      const at = ring.findIndex((p) => p.id === origin.id),
        first = ring.findIndex((p) => p.id === a.id),
        second = ring.findIndex((p) => p.id === b.id);
      return at >= 0 && first >= 0 && second >= 0 && first !== second && [first, second].every((index) => (index - at + 4) % 2 === 1);
    });
  }
  /*
   * A right angle the figure's own definition gives, and the one sentence that says why.
   *
   * A foot of a perpendicular, the area of a face and the angle between two edges all ask
   * the same question, and before they shared this answer each of them rediscovered the
   * angle metrically — a face diagonal, then the converse Pythagorean theorem or the
   * cosine rule — to reach a fact the figure had already given. Test and reason are
   * decided together here so the two can never disagree, and the reason reads the same
   * wherever it is asked from: as a step of its own where the right angle is a premise
   * (`templateRight`), and as the opening sentence of a step that measures with it.
   */
  rightNote(origin: Pt, a: Pt, b: Pt): string | null {
    if (![origin, a, b].every((p) => this.isNative(p))) return null;
    const u = vSub(a.position, origin.position),
      v = vSub(b.position, origin.position);
    if (vIsZero(u) || vIsZero(v)) return null;
    if (this.templateId === 'cube' || this.templateId === 'box') {
      if (!(['x', 'y', 'z'] as const).every((axis) => radIsZero(u[axis]) || radIsZero(v[axis]))) return null;
      const solid = this.templateId === 'cube' ? tr('куба') : tr('прямоугольного параллелепипеда');
      /*
       * One reason, the one that applies here.
       *
       * Both sentences used to be printed together, so a step about two edges out of a
       * vertex carried a sentence about a face plane it never used, and a step about a
       * face diagonal opened with a claim about edges that the diagonal is not one of.
       * A note describes the solution the class is looking at, not the figure in general.
       */
      const edge = (w: V3) => (['x', 'y', 'z'] as const).filter((axis) => !radIsZero(w[axis])).length === 1;
      if (edge(u) && edge(v)) return tr('Рёбра {{0}}, выходящие из одной вершины, попарно перпендикулярны.', [solid]);
      const across = this.edgeAcrossFace(origin, a, b)!;
      return this.edgeAcrossFaceNote(origin, across.edgeEnd, across.other, across.ring);
    }
    if (
      this.templateId === 'prism' &&
      ((radIsZero(u.x) && radIsZero(u.y) && radIsZero(v.z)) || (radIsZero(v.x) && radIsZero(v.y) && radIsZero(u.z)))
    )
      return tr('Боковое ребро прямой призмы перпендикулярно плоскости основания, а значит, и любой прямой этой плоскости.');
    if (this.templateId === 'octahedron') {
      // The vertices other than two opposite ones lie in one plane and form a square: the three squares of the octahedron.
      const square = OCTAHEDRON_SQUARES.map((cycle) => cycle.map((index) => this.vertices[index])).find((cycle) => {
        const at = cycle.findIndex((p) => p.id === origin.id),
          first = cycle.findIndex((p) => p.id === a.id),
          second = cycle.findIndex((p) => p.id === b.id);
        return at >= 0 && first >= 0 && second >= 0 && first !== second && [first, second].every((index) => (index - at + 4) % 2 === 1);
      });
      return square
        ? tr('{{0}} — квадрат: вершины правильного октаэдра, кроме двух противоположных, лежат в одной плоскости и образуют квадрат.', [
            this.written(square)
              .map((p) => displayName(p.name))
              .join(''),
          ])
        : null;
    }
    if (this.isSquareBaseCorner(origin, a, b))
      return tr('Основание правильной четырёхугольной {{0}} — квадрат: все его стороны равны, а соседние стороны перпендикулярны.', [
        this.templateId === 'prism' ? tr('призмы') : tr('пирамиды'),
      ]);
    return null;
  }
  /**
   * Why two segments between vertices of the figure are parallel by its definition
   * (`parallelSegmentsPremise`), or `null`. Coordinates only rule out the pairs that are not
   * parallel at all; the reason is the figure's, never the observation.
   */
  parallel(a: Pt, b: Pt, c: Pt, d: Pt): ParallelSegmentsPremise | null {
    if (![a, b, c, d].every((p) => this.isNative(p)) || !vParallel(vSub(b.position, a.position), vSub(d.position, c.position))) return null;
    const vertices = this.vertices;
    const index = (p: Pt) => vertices.findIndex((q) => q.id === p.id);
    return parallelSegmentsPremise(this.reading, [index(a), index(b)], [index(c), index(d)], (i) => displayName(vertices[i].name));
  }
  /**
   * «Противоположные грани куба параллельны.»: the sentence for a pair of parallel faces of the figure, `face` being
   * one of them, in the words of the figure the class is looking at and not of every figure that has such pairs.
   */
  parallelFacesSentence(face: readonly Pt[]): string {
    const vertices = this.vertices;
    const reason = parallelFacesReason(
      this.reading,
      face.map((p) => vertices.findIndex((q) => q.id === p.id)),
    );
    return tr('{{0}} параллельны.', [reason.charAt(0).toUpperCase() + reason.slice(1)]);
  }
  /**
   * The faces the figure's own definition already gives as rectangles, each as the cycle
   * of its vertices and the sentence that says why.
   *
   * Only these four: a face of a cube or a rectangular box, the square base of a regular
   * quadrilateral prism or pyramid, and a lateral face of a right prism. A diagonal
   * section, a base of three, six, eight or twelve sides and every constructed
   * quadrilateral are deliberately absent — there `nativeParallel` and the parallelogram
   * branch below it derive the shape, and that derivation is the proof, not a detour.
   */
  private rectangleFaces(): { ring: Pt[]; note: string }[] {
    const id = this.templateId,
      box = id === 'cube' || id === 'box';
    if (!box && id !== 'prism' && id !== 'pyramid') return [];
    const vertices = this.vertices,
      n = box ? 4 : Number(this.reading.n);
    const faces: { ring: Pt[]; note: string }[] = [];
    const baseNote = box
      ? id === 'cube'
        ? tr('Все грани куба — равные квадраты: рёбра из одной вершины попарно перпендикулярны, а все рёбра равны.')
        : tr(
            'Грани прямоугольного параллелепипеда — прямоугольники: рёбра из одной вершины попарно перпендикулярны, а противоположные рёбра грани равны и параллельны.',
          )
      : tr('Основание правильной четырёхугольной {{0}} — квадрат: все его стороны равны, а соседние стороны перпендикулярны.', [
          id === 'prism' ? tr('призмы') : tr('пирамиды'),
        ]);
    if (box || n === 4) faces.push({ ring: vertices.slice(0, n), note: baseNote });
    if (id === 'pyramid') return faces;
    const top = vertices.slice(n, 2 * n);
    if (box || n === 4) faces.push({ ring: top, note: baseNote });
    const lateralNote = box
      ? baseNote
      : tr(
          'Боковые грани прямой призмы — прямоугольники со стороной основания и боковым ребром: боковое ребро перпендикулярно плоскости основания, а основания равны и параллельны.',
        );
    for (let i = 0; i < n; i++) faces.push({ ring: [vertices[i], vertices[(i + 1) % n], top[(i + 1) % n], top[i]], note: lateralNote });
    return faces;
  }
  /**
   * The face of a cube or a box through `foot` that is perpendicular to `axis`, as the cycle
   * of its vertices, and the two vertices next to `foot` in it.
   */
  faceCorner(foot: Pt, axis: 'x' | 'y' | 'z'): { ring: Pt[]; neighbours: [Pt, Pt] } | null {
    if (this.templateId !== 'cube' && this.templateId !== 'box') return null;
    const ring = this.rectangleFaces().find(
      (candidate) =>
        candidate.ring.some((p) => p.id === foot.id) && candidate.ring.every((p) => radEq(p.position[axis], foot.position[axis])),
    )?.ring;
    if (!ring) return null;
    const at = ring.findIndex((p) => p.id === foot.id);
    return { ring, neighbours: [ring[(at + 1) % 4], ring[(at + 3) % 4]] };
  }
  /**
   * A right angle of a cube or a box at `origin` that is not between two edges is between an
   * edge and a line of the face across that edge: which is which, and that face.
   */
  edgeAcrossFace(origin: Pt, a: Pt, b: Pt): { edgeEnd: Pt; other: Pt; ring: Pt[] } | null {
    if (this.templateId !== 'cube' && this.templateId !== 'box') return null;
    const axes = (w: V3) => (['x', 'y', 'z'] as const).filter((axis) => !radIsZero(w[axis]));
    const u = axes(vSub(a.position, origin.position)),
      v = axes(vSub(b.position, origin.position));
    if ((u.length === 1) === (v.length === 1)) return null;
    const [edgeEnd, other, axis] = u.length === 1 ? ([a, b, u[0]] as const) : ([b, a, v[0]] as const);
    const corner = this.faceCorner(origin, axis);
    return corner ? { edgeEnd, other, ring: corner.ring } : null;
  }
  /**
   * Why an edge of a cube or a box is perpendicular to a line `origin→other` of the face
   * across it, in the sentence that names the edge, that face and that line.
   *
   * An edge is perpendicular to the two faces it meets at its ends and parallel to the other
   * four, so «перпендикулярно плоскости грани, в которой оно не лежит» is false as a general
   * sentence; the face is the one through `origin` whose plane the edge crosses.
   */
  edgeAcrossFaceNote(origin: Pt, edgeEnd: Pt, other: Pt, named: readonly Pt[]): string {
    return tr('Ребро {{0}} {{1}} перпендикулярно плоскости грани {{2}}, а значит, и любой прямой этой плоскости: {{3}} лежит в ней.', [
      segmentTitle(origin, edgeEnd),
      this.templateId === 'cube' ? tr('куба') : tr('прямоугольного параллелепипеда'),
      this.written(named)
        .map((p) => displayName(p.name))
        .join(''),
      segmentTitle(origin, other),
    ]);
  }
  /** The same cycle of points, up to where it starts and which way round it runs. */
  private sameCycle(points: readonly Pt[], ring: readonly Pt[]): boolean {
    if (points.length !== ring.length) return false;
    for (const order of [ring, [...ring].reverse()]) {
      const start = order.findIndex((p) => p.id === points[0].id);
      if (start >= 0 && points.every((p, i) => order[(start + i) % order.length].id === p.id)) return true;
    }
    return false;
  }
  /** Why the figure's own definition makes these four points a rectangle; `null` if it does not. */
  rectangleNote(points: readonly Pt[]): string | null {
    if (points.length !== 4 || !points.every((p) => this.isNative(p))) return null;
    return this.rectangleFaces().find((face) => this.sameCycle(points, face.ring))?.note ?? null;
  }
}
