import { stepDefinedLabels } from './solutionLabels';
import { beforeAll, describe, expect, it } from 'vitest';
import { displayName, plainName } from '../math/format';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vIsZero, vSub } from '../math/vec3';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { getMethodOptions } from './methods';
import { SchoolProof } from './schoolProof';
import { solve } from './solvers';
import { lettersBeforeIntroduction, pointNamesIn } from './schoolFinish';
import type { SolutionMethod, SolutionStep } from './types';
import { atLeast, BOOK } from '../tasks/libraryTier.testSupport';
import { FAST_TIER } from '../test/tier';

/**
 * The words of every generated solution, held to a list of wordings that a mathematics
 * teacher would call wrong or unclear.
 *
 * Reading the texts of the whole task book by eye found the same few sentences again and
 * again: a rule about an edge that is false for half of the faces, a title that calls a
 * derived fact "by the definition of the figure", a refusal that sends the teacher to a
 * method that refuses too. A sentence like that is written once in a generator and shows up
 * in dozens of tasks, so the check sweeps every task of the book by every method the list of
 * methods offers (and every refusal reason of those it marks unavailable) instead of
 * picking examples.
 *
 * The table is a ratchet. `allowed` is how many texts still contain the wording; a change
 * that rewrites a generator lowers it, normally to zero, in the same diff, and a new
 * occurrence anywhere fails the run. The rows of one generator share a `stage` so that a
 * row can be traced back to the change that has to bring it to zero.
 */

type Field = 'title' | 'note' | 'line' | 'refusal';

interface Text {
  /** Task, method, step and field: where the text was found. */
  tag: string;
  field: Field | 'question' | 'answer';
  text: string;
  /** For a refusal: the methods that do answer this task. */
  answering?: ReadonlySet<SolutionMethod>;
}

interface Rule {
  id: string;
  stage: string;
  /** The kind of text the rule reads; `any` reads every text, the question and the answer included. */
  where: Field | 'any';
  /** Either a pattern the wording matches, or a computed check over the text. */
  pattern?: RegExp;
  check?: (text: Text) => boolean;
  /** The methods whose solutions the rule reads; all of them when absent. */
  methods?: readonly SolutionMethod[];
  /** How many texts contain the wording today. */
  allowed: number;
}

/** A method named in the "Choose …" tail of a refusal, by the stem of the word the tail uses. */
const NAMED_METHODS: readonly { stem: RegExp; method: SolutionMethod }[] = [
  { stem: /геометрическ/i, method: 'synthetic' },
  { stem: /следов/i, method: 'traces' },
  { stem: /координатно/i, method: 'coordinate' },
  { stem: /объ[её]м/i, method: 'volume' },
];

/** A refusal recommends a method that refuses these data too. */
function namesRefusingMethod({ text, answering }: Text): boolean {
  if (!answering) return false;
  for (const tail of text.matchAll(/[Вв]ыберите([^.]*)\./g)) {
    for (const { stem, method } of NAMED_METHODS) {
      if (stem.test(tail[1]) && !answering.has(method)) return true;
    }
  }
  return false;
}

