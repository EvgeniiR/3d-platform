import { appLocale } from '../i18n/locale';
import { scopedMemoRoots } from './claim/competitionScope';
import { routeKey } from './routes';

import type { TaskKind, SolveInput } from './types';

/**
 * One solve of a method per input.
 *
 * The list of methods solves every method, the chosen method is solved again for the page, the
 * trace method asks the others which of them answer, and the section limit asks the coordinate
 * method for its length. All of them ask for the same thing, so an answer is kept with the input
 * it was asked for and given again.
 *
 * It cannot go stale after the scene changes because the input is its key: the objects of an
 * input are the immutable snapshots the app builds from a scene (a new scene makes new slots,
 * points and faces), so a changed scene is another key, and a key that no longer exists takes its
 * answers with it (`WeakMap`). Callers copy an input to pick a method (`{ ...input, method }`),
 * which keeps these objects, so the copies find each other's answers. Everything else that decides
 * what a solver writes is a part of the key as a value: the kind, the method, the route, the
 * interface language, the surface error and whether the scale is a symbol (the one thing the
 * solvers read of it: the names of the coordinates). A competition scope (`claim/competitionScope.ts`) keeps its
 * own answers, so a constrained solve neither reads nor leaves an ordinary one. `PARTS` lists every field of an input, so a
 * field added to `SolveInput` does not compile until it is decided which way it keys.
 */

type Part = 'object' | 'value' | 'method' | 'route' | 'scale';
const PARTS: { [Field in keyof SolveInput]-?: Part } = {
  method: 'method',
  chapter: 'value',
  curriculum: 'value',
  route: 'route',
  scene: 'object',
  slots: 'object',
  faces: 'object',
  surfaceError: 'value',
  unresolved: 'object',
  allPoints: 'object',
  bodies: 'object',
  polyhedra: 'object',
  targets: 'object',
  targetSlots: 'object',
  scale: 'scale',
  planes: 'object',
  planeNames: 'object',
};
const FIELDS = Object.keys(PARTS) as (keyof SolveInput)[];
const OBJECTS = FIELDS.filter((field) => PARTS[field] === 'object');
/** Stands for an absent object, which a `WeakMap` cannot be keyed by. */
const ABSENT = {};

const roots = new WeakMap<object, unknown>();

/** The answers kept for the input, as a map from what else decides the answer to the answer. */
function answersFor(input: SolveInput): Map<string, unknown> {
  let node: WeakMap<object, unknown> = scopedMemoRoots() ?? roots;
  let leaf: Map<string, unknown> | undefined;
  OBJECTS.forEach((field, index) => {
    const key = (input[field] as object | undefined) ?? ABSENT;
    let next = node.get(key);
    if (!next) {
      next = index === OBJECTS.length - 1 ? new Map<string, unknown>() : new WeakMap<object, unknown>();
      node.set(key, next);
    }
    if (index === OBJECTS.length - 1) leaf = next as Map<string, unknown>;
    else node = next as WeakMap<object, unknown>;
  });
  return leaf!;
}

/** The value `stage` of this solve gives for `kind` and `input`, computed once. */
export function memoized<T>(stage: string, kind: TaskKind, input: SolveInput, compute: () => T): T {
  return keyed(stage, kind, input, compute, true);
}
/**
 * As `memoized`, for a stage whose value is the same under every method (the caller proves it): the synthetic and the
 * trace method of one input share it. The method is the only part of the key that differs.
 */
export function memoizedAcrossMethods<T>(stage: string, kind: TaskKind, input: SolveInput, compute: () => T): T {
  return keyed(stage, kind, input, compute, false);
}
function keyed<T>(stage: string, kind: TaskKind, input: SolveInput, compute: () => T, byMethod: boolean): T {
  const values = FIELDS.filter((field) => PARTS[field] !== 'object' && (byMethod || field !== 'method')).map((field) => {
    if (field === 'curriculum') return input.curriculum ? JSON.stringify(input.curriculum) : '';
    switch (PARTS[field]) {
      case 'route':
        return input.route ? routeKey(input.route) : '';
      case 'scale':
        return input.scale?.kind === 'symbol' ? 'symbol' : '';
      default:
        return String(input[field] ?? '');
    }
  });
  const key = [stage, appLocale(), kind, ...values].join('\u0001');
  const answers = answersFor(input);
  if (answers.has(key)) return answers.get(key) as T;
  const value = compute();
  answers.set(key, value);
  return value;
}
