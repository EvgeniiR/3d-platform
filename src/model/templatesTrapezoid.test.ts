import { describe, expect, it } from 'vitest';
import { cosDeg, parseExact } from '../math/parse';
import { radAdd, radEq, radMul, radMulRat } from '../math/rad';
import { rat } from '../math/rational';
import { vDot, vEq, vLenSq, vSub } from '../math/vec3';
import { computeFigure } from './figure';
import { measuresOfPolyhedron } from './polyhedronMeasures';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { resolveTemplateDimensions } from './templates';
import { planTemplateParamChange } from './templateTransitions';

describe('right prism over an isosceles trapezoid', () => {
  it('sweeps bases, scale, height and all three ways to give the trapezoid', () => {
    for (const scale of ['1', '1/3', 'sqrt(2)', '1+sqrt(2)+sqrt(3)']) {
      for (const [longer, shorter] of [
        [6, 2],
        [5, 3],
        [3, 2],
      ]) {
        for (const height of [1, 5]) {
          const definitions: Record<string, string>[] = [
            { baseGiven: 'height', k: `3*(${scale})` },
            { baseGiven: 'leg', l: `4*(${scale})` },
            ...['30', '45', '60'].map((baseAngle) => ({ baseGiven: 'angle', baseAngle })),
          ];
          for (const data of definitions) {
            const params = { a: `${longer}*(${scale})`, b: `${shorter}*(${scale})`, h: `${height}*(${scale})`, ...data };
            const context = JSON.stringify(params);
            const built = sceneFromTemplate('trapezoid-prism', params);
            if (!built.ok) throw new Error(`${context}: ${built.error}`);
            const resolved = resolveScene(built.scene);
            const points = resolved.valid.map((point) => point.position);
            const [A, B, C, D] = points;
            const dims = resolveTemplateDimensions('trapezoid-prism', params);
            const ab = vSub(B, A),
              ad = vSub(D, A),
              bc = vSub(C, B),
              dc = vSub(C, D);
            expect(radEq(vLenSq(ab), radMul(dims.a, dims.a)), context).toBe(true);
            expect(radEq(vLenSq(dc), radMul(dims.b, dims.b)), context).toBe(true);
            expect(radEq(vLenSq(ad), vLenSq(bc)), context).toBe(true);
            expect(radEq(D.z, A.z), context).toBe(true);
            for (let index = 0; index < 4; index++) {
              expect(vEq(vSub(points[index + 4], points[index]), vSub(points[4], A)), context).toBe(true);
            }
            if ('l' in data && data.l) expect(radEq(vLenSq(ad), radMul(parseExact(data.l), parseExact(data.l))), context).toBe(true);
            if ('baseAngle' in data) {
              const cosine = cosDeg(rat(BigInt(data.baseAngle!)));
              expect(
                radEq(radMul(vDot(ab, ad), vDot(ab, ad)), radMul(radMul(vLenSq(ab), vLenSq(ad)), radMul(cosine, cosine))),
                context,
              ).toBe(true);
            }
            const figure = computeFigure(built.scene, resolved);
            expect(figure.analysis.status, context).toBe('valid');
            expect(figure.faces.length, context).toBe(6);
            const volume = measuresOfPolyhedron(figure.faces.map((face) => face.positions))!.volume;
            const expected = radMul(radMulRat(radAdd(dims.a, dims.b), rat(1n, 2n)), radMul(dims.k, dims.h));
            expect(radEq(volume, expected), context).toBe(true);
          }
        }
      }
    }
  });

  it('refuses reversed or equal bases, degenerate legs and nonpositive heights', () => {
    const base = { a: '6', b: '2', h: '5', baseGiven: 'leg', l: '4' };
    const invalid: Record<string, string>[] = [
      { a: '2' },
      { a: '1' },
      { l: '2' },
      { l: '1' },
      { h: '0' },
      { baseGiven: 'height', k: '-1' },
    ];
    for (const patch of invalid) {
      expect(sceneFromTemplate('trapezoid-prism', { ...base, ...patch }).ok, JSON.stringify(patch)).toBe(false);
    }
  });

  it('cancels a common scale before the inverse radical field limit', () => {
    for (const scale of ['1+sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)', 'sqrt(2)+sqrt(3)+sqrt(5)+sqrt(7)+sqrt(11)+sqrt(13)']) {
      const params = { a: `6*(${scale})`, b: `2*(${scale})`, h: `5*(${scale})`, baseGiven: 'leg', l: `4*(${scale})` };
      const built = sceneFromTemplate('trapezoid-prism', params);
      if (!built.ok) throw new Error(built.error);
      const dimensions = resolveTemplateDimensions('trapezoid-prism', params);
      expect(radEq(dimensions.k, parseExact(`2*sqrt(3)*(${scale})`))).toBe(true);
      const change = planTemplateParamChange(built.scene, 'trapezoid-prism', params, 'baseGiven', 'height');
      expect(change.error).toBeNull();
      expect(radEq(parseExact(change.params.k), dimensions.k)).toBe(true);
    }
  });

  it('preserves the current prism when changing to an exact leg or supported angle', () => {
    for (const k of ['2', '2*sqrt(3)', '2*sqrt(3)/3']) {
      const params = { a: '6', b: '2', h: '5', k };
      const built = sceneFromTemplate('trapezoid-prism', params);
      if (!built.ok) throw new Error(built.error);
      for (const mode of ['leg', 'angle']) {
        const change = planTemplateParamChange(built.scene, 'trapezoid-prism', params, 'baseGiven', mode);
        expect(change.error).toBeNull();
        const next = sceneFromTemplate('trapezoid-prism', change.params);
        if (!next.ok) throw new Error(next.error);
        expect(next.scene.points).toEqual(built.scene.points);
      }
    }
    const params = { a: '6', b: '2', h: '5', k: '3' };
    const built = sceneFromTemplate('trapezoid-prism', params);
    if (!built.ok) throw new Error(built.error);
    const change = planTemplateParamChange(built.scene, 'trapezoid-prism', params, 'baseGiven', 'angle');
    expect(change.params.baseAngle).toBe('');
    expect(change.error).not.toBeNull();
  });
});