const RULES: readonly Rule[] = [
  // A1: statements that are false or ambiguous as worded.
  {
    id: 'edge-face-generic',
    stage: 'A1',
    where: 'note',
    pattern: /плоскости грани, в которой оно не лежит|Ребро, не лежащее в грани/,
    allowed: 0,
  },
  { id: 'opposite-face', stage: 'A1', where: 'note', pattern: /рёбрам противоположной грани/, allowed: 0 },
  { id: 'by-definition-title', stage: 'A1', where: 'title', pattern: /по определению фигуры/, allowed: 0 },
  { id: 'chord-symmetry', stage: 'A1', where: 'note', pattern: /симметричные относительно одной оси/, allowed: 0 },
  { id: 'face-plane-vertices', stage: 'A1', where: 'note', pattern: /не содержит других его вершин/, allowed: 0 },
  { id: 'parallel-rays', stage: 'A1', where: 'note', pattern: /параллельными лучами/, allowed: 0 },
  { id: 'independent-sides', stage: 'A1', where: 'note', pattern: /Три стороны найдены независимо/, allowed: 0 },
  { id: 'prism-or-pyramid', stage: 'A1', where: 'note', pattern: /призмы или высота правильной пирамиды|доказана, а не взята/, allowed: 0 },
  // A2: garbled text and trace wording. A control character is a LaTeX command lost to a
  // string escape (`\ne` became a line break and an "e").
  { id: 'control-chars', stage: 'A2', where: 'any', pattern: /[\n\t\r\v\f\b]/, allowed: 0 },
  // A refusal is worded after solving (`wordRefusal`); a private-use placeholder that reaches the reader was never worded.
  { id: 'unworded-refusal', stage: 'A3', where: 'any', pattern: /[\uE000-\uF8FF]/u, allowed: 0 },
  { id: 'hourglass', stage: 'A2', where: 'title', pattern: /Песочные часы/, allowed: 0 },
  // The free term of a plane equation is a lowercase d: D is a vertex of the figure in most of the library.
  { id: 'free-term-named-D', stage: 'B1', where: 'line', pattern: /[xyz]\s*[+-]\s*D\s*=\s*0/, allowed: 0 },
  { id: 'script-P', stage: 'A2', where: 'line', pattern: /\\mathcal P/, allowed: 0 },
  // Wording that describes the program or the bookkeeping instead of the mathematics of the step.
  { id: 'ratio-written-in-equality', stage: 'B1', where: 'note', pattern: /записано в равенстве/, allowed: 0 },
  {
    id: 'program-describing-note',
    stage: 'B1',
    where: 'note',
    pattern: /Грани найдены по вершинам|не выписываем|координаты находим здесь/,
    allowed: 0,
  },
  {
    id: 'right-angle-title-prose',
    stage: 'B1',
    where: 'title',
    pattern: /^Прямой угол у |^Положение основания высоты|^Подобие треугольников$/,
    allowed: 0,
  },
  { id: 'vertex-of-figure', stage: 'A2', where: 'note', pattern: /— вершина фигуры/, allowed: 0 },
  // A4: derivations that lean on the school programme or on an undefined parameter.
  { id: 'school-programme', stage: 'A4', where: 'any', pattern: /школьной программ|школьными средствами|школьными теоремами/, allowed: 0 },
  { id: 'sign-t', stage: 'A4', where: 'note', pattern: /знак t/, allowed: 0 },
  // A point on a line is placed by the ratio of segments (`BK = 2·BM`), never by a parameter the class has not met
  // (the coordinate and the trace method define their own `t`).
  {
    id: 'share-parameter',
    stage: 'A3',
    where: 'any',
    methods: ['synthetic', 'volume'],
    pattern: /так как (?:0 < )?t [<>]|\|t\s*[-−]\s*q\||^t=|\\quad q=/,
    allowed: 0,
  },
  // The cosine rule is the only derivation of a length along a line: no step names the share `t`.
  // The median step (a point that is the midpoint of the third side) legitimately says that the cosines of the adjacent angles at the midpoint are opposite; for a midpoint named K that sentence must not count as Stewart's.
  { id: 'stewart', stage: 'A4', where: 'any', pattern: /Стюарт|t < 0 или t > 1/, allowed: 0 },
  // A3: refusals describe the platform, never the program, and never send to a dead end.
  {
    id: 'refusal-internals',
    stage: 'A3',
    where: 'refusal',
    pattern:
      /не знает свойств|не шаблоном|правильных призмы|за \d+ шаг|направления следа нет|не решает задачи на построение|по трём точкам/,
    allowed: 0,
  },
  { id: 'refusal-dead-end', stage: 'A3', where: 'refusal', check: namesRefusingMethod, allowed: 0 },
  // B1: a degenerate configuration argued as a general one prints a segment `CC` or a vector `BB`.
  // The pattern is the one of the plan, with the brace taken out of the look-behind so that
  // `\overrightarrow{BB}` is caught too.
  { id: 'incidence-letters', stage: 'B1', where: 'line', pattern: /(?<![A-Za-z_\\])([A-Z](?:_\{\d+\})?)\1(?![A-Za-z_{\d])/, allowed: 0 },
  // C1: coordinate notation.
  { id: 'mathrm-sub', stage: 'C1', where: 'line', pattern: /\\mathrm\{(base|top|lat)\}/, allowed: 0 },
  { id: 'tan', stage: 'C1', where: 'line', pattern: /\\(tan|cot)\b/, allowed: 0 },
  { id: 'plane-letters', stage: 'C1', where: 'any', pattern: /Коэффициенты A, B, C|A x_0/, allowed: 0 },
  { id: 'integer-normal', stage: 'C1', where: 'note', pattern: /нормали нет целых координат/, allowed: 0 },
  { id: 'area-vector', stage: 'C1', where: 'title', pattern: /Вектор площади/, allowed: 0 },
  { id: 'body-jargon', stage: 'C1', where: 'title', pattern: /Радиус тела|Базис тела|Смещения точки/, allowed: 0 },
  { id: 'vertex-count', stage: 'C1', where: 'note', pattern: /вершин: \d|известны точно|это просто/, allowed: 0 },
  // No `\b` next to Cyrillic: the escape of JavaScript sees only ASCII letters as word characters.
  {
    id: 'ru-agreement',
    stage: 'C1',
    where: 'note',
    pattern: /(?<!\d)(?:[2-4]|[2-9][2-4]) (вершин|рёбер|граней|сторон)(?![а-яё])/,
    allowed: 0,
  },
  // B2: the lines, the plane and the angle an argument reads are named, not described.
  {
    id: 'angle-unnamed',
    stage: 'B2',
    where: 'note',
    pattern:
      /равен углу прямой с её ортогональной проекцией|Первая прямая перпендикулярна двум пересекающимся|Среди них есть две пересекающиеся прямые/,
    allowed: 0,
  },
  // B3: a face centre is the meeting of the diagonals of this face, whatever polygon the face is.
  {
    id: 'face-centre-generic',
    stage: 'B3',
    where: 'note',
    pattern: /Центр параллелограмма — точка пересечения диагоналей\. У правильного многоугольника/,
    allowed: 0,
  },
  // G7: the refusal of a construction task says what the trace method does, not what the geometric method does not show.
  {
    id: 'construction-refusal',
    stage: 'G7',
    where: 'refusal',
    pattern: /Построение по шагам на гранях фигуры геометрическое решение|площадки пока не показывает/,
    allowed: 0,
  },
  // 6C: a tetrahedron given by its six edges gets a height out of the edges; the old fixed refusal is gone.
  { id: 'six-edge-fixed-tail', stage: '6C', where: 'refusal', pattern: /высоту тетраэдра из шести рёбер/, allowed: 0 },
  // C2: terms that are not school terms.
  {
    id: 'jargon-school',
    stage: 'C2',
    where: 'any',
    pattern:
      /Параллельное перенесение|Доля перпендикуляра|Плоскость двух перпендикуляров|ненулевым коэффициентом|Общего подобия|грани-параллелограмма|на отрезках фигуры/,
    allowed: 0,
  },
  // 6A: angle answers use the school spelling arctg, never arctan.
  { id: 'arctan-spelling', stage: '6A', where: 'any', pattern: /\\arctan|\\operatorname\{arctan\}|\\arctg/, allowed: 0 },
  // C1 (rigor 3): a perpendicular is drawn and argued before a ratio of "altitudes" leans on it. The retired wording said the right triangles are similar because "perpendiculars to a plane are parallel" without ever drawing the perpendicular from the point, and named its foot in the proportion first.
  {
    id: 'altitudes-before-perpendicular',
    stage: 'C1',
    where: 'note',
    pattern: /Перпендикуляры к плоскости параллельны, поэтому два невырожденных|Их высоты относятся как заданные отрезки/,
    allowed: 0,
  },
  // 7C: the trace method measures a section from the vertices its construction located, each by one lemma about its trace. The cutting plane written as an equation and an edge crossed with it remain only for a vertex no lemma reaches (a plane through arbitrary points of a hexagonal prism: `sectionVertexRatios.test.ts`); no task of the book has one (the plane's normal is also the title of the plane-equation tasks, so it is not matched).
  {
    id: 'trace-plane-equation',
    stage: '7C',
    where: 'title',
    methods: ['traces'],
    pattern: /^(Секущая плоскость|Пересечение с ребром .+|Вершины сечения на рёбрах)$/,
    allowed: 0,
  },
  // R3-B: a length is found by the fact in plain sight. The cosine rule over a cosine of 0, 1/2 or √3/2 computed from three sides
  // rediscovers a right angle of a face or the 60° of an equilateral triangle that the figure states; Pythagoras (a right angle),
  // the equilateral triangle, or the box the two points span gives the same number in one step (`schoolProof.ts`, `plainSightLengths.test.ts`).
  {
    id: 'cosine-of-plain-sight',
    stage: 'R3-B',
    where: 'line',
    pattern: /^\\cos\\angle [^=]+=.*=(?:0|\\dfrac\{1\}\{2\}|\\dfrac\{\\sqrt\{3\}\}\{2\})$/,
    allowed: 0,
  },
  // R3-B: the geometric method does not speak the coordinate method's shares: a box dimension is a part of an edge, said in words.
  {
    id: 'coordinate-share-jargon',
    stage: 'R3-B',
    where: 'any',
    methods: ['synthetic', 'traces'],
    pattern: /\\left\|[^|]*\\right\|\\,[A-Z]|разност[ьи] (?:их )?долей|отстоят от одной грани/,
    allowed: 0,
  },
  // R3-B: a quotient by a whole number is written `… : 2`, never `… : (2)`.
  { id: 'colon-by-bracketed-number', stage: 'R3-B', where: 'line', pattern: /: \\left\(\d+\\right\)/, allowed: 0 },
  // R3-B: a sentence of a generator names the figure in front of the class, not every figure the generator serves.
  {
    id: 'template-leak',
    stage: 'R3-B',
    where: 'note',
    pattern: /прямоугольного параллелепипеда или основания прямой призмы|квадрата хорды основания|сумме квадрата хорды/,
    allowed: 0,
  },
  // R3-A: where a section vertex lies is argued by one lemma about the trace that drew it, with the points introduced and the figure not "attached".
  { id: 'attach-solid', stage: 'R3-A', where: 'any', pattern: /Пристроим/, allowed: 0 },
  // A point outside the figure is in the plane of a face, not "in the face"; the projection goes onto that plane.
  {
    id: 'face-not-plane',
    stage: 'R3-A',
    where: 'note',
    pattern: /лежит в грани[^.]*(проектировании на неё|след α на грани ей)/,
    allowed: 0,
  },
  // The ratio comes from the lemma that was used: similar triangles, a parallelogram, or both, and the note says which.
  { id: 'ratio-by-similarity-generic', stage: 'R3-A', where: 'note', pattern: /отношение найдено подобием\./, allowed: 0 },
  // One point is not «points»: a table of one point and the note of a table of several.
  { id: 'plural-one-point', stage: 'R3-A', where: 'title', pattern: /^Координаты точек [^,]+$/, allowed: 0 },
  { id: 'plural-one-point-note', stage: 'R3-A', where: 'note', pattern: /^У точек [^,]+ одинакова/, allowed: 0 },
  // A formula of a note names the letters of its own segment, not the generic `a + t(b − a)` of a point X.
  { id: 'generic-letters', stage: 'R3-A', where: 'note', pattern: /Точка на прямой имеет вид|Подставляем X = a \+ t/, allowed: 0 },
  // A trace parallel to a line that lies in a parallel face is parallel to the line of intersection because a line parallel to two intersecting planes is: the note says so.
  {
    id: 'parallel-face-unnamed',
    stage: 'R3-A',
    where: 'note',
    pattern: /параллельной грани [^)]*\), поэтому след α на плоскости грани/,
    allowed: 0,
  },
  // Textbook audit (sections): a point of a trace on the line of an edge is shown by the meeting of the trace with that line, and an
  // extension point is said to lie on the line, not circularly «D₁ ∈ DX» (it claims that the end of the edge lies between the start and the point it is meant to place).
  {
    id: 'extension-membership-circular',
    stage: 'T1',
    where: 'line',
    pattern: /^[A-Z](?:_\{\d\})?\\in [A-Z](?:_\{\d\})?X(?:\\subset|$)/,
    allowed: 0,
  },
  {
    id: 'trace-meeting-asserted',
    stage: 'T1',
    where: 'line',
    methods: ['traces', 'synthetic'],
    pattern: /^P(?:_\{\d\})?\\in [A-Z](?:_\{\d\})?[A-Z](?:_\{\d\})?$/,
    allowed: 0,
  },
  // The answer line of a regular polygon states the equal angles beside the equal sides: equal sides alone do not make it regular.
  {
    id: 'regular-answer-sides-only',
    stage: 'T1',
    where: 'line',
    check: ({ tag, text }) =>
      tag.endsWith('/answer-tex') &&
      !tag.includes('polyhedron-kind') &&
      /^[A-Z](?:_\{\d\})?[A-Z](?:_\{\d\})?=[^,]*\\ldots=[A-Z](?:_\{\d\})?[A-Z](?:_\{\d\})?$/.test(text),
    allowed: 0,
  },
  // The centre of a face or of a figure is the mean of the vertices for the reason of that figure, not for «a regular polygon or a regular tetrahedron» in general.
  {
    id: 'centre-premise-generic',
    stage: 'T1',
    where: 'note',
    pattern: /в правильном многоугольнике и правильном тетраэдре центр совпадает/,
    allowed: 0,
  },
  // Textbook audit (sections, wording): a note says what the mathematics does, not what the program does; an evaluation is not
  // repeated after a value that already reads as the result; a plane boundary is written with school notation, not ∂.
  { id: 'program-narration', stage: 'T2', where: 'note', pattern: /находим здесь|а не берём готовыми/, allowed: 0 },
  { id: 'repeated-value', stage: 'T2', where: 'line', pattern: /^[a-z]=(\\dfrac\{\d+\}\{\d+\})=\1$/, allowed: 0 },
  { id: 'boundary-notation', stage: 'T2', where: 'line', pattern: /\\partial\(/, allowed: 0 },
];

