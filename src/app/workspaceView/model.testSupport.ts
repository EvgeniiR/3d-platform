/** The resolved model of a state, assembled the way the workspace assembles it. */
import { resolveBodies } from '../../model/bodies';
import { resolveCircles } from '../../model/circles';
import { computeFigure, topologyEdgeKeys } from '../../model/figure';
import { resolvePolygons } from '../../model/polygons';
import { resolvePolyhedra } from '../../model/polyhedra';
import { resolveScene } from '../../model/resolveScene';
import { resolveSections } from '../../model/sections';
import { createInitialState, type AppState } from '../store';
import { hiddenObjects } from '../visibility';
import { run } from '../../test/storeHarness';
import { buildRenderFigure } from './renderFigure';

export function modelOf(state: AppState) {
  const resolved = resolveScene(state.scene);
  const geometry = computeFigure(state.scene, resolved);
  const bodies = resolveBodies(state.scene, resolved);
  const circles = resolveCircles(state.scene, resolved);
  const polyhedra = resolvePolyhedra(state.scene, resolved);
  const polygons = resolvePolygons(state.scene, resolved);
  const sections = resolveSections(state.scene, resolved, geometry.faces);
  const hidden = hiddenObjects(state);
  const topologyEdges = topologyEdgeKeys(geometry.faces);
  const figure = buildRenderFigure({
    scene: state.scene,
    scale: state.scale,
    resolved,
    geometry,
    hidden,
    polyhedra,
    polygons,
    sections,
    circles,
    bodies,
  });
  return { resolved, geometry, bodies, circles, polyhedra, polygons, sections, hidden, topologyEdges, figure };
}

/** The initial cube with a cylinder standing on its axis through the centre of the bottom face. */
export function cubeWithCylinder(): AppState {
  return run(
    createInitialState(),
    { type: 'add-derived-point', name: 'O', def: { kind: 'coords', x: '2', y: '2', z: '0' } },
    { type: 'add-derived-point', name: 'S', def: { kind: 'coords', x: '2', y: '2', z: '6' } },
    { type: 'add-body', body: { kind: 'cylinder', base: 'O', top: 'S', radius: { kind: 'expr', value: '2' } } },
  );
}

export function pointId(state: AppState, name: string): string {
  return state.scene.points.find((point) => point.name === name)?.id ?? '';
}
