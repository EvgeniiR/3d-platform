import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { displayName } from '../math/format';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { addPoint, canonicalEdgeKey, findPointByDefinition } from '../model/sceneObjects';
import type { PointDef } from '../model/types';
import { parseDocument, validateDocumentState } from './persist';
import { liveSelection, type SceneObjectSelection } from './selection';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';
import { run } from '../test/storeHarness';

/** The figure's faces are derived from the vertices — the scene no longer holds them. */
function faceIdsOf(state: AppState): string[][] {
  return computeFigure(state.scene, resolveScene(state.scene)).faces.map((face) => face.ids);
}

describe('drawn segments and derived points', () => {
  it('drawing an edge again does not turn it into a construction', () => {
    const initial = createInitialState();
    const face = faceIdsOf(initial)[0];
    const state = reducer(initial, { type: 'add-segment', a: face[0], b: face[1] });
    expect(state.scene).toBe(initial.scene);
    expect(state.scene.segments).toHaveLength(0);
  });

  it('the reducer protects a topological edge even from a direct destructive action', () => {
    const initial = createInitialState();
    const [a, b] = faceIdsOf(initial)[0];
    const withLegacyEdge: AppState = {
      ...initial,
      scene: { ...initial.scene, segments: [{ id: 'topology', a, b, kind: 'edge' }] },
    };
    const state = reducer(withLegacyEdge, { type: 'remove-segment', id: 'topology' });
    expect(state.scene.segments).toHaveLength(1);
    expect(state.message?.text).toContain('не может быть удалено');
  });

  /**
   * The projection onto a line is one construction, and the platform has to know it as one.
   *
   * The two ends of a line reach a definition in whatever order the surface that asked held
   * them, and the line does not have one: the foot of the perpendicular onto CA is the foot
   * onto AC. While the comparison read that order literally, the platform did not recognize
   * the point it had built itself — nothing could offer to remove it, and asking for it again
   * answered with someone else's point standing in the way.
   */
  it('recognizes the projection it has already built, whichever way the line was read', () => {
    const initial = createInitialState();
    const id = (name: string) => initial.scene.points.find((point) => point.name === name)!.id;
    const def: PointDef = { kind: 'foot-line', point: id('D1'), a: id('A'), b: id('C') };
    const swapped: PointDef = { kind: 'foot-line', point: id('D1'), a: id('C'), b: id('A') };
    const built = reducer(initial, { type: 'add-derived-point', def });
    const foot = built.scene.points.filter((point) => point.role === 'aux');
    expect(foot).toHaveLength(1);

    // The construction, asked for by the other end of the same line, is this very point.
    expect(findPointByDefinition(built.scene, swapped)?.id).toBe(foot[0].id);
    const again = reducer(built, { type: 'add-derived-point', def: swapped });
    expect(again.scene.points.filter((point) => point.role === 'aux')).toHaveLength(1);
    expect(again.message?.text).toContain(displayName(foot[0].name));
  });

  /**
   * The refusal says whose point is in the way.
   *
   * Asked for a construction it has already made, the platform is standing in its own way,
   * and now it says so — it used to answer “Point N is already here” and talk about its own
   * work as if a stranger had left it there. That sentence is kept for what it really means:
   * a point built some other way that happens to occupy the place. The two are told apart by
   * `sameDefinition`, not by position — the centre of a square face stands exactly where the
   * midpoint of its diagonal does, and is a different construction all the same.
   */
  it('tells its own construction apart from another point standing in the place', () => {
    const initial = createInitialState();
    const id = (name: string) => initial.scene.points.find((point) => point.name === name)!.id;
    const projection: PointDef = { kind: 'foot-line', point: id('D1'), a: id('A'), b: id('C') };
    const built = reducer(initial, { type: 'add-derived-point', def: projection });
    const foot = built.scene.points.filter((point) => point.role === 'aux')[0];

    const again = reducer(built, {
      type: 'add-derived-point',
      def: { ...projection, a: id('C'), b: id('A') },
    });
    expect(again.message?.text).toBe(`Эта точка уже построена: ${displayName(foot.name)}`);

    const middle = reducer(initial, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: id('A'), b: id('C') },
    });
    const centrePoint = middle.scene.points.filter((point) => point.role === 'aux')[0];
    const centre = reducer(middle, {
      type: 'add-derived-point',
      def: {
        kind: 'face-center',
        refs: [id('A'), id('B'), id('C'), id('D')],
        definition: 'parallelogram-diagonals',
      },
    });
    expect(centre.message?.text).toBe(`Здесь уже есть точка ${displayName(centrePoint.name)}`);
  });

  /**
   * Identity is a question about a definition, not a rewrite of the document. A file written
   * before the two writings were recognized as one holds both of them, and opening it gives
   * back both points with their names: a lesson does not lose a letter it was drawn with.
   */
  it('keeps both points of a document that spelled one projection two ways', () => {
    const initial = createInitialState();
    const id = (name: string) => initial.scene.points.find((point) => point.name === name)!.id;
    const first = addPoint(initial.scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'foot-line', point: id('D1'), a: id('A'), b: id('C') },
    });
    const second = addPoint(first.scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'foot-line', point: id('D1'), a: id('C'), b: id('A') },
    });
    const state: AppState = { ...initial, scene: second.scene };
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(state))));
    expect(parsed).not.toBeNull();

    const restored = reducer(createInitialState(), { type: 'apply-document', document: parsed! });
    expect(restored.scene.points.filter((point) => point.role === 'aux').map((point) => point.name)).toEqual(['M', 'N']);
    expect(resolveScene(restored.scene).errors).toEqual([]);
  });
});

