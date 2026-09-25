/** Типы задач, шаги решения и подсказки для 3D-сцены. */

import type { Plane } from '../geometry/section';
import type { Rad } from '../math/rad';
import type { V3 } from '../math/vec3';

export interface Pt {
  id: string;
  name: string;
  position: V3;
}

/**
 * Цветовые роли подсветки: первый объект, второй объект, результат, вспомогательное
 * (плоскость проекции и прочий фон шага — приглушённый, не должен спорить с фигурой),
 * фокус (объект, на который сейчас наведена ссылка в условии — должен быть заметен).
 */
export type CueColor = 'a' | 'b' | 'result' | 'aux' | 'focus';

/** Что показать в сцене на данном шаге решения. */
export type Cue =
  | { kind: 'body'; id: string; color: CueColor }
  | { kind: 'point'; at: V3; label?: string; color: CueColor }
  | { kind: 'segment'; from: V3; to: V3; color: CueColor; dashed?: boolean; label?: string }
  | { kind: 'vector'; from: V3; to: V3; color: CueColor; label?: string }
  | { kind: 'line'; through: V3; direction: V3; color: CueColor; label?: string }
  | { kind: 'plane'; plane: Plane; outline?: V3[]; color: CueColor; label?: string }
  | { kind: 'polygon'; points: V3[]; color: CueColor; label?: string; filled?: boolean }
  /** Круг сечения круглого тела: центр, плоскость и квадрат радиуса — как всюду. */
  | { kind: 'circle'; center: V3; normal: V3; radiusSq: Rad; color: CueColor; label?: string }
  | { kind: 'angle'; at: V3; toward1: V3; toward2: V3; color: CueColor; label?: string };

/**
 * How long a step's explanation may be.
 *
 * The explanation column is about 309 px wide on a phone, and in presentation mode the
 * step counter is the class's only navigation: a note is one sentence read under a screen
 * of formulas, not a paragraph scrolled past mid-lesson. The corpus median is about 130
 * characters and the densest single construction the school methods explain needs a
 * little over 320; past that the column stops being an explanation. The outliers this
 * bound was written against ran to 535 — five sentences, three of them the step's own
 * formulas said again in words.
 *
 * It is a reading bound, not a licence to stop at the first clause: a note still has to
 * carry the mathematics of its step, and shortening means dropping what the lines already
 * show, never the reason they are true.
 */
export const NOTE_BUDGET = 340;

/**
 * Where a step is looked at from: along `direction`, which is the same as projecting the
 * figure onto the plane perpendicular to it.
 *
 * A step owns its picture (D-060), and the side the class looks at that picture from is
 * part of it: the linear angle of a dihedral angle is read along its edge, a triangle is
 * read face on. The solver derives the direction from the exact data of the task, like a
 * cue, and one rule per geometric situation (`src/solve/stepViews.ts`) gives every step
 * about the same thing the same direction and the same side, so two steps never disagree
 * about where the class stands. It is never stored: a document holds the task, and the view
 * is recomputed with the solution.
 */
interface StepLook {
  /** Non-zero; the camera looks along it, from the side of the figure the default view stands on. */
  direction: V3;
  /**
   * The drawing's vertical where the direction alone does not decide it — a look straight
   * up or down, where the world vertical has no image. Elsewhere the vertical stays up.
   */
  up?: V3;
  /**
   * Russian words completing «Взглянуть …»: «вдоль ребра AB», «на плоскость BDC₁». They name
   * objects of the task; like `title`, they are display text and never enter a document.
   */
  along: string;
  /**
   * A point of the line the look runs along, when the step has such a line — the edge of a
   * dihedral angle, the line of a distance, a plane seen edge-on. The scene's camera is a
   * perspective one and shows a line end-on, as a point, only from a point of that line, so
   * the flight carries the centre of its orbit onto the line through `aim`; every plane
   * through the line then shows as a line too. A look across a plane needs none: a plane
   * facing the camera keeps its shape wherever the camera stands.
   */
  aim?: V3;
}

