import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import type { Scene } from '../model/types';
import { facesOf, templateScene } from '../test/scenes';
import { setAppLocale } from '../i18n/locale';
import { createInitialState, reducer } from './store';
import { outwardSide, planBox, type BoxRequest } from './polyhedronConstructions';

const refusal = 'Все грани нового тела совпадают с гранями основной фигуры. Выберите другое основание или сторону построения.';
const baseOf = (ids: string[]) => ids as [string, string, string, string];

function inward(scene: Scene, base: BoxRequest['base']): BoxRequest {
  const side = outwardSide(scene, resolveScene(scene), base)!;
  return { shape: 'cube', base, side: { point: side.point, opposite: false } };
}

describe('box construction coincident with the main convex surface', () => {
  it.each(['1/3', '4', 'sqrt(2)'])('refuses every inward face and cyclic orientation at edge %s, while allowing adjacent cubes', (a) => {
    const scene = templateScene('cube', { a });
    const resolved = resolveScene(scene);
    const before = structuredClone(scene);
    for (const face of facesOf(scene)) {
      for (const direction of [1, -1]) {
        for (let start = 0; start < 4; start++) {
          const base = baseOf(Array.from({ length: 4 }, (_, i) => face.ids[(start + direction * i + 4) % 4]));
          const request = inward(scene, base);
          expect(planBox(scene, resolved, request)).toEqual({ ok: false, reason: refusal });
        }
      }
      const base = baseOf(face.ids);
      expect(planBox(scene, resolved, { shape: 'cube', base, side: outwardSide(scene, resolved, base)! }).ok).toBe(true);
    }
    expect(scene).toEqual(before);
  });

  it('checks geometry rather than template identity, point ids or redundant figure vertices', () => {
    const scene = templateScene('cube', { a: '4' });
    scene.template = null;
    scene.points.push(
      { id: 'edge-point', name: 'X', role: 'vertex', def: { kind: 'coords', x: '2', y: '0', z: '0' } },
      { id: 'inner-point', name: 'Y', role: 'vertex', def: { kind: 'coords', x: '2', y: '2', z: '2' } },
    );
    const originals = ['A', 'B', 'C', 'D'].map((id) => scene.points.find((point) => point.id === id)!);
    for (const point of originals)
      scene.points.push({ ...structuredClone(point), id: `copy-${point.id}`, name: `X${point.id}`, role: 'aux' });
    const request = inward(scene, baseOf(originals.map((point) => `copy-${point.id}`)));
    expect(planBox(scene, resolveScene(scene), request)).toEqual({ ok: false, reason: refusal });
  });

  it('refuses the cuboid route too, without treating a near match as coincidence', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    const request: BoxRequest = { ...inward(scene, ['A', 'B', 'C', 'D']), shape: 'box', height: { kind: 'expr', value: '4' } };
    expect(planBox(scene, resolveScene(scene), request)).toEqual({ ok: false, reason: refusal });
    for (const value of ['4-1/1000000000000000000', '4+1/1000000000000000000']) {
      expect(planBox(scene, resolveScene(scene), { ...request, height: { kind: 'expr', value } }).ok).toBe(true);
    }
  });

  it.each(['1', '2', '4'])('allows a smaller corner cube with three shared boundary planes at ratio 1:%s', (n) => {
    const scene = templateScene('cube', { a: '6' });
    for (const [index, end] of ['B', 'C', 'D'].entries())
      scene.points.push({
        id: ['M', 'N', 'K'][index],
        name: ['M', 'N', 'K'][index],
        role: 'aux',
        def: { kind: 'ratio', a: 'A', b: end, m: '1', n },
      });
    const plan = planBox(scene, resolveScene(scene), { shape: 'cube', base: ['A', 'M', 'N', 'K'], side: { point: 'A1', opposite: false } });
    expect(plan.ok).toBe(true);
  });

  it('does not add points, bodies or undo entries when the reducer refuses', () => {
    const initial = createInitialState();
    const request = inward(initial.scene, ['A', 'B', 'C', 'D']);
    const refused = reducer(initial, { type: 'add-box', request });
    expect(refused.scene).toBe(initial.scene);
    expect(refused.history).toBe(initial.history);
    expect(refused.created).toBe(initial.created);
    expect(refused.message?.text).toBe(refusal);
    expect(computeFigure(refused.scene, resolveScene(refused.scene)).faces).toHaveLength(6);
  });

  it('explains the same refusal in English', () => {
    setAppLocale('en');
    try {
      const scene = templateScene('cube', { a: '4' });
      const plan = planBox(scene, resolveScene(scene), inward(scene, ['A', 'B', 'C', 'D']));
      expect(plan).toEqual({
        ok: false,
        reason: 'All faces of the new solid coincide with the faces of the main figure. Choose a different base or construction side.',
      });
    } finally {
      setAppLocale('ru');
    }
  });
});