let texts: Text[] = [];
/** Every solution of the sweep with its steps, for the checks that read a whole solution and not one text. */
interface Swept {
  tag: string;
  id: string;
  method: SolutionMethod;
  kind: string;
  steps: SolutionStep[];
  scene: ReadonlySet<string>;
}
let swept: Swept[] = [];
let sweptTasks = 0;
let sweptSolutions = 0;
let refusals = 0;

/** Every task of the book by every method the list offers: the texts of the answers and the reasons of the refusals. */
function sweep(): void {
  texts = [];
  swept = [];
  for (const task of BOOK) {
    const { input } = libraryInput(task);
    const options = getMethodOptions(task.kind, input);
    const answering = new Set(options.filter((option) => option.available).map((option) => option.method));
    sweptTasks += 1;
    for (const option of options) {
      const where = `${task.id}/${option.method}`;
      if (!option.available) {
        refusals += 1;
        texts.push({ tag: `${where}/refusal`, field: 'refusal', text: option.reason ?? '', answering });
        continue;
      }
      const result = solve(task.kind, { ...input, method: option.method, scale: null });
      if (!result.ok) throw new Error(`${where}: the list offers a method that refuses: ${result.error}`);
      sweptSolutions += 1;
      const { solution } = result;
      swept.push({
        tag: where,
        id: task.id,
        method: option.method,
        kind: task.kind,
        steps: solution.steps,
        scene: new Set((input.allPoints ?? []).map((point) => plainName(point.name))),
      });
      texts.push({ tag: `${where}/question`, field: 'question', text: solution.question });
      if (solution.answerText) texts.push({ tag: `${where}/answer`, field: 'answer', text: solution.answerText });
      texts.push({ tag: `${where}/answer-tex`, field: 'line', text: solution.answerTex });
      solution.steps.forEach((step, index) => {
        const at = `${where}/step ${index + 1}`;
        texts.push({ tag: `${at}/title`, field: 'title', text: step.title });
        step.lines.forEach((line, i) => texts.push({ tag: `${at}/line ${i + 1}`, field: 'line', text: line }));
        if (step.note) texts.push({ tag: `${at}/note`, field: 'note', text: step.note });
      });
    }
  }
}

