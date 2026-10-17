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
  // The school criteria of parallel, coincident, intersecting and skew lines (`linesPositionSchool.ts`).
  'lines-position': BOTH,
  // Proofs: the school criteria of parallel lines and planes and of skew lines (`parallelProof.ts`);
  // the concurrency of three segments by two meetings on one of them (`concurrencySchool.ts`).
  'prove-lines-perpendicular': ['synthetic'],
  'prove-line-plane-perpendicular': ['synthetic'],
  'prove-planes-perpendicular': ['synthetic'],
  'prove-lines-parallel': BOTH,
  'prove-line-plane-parallel': BOTH,
  'prove-planes-parallel': BOTH,
  'prove-lines-skew': BOTH,
  'prove-segments-concurrent': BOTH,
  // The trace method answers them where the segment lies on an edge: the meeting point is a vertex of the section.
  // The geometric method answers them where the segment lies in a face or a diagonal section (`segmentPlaneSchool.ts`).
  'segment-plane-ratio': ['coordinate', 'synthetic', 'traces'],
  'segment-plane-length': ['coordinate', 'synthetic', 'traces'],
  'plane-equation': ['coordinate'],
  'triangle-area': BOTH,
  'tetrahedron-volume': BOTH,
  'solid-volume': BOTH,
  'volume-ratio': ['synthetic'],
  'solid-surface-area': BOTH,
  // The geometric argument names a polyhedron on points built on a template figure (`pointBodySchool.ts`).
  'polyhedron-kind': BOTH,
  // The geometric method answers a section in principle, but `solve` shows its solution only while it is at most 1.5 times as long as the coordinate-vector method's (`limitGeometricSection`).
  section: [...BOTH, 'traces'],
  // The geometric argument locates the corners by the trace construction and proves a square, a rectangle, an equilateral triangle or a regular hexagon (`syntheticSectionKind.ts`); another shape is refused.
  'section-kind': [...BOTH, 'traces'],
  // A construction is answered by the object built. The school side of it is the trace method:
  // a section by an auxiliary plane and what is drawn inside it; the geometric method derives
  // lengths and angles, and refuses.
  'construct-section': ['coordinate', 'traces'],
  'construct-parallel-sections': ['coordinate', 'traces'],
  'construct-parallel-line': ['coordinate', 'traces'],
  'construct-projection': ['coordinate', 'traces'],
};

/** How a method is named inside “Choose …”, and in which order the arguments are offered. */
const OFFERED: readonly { method: SolutionMethod; name: string }[] = [
  { method: 'synthetic', name: tr('геометрический') },
  { method: 'traces', name: tr('метод следов') },
  { method: 'coordinate', name: tr('координатно-векторный') },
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
  const names = OFFERED.filter(({ method }) => method !== refused && isOffered(kind, method, offered)).map(({ name }) => name);
  if (names.length === 0) return offered === null ? tr('Выберите другой метод из списка.') : tr('Другой метод для этих данных недоступен.');
  const last = names[names.length - 1];
  const head = names.slice(0, -1);
  if (head.length === 0) return last === tr('метод следов') ? tr('Выберите метод следов.') : tr('Выберите {{0}} метод.', [last]);
  // “geometric or coordinate-vector method”, “trace method or coordinate-vector method”.
  const methodWord = head.every((name) => name !== tr('метод следов')) && last !== tr('метод следов') ? tr(' метод') : '';
  return tr('Выберите {{0}} или {{1}}{{2}}.', [head.join(', '), last, methodWord]);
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
  const tail = /(?:[вВ]ыберите координатно-векторный метод|[Cc]hoose the coordinate and vector method)\.$/.exec(worded);
  if (!tail) return worded;
  const head = worded.slice(0, tail.index).replace(/[;,:\s]+$/, '');
  return `${head}${head.endsWith('.') ? '' : '.'} ${otherMethodsSentence(kind, method, offered)}`;
}
