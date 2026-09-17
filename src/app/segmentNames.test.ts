/**
 * A drawn segment has one name too.
 *
 * `lineEndsForDisplay` gave the statement one name for a line whichever way the click met
 * it (`src/tasks/statementNames.test.ts`), but the strip under the drawing kept calling a
 * *drawn* segment by the order its two ends happen to be stored in — the order the pencil
 * went. So a segment drawn from C to A read «Выбран отрезок CA» under a sentence that
 * called the same line AC, and «Прямая AC» in the list the statement editor offers.
 *
 * The sweep is over the parameter the defect lived in: every pair of points that can carry
 * a segment, drawn both ways round, and points whose names run against the order they were
 * built in — an index (A₁) and two constructed points named M and K in that order.
 *
 * The direction of a vector is deliberately *not* swept into that rule: it is written with
 * an arrow, never as a bare pair of letters, and the last test pins the arrow to the ends
 * as the teacher drew them.
 */

import { describe, expect, it } from 'vitest';
import { computeFigure, topologyEdgeKeys, type FigureFace } from '../model/figure';
import { canonicalEdgeKey, describeDefinition, resolveScene, segmentId } from '../model/scene';
import type { PointDef, Scene } from '../model/types';
import { resolveStatementReference, statementText } from '../tasks/statement';
import { selectionContextStatus } from './contextStatus';
import { describeSelection, objectActions, selectionDescription } from './objectActions';
import { edgeLine, lineLabel } from './segmentNames';
import type { SceneObjectSelection } from './selection';
import { createInitialState, reducer, toDocumentState, type Action, type AppState } from './store';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

function facesOf(state: AppState): FigureFace[] {
  return computeFigure(state.scene, resolveScene(state.scene)).faces;
}

const cube = (): AppState => createInitialState();

/**
 * A cube plus two constructed points whose names run against the order they were built in:
 * M is built first and K second, so «по порядку создания» and «по имени» disagree, and a
 * segment drawn between them tells the two rules apart.
 */
function withBuiltPoints(): AppState {
  const start = cube();
  const vertex = (name: string): string => {
    const point = start.scene.points.find((candidate) => candidate.name === name);
    if (!point) throw new Error(`no vertex ${name}`);
    return point.id;
  };
  return run(
    start,
    { type: 'add-derived-point', def: { kind: 'midpoint', a: vertex('A'), b: vertex('C') }, name: 'M' },
    {
      type: 'add-derived-point',
      def: { kind: 'on-face', refs: [vertex('A'), vertex('B'), vertex('C'), vertex('D')], u: '1/3', v: '1/4' },
      name: 'K',
    },
  );
}

/** Every unordered pair of live points, in both directions. */
function pointPairs(state: AppState): [string, string][] {
  const ids = state.scene.points.map((point) => point.id);
  const pairs: [string, string][] = [];
  for (const a of ids) for (const b of ids) if (a !== b) pairs.push([a, b]);
  return pairs;
}

/** Draw the segment and return the state, or null when this pair carries no segment. */
function drawn(state: AppState, a: string, b: string): AppState | null {
  const next = run(state, { type: 'add-segment', a, b });
  return next.scene.segments.some((segment) => segment.id === segmentId(a, b)) ? next : null;
}

function segmentSelection(a: string, b: string): SceneObjectSelection {
  return { kind: 'segment', id: segmentId(a, b), pointIds: [a, b] };
}

/** What the strip under the drawing calls this segment — «отрезок CA». */
function stripName(state: AppState, a: string, b: string): string {
  const description = selectionDescription(state.scene, facesOf(state), segmentSelection(a, b));
  if (!description) throw new Error('a drawn segment must have a description');
  return description.label.replace('отрезок ', '');
}

/** What the sentence the teacher dictates calls the same line. */
function statementName(state: AppState, a: string, b: string): string {
  return resolveStatementReference(state, { kind: 'line', a, b }).text;
}