function offenders(rule: Rule): Text[] {
  return texts.filter((entry) => {
    if (rule.where !== 'any' && entry.field !== rule.where) return false;
    if (rule.methods && !rule.methods.includes(entry.tag.split('/')[1] as SolutionMethod)) return false;
    return rule.pattern ? rule.pattern.test(entry.text) : rule.check!(entry);
  });
}

describe('rigor lint over every solution and every refusal of the task book', () => {
  beforeAll(sweep, 120_000);

  it('sweeps the whole book', () => {
    expect(sweptTasks).toBe(BOOK.length);
    expect(sweptSolutions).toBeGreaterThan(atLeast(400));
    expect(refusals).toBeGreaterThan(atLeast(50));
    expect(texts.length).toBeGreaterThan(atLeast(10_000));
  });

  it.each(RULES.map((rule) => [rule.id, rule] as const))('%s occurs in exactly the allowed number of texts', (_id, rule) => {
    const found = offenders(rule);
    const first = found
      .slice(0, 10)
      .map((entry) => `  ${entry.tag}: ${entry.text.slice(0, 160).replace(/\n/g, '⏎')}`)
      .join('\n');
    // A sample of the book can only find fewer of the allowed texts than the whole of it.
    const expectation = expect(found.length, `${rule.id} (stage ${rule.stage}): ${found.length} found, ${rule.allowed} allowed\n${first}`);
    if (FAST_TIER) expectation.toBeLessThanOrEqual(rule.allowed);
    else expectation.toBe(rule.allowed);
  });
});

/**
 * Checks over a whole section solution (the synthetic and the trace method), not over one text: a defect of the
 * order or the repeats of an argument is invisible to a pattern. Ratchets: `allowed` is today's count, ideally 0.
 */
