import { describe, expect, it } from 'vitest';
import { radToPlain } from '../math/format';
import { cosDeg, parseExact, sinDeg } from '../math/parse';
import { radAdd, radDiv, radEq, radMul } from '../math/rad';
import { rat } from '../math/rational';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { activeParams, getTemplate, resolveTemplateDimensions } from './templates';
import { planTemplateParamChange } from './templateTransitions';
import { presentTemplate } from './templatePresentation';

function scene(kind: 'cylinder' | 'cone' | 'sphere', params: Record<string, string>) {
  const built = sceneFromTemplate(kind, params);
  expect(built.ok, built.ok ? '' : built.error).toBe(true);
  if (!built.ok) throw new Error(built.error);
  expect(resolveScene(built.scene).errors).toEqual([]);
  return built.scene;
}

describe('round bodies from selected school dimensions', () => {
  it('uses teacher-authored anchor names in round-template descriptions without changing stored givens', () => {
    for (const kind of ['cylinder', 'cone', 'sphere'] as const) {
      const built = scene(kind, {});
      const renamed = { ...built, points: built.points.map((point, index) => ({ ...point, name: index === 0 ? 'Центр' : 'Верх' })) };
      const source = getTemplate(kind)!;
      const shown = presentTemplate(source, renamed);
      expect(shown.note).toContain('Центр');
      if (kind !== 'sphere') expect(shown.note).toContain('Верх');
      expect(shown.note).not.toContain(' O');
      expect(shown.note).not.toContain(' S');
      expect(renamed.template).toEqual(built.template);
      expect(source.note).toContain('O');
    }
  });

  it('derives radius and height exactly across common rational and radical scales', () => {
    for (const scale of ['1/3', '1', 'sqrt(2)', '1+sqrt(3)', '1+sqrt(2)+sqrt(3)']) {
      const product = (value: number) => `${value}*(${scale})`;
      for (const kind of ['cylinder', 'cone', 'sphere'] as const) {
        const params: Record<string, string> = { radiusMode: 'diameter', diameter: product(6), r: 'invalid' };
        if (kind !== 'sphere')
          Object.assign(
            params,
            kind === 'cone'
              ? { heightMode: 'slant', slantHeight: product(5), h: 'invalid' }
              : { heightMode: 'axial-diagonal', axialDiagonal: product(10), h: 'invalid' },
          );
        const built = scene(kind, params);
        const dimensions = resolveTemplateDimensions(kind, params);
        expect(radEq(dimensions.r, parseExact(product(3)))).toBe(true);
        if (kind !== 'sphere') expect(radEq(dimensions.h, parseExact(product(kind === 'cone' ? 4 : 8)))).toBe(true);
        expect(built.template!.params.r).toBeUndefined();
        if (kind !== 'sphere') expect(built.template!.params.h).toBeUndefined();
        expect(activeParams(getTemplate(kind)!, params).some((param) => param.key === 'r')).toBe(false);
      }
    }
  });

  it('uses exact tangents of each supported cone inclination', () => {
    for (const angle of ['15', '30', '45', '60', '75'])
      for (const radius of ['1/3', '2', '1+sqrt(2)']) {
        const params = { r: radius, heightMode: 'inclination', slantInclination: angle };
        scene('cone', params);
        const dimensions = resolveTemplateDimensions('cone', params);
        const tangent = radDiv(sinDeg(rat(BigInt(angle))), cosDeg(rat(BigInt(angle))))!;
        expect(radEq(dimensions.h, radMul(parseExact(radius), tangent))).toBe(true);
      }
  });

  it('refuses degenerate and unsupported exact dimensions with a recovery explanation', () => {
    for (const radius of ['1', '3/2', 'sqrt(3)'])
      for (const multiplier of ['0', '1/2', '1']) {
        for (const kind of ['cone', 'cylinder'] as const) {
          const params: Record<string, string> =
            kind === 'cone'
              ? { r: radius, heightMode: 'slant', slantHeight: `${multiplier}*(${radius})` }
              : { r: radius, heightMode: 'axial-diagonal', axialDiagonal: `2*${multiplier}*(${radius})` };
          const built = sceneFromTemplate(kind, params);
          expect(built.ok).toBe(false);
        }
      }
    const unsupported = sceneFromTemplate('cone', { r: '1', heightMode: 'slant', slantHeight: '1+sqrt(2)' });
    expect(unsupported.ok).toBe(false);
    if (!unsupported.ok) expect(unsupported.error).toContain('поддерживаемых точных числах');
    expect(sceneFromTemplate('cone', { r: '2', heightMode: 'inclination', slantInclination: '90' }).ok).toBe(false);
  });

  it('initializes new length branches from the committed figure and keeps remembered drafts', () => {
    const source = scene('cone', { r: '3', h: '4' });
    const initial = { r: '3', h: '4' };
    const slant = planTemplateParamChange(source, 'cone', initial, 'heightMode', 'slant');
    expect(slant.error).toBeNull();
    expect(slant.params.slantHeight).toBe('5');
    expect(planTemplateParamChange(source, 'cone', { ...initial, slantHeight: 'bad' }, 'heightMode', 'slant').params.slantHeight).toBe(
      'bad',
    );
    const diameter = planTemplateParamChange(source, 'cone', initial, 'radiusMode', 'diameter');
    expect(diameter.params.diameter).toBe('6');
    const cylinder = scene('cylinder', { r: '3', h: '8' });
    expect(planTemplateParamChange(cylinder, 'cylinder', { r: '3', h: '8' }, 'heightMode', 'axial-diagonal').params.axialDiagonal).toBe(
      '10',
    );
  });

  it('preserves a matching cone angle and leaves unsupported inclinations for explicit entry', () => {
    for (const scale of ['1/7', '√2', '1+√2+√3', '1+√2+√3+√5+√7+√11', '√2+√3+√5+√7+√11+√13'])
      for (const angle of ['15', '30', '45', '60', '75']) {
        const tangent = radDiv(sinDeg(rat(BigInt(angle))), cosDeg(rat(BigInt(angle))))!;
        const radius = `3*(${scale})`;
        const height = radToPlain(radMul(parseExact(radius), tangent));
        const source = scene('cone', { r: radius, h: height });
        const change = planTemplateParamChange(source, 'cone', { r: radius, h: height }, 'heightMode', 'inclination');
        expect(change.params.slantInclination).toBe(angle);
        expect(change.error).toBeNull();
        const nearbyHeight = radToPlain(radAdd(parseExact(height), parseExact(`(${scale})/100000000000000000000`)));
        const nearby = scene('cone', { r: radius, h: nearbyHeight });
        const refused = planTemplateParamChange(nearby, 'cone', { r: radius, h: nearbyHeight }, 'heightMode', 'inclination');
        expect(refused.params.slantInclination).toBe('');
        expect(refused.error).not.toBeNull();
      }
    const source = scene('cone', { r: '3', h: '4' });
    const change = planTemplateParamChange(source, 'cone', { r: '3', h: '4' }, 'heightMode', 'inclination');
    expect(change.params.slantInclination).toBe('');
    expect(change.error).not.toBeNull();
  });
});