describe('the intersection of a selected pair of lines', () => {
  /**
   * The trace-method gesture: the line AQ meets the line of edge A₁B₁ beyond the end of
   * both, so one press continues both lines and builds the point — and Ctrl+Z takes back
   * all three changes at once, because one press is one construction.
   */
  function traceState(): { state: AppState; selections: SceneObjectSelection[] } {
    const byName = new Map(createInitialState().scene.points.map((point) => [point.name, point.id]));
    const withQ = run(createInitialState(), {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '17/5', y: '0', z: '2' },
      name: 'Q',
    });
    const q = withQ.scene.points.find((point) => point.name === 'Q')!.id;
    const state = run(withQ, { type: 'add-segment', a: byName.get('A')!, b: q });
    const segment = state.scene.segments.at(-1)!;
    return {
      state,
      selections: [
        {
          kind: 'edge',
          key: canonicalEdgeKey(byName.get('A1')!, byName.get('B1')!),
          pointIds: [byName.get('A1')!, byName.get('B1')!],
        },
        { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] },
      ],
    };
  }

  it('continues both lines and builds the point in one undoable step', () => {
    const { state, selections } = traceState();
    const built = reducer(state, { type: 'intersect-lines', selections });

    expect(built.scene.points).toHaveLength(state.scene.points.length + 1);
    const point = built.scene.points.at(-1)!;
    expect(point.def).toMatchObject({ kind: 'cross-lines' });
    expect(vApprox(resolveScene(built.scene).byId.get(point.id)!.position!)).toEqual([34 / 5, 0, 4]);
    expect(built.scene.edgeStyles).toEqual([{ key: (selections[0] as { key: string }).key, extend: true }]);
    expect(built.scene.segments.at(-1)!.extend).toBe(true);
    expect(built.message?.text).toContain('Прямые продолжены');

    expect(built.history.past).toHaveLength(state.history.past.length + 1);
    expect(reducer(built, { type: 'undo' }).scene).toBe(state.scene);
    // The document written after it is the ordinary one: nothing here needs a new format.
    expect(parseDocument(JSON.parse(JSON.stringify(toDocumentState(built)))).ok).toBe(true);
  });

  it('answers the second press without building a twin', () => {
    const { state, selections } = traceState();
    const built = reducer(state, { type: 'intersect-lines', selections });
    const again = reducer(built, { type: 'intersect-lines', selections });
    expect(again.scene).toBe(built.scene);
    expect(again.message?.text).toMatch(/^Эта точка уже построена/);
  });

  /**
   * The store asks for a line's crossings by the canonical pair of ends, because an edge
   * has no segment id — so «Поставить точку здесь» on the dashed continuation of an edge
   * lands on the crossing that is drawn there instead of on the nearest quarter.
   */
  it('takes an edge continuation click to the crossing, found by the line key', () => {
    const { state } = traceState();
    const byName = new Map(state.scene.points.map((point) => [point.name, point.id]));
    const placed = reducer(state, {
      type: 'place-point-at',
      hit: { kind: 'line', pointIds: [byName.get('A1')!, byName.get('B1')!], at: [6.9, 0, 4] },
    });
    const point = placed.scene.points.at(-1)!;
    expect(point.def).toMatchObject({ kind: 'cross-lines' });
    expect(vApprox(resolveScene(placed.scene).byId.get(point.id)!.position!)).toEqual([34 / 5, 0, 4]);
  });

  /**
   * A hidden line is off the drawing and therefore off every hit test (D-055, D-073), and
   * a crossing candidate is a hit test: a click on a visible line must not be pulled to its
   * crossing with an invisible one. The task outranks the decluttering, though — a line the
   * statement or a task field names is drawn whatever its flag says, and keeps its
   * crossings with it. One question, `hiddenObjects`, answers both.
   */
  it('drops the crossings of a hidden line and keeps those of one the task names', () => {
    const start = createInitialState();
    const byName = new Map(start.scene.points.map((point) => [point.name, point.id]));
    const drawn = run(
      start,
      { type: 'add-segment', a: byName.get('A')!, b: byName.get('B1')! },
      { type: 'add-segment', a: byName.get('B')!, b: byName.get('A1')! },
    );
    const diagonal = drawn.scene.segments.find((segment) => segment.a === byName.get('A')!)!;
    const crossing = drawn.scene.segments.find((segment) => segment.a === byName.get('B')!)!;
    // The centre of the face ABB₁A₁, where the two diagonals cross.
    const hit = {
      kind: 'line' as const,
      pointIds: [diagonal.a, diagonal.b] as [string, string],
      at: [2, 0, 2] as [number, number, number],
    };

    expect(reducer(drawn, { type: 'place-point-at', hit }).scene.points.at(-1)!.def).toMatchObject({ kind: 'cross-lines' });

    // With the second diagonal off the drawing the same click means the middle of the one
    // line that is drawn — the same place, but not a crossing with something invisible.
    const hidden = run(drawn, { type: 'set-object-hidden', object: { kind: 'segment', id: crossing.id }, hidden: true });
    expect(reducer(hidden, { type: 'place-point-at', hit }).scene.points.at(-1)!.def).toMatchObject({ kind: 'midpoint' });

    // The hidden line put into the task is drawn again, and so is its crossing.
    const asked = run(hidden, {
      type: 'set-task-from-selection',
      selections: [
        { kind: 'segment', id: crossing.id, pointIds: [crossing.a, crossing.b] },
        { kind: 'edge', key: canonicalEdgeKey(byName.get('A')!, byName.get('B')!), pointIds: [byName.get('A')!, byName.get('B')!] },
      ],
    });
    expect(reducer(asked, { type: 'place-point-at', hit }).scene.points.at(-1)!.def).toMatchObject({ kind: 'cross-lines' });
  });

  it('says why a pair that cannot meet builds nothing', () => {
    const byName = new Map(createInitialState().scene.points.map((point) => [point.name, point.id]));
    const state = createInitialState();
    const skew: SceneObjectSelection[] = [
      {
        kind: 'edge',
        key: canonicalEdgeKey(byName.get('A')!, byName.get('B')!),
        pointIds: [byName.get('A')!, byName.get('B')!],
      },
      {
        kind: 'edge',
        key: canonicalEdgeKey(byName.get('C')!, byName.get('C1')!),
        pointIds: [byName.get('C')!, byName.get('C1')!],
      },
    ];
    const refused = reducer(state, { type: 'intersect-lines', selections: skew });
    expect(refused.scene).toBe(state.scene);
    expect(refused.message?.text).toBe('Пересечения нет: прямые скрещиваются: они не параллельны и не лежат в одной плоскости');
  });

  it('ignores a pair whose object is no longer on the drawing', () => {
    const { state, selections } = traceState();
    const stale: SceneObjectSelection[] = [selections[0], { kind: 'segment', id: 'gone', pointIds: ['gone-a', 'gone-b'] }];
    expect(reducer(state, { type: 'intersect-lines', selections: stale })).toBe(state);
  });
});

