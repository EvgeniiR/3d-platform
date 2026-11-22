import { describe, expect, it } from 'vitest';
import { crossSection } from '../geometry/section';
import { parseExact } from '../math/parse';
import { radMul, radSquare } from '../math/rad';
import { vEq, vLenSq, vMid, vSub } from '../math/vec3';
import { templateScene } from '../test/scenes';
import { computeFigure } from './figure';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { SECTION_AREA_KEY, SECTION_AREA_MODE } from './squarePyramidSectionGiven';
import { getTemplate, resolveTemplateDimensions, templateBuildContext } from './templates';

const fixture = { n: '4', a: '1', heightMode: SECTION_AREA_MODE, [SECTION_AREA_KEY]: 'sqrt(2)/3' };

function cut(params: Record<string, string>) {
  const scene = templateScene('pyramid', params);
  const resolved = resolveScene(scene);
  const [, b, c, d, apex] = resolved.valid.map((point) => point.position);
  const center = vMid(b, d);
  const faces = computeFigure(scene, resolved).faces.map((face) => face.positions);
  const result = crossSection(faces, { point: center, normal: vSub(c, apex) });
  if (!result.ok || result.section.kind !== 'polygon') throw new Error('Expected a triangular cut');
  const { polygon, area } = result.section;
  expect(polygon).toHaveLength(3);
  expect(polygon.some((point) => vEq(point, b))).toBe(true);
  expect(polygon.some((point) => vEq(point, d))).toBe(true);
  const foot = polygon.find((point) => !vEq(point, b) && !vEq(point, d))!;
  return { area, c, apex, foot };
}

describe('regular square pyramid from a perpendicular section area', () => {
  it('reconstructs the FIPI 14.1 section and splits SC in the ratio 8 to 1 from the apex', () => {
    expect(resolveTemplateDimensions('pyramid', fixture).h).toEqual(parseExact('2'));
    const { area, c, apex, foot } = cut(fixture);
    expect(area.exact).toEqual(parseExact(fixture[SECTION_AREA_KEY]));
    expect(vLenSq(vSub(foot, apex))).toEqual(radMul(parseExact('64'), vLenSq(vSub(foot, c))));
  });

  it('recovers the exact cut area over positive side lengths, both origins and the interior area range', () => {
    const template = getTemplate('pyramid')!;
    for (const a of ['1/2', '3', 'sqrt(2)', '1+sqrt(2)+sqrt(3)'])
      for (const origin of ['center', 'vertex'])
        for (const share of ['1/101', '1/4', '1/2', 'sqrt(2)/2', '3/4', '100/101']) {
          const given = `((${a})^2/2)*(${share})`;
          const params = { ...fixture, a, origin, [SECTION_AREA_KEY]: given };
          const { area } = cut(params);
          const input = templateBuildContext(template, params);
          const inferredArea = template.deriveInput!(SECTION_AREA_KEY, input);
          expect(area.underRoot, JSON.stringify(params)).toEqual(radSquare(parseExact(given)));
          expect(inferredArea, JSON.stringify(params)).toEqual(parseExact(given));
        }
  });

  it.each([
    ['0', /положительное число/],
    ['-1/3', /положительное число/],
    ['1/2', /меньше половины площади основания/],
    ['51/100', /меньше половины площади основания/],
    ['(1+sqrt(2))/5', /поддерживаемом точном виде/],
  ] as const)('refuses the area %s with the cause', (area, error) => {
    expect(sceneFromTemplate('pyramid', { ...fixture, [SECTION_AREA_KEY]: area })).toMatchObject({ ok: false, error });
  });

  it('does not build this mode for a different base or accept a second symbolic parameter', () => {
    for (const params of [
      { n: '3' },
      { n: '6' },
      { baseMeasure: 'inradius' },
      { [SECTION_AREA_KEY]: 'a^2/3' },
      { [SECTION_AREA_KEY]: 'sqrt(2)/3 см²' },
    ] as Record<string, string>[])
      expect(sceneFromTemplate('pyramid', { ...fixture, ...params }).ok).toBe(false);
  });
});
