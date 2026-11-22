import { afterEach, describe, expect, it } from 'vitest';
import { statementReferenceNode, statementTextNode } from '../app/document';
import { parseDocument } from '../app/persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type AppState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../math/dimension';
import { addPoint, withBody, withSection } from '../model/sceneObjects';
import { activeParams, getTemplate } from '../model/templates';
import { SPACE_TARGET } from '../model/types';
import { classVariantsEligibility } from './classVariants';
import { LIBRARY } from './library';
import { createSceneStatement, generatedStatementWarning, resolveStatementReference, statementParts, statementText } from './statement';

afterEach(() => setAppLocale('ru'));

function open(id: string): AppState {
  const task = LIBRARY.find((candidate) => candidate.id === id);
  if (!task) throw new Error(id);
  return reducer(createInitialState(), { type: 'load-library-task', task });
}

function definitionNames(state: AppState): string[] {
  const names = new Map(state.scene.points.map((point) => [point.id, point.name]));
  return state.statement.mode === 'scene'
    ? state.statement.nodes.flatMap((node) =>
        node.kind === 'reference' && node.reference.kind === 'point' && node.reference.definition
          ? [names.get(node.reference.pointId)!]
          : [],
      )
    : [];
}

describe('complete premises in generated statements', () => {
  it('keeps the native round figure as the premise when imported extra bodies precede it', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'cone' });
    state = { ...state, taskKind: 'segment-length', slots: { segment: ['O', 'S'] } };
    const native = state.scene.bodies[0];
    const extra = { id: 'extra-sphere', kind: 'sphere' as const, center: 'O', radius: { kind: 'expr' as const, value: '9' } };
    const texts = [
      [native, extra],
      [extra, native],
    ].map((bodies) => {
      const arranged = { ...state, scene: { ...state.scene, bodies } };
      return statementText({ ...arranged, statement: createSceneStatement(arranged) });
    });
    expect(texts[0]).toContain('конус');
    expect(texts[0]).not.toContain('шар');
    expect(texts[1]).toBe(texts[0]);
  });

  it('retains the figure kind and midpoint premise when library givens change', () => {
    let state = open('cube-midpoint-angle');
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    expect(statementText(state)).toContain('куб ABCDA₁B₁C₁D₁');
    expect(statementText(state)).toContain('диагональ грани = 4√2');
    expect(statementText(state)).toContain('M — середина CC₁');
    expect(statementText(state)).not.toContain('с ребром');
    expect(statementParts(state).some((part) => part.kind === 'reference' && part.broken)).toBe(false);
    const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const loaded = applyDocumentState(createInitialState(), parsed.document);
    expect(statementText(loaded)).toBe(statementText(state));
    expect(definitionNames(loaded)).toEqual(['M']);
    state = reducer(state, { type: 'rename-point', id: state.scene.points.find((point) => point.name === 'M')!.id, name: 'Q' });
    expect(statementText(state)).toContain('Q — середина CC₁');
    expect(statementText(state)).toContain('AQ');
  });

  it('keeps supported task-book premises complete and explicitly refuses incomplete angular definitions after a mode switch', () => {
    const angular = new Set([
      'school-cylinder-axial-section',
      'school-cone-axial-section',
      'school-cone-half-height-section',
      'school-sphere-great-section',
      'school-sphere-latitude-section',
    ]);
    for (const task of LIBRARY.filter((candidate) => candidate.extras?.length)) {
      const initial = open(task.id);
      const template = getTemplate(task.template.id)!;
      for (const selector of activeParams(template, initial.scene.template?.params)) {
        if (selector.kind !== 'choice' || selector.role !== 'givens') continue;
        const option = selector.options.find(
          (candidate) => candidate.value !== (initial.scene.template?.params[selector.key] ?? selector.default),
        );
        if (!option) continue;
        const changed = reducer(initial, { type: 'set-template-param', key: selector.key, value: option.value });
        if (changed.templateError) continue;
        const broken = statementParts(changed).filter((part) => part.kind === 'reference' && part.broken);
        if (angular.has(task.id)) {
          expect(broken.length, task.id).toBeGreaterThan(0);
          expect(generatedStatementWarning(changed), task.id).toContain('полным математическим определением');
          expect(
            statementParts(initial).filter((part) => part.kind === 'reference' && part.broken),
            task.id,
          ).toEqual([]);
        } else expect(broken, task.id).toEqual([]);
        expect(definitionNames(changed).length, task.id).toBeGreaterThan(0);
        break;
      }
    }
  });

  it('adds and removes task-relevant definitions in dependency order without rewriting authored wording', () => {
    let state = createInitialState();
    state = reducer(state, { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    const m = state.scene.points.find((point) => point.name === 'M')!.id;
    state = reducer(state, { type: 'add-derived-point', name: 'N', def: { kind: 'midpoint', a: m, b: 'C' } });
    const n = state.scene.points.find((point) => point.name === 'N')!.id;
    expect(definitionNames(state)).toEqual([]);
    state = reducer(state, { type: 'slot-add-point', key: 'l1', id: 'A' });
    state = reducer(state, { type: 'slot-add-point', key: 'l1', id: n });
    expect(definitionNames(state)).toEqual(['M', 'N']);
    expect(statementText(state)).toContain('N — середина CM');
    state = reducer(state, { type: 'restart-slot', key: 'l1' });
    expect(definitionNames(state)).toEqual([]);
    state = reducer(state, { type: 'set-scene-statement', nodes: [statementTextNode('Keep this teacher wording.')] });
    state = reducer(state, { type: 'slot-add-point', key: 'l1', id: n });
    expect(statementText(state)).toBe('Keep this teacher wording.');
  });

  it.each(['center-radius', 'section'] as const)(
    'generates a linked segment task through the live dependencies of a %s circle point',
    (kind) => {
      let state = reducer(createInitialState(), { type: 'set-task-kind', kind: 'segment-length' });
      let scene = state.scene;
      const z = kind === 'center-radius' ? '1' : '3';
      for (const [name, x, y, height] of [
        ['U', '0', '0', z],
        ['V', '2', '0', z],
        ['W', '0', '2', z],
        ['K', '1', '1', kind === 'center-radius' ? '1' : '0'],
        ['R', '1', '1', '2'],
        ['S', '1', '1', '4'],
      ])
        scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z: height } }).scene;

      let circleId: string;
      if (kind === 'center-radius') {
        scene = withSection(scene, ['U', 'V', 'W'], SPACE_TARGET);
        state = reducer(
          { ...state, scene },
          {
            type: 'add-auxiliary-circle',
            definition: { kind, planeId: scene.sections[0].id, center: 'K', radius: { kind: 'to-point', from: 'R', to: 'S' } },
          },
        );
        circleId = state.scene.circles[0].id;
      } else {
        scene = withBody(scene, { kind: 'sphere', center: 'K', radius: { kind: 'expr', value: '5' } });
        scene = withSection(scene, ['U', 'V', 'W'], scene.bodies[0].id);
        state = { ...state, scene };
        circleId = scene.sections[0].id;
      }

      state = reducer(state, { type: 'add-derived-point', name: 'M', def: { kind: 'on-circle', circleId, chart: 'positive', u: '0' } });
      state = reducer(state, { type: 'slot-add-point', key: 'segment', id: 'A' });
      state = reducer(state, { type: 'slot-add-point', key: 'segment', id: 'M' });
      expect(definitionNames(state)).toEqual(kind === 'center-radius' ? ['K', 'R', 'S', 'U', 'V', 'W', 'M'] : ['U', 'V', 'W', 'K', 'M']);
      expect(resolveStatementReference(state, { kind: 'taskField', key: 'segment' })).toMatchObject({ valid: true, text: 'AM' });
      expect(generatedStatementWarning(state)).toContain('полным математическим определением');
      if (kind === 'section') expect(statementText(state)).toContain('шар');
    },
  );

  it('preserves certified cylinder generator fractions without disclosing a derived height', () => {
    for (const id of ['cylinder-transverse-section']) {
      let state = open(id);
      state = reducer(state, { type: 'set-template-param', key: 'radiusMode', value: 'diameter' });
      if (state.templateId !== 'sphere')
        state = reducer(state, {
          type: 'set-template-param',
          key: 'heightMode',
          value: state.templateId === 'cone' ? 'slant' : 'axial-diagonal',
        });
      expect(state.templateError, id).toBeNull();
      expect(definitionNames(state), id).toEqual(['M', 'N', 'K']);
      const text = statementText(state);
      expect(text, id).not.toContain('высота равна');
      expect(text, id).not.toContain('прямоугольной системе координат');
      expect(
        statementParts(state).filter((part) => part.kind === 'reference' && part.broken),
        id,
      ).toEqual([]);
      expect(text).toContain('доля высоты от нижнего основания равна 1/2');
      expect(text).toContain('образующие точек M, N, K попарно различны');
    }
  });

  it('scales authored coordinate definitions but keeps ratios and angles dimensionless', () => {
    let state = createInitialState();
    const added = addPoint(state.scene, { name: 'P', role: 'aux', def: { kind: 'coords', x: '2', y: '1/2', z: '0' } });
    state = { ...state, scene: added.scene };
    expect(
      resolveStatementReference({ ...state, scale: SYMBOL_SCALE }, { kind: 'point', pointId: added.id, definition: true }).text,
    ).toContain('(2a; (1/2)a; 0)');
    expect(
      resolveStatementReference({ ...state, scale: unitScale('cm') }, { kind: 'point', pointId: added.id, definition: true }).text,
    ).toContain('(2 см; 1/2 см; 0)');
    const ratio = open('school-prism3-quarter-edge');
    const m = ratio.scene.points.find((point) => point.name === 'M')!.id;
    expect(resolveStatementReference({ ...ratio, scale: SYMBOL_SCALE }, { kind: 'point', pointId: m, definition: true }).text).toContain(
      '1 : 3',
    );
    expect(
      resolveStatementReference({ ...ratio, scale: unitScale('cm') }, { kind: 'point', pointId: m, definition: true }).text,
    ).not.toContain('см');
  });

  it('refuses an abbreviated unsupported surface definition without inventing given coordinates', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const added = addPoint(state.scene, {
      name: 'P',
      role: 'aux',
      def: { kind: 'on-body', bodyId: state.scene.bodies[0].id, surface: 'side', chart: 'positive', u: '0', v: '0', t: '1/3' },
    });
    state = { ...state, scene: added.scene, taskKind: 'segment-length', slots: { segment: ['O', added.id] } };
    // The authored typed reference remains unavailable until the teacher supplies a full relation.
    state = {
      ...state,
      statement: {
        mode: 'scene',
        edited: true,
        nodes: [
          statementTextNode('Radius '),
          statementReferenceNode({ kind: 'parameter', key: 'r' }),
          statementTextNode('. '),
          statementReferenceNode({ kind: 'point', pointId: added.id, definition: true }),
        ],
      },
    };
    expect(statementText(state)).toContain('определение точки P недоступно');
    expect(statementText(state)).not.toContain('координат');
    expect(classVariantsEligibility(state)).toMatchObject({ ok: false, code: 'statement-incomplete' });
  });

  it('defines directed affine points with grouped coefficients and retains original face fractions', () => {
    let state = createInitialState();
    const line = addPoint(state.scene, { name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '-1/2' } });
    state = { ...state, scene: line.scene };
    expect(resolveStatementReference(state, { kind: 'point', pointId: line.id, definition: true }).text).toContain(
      'вектор AP = (-1/2)·вектор AB',
    );
    state = reducer(createInitialState(), { type: 'set-template-param', key: 'a', value: '1+√2+√3+√5+√7+√11' });
    const face = addPoint(state.scene, {
      name: 'P',
      role: 'aux',
      def: { kind: 'on-face', refs: ['B', 'C', 'D', 'A'], u: '1/2', v: '1/4' },
    });
    state = { ...state, scene: face.scene };
    expect(resolveStatementReference(state, { kind: 'point', pointId: face.id, definition: true })).toMatchObject({ valid: true });
    expect(resolveStatementReference(state, { kind: 'point', pointId: face.id, definition: true }).text).toContain(
      'вектор BP = (1/2)·вектор BC + (1/4)·вектор BA',
    );
  });

  it('distinguishes a triangle centroid and refuses a centre relation invalidated by edited vertices', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'pyramid' });
    const triangle = addPoint(state.scene, {
      name: 'G',
      role: 'aux',
      def: { kind: 'face-center', refs: ['A', 'B', 'S'], definition: 'triangle-medians' },
    });
    state = { ...state, scene: triangle.scene };
    expect(resolveStatementReference(state, { kind: 'point', pointId: triangle.id, definition: true }).text).toContain(
      'пересечения медиан треугольника ABS',
    );
    state = createInitialState();
    const quad = addPoint(state.scene, {
      name: 'G',
      role: 'aux',
      def: { kind: 'face-center', refs: ['A', 'B', 'C', 'D'], definition: 'parallelogram-diagonals' },
    });
    state = {
      ...state,
      scene: {
        ...quad.scene,
        points: quad.scene.points.map((point) =>
          point.id === 'D' && point.def.kind === 'coords' ? { ...point, def: { ...point.def, x: '1' } } : point,
        ),
      },
    };
    expect(resolveStatementReference(state, { kind: 'point', pointId: quad.id, definition: true })).toMatchObject({
      valid: false,
      broken: true,
    });
    for (const kind of ['face-incenter', 'face-circumcenter', 'face-common-circle-center'] as const) {
      const cube = createInitialState();
      const centre = addPoint(cube.scene, { name: 'G', role: 'aux', def: { kind, refs: ['A', 'B', 'C'] } });
      expect(
        resolveStatementReference({ ...cube, scene: centre.scene }, { kind: 'point', pointId: centre.id, definition: true }),
        kind,
      ).toMatchObject({ valid: false, broken: true });
    }
  });

  it('resolves figure kinds and point relations in the current interface language', () => {
    let state = open('cube-midpoint-angle');
    state = reducer(state, { type: 'set-template-param', key: 'definition', value: 'face-diagonal' });
    const stored = JSON.stringify(toDocumentState(state));
    setAppLocale('en');
    expect(statementText(state)).toContain('cube ABCDA₁B₁C₁D₁');
    expect(statementText(state)).toContain('midpoint of CC₁');
    expect(JSON.stringify(toDocumentState(state))).toBe(stored);
    expect(createSceneStatement(state)).toMatchObject({ generator: { kind: 'scene' } });
  });

  it('keeps complete generated givens live after native names change while value-only references retain their meaning', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    state = reducer(state, { type: 'rename-point', id: 'A', name: 'X' });
    expect(statementText(state)).toContain('XB = 4');
    expect(statementText(state)).toContain('XD = 3');
    expect(statementText(state)).toContain('XA₁ = 5');
    expect(statementText(state)).not.toContain('AB =');
    expect(resolveStatementReference(state, { kind: 'parameter', key: 'a' }).text).toBe('4');
    expect(resolveStatementReference(state, { kind: 'parameter', key: 'a', clause: true }).text).toBe('XB = 4');
    const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(state))));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(statementText(applyDocumentState(createInitialState(), parsed.document))).toBe(statementText(state));
    const authored = reducer(state, {
      type: 'set-scene-statement',
      nodes: [statementTextNode('AB is the teacher name: '), statementReferenceNode({ kind: 'parameter', key: 'a' })],
    });
    expect(statementText(reducer(authored, { type: 'rename-point', id: 'A', name: 'Y' }))).toBe('AB is the teacher name: 4');
  });

  it('keeps product library angle, face and coordinate-name recipes linked after native renaming', () => {
    const ids = [
      'supplement1-parallelepiped-tetrahedron-volume',
      'supplement1-tetrahedron-face-centres-volume',
      'supplement1-prism-face-centres-triangle',
      'supplement1-parallelogram-pyramid-abk',
      'supplement1-parallelepiped-a1d1-midpoint',
      'supplement1-prism-kb1c1-oblique-base',
      'supplement1-tetrahedron-mnk',
      'supplement1-tetrahedron-pq-parallel-cm',
      'supplement1-tetrahedron-pq-parallel-ck',
      'supplement1-pentagonal-pyramid-sac',
    ];
    for (const id of ids) {
      const initial = open(id);
      let state = initial;
      for (const [from, to] of [
        ['A', 'X'],
        ['B', 'Y'],
        ['C', 'Z'],
        ['D', 'W'],
        ['E', 'V'],
        ['S', 'T'],
      ]) {
        const point = initial.scene.points.find((point) => point.name === from);
        if (point) state = reducer(state, { type: 'rename-point', id: point.id, name: to });
      }
      const text = statementText(state);
      expect(text, id).not.toMatch(/∠BA[CD]|грани ABD|грани BCD|\bA\(0;/);
      expect(state.statement, id).toMatchObject({ edited: false, generator: { kind: 'library', taskId: id } });
      expect(
        statementParts(state).filter((part) => part.kind === 'reference' && part.broken),
        id,
      ).toEqual([]);
      if (id === 'supplement1-pentagonal-pyramid-sac') expect(text).toContain('X(0; 0; 0)');
      else if (text.includes('∠')) expect(text, id).toMatch(/∠YX[ZW]/);
    }
  });
});