describe('the steps of a section solution, read as a whole', () => {
  const sections = (): Swept[] =>
    swept.filter(
      (entry) => (entry.kind === 'section' || entry.kind === 'section-kind') && (entry.method === 'synthetic' || entry.method === 'traces'),
    );
  /** The steps that draw the construction and derive the places of its points. */
  const construction = (step: SolutionStep): boolean =>
    /^(traces-(face|section|through|continue|close)|trace-similarity|trace-vertex|planar-|segment-plane|section-ratio)/.test(step.id);

  it('knows an introduction from a use: the auxiliary point X of a trace the route replaced is a letter nothing introduced', () => {
    const step = (id: string, lines: string[], extra: Partial<SolutionStep> = {}): SolutionStep => ({
      id,
      title: id,
      lines,
      cues: [],
      ...extra,
    });
    const scene = new Set(['A', 'A1', 'D', 'D1', 'K', 'L', 'M']);
    // The place of P₁ is argued by a triangle on an auxiliary X that no step of the construction ever introduced.
    const unintroduced = [
      step('traces-face-1', ['K\\in A_{1}D_{1}', '\\alpha\\cap(AA_{1}D_{1}D)=KP_{1}', 'P_{1}\\in AD']),
      step('planar-similar-1', ['\\triangle XDM\\sim\\triangle XD_{1}L']),
    ];
    expect(lettersBeforeIntroduction(unintroduced, scene)).toEqual(['X']);
    const introduced = [
      step('traces-face-1', ['K\\in A_{1}D_{1}', 'D_{1}\\in DX', '\\alpha\\cap(AA_{1}D_{1}D)=KX']),
      step('planar-similar-1', ['\\triangle XDM\\sim\\triangle XD_{1}L']),
      step('traces-face-2', ['KX\\cap AD=P_{1}']),
    ];
    expect(lettersBeforeIntroduction(introduced, scene)).toEqual([]);
    expect(lettersBeforeIntroduction([step('s', ['AP_{1}=1'], { defines: 'P₁' })], scene)).toEqual([]);
    expect(lettersBeforeIntroduction([step('s', ['AP_{1}=1'])], new Set(['A']))).toEqual(['P1']);
    // The letters of a name are read one by one: the `P` of `KP_{1}` is a letter although a `K` stands before it.
    expect(pointNamesIn('KP_{1}\\parallel A_{1}B')).toEqual(['K', 'P1', 'A1', 'B']);
  });

  it('writes no letter of the construction before a step has introduced it', () => {
    const found: string[] = [];
    for (const entry of sections()) {
      // A prime names the meeting of a trace with an edge's line inside the step that proves it is a vertex: it needs no step before it.
      const early = lettersBeforeIntroduction(entry.steps.filter(construction), entry.scene).filter((letter) => !letter.endsWith("'"));
      if (early.length > 0) found.push(`${entry.tag}: ${early.join(', ')}`);
    }
    expect(found, found.join('\n')).toEqual([]);
  });

  /** A triangle pair as a set: `\triangle ABC\sim\triangle DEF` and `\triangle FED=\triangle CBA` are the same claim. */
  const pairsOf = (step: SolutionStep): string[] =>
    step.lines.flatMap((line) => {
      const match = /^\\triangle ([^\\]+)(?:\\sim|=)\\triangle ([^\\]+)$/.exec(line);
      if (!match) return [];
      const sorted = (tex: string): string => [...pointNamesIn(tex)].sort().join('');
      return [[sorted(match[1]), sorted(match[2])].sort().join('|')];
    });

  const PAIRS_ALLOWED = 0;
  it('proves one pair of triangles similar once', () => {
    const found: string[] = [];
    for (const entry of sections()) {
      const seen = new Map<string, number>();
      entry.steps.forEach((step, index) => {
        for (const pair of pairsOf(step)) {
          if (seen.has(pair)) found.push(`${entry.tag}: steps ${seen.get(pair)! + 1} and ${index + 1} prove ${pair}`);
          else seen.set(pair, index);
        }
      });
    }
    const expectation = expect(found.length, found.join('\n'));
    if (FAST_TIER) expectation.toBeLessThanOrEqual(PAIRS_ALLOWED);
    else expectation.toBe(PAIRS_ALLOWED);
  });

  /** A formula worth reading twice is a repeat when it stands on a line of two steps; the plane and the closing polygon are the frame of the argument. */
  const REPEATABLE = /^\\alpha|^\\vec e|^[A-Z](?:_\{\d\})?=\(|\\subset\\alpha|\\parallel\s*\\alpha|^\\cos|^S|^p=|^h|^t=/;
  const repeats = (): string[] => {
    const found: string[] = [];
    for (const entry of sections()) {
      const at = new Map<string, number>();
      entry.steps.forEach((step, index) => {
        if (/^traces-close$|^section-kind$/.test(step.id)) return;
        for (const line of step.lines) {
          if (line.length < 14 || REPEATABLE.test(line) || !/[=\\]/.test(line)) continue;
          const first = at.get(line);
          if (first !== undefined && first !== index)
            found.push(`${entry.tag}: ${line.slice(0, 60)} (steps ${first + 1} and ${index + 1})`);
          else at.set(line, index);
        }
      });
    }
    return found;
  };
  it('prints no formula on the lines of two steps', () => {
    const found = repeats();
    // A sample of the book can only find fewer of the allowed repeats than the whole of it.
    const expectation = expect(found.length, found.join('\n'));
    if (FAST_TIER) expectation.toBeLessThanOrEqual(REPEATED_LINES_ALLOWED);
    else expectation.toBe(REPEATED_LINES_ALLOWED);
  });

  it('gives a line that says a side or an angle differs, for every negative property a kind step claims', () => {
    const found: string[] = [];
    for (const entry of swept.filter((one) => one.kind === 'section-kind')) {
      const step = entry.steps.find((one) => one.id === 'section-kind');
      if (!step?.note || !/не равны|не перпендикулярн|ни один угол не прямой/.test(step.note)) continue;
      if (!entry.steps.some((one) => one.lines.some((line) => /\\ne|\\nparallel/.test(line)))) found.push(entry.tag);
    }
    expect(found, found.join('\n')).toEqual([]);
  });

  it('writes a point on the line of an edge as lying on the edge only when it does', () => {
    const found: string[] = [];
    for (const entry of sections()) {
      for (const [index, step] of entry.steps.entries()) {
        for (const line of step.lines) {
          // «X\in DD_{1}» claims the segment; a point beyond an end is written «D_{1}\in DX».
          const match = /^([A-Z](?:_\{\d\})?)\\in ([A-Z](?:_\{\d\})?[A-Z](?:_\{\d\})?)(?:\\subset|$)/.exec(line);
          if (!match) continue;
          const [, point, edge] = match;
          const ends = pointNamesIn(edge);
          if (ends.length === 2 && ends.includes(plainName(point.replace(/_\{(\d)\}/, '$1'))))
            found.push(`${entry.tag}/${index + 1}: ${line}`);
        }
      }
    }
    expect(found, found.join('\n')).toEqual([]);
  });

  it('meets the numbered corners P₁, P₂, … of a coordinate solution in the order of the polygon', () => {
    const found: string[] = [];
    for (const entry of swept.filter((one) => (one.kind === 'section' || one.kind === 'section-kind') && one.method === 'coordinate')) {
      const order: number[] = [];
      for (const step of entry.steps)
        for (const match of [step.title, ...step.lines, step.note ?? ''].join('\n').matchAll(/P_\{(\d)\}|P([₁-₉])/g)) {
          const number = match[1] ? Number(match[1]) : '₀₁₂₃₄₅₆₇₈₉'.indexOf(match[2]);
          if (!order.includes(number)) order.push(number);
        }
      if (order.some((number, index) => index > 0 && number < order[index - 1])) found.push(`${entry.tag}: ${order.join(',')}`);
    }
    expect(found, found.join('\n')).toEqual([]);
  });
});

describe('the points a solution introduces', () => {
  it('introduces a letter once in a solution, whatever the method', () => {
    expect(swept.length).toBeGreaterThan(100);
    const found: string[] = [];
    for (const entry of swept) {
      if (entry.kind === 'section' || entry.kind === 'section-kind') continue;
      const seen = new Map<string, number>();
      entry.steps.forEach((step, index) => {
        for (const letter of stepDefinedLabels(step)) {
          if (seen.has(letter)) found.push(`${entry.tag}: ${letter} is introduced by steps ${seen.get(letter)! + 1} and ${index + 1}`);
          else seen.set(letter, index);
        }
      });
    }
    expect(found, found.join('\n')).toEqual([]);
  });
});

/** The repeats that remain are older than the vertex-position work (a right angle stated by two steps, a share said in two standalone steps); a fix lowers the count in the same diff. */
const REPEATED_LINES_ALLOWED = 11;

/** The rules read what they are meant to read: each wording is caught, and its corrected form is not. */
describe('the patterns of the lint', () => {
  const rule = (id: string) => RULES.find((candidate) => candidate.id === id)!;
  const hits = (id: string, text: string, field: Text['field'] = 'line', answering?: ReadonlySet<SolutionMethod>) => {
    const r = rule(id);
    return r.pattern ? r.pattern.test(text) : r.check!({ tag: 'sample', field, text, answering });
  };

  it('catches a doubled letter of a degenerate segment or vector and nothing else', () => {
    expect(hits('incidence-letters', 'd=CC=0')).toBe(true);
    expect(hits('incidence-letters', '\\overrightarrow{BB}=(0;0;0)')).toBe(true);
    expect(hits('incidence-letters', 'A_{1}A_{1}')).toBe(true);
    expect(hits('incidence-letters', 'AB=BC')).toBe(false);
    expect(hits('incidence-letters', 'CC_{1}=6')).toBe(false);
    expect(hits('incidence-letters', 'ABB_{1}')).toBe(false);
  });

  it('catches a free term named D and not one named d', () => {
    expect(hits('free-term-named-D', 'x+y-z+D=0')).toBe(true);
    expect(hits('free-term-named-D', 'B: 4+0-0+D=0')).toBe(false);
    expect(hits('free-term-named-D', 'x+y-z+d=0')).toBe(false);
    expect(hits('free-term-named-D', 'x+y-z-4=0')).toBe(false);
  });

  it('catches notes that describe the program and titles that name no result', () => {
    expect(hits('ratio-written-in-equality', 'Отношение BK : BM записано в равенстве.', 'note')).toBe(true);
    expect(hits('ratio-written-in-equality', 'Отношение BK : BM равно 2 : 3.', 'note')).toBe(false);
    expect(hits('program-describing-note', 'Уравнение плоскости не выписываем: коэффициенты не сокращаются.', 'note')).toBe(true);
    expect(hits('program-describing-note', 'Плоскость задаётся уравнением 2x + z = 0.', 'note')).toBe(false);
    expect(hits('right-angle-title-prose', 'Прямой угол у основания AB к MB', 'title')).toBe(true);
    expect(hits('right-angle-title-prose', 'Подобие треугольников', 'title')).toBe(true);
    expect(hits('right-angle-title-prose', 'AB ⊥ MB', 'title')).toBe(false);
    expect(hits('right-angle-title-prose', 'Средняя линия MN треугольника ABC', 'title')).toBe(false);
  });

  it('catches a control character left by a lost backslash', () => {
    expect(hits('control-chars', 'O_{4}O_{3}\ne O_{3}O_{1}')).toBe(true);
    expect(hits('control-chars', 'O_{4}O_{3}\\ne O_{3}O_{1}')).toBe(false);
  });

  it('catches a refusal tail left unworded', () => {
    expect(hits('unworded-refusal', 'Нет решения.\uE000section\uE001synthetic\uE002', 'refusal')).toBe(true);
    expect(hits('unworded-refusal', 'Нет решения. Выберите метод следов.', 'refusal')).toBe(false);
  });

  it('catches a Russian agreement slip: two to four take the singular genitive', () => {
    expect(hits('ru-agreement', 'У многогранника 4 вершин')).toBe(true);
    expect(hits('ru-agreement', 'У многогранника 6 рёбер')).toBe(false);
    expect(hits('ru-agreement', 'У многогранника 24 граней')).toBe(true);
    expect(hits('ru-agreement', 'У многогранника 12 граней')).toBe(false);
  });

  it('catches a parameter of a point on a line, and not the ratio of segments', () => {
    expect(hits('share-parameter', 't=2')).toBe(true);
    expect(hits('share-parameter', 't=\\dfrac{2}{3},\\quad q=\\dfrac12')).toBe(true);
    expect(hits('share-parameter', 'Точка K лежит на прямой BM за точкой M: так как t > 1, расстояние BK равно t·BM.', 'note')).toBe(true);
    expect(hits('share-parameter', 'Точка P лежит на отрезке DS: так как 0 < t < 1, расстояние DP равно t·DS.', 'note')).toBe(true);
    expect(hits('share-parameter', 'BK=2\\,BM')).toBe(false);
    expect(hits('share-parameter', 'Отношение BK : BM записано в равенстве.', 'note')).toBe(false);
  });

  it('catches a cosine computed for the angle of a right angle or an equilateral triangle, and not another', () => {
    expect(hits('cosine-of-plain-sight', '\\cos\\angle MA_{1}D_{1}=\\dfrac{9+36-45}{2\\cdot 3\\cdot 6}=0')).toBe(true);
    expect(hits('cosine-of-plain-sight', '\\cos\\angle LBC=\\dfrac{27+36-9}{2\\cdot 3\\sqrt{3}\\cdot 6}=\\dfrac{\\sqrt{3}}{2}')).toBe(true);
    expect(hits('cosine-of-plain-sight', '\\cos\\angle P_{3}AB=\\dfrac{9+36-27}{2\\cdot 3\\cdot 6}=\\dfrac{1}{2}')).toBe(true);
    expect(hits('cosine-of-plain-sight', '\\cos\\angle KAD=\\dfrac{52+36-40}{2\\cdot 2\\sqrt{13}\\cdot 6}=\\dfrac{2\\sqrt{13}}{13}')).toBe(
      false,
    );
    expect(hits('cosine-of-plain-sight', '\\cos\\varphi=\\dfrac{DB}{DB_{1}}=\\dfrac{1}{2}')).toBe(false);
  });

  it('catches the shares of the coordinate method in a geometric step', () => {
    expect(hits('coordinate-share-jargon', '\\left|0-\\dfrac{1}{2}\\right|\\,AB=\\dfrac{1}{2}\\,AB')).toBe(true);
    expect(
      hits('coordinate-share-jargon', 'Измерение вдоль ребра — разность долей, на которых K и M отстоят от одной грани.', 'note'),
    ).toBe(true);
    expect(hits('coordinate-share-jargon', 'Расстояние между ними равно разности их долей, умноженной на длину AB.', 'note')).toBe(true);
    expect(hits('coordinate-share-jargon', '\\left|\\vec{u}\\right|=\\sqrt{8112}')).toBe(false);
    expect(hits('coordinate-share-jargon', 'Измерение вдоль ребра — расстояние между проекциями точек на него.', 'note')).toBe(false);
  });

  it('catches a quotient by a bracketed whole number and not by a bracketed expression', () => {
    expect(hits('colon-by-bracketed-number', '\\left(\\dfrac{153}{4}+\\dfrac{9}{4}\\right) : \\left(2\\right)-\\dfrac{36}{4}')).toBe(true);
    expect(hits('colon-by-bracketed-number', '6\\sqrt{3} : \\left(2\\sqrt{7}\\right)')).toBe(false);
    expect(hits('colon-by-bracketed-number', '\\left(\\dfrac{153}{4}+\\dfrac{9}{4}\\right) : 2')).toBe(false);
  });

  it('catches a sentence written for another figure than the one in front of the class', () => {
    expect(
      hits('template-leak', 'Противоположные грани прямоугольного параллелепипеда или основания прямой призмы параллельны.', 'note'),
    ).toBe(true);
    expect(hits('template-leak', 'квадрат наклонной равен сумме квадрата хорды основания и квадрата высоты.', 'note')).toBe(true);
    expect(hits('template-leak', 'Противоположные грани куба параллельны.', 'note')).toBe(false);
    expect(hits('template-leak', 'квадрат наклонной равен сумме квадрата стороны основания и квадрата высоты.', 'note')).toBe(false);
  });

  it('catches a proportion of altitudes whose perpendicular was never drawn, and not the drawn one', () => {
    expect(
      hits(
        'altitudes-before-perpendicular',
        'Один конец отрезка лежит в плоскости. Перпендикуляры к плоскости параллельны, поэтому два невырожденных прямоугольных треугольника подобны.',
        'note',
      ),
    ).toBe(true);
    expect(
      hits(
        'altitudes-before-perpendicular',
        'Через M проводим прямую, параллельную SO: она пересекает прямую AO в точке H. Прямая MH параллельна перпендикуляру SO, поэтому тоже перпендикулярна плоскости ABC. Прямоугольные треугольники AMH и ASO подобны (по общему углу при A), значит, MH : SO = AM : AS.',
        'note',
      ),
    ).toBe(false);
  });

  it('catches the wordings of the vertex-position fixes and not their corrected forms', () => {
    expect(hits('attach-solid', 'Пристроим такой же куб: G — его вершина.', 'note')).toBe(true);
    expect(hits('attach-solid', 'Она пересекает прямую AD в точке E.', 'note')).toBe(false);
    expect(hits('face-not-plane', 'D лежит в грани ABCD, поэтому при проектировании на неё остаётся на месте.', 'note')).toBe(true);
    expect(
      hits('face-not-plane', 'D лежит в плоскости грани ABCD, поэтому при проектировании на эту плоскость остаётся на месте.', 'note'),
    ).toBe(false);
    expect(
      hits('ratio-by-similarity-generic', 'P₁ — точка пересечения следа α в грани с отрезком AB; отношение найдено подобием.', 'note'),
    ).toBe(true);
    expect(
      hits(
        'ratio-by-similarity-generic',
        'P₁ — точка пересечения следа α в грани с отрезком AB; отношение найдено из параллелограмма.',
        'note',
      ),
    ).toBe(false);
    expect(hits('plural-one-point', 'Координаты точек K₂₈', 'title')).toBe(true);
    expect(hits('plural-one-point', 'Координаты точек A, B', 'title')).toBe(false);
    expect(hits('plural-one-point', 'Координаты точки K₂₈', 'title')).toBe(false);
    expect(hits('plural-one-point-note', 'У точек K₂₈ одинакова координата z = 4', 'note')).toBe(true);
    expect(hits('plural-one-point-note', 'У точек A, B одинакова координата z = 4', 'note')).toBe(false);
    expect(hits('generic-letters', 'Точка на прямой имеет вид A + t(B − A).', 'note')).toBe(true);
    expect(hits('generic-letters', 'Подставляем X = a + t·(b − a) в f(X) = 0', 'note')).toBe(true);
    expect(hits('generic-letters', 'Точка K отрезка AB имеет вид A + t(B − A).', 'note')).toBe(false);
    expect(
      hits(
        'parallel-face-unnamed',
        'прямая BC лежит в плоскости грани, параллельной грани AA₁D₁D (противоположные грани куба), поэтому след α на плоскости грани ABCD параллелен BC',
        'note',
      ),
    ).toBe(true);
    expect(
      hits(
        'parallel-face-unnamed',
        'то есть BC параллельна и плоскости грани AA₁D₁D. Прямая, параллельная двум пересекающимся плоскостям, параллельна линии их пересечения',
        'note',
      ),
    ).toBe(false);
  });

  it('catches the program internals of a refusal', () => {
    expect(hits('refusal-internals', 'Отношение CN : NM не выводится подобием за 4 шага в плоскости ABCD.', 'refusal')).toBe(true);
    expect(hits('refusal-internals', 'Геометрический метод не решает задачи на построение: он находит длины и углы.', 'refusal')).toBe(
      true,
    );
    expect(
      hits(
        'refusal-internals',
        'Эту задачу на построение решает метод следов: он проводит след плоскости на каждой грани по шагам.',
        'refusal',
      ),
    ).toBe(false);
  });

  it('catches the circular membership of an extension point and the asserted meeting of a trace, not their corrected forms', () => {
    expect(hits('extension-membership-circular', 'D_{1}\\in DX\\subset(AA_{1}D_{1}D)')).toBe(true);
    expect(hits('extension-membership-circular', 'C\\in DX')).toBe(true);
    expect(hits('extension-membership-circular', 'X\\in\\overleftrightarrow{DD_{1}}\\subset(AA_{1}D_{1}D)')).toBe(false);
    expect(hits('extension-membership-circular', 'KX\\cap AD=P_{1}')).toBe(false);
    expect(hits('trace-meeting-asserted', 'P_{2}\\in AD')).toBe(true);
    expect(hits('trace-meeting-asserted', 'P_{2}\\in AD\\subset(ABD)')).toBe(false);
    expect(hits('trace-meeting-asserted', 'LP_{2}\\cap AD=P_{2}')).toBe(false);
  });

  it('catches an answer that lists the equal sides of a polygon and not its angles', () => {
    const answer = (text: string) => rule('regular-answer-sides-only').check!({ tag: 'task/synthetic/answer-tex', field: 'line', text });
    expect(answer('LK=KP_{1}=\\ldots=ML')).toBe(true);
    expect(answer('LK=KP_{1}=\\ldots=ML,\\ \\angle MLK=\\ldots=\\angle LMP_{3}')).toBe(false);
    expect(answer('AB\\parallel CD')).toBe(false);
  });

  it('catches program narration, a value repeated as its own evaluation and the boundary sign', () => {
    expect(hits('program-narration', 'Её координаты находим здесь, из уравнения плоскости, а не берём готовыми.', 'note')).toBe(true);
    expect(hits('program-narration', 'Параметр t находим из уравнения плоскости.', 'note')).toBe(false);
    expect(hits('repeated-value', 't=\\dfrac{3}{4}=\\dfrac{3}{4}')).toBe(true);
    expect(hits('repeated-value', 't=\\dfrac{6}{8}=\\dfrac{3}{4}')).toBe(false);
    expect(hits('boundary-notation', '\\ell\\cap\\partial(SBD)')).toBe(true);
    expect(hits('boundary-notation', '\\ell\\cap(SB\\cup BD\\cup DS)')).toBe(false);
  });

  it('catches a centre said to be the mean of the vertices for any regular figure', () => {
    expect(
      hits(
        'centre-premise-generic',
        'В центре симметрии противоположные вершины попарно дают одну и ту же середину; в правильном многоугольнике и правильном тетраэдре центр совпадает со средним координат вершин.',
        'note',
      ),
    ).toBe(true);
    expect(hits('centre-premise-generic', 'Центр параллелограмма — середина его диагонали.', 'note')).toBe(false);
  });

  it('flags a recommendation of a method that does not answer', () => {
    const answering = new Set<SolutionMethod>(['coordinate']);
    expect(hits('refusal-dead-end', 'Для этой задачи выберите геометрический или координатно-векторный метод.', 'refusal', answering)).toBe(
      true,
    );
    expect(hits('refusal-dead-end', 'Выберите координатно-векторный метод.', 'refusal', answering)).toBe(false);
    expect(hits('refusal-dead-end', 'Другой метод для этих данных недоступен.', 'refusal', answering)).toBe(false);
  });
});

/**
 * The right angles that a figure's definition gives are stated with the face they stand in:
 * over the cube, a box 3×4×12 and the regular prisms of 3, 4 and 6 sides, and every ordered
 * triple `(origin, a, b)` of vertices for which `SchoolProof.templateRightNote` returns a note,
 * the pair really is perpendicular, and a note that rests on an edge across a face names an
 * edge and a face such that the face is perpendicular to the edge, contains the origin and
 * contains the other line. Checked by exact vector arithmetic, not by the example of one face.
 */
describe('the note of a native right angle names the face it stands in', () => {
  const figures: [string, string, Record<string, string>][] = [
    ['cube', 'cube', { a: '2' }],
    ['rectangular box 3×4×12', 'box', { a: '3', b: '4', c: '12' }],
    ...(['3', '4', '6'] as const).map((n): [string, string, Record<string, string>] => [
      `regular prism of ${n} sides`,
      'prism',
      { n, a: '2', h: '5', origin: 'vertex' },
    ]),
  ];
  const EDGE_FACE =
    /^Ребро (\S+) (?:куба|прямоугольного параллелепипеда) перпендикулярно плоскости грани (\S+), а значит, и любой прямой этой плоскости: (\S+) лежит в ней\.$/;

  it.each(figures)('%s', (_label, templateId, params) => {
    const built = sceneFromTemplate(templateId, params);
    if (!built.ok) throw new Error(built.error);
    const resolved = resolveScene(built.scene);
    const proof = new SchoolProof(built.scene, toSolvePoints(computeFigure(built.scene, resolved)));
    const vertices = proof.vertices;
    const names = vertices.map((point) => displayName(point.name));
    const positionOf = (name: string) => vertices[names.indexOf(name)].position;
    /** A written run of vertex names back into vertices, longest name first. */
    const split = (text: string): string[] => {
      const found: string[] = [];
      for (let rest = text; rest;) {
        const next = [...names].sort((x, y) => y.length - x.length).find((name) => rest.startsWith(name));
        if (!next) throw new Error(`not a run of vertex names: ${text}`);
        found.push(next);
        rest = rest.slice(next.length);
      }
      return found;
    };
    let notes = 0,
      edgeFace = 0;
    for (const origin of vertices)
      for (const a of vertices)
        for (const b of vertices) {
          if (origin.id === a.id || origin.id === b.id || a.id === b.id) continue;
          const note = proof.facts.rightNote(origin, a, b);
          if (note === null) continue;
          notes += 1;
          const u = vSub(a.position, origin.position),
            v = vSub(b.position, origin.position);
          expect(radIsZero(vDot(u, v)), `${note}: ${names[vertices.indexOf(origin)]}`).toBe(true);
          const match = EDGE_FACE.exec(note);
          if (!match) continue;
          edgeFace += 1;
          const [, edge, face, line] = match;
          const o = names[vertices.indexOf(origin)],
            x = names[vertices.indexOf(a)],
            y = names[vertices.indexOf(b)];
          const [edgeEnd, otherEnd, direction] = edge === o + x ? [x, y, u] : edge === o + y ? [y, x, v] : [null, null, u];
          expect(edgeEnd, `the edge of "${note}" starts at ${o}`).not.toBeNull();
          expect(line).toBe(o + otherEnd);
          const corners = split(face);
          expect(corners.length).toBeGreaterThanOrEqual(3);
          const onPlane = (name: string) => radIsZero(vDot(vSub(positionOf(name), positionOf(corners[0])), direction));
          expect(corners.every(onPlane), `${face} is perpendicular to ${edge}`).toBe(true);
          expect(
            corners.some(
              (name, i) =>
                i > 1 &&
                !vIsZero(vCross(vSub(positionOf(corners[1]), positionOf(corners[0])), vSub(positionOf(name), positionOf(corners[0])))),
            ),
          ).toBe(true);
          expect(onPlane(o) && onPlane(otherEnd!), `${o} and ${otherEnd} lie in ${face}`).toBe(true);
          // The edge crosses the plane of the face: it does not lie in it.
          expect(onPlane(edgeEnd!)).toBe(false);
        }
    expect(notes).toBeGreaterThan(0);
    if (templateId === 'cube' || templateId === 'box') expect(edgeFace).toBeGreaterThan(0);
  });
});
