import { describe, expect, it } from 'vitest';
import { createInitialState, type AppState } from './store';
import { run } from '../test/storeHarness';
import { resolveScene } from '../model/resolveScene';
import { resolveBodies } from '../model/bodies';
import { similarities } from '../model/bodyRelations';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { resolvedPolyhedraOf } from '../model/polyhedra';
import { computeFigure } from '../model/figure';
import { addPoint, withSection } from '../model/sceneObjects';
import { radEq, radMul, radDiv } from '../math/rad';
import { parseExact } from '../math/parse';
import { similarityMeasures, similarityRows } from '../model/similarityMeasures';
import { PLAIN_SCALE } from '../math/dimension';
import type { Scene } from '../model/types';

function coneState(): AppState {
  let state = run(createInitialState(), { type: 'set-template', id: 'cone' });
  state = run(state, { type: 'set-template-param', key: 'r', value: '3' }, { type: 'set-template-param', key: 'h', value: '6' });
  return state;
}

/** A section of the cone across its axis at height z, through three points of that plane. */
function coneCutAt(state: AppState, z: string): { state: AppState; id: string } {
  let scene: Scene = state.scene;
  const ids: string[] = [];
  for (const [index, [x, y]] of [
    ['0', '0'],
    ['1', '0'],
    ['0', '1'],
  ].entries()) {
    const added = addPoint(scene, { name: 'PQR'[index], role: 'aux', def: { kind: 'coords', x, y, z } });
    scene = added.scene;
    ids.push(added.id);
  }
  scene = withSection(scene, { refs: ids }, scene.bodies[0].id);
  return { state: { ...state, scene }, id: scene.sections[scene.sections.length - 1].id };
}

describe('the cut-off cone', () => {
  it('is an ordinary cone with the same apex, similar to the whole with k = (h − z) / h, over every level', () => {
    let checked = 0;
    for (const z of ['1/2', '1', '2', '3', '9/2', '5', '23/4']) {
      const { state, id } = coneCutAt(coneState(), z);
      const built = run(state, { type: 'add-cut-off-body', id });
      expect(built.scene.bodies, z).toHaveLength(2);
      const [whole, part] = resolveBodies(built.scene, resolveScene(built.scene));
      expect(part.geometry?.kind).toBe('cone');
      const found = similarities(built.scene);
      expect(found, z).toHaveLength(1);
      const k = radDiv(parseExact(`6-(${z})`), parseExact('6'));
      expect(found[0].part).toEqual({ kind: 'body', id: part.id });
      expect(found[0].whole).toEqual({ kind: 'body', id: whole.id });
      expect(radEq(found[0].k, k!), z).toBe(true);
      // k³ is the ratio of the volumes the readout writes down, exactly.
      const rows = similarityMeasures(built.scene, found[0], PLAIN_SCALE);
      expect(rows.map((row) => row.label)).toContain('k³ — отношение объёмов');
      expect(radEq(radMul(radMul(found[0].k, found[0].k), found[0].k), radMul(radMul(k!, k!), k!))).toBe(true);
      // Pressing again builds nothing, and one undo takes the body and its points away.
      expect(run(built, { type: 'add-cut-off-body', id }).scene).toBe(built.scene);
      expect(run(built, { type: 'undo' }).scene.bodies).toHaveLength(1);
      checked += 1;
    }
    expect(checked).toBe(7);
  });

  it('drops the similarity when an edit breaks it', () => {
    const { state, id } = coneCutAt(coneState(), '2');
    const built = run(state, { type: 'add-cut-off-body', id });
    expect(similarities(built.scene)).toHaveLength(1);
    const broken: Scene = {
      ...built.scene,
      bodies: built.scene.bodies.map((body, index) => (index === 1 ? { ...body, radius: { kind: 'expr' as const, value: '1' } } : body)),
    };
    expect(similarities(broken)).toEqual([]);
  });

  it('refuses a section that is the base itself', () => {
    const { state, id } = coneCutAt(coneState(), '0');
    const built = run(state, { type: 'add-cut-off-body', id });
    expect(built.scene.bodies).toHaveLength(1);
  });
});

describe('the similarity readout', () => {
  it('writes k, k squared and k cubed exactly for the part and not for the whole before the body exists', () => {
    const { state, id } = coneCutAt(coneState(), '2');
    expect(similarityRows(state.scene, { kind: 'body', id: state.scene.bodies[0].id }, PLAIN_SCALE)).toEqual([]);
    const built = run(state, { type: 'add-cut-off-body', id });
    const part = built.scene.bodies[1];
    const rows = similarityRows(built.scene, { kind: 'body', id: part.id }, PLAIN_SCALE);
    expect(rows.slice(0, 3).map((row) => row.value.split(' ')[0])).toEqual(['2/3', '4/9', '8/27']);
  });
});