describe('circles of a face', () => {
  function withCircle(): AppState {
    const start = createInitialState();
    return reducer(start, { type: 'add-face-circle', kind: 'face-incircle', refs: faceIdsOf(start)[0] });
  }

  it('builds the circle and its centre in one step of history', () => {
    const state = withCircle();
    expect(state.scene.circles).toHaveLength(1);
    expect(state.scene.points.filter((point) => point.def.kind === 'face-incenter')).toHaveLength(1);

    // One step: undo removes both things at once.
    const undone = reducer(state, { type: 'undo' });
    expect(undone.scene.circles).toHaveLength(0);
    expect(undone.scene.points.filter((point) => point.role === 'aux')).toHaveLength(0);
  });

  it('does not build the same circle twice', () => {
    const state = withCircle();
    const again = reducer(state, {
      type: 'add-face-circle',
      kind: 'face-incircle',
      // The same circle on the same face, only the vertices are listed from another corner.
      refs: [...faceIdsOf(state)[0]].reverse(),
    });
    expect(again.scene.circles).toHaveLength(1);
    expect(again.message?.text).toContain('уже построена');
  });

  it('lets the centre outlive the circle it came from', () => {
    const state = withCircle();
    const removed = reducer(state, { type: 'remove-circle', id: state.scene.circles[0].id });
    expect(removed.scene.circles).toHaveLength(0);
    expect(removed.scene.points.filter((point) => point.def.kind === 'face-incenter')).toHaveLength(1);
  });

  it('drops a circle whose face lost a vertex', () => {
    const state = withCircle();
    const circle = state.scene.circles[0];
    if (circle.kind !== 'face-incircle') throw new Error('Expected a face incircle');
    const cut = reducer(state, { type: 'remove-point', id: circle.refs[0] });
    expect(cut.scene.circles).toHaveLength(0);
  });

  it('carries circles and their style through the document', () => {
    const state = reducer(withCircle(), {
      type: 'set-circle-color',
      id: 'c:in:A|B|C|D',
      color: 'red',
    });
    const document = toDocumentState(state);
    const parsed = validateDocumentState(JSON.parse(JSON.stringify(document)));
    expect(parsed?.scene.circles).toEqual(state.scene.circles);
  });
});

