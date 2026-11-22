import { describe, expect, it } from 'vitest';
import { shiftStops } from '../app/sectionShift';
import { sectionSideVolumes } from '../geometry/section';
import { PLAIN_SCALE, unitScale } from '../math/dimension';
import { radToPlain } from '../math/format';
import { radAdd, radEq, radFromInt, radFromRat, radMul } from '../math/rad';
import { rat } from '../math/rational';
import { v3int, vScale } from '../math/vec3';
import { templateScene } from '../test/scenes';
import { shareText } from './definitions';
import { distanceReading, sectionAreaReading, sectionVolumeReading } from './explorationMeasures';
import { computeFigure } from './figure';
import { resolveScene } from './resolveScene';
import { withSection } from './sceneObjects';
import { resolveSections, sectionBasePlane, sectionShiftRange } from './sections';

function sweep(plane: [string, string, string], figure = templateScene('cube', { a: '4' })) {
  const scene = withSection(figure, plane);
  const section = scene.sections[0];
  const resolved = resolveScene(scene);
  const { faces } = computeFigure(scene, resolved);
  const base = sectionBasePlane(scene, resolved, section);
  const range = sectionShiftRange(scene, resolved, faces, section);
  if (typeof range === 'string' || typeof base === 'string') throw Error('expected an exact sweep');

  return shiftStops(range).map((share) => ({
    base,
    faces,
    share,
    cut: resolveSections({ ...scene, sections: [{ ...section, shift: shareText(share) }] }, resolved, faces)[0],
  }));
}

describe('sampling an exact construction during motion', () => {
  it('keeps the area constant and varies the two complementary volumes through every stop parallel to a cube face', () => {
    const cuts = sweep(['A', 'B', 'D']);
    const expectVolume = (k: number) => radToPlain(radMul(radFromInt(64), radFromRat(rat(k, 48))));
    expect(cuts).toHaveLength(49);
    for (const [k, { base, faces, cut }] of cuts.entries()) {
      expect(sectionAreaReading(cut, unitScale('cm')).value).toBe('16\u00a0см²');
      expect(sectionVolumeReading(cut, base, faces, 0, PLAIN_SCALE).value).toBe(expectVolume(k));
      expect(sectionVolumeReading(cut, base, faces, 1, PLAIN_SCALE).value).toBe(expectVolume(48 - k));
    }
  });

  it('measures pyramid pieces at every level against the cubed height ratio', () => {
    const pyramid = templateScene('pyramid', { n: '4', a: '4', h: '6' });
    const cuts = sweep(['A', 'B', 'D'], pyramid);
    for (const [k, { base, faces, cut }] of cuts.entries()) {
      const remaining = BigInt(48 - k);
      const above = radFromRat(rat(32n * remaining ** 3n, 48n ** 3n));
      expect(sectionVolumeReading(cut, base, faces, 1, PLAIN_SCALE).value).toBe(radToPlain(above));
      const below = radFromRat(rat(32n * (48n ** 3n - remaining ** 3n), 48n ** 3n));
      expect(sectionVolumeReading(cut, base, faces, 0, PLAIN_SCALE).value).toBe(radToPlain(below));
    }
  });

  it('keeps polyhedral volumes complementary over every diagonal stop and marks point contacts', () => {
    const cuts = sweep(['B', 'D', 'A1']);
    for (const { base, cut, faces } of cuts) {
      const point = cut.geometry?.kind === 'polygon' ? cut.geometry.polygon[0] : cut.contact?.points[0];
      if (!point) throw Error('expected contact or polygon');
      const polygons = faces.map((face) => face.positions);
      const volumes = sectionSideVolumes(polygons, { ...base, point });
      if (!volumes) throw Error('expected exact volumes');
      expect(radEq(radAdd(volumes[0], volumes[1]), radFromInt(64))).toBe(true);
      const reverse = sectionSideVolumes(polygons, { point, normal: vScale(base.normal, radFromInt(-1)) });
      expect(reverse).toEqual([volumes[1], volumes[0]]);
    }
    expect(sectionAreaReading(cuts[0].cut, PLAIN_SCALE)).toEqual({ value: '0', detail: 'Точка касания' });
    expect(sectionAreaReading(cuts[24].cut, PLAIN_SCALE)).toEqual({ value: '12√3', detail: 'Вершин сечения: 6' });
    expect(sectionAreaReading(cuts[48].cut, PLAIN_SCALE)).toEqual({ value: '0', detail: 'Точка касания' });
  });

  it('keeps an edge contact, a missed cut, and a zero distance distinct', () => {
    const cuts = sweep(['A', 'C', 'A1']);
    const { cut } = cuts[0];
    expect(sectionAreaReading(cut, PLAIN_SCALE)).toEqual({ value: '0', detail: 'Отрезок касания' });
    const missed = { ...cut, contact: null, error: 'cut missed' };
    expect(sectionAreaReading(missed, PLAIN_SCALE)).toEqual({ value: null, detail: 'cut missed' });
    const point = v3int(1, 2, 3);
    expect(distanceReading(point, point, PLAIN_SCALE)).toEqual({ value: '0' });
    expect(distanceReading(point, null, PLAIN_SCALE).value).toBeNull();
    expect(distanceReading(point, v3int(0, 0, 0), unitScale('cm')).value).toBe('√14\u00a0см');
  });
});