/**
 * The plane, perpendicular to the view, that holds the step's own figure — the linear
 * angle, the triangle, the section. Seen along the view it is drawn in true shape, which is
 * what «Вынести на плоскость» puts on the flat drawing.
 */
export interface StepPlane {
  /** A point of the figure: the plane of the flat drawing passes through it. */
  through: V3;
  /** What lies in the plane, in the nominative: «линейный угол при ребре AB», «треугольник ABC». */
  name: string;
  /**
   * The plane's short name, written the way a school solution names a plane: by the named
   * points that span it — «ABC», «BDC₁», «ABCD», the section's «MNK» — and, where no named
   * points span it, by the angle it carries in school notation — «∠ при AB» for the linear
   * angle at an edge, «∠(AB, CD)» between lines, «∠(AB, ABC)» between a line and a plane,
   * «∠(ABC, ABD)» between planes. It completes «Вынести на плоскость …» and names the plane
   * in the drawing's base list («шаг 4 · ∠ при AB»), where a phrase would not fit.
   */
  short: string;
}

export type StepView =
  | (StepLook & { trueShape: false })
  | (StepLook & { trueShape: true; plane: StepPlane });

export interface SolutionStep {
  /**
   * Устойчивое имя шага. Заголовок — видимая подпись, id — то, чем шаг остаётся при
   * пересчёте: смена единиц не должна сворачивать шаги, уже показанные классу.
   *
   * Правило: один и тот же математический шаг в задаче одного вида всегда имеет один
   * id; шаг, который в другой ветке заменяет этот, получает другой id — это другой шаг.
   */
  id: string;
  title: string;
  /** Формулы шага в LaTeX — каждая строка выводится отдельно. */
  lines: string[];
  /** Пояснение обычным текстом: зачем этот шаг. */
  note?: string;
  cues: Cue[];
  /**
   * A homogeneous family of steps: same `code` means the same kind of measurement of the
   * same figure, stated for different segments. A finished solution keeps one step per
   * code, in the place of its first use, titled `plural` once it holds more than one
   * segment. The code is a language-independent identity; the titles are what the class
   * sees.
   */
  group?: { code: string; plural: string };
  /**
   * The point this step builds, by the label the drawing shows — «P₁», «H», «O».
   *
   * A point enters the reasoning lazily: a step made in one place is pulled into the
   * solution by the first length or membership that happens to need it, which is not
   * where the class first reads its name. The field is what lets a finished solution be
   * ordered so that the step saying where a point lies stands before every step that
   * names it (`defineBeforeUse` in `src/solve/school.ts`).
   */
  defines?: string;
  /**
   * The viewpoint this step is best read from, when the school picture has one: the class
   * may fly the camera there («Взглянуть …») and, when the step's figure lies in a plane
   * across the view, put that plane on the flat drawing («Вынести на плоскость»). A step
   * without a natural viewpoint — coordinates, a normal, arithmetic — has none.
   */
  view?: StepView;
}

export type SolutionMethod = 'coordinate' | 'synthetic' | 'volume' | 'traces';

export interface Solution {
  /** Stable preparation choice; display names are localized by the method registry. */
  method?: SolutionMethod;
  /** Что именно найдено — заголовок над решением. */
  question: string;
  steps: SolutionStep[];
  /** Итоговый ответ в LaTeX (без слова «Ответ»). */
  answerTex: string;
  /** Подсветка итогового кадра. */
  cues: Cue[];
  /** Always-visible limits or omitted context; task conclusions belong to revealed steps. */
  warnings: string[];
}

export type SolveOutcome = { ok: true; solution: Solution } | { ok: false; error: string };

export type TaskKind =
  | 'angle-lines'
  | 'angle-line-plane'
  | 'angle-planes'
  | 'dihedral-edge'
  | 'distance-point-plane'
  | 'distance-point-line'
  | 'distance-skew-lines'
  | 'plane-equation'
  | 'triangle-area'
  | 'tetrahedron-volume'
  | 'solid-volume'
  | 'solid-surface-area'
  | 'section';

