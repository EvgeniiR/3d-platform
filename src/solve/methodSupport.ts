import { tr } from '../i18n/messages';
/**
 * Which arguments can ever answer a task kind.
 *
 * One table instead of a list rebuilt in each method's own gate: the geometric argument, the
 * volume argument and the trace construction each refuse the kinds they do not cover, and each
 * refusal names the arguments that do. This says what a kind can be answered by in principle;
 * whether a particular configuration is answerable stays with `solve` (D-091).
 */

import type { SolutionMethod, TaskKind } from './types';

const BOTH: readonly SolutionMethod[] = ['coordinate', 'synthetic'];

export const KIND_METHODS: Record<TaskKind, readonly SolutionMethod[]> = {
  'angle-lines': BOTH,
  // Through the sine d : PQ with d by volumes, where a point of the plane on the line (or on a parallel segment of the figure) is named.
  'angle-line-plane': [...BOTH, 'volume'],
  'angle-planes': BOTH,
  'dihedral-edge': BOTH,
  'distance-point-plane': [...BOTH, 'volume'],
  'distance-point-line': BOTH,
  'distance-skew-lines': [...BOTH, 'volume'],
  'segment-length': BOTH,
  'segment-ratio': BOTH,
  'lines-position': BOTH,
  'prove-lines-perpendicular': ['synthetic'],
  'prove-line-plane-perpendicular': ['synthetic'],
  'prove-planes-perpendicular': ['synthetic'],
  'prove-lines-parallel': BOTH,
  'prove-line-plane-parallel': BOTH,
  'prove-planes-parallel': BOTH,
  'prove-lines-skew': BOTH,
  'prove-segments-concurrent': BOTH,
  // The trace method answers them where the segment lies on an edge: the meeting point is a vertex of the section.
  'segment-plane-ratio': ['coordinate', 'synthetic', 'traces'],
  'segment-plane-length': ['coordinate', 'synthetic', 'traces'],
  'plane-equation': ['coordinate'],
  'triangle-area': BOTH,
  'tetrahedron-volume': BOTH,
  'solid-volume': BOTH,
  'volume-ratio': BOTH,
  'solid-surface-area': BOTH,
  'polyhedron-kind': BOTH,
  section: [...BOTH, 'traces'],
  'section-kind': [...BOTH, 'traces'],
  // A construction is answered by the object built. The school side of it is the trace method:
  // a section by an auxiliary plane and what is drawn inside it; the geometric method derives
  // lengths and angles, and refuses.
  'construct-section': ['coordinate', 'traces'],
  'construct-parallel-sections': ['coordinate', 'traces'],
  'construct-parallel-line': ['coordinate', 'traces'],
  'construct-projection': ['coordinate', 'traces'],
};

/**
 * The argument a new task opens with: the geometric one wherever the kind has it, else the
 * kind's first. Whether it answers the data in hand is decided later, with the fallback in
 * `useSolution` for a task nobody has chosen a method for.
 */
export function defaultMethodFor(kind: TaskKind): SolutionMethod {
  return KIND_METHODS[kind].includes('synthetic') ? 'synthetic' : KIND_METHODS[kind][0];
}

/** How a method is named inside “Choose …”, and in which order the arguments are offered. */
const OFFERED: readonly { method: SolutionMethod; name: () => string; full: () => string }[] = [
  { method: 'synthetic', name: () => tr('геометрический'), full: () => tr('геометрический метод') },
  { method: 'traces', name: () => tr('метод следов'), full: () => tr('метод следов', [], undefined, 'method.full') },
  { method: 'coordinate', name: () => tr('координатно-векторный'), full: () => tr('координатно-векторный метод') },
];

/**
 * The methods that really answer the task in hand, while a refusal is being worded.
 *
 * `KIND_METHODS` says what a kind can be answered by in principle, but a refusal that sends the
 * teacher to «метод следов» is no help when the same list, one line above, says the trace method
 * cannot answer these data. The list of methods (`getMethodOptions`) learns which ones answer
 * first and words the refusals of the others for that set. `null` is no list: every method the
 * kind has is named, as it always was.
 */
export type Offered = ReadonlySet<SolutionMethod> | null;

/** Whether a refusal may point to `method`: the kind has it and, when the answering methods are known, it answers these data. */
function isOffered(kind: TaskKind, method: SolutionMethod, offered: Offered = null): boolean {
  return KIND_METHODS[kind].includes(method) && (offered === null || offered.has(method));
}

/**
 * The “Choose …” tail of a refusal of `refused`: the other arguments this kind has.
 * The volume argument is never suggested — it answers two kinds of distance and is offered
 * there by their own refusals.
 */
