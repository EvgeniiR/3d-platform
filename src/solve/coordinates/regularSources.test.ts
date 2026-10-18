import { describe, expect, it } from 'vitest';
import { stableKey } from '../claim/identity';
import { planeOfSlot } from '../givenPlane';
import { v3int } from '../../math/vec3';
import { radFromInt } from '../../math/rad';
import { coordinateFixture, coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { planCoordinate } from './plan';
import { prepareCoordinate, validateCoordinateSource } from './sources';
import { replayCoordinate } from './replay';
import type { CoordinateSource } from './types';

const source = () => {
  const input = coordinateFixtureInput(coordinateFixture('c2-pyramid4-6-4-center'));
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  const prepared = prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a' });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  return { input, source: prepared.source, given };
};
const rehash = (source: CoordinateSource): CoordinateSource => {
  const { fingerprint: _fingerprint, ...data } = source;
  return { ...data, fingerprint: `coordinate-source:${stableKey(data)}` };
};
describe('original regular coordinate source authority', () => {
  it('rejects freshly rehashed changed dimensions and cached regular tables', () => {
    const { source: s } = source();
    const changed = structuredClone(s.originalScene);
    changed.template!.params.h = '5';
    for (const mutation of [
      rehash({ ...s, originalScene: changed }),
      rehash({ ...s, regular: { ...s.regular!, height: radFromInt(5) } }),
      rehash({ ...s, points: { ...s.points, [s.vertices[0]]: { ...s.points[s.vertices[0]], position: v3int(0, 0, 0) } } }),
    ]) {
      expect(validateCoordinateSource(mutation)).toBe(false);
      expect(planCoordinate(mutation, {}, { slice: 'c2a' }).status).toBe('unsupported');
    }
  });
  it('keeps inactive height modes and unsupported bases outside the bounded slice', () => {
    const { input, given } = source();
    for (const params of [{ heightMode: 'lateral-edge' }, { baseMeasure: 'circumradius' }, { n: '6' }] as Record<string, string>[]) {
      const scene = structuredClone(input.scene!);
      scene.template!.params = { ...scene.template!.params, ...params };
      expect(prepareCoordinate({ ...input, scene }, { kind: 'section', given }, { slice: 'c2a' }).status).toBe('outside-slice');
    }
  });
  it('replays original dimension premises, center-origin identity and complete native table before use', () => {
    const { source: s } = source();
    const planned = planCoordinate(s, {}, { slice: 'c2a' });
    if (planned.status !== 'complete') throw Error(planned.status);
    for (const candidate of planned.candidates) {
      expect(replayCoordinate(s, candidate).status).toBe('ok');
      const frame = candidate.applications.find((a) => a.binding.kind === 'regular.frame')!;
      const base = candidate.applications.find((a) => a.binding.kind === 'regular.base')!;
      for (const applications of [
        candidate.applications.filter((a) => a.binding.kind !== 'source.regular-dimension'),
        candidate.applications.map((a) => (a === frame ? { ...a, premises: [a.premises[0], a.premises[0]] } : a)),
        candidate.applications.map((a) =>
          a === frame && a.output.kind === 'frame' ? { ...a, output: { ...a.output, origin: s.vertices[0] } } : a,
        ),
        candidate.applications.map((a) =>
          a === base && a.output.kind === 'regular-base' ? { ...a, output: { ...a.output, center: v3int(1, 0, 0) } } : a,
        ),
      ])
        expect(replayCoordinate(s, { ...candidate, applications }).status).toBe('invalid');
    }
  });
});
