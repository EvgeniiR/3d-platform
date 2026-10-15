/**
 * Scenes and figures for model-level tests: the fixtures that used to be written out again in
 * every test file. Nothing here knows the application state, so a model test can use it.
 */
import { computeFigure, type FigureFace } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';

/** The scene a template builds with the given dimensions; a refused template fails the test. */
export function templateScene(id: string, params: Record<string, string> = {}): Scene {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

/** A cube whose edge is written as the dimension `edge`. */
export function cubeScene(edge: string): Scene {
  return templateScene('cube', { a: edge });
}

/** The faces of the figure a scene, or the state that holds one, draws. */
export function facesOf(source: Scene | { scene: Scene }): FigureFace[] {
  const scene = 'scene' in source ? source.scene : source;
  return computeFigure(scene, resolveScene(scene)).faces;
}
