import { addPoint, withSection } from '../model/sceneObjects';
import { SPACE_TARGET, type PointDef } from '../model/types';
import { run } from '../test/storeHarness';
import { createInitialState, type AppState } from './store';

/** FIPI 2026 commission materials, problem 14.2. The intersection with face ADS has length 3. */
export function fipiFaceTrace(scale = 1): AppState {
  const state = run(
    createInitialState(),
    { type: 'set-template', id: 'pyramid' },
    { type: 'set-template-param', key: 'n', value: '4' },
    { type: 'set-template-param', key: 'a', value: String(2 * scale) },
    { type: 'set-template-param', key: 'h', value: `${scale}√14` },
  );
  const points: [string, PointDef][] = [
    ['O', { kind: 'midpoint', a: 'A', b: 'C' }],
    ['M', { kind: 'midpoint', a: 'S', b: 'C' }],
    ['K', { kind: 'ratio', a: 'B', b: 'C', m: '3', n: '1' }],
  ];
  const scene = points.reduce((current, [name, def]) => addPoint(current, { name, role: 'aux', def }).scene, state.scene);
  return { ...state, scene: withSection(scene, { refs: ['O', 'M', 'K'] }, SPACE_TARGET) };
}