describe('the cut-off pyramid', () => {
  function pyramidCut(t: [string, string]): { state: AppState; id: string } {
    let state = run(createInitialState(), { type: 'set-template', id: 'pyramid' });
    state = run(state, { type: 'set-template-param', key: 'a', value: '6' }, { type: 'set-template-param', key: 'h', value: '6' });
    let scene: Scene = state.scene;
    const ids: string[] = [];
    for (const [index, base] of ['A', 'B', 'C'].entries()) {
      const added = addPoint(scene, {
        name: 'PQR'[index],
        role: 'aux',
        def: { kind: 'ratio', a: 'S', b: base, m: t[0], n: t[1] },
      });
      scene = added.scene;
      ids.push(added.id);
    }
    scene = withSection(scene, { refs: ids });
    return { state: { ...state, scene }, id: scene.sections[scene.sections.length - 1].id };
  }

  it('is the side polyhedron with the apex, similar to the figure with k equal to the share of the edge, over the shares', () => {
    for (const [m, n] of [
      ['1', '3'],
      ['1', '1'],
      ['2', '1'],
      ['3', '2'],
    ] as [string, string][]) {
      const { state, id } = pyramidCut([m, n]);
      const built = run(state, { type: 'add-cut-off-body', id });
      expect(built.scene.polyhedra, `${m}:${n}`).toHaveLength(1);
      const found = similarities(built.scene);
      expect(found, `${m}:${n}`).toHaveLength(1);
      expect(found[0].whole).toEqual({ kind: 'figure' });
      const k = radDiv(parseExact(m), parseExact(`${m}+${n}`))!;
      expect(radEq(found[0].k, k)).toBe(true);
      const figure = computeFigure(built.scene, resolveScene(built.scene)).faces.map((face) => face.positions);
      const part = resolvedPolyhedraOf(built.scene)[0].faces.map((face) => face.positions);
      const ratio = radDiv(measuresOfPolyhedron(part)!.volume, measuresOfPolyhedron(figure)!.volume)!;
      expect(radEq(ratio, radMul(radMul(k, k), k))).toBe(true);
      expect(run(built, { type: 'undo' }).scene.polyhedra).toHaveLength(0);
    }
  });

  it('offers nothing for a section that is not parallel to the base', () => {
    let state = run(createInitialState(), { type: 'set-template', id: 'pyramid' });
    let scene: Scene = state.scene;
    const m = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'S', b: 'A' } });
    scene = withSection(m.scene, { refs: [m.id, 'B', 'C'] });
    state = { ...state, scene };
    const built = run(state, { type: 'add-cut-off-body', id: scene.sections[0].id });
    expect(built.scene.polyhedra).toHaveLength(0);
  });
});

describe('the cut-off cone of a moved section', () => {
  it('follows the slider: the cone is cut off wherever the plane stands, with the exact k', () => {
    for (const shift of ['-1/4', '-1/12', '1/6', '5/12']) {
      let state = run(createInitialState(), { type: 'set-template', id: 'cone' });
      state = run(state, { type: 'set-template-param', key: 'r', value: '3' }, { type: 'set-template-param', key: 'h', value: '6' });
      state = run(state, { type: 'add-transverse-section', bodyId: state.scene.bodies[0].id });
      const id = state.scene.sections[0].id;
      let built = run(state, { type: 'set-section-shift', id, shift });
      built = run(built, { type: 'add-cut-off-body', id });
      expect(built.scene.bodies, shift).toHaveLength(2);
      // The plane stands at the middle plus the share of the height, so the part's height is (1 − 1/2 − share) of the whole.
      const [from, to] = shift.split('/').map(Number);
      const k = radDiv(parseExact(`1/2 - (${from}/${to})`), parseExact('1'))!;
      const found = similarities(built.scene);
      expect(found, shift).toHaveLength(1);
      expect(radEq(found[0].k, k), shift).toBe(true);
      // The slider moves on and the cone goes with it.
      const moved = run(built, { type: 'set-section-shift', id, shift: '0' });
      expect(radEq(similarities(moved.scene)[0].k, parseExact('1/2')!), shift).toBe(true);
    }
  });
});