export type TaskGroup = 'angles' | 'distances' | 'planes' | 'measures' | 'sections';

/** Значение слота выбора тела, означающее сам многогранник. */
export const FIGURE_TARGET = 'figure';

export interface SlotSpec {
  key: string;
  label: string;
  /** Сколько точек нужно выбрать. */
  count: number;
  /**
   * Слот задаёт плоскость: такой можно заполнить одним щелчком по грани.
   * Признак нужен явный — по количеству точек плоскость не отличить от,
   * например, вершин треугольника, у которых тоже count = 3.
   */
  plane?: boolean;
  /**
   * Слот выбирает **тело**, а не точки: значение — либо `figure` (многогранник), либо
   * идентификатор круглого тела. Отдельный признак нужен потому, что всё остальное
   * в полях задачи — идентификаторы точек, и разбор документа проверяет их по сцене.
   */
  target?: 'figure-or-body' | 'body';
  /** Подсказка под слотом. */
  hint?: string;
}

export interface TaskSpec {
  kind: TaskKind;
  title: string;
  group: TaskGroup;
  /** Ключевая формула — показывается в панели задачи до решения. */
  formulaTex: string;
  slots: SlotSpec[];
  /** Короткое описание метода. */
  method: string;
}

/*
 * The list a teacher reads down when choosing what to find.
 *
 * Areas and volumes are one entry, not two: «Площадь треугольника», «Объём тетраэдра»,
 * «Объём тела» and «Площадь полной поверхности» all answer the same kind of question, and
 * split across «Плоскости» and a solids group a teacher looking for «объём» had to guess
 * which half held it. «Плоскости» keeps one task of its own — writing the equation of a
 * plane is not a measurement and belongs with neither the areas nor the angles.
 *
 * The identifiers are display-only: nothing stores a group, and `TaskSpec.group` is read
 * solely to build this list. The stored codes are the task kinds, and those are unchanged.
 */
export const TASK_GROUPS: { id: TaskGroup; title: string }[] = [
  { id: 'angles', title: 'Углы' },
  { id: 'distances', title: 'Расстояния' },
  { id: 'planes', title: 'Плоскости' },
  { id: 'measures', title: 'Площади и объёмы' },
  { id: 'sections', title: 'Сечения' },
];

const twoPointLine = (key: string, label: string): SlotSpec => ({
  key,
  label,
  count: 2,
  hint: 'две точки прямой',
});

const threePointPlane = (key: string, label: string): SlotSpec => ({
  key,
  label,
  count: 3,
  plane: true,
  hint: 'три точки плоскости',
});