describe('segment styling', () => {
  /** A cube plus the drawn diagonal AC₁ — the styling is edited on it. */
  function withDiagonal() {
    const start = createInitialState();
    const nameToId = new Map(start.scene.points.map((p) => [p.name, p.id]));
    const state = reducer(start, {
      type: 'add-segment',
      a: nameToId.get('A') as string,
      b: nameToId.get('C1') as string,
    });
    const segment = state.scene.segments[state.scene.segments.length - 1];
    return { state, id: segment.id };
  }

  const find = (state: AppState, id: string) =>
    state.scene.segments.find((s) => s.id === id) as NonNullable<ReturnType<typeof state.scene.segments.find>>;

  it('colour, boldness and arrow are set independently', () => {
    const { state, id } = withDiagonal();
    expect(find(state, id).color).toBeUndefined();

    const red = reducer(state, { type: 'set-segment-color', id, color: 'red' });
    expect(find(red, id).color).toBe('red');

    const bold = reducer(red, { type: 'toggle-segment-bold', id });
    expect(find(bold, id).bold).toBe(true);
    // Styling accumulates rather than replacing each other.
    expect(find(bold, id).color).toBe('red');

    const vector = reducer(bold, { type: 'toggle-segment-arrow', id });
    expect(find(vector, id).arrow).toBe(true);
    expect(find(vector, id).bold).toBe(true);
    expect(find(vector, id).color).toBe('red');
  });

  it('a vector removes the line extension: its end is an arrow', () => {
    const { state, id } = withDiagonal();
    const extended = reducer(state, { type: 'toggle-segment-extend', id });
    expect(find(extended, id).extend).toBe(true);

    const vector = reducer(extended, { type: 'toggle-segment-arrow', id });
    expect(find(vector, id).arrow).toBe(true);
    expect(find(vector, id).extend).toBe(false);
  });

  it('a line extension removes the arrow, and the direction can be reversed', () => {
    const { state, id } = withDiagonal();
    const vector = reducer(state, { type: 'toggle-segment-arrow', id });
    const extended = reducer(vector, { type: 'toggle-segment-extend', id });
    expect(find(extended, id).extend).toBe(true);
    expect(find(extended, id).arrow).toBe(false);

    const before = find(extended, id);
    const reversed = reducer(extended, { type: 'reverse-segment', id });
    expect(find(reversed, id).a).toBe(before.b);
    expect(find(reversed, id).b).toBe(before.a);
  });

  it('the selection lives outside the document: deleting a segment cancels it by itself', () => {
    const { state, id } = withDiagonal();
    const selection: SceneObjectSelection = {
      kind: 'segment',
      id,
      pointIds: [state.scene.segments[state.scene.segments.length - 1].a, state.scene.segments[state.scene.segments.length - 1].b],
    };
    const faces = () => computeFigure(state.scene, resolveScene(state.scene)).faces;
    expect(liveSelection(selection, state.scene, faces())).toBe(selection);

    const removed = reducer(state, { type: 'remove-segment', id });
    expect(liveSelection(selection, removed.scene, faces())).toBeNull();
  });

  it('a drawn segment is made dashed and solid again, and the dash is one undo step', () => {
    const { state, id } = withDiagonal();
    const dashed = reducer(state, { type: 'toggle-segment-dashed', id });
    expect(find(dashed, id).dashed).toBe(true);
    // The dash accumulates with the other looks and is compatible with the arrow.
    const vector = reducer(reducer(dashed, { type: 'set-segment-color', id, color: 'red' }), { type: 'toggle-segment-arrow', id });
    expect(find(vector, id)).toMatchObject({ dashed: true, color: 'red', arrow: true });

    const solid = reducer(dashed, { type: 'toggle-segment-dashed', id });
    expect('dashed' in find(solid, id)).toBe(false);
    expect(find(reducer(dashed, { type: 'undo' }), id).dashed).toBeUndefined();
  });

  it('the dash survives saving and reading, and a malformed one is refused with its path', () => {
    const { state, id } = withDiagonal();
    const dashed = reducer(state, { type: 'toggle-segment-dashed', id });
    const document = JSON.parse(JSON.stringify(toDocumentState(dashed)));
    expect(validateDocumentState(document)?.scene.segments.find((s) => s.id === id)?.dashed).toBe(true);

    const parsed = parseDocument({
      ...document,
      scene: { ...document.scene, segments: document.scene.segments.map((s: object) => ({ ...s, dashed: 'yes' })) },
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors.map((issue) => issue.path)).toContain('scene.segments[0].dashed');
  });

  it('styling is undone step by step', () => {
    const { state, id } = withDiagonal();
    const red = reducer(state, { type: 'set-segment-color', id, color: 'red' });
    const bold = reducer(red, { type: 'toggle-segment-bold', id });

    const back = reducer(bold, { type: 'undo' });
    expect(find(back, id).bold).toBeFalsy();
    expect(find(back, id).color).toBe('red');

    const further = reducer(back, { type: 'undo' });
    expect(find(further, id).color).toBeUndefined();
  });

  it('styling survives saving and reading', () => {
    const { state, id } = withDiagonal();
    const styled = reducer(reducer(state, { type: 'set-segment-color', id, color: 'green' }), {
      type: 'toggle-segment-arrow',
      id,
    });

    const saved = validateDocumentState(JSON.parse(JSON.stringify(toDocumentState(styled))));
    const segment = saved?.scene.segments.find((s) => s.id === id);
    expect(segment?.color).toBe('green');
    expect(segment?.arrow).toBe(true);
    expect(segment?.bold).toBeUndefined();
  });

  // Previously an unfamiliar colour was silently dropped for the sake of forward compatibility.
  // The document version is now checked separately and strictly, so such a colour can only come
  // from an author's mistake — and it is reported, not hidden.
  it('an unfamiliar colour name is an error that points to the place', () => {
    const { state, id } = withDiagonal();
    const raw = JSON.parse(JSON.stringify(toDocumentState(state)));
    const broken = raw.scene.segments.find((s: { id: string }) => s.id === id);
    broken.color = 'ультрамарин';

    const parsed = parseDocument(raw);
    expect(parsed.ok).toBe(false);
    expect(!parsed.ok && parsed.errors[0].path).toContain('color');
  });
});

describe('topology edge styling', () => {
  it('stores color and weight by canonical edge key and undoes them independently', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);

    const red = reducer(start, { type: 'set-edge-color', key, color: 'red' });
    const bold = reducer(red, { type: 'toggle-edge-bold', key });
    expect(bold.scene.edgeStyles).toContainEqual({ key, color: 'red', bold: true });

    const back = reducer(bold, { type: 'undo' });
    expect(back.scene.edgeStyles).toContainEqual({ key, color: 'red' });
  });

  /**
   * The edge gains the other half of the line vocabulary in the same record: a dashed
   * continuation past both vertices, and an arrow at a named end. The two exclude each
   * other for the reason a drawn line's do — a vector ends at its arrowhead.
   */
  it('continues an edge and takes the continuation back, without touching the figure', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);

    const extended = reducer(start, { type: 'toggle-edge-extend', key });
    expect(extended.scene.edgeStyles).toContainEqual({ key, extend: true });
    // The hull still owns the line: no second segment appears over the edge (D-030).
    expect(extended.scene.segments).toEqual(start.scene.segments);

    const back = reducer(extended, { type: 'toggle-edge-extend', key });
    expect(back.scene.edgeStyles.find((style) => style.key === key)?.extend).toBeUndefined();
  });

  it('points an edge at one of its own ends and turns it round', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);

    const towards = reducer(start, { type: 'set-edge-arrow', key, to: b.id });
    expect(towards.scene.edgeStyles).toContainEqual({ key, arrowTo: b.id });

    const back = reducer(towards, { type: 'set-edge-arrow', key, to: a.id });
    expect(back.scene.edgeStyles).toContainEqual({ key, arrowTo: a.id });

    const none = reducer(back, { type: 'set-edge-arrow', key, to: null });
    expect(none.scene.edgeStyles.find((style) => style.key === key)?.arrowTo).toBeUndefined();
  });

  it('refuses an arrow that stands on neither end of the edge', () => {
    const start = createInitialState();
    const [a, b, c] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);
    expect(reducer(start, { type: 'set-edge-arrow', key, to: c.id })).toBe(start);
  });

  it('keeps an edge vector and its continuation mutually exclusive', () => {
    const start = createInitialState();
    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);
    const style = (state: AppState) => state.scene.edgeStyles.find((candidate) => candidate.key === key);

    const extended = reducer(start, { type: 'toggle-edge-extend', key });
    const vector = reducer(extended, { type: 'set-edge-arrow', key, to: b.id });
    expect(style(vector)?.arrowTo).toBe(b.id);
    expect(style(vector)?.extend).toBeUndefined();

    const continued = reducer(vector, { type: 'toggle-edge-extend', key });
    expect(style(continued)?.extend).toBe(true);
    expect(style(continued)?.arrowTo).toBeUndefined();
  });

  it('keeps identity for stale segment and nonexistent topology-edge styling actions', () => {
    const start = createInitialState();
    expect(reducer(start, { type: 'toggle-segment-extend', id: 'gone' })).toBe(start);
    expect(reducer(start, { type: 'set-edge-color', key: 'ghost|edge', color: 'red' })).toBe(start);
    expect(reducer(start, { type: 'toggle-edge-bold', key: 'ghost|edge' })).toBe(start);
    expect(reducer(start, { type: 'toggle-edge-extend', key: 'ghost|edge' })).toBe(start);
    expect(reducer(start, { type: 'set-edge-arrow', key: 'ghost|edge', to: null })).toBe(start);

    const [a, b] = start.scene.points;
    const key = canonicalEdgeKey(a.id, b.id);
    const red = reducer(start, { type: 'set-edge-color', key, color: 'red' });
    expect(reducer(red, { type: 'set-edge-color', key, color: 'red' })).toBe(red);
  });
});

