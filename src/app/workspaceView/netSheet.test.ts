import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE } from '../../math/dimension';
import { createInitialState } from '../store';
import { run } from '../../test/storeHarness';
import { cubeWithCylinder, modelOf } from './model.testSupport';
import { buildFoldPlan, buildNetBodyPoints, buildSolidNetSheet, buildUnfolding, projectionBodyLabelsOf, shiftNet } from './netSheet';

function sheetOf(state = cubeWithCylinder()) {
  const model = modelOf(state);
  const unfolding = buildUnfolding(model.geometry, state.scene.bodies.length);
  const sheet = buildSolidNetSheet({
    scene: state.scene,
    scale: state.scale,
    bodies: model.bodies,
    hidden: model.hidden,
    faceCount: model.geometry.faces.length,
    unfolding,
  });
  return { state, model, unfolding, sheet };
}

describe('the net of a cube', () => {
  it('unfolds six faces and has no pattern of a round body', () => {
    const state = createInitialState();
    const model = modelOf(state);
    const unfolding = buildUnfolding(model.geometry, 0);
    expect(unfolding.faces).toHaveLength(6);
    expect(unfolding.warning).toBeNull();
  });
});

describe('the net sheet with a round body', () => {
  it('lays the cylinder pattern to the right of the polyhedron net', () => {
    const { unfolding, sheet } = sheetOf();
    expect(sheet.warnings).toEqual([]);
    expect(sheet.nets).toHaveLength(1);
    expect(sheet.nets[0].net.bounds.min[0]).toBeGreaterThan(unfolding.bounds.max[0]);
  });

  it('starts at the origin when there is no polyhedron beside it', () => {
    const { state } = sheetOf();
    const model = modelOf(state);
    const alone = buildSolidNetSheet({
      scene: state.scene,
      scale: state.scale,
      bodies: model.bodies,
      hidden: model.hidden,
      faceCount: 0,
      unfolding: buildUnfolding(model.geometry, 1),
    });
    const beside = sheetOf().sheet;
    expect(alone.nets[0].net.bounds.min[0]).toBeLessThan(beside.nets[0].net.bounds.min[0]);
  });

  it('gives a hidden body neither a pattern nor a complaint', () => {
    const state = run(cubeWithCylinder(), {
      type: 'set-object-hidden',
      object: { kind: 'body', id: cubeWithCylinder().scene.bodies[0].id },
      hidden: true,
    });
    const { sheet } = sheetOf(state);
    expect(sheet.nets).toEqual([]);
    expect(sheet.warnings).toEqual([]);
  });

  it('writes the exact circumference and height beside the pattern', () => {
    const { sheet } = sheetOf();
    expect(sheet.nets[0].labels.circumference).toMatch(/^2πr = .*π/);
    expect(sheet.nets[0].labels.height).toMatch(/^h = /);
  });

  it('shifts every part of a pattern by the same amount', () => {
    const net = sheetOf().sheet.nets[0].net;
    const moved = shiftNet(net, 10);
    expect(moved.bounds.min[0]).toBeCloseTo(net.bounds.min[0] + 10);
    expect(moved.bounds.max[1]).toBe(net.bounds.max[1]);
    expect(moved.rects.length).toBe(net.rects.length);
  });
});

describe('labels beside a round body', () => {
  it('give the radius and the height on the orthographic drawing', () => {
    const { model } = sheetOf();
    const labels = projectionBodyLabelsOf(model.bodies, PLAIN_SCALE);
    const entry = labels.get(model.bodies[0].id);
    expect(entry?.radius).toMatch(/^r = /);
    expect(entry?.height).toMatch(/^h = /);
  });
});

