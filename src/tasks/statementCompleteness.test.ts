import { afterEach, describe, expect, it } from 'vitest';
import { createInitialState, reducer, type AppState } from '../app/store';
import { setAppLocale } from '../i18n/locale';
import { resolveScene } from '../model/resolveScene';
import { describeDefinition } from '../model/sceneWording';
import { addPoint, emptyScene, withBody, withCircle, withSection } from '../model/sceneObjects';
import { SPACE_TARGET, type Scene } from '../model/types';
import { templateScene } from '../test/scenes';
import { createSceneStatement, generatedStatementWarning, statementParts, statementText } from './statement';

afterEach(() => setAppLocale('ru'));

function generated(scene: Scene, taskKind: AppState['taskKind'], slots: AppState['slots']): AppState {
  const initial = createInitialState();
  const state = {
    ...initial,
    scene,
    taskKind,
    slots,
    templateId: scene.template?.id ?? 'empty',
    templateParams: scene.template?.params ?? {},
  };
  return { ...state, statement: createSceneStatement(state) };
}

describe('self-contained generated point definitions', () => {
  it.each([
    ['ru', 'точка касания ребра AB с окружностью, вписанной в грань ABC'],
    ['en', 'the point of tangency of edge AB with the incircle of face ABC'],
  ] as const)('states the unique point where a face incircle touches its side in %s', (locale, contact) => {
    setAppLocale(locale);
    const figure = templateScene('general-tetrahedron', { a: '6', b: '8', angle: '90', h: '5', foot: 'A' });
    const scene = withCircle(figure, 'face-incircle', ['A', 'B', 'C']);
    const circleId = scene.circles[0].id;
    for (const [a, b] of [
      ['A', 'B'],
      ['B', 'A'],
    ]) {
      const tangent = addPoint(scene, { name: 'T', role: 'aux', def: { kind: 'cross-circle', circleId, a, b, branch: 'first' } });
      const state = generated(tangent.scene, 'segment-length', { segment: ['D', tangent.id] });
      expect(statementText(state)).toContain(`T — ${contact}`);
      expect(generatedStatementWarning(state)).toBeNull();
      const renamed = reducer(state, { type: 'rename-point', id: tangent.id, name: 'Q' });
      expect(statementText(renamed)).toContain(`Q — ${contact}`);
      expect(statementText(renamed)).toContain('DQ');
    }
  });

  it('keeps a secant and a purported incircle of a nonface out of tangent premises', () => {
    const cube = templateScene('cube');
    for (const { refs, a, b, branch } of [
      { refs: ['A', 'B', 'C', 'D'], a: 'A', b: 'C', branch: 'first' },
      { refs: ['A', 'B', 'C', 'D'], a: 'A', b: 'C', branch: 'second' },
      { refs: ['A', 'B', 'C'], a: 'A', b: 'B', branch: 'first' },
    ] as const) {
      const scene = withCircle(cube, 'face-incircle', refs);
      const built = addPoint(scene, {
        name: 'T',
        role: 'aux',
        def: { kind: 'cross-circle', circleId: scene.circles[0].id, a, b, branch },
      });
      expect(resolveScene(built.scene).byId.get(built.id)?.position).toBeTruthy();
      const state = generated(built.scene, 'segment-length', { segment: ['D', built.id] });
      expect(statementText(state)).not.toContain('касания');
      expect(generatedStatementWarning(state)).toContain('полным математическим определением');
    }
  });

  it.each([
    ['ru', 'ортогональная проекция P на плоскость'],
    ['en', 'the orthogonal projection of P onto plane'],
  ] as const)('uses the defining points of a named space plane in %s', (locale, phrase) => {
    setAppLocale(locale);
    let scene = emptyScene();
    for (const [name, x, y, z] of [
      ['A', '2', '1', '0'],
      ['B', '0', '1', '1'],
      ['C', '0', '0', '2'],
      ['P', '3', '-2', '7'],
    ]) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
    }
    const refs = ['A', 'B', 'C'];
    scene = withSection(scene, refs, SPACE_TARGET);
    const foot = addPoint(scene, { name: 'H', role: 'aux', def: { kind: 'foot-plane', point: 'P', refs } });
    const state = generated(foot.scene, 'segment-length', { segment: ['P', foot.id] });
    expect(statementText(state)).toContain(`H — ${phrase} ABC (α).`);
    expect(generatedStatementWarning(state)).toBeNull();
    const part = statementParts(state).find((node) => node.kind === 'reference' && node.pointIds.includes(foot.id));
    expect(part).toMatchObject({ reference: { kind: 'point', pointId: foot.id, definition: true }, broken: false });
    const renamed = reducer(state, { type: 'rename-point', id: 'A', name: 'X' });
    expect(statementText(renamed)).toContain(`H — ${phrase} BCX (α).`);
  });
});