export const TASK_SPECS: TaskSpec[] = [
  {
    kind: 'angle-lines',
    title: 'Угол между прямыми',
    group: 'angles',
    method: 'Через направляющие векторы прямых.',
    formulaTex: '\\cos\\varphi=\\dfrac{\\left|\\vec{a}\\cdot\\vec{b}\\right|}{\\left|\\vec{a}\\right|\\cdot\\left|\\vec{b}\\right|}',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'angle-line-plane',
    title: 'Угол между прямой и плоскостью',
    group: 'angles',
    method: 'Через направляющий вектор прямой и нормаль плоскости.',
    formulaTex: '\\sin\\varphi=\\dfrac{\\left|\\vec{a}\\cdot\\vec{n}\\right|}{\\left|\\vec{a}\\right|\\cdot\\left|\\vec{n}\\right|}',
    slots: [twoPointLine('line', 'Прямая'), threePointPlane('plane', 'Плоскость')],
  },
  {
    kind: 'angle-planes',
    title: 'Угол между плоскостями',
    group: 'angles',
    method: 'Через нормали двух плоскостей; получается острый угол.',
    formulaTex:
      '\\cos\\varphi=\\dfrac{\\left|\\vec{n_1}\\cdot\\vec{n_2}\\right|}{\\left|\\vec{n_1}\\right|\\cdot\\left|\\vec{n_2}\\right|}',
    slots: [threePointPlane('plane1', 'Первая плоскость'), threePointPlane('plane2', 'Вторая плоскость')],
  },
  {
    kind: 'dihedral-edge',
    title: 'Двугранный угол при ребре',
    group: 'angles',
    method: 'Через перпендикуляры к ребру в каждой грани — даёт и тупой угол тоже.',
    formulaTex: '\\cos\\varphi=\\dfrac{\\vec{u}\\cdot\\vec{v}}{\\left|\\vec{u}\\right|\\cdot\\left|\\vec{v}\\right|}',
    slots: [
      twoPointLine('edge', 'Ребро угла'),
      { key: 'p1', label: 'Точка в первой грани', count: 1 },
      { key: 'p2', label: 'Точка во второй грани', count: 1 },
    ],
  },
  {
    kind: 'distance-point-plane',
    title: 'Расстояние от точки до плоскости',
    group: 'distances',
    method: 'По уравнению плоскости.',
    formulaTex: 'd=\\dfrac{\\left|Ax_0+By_0+Cz_0+D\\right|}{\\sqrt{A^2+B^2+C^2}}',
    slots: [{ key: 'point', label: 'Точка', count: 1 }, threePointPlane('plane', 'Плоскость')],
  },
  {
    kind: 'distance-point-line',
    title: 'Расстояние от точки до прямой',
    group: 'distances',
    method: 'Через векторное произведение.',
    formulaTex: 'd=\\dfrac{\\left|\\overrightarrow{AM}\\times\\vec{a}\\right|}{\\left|\\vec{a}\\right|}',
    slots: [{ key: 'point', label: 'Точка', count: 1 }, twoPointLine('line', 'Прямая')],
  },
  {
    kind: 'distance-skew-lines',
    title: 'Расстояние между скрещивающимися прямыми',
    group: 'distances',
    method: 'Через общий перпендикуляр и смешанное произведение.',
    formulaTex:
      'd=\\dfrac{\\left|\\overrightarrow{AC}\\cdot\\left(\\vec{a}\\times\\vec{b}\\right)\\right|}{\\left|\\vec{a}\\times\\vec{b}\\right|}',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'plane-equation',
    title: 'Уравнение плоскости',
    group: 'planes',
    method: 'По трём точкам через нормаль.',
    formulaTex: 'Ax+By+Cz+D=0',
    slots: [threePointPlane('plane', 'Плоскость')],
  },
  {
    kind: 'triangle-area',
    title: 'Площадь треугольника',
    group: 'measures',
    method: 'Через векторное произведение.',
    formulaTex: 'S=\\dfrac{1}{2}\\left|\\overrightarrow{AB}\\times\\overrightarrow{AC}\\right|',
    slots: [{ key: 'tri', label: 'Вершины треугольника', count: 3 }],
  },
  {
    kind: 'tetrahedron-volume',
    title: 'Объём тетраэдра',
    group: 'measures',
    method: 'Через смешанное произведение.',
    formulaTex:
      'V=\\dfrac{1}{6}\\left|\\left(\\overrightarrow{AB},\\overrightarrow{AC},\\overrightarrow{AD}\\right)\\right|',
    slots: [{ key: 'tetra', label: 'Вершины тетраэдра', count: 4 }],
  },
  {
    kind: 'solid-volume',
    title: 'Объём тела',
    group: 'measures',
    method: 'У круглого тела — по радиусу и высоте; у многогранника — разбиением на тетраэдры.',
    formulaTex: 'V_{\\text{цил}}=\\pi r^2h,\\quad V_{\\text{кон}}=\\dfrac{1}{3}\\pi r^2h,\\quad V_{\\text{шара}}=\\dfrac{4}{3}\\pi r^3,\\quad V=\\sum V_{\\text{тетр}}',
    slots: [{ key: 'body', label: 'Тело', count: 1, target: 'figure-or-body', hint: 'многогранник или круглое тело' }],
  },
  {
    kind: 'solid-surface-area',
    title: 'Площадь полной поверхности',
    group: 'measures',
    method: 'У круглого тела — основание и боковая поверхность; у многогранника — сумма площадей граней.',
    formulaTex: 'S_{\\text{цил}}=2\\pi r(r+h),\\quad S_{\\text{кон}}=\\pi r(r+l),\\quad S_{\\text{шара}}=4\\pi r^2,\\quad S=\\sum S_{\\text{грани}}',
    slots: [{ key: 'body', label: 'Тело', count: 1, target: 'figure-or-body', hint: 'многогранник или круглое тело' }],
  },
  {
    kind: 'section',
    title: 'Сечение плоскостью',
    group: 'sections',
    method: 'Плоскость задаётся тремя точками; строится многоугольник сечения и его площадь.',
    formulaTex: 'S=\\dfrac{1}{2}\\left|\\sum\\overrightarrow{P_0P_i}\\times\\overrightarrow{P_0P_{i+1}}\\right|',
    slots: [
      { key: 'target', label: 'Что сечём', count: 1, target: 'figure-or-body' },
      threePointPlane('plane', 'Секущая плоскость'),
    ],
  },
];