describe('the name of a drawn segment', () => {
  it('is the same whichever way it was drawn', () => {
    const start = withBuiltPoints();
    for (const [a, b] of pointPairs(start)) {
      const forwards = drawn(start, a, b);
      const backwards = drawn(start, b, a);
      if (!forwards || !backwards) continue;
      const where = `${a}|${b}`;
      expect(stripName(backwards, b, a), where).toBe(stripName(forwards, a, b));
    }
  });

  it('is the name the statement gives the same line', () => {
    const start = withBuiltPoints();
    for (const [a, b] of pointPairs(start)) {
      const state = drawn(start, a, b);
      if (!state) continue;
      expect(stripName(state, a, b), `${a}|${b}`).toBe(statementName(state, a, b));
    }
  });

  /**
   * The name a teacher dictates cannot depend on which end the pencil started at, so the
   * two directions of the same pair produce the very same word — the one an edge and a
   * face of the figure are named by.
   */
  it('reads as the figure names the pair, not as the pencil went', () => {
    const start = withBuiltPoints();
    const named = (id: string): string => {
      const point = start.scene.points.find((candidate) => candidate.id === id);
      if (!point) throw new Error('no such point');
      return point.name;
    };
    // A pair whose stored order is the reverse of the name order: the defect is invisible
    // on a pair that happens to be drawn in name order already.
    const backwardsPairs = pointPairs(start).filter(([a, b]) => named(a) > named(b));
    expect(backwardsPairs.length).toBeGreaterThan(0);
    let checked = 0;
    for (const [a, b] of backwardsPairs) {
      const state = drawn(start, a, b);
      if (!state) continue;
      const first = stripName(state, a, b).charAt(0);
      expect(first, `${named(a)}${named(b)}`).not.toBe(named(a).charAt(0));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });

  /**
   * The rule works at display time. The document keeps the ends the teacher drew — a
   * segment reopened tomorrow is the same segment, and its arrow, once it gets one, still
   * points where it pointed — so nothing is silently rewritten under a saved lesson.
   */
  it('does not rewrite the ends the document stores', () => {
    const start = withBuiltPoints();
    for (const [a, b] of pointPairs(start)) {
      const state = drawn(start, a, b);
      if (!state) continue;
      const stored = toDocumentState(state).scene.segments.find((segment) => segment.id === segmentId(a, b));
      expect(stored, `${a}|${b}`).toMatchObject({ a, b });
    }
  });

  /** The heading of the object menu and of the inspector is the same one sentence. */
  it('is the same word in the strip, in the menu heading and in the statement', () => {
    const start = withBuiltPoints();
    const [m, k] = ['M', 'K'].map((name) => {
      const point = start.scene.points.find((candidate) => candidate.name === name);
      if (!point) throw new Error(`no point ${name}`);
      return point.id;
    });
    const state = drawn(start, m, k);
    if (!state) throw new Error('the segment MK must be drawable');
    expect(stripName(state, m, k)).toBe('KM');
    expect(statementName(state, m, k)).toBe('KM');
  });
});

/**
 * The sentences a point's definition is written as, with the line taken back out of each.
 *
 * They belong in the list below rather than in one of their own: the row of «Все объекты»
 * that says «середина CA» stands one line away from the row that calls the same line AC, so
 * the two are only right if they are right *together*. The ends of the two directed
 * definitions are deliberately not compared here — a ratio counts from one end and a point
 * on a line is a vector equation — and that those words still locate the point is read back
 * as arithmetic in `src/model/definitionNames.test.ts`.
 */
function definitionNames(scene: Scene, a: string, b: string): { where: string; name: string }[] {
  const faces = computeFigure(scene, resolveScene(scene)).faces;
  const edges = topologyEdgeKeys(faces);
  const say = (def: PointDef): string => describeDefinition(scene, edges, def);
  const others = scene.points.map((point) => point.id).filter((id) => id !== a && id !== b);
  const [c, d] = others;
  const face = faces[0].ids;
  return [
    { where: 'определение середины', name: say({ kind: 'midpoint', a, b }).replace('середина ', '') },
    {
      where: 'определение точки в отношении',
      name: say({ kind: 'ratio', a, b, m: '1', n: '3' })
        .replace(/^на (?:ребре|отрезке) /, '').replace(/,.*$/, ''),
    },
    {
      where: 'определение точки на прямой',
      name: say({ kind: 'on-line', a, b, t: '1/3' }).replace(/^на прямой /, '').replace(/,.*$/, ''),
    },
    {
      where: 'определение пересечения прямых',
      name: say({ kind: 'cross-lines', a, b, c, d }).replace(/^пересечение /, '').replace(/ и .*$/, ''),
    },
    {
      where: 'определение пересечения прямых, вторая из них',
      name: say({ kind: 'cross-lines', a: c, b: d, c: a, d: b }).replace(/^.* и /, ''),
    },
    {
      where: 'определение пересечения с плоскостью',
      name: say({ kind: 'cross-plane', a, b, refs: face })
        .replace(/^пересечение /, '').replace(/ с плоскостью.*$/, ''),
    },
    {
      where: 'определение проекции на прямую',
      name: say({ kind: 'foot-line', point: c, a, b }).replace(/^проекция .* на прямую /, ''),
    },
  ];
}

/**
 * Every surface that writes a line down, gathered in one list — the sentences a definition
 * is written as among them.
 *
 * The list is the point: the surfaces are compared with each other and never with a name
 * written into the test, so a surface added tomorrow that spells out its own order of the
 * ends is caught by the same three lines, and the check does not have to be taught what
 * the cube is called. The two surfaces made of React — the row of «Все объекты» and the
 * «Вектор» switch of the inspector — are gathered the same way in the browser
 * (`e2e/segments.spec.ts`), where they are real.
 */
function surfaceNames(state: AppState, a: string, b: string): { where: string; name: string }[] {
  const id = segmentId(a, b);
  const isSegment = state.scene.segments.some((segment) => segment.id === id);
  const selection: SceneObjectSelection = isSegment
    ? segmentSelection(a, b)
    : { kind: 'edge', key: canonicalEdgeKey(a, b), pointIds: [a, b] };
  const description = selectionDescription(state.scene, facesOf(state), selection);
  if (!description) throw new Error('a line on the drawing must have a description');
  const heading = describeSelection(state.scene, facesOf(state), selection);
  if (!heading) throw new Error('a line on the drawing must have a heading');
  const surfaces = [
    { where: 'строка состояния', name: description.label.replace(/^(отрезок|ребро) /, '') },
    { where: 'заголовок меню и инспектора', name: heading.replace(/^(Отрезок|Ребро) /, '') },
    { where: 'токен условия', name: resolveStatementReference(state, { kind: 'line', a, b }).text },
    {
      where: 'условие обычным текстом',
      name: statementText(
        run(state, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-segment', ids: [a, b] }),
      ).replace(/^.*прямыми /, '').replace(/ и .*$/s, ''),
    },
    ...definitionNames(state.scene, a, b),
  ];
  if (!isSegment) return surfaces;
  // Hiding and deleting speak about the object they take away, and a построение is the only
  // kind of line that can be hidden or deleted at all.
  const hidden = run(state, { type: 'set-object-hidden', object: { kind: 'segment', id }, hidden: true });
  const removed = run(state, { type: 'remove-segment', id });
  return [
    ...surfaces,
    { where: 'сообщение о скрытии', name: (hidden.message?.text ?? '').replace('Отрезок ', '').replace(' скрыт', '') },
    { where: 'сообщение об удалении', name: (removed.message?.text ?? '').replace('Отрезок ', '').replace(' удалён', '') },
  ];
}

describe('every surface names a line the same way', () => {
  it('agrees about a segment drawn either way round', () => {
    const start = withBuiltPoints();
    let checked = 0;
    for (const [a, b] of pointPairs(start)) {
      const state = drawn(start, a, b);
      if (!state) continue;
      const surfaces = surfaceNames(state, a, b);
      const first = surfaces[0];
      expect(first.name).not.toBe('');
      for (const surface of surfaces) {
        expect(`${surface.where}: ${surface.name}`, `${a}|${b}`).toBe(`${surface.where}: ${first.name}`);
      }
      checked += 1;
    }
    // Every pair of the cube and of the two built points that is not already an edge.
    expect(checked).toBeGreaterThan(50);
  });

  it('agrees about every edge of the figure, met from either side', () => {
    const start = run(cube(), { type: 'set-task-kind', kind: 'angle-lines' });
    let checked = 0;
    for (const face of facesOf(start)) {
      for (let index = 0; index < face.ids.length; index += 1) {
        const a = face.ids[index];
        const b = face.ids[(index + 1) % face.ids.length];
        for (const [from, to] of [[a, b], [b, a]]) {
          const surfaces = surfaceNames(start, from, to);
          const first = surfaces[0];
          expect(first.name).not.toBe('');
          for (const surface of surfaces) {
            expect(`${surface.where}: ${surface.name}`, `${from}|${to}`)
              .toBe(`${surface.where}: ${first.name}`);
          }
          checked += 1;
        }
      }
    }
    // Twelve edges of a cube, each of them from both of the faces it belongs to.
    expect(checked).toBe(48);
  });
});

/**
 * The noun and the letters, over all three kinds of line a drawn pair can be.
 *
 * Two rules meet here. The noun follows the object: a plain line is «отрезок», one carrying
 * an arrow is «вектор», one continued past both ends is «прямая». The letters follow the
 * noun: «отрезок» and «прямая» are undirected words and keep the canonical name whichever
 * way the pencil went, while «вектор» is a directed word and has to spell the ends its
 * arrow is drawn between — the interface used to write «Выбран отрезок AC» over an
 * inspector that offered «Обратить вектор» about the same object.
 *
 * Only the arrow and the continuation are dressed on here; everything else about the pair
 * is swept by the block above.
 */
const DRESSINGS = [
  { kind: 'отрезок', stem: 'отрез', dress: (): Action[] => [] },
  {
    kind: 'вектор',
    stem: 'вектор',
    dress: (id: string): Action[] => [{ type: 'toggle-segment-arrow', id }],
  },
  {
    kind: 'прямая',
    stem: 'прям',
    dress: (id: string): Action[] => [{ type: 'toggle-segment-extend', id }],
  },
] as const;

/**
 * The letters a phrase writes down.
 *
 * A point is named in Latin with an index below the line, a noun in Cyrillic, so what is
 * left after this is the name and nothing else — and no expected name has to be written
 * into the test for a surface to be compared with its neighbours.
 */
function lettersIn(text: string): string {
  return (text.match(/[A-Z][₀-₉]*/g) ?? []).join('');
}

/** Whether this phrase calls the object by the noun of this kind, in any of its cases. */
function says(text: string, stem: string): boolean {
  return text.toLocaleLowerCase('ru').includes(stem);
}

/**
 * Every surface that names the object itself, as the phrase it really writes.
 *
 * These are compared with each other, never with a name spelled out here, so a surface
 * added tomorrow that keeps a noun or an order of its own is caught by the same few lines.
 * The catalogue row and the «Вектор» switch of the inspector are React and are gathered in
 * the browser (`e2e/segments.spec.ts`); the rule they both call is `lineLabel`, and it
 * stands in the list below beside the surfaces that must agree with it.
 */
function objectPhrases(state: AppState, a: string, b: string): { where: string; text: string }[] {
  const id = segmentId(a, b);
  const selection = segmentSelection(a, b);
  const faces = facesOf(state);
  const segment = state.scene.segments.find((candidate) => candidate.id === id);
  if (!segment) throw new Error('the line was just drawn');
  const actions = objectActions({ state, faces }, selection);
  const labelOf = (actionId: string): string => {
    const found = actions.find((action) => action.id === actionId);
    if (!found) throw new Error(`no action ${actionId}`);
    return found.label;
  };
  const object = { kind: 'segment', id } as const;
  const hidden = run(state, { type: 'set-object-hidden', object, hidden: true });
  const shown = run(hidden, { type: 'set-object-hidden', object, hidden: false });
  const removed = run(state, { type: 'remove-segment', id });
  const strip = selectionContextStatus({ state, faces }, [selection]);
  if (!strip) throw new Error('a line on the drawing must have a strip');
  const heading = describeSelection(state.scene, faces, selection);
  if (!heading) throw new Error('a line on the drawing must have a heading');
  return [
    // «Выбран отрезок AC» — the gender of the noun is in there too, and «прямая» does not
    // share it with the other two.
    { where: 'строка состояния', text: strip.message.replace(/ — .*$/s, '') },
    { where: 'заголовок меню и инспектора', text: heading },
    { where: 'подпись «Скрыть»', text: labelOf('hidden') },
    { where: 'подпись толщины', text: labelOf('bold') },
    { where: 'подпись «Удалить»', text: labelOf('remove-segment') },
    { where: 'сообщение о скрытии', text: hidden.message?.text ?? '' },
    { where: 'сообщение о показе', text: shown.message?.text ?? '' },
    { where: 'сообщение об удалении', text: removed.message?.text ?? '' },
    { where: 'правило строки каталога и переключателя', text: lineLabel(state.scene, segment) },
  ];
}

/** The line dressed as this kind, or null when the pair carries no segment at all. */
function dressed(start: AppState, a: string, b: string, kind: number): AppState | null {
  const state = drawn(start, a, b);
  return state === null ? null : run(state, ...DRESSINGS[kind].dress(segmentId(a, b)));
}

describe('a line is called what it is, and spelled to match', () => {
  it('calls the object by the noun of its own kind and by no other', () => {
    const start = withBuiltPoints();
    let checked = 0;
    for (const [a, b] of pointPairs(start)) {
      for (let index = 0; index < DRESSINGS.length; index += 1) {
        const state = dressed(start, a, b, index);
        if (!state) continue;
        const dressing = DRESSINGS[index];
        for (const phrase of objectPhrases(state, a, b)) {
          const where = `${a}|${b} ${dressing.kind} · ${phrase.where}: ${phrase.text}`;
          expect(says(phrase.text, dressing.stem), where).toBe(true);
          for (const other of DRESSINGS) {
            if (other.kind === dressing.kind) continue;
            expect(says(phrase.text, other.stem), where).toBe(false);
          }
        }
        checked += 1;
      }
    }
    // Every pair of the cube and of the two built points that is not already an edge,
    // dressed as each of the three kinds.
    expect(checked).toBeGreaterThan(150);
  });

  it('spells one and the same name on every surface that writes letters at all', () => {
    const start = withBuiltPoints();
    for (const [a, b] of pointPairs(start)) {
      for (let index = 0; index < DRESSINGS.length; index += 1) {
        const state = dressed(start, a, b, index);
        if (!state) continue;
        const written = objectPhrases(state, a, b)
          .map((phrase) => ({ where: phrase.where, name: lettersIn(phrase.text) }))
          .filter((phrase) => phrase.name !== '');
        const first = written[0];
        expect(first.name).not.toBe('');
        for (const phrase of written) {
          expect(`${phrase.where}: ${phrase.name}`, `${a}|${b} ${DRESSINGS[index].kind}`)
            .toBe(`${phrase.where}: ${first.name}`);
        }
      }
    }
  });
});

/** What every naming surface agrees this line is called, as one string. */
function objectName(state: AppState, a: string, b: string): string {
  const written = objectPhrases(state, a, b)
    .map((phrase) => lettersIn(phrase.text))
    .filter((name) => name !== '');
  const [first] = written;
  for (const name of written) expect(name).toBe(first);
  return first;
}

/**
 * Where the arrow points, read out of the one surface that was already right about it.
 *
 * «Обратить вектор: C → A» offers the arrow the object would have *after* the reversal, so
 * the arrow it has now runs the other way. Taking the direction back out of that label
 * instead of out of the stored ends is the point: it is the surface the vocabulary is being
 * brought into line with, and nothing here has to be told which end the pencil started at.
 */
function arrowNow(state: AppState, a: string, b: string): string {
  const reverse = objectActions({ state, faces: facesOf(state) }, segmentSelection(a, b))
    .find((action) => action.id === 'reverse-segment');
  if (!reverse) throw new Error('a vector must offer to be reversed');
  const read = /^Обратить вектор: (\S+) → (\S+)$/.exec(reverse.label);
  if (!read) throw new Error(`the reversal does not name its ends: ${reverse.label}`);
  return `${read[2]}${read[1]}`;
}

describe('the name of a vector is its direction', () => {
  it('spells the ends the arrow is drawn between, and turns round with it', () => {
    const start = withBuiltPoints();
    let checked = 0;
    for (const [a, b] of pointPairs(start)) {
      const state = dressed(start, a, b, 1);
      if (!state) continue;
      const back = run(state, { type: 'reverse-segment', id: segmentId(a, b) });
      const where = `${a}|${b}`;
      // Each of the two vectors is named along its own arrow…
      expect(objectName(state, a, b), where).toBe(arrowNow(state, a, b));
      expect(objectName(back, a, b), where).toBe(arrowNow(back, a, b));
      // …and they are two different vectors, so «Обратить вектор» renames the object.
      expect(objectName(back, a, b), where).not.toBe(objectName(state, a, b));
      checked += 1;
    }
    expect(checked).toBeGreaterThan(50);
  });

  /**
   * The undirected words take the undirected name. Neither the end the pencil started at
   * nor a reversal of the stored ends may move a letter of it — the reversal is reachable
   * only through the arrow, and this is what says so if that ever changes.
   */
  it('leaves the name of a segment and of a line untouched by any direction', () => {
    const start = withBuiltPoints();
    let checked = 0;
    for (const [a, b] of pointPairs(start)) {
      for (const index of [0, 2]) {
        const forwards = dressed(start, a, b, index);
        const backwards = dressed(start, b, a, index);
        if (!forwards || !backwards) continue;
        const reversed = run(forwards, { type: 'reverse-segment', id: segmentId(a, b) });
        const where = `${a}|${b} ${DRESSINGS[index].kind}`;
        expect(objectName(backwards, b, a), where).toBe(objectName(forwards, a, b));
        expect(objectName(reversed, a, b), where).toBe(objectName(forwards, a, b));
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});

describe('the statement is left talking about the undirected line', () => {
  /**
   * A field of a task stands for a прямая and no field stands for a vector (`twoPointLine`,
   * `src/solve/types.ts`), so a vector put into one is the line it lies on. The token, the
   * plain-text export and the object list of the statement editor therefore keep the
   * canonical name and never learn the word «вектор» — dressing the object up must not move
   * a letter of what the class is asked about.
   */
  it('names the same line whatever the object on the drawing has become', () => {
    const start = withBuiltPoints();
    for (const [a, b] of pointPairs(start)) {
      const plain = dressed(start, a, b, 0);
      if (!plain) continue;
      const statement = (state: AppState): string[] => [
        resolveStatementReference(state, { kind: 'line', a, b }).text,
        statementText(
          run(state, { type: 'set-active-slot', key: 'l1' }, { type: 'pick-segment', ids: [a, b] }),
        ).replace(/^.*прямыми /, '').replace(/ и .*$/s, ''),
      ];
      const expected = statement(plain);
      for (const index of [1, 2]) {
        const state = dressed(start, a, b, index);
        if (!state) continue;
        const where = `${a}|${b} ${DRESSINGS[index].kind}`;
        expect(statement(state), where).toEqual(expected);
        for (const text of statement(state)) expect(says(text, 'вектор'), where).toBe(false);
      }
    }
  });
});

describe('an edge of the figure is named the same way', () => {
  it('answers one name to a click from either face', () => {
    const state = cube();
    for (const face of facesOf(state)) {
      for (let index = 0; index < face.ids.length; index += 1) {
        const a = face.ids[index];
        const b = face.ids[(index + 1) % face.ids.length];
        const key = canonicalEdgeKey(a, b);
        const say = (from: string, to: string): string => {
          const description = selectionDescription(state.scene, facesOf(state), {
            kind: 'edge',
            key,
            pointIds: [from, to],
          });
          if (!description) throw new Error('an edge must have a description');
          return description.label.replace('ребро ', '');
        };
        expect(say(b, a), key).toBe(say(a, b));
        expect(say(a, b), key).toBe(statementName(state, a, b));
      }
    }
  });
});

/**
 * The fourth case: the hull's own line, dressed the three ways a drawn line can be.
 *
 * An edge gained the missing half of the line vocabulary — a dashed continuation and an
 * arrow — as its *presentation*, not as a construction (D-030). So the noun has to follow
 * it exactly as it follows a drawn line: plain it is «ребро», continued past its vertices
 * «прямая», with an arrow «вектор». The sweep is over every edge of the cube, met from
 * both of the faces it belongs to, because the pair of ends reaches a surface in whichever
 * order the face wound.
 */
const EDGE_DRESSINGS: readonly {
  kind: string;
  stem: string;
  dress: (key: string, to: string) => Action[];
}[] = [
  { kind: 'ребро', stem: 'ребр', dress: () => [] },
  { kind: 'вектор', stem: 'вектор', dress: (key, to) => [{ type: 'set-edge-arrow', key, to }] },
  { kind: 'прямая', stem: 'прям', dress: (key) => [{ type: 'toggle-edge-extend', key }] },
];

/** Every edge of the figure, with both orders its two faces hand the pair over in. */
function edgeSelections(state: AppState): SceneObjectSelection[] {
  const found: SceneObjectSelection[] = [];
  for (const face of facesOf(state)) {
    for (let index = 0; index < face.ids.length; index += 1) {
      const a = face.ids[index];
      const b = face.ids[(index + 1) % face.ids.length];
      found.push({ kind: 'edge', key: canonicalEdgeKey(a, b), pointIds: [a, b] });
    }
  }
  return found;
}

/**
 * Every surface that writes an edge down as an object, as the phrase it really writes.
 *
 * Compared with each other and never with a name spelled out here, exactly as the drawn
 * line's list is: the rule they all call is one function, and a surface that grew a noun
 * of its own is what these comparisons are for.
 */
function edgePhrases(state: AppState, selection: SceneObjectSelection): { where: string; text: string }[] {
  if (selection.kind !== 'edge') throw new Error('an edge selection was expected');
  const faces = facesOf(state);
  const style = state.scene.edgeStyles.find((candidate) => candidate.key === selection.key);
  const actions = objectActions({ state, faces }, selection);
  const bold = actions.find((action) => action.id === 'bold');
  if (!bold) throw new Error('an edge must offer its thickness');
  const strip = selectionContextStatus({ state, faces }, [selection]);
  if (!strip) throw new Error('an edge on the drawing must have a strip');
  const heading = describeSelection(state.scene, faces, selection);
  if (!heading) throw new Error('an edge on the drawing must have a heading');
  return [
    { where: 'строка состояния', text: strip.message.replace(/ — .*$/s, '') },
    { where: 'заголовок меню и инспектора', text: heading },
    { where: 'подпись толщины', text: bold.label },
    { where: 'правило строки каталога', text: lineLabel(state.scene, edgeLine(selection.pointIds, style)) },
  ];
}

describe('a continued edge and an edge with an arrow are called what they now are', () => {
  it('calls the object by the noun of its own kind and by no other', () => {
    const start = cube();
    let checked = 0;
    for (const selection of edgeSelections(start)) {
      if (selection.kind !== 'edge') continue;
      for (const dressing of EDGE_DRESSINGS) {
        const state = run(start, ...dressing.dress(selection.key, selection.pointIds[1]));
        for (const phrase of edgePhrases(state, selection)) {
          const where = `${selection.key} ${dressing.kind} · ${phrase.where}: ${phrase.text}`;
          expect(says(phrase.text, dressing.stem), where).toBe(true);
          for (const other of EDGE_DRESSINGS) {
            if (other.kind === dressing.kind) continue;
            expect(says(phrase.text, other.stem), where).toBe(false);
          }
        }
        checked += 1;
      }
    }
    // Twelve edges of a cube from both of their faces, dressed as each of the three kinds.
    expect(checked).toBe(72);
  });

  it('spells one and the same name on every surface that writes letters at all', () => {
    const start = cube();
    for (const selection of edgeSelections(start)) {
      if (selection.kind !== 'edge') continue;
      for (const dressing of EDGE_DRESSINGS) {
        const state = run(start, ...dressing.dress(selection.key, selection.pointIds[1]));
        const written = edgePhrases(state, selection)
          .map((phrase) => ({ where: phrase.where, name: lettersIn(phrase.text) }))
          .filter((phrase) => phrase.name !== '');
        const first = written[0];
        expect(first.name).not.toBe('');
        for (const phrase of written) {
          expect(`${phrase.where}: ${phrase.name}`, `${selection.key} ${dressing.kind}`)
            .toBe(`${phrase.where}: ${first.name}`);
        }
      }
    }
  });

  /**
   * The undirected words keep the undirected name whichever face handed the pair over;
   * the directed one spells the ends its arrow runs between and turns round with it.
   */
  it('keeps an edge and a continued edge undirected, and names a vector along its arrow', () => {
    const start = cube();
    const nameIn = (state: AppState, selection: SceneObjectSelection): string =>
      lettersIn(describeSelection(state.scene, facesOf(state), selection) ?? '');
    for (const selection of edgeSelections(start)) {
      if (selection.kind !== 'edge') continue;
      const [first, second] = selection.pointIds;
      const flipped: SceneObjectSelection = { kind: 'edge', key: selection.key, pointIds: [second, first] };
      for (const dressing of [EDGE_DRESSINGS[0], EDGE_DRESSINGS[2]]) {
        const state = run(start, ...dressing.dress(selection.key, second));
        expect(nameIn(state, flipped), `${selection.key} ${dressing.kind}`).toBe(nameIn(state, selection));
      }
      const towards = run(start, { type: 'set-edge-arrow', key: selection.key, to: second });
      const back = run(start, { type: 'set-edge-arrow', key: selection.key, to: first });
      expect(nameIn(towards, selection), selection.key).not.toBe(nameIn(back, selection));
      // Each of the two is written in its own arrow's order, and the click's order does
      // not enter into it: the same vector met from the other face keeps its name.
      expect(nameIn(towards, flipped), selection.key).toBe(nameIn(towards, selection));
    }
  });
});
