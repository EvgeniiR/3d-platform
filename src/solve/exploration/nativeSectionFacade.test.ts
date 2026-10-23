import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { canonicalFaces } from '../solveInputFaces';
import type { ExplorationRequest } from './types';
import { probeNativeSectionExploration } from './nativeSectionSupport';

function currentRequest(): ExplorationRequest {
  const scene = templateScene('box', { a: '3', b: '4', c: '5' });
  return {
    kind: 'section',
    input: canonicalFaces({
      ...assembleSolveInput({ scene, taskKind: 'section', slots: { target: ['figure'], plane: ['A', 'C', 'A1'] } }),
      method: 'synthetic',
      scale: { kind: 'plain' },
    }),
    constraints: { method: 'synthetic' },
  };
}

afterEach(() => setAppLocale('ru'));

describe('native section exploration support hint', () => {
  it('offers only a source-check attempt for the current native box shape', () => {
    expect(probeNativeSectionExploration(currentRequest())).toEqual({ status: 'candidate', admission: 'source-check-required' });
  });

  it('keeps method, scale, source and construction boundaries explicit', () => {
    const request = currentRequest();
    expect(
      probeNativeSectionExploration({ ...request, input: { ...request.input, route: { kind: 'plane', points: ['A', 'C', 'A1'] } } }),
    ).toEqual({
      status: 'unsupported',
      reason: 'route',
    });
    expect(probeNativeSectionExploration({ ...request, constraints: { method: 'coordinate' } })).toEqual({
      status: 'unsupported',
      reason: 'method',
    });
    expect(probeNativeSectionExploration({ ...request, input: { ...request.input, scale: { kind: 'unit', unit: 'cm' } } })).toEqual({
      status: 'unsupported',
      reason: 'input',
    });
    const scene = request.input.scene!;
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
    expect(probeNativeSectionExploration(request)).toEqual({ status: 'unsupported', reason: 'profile' });
  });

  it('does not run source accessors while checking a provisional shape', () => {
    const request = currentRequest();
    let observed = false;
    Object.defineProperty(request.input.scene!.points[0], 'name', {
      enumerable: true,
      get() {
        observed = true;
        return 'Changed';
      },
    });
    expect(probeNativeSectionExploration(request)).toEqual({ status: 'unsupported', reason: 'input' });
    expect(observed).toBe(false);
  });
});
