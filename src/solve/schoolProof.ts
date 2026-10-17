import { tr } from '../i18n/messages';
/**
 * A small Euclidean proof graph. Coordinates certify candidates and place drawing cues;
 * a metric fact enters the graph only with a template premise or a school theorem.
 */
import { parseExact } from '../math/parse';
import { displayName, plainName, radToTex } from '../math/format';
import { type Rad, radAdd, radDiv, radEq, radIsZero, radSub, RAD_ONE } from '../math/rad';
import { type V3, vCentroid, vCross, vDot, vEq, vIsZero, vLenSq, vMid, vParallel, vSub } from '../math/vec3';
import { FigureFacts } from './figureFacts';
import { definitionRefs } from '../model/definitions';
import { faceRefsForDisplay } from '../model/sceneNames';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { getTemplate } from '../model/templates';
import { SchoolProofError, UnsupportedFigureError } from './schoolProofError';
import { combineSteps, divisionTitle, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { namedPlane, type PlaneNaming } from './planeNames';
import { type Cue, type Pt, type SolutionStep } from './types';
import { footLine } from './schoolFoot';
import { divide, registerDivision, translate, translationStep, type DivisionArgs } from './schoolDivisions';
import { lengthBetween } from './schoolLengths';
import { seedFigure } from './schoolSeed';
import {
  cloneState,
  emptyState,
  GENERAL_PROOF_TEMPLATES,
  SCHOOL_PROOF_TEMPLATES,
  HALF,
  TWO,
  radRatio,
  type Dimension,
  type Division,
  type LengthFact,
  type ProofState,
  type RecordedSimilarity,
} from './schoolProofState';

export class SchoolProof {
  /** The proof's mutable record. The modules that extend the proof (`school*.ts` named in its imports) read and write it; nothing else does. */
  state!: ProofState;
  /** Lengths being derived right now: a length that needs itself has no independent chain. */
  readonly visiting = new Set<string>();
  /** The scene as it came, before the premises were narrowed to what the task needs. */
  fullScene: Scene | undefined;
  fullPositions = new Map<string, V3>();
  nativeVertices: Pt[] = [];
  /** What the figure's own definition states about its vertices (right angles, rectangles, parallels). */
  readonly facts!: FigureFacts;
  /** Names the scene itself owns: a renumbering of auxiliary points may not take one. */
  readonly sceneNames = new Set<string>();
  /** The points the proof had when it was built: the figure's, the task's and what their definitions need. */
  private figureIds = new Set<string>();
  readonly nativeIds = new Set<string>();
  /** Whether some point of the scene was left out because the task does not need it (`requiredIds`): a proof of every point could argue differently. */
  readonly leftOutPoints: boolean;
  /** The faces the task names, in the order it writes them (`SolveInput.planeNames`). */
  private readonly naming: PlaneNaming | undefined;

  constructor(
    scene: Scene | undefined,
    points: readonly Pt[] = [],
    requiredIds?: ReadonlySet<string>,
    naming?: PlaneNaming,
    general = false,
  ) {
    this.naming = naming;
    if (
      !scene?.template ||
      !((general ? GENERAL_PROOF_TEMPLATES : SCHOOL_PROOF_TEMPLATES) as readonly string[]).includes(scene.template.id)
    ) {
      throw new UnsupportedFigureError(
        scene?.template
          ? tr(
              'Геометрическое решение на площадке опирается на свойства, которые дают определения куба, прямоугольного параллелепипеда, правильной призмы, правильной пирамиды, правильного тетраэдра и правильного октаэдра. У фигуры «{{0}}» таких готовых свойств нет.',
              [getTemplate(scene.template.id)?.title ?? scene.template.id],
            )
          : tr('Эта фигура задана координатами вершин, поэтому готовых равенств рёбер и прямых углов у неё нет.'),
      );
    }
    this.state = emptyState(scene);
    for (const point of [...scene.points, ...points]) {
      this.state.reservedNames.add(plainName(point.name));
      this.sceneNames.add(plainName(point.name));
      this.state.reservedIds.add(point.id);
    }
    const allowed = new Set(scene.points.filter((p) => p.role === 'vertex').map((p) => p.id));
    if (requiredIds) {
      const byId = new Map(scene.points.map((p) => [p.id, p]));
      const include = (id: string): void => {
        if (allowed.has(id)) return;
        allowed.add(id);
        const p = byId.get(id);
        if (p) definitionRefs(p.def).forEach(include);
      };
      requiredIds.forEach(include);
    } else scene.points.forEach((p) => allowed.add(p.id));
    this.leftOutPoints = scene.points.some((p) => !allowed.has(p.id));
    this.state.source = { ...scene, points: scene.points.filter((p) => allowed.has(p.id)) };
    const resolved = resolveScene(scene);
    this.fullScene = scene;
    for (const point of resolved.points) if (point.position) this.fullPositions.set(point.id, point.position);
    if (resolved.errors.length)
      throw new SchoolProofError(tr('Не все точки фигуры определены точно. Исправьте определения точек перед решением.'));
    this.state.points = (
      points.length
        ? [...points]
        : resolved.points.filter((point) => point.position).map((point) => ({ id: point.id, name: point.name, position: point.position! }))
    ).filter((p) => allowed.has(p.id));
    const built = sceneFromTemplate(scene.template.id, scene.template.params);
    if (!built.ok) throw new SchoolProofError(built.error);
    const reference = resolveScene(built.scene);
    if (
      scene.points.filter((point) => point.role === 'vertex').length !==
      built.scene.points.filter((point) => point.role === 'vertex').length
    )
      throw new SchoolProofError(
        tr('Состав вершин изменён: свойства исходного шаблона больше не описывают всю фигуру. Выберите координатно-векторный метод.'),
      );
    const vertices = built.scene.points
      .filter((point) => point.role === 'vertex')
      .map((point) => {
        const expected = reference.byId.get(point.id)?.position;
        const nativeIds = new Set(scene.points.filter((p) => p.role === 'vertex').map((p) => p.id));
        const actual = expected
          ? this.state.points.find((candidate) => nativeIds.has(candidate.id) && vEq(candidate.position, expected))
          : undefined;
        if (!actual || !expected || !vEq(actual.position, expected)) {
          throw new SchoolProofError(
            tr(
              'Вершины изменены вручную: свойства исходного шаблона больше не подтверждены. Восстановите размеры фигуры или выберите координатно-векторный метод.',
            ),
          );
        }
        return actual;
      });
    this.nativeVertices = vertices;
    this.facts = FigureFacts.of(scene.template.id, vertices, (points) => this.written(points));
    vertices.forEach((point) => this.nativeIds.add(point.id));
    seedFigure(this, vertices);
    const ordered: Scene['points'] = [],
      visited = new Set<string>();
    const byId = new Map(scene.points.map((point) => [point.id, point]));
    const visit = (id: string): void => {
      if (visited.has(id)) return;
      visited.add(id);
      const point = byId.get(id);
      if (!point) return;
      for (const dependency of definitionRefs(point.def)) visit(dependency);
      ordered.push(point);
    };
    this.state.source.points.forEach((point) => visit(point.id));
    for (const point of ordered) {
      const p = this.state.points.find((candidate) => candidate.id === point.id);
      if (!p || point.role === 'vertex') continue;
      const def = point.def;
      if (def.kind === 'midpoint' || def.kind === 'ratio' || def.kind === 'on-line') {
        const a = this.point(def.a),
          b = this.point(def.b);
        const t =
          def.kind === 'midpoint'
            ? HALF
            : def.kind === 'on-line'
              ? parseExact(def.t)
              : radDiv(parseExact(def.m), radAdd(parseExact(def.m), parseExact(def.n)));
        if (!t) throw new SchoolProofError(tr('Отношение отрезков не удаётся вычислить точно.'));
        this.registerDivision(p, a, b, t, divisionTitle(a, b, t, true), [], undefined, true);
      } else if (def.kind === 'face-center') {
        if (this.state.baseCenters.has(p.id)) continue;
        const refs = def.refs.map((id) => this.point(id));
        if (refs.length === 3) {
          const middle = this.divide(refs[0], refs[1], HALF, 'M');
          const face = this.written(refs)
            .map((q) => displayName(q.name))
            .join('');
          this.registerDivision(
            p,
            refs[2],
            middle,
            radRatio(2, 3),
            tr('Точка пересечения медиан'),
            [],
            undefined,
            false,
            tr(
              '{{0}} — точка пересечения медиан треугольника {{1}}, а {{2}} — его медиана; медианы делятся точкой пересечения в отношении 2 : 1, считая от вершины.',
              [displayName(p.name), face, `${displayName(refs[2].name)}${displayName(middle.name)}`],
            ),
          );
        } else if (refs.length % 2 === 0) {
          // The centre is where the diagonals meet, and the step that says so is where the class meets its name; the halves come after it.
          const diagonals = refs
            .slice(0, refs.length / 2)
            .map((first, index) =>
              this.written([first, refs[index + refs.length / 2]])
                .map(texPoint)
                .join(''),
            )
            .join('\\cap ');
          const reason = this.step(
            tr('Центр грани'),
            [`${texPoint(p)}=${diagonals}`],
            refs.length === 4
              ? tr('Центр грани — точка пересечения её диагоналей; каждая диагональ параллелограмма делится ею пополам.')
              : tr(
                  'Центр правильного многоугольника — точка пересечения его диагоналей между противоположными вершинами; центр делит каждую из них пополам.',
                ),
            [{ kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' }],
            { defines: p },
          );
          for (let index = 0; index < refs.length / 2; index++)
            this.registerDivision(p, refs[index], refs[index + refs.length / 2], HALF, undefined, [reason]);
        }
      } else if (def.kind === 'reflect-point') {
        {
          const original = this.point(def.point),
            center = this.point(def.center);
          this.registerDivision(
            p,
            original,
            center,
            TWO,
            tr('Точка, симметричная {{0}} относительно {{1}}', [displayName(original.name), displayName(center.name)]),
          );
        }
      } else if (def.kind === 'foot-line') {
        try {
          const original = this.point(def.point),
            a = this.point(def.a),
            b = this.point(def.b);
          const result = this.footLine(original, a, b);
          const division = this.divisionOf(result.foot);
          if (division && division.a.id === a.id && division.b.id === b.id)
            this.registerDivision(
              p,
              a,
              b,
              division.t,
              tr('Основание заданного перпендикуляра'),
              combineSteps(result.positionSteps ?? [], result.steps),
            );
          else if (division && division.a.id === b.id && division.b.id === a.id)
            this.registerDivision(
              p,
              a,
              b,
              radSub(RAD_ONE, division.t),
              tr('Основание заданного перпендикуляра'),
              combineSteps(result.positionSteps ?? [], result.steps),
            );
          else if (vEq(p.position, result.foot.position)) {
            const equality = this.step(
              tr('То же основание перпендикуляра'),
              [`${texPoint(p)}=${texPoint(result.foot)}`],
              tr(
                'Заданное построение и найденный перпендикуляр имеют одно основание. Если исходная точка лежит на прямой, основание совпадает с ней.',
              ),
              [{ kind: 'point', at: p.position, label: displayName(p.name), color: 'aux' }],
            );
            this.state.aliases.set(p.id, { point: result.foot, steps: combineSteps(result.steps, [equality]) });
          }
        } catch (error) {
          // A valid stored foot may use free coordinates with no school premise.
          // Leave that local metric unproved; unrelated template tasks stay valid.
          if (!(error instanceof SchoolProofError)) throw error;
        }
      }
    }
    this.figureIds = new Set(this.state.points.map((point) => point.id));
  }

  /** The points of the proof: the figure's, the task's and the auxiliary ones the argument has built. */
  get points(): Pt[] {
    return this.state.points;
  }
  /** The steps that only restate the statement (`ProofState.statedIds`). */
  get statedIds(): ReadonlySet<string> {
    return this.state.statedIds;
  }
  /** The auxiliary names handed out, in order (`closeNameGaps`). */
  get allocatedNames(): readonly string[] {
    return this.state.allocatedNames;
  }
  /**
   * A copy to try an attempt on: it reads every fact and point the proof has and writes into its
   * own state, so what a losing attempt writes is thrown away with it. `adopt` keeps a winner.
   */
  fork(): SchoolProof {
    return Object.assign(Object.create(SchoolProof.prototype) as SchoolProof, this, {
      state: cloneState(this.state),
      visiting: new Set<string>(),
    });
  }
  /** Takes a fork's state as the proof's own, after which the fork is not used again. */
  adopt(fork: SchoolProof): void {
    this.state = fork.state;
  }
  point(id: string): Pt {
    const found = this.state.points.find((point) => point.id === id);
    if (!found) throw new SchoolProofError(tr('В геометрическом построении не найдена одна из точек.'));
    return found;
  }
  get vertices(): readonly Pt[] {
    return this.nativeVertices;
  }
  /**
   * The figure as the string of its vertices in the order the scene lists them (`ABCDA₁B₁C₁D₁`),
   * for the lines «(MNK) ∩ ABCDA₁B₁C₁D₁ = …». Null for a figure of more than eight vertices
   * (a hexagonal prism): the line then names the section alone. A letter standing for «the
   * polyhedron» is never used, because no step introduces it.
   */
  figureName(): string | null {
    return this.nativeVertices.length > 0 && this.nativeVertices.length <= 8 ? this.nativeVertices.map(texPoint).join('') : null;
  }
  /** «(MNK) ∩ F = result» over a named figure, otherwise just the result. */
  sectionLine(plane: readonly Pt[], result: string): string {
    const figure = this.figureName();
    return figure ? `(${plane.map(texPoint).join('')})\\cap ${figure}=${result}` : result;
  }
  get templateId(): string {
    return this.state.source.template!.id;
  }
  /** The figure's own parameters, as the task book and the teacher entered them. */
  get templateParameters(): Readonly<Record<string, string>> {
    return this.state.source.template!.params;
  }
  isNative(point: Pt): boolean {
    return this.nativeIds.has(point.id);
  }
  get regularBase(): { center: Pt; vertices: Pt[]; steps: SolutionStep[] } | null {
    const entry = this.state.baseCenters.entries().next().value as [string, Pt[]] | undefined;
    return entry ? { center: this.point(entry[0]), vertices: entry[1], steps: this.state.centerDefinitions.get(entry[0]) ?? [] } : null;
  }
  provedPoint(point: Pt, seen = new Set<string>()): boolean {
    if (this.isNative(point) || this.state.baseCenters.has(point.id)) return true;
    if (seen.has(point.id)) return false;
    seen.add(point.id);
    const alias = this.aliasOf(point);
    if (alias) return this.provedPoint(alias.point, seen);
    const d = this.divisionOf(point);
    return Boolean(d && this.provedPoint(d.a, new Set(seen)) && this.provedPoint(d.b, new Set(seen)));
  }
  candidatesAt(position: V3): Pt[] {
    return this.state.points
      .filter((p) => vEq(p.position, position) && this.provedPoint(p))
      .sort(
        (a, b) =>
          Number(this.isNative(b)) - Number(this.isNative(a)) ||
          Number(this.state.baseCenters.has(b.id)) - Number(this.state.baseCenters.has(a.id)) ||
          a.id.localeCompare(b.id),
      );
  }
  deriveLength(a: Pt, b: Pt, sq: Rad, steps: SolutionStep[]): LengthFact {
    return this.addFact(a, b, sq, steps);
  }
  /**
   * Record where `point` lies on `ab`, certified by `steps`. When `stated` (one of the steps)
   * already says where the point is, the bare construction step that built it is dropped.
   */
  certifyDivision(point: Pt, a: Pt, b: Pt, t: Rad, steps: SolutionStep[], stated?: SolutionStep): void {
    this.registerDivision(point, a, b, t, undefined, steps, stated);
  }
  /**
   * Where the figure's own vertical through a vertex meets the base, and that base.
   *
   * Deliberately without the length of that vertical: a premise about the right angle it
   * makes needs the foot and the plane and nothing else, and measuring the height as well
   * would seed «Высота пирамиды» into a solution that never divides by it.
   */
  verticalFoot(point: Pt): { foot: Pt; base: Pt[]; steps: SolutionStep[] } | null {
    let base: Pt[], foot: Pt | undefined;
    const index = this.vertices.findIndex((p) => p.id === point.id);
    if (index < 0) return null;
    if (this.templateId === 'cube' || this.templateId === 'box') {
      base = this.vertices.slice(0, 4);
      if (index >= 4) foot = base[index - 4];
    } else if (this.templateId === 'prism') {
      const n = this.vertices.length / 2;
      base = this.vertices.slice(0, n);
      if (index >= n) foot = base[index - n];
    } else if (this.templateId === 'pyramid' && index === this.vertices.length - 1 && this.regularBase) {
      base = this.regularBase.vertices;
      foot = this.regularBase.center;
    } else return null;
    if (!foot) return null;
    return { foot, base, steps: this.regularBase?.steps ?? [] };
  }
  /**
   * The figure's own vertical through `top`: the vertex whose vertical it is on, that vertical's
   * foot and the base it stands on. A point of a lateral edge is on the same perpendicular to the
   * base as the edge, so `top` need not be a vertex; `onVertical` then says that it is on the
   * edge. `at`, when given, is the foot the caller needs.
   */
  verticalOf(top: Pt, at?: Pt): { foot: Pt; edge: Pt; base: Pt[]; steps: SolutionStep[]; onVertical: SolutionStep[] } | null {
    const own = this.verticalFoot(top);
    if (own && (!at || vEq(own.foot.position, at.position)))
      return { foot: own.foot, edge: top, base: own.base, steps: own.steps, onVertical: [] };
    for (const vertex of this.vertices) {
      const candidate = this.verticalFoot(vertex);
      if (!candidate || (at && !vEq(candidate.foot.position, at.position)) || vEq(vertex.position, top.position)) continue;
      const onVertical = this.lineMembership(top, at ?? candidate.foot, vertex);
      if (!onVertical) continue;
      return { foot: candidate.foot, edge: vertex, base: candidate.base, steps: candidate.steps, onVertical };
    }
    return null;
  }
  /**
   * The point where the diagonals `ac` and `bd` of the parallelogram `abcd` cut each other in
   * half, built by one step that says why `abcd` is a parallelogram (`reason`, `premises`) and
   * names the point. A point of the proof that already halves both diagonals is reused.
   */
  parallelogramCentre(
    a: Pt,
    b: Pt,
    c: Pt,
    d: Pt,
    reason: { lines: string[]; note: string; premises?: SolutionStep[] },
  ): { point: Pt; steps: SolutionStep[] } {
    const position = vMid(a.position, c.position);
    if (!vEq(position, vMid(b.position, d.position)) || vIsZero(vCross(vSub(b.position, a.position), vSub(d.position, a.position))))
      throw new SchoolProofError(tr('Четырёхугольник не является параллелограммом.'));
    const halves = (point: Pt, p: Pt, q: Pt) =>
      this.divisionOptions(point).find(
        (division) =>
          radEq(division.t, HALF) &&
          ((division.a.id === p.id && division.b.id === q.id) || (division.a.id === q.id && division.b.id === p.id)),
      );
    const known = this.state.points.find((point) => vEq(point.position, position) && halves(point, a, c) && halves(point, b, d));
    if (known) return { point: known, steps: combineSteps(halves(known, a, c)!.steps, halves(known, b, d)!.steps) };
    const point = this.divide(a, c, HALF, 'O');
    const cycle = [a, b, c, d].map((p) => displayName(p.name)).join('');
    const step = this.step(
      tr('Диагонали параллелограмма {{0}} делятся пополам', [cycle]),
      [...reason.lines, `${texSegment(a, point)}=${texSegment(point, c)},\\qquad ${texSegment(b, point)}=${texSegment(point, d)}`],
      tr('{{0}} Диагонали параллелограмма пересекаются в точке {{1}} и делятся ею пополам.', [reason.note, displayName(point.name)]),
      [
        { kind: 'polygon', points: [a, b, c, d].map((p) => p.position), color: 'aux' },
        segmentCue(a, c, 'a'),
        segmentCue(b, d, 'b'),
        { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' },
      ],
      { defines: point },
    );
    const premises = combineSteps(reason.premises ?? [], [step]);
    this.registerDivision(point, a, c, HALF, undefined, premises, step);
    this.registerDivision(point, b, d, HALF, undefined, premises, step);
    return { point, steps: premises };
  }
  /*
   * The right angle at `at` between two segments out of it, as the figure gives it.
   *
   * `templateRight` answers for two segments out of one native vertex, and that is the
   * whole answer for a cube or a box where both legs are edges. It cannot answer for a
   * regular pyramid: the right angle there stands at the foot of the height, between the
   * height and a line of the base plane, and both of those ends are usually constructed
   * points — the centre of the base, the foot of an apothem — which the premise rightly
   * refuses to take on trust. The second route proves them instead: the figure's own
   * vertical is perpendicular to the base plane by the definition of the figure, and
   * `planeMembership` is what puts the other end in that plane. A line of a plane is
   * perpendicular to every line perpendicular to that plane, which is what the step says.
   *
   * Every caller asks this before it would reach the same fact metrically, exactly as they
   * already ask `templateRight`: the converse Pythagorean theorem costs a face or a space
   * diagonal derived for no other purpose, and the cosine rule costs the third side.
   */
  figureRight(at: Pt, toward: Pt, other: Pt, lines: string[] = []): SolutionStep[] | null {
    const premise = this.templateRight(at, toward, other, lines);
    if (premise) return [premise];
    const diameter = this.diameterRight(at, toward, other, lines);
    if (diameter) return [diameter];
    for (const [top, inBase] of [
      [toward, other],
      [other, toward],
    ] as [Pt, Pt][]) {
      /*
       * The vertical is a segment of the figure, but the point at its far end need not be
       * a vertex of it: the midpoint of a lateral edge is on the same perpendicular to the
       * base as the edge itself, and the right angle at the foot is the same right angle.
       */
      const vertical = this.verticalOf(top, at);
      const onVertical = vertical?.onVertical ?? [],
        edge = vertical?.edge ?? top;
      if (!vertical) continue;
      const membership = this.planeMembership(inBase, vertical.base.slice(0, 3));
      if (!membership) continue;
      /*
       * One reason, the one that applies here, and it names its own objects.
       *
       * «Ребро куба перпендикулярно плоскости основания» is false as a general sentence —
       * `AB` is an edge of a cube and lies in that plane. What is perpendicular is this
       * segment, and the sentence says which: the vertical the figure gives, the base it
       * is perpendicular to, and — when the far end is a point of that vertical rather
       * than its vertex — where that point lies. Without the last clause the class reads a
       * claim about `CC₁` over a step that asserts something about `CM`.
       */
      const baseName = this.written(vertical.base)
        .map((point) => displayName(point.name))
        .join('');
      const carrier =
        this.templateId === 'pyramid'
          ? [tr('Высота {{0}} правильной пирамиды', [segmentTitle(at, edge)]), tr('перпендикулярна')]
          : this.templateId === 'prism'
            ? [tr('Боковое ребро {{0}} прямой призмы', [segmentTitle(at, edge)]), tr('перпендикулярно')]
            : [
                tr('Ребро {{0}} {{1}}', [
                  segmentTitle(at, edge),
                  this.templateId === 'cube' ? tr('куба') : tr('прямоугольного параллелепипеда'),
                ]),
                tr('перпендикулярно'),
              ];
      const reason =
        tr('{{0}} {{1}} плоскости основания {{2}}, а значит, и любой прямой этой плоскости.', [carrier[0], carrier[1], baseName]) +
        (edge.id === top.id
          ? ''
          : tr(' Точка {{0}} лежит на {{1}}, поэтому {{2}} — часть того же перпендикуляра.', [
              displayName(top.name),
              segmentTitle(at, edge),
              segmentTitle(at, top),
            ]));
      const step = this.step(
        tr('{{0}} ⊥ {{1}}', [segmentTitle(at, top), segmentTitle(at, inBase)]),
        [`${texSegment(at, top)}\\perp ${texSegment(at, inBase)}`, ...lines],
        reason,
        [segmentCue(at, top), segmentCue(at, inBase)],
      );
      return combineSteps(vertical.steps, onVertical, membership, [step]);
    }
    return null;
  }
  /**
   * `figureRight` for two points either of which may stand on an edge out of `at` instead of being a
   * vertex (the midpoint of `AB` for the angle at `B`): two lines are as perpendicular as the edges they
   * lie along, and the steps that put each point on its edge come before the angle.
   */
  figureRightOnEdges(at: Pt, toward: Pt, other: Pt, lines: string[] = []): SolutionStep[] | null {
    const own = this.figureRight(at, toward, other, lines);
    if (own) return own;
    const along = (x: Pt): { edge: Pt; steps: SolutionStep[] }[] =>
      this.isNative(x)
        ? []
        : this.divisionOptions(x).flatMap((division) => {
            const edge = division.a.id === at.id ? division.b : division.b.id === at.id ? division.a : null;
            return edge && this.isNative(edge) ? [{ edge, steps: division.steps }] : [];
          });
    const firsts = [{ edge: toward, steps: [] as SolutionStep[] }, ...along(toward)],
      seconds = [{ edge: other, steps: [] as SolutionStep[] }, ...along(other)];
    for (const first of firsts)
      for (const second of seconds) {
        if (first.edge.id === toward.id && second.edge.id === other.id) continue;
        const right = this.figureRight(at, first.edge, second.edge, lines);
        if (right) return combineSteps(first.steps, second.steps, right);
      }
    return null;
  }
  /** A step that says the right angle at `at` between the rays toward `rays`, which a later step cites instead of stating it again. */
  stateRight(at: Pt, rays: [Pt, Pt], step: SolutionStep): void {
    this.state.rightStated.push({ at, rays, step });
  }
  /** The step that already states the right angle at `at` between the lines toward `x` and `y`, if one does. */
  statedRight(at: Pt, x: Pt, y: Pt): SolutionStep | null {
    const along = (p: Pt) => vSub(p.position, at.position);
    const same = (p: Pt, q: Pt) => !vIsZero(along(p)) && !vIsZero(along(q)) && vParallel(along(p), along(q));
    return (
      this.state.rightStated.find(
        (entry) =>
          vEq(entry.at.position, at.position) &&
          ((same(entry.rays[0], x) && same(entry.rays[1], y)) || (same(entry.rays[0], y) && same(entry.rays[1], x))),
      )?.step ?? null
    );
  }
  /**
   * The inscribed angle on a diameter: two opposite vertices of a regular base with an even
   * number of sides are the ends of a diameter of its circle, and the angle at a third vertex
   * of the base is right. The base of a prism or a pyramid, both bases of a prism.
   */
  private diameterRight(at: Pt, toward: Pt, other: Pt, lines: string[] = []): SolutionStep | null {
    for (const ring of this.facts.baseRings) {
      const n = ring.length,
        index = (p: Pt) => ring.findIndex((q) => q.id === p.id);
      if (
        n % 2 ||
        [at, toward, other].some((p) => index(p) < 0) ||
        new Set([at, toward, other].map((p) => p.id)).size !== 3 ||
        Math.abs(index(toward) - index(other)) !== n / 2
      )
        continue;
      const step = this.step(
        tr('Вписанный угол опирается на диаметр'),
        [`\\angle ${texPoint(toward)}${texPoint(at)}${texPoint(other)}=90^\\circ`, ...lines],
        tr('{{0}} — диаметр описанной окружности основания, поэтому вписанный угол {{1}} прямой.', [
          segmentTitle(toward, other),
          [toward, at, other].map((p) => displayName(p.name)).join(''),
        ]),
        [segmentCue(toward, other), segmentCue(at, toward), segmentCue(at, other)],
      );
      this.state.inscribed.add(step.id);
      return step;
    }
    return null;
  }
  /** The step states a right angle by the inscribed angle on a diameter, a theorem and not the figure's definition. */
  isInscribedRight(step: SolutionStep): boolean {
    return this.state.inscribed.has(step.id);
  }
  /** The same reason as a step of its own; `lines` adds what the step states besides the angle. */
  templateRight(origin: Pt, a: Pt, b: Pt, lines: string[] = []): SolutionStep | null {
    const note = this.facts.rightNote(origin, a, b);
    if (!note) return null;
    // The note names the face an edge is perpendicular to, so the drawing shows that face.
    const ring = this.facts.edgeAcrossFace(origin, a, b)?.ring;
    return this.step(
      tr('{{0}} ⊥ {{1}}', [segmentTitle(origin, a), segmentTitle(origin, b)]),
      [`${texSegment(origin, a)}\\perp ${texSegment(origin, b)}`, ...lines],
      note,
      [
        segmentCue(origin, a),
        segmentCue(origin, b),
        ...(ring ? [{ kind: 'polygon' as const, points: ring.map((p) => p.position), color: 'aux' as const }] : []),
      ],
    );
  }
  /**
   * The same premise when one side of the angle ends at a constructed point: an edge out
   * of `origin` against a line to a point proved to lie in the plane of a face the figure
   * makes that edge perpendicular to. The right angle of a section of a box through an
   * edge is then read off the figure, instead of being rediscovered by the cosine rule over
   * a space diagonal.
   */
  templateRightInFace(origin: Pt, a: Pt, b: Pt): SolutionStep[] | null {
    const id = this.templateId;
    if (id !== 'cube' && id !== 'box' && id !== 'prism') return null;
    for (const [edgeEnd, other] of [
      [a, b],
      [b, a],
    ]) {
      if (!this.isNative(origin) || !this.isNative(edgeEnd) || this.isNative(other)) continue;
      // Two vertices that span, with `origin`, a face plane the edge is perpendicular to.
      const across = this.nativeVertices.filter(
        (q) => q.id !== origin.id && q.id !== edgeEnd.id && this.facts.rightNote(origin, edgeEnd, q) !== null,
      );
      for (const [i, first] of across.entries())
        for (const second of across.slice(i + 1)) {
          if (vIsZero(vCross(vSub(first.position, origin.position), vSub(second.position, origin.position)))) continue;
          const face = [origin, first, second];
          if (!this.isSimpleTemplatePlane(face)) continue;
          const inFace = this.planeMembership(other, face);
          if (!inFace) continue;
          // `other` is a constructed point proved to lie in `face`, so the sentence names the face and the line of it.
          const note =
            id === 'prism'
              ? tr('Боковое ребро прямой призмы перпендикулярно плоскости основания, а значит, и любой прямой этой плоскости.')
              : this.facts.edgeAcrossFaceNote(origin, edgeEnd, other, face);
          const step = this.step(
            tr('{{0}} ⊥ {{1}}', [segmentTitle(origin, edgeEnd), segmentTitle(origin, other)]),
            [
              `${texSegment(origin, edgeEnd)}\\perp (${this.written(face).map(texPoint).join('')}),\\qquad ${texPoint(other)}\\in (${this.written(face).map(texPoint).join('')})`,
              `${texSegment(origin, edgeEnd)}\\perp ${texSegment(origin, other)}`,
            ],
            note,
            [
              { kind: 'polygon', points: face.map((p) => p.position), color: 'aux' },
              segmentCue(origin, edgeEnd),
              segmentCue(origin, other),
            ],
          );
          return combineSteps(inFace, [step]);
        }
    }
    return null;
  }
  aliasOf(point: Pt): { point: Pt; steps: SolutionStep[] } | undefined {
    return this.state.aliases.get(point.id);
  }
  canonicalPoint(point: Pt): { point: Pt; steps: SolutionStep[] } {
    let current = point;
    const steps: SolutionStep[] = [],
      seen = new Set<string>();
    while (!seen.has(current.id)) {
      seen.add(current.id);
      const alias = this.aliasOf(current);
      if (!alias) break;
      steps.push(...alias.steps);
      current = alias.point;
    }
    return { point: current, steps: combineSteps(steps) };
  }
  divisionOf(point: Pt): Division | undefined {
    const direct = this.state.divisions.get(point.id);
    if (direct) return direct;
    const alias = this.aliasOf(point);
    if (!alias) return undefined;
    const parent = this.divisionOf(alias.point);
    return parent ? { ...parent, steps: combineSteps(alias.steps, parent.steps) } : undefined;
  }
  divisionOptions(point: Pt): Division[] {
    const first = this.divisionOf(point);
    return [...(first ? [first] : []), ...(this.state.alternatives.get(point.id) ?? [])];
  }
  isSimpleTemplatePlane(points: Pt[]): boolean {
    return (
      points.every((p) => this.isNative(p)) &&
      (['x', 'y', 'z'] as const).some(
        (axis) =>
          points.every((p) => radEq(p.position[axis], points[0].position[axis])) &&
          (['cube', 'box'].includes(this.templateId) || (axis === 'z' && ['prism', 'pyramid'].includes(this.templateId))),
      )
    );
  }
  planeMembership(point: Pt, planePoints: Pt[], visiting = new Set<string>()): SolutionStep[] | null {
    const canonical = planePoints.map((p) => this.canonicalPoint(p));
    if (canonical.some((p, i) => p.point.id !== planePoints[i].id)) {
      const witness = this.planeMembership(
        point,
        canonical.map((p) => p.point),
        visiting,
      );
      return witness ? combineSteps(...canonical.map((p) => p.steps), witness) : null;
    }
    if (planePoints.some((p) => p.id === point.id)) return [];
    if (visiting.has(point.id)) return null;
    visiting.add(point.id);
    const origin = planePoints[0].position,
      normal = vCross(vSub(planePoints[1].position, origin), vSub(planePoints[2].position, origin));
    if (!radIsZero(vDot(vSub(point.position, origin), normal))) return null;
    const centerBase = this.state.baseCenters.get(point.id);
    if (
      (this.isSimpleTemplatePlane(planePoints) && this.isNative(point)) ||
      (centerBase && planePoints.every((p) => centerBase.some((q) => q.id === p.id)))
    )
      return [
        this.step(
          tr('Точка {{0}} в плоскости {{1}}', [
            displayName(point.name),
            this.written(planePoints)
              .map((q) => displayName(q.name))
              .join(''),
          ]),
          [`${texPoint(point)}\\in (${this.written(planePoints).map(texPoint).join('')})`],
          centerBase && !this.isNative(point)
            ? tr('Центр основания лежит в плоскости основания.')
            : tr('Вершина грани лежит в плоскости этой грани.'),
          [
            { kind: 'polygon', points: planePoints.map((p) => p.position), color: 'aux' },
            { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' },
          ],
          { stated: true },
        ),
      ];
    const alias = this.aliasOf(point);
    if (alias) {
      const witness = this.planeMembership(alias.point, planePoints, visiting);
      return witness ? combineSteps(alias.steps, witness) : null;
    }
    const def = this.state.source.points.find((p) => p.id === point.id)?.def;
    if (def && (def.kind === 'foot-line' || def.kind === 'on-line' || def.kind === 'midpoint' || def.kind === 'ratio')) {
      const a = this.point(def.a),
        b = this.point(def.b),
        first = this.planeMembership(a, planePoints, new Set(visiting)),
        second = this.planeMembership(b, planePoints, new Set(visiting));
      if (first && second) {
        const step = this.step(
          tr('{{0}} в плоскости {{1}} по построению', [
            displayName(point.name),
            this.written(planePoints)
              .map((q) => displayName(q.name))
              .join(''),
          ]),
          [`${texPoint(point)}\\in ${texSegment(a, b)}\\subset (${this.written(planePoints).map(texPoint).join('')})`],
          def.kind === 'foot-line'
            ? tr(
                'Основание заданного перпендикуляра лежит на прямой {{0}}, в том числе на её продолжении. Две точки этой прямой принадлежат плоскости, поэтому вся прямая лежит в ней.',
                [segmentTitle(a, b)],
              )
            : tr(
                'По условию точка лежит на прямой {{0}} через две точки плоскости. Вся эта прямая, включая продолжения, лежит в плоскости.',
                [segmentTitle(a, b)],
              ),
          [
            { kind: 'polygon', points: planePoints.map((p) => p.position), color: 'aux' },
            segmentCue(a, b),
            { kind: 'point', at: point.position, label: displayName(point.name), color: 'result' },
          ],
          { stated: def.kind !== 'foot-line' },
        );
        return combineSteps(first, second, [step]);
      }
    }
    for (const d of this.divisionOptions(point)) {
      const a = this.planeMembership(d.a, planePoints, new Set(visiting)),
        b = this.planeMembership(d.b, planePoints, new Set(visiting));
      if (a && b) return combineSteps(a, b, d.steps);
    }
    return null;
  }
  /**
   * The line the statement itself puts a point on (`K` on `CD`, `M` the midpoint of `AB`), for
   * the points the statement places on a segment; null for every other point. A step that
   * leans on such a placement says so, because the printed solution omits the construction
   * step that stated it.
   */
  statedPlacement(point: Pt): { a: Pt; b: Pt } | null {
    const def = this.state.source.points.find((p) => p.id === point.id)?.def;
    return def && (def.kind === 'on-line' || def.kind === 'ratio' || def.kind === 'midpoint')
      ? { a: this.point(def.a), b: this.point(def.b) }
      : null;
  }
  lineMembership(point: Pt, a: Pt, b: Pt): SolutionStep[] | null {
    const first = this.canonicalPoint(a),
      second = this.canonicalPoint(b);
    if (first.point.id !== a.id || second.point.id !== b.id) {
      const witness = this.lineMembership(point, first.point, second.point);
      return witness ? combineSteps(first.steps, second.steps, witness) : null;
    }
    if (point.id === a.id || point.id === b.id) return [];
    const alias = this.aliasOf(point);
    if (alias) {
      const witness = this.lineMembership(alias.point, a, b);
      return witness ? combineSteps(alias.steps, witness) : null;
    }
    const d = this.divisionOptions(point).find((d) => (d.a.id === a.id && d.b.id === b.id) || (d.a.id === b.id && d.b.id === a.id));
    if (d) return d.steps;
    return this.lineThroughDivision(point, a, b)?.steps ?? null;
  }
  /**
   * `point` lies on the line `a`–`b` because one of the two, say `a`, divides the segment
   * from `point` to `b`: `a` is on that segment, so the line `ab` is the line `point`–`b`.
   * This is how a vertex is reached from a given point on its edge — N the midpoint of CD
   * puts D on the line NC — and it needs no length: a point of a segment is on its line.
   */
  lineThroughDivision(point: Pt, a: Pt, b: Pt): { through: Pt; other: Pt; steps: SolutionStep[] } | null {
    for (const [through, other] of [
      [a, b],
      [b, a],
    ] as [Pt, Pt][]) {
      const d = this.divisionOptions(through).find(
        (d) => (d.a.id === point.id && d.b.id === other.id) || (d.a.id === other.id && d.b.id === point.id),
      );
      if (d) return { through, other, steps: d.steps };
    }
    return null;
  }
  similarityOf(p: Pt, q: Pt): { origin: Pt; a: Pt; b: Pt; t: Rad; steps: SolutionStep[] } | null {
    for (const first of this.divisionOptions(p))
      for (const second of this.divisionOptions(q))
        for (const d of [first, { a: first.b, b: first.a, t: radSub(RAD_ONE, first.t), steps: first.steps }])
          for (const e of [second, { a: second.b, b: second.a, t: radSub(RAD_ONE, second.t), steps: second.steps }]) {
            if (
              d.a.id !== e.a.id ||
              !radEq(d.t, e.t) ||
              radIsZero(d.t) ||
              vIsZero(vCross(vSub(d.b.position, d.a.position), vSub(e.b.position, d.a.position)))
            )
              continue;
            return { origin: d.a, a: d.b, b: e.b, t: d.t, steps: combineSteps(d.steps, e.steps) };
          }
    return null;
  }
  /** The construction proved `first = k·second` for these segments (by positions) in `step`. */
  recordSimilarity(entry: RecordedSimilarity): void {
    this.state.similarities.push(entry);
  }
  /** The proved similarity that relates the segment `a`–`b` to another, with that other segment's ends and the ratio of `a`–`b` to it. */
  recordedSimilarity(a: Pt, b: Pt): { other: [V3, V3]; k: Rad; entry: RecordedSimilarity; small: boolean } | null {
    const same = (x: V3, y: V3, p: V3, q: V3) => (vEq(x, p) && vEq(y, q)) || (vEq(x, q) && vEq(y, p));
    for (const entry of this.state.similarities) {
      if (same(a.position, b.position, entry.first[0], entry.first[1])) return { other: entry.second, k: entry.k, entry, small: true };
      if (same(a.position, b.position, entry.second[0], entry.second[1])) {
        const inverse = radDiv(RAD_ONE, entry.k);
        if (inverse) return { other: entry.first, k: inverse, entry, small: false };
      }
    }
    return null;
  }
  /** The construction drew `a`–`b` parallel to `c`–`d` in `step`. */
  recordConstructionParallel(a: V3, b: V3, c: V3, d: V3, step: SolutionStep): void {
    this.state.constructed.push({ ends: [a, b, c, d], step });
  }
  /** The segment the trace through `p`–`q` was drawn parallel to, with the step that drew it. */
  constructedDirection(p: Pt, q: Pt): { a: Pt; b: Pt; step: SolutionStep } | null {
    const same = (x: V3, y: V3, u: V3, v: V3) => (vEq(x, u) && vEq(y, v)) || (vEq(x, v) && vEq(y, u));
    for (const {
      ends: [a, b, c, d],
      step,
    } of this.state.constructed) {
      if (!same(p.position, q.position, a, b)) continue;
      const [first, second] = [c, d].map((position) => this.candidatesAt(position)[0]);
      if (first && second) return { a: first, b: second, step };
    }
    return null;
  }
  constructedParallel(a: Pt, b: Pt, c: Pt, d: Pt): SolutionStep | null {
    const same = (x: V3, y: V3, p: V3, q: V3) => (vEq(x, p) && vEq(y, q)) || (vEq(x, q) && vEq(y, p));
    for (const {
      ends: [p, q, r, s],
      step,
    } of this.state.constructed) {
      if (
        (same(a.position, b.position, p, q) && same(c.position, d.position, r, s)) ||
        (same(a.position, b.position, r, s) && same(c.position, d.position, p, q))
      )
        return step;
    }
    return null;
  }
  centerOfSymmetry(): { point: Pt; steps: SolutionStep[] } | null {
    if (!['cube', 'box', 'prism', 'octahedron'].includes(this.templateId)) return null;
    const position = vCentroid(this.nativeVertices.map((p) => p.position));
    if (!this.nativeVertices.every((p) => this.nativeVertices.some((q) => vEq(vMid(p.position, q.position), position)))) return null;
    const a = this.nativeVertices[0],
      b = this.nativeVertices.find((q) => vEq(vMid(a.position, q.position), position))!;
    const point = this.divide(a, b, HALF, 'O');
    const step = this.step(
      tr('Центр симметрии фигуры'),
      [`${texSegment(a, point)}=${texSegment(point, b)}`],
      tr(
        'Центр симметрии лежит в середине отрезка между каждой парой противоположных вершин. Центральная симметрия переводит рёбра фигуры и их середины в противоположные рёбра и середины.',
      ),
      [{ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' }, segmentCue(a, b)],
      { defines: point },
    );
    for (const u of this.nativeVertices) {
      const v = this.nativeVertices.find((q) => vEq(vMid(u.position, q.position), position))!;
      this.registerDivision(point, u, v, HALF, undefined, [step], step);
    }
    return { point, steps: [step] };
  }
  key(a: Pt, b: Pt): string {
    return [a.id, b.id].sort().join('|');
  }
  private nextId(prefix: string): string {
    let id: string;
    do {
      id = `school-${prefix}-${++this.state.serial}`;
    } while (this.state.reservedIds.has(id));
    this.state.reservedIds.add(id);
    return id;
  }
  /**
   * `extra.defines` names the point whose position this step states — see
   * `SolutionStep.defines`. A step that builds a point declares it here rather than
   * leaving the finished solution to guess from the drawing: a bare construction and the
   * theorem that lands on the same point draw the same segments, and only the author of
   * the step knows which of the two says where the point is.
   */
  step(
    title: string,
    lines: string[],
    note: string,
    cues: Cue[],
    extra: { group?: SolutionStep['group']; defines?: Pt; dependsOn?: string[]; stated?: boolean } = {},
  ): SolutionStep {
    const locations = cues.flatMap((cue) =>
      cue.kind === 'segment'
        ? [cue.from, cue.to]
        : cue.kind === 'angle'
          ? [cue.at, cue.toward1, cue.toward2]
          : cue.kind === 'polygon'
            ? cue.points
            : [],
    );
    const stored = new Set(this.state.source.points.map((point) => point.id));
    for (const position of locations) {
      if (cues.some((cue) => cue.kind === 'point' && vEq(cue.at, position))) continue;
      const matching = this.state.points
        .filter(
          (point) =>
            vEq(point.position, position) &&
            cues.some(
              (cue) =>
                cue.kind === 'segment' &&
                cue.label &&
                ((vEq(cue.from, position) && cue.label.startsWith(displayName(point.name))) ||
                  (vEq(cue.to, position) && cue.label.endsWith(displayName(point.name)))),
            ),
        )
        .sort((a, b) => displayName(b.name).length - displayName(a.name).length);
      const point = matching[0] ?? this.candidatesAt(position)[0];
      if (!point || stored.has(point.id)) continue;
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    }
    const id = this.nextId('step');
    if (extra.stated) this.state.statedIds.add(id);
    return {
      id,
      title,
      lines,
      note,
      cues,
      ...(extra.group ? { group: extra.group } : {}),
      ...(extra.defines ? { defines: displayName(extra.defines.name) } : {}),
      ...(extra.dependsOn?.length ? { dependsOn: extra.dependsOn } : {}),
    };
  }
  addFact(a: Pt, b: Pt, sq: Rad, steps: SolutionStep[]): LengthFact {
    if (!radEq(sq, vLenSq(vSub(a.position, b.position))))
      throw new SchoolProofError(tr('Школьный вывод длины не подтвердился в точной модели.'));
    const result = { a, b, sq, steps };
    this.state.facts.set(this.key(a, b), result);
    return result;
  }
  /**
   * A length the figure's own definition gives: it enters the graph as a step of its own,
   * named by what it measures. Its group identifies an equal-value computation, and its
   * prerequisites prevent compaction from placing the result before its derivation.
   */
  known(
    a: Pt,
    b: Pt,
    sq: Rad,
    dimension: Dimension,
    lines: string[],
    note: string,
    prereq: SolutionStep[] = [],
    picture: Cue[] = [],
  ): void {
    const { code, title, plural } = dimension;
    this.addFact(
      a,
      b,
      sq,
      combineSteps(prereq, [
        this.step(title, lines, note, [...picture, segmentCue(a, b)], {
          group: { code, plural: plural ?? title, computation: radToTex(sq) },
          dependsOn: prereq.map((step) => step.id),
        }),
      ]),
    );
  }

  /**
   * A face of the figure, in the cycle the whole platform names it by.
   *
   * The inspector, the coordinate argument and the geometric one have to call one face
   * one thing: a teacher switches the method to compare two explanations on one drawing,
   * and `S_{ABB₁A₁}` against `S_{AA₁B₁B}` is the same face under two names. Points the
   * scene does not know keep the order they came in — the rule has no names for them.
   */
  displayCycle(points: readonly Pt[]): Pt[] {
    const named = this.writtenByTask(points);
    if (named) return named;
    if (points.length < 3 || !points.every((point) => this.state.reservedIds.has(point.id))) return [...points];
    const byId = new Map(points.map((point) => [point.id, point]));
    const ordered = faceRefsForDisplay(
      this.state.source,
      points.map((point) => point.id),
    );
    return ordered.length === points.length && ordered.every((id) => byId.has(id)) ? ordered.map((id) => byId.get(id)!) : [...points];
  }
  /** The polygon's points in the order the task writes its name (`planeNames`), or `null` when the task does not name it. */
  private writtenByTask(points: readonly Pt[]): Pt[] | null {
    const named = namedPlane(
      points.map((point) => point.position),
      this.naming,
    );
    return named ? named.map((point) => points.find((candidate) => vEq(candidate.position, point.position)) ?? point) : null;
  }
  /** A face or plane as a sentence writes it: the task's own order where the task names it, otherwise the order given. */
  written(points: readonly Pt[]): Pt[] {
    return this.writtenByTask(points) ?? [...points];
  }
  addPoint(position: V3, preferred = 'H'): Pt {
    let name = preferred,
      suffix = 1;
    while (this.state.reservedNames.has(plainName(name))) name = `${preferred}${suffix++}`;
    this.state.reservedNames.add(plainName(name));
    // Only an index this allocator chose is its own to renumber. A caller asking for `P₁`
    // is naming the corners of a section by the rule both arguments share (`labelPolygon`),
    // and closing a gap there would give one corner two names across the two methods.
    if (!/\d$/.test(plainName(preferred))) this.state.allocatedNames.push(plainName(name));
    const point = { id: this.nextId('point'), name, position };
    this.state.points.push(point);
    return point;
  }
  /** Records where a point lies and writes the step that says so (`schoolDivisions.ts`). */
  registerDivision(...args: DivisionArgs): void {
    registerDivision(this, ...args);
  }
  divide(a: Pt, b: Pt, t: Rad, preferred = 'M', premises: SolutionStep[] = []): Pt {
    return divide(this, a, b, t, preferred, premises);
  }
  translate(point: Pt, from: Pt, to: Pt, preferred = 'K'): Pt {
    return translate(this, point, from, to, preferred);
  }
  translationStep(point: Pt, from: Pt, to: Pt, target: Pt): SolutionStep[] {
    return translationStep(this, point, from, to, target);
  }
  /** The length of a segment as a fact with the steps that prove it (`schoolLengths.ts`). */
  length(a: Pt, b: Pt): LengthFact {
    return lengthBetween(this, a, b);
  }
  /** The foot of the perpendicular from `point` to the line `ab`, its distance and the steps (`schoolFoot.ts`). */
  footLine(point: Pt, a: Pt, b: Pt): ReturnType<typeof footLine> {
    return footLine(this, point, a, b);
  }
  /** A point an argument built after the proof was set up, as against one of the task or of the figure. */
  isAuxiliary(point: Pt): boolean {
    return !this.figureIds.has(point.id);
  }
}
