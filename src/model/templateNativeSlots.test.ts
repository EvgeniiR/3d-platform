import { describe, expect, it } from 'vitest';
import { createInitialState, reducer, toDocumentState, applyDocumentState, rebuildLoss, isLossless, describeLoss } from '../app/store';
import { parseDocument } from '../app/persist';
import { figureFollowsTemplate, rebuildFromTemplate } from './sceneTemplate';
import { presentTemplate } from './templatePresentation';
import { getTemplate, TEMPLATES } from './templates';
import { templateNativeSlots } from './templateNativeSlots';
import { statementText } from '../tasks/statement';
import { mapBodyRefs } from './bodies';
import type { Scene } from './types';
import { templateScene } from '../test/scenes';

describe('native template ownership', () => {
  it('never promotes an auxiliary construction after a native vertex is deleted, and previews the complete loss', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    state = reducer(state, { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    state = reducer(state, { type: 'add-derived-point', name: 'N', def: { kind: 'midpoint', a: 'M', b: 'C' } });
    state = reducer(state, { type: 'add-segment', a: 'M', b: 'N' });
    state = reducer(state, { type: 'remove-point', id: 'A1' });
    const labels = presentTemplate(getTemplate('box')!, state.scene).params;
    expect(labels.find((parameter) => parameter.key === 'faceDiagonalAD')!.label).toBe('AD₁');
    expect(labels.find((parameter) => parameter.key === 'c')!.label).toBe('AA₁');
    const loss = rebuildLoss(state, 'box', { ...state.templateParams, a: '5' });
    expect(loss).not.toBeNull();
    expect(isLossless(loss)).toBe(false);
    expect(loss!.scene.points.map((point) => point.id)).toEqual(['M', 'N']);
    expect(loss!.scene.segments).toHaveLength(1);
    expect(describeLoss(loss!)).toContain('M');
    expect(describeLoss(loss!)).toContain('N');
    const changed = reducer(state, { type: 'set-template-param', key: 'a', value: '5' });
    expect(changed.scene.points.map((point) => point.id)).toEqual(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
    expect(changed.scene.points.find((point) => point.id === 'M')).toBeUndefined();
    expect(figureFollowsTemplate(changed.scene)).toBe(true);
  });

  it('never substitutes an appended auxiliary point for any deleted native slot in any template', () => {
    for (const template of TEMPLATES) {
      if (template.id === 'empty') continue;
      const scene = templateScene(template.id);
      for (const native of scene.points) {
        const source: Scene = {
          ...scene,
          points: [
            ...scene.points.filter((point) => point.id !== native.id),
            { id: 'extra', name: 'Extra', role: 'aux', def: { kind: 'coords', x: '99', y: '98', z: '97' } },
          ],
        };
        const slots = templateNativeSlots(template, source)!;
        expect(slots.complete, `${template.id}/${native.id}`).toBe(false);
        expect(figureFollowsTemplate(source), `${template.id}/${native.id}`).toBe(false);
        const rebuilt = rebuildFromTemplate(source, template.id, scene.template!.params, { keepWork: true });
        expect(rebuilt.ok).toBe(true);
        if (!rebuilt.ok) continue;
        expect(rebuilt.rebuilt.keptIdentity).toBe(false);
        expect(rebuilt.rebuilt.scene.points.some((point) => point.id === 'extra')).toBe(false);
      }
    }
  });

  it('withdraws template claims when any native role differs in a persisted document', () => {
    const source = createInitialState();
    for (let index = 0; index < source.scene.points.length; index += 1) {
      const parsed = parseDocument({
        ...toDocumentState(source),
        scene: { ...source.scene, points: source.scene.points.map((point, at) => (at === index ? { ...point, role: 'aux' } : point)) },
      });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      const loaded = applyDocumentState(source, parsed.document);
      expect(figureFollowsTemplate(loaded.scene), String(index)).toBe(false);
      expect(statementText(loaded), String(index)).not.toContain('куб ');
    }
  });

  it('withdraws template claims for additional vertices in every outward coordinate direction, while allowing auxiliary points', () => {
    const initial = createInitialState();
    for (const axis of ['x', 'y', 'z'] as const)
      for (const value of ['-99', '-5', '5', '99']) {
        let state = reducer(initial, { type: 'add-vertex' });
        const id = state.scene.points.at(-1)!.id;
        state = reducer(state, { type: 'set-point-coord', id, axis, value });
        expect(figureFollowsTemplate(state.scene), `${axis}=${value}`).toBe(false);
        expect(statementText(state), `${axis}=${value}`).not.toContain('куб ');
        const auxiliary = {
          ...state.scene,
          points: state.scene.points.map((point) => (point.id === id ? { ...point, role: 'aux' as const } : point)),
        };
        expect(figureFollowsTemplate(auxiliary), `${axis}=${value}`).toBe(true);
      }
  });

  it('labels reordered native vertices by identity and restores canonical order on rebuild', () => {
    for (const id of ['box', 'general-prism', 'cone']) {
      const scene = templateScene(id);
      const swapped = { ...scene, points: [scene.points[1], scene.points[0], ...scene.points.slice(2)] };
      expect(figureFollowsTemplate(swapped), id).toBe(true);
      expect(templateNativeSlots(getTemplate(id)!, swapped)!.points.map((point) => point!.id)).toEqual(
        scene.points.map((point) => point.id),
      );
      const shown = presentTemplate(getTemplate(id)!, swapped);
      if (id !== 'cone') expect(shown.params.find((parameter) => parameter.key === 'a')!.label).toBe('AB');
      const rebuilt = rebuildFromTemplate(swapped, id, scene.template!.params, { keepWork: true });
      expect(rebuilt.ok).toBe(true);
      if (!rebuilt.ok) continue;
      expect(rebuilt.rebuilt.keptIdentity).toBe(true);
      expect(rebuilt.rebuilt.scene.points.map((point) => point.id)).toEqual(scene.points.map((point) => point.id));
      expect(figureFollowsTemplate(rebuilt.rebuilt.scene), id).toBe(true);
    }
  });

  it('recognizes only unique exact coordinate and role matches for legacy arbitrary native ids', () => {
    const original = templateScene('box');
    const legacy = { ...original, points: original.points.map((point, index) => ({ ...point, id: `legacy-${index}`, name: `Q${index}` })) };
    expect(templateNativeSlots(getTemplate('box')!, legacy)!.complete).toBe(true);
    expect(figureFollowsTemplate(legacy)).toBe(true);
    expect(presentTemplate(getTemplate('box')!, legacy).params.find((parameter) => parameter.key === 'a')!.label).toBe('Q₀Q₁');
    const swapped = { ...legacy, points: [legacy.points[1], legacy.points[0], ...legacy.points.slice(2)] };
    expect(figureFollowsTemplate(swapped)).toBe(true);
    const rebuilt = rebuildFromTemplate(swapped, 'box', { ...original.template!.params, a: '5' }, { keepWork: true });
    expect(rebuilt.ok).toBe(true);
    if (rebuilt.ok) {
      expect(rebuilt.rebuilt.scene.points.map((point) => point.id)).toEqual(legacy.points.map((point) => point.id));
      expect(figureFollowsTemplate(rebuilt.rebuilt.scene)).toBe(true);
    }
    const ambiguous = { ...legacy, points: [...legacy.points, { ...legacy.points[0], id: 'duplicate-position', name: 'Other' }] };
    expect(templateNativeSlots(getTemplate('box')!, ambiguous)!.complete).toBe(false);
    expect(figureFollowsTemplate(ambiguous)).toBe(false);
  });

  it('preserves unrelated round solids when their array order precedes the template body', () => {
    for (const id of ['cone', 'cylinder', 'sphere']) {
      const initial = reducer(createInitialState(), { type: 'set-template', id });
      const native = initial.scene.bodies[0];
      const extra = { ...native, id: 'extra-body', radius: { kind: 'expr' as const, value: '9' } };
      const parsed = parseDocument({ ...toDocumentState(initial), scene: { ...initial.scene, bodies: [extra, native] } });
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      const imported = applyDocumentState(initial, parsed.document);
      expect(figureFollowsTemplate(imported.scene), id).toBe(true);
      const changed = reducer(imported, { type: 'set-template-param', key: 'radiusMode', value: 'diameter' });
      expect(
        changed.scene.bodies.find((body) => body.id === 'extra-body'),
        id,
      ).toEqual(extra);
      expect(
        changed.scene.bodies.map((body) => body.id),
        id,
      ).toEqual(['body-1', 'extra-body']);
      expect(figureFollowsTemplate(changed.scene), id).toBe(true);
    }
  });

  it('reserves deleted native body ids for newly constructed solids of the same or another kind', () => {
    for (const body of [
      { kind: 'cone' as const, base: 'O', apex: 'S', radius: { kind: 'expr' as const, value: '9' } },
      { kind: 'sphere' as const, center: 'O', radius: { kind: 'expr' as const, value: '9' } },
    ]) {
      let state = reducer(createInitialState(), { type: 'set-template', id: 'cone' });
      state = reducer(state, { type: 'remove-body', id: 'body-1' });
      state = reducer(state, { type: 'add-body', body });
      const independent = state.scene.bodies[0];
      expect(independent.id).toBe('body-2');
      const loss = rebuildLoss(state, 'cone', { ...state.templateParams, r: '3' });
      expect(isLossless(loss)).toBe(true);
      state = reducer(state, { type: 'set-template-param', key: 'r', value: '3' });
      expect(state.scene.bodies.find((candidate) => candidate.id === independent.id)).toEqual(independent);
      expect(state.scene.bodies.map((candidate) => candidate.id)).toEqual(['body-1', 'body-2']);
    }
  });

  it('reserves deleted native point ids for new auxiliary and coordinate vertices', () => {
    for (const action of [
      { type: 'add-derived-point' as const, name: 'A', def: { kind: 'midpoint' as const, a: 'B', b: 'C' } },
      { type: 'add-vertex' as const },
    ]) {
      let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
      state = reducer(state, { type: 'remove-point', id: 'A' });
      state = reducer(state, action);
      const independent = state.scene.points.find((point) => point.name === 'A')!;
      expect(independent.id).toBe('A_2');
      expect(figureFollowsTemplate(state.scene)).toBe(false);
      const loss = rebuildLoss(state, 'box', { ...state.templateParams, a: '5' });
      expect(isLossless(loss)).toBe(false);
      expect(loss!.scene.points.map((point) => point.id)).toContain(independent.id);
      state = reducer(state, { type: 'set-template-param', key: 'a', value: '5' });
      expect(state.scene.points.some((point) => point.id === independent.id)).toBe(false);
      expect(state.scene.points.find((point) => point.id === 'A')!.role).toBe('vertex');
    }
  });

  it('never reclaims independently recreated round anchors after all native points were deleted', () => {
    for (const id of ['sphere', 'cone', 'cylinder']) {
      const initial = reducer(createInitialState(), { type: 'set-template', id });
      let state = initial;
      for (const point of initial.scene.points) state = reducer(state, { type: 'remove-point', id: point.id });
      expect(state.scene.bodies).toEqual([]);
      const replacements = new Map<string, string>();
      for (const [index, point] of initial.scene.points.entries()) {
        state = reducer(state, { type: 'add-derived-point', name: `Independent${index}`, def: point.def });
        replacements.set(point.id, state.scene.points.at(-1)!.id);
      }
      for (const withBody of [false, true]) {
        let candidate = state;
        if (withBody)
          candidate = reducer(candidate, {
            type: 'add-body',
            body: mapBodyRefs(initial.scene.bodies[0], (ref) => replacements.get(ref) ?? ref),
          });
        expect(templateNativeSlots(getTemplate(id)!, candidate.scene)!.complete, `${id}/${withBody}`).toBe(false);
        expect(figureFollowsTemplate(candidate.scene), `${id}/${withBody}`).toBe(false);
        if (withBody) expect(candidate.scene.bodies[0].id).toBe('body-2');
        const params = { ...candidate.templateParams, r: '7' };
        const loss = rebuildLoss(candidate, id, params)!;
        expect(isLossless(loss), `${id}/${withBody}`).toBe(false);
        expect(loss.scene.points.map((point) => point.id)).toEqual([...replacements.values()]);
        expect(loss.scene.bodies).toHaveLength(withBody ? 1 : 0);
        const rebuilt = rebuildFromTemplate(candidate.scene, id, params, { keepWork: true });
        expect(rebuilt.ok).toBe(true);
        if (rebuilt.ok) expect(rebuilt.rebuilt.keptIdentity).toBe(false);
      }
    }
  });

  it('requires retained round body references to certify arbitrary-id legacy coordinate anchors', () => {
    for (const id of ['sphere', 'cone', 'cylinder']) {
      const original = templateScene(id);
      const nativeIds = new Map(original.points.map((point, index) => [point.id, `legacy-${index}`]));
      const points = original.points.map((point) => ({ ...point, id: nativeIds.get(point.id)!, name: `Legacy${point.name}` }));
      const bodies = original.bodies.map((body) => mapBodyRefs(body, (ref) => nativeIds.get(ref) ?? ref));
      const legacy = { ...original, points, bodies };
      expect(templateNativeSlots(getTemplate(id)!, legacy)!.complete, id).toBe(true);
      expect(figureFollowsTemplate(legacy), id).toBe(true);
      for (const candidate of [
        { ...legacy, bodies: [] },
        { ...legacy, bodies: bodies.map((body) => ({ ...body, id: 'independent-body' })) },
        { ...legacy, bodies: original.bodies },
      ]) {
        expect(templateNativeSlots(getTemplate(id)!, candidate)!.complete, id).toBe(false);
        expect(figureFollowsTemplate(candidate), id).toBe(false);
      }
    }
  });
});