describe('the fold plan', () => {
  it('moves the faces of the polyhedron and keeps a key that ignores styling', () => {
    const state = createInitialState();
    const model = modelOf(state);
    const unfolding = buildUnfolding(model.geometry, 0);
    const plan = buildFoldPlan({
      scene: state.scene,
      figure: model.figure,
      unfolding,
      sheet: { nets: [], warnings: [] },
      netBodyPoints: [],
    });
    expect(plan.unfolding.faces).toHaveLength(6);
    expect(plan.cones).toEqual([]);
    const styled = run(state, { type: 'set-face-color', key: model.geometry.faces[0].ids.slice().sort().join('|'), color: 'red' });
    const styledModel = modelOf(styled);
    const styledPlan = buildFoldPlan({
      scene: styled.scene,
      figure: styledModel.figure,
      unfolding: buildUnfolding(styledModel.geometry, 0),
      sheet: { nets: [], warnings: [] },
      netBodyPoints: [],
    });
    expect(styledPlan.key).toBe(plan.key);
  });

  it('collects a cone with the surface point standing on it, and drops both with a hidden body', () => {
    const cone = run(createInitialState(), { type: 'set-template', id: 'cone' });
    const bodyId = cone.scene.bodies[0].id;
    const placed = run(cone, {
      type: 'add-derived-point',
      def: { kind: 'on-body', bodyId, surface: 'side', chart: 'positive', u: '0', v: '0', t: '1/2' },
    });
    const build = (state: typeof placed, hideBody = false) => {
      const base = modelOf(state);
      const model = hideBody ? { ...base, hidden: { ...base.hidden, bodies: new Set([bodyId]) } } : base;
      const unfolding = buildUnfolding(model.geometry, state.scene.bodies.length);
      const sheet = buildSolidNetSheet({
        scene: state.scene,
        scale: state.scale,
        bodies: model.bodies,
        hidden: model.hidden,
        faceCount: model.geometry.faces.length,
        unfolding,
      });
      const netBodyPoints = buildNetBodyPoints(state.scene, model.hidden);
      return { netBodyPoints, plan: buildFoldPlan({ scene: state.scene, figure: model.figure, unfolding, sheet, netBodyPoints }) };
    };
    const shown = build(placed);
    expect(shown.netBodyPoints.map((point) => point.bodyId)).toEqual([bodyId]);
    expect(shown.plan.cones).toHaveLength(1);
    expect(shown.plan.cones[0].marks.length).toBeGreaterThanOrEqual(3);
    const gone = build(placed, true);
    expect(gone.netBodyPoints).toEqual([]);
    expect(gone.plan.cones).toEqual([]);
  });

  it('folds a frustum as part of its whole cone, with both centres as marks', () => {
    const state = run(createInitialState(), { type: 'set-template', id: 'frustum-cone' });
    const model = modelOf(state);
    const unfolding = buildUnfolding(model.geometry, state.scene.bodies.length);
    const sheet = buildSolidNetSheet({
      scene: state.scene,
      scale: state.scale,
      bodies: model.bodies,
      hidden: model.hidden,
      faceCount: model.geometry.faces.length,
      unfolding,
    });
    const plan = buildFoldPlan({ scene: state.scene, figure: model.figure, unfolding, sheet, netBodyPoints: [] });
    expect(plan.cones).toHaveLength(1);
    const [component] = plan.cones;
    // The default template: radii 4 and 2, height 4. The whole cone is twice as high as the frustum.
    expect(component.topRadius).toBe(2);
    expect(component.radius).toBe(4);
    expect(component.apex[2] - component.base[2]).toBeCloseTo(8, 9);
    expect(component.marks.map((mark) => mark.position.surface).sort()).toEqual(['base', 'top']);
    expect(component.net.sectors[0].innerRadius).toBeGreaterThan(0);
  });

  it('has no cone for a cylinder', () => {
    const { state, model, unfolding, sheet } = sheetOf();
    const plan = buildFoldPlan({ scene: state.scene, figure: model.figure, unfolding, sheet, netBodyPoints: [] });
    expect(plan.cones).toEqual([]);
  });
});