export function getTaskSpec(kind: TaskKind): TaskSpec {
  const spec = TASK_SPECS.find((s) => s.kind === kind);
  if (!spec) throw new Error(`Неизвестный тип задачи: ${kind}`);
  return spec;
}

/**
 * What the task measures or cuts, read off its own field: `FIGURE_TARGET` for the
 * polyhedron, a body id for a round body, `null` for a task that has no such field.
 *
 * An empty `figure-or-body` field means the polyhedron — that is the state a figure scene
 * starts in, and every reader of the field spells the default the same way here.
 */
export function taskTarget(kind: TaskKind, slots: Record<string, readonly string[]>): string | null {
  const spec = getTaskSpec(kind).slots.find((slot) => slot.target);
  if (!spec) return null;
  return slots[spec.key]?.[0] ?? (spec.target === 'figure-or-body' ? FIGURE_TARGET : null);
}

/**
 * The answer comes from a round body's own formula rather than from a vector argument on
 * the figure.
 *
 * Three task kinds accept either object. With a cylinder, cone or sphere chosen the
 * coordinate code runs the school formulas of that body (D-091: the displayed argument is
 * the one actually used, so it is labelled «По формулам тела» and offers no comparison).
 * With the polyhedron chosen the very same kinds are ordinary figure tasks and keep the
 * ordinary method list.
 */
export function usesBodyFormulas(kind: TaskKind, target: string | null): boolean {
  if (!target || target === FIGURE_TARGET) return false;
  return kind === 'solid-volume' || kind === 'solid-surface-area' || kind === 'section';
}

/**
 * What a drawing object stands for in a statement: a point, a line (given by two of its
 * points), a plane (given by a face), or a solid.
 *
 * The rule of what a field accepts is written once, here beside the field itself, and is
 * read by both surfaces that fill a field — the click that lands while the field is
 * waiting, and the context-menu entry that names the field. Neither may grow a rule of
 * its own: a vertex must be refused by a plane field in exactly the same words wherever
 * the refusal comes from.
 */
export type StatementRole = 'point' | 'line' | 'plane' | 'body';

/** The field takes an object of this kind. */
export function slotTakes(spec: SlotSpec, role: StatementRole): boolean {
  switch (role) {
    // A solid goes only where a solid is asked for; every other field holds point ids.
    case 'body':
      return spec.target !== undefined;
    // A face fixes a plane and nothing else: a field of three triangle vertices also
    // wants three points, but whoever clicked a quadrilateral face did not mean that.
    case 'plane':
      return Boolean(spec.plane);
    // A line brings both of its ends at once, so it needs room for two.
    case 'line':
      return spec.target === undefined && spec.count >= 2;
    case 'point':
      return spec.target === undefined;
  }
}

/** The field holds everything it waits for. One test of fullness for the whole platform. */
export function slotFilled(spec: SlotSpec, chosen: readonly string[] | undefined): boolean {
  return (chosen?.length ?? 0) >= spec.count;
}
