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
  'angle-line-plane': BOTH,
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
  'solid-surface-area': BOTH,
  // The geometric argument names a polyhedron on points built on a template figure (`pointBodySchool.ts`).
  'polyhedron-kind': BOTH,
  section: [...BOTH, 'traces'],
  // No geometric argument: parallelism, equality and perpendicularity of sides are not derived from the condition.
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
 * The kinds that existed before the table did. Their refusals keep the wording they were
 * written with; every later kind ends its refusal with `otherMethodsSentence`.
 */
const ORIGINAL_KINDS: ReadonlySet<TaskKind> = new Set<TaskKind>([
  'angle-lines', 'angle-line-plane', 'angle-planes', 'dihedral-edge', 'distance-point-plane',
  'distance-point-line', 'distance-skew-lines', 'plane-equation', 'triangle-area',
  'tetrahedron-volume', 'solid-volume', 'solid-surface-area', 'section',
]);

export function hasOriginalRefusals(kind: TaskKind): boolean {
  return ORIGINAL_KINDS.has(kind);
}

/** How a method is named inside “Choose …”, and in which order the arguments are offered. */
const OFFERED: readonly { method: SolutionMethod; name: string }[] = [
  { method: 'synthetic', name: tr("геометрический") },
  { method: 'traces', name: tr("метод следов") },
  { method: 'coordinate', name: tr("координатно-векторный") },
];

/**
 * The methods that really answer the task in hand, while a refusal is being worded.
 *
 * `KIND_METHODS` says what a kind can be answered by in principle, but a refusal that sends the
 * teacher to «метод следов» is no help when the same list, one line above, says the trace method
 * cannot answer these data. The list of methods (`getMethodOptions`) learns which ones answer
 * first and words the refusals of the others inside this scope, so a refusal recommends only
 * what is available. Outside a scope every method the kind has is named, as it always was.
 */
let offeredNow: ReadonlySet<SolutionMethod> | null = null;

/** Whether the refusal being worded names only the methods that answer (`withOfferedMethods`). */
export function offersOnlyAnswering(): boolean {
  return offeredNow !== null;
}

export function withOfferedMethods<T>(offered: readonly SolutionMethod[], run: () => T): T {
  const before = offeredNow;
  offeredNow = new Set(offered);
  try {
    return run();
  } finally {
    offeredNow = before;
  }
}

/**
 * The “Choose …” tail of a refusal of `refused`: the other arguments this kind has.
 * The volume argument is never suggested — it answers two kinds of distance and is offered
 * there by their own refusals.
 */
export function otherMethodsSentence(kind: TaskKind, refused: SolutionMethod): string {
  const names = OFFERED
    .filter(({ method }) => method !== refused && KIND_METHODS[kind].includes(method) && (offeredNow === null || offeredNow.has(method)))
    .map(({ name }) => name);
  if (names.length === 0) return offeredNow === null ? tr("Выберите другой метод из списка.") : tr("Другой метод для этих данных недоступен.");
  const last = names[names.length - 1];
  const head = names.slice(0, -1);
  if (head.length === 0) return last === tr("метод следов") ? tr("Выберите метод следов.") : tr("Выберите {{0}} метод.", [last]);
  // “geometric or coordinate-vector method”, “trace method or coordinate-vector method”.
  const methodWord = head.every((name) => name !== tr("метод следов")) && last !== tr("метод следов") ? tr(" метод") : '';
  return tr("Выберите {{0}} или {{1}}{{2}}.", [head.join(', '), last, methodWord]);
}
