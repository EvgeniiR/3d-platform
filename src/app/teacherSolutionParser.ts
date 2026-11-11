/**
 * The document reader of `Scene.teacherSolution` (D-104).
 *
 * Authored text is taken verbatim; the bounds are a document error with their path (D-075), never a
 * silent cut. What an object reference names is not checked against the scene: the scene may legitimately
 * lose the object after the solution was written, and a reference to it is ignored where it is drawn.
 */
import { tr } from '../i18n/messages';
import {
  emptyTeacherSolution,
  TEACHER_SOLUTION_LIMITS as LIMITS,
  TEACHER_STEP_OBJECT_KINDS,
  type TeacherSolution,
  type TeacherStep,
  type TeacherStepObject,
} from '../model/teacherSolution';
import { isOneOf, isRecord, isString, type Issues } from './persistValidation';

function textAt(value: unknown, path: string, limit: number, issues: Issues): string | null {
  if (value === undefined) return '';
  if (!isString(value)) return issues.error(path, tr('нужен текст'));
  if (value.length > limit) return issues.error(path, tr('не больше {{0}} знаков, а здесь {{1}}', [limit, value.length]));
  return value;
}

function parseObject(value: unknown, path: string, issues: Issues): TeacherStepObject | null {
  if (!isRecord(value)) return issues.error(path, tr('запись отсутствует или повреждена'));
  if (!isOneOf(TEACHER_STEP_OBJECT_KINDS, value.kind))
    return issues.error(`${path}.kind`, tr('неизвестный вид объекта «{{0}}»', [String(value.kind)]));
  switch (value.kind) {
    case 'edge':
      return isString(value.a) && isString(value.b) && value.a !== value.b
        ? { kind: 'edge', a: value.a, b: value.b }
        : issues.error(path, tr('для ребра нужны две различные точки'));
    case 'face':
      return Array.isArray(value.refs) && value.refs.length >= 3 && value.refs.every(isString)
        ? { kind: 'face', refs: [...(value.refs as string[])] }
        : issues.error(path, tr('для грани нужны не меньше трёх вершин'));
    default:
      return isString(value.id) && value.id !== ''
        ? ({ kind: value.kind, id: value.id } as TeacherStepObject)
        : issues.error(`${path}.id`, tr('не указан объект'));
  }
}

function parseObjects(value: unknown, path: string, issues: Issues): TeacherStepObject[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return issues.error(path, tr('нужен список объектов'));
  const objects = value.map((item, index) => parseObject(item, `${path}[${index}]`, issues));
  return objects.every((object) => object !== null) ? (objects as TeacherStepObject[]) : null;
}

function parseStep(value: unknown, path: string, issues: Issues): (Omit<TeacherStep, 'id'> & { id: string | null }) | null {
  if (!isRecord(value)) return issues.error(path, tr('запись шага отсутствует или повреждена'));
  const title = textAt(value.title, `${path}.title`, LIMITS.title, issues);
  const text = textAt(value.text, `${path}.text`, LIMITS.text, issues);
  let lines: string[] | null = [];
  if (value.lines !== undefined) {
    if (!Array.isArray(value.lines)) lines = issues.error(`${path}.lines`, tr('нужен список строк'));
    else if (value.lines.length > LIMITS.lines)
      lines = issues.error(`${path}.lines`, tr('не больше {{0}} строк, а здесь {{1}}', [LIMITS.lines, value.lines.length]));
    else {
      const read = value.lines.map((line, index) =>
        textAt(line === undefined ? null : line, `${path}.lines[${index}]`, LIMITS.line, issues),
      );
      lines = read.every((line) => line !== null) ? (read as string[]) : null;
    }
  }
  const show = parseObjects(value.show, `${path}.show`, issues);
  const appears = parseObjects(value.appears, `${path}.appears`, issues);
  let id: string | null = null;
  if (value.id !== undefined) {
    if (!isString(value.id) || value.id === '') issues.error(`${path}.id`, tr('не указан идентификатор шага'));
    else id = value.id;
  }
  if (title === null || text === null || lines === null || show === null || appears === null) return null;
  return { id, title, text, lines, show, appears };
}

/**
 * The solution of a scene, or none. A damaged one is an error and not an empty solution: it is the teacher's
 * own text, and a file that opens looking plausible after losing it is worse than a refusal (D-075).
 */
export function parseTeacherSolution(raw: unknown, path: string, issues: Issues): TeacherSolution | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    issues.error(path, tr('запись решения учителя отсутствует или повреждена'));
    return undefined;
  }
  if (raw.steps !== undefined && !Array.isArray(raw.steps)) {
    issues.error(`${path}.steps`, tr('нужен список шагов'));
    return undefined;
  }
  const items = (raw.steps ?? []) as unknown[];
  if (items.length > LIMITS.steps) {
    issues.error(`${path}.steps`, tr('не больше {{0}} шагов, а здесь {{1}}', [LIMITS.steps, items.length]));
    return undefined;
  }
  const parsed = items.map((item, index) => parseStep(item, `${path}.steps[${index}]`, issues));
  const answer = textAt(raw.answer, `${path}.answer`, LIMITS.answer, issues);
  const answerText = textAt(raw.answerText, `${path}.answerText`, LIMITS.answerText, issues);
  // Explicit ids are reserved first, so a step written without one cannot take an id a later step states.
  const used = new Set<string>();
  for (const [index, step] of parsed.entries()) {
    if (!step?.id) continue;
    if (used.has(step.id)) issues.error(`${path}.steps[${index}].id`, tr('идентификатор шага «{{0}}» уже занят', [step.id]));
    used.add(step.id);
  }
  if (parsed.some((step) => step === null) || answer === null || answerText === null) return undefined;
  const steps = (parsed as NonNullable<(typeof parsed)[number]>[]).map((step, index): TeacherStep => {
    let id = step.id;
    for (let candidate = index + 1; id === null; candidate += 1) {
      if (!used.has(`s${candidate}`)) {
        id = `s${candidate}`;
        used.add(id);
      }
    }
    return { ...step, id };
  });
  return { ...emptyTeacherSolution(), steps, answer, answerText };
}
