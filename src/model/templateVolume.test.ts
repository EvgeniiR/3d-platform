import { describe, expect, it } from 'vitest';
import { radToPlain } from '../math/format';
import { radEq } from '../math/rad';
import { vEq } from '../math/vec3';
import { templateScene } from '../test/scenes';
import { resolveScene } from './resolveScene';
import { measuresOfPolyhedron } from './polyhedronMeasures';
import { computeFigure } from './figure';
import { sceneFromTemplate } from './sceneTemplate';
import { activeParams, getTemplate, resolveTemplateDimensions, templateBuildContext } from './templates';

describe('one missing dimension from an exact volume', () => {
  it('reconstructs every supported regular family and missing dimension from an independently measured direct figure', () => {
    for (const [id, keys] of [
      ['cube', ['a']],
      ['box', ['a', 'b', 'c']],
      ['prism', ['a', 'h']],
      ['pyramid', ['a', 'h']],
      ['tetrahedron', ['a']],
      ['octahedron', ['a']],
    ] as const)
      for (const scale of ['1/3', '2', 'sqrt(2)'])
        for (const n of id === 'prism' || id === 'pyramid' ? ['3', '4', '6', '8', '12'] : ['4']) {
          const direct = templateScene(id, { a: `3*(${scale})`, b: `4*(${scale})`, c: `5*(${scale})`, h: `2*(${scale})`, n }),
            resolved = resolveScene(direct),
            figure = computeFigure(direct, resolved),
            volume = measuresOfPolyhedron(figure.faces.map((face) => face.positions))!.volume,
            template = getTemplate(id)!,
            dimensions = resolveTemplateDimensions(id, direct.template!.params);
          for (const unknown of keys) {
            const params = {
                ...direct.template!.params,
                volumeUnknown: unknown,
                volume: radToPlain(volume),
                [unknown]: 'invalid inactive dimension',
              },
              built = sceneFromTemplate(id, params);
            expect(built.ok, `${id}/${n}/${scale}/${unknown}: ${!built.ok ? built.error : ''}`).toBe(true);
            if (!built.ok) throw Error(built.error);
            const actual = resolveScene(built.scene),
              inverse = resolveTemplateDimensions(id, built.scene.template!.params);
            expect(actual.valid.length).toBe(resolved.valid.length);
            actual.valid.forEach((point, at) => expect(vEq(point.position, resolved.valid[at].position)).toBe(true));
            expect(radEq(inverse[unknown], dimensions[unknown])).toBe(true);
            expect(built.scene.template!.params[unknown]).toBeUndefined();
            const active = activeParams(template, built.scene.template!.params);
            expect(active.some((parameter) => parameter.key === unknown)).toBe(false);
            expect(active.find((parameter) => parameter.key === 'volume')).toMatchObject({ dimensionPower: 3 });
            const derived = template.deriveInput!('volume', templateBuildContext(template, direct.template!.params));
            expect(derived && radEq(derived, volume)).toBe(true);
          }
        }
  });
  it('recovers each SAS prism or pyramid dimension while preserving the stated inclination and projection foot', () => {
    for (const id of ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'])
      for (const angle of ['30', '90', '135'])
        for (const foot of ['A', 'B']) {
          const direct = templateScene(id, { a: '3/2', b: '2*sqrt(2)', h: '5/3', angle, foot }),
            resolved = resolveScene(direct),
            volume = measuresOfPolyhedron(computeFigure(direct, resolved).faces.map((face) => face.positions))!.volume;
          for (const unknown of ['a', 'b', 'h']) {
            const out = sceneFromTemplate(id, {
              ...direct.template!.params,
              volumeUnknown: unknown,
              volume: radToPlain(volume),
              [unknown]: 'invalid inactive dimension',
            });
            expect(out.ok, `${id}/${angle}/${foot}/${unknown}: ${!out.ok ? out.error : ''}`).toBe(true);
            if (!out.ok) throw Error(out.error);
            const inverse = resolveScene(out.scene);
            inverse.valid.forEach((point, at) => expect(vEq(point.position, resolved.valid[at].position)).toBe(true));
          }
        }
  });
  it('recovers either trapezoid base and either height without losing the ordered-base constraint', () => {
    for (const scale of ['1/3', '2', 'sqrt(2)']) {
      const scene = templateScene('trapezoid-prism', { a: `6*(${scale})`, b: `2*(${scale})`, k: `3*(${scale})`, h: `5*(${scale})` }),
        resolved = resolveScene(scene),
        volume = measuresOfPolyhedron(computeFigure(scene, resolved).faces.map((face) => face.positions))!.volume;
      for (const unknown of ['a', 'b', 'k', 'h']) {
        const out = sceneFromTemplate('trapezoid-prism', {
          ...scene.template!.params,
          volumeUnknown: unknown,
          volume: radToPlain(volume),
          [unknown]: 'invalid inactive length',
        });
        expect(out.ok, `${scale}/${unknown}: ${!out.ok ? out.error : ''}`).toBe(true);
        if (!out.ok) throw Error(out.error);
        resolveScene(out.scene).valid.forEach((point, at) => expect(vEq(point.position, resolved.valid[at].position)).toBe(true));
      }
    }
    for (const volume of ['1', '9', '12'])
      expect(sceneFromTemplate('trapezoid-prism', { volumeUnknown: 'b', a: '6', k: '1', h: '1', volume }).ok).toBe(false);
  });
  it('refuses nonpositive volumes and unsupported cube roots with a mathematical explanation', () => {
    for (const volume of ['0', '-1', '2']) {
      const out = sceneFromTemplate('cube', { volumeUnknown: 'a', volume });
      expect(out.ok).toBe(false);
      if (out.ok) throw Error('Invalid inverse volume accepted');
      expect(out.error).toContain(volume === '2' ? 'кубический корень' : 'положительное число');
    }
  });
});