describe('directions and symmetry in generated point definitions', () => {
  it.each([
    ['ru', 'на продолжении отрезка AB за точкой'],
    ['en', 'the point on the extension of segment AB beyond'],
  ] as const)('names the actual endpoint and exact excess in %s', (locale, extension) => {
    setAppLocale(locale);
    const scene = templateScene('cube', { a: '4' });
    for (const [a, b] of [
      ['A', 'B'],
      ['B', 'A'],
    ]) {
      for (const [t, end, multiple] of [
        ['-1/2', a, '(1/2)·AB'],
        ['-√2', a, '√2·AB'],
        ['3/2', b, '(1/2)·AB'],
        ['1+√2', b, '√2·AB'],
        ['2', b, 'AB'],
      ]) {
        const def = { kind: 'on-line' as const, a, b, t };
        const built = addPoint(scene, { name: 'P', role: 'aux', def });
        const state = generated(built.scene, 'segment-length', { segment: ['D', built.id] });
        expect(statementText(state), t).toContain(`P — ${extension} ${end}`);
        expect(statementText(state), t).toContain(`${end}P = ${multiple}`);
        expect(describeDefinition(built.scene, new Set(), def, built.id)).toContain(`${a}P = ${t}·${a}${b}`);
      }
    }
  });

  it('keeps the vector equation at both endpoints and at an exact interior fraction near an endpoint', () => {
    const scene = templateScene('cube');
    for (const t of ['0', '1', '0.999999999999999999999999999999']) {
      const built = addPoint(scene, { name: 'P', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t } });
      const state = generated(built.scene, 'segment-length', { segment: ['D', built.id] });
      expect(statementText(state)).toContain(`P — на прямой AB, вектор BP = ${t}·вектор BA`);
    }
  });

  it.each([
    ['ru', 'точка, симметричная точке D относительно плоскости ABC (α)', 'точка, симметричная точке P относительно точки B'],
    ['en', 'the reflection of point D across plane ABC (α)', 'the point symmetric to P about B'],
  ] as const)('states plane and point symmetry with their full operands in %s', (locale, reflection, centralSymmetry) => {
    setAppLocale(locale);
    const refs = ['A', 'B', 'C'];
    let scene = withSection(templateScene('tetrahedron'), refs, SPACE_TARGET);
    const def = { kind: 'reflect-plane' as const, point: 'D', refs };
    scene = addPoint(scene, { name: 'P', role: 'aux', def }).scene;
    scene = addPoint(scene, { name: 'Q', role: 'aux', def: { kind: 'reflect-point', point: 'P', center: 'B' } }).scene;
    const state = generated(scene, 'segment-length', { segment: ['D', 'Q'] });
    expect(statementText(state)).toContain(`P — ${reflection}. Q — ${centralSymmetry}`);
    expect(describeDefinition(scene, new Set(), def, 'P')).toContain('α');
  });
});

describe('round bodies determined by the stated figure', () => {
  it('infers the radius and height of an inscribed cylinder from the given prism', () => {
    const base = ['A', 'B', 'C', 'D'];
    const top = ['A1', 'B1', 'C1', 'D1'];
    let scene = templateScene('prism', { n: '4', a: '8', h: '10' });
    for (const [name, refs] of [
      ['O', base],
      ['O1', top],
    ] as const) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'face-center', definition: 'parallelogram-diagonals', refs } }).scene;
    }
    scene = withBody(scene, { kind: 'cylinder', base: 'O', top: 'O1', radius: { kind: 'face-incircle', refs: base } });
    const state = generated(scene, 'solid-volume', { body: [scene.bodies[0].id] });
    expect(statementText(state)).toContain('вписанный в правильную четырёхугольную призму');
    expect(generatedStatementWarning(state)).toBeNull();
    const enlarged = reducer(state, { type: 'set-template-param', key: 'a', value: '12' });
    expect(statementText(enlarged)).toContain('12');
    expect(statementText(enlarged)).not.toContain('радиус 6');
    expect(generatedStatementWarning(enlarged)).toBeNull();

    if (state.statement.mode !== 'scene') throw new Error('Expected linked wording');
    const nodes = state.statement.nodes.filter(
      (node) => node.kind !== 'reference' || node.reference.kind !== 'parameter' || node.reference.key !== 'a',
    );
    expect(generatedStatementWarning({ ...state, statement: { ...state.statement, nodes } })).toContain('определяющей радиус');
    const unnamedTop = state.statement.nodes.filter(
      (node) => node.kind !== 'reference' || node.reference.kind !== 'point' || node.reference.pointId !== 'O1',
    );
    expect(generatedStatementWarning({ ...state, statement: { ...state.statement, nodes: unnamedTop } })).toContain('положение центров');
  });

  it('infers the radius of a circumscribed sphere from the given tetrahedron while the relation holds', () => {
    const tetrahedron = templateScene('tetrahedron', { a: '4' });
    const center = addPoint(tetrahedron, {
      name: 'O',
      role: 'aux',
      def: { kind: 'polyhedron-sphere-center', sphere: 'circumscribed', refs: ['A', 'B', 'C', 'D'] },
    });
    const scene = withBody(center.scene, { kind: 'sphere', center: center.id, radius: { kind: 'to-point', from: center.id, to: 'A' } });
    const slots = { body: [scene.bodies[0].id] };
    const state = generated(scene, 'solid-surface-area', slots);
    expect(statementText(state)).toContain('описанный около правильного тетраэдра');
    expect(statementText(state)).not.toMatch(/радиус[а-я]* √6/);
    expect(generatedStatementWarning(state)).toBeNull();

    const inner = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: center.id, b: 'A' } });
    const smaller = generated(
      { ...inner.scene, bodies: [{ ...scene.bodies[0], radius: { kind: 'to-point', from: center.id, to: inner.id } }] },
      'solid-surface-area',
      slots,
    );
    expect(generatedStatementWarning(smaller)).toContain('длину радиуса OM');
  });
});