describe('what a construction hands back', () => {
  const nameId = (state: AppState, name: string): string => state.scene.points.find((point) => point.name === name)!.id;

  it('names the section it built, and says so as a success', () => {
    const start = createInitialState();
    const plane: [string, string, string] = [nameId(start, 'A'), nameId(start, 'B'), nameId(start, 'C1')];
    const built = reducer(start, { type: 'add-section', plane: { refs: plane } });
    expect(built.created).toEqual({ kind: 'section', id: built.scene.sections[0].id });
    expect(built.message?.text).toBe('Сечение ABC₁ построено');
    expect(built.message?.undo).toBe(true);
  });

  it('names the point a construction over several objects built', () => {
    const start = createInitialState();
    const def: PointDef = { kind: 'midpoint', a: nameId(start, 'A'), b: nameId(start, 'B') };
    const built = reducer(start, { type: 'add-derived-point', def, reveal: true });
    const point = built.scene.points.at(-1)!;
    expect(built.created).toEqual({ kind: 'point', id: point.id });
    expect(built.message?.text).toContain(displayName(point.name));
  });

  /**
   * The same action as a toggle on a face hands nothing over.
   *
   * «Добавить центр грани» becomes «Убрать центр грани» on the very button that was
   * pressed, so moving the column to the new point would take the teacher away from the
   * object they are working on and from the rest of its list.
   */
  it('hands nothing over when the press is a toggle on the object itself', () => {
    const start = createInitialState();
    const def: PointDef = { kind: 'midpoint', a: nameId(start, 'A'), b: nameId(start, 'B') };
    const built = reducer(start, { type: 'add-derived-point', def });
    expect(built.scene.points).toHaveLength(start.scene.points.length + 1);
    expect(built.created).toBeNull();
  });

  /**
   * A round solid's axial and transverse cuts are toggles on the body too, but a section is
   * not a point: its column holds «Параллельный перенос», its letters and its task, and the
   * body's «Убрать …» stays one selection away.
   */
  it("names the section a round solid's own press built", () => {
    const cylinder = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const bodyId = cylinder.scene.bodies[0].id;
    for (const type of ['add-axial-section', 'add-transverse-section'] as const) {
      const built = reducer(cylinder, { type, bodyId });
      expect(built.created).toEqual({ kind: 'section', id: built.scene.sections[0].id });
      expect(built.message?.undo).toBe(true);
      // Asked again, it is refused over its own work and hands nothing new over.
      const again = reducer({ ...built, created: null }, { type, bodyId });
      expect(again.created).toBeNull();
    }
  });

  it('names the point two lines already meet at, with nothing left to build', () => {
    const start = createInitialState();
    const q = reducer(start, {
      type: 'add-derived-point',
      def: { kind: 'coords', x: '17/5', y: '0', z: '2' },
      name: 'Q',
    });
    const withSegment = reducer(q, {
      type: 'add-segment',
      a: nameId(q, 'A'),
      b: nameId(q, 'Q'),
    });
    const segment = withSegment.scene.segments.at(-1)!;
    const selections: SceneObjectSelection[] = [
      {
        kind: 'edge',
        key: canonicalEdgeKey(nameId(withSegment, 'A1'), nameId(withSegment, 'B1')),
        pointIds: [nameId(withSegment, 'A1'), nameId(withSegment, 'B1')],
      },
      { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] },
    ];
    const built = reducer(withSegment, { type: 'intersect-lines', selections });
    const again = reducer(built, { type: 'intersect-lines', selections });
    // The second press builds nothing, and the answer to «где же она» is the point itself.
    expect(again.scene).toBe(built.scene);
    expect(again.created).toEqual({ kind: 'point', id: built.scene.points.at(-1)!.id });
  });

  it('is workspace memory: no document carries it, and undo does not disturb it', () => {
    const start = createInitialState();
    const plane: [string, string, string] = [nameId(start, 'A'), nameId(start, 'B'), nameId(start, 'C1')];
    const built = reducer(start, { type: 'add-section', plane: { refs: plane } });
    expect(toDocumentState(built)).not.toHaveProperty('created');
    expect(reducer(built, { type: 'undo' }).created).toEqual(built.created);
    expect(createInitialState().created).toBeNull();
  });
});