export function otherMethodsSentence(kind: TaskKind, refused: SolutionMethod, offered: Offered = null): string {
  const entries = OFFERED.filter(({ method }) => method !== refused && isOffered(kind, method, offered));
  const names = entries.map(({ name }) => name());
  if (names.length === 0) return offered === null ? tr('Выберите другой метод из списка.') : tr('Другой метод для этих данных недоступен.');
  const last = names[names.length - 1];
  const head = names.slice(0, -1);
  if (head.length === 0) return entries[0].method === 'traces' ? tr('Выберите метод следов.') : tr('Выберите {{0}} метод.', [last]);
  // Without the trace method one word “method” follows the last name (“geometric or coordinate-vector method”); the
  // trace method is a phrase of its own, so the list then names a method for each: «метод следов или координатно-векторный метод».
  if (!entries.some(({ method }) => method === 'traces'))
    return tr('Выберите {{0}} или {{1}}{{2}}.', [head.join(', '), last, tr(' метод')]);
  const full = entries.map((entry) => entry.full());
  return full.length === 2
    ? tr('Выберите {{0}} или {{1}}.', [full[0], full[1]])
    : tr('Выберите {{0}}, {{1}} или {{2}}.', [full[0], full[1], full[2]]);
}

/*
 * A refusal is solved once and worded for the reader afterwards. What a refusal says about the
 * other methods depends on which of them answer, which is known only after all of them were
 * solved, so a solver writes that part as a placeholder (private-use characters, which no text
 * of a teacher contains) and `wordRefusal` fills it in for a given set of answering methods.
 * Nothing is re-solved to change the wording, and no solver reads a setting of its caller.
 */
const TAIL = '\uE000',
  SEPARATOR = '\uE001',
  END = '\uE002',
  IF = '\uE003',
  IF_END = '\uE004',
  RETARGET = '\uE005';
const TAILS = new RegExp(`${TAIL}([^${SEPARATOR}]*)${SEPARATOR}([^${END}]*)${END}`, 'g');
const CONDITIONS = new RegExp(`${IF}([^${SEPARATOR}]*)${SEPARATOR}([^${END}]*)${END}([^${IF_END}]*)${IF_END}`, 'g');
const RETARGETS = new RegExp(`${RETARGET}([^${SEPARATOR}]*)${SEPARATOR}([^${END}]*)${END}`, 'g');

/**
 * The tail a solver writes for a refusal of `refused` (see `otherMethodsSentence`). `kind` is `null` for
 * the code that does not know it: the method's entry fills it in (`bindRefusalKind`), and a tail nobody
 * bound is worded for a section.
 */
export function otherMethodsTail(kind: TaskKind | null, refused: SolutionMethod): string {
  return `${TAIL}${kind ?? ''}${SEPARATOR}${refused}${END}`;
}

/** `text`, said only while `method` may be recommended for `kind` (`isOffered`). */
export function whenOffered(kind: TaskKind, method: SolutionMethod, text: string): string {
  return `${IF}${kind}${SEPARATOR}${method}${END}${text}${IF_END}`;
}

/**
 * Marks a refusal of `method` whose message may end with the sentence “choose the coordinate and vector
 * method”: when the answering methods are known and that method is not among them, the sentence names
 * the ones that are. The other tails of the message are the author's, and stay.
 */
export function retargetable(message: string, kind: TaskKind, method: SolutionMethod): string {
  return `${message}${RETARGET}${kind}${SEPARATOR}${method}${END}`;
}

/** The kind the tails written without one (`otherMethodsTail(null, …)`) were written for. */
export function bindRefusalKind(message: string, kind: TaskKind): string {
  return message.replaceAll(`${TAIL}${SEPARATOR}`, `${TAIL}${kind}${SEPARATOR}`);
}

/** Whether a generated refusal carries advice whose availability must be checked before display. */
export function hasMethodAlternatives(message: string): boolean {
  return message.includes(TAIL) || message.includes(IF) || message.includes(RETARGET);
}

/** The message of a refusal as the reader sees it, for the methods that answer these data (`null`: not known). */
export function wordRefusal(message: string, offered: Offered): string {
  let retargeted: [TaskKind, SolutionMethod] | null = null;
  const worded = message
    .replace(RETARGETS, (_, kind: TaskKind, method: SolutionMethod) => {
      retargeted = [kind, method];
      return '';
    })
    .replace(CONDITIONS, (_, kind: TaskKind, method: SolutionMethod, text: string) => (isOffered(kind, method, offered) ? text : ''))
    .replace(TAILS, (_, kind: TaskKind | '', method: SolutionMethod) => otherMethodsSentence(kind || 'section', method, offered));
  if (retargeted === null || offered === null) return worded;
  const [kind, method] = retargeted as [TaskKind, SolutionMethod];
  // Only a sentence of its own is replaced: “…Для этой задачи выберите …” is a clause the sentence cannot lose.
  const tail = /(?<=^|[.!?;:]\s)(?:[вВ]ыберите координатно-векторный метод|[Cc]hoose the coordinate and vector method)\.$/.exec(worded);
  if (!tail) return worded;
  const head = worded.slice(0, tail.index).replace(/[;,:\s]+$/, '');
  const sentence = otherMethodsSentence(kind, method, offered);
  // Nothing precedes the sentence when the advice before it was only for a method that does not answer.
  return head ? `${head}${head.endsWith('.') ? '' : '.'} ${sentence}` : sentence;
}
