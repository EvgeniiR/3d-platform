import { describe, expect, it } from 'vitest';
import type { Vec } from '../../geometry/vec';
import { angleAt, measured, mix, seg, shadow } from './geo';
import { monotone, frontAt, type Window } from './plane';
import { drawn, printed, readings } from './read';

const APPROX = '≈ ';

describe('a measured number', () => {
  it('is bare only when rounding changed nothing', () => {
    expect(measured(6, 1, 'ru')).toEqual({ text: '6', exact: true, prefix: '' });
    expect(measured(2.5, 1, 'ru')).toEqual({ text: '2,5', exact: true, prefix: '' });
    expect(measured(2.5, 1, 'en').text).toBe('2.5');
    expect(measured(4.857, 1, 'ru')).toEqual({ text: '4,9', exact: false, prefix: APPROX });
    expect(measured(63.43, 0, 'en')).toEqual({ text: '63', exact: false, prefix: APPROX });
  });

  it('carries ≈ wherever it is printed, whatever the sun', () => {
    const a: Vec = [1, 0, 6];
    const b: Vec = [1, 0, 3.6];
    const c: Vec = [1, 2.4, 6];
    for (const locale of ['ru', 'en'] as const) {
      for (let u = 0.15; u <= 0.7; u += 0.013) {
        for (let v = -0.12; v <= 0.5; v += 0.017) {
          const r = readings({ ang: { v: a, a: c, b }, len: { a, b }, mid: { a, b } }, u, v, 0.24);
          const text = printed(r, locale);
          const rounded = (x: number, digits: number) => Math.abs(x - Math.round(x * 10 ** digits) / 10 ** digits) >= 1e-9;
          expect(text.shadowAngle!.startsWith(APPROX)).toBe(rounded(r.shadowAngle!, 0));
          expect(text.shade!.startsWith(APPROX)).toBe(rounded(r.shade!, 1));
          expect(text.shadeHalf!.startsWith(APPROX)).toBe(rounded(r.shadeHalves![0], 1));
        }
      }
    }
  });
});

describe('what the marks print', () => {
  const edge = { a: [1, 0, 6] as Vec, b: [1, 0, 3.6] as Vec };

  it('reads the length off the same projection that casts the shadow', () => {
    const r = readings({ len: edge }, 0.4, 0.3, 0.24);
    expect(r.edge).toBeCloseTo(10);
    expect(r.shade).toBeCloseTo(5);
    expect(printed(r, 'ru')).toMatchObject({ edge: '10', shade: '5', edgeTag: 'ребро 10', shadeTag: 'тень 5' });
    expect(printed(r, 'en')).toMatchObject({ edgeTag: 'edge 10', shadeTag: 'shadow 5' });
  });

  it('refuses a number where an edge has become a point', () => {
    const r = readings({ len: { a: [0, 0, 2], b: [0.4, 0.2, 3] }, ang: { v: [0, 0, 2], a: [0.4, 0.2, 3], b: [1, 0, 2] } }, 0.4, 0.2, 0.24);
    expect(r.shadowAngle).toBeNull();
    expect(printed(r, 'ru')).toMatchObject({ shade: 'точка', shadeTag: 'точка', shadowAngle: 'угла нет' });
    expect(printed(r, 'en').shadowAngle).toBe('no angle');
  });

  it('keeps the midpoint a midpoint under any sun', () => {
    const { shadeHalves } = readings({ mid: edge }, 0.37, -0.11, 0.24);
    expect(shadeHalves![0]).toBeCloseTo(shadeHalves![1]);
  });
});

describe('a stroke drawn on', () => {
  const points: readonly Vec[] = [
    [0, 0, 0],
    [1, 0, 0],
    [1, 1, 0],
  ];

  it('is cut at a fraction of its length', () => {
    expect(drawn(points, 1)).toBe(points);
    expect(drawn(points, 0.25)).toEqual([
      [0, 0, 0],
      [0.5, 0, 0],
    ]);
    expect(drawn(points, 0.75)).toEqual([...points.slice(0, 2), [1, 0.5, 0]]);
  });
});

describe('the plain numbers', () => {
  it('have no angle at an arm that is a point', () => {
    expect(angleAt([0, 0, 0], [0, 0, 0], [1, 0, 0])).toBeNull();
    expect(angleAt([0, 0, 0], [0, 1, 0], [1, 0, 0])).toBeCloseTo(90);
  });

  it('send a point along the ray', () => {
    expect(shadow([1, 2, 4], 0.5, 0.25)).toEqual([-1, 1, 0]);
    expect(mix([0, 0, 0], [2, 4, 6], 0.5)).toEqual([1, 2, 3]);
    expect(seg(0.5, 0, 1)).toBe(0.5);
    expect(seg(2, 0, 1)).toBe(1);
  });
});

describe('the plane of the light', () => {
  const win: Window = { c: [-1.8, -0.4, 0], w: 3.8, h: 4 };
  const vertices: readonly Vec[] = [
    [0, 0, 7.2],
    [2.4, 2.4, 4.8],
  ];

  it('never turns back on its way, for any sun', () => {
    for (const [u, v] of [
      [0.4, 0.28],
      [0.15, -0.12],
      [0.7, 0.5],
      [0, 0],
    ]) {
      let last = Infinity;
      for (let p = 0; p < 1; p += 0.002) {
        const { h } = frontAt(u, v, p, vertices, win, 20);
        expect(h).toBeLessThanOrEqual(last + 1e-9);
        last = h;
      }
    }
  });

  it('starts past the sun and has passed everything at the end', () => {
    const start = frontAt(0.4, 0.28, 0, vertices, win, 20);
    expect(start.h).toBeGreaterThan(Math.max(...start.hs));
    expect(frontAt(0.4, 0.28, 1, vertices, win, 20).h).toBe(-1e6);
  });

  it('goes through its knots without overshooting them', () => {
    const f = monotone([0, 1, 2], [0, 10, 10]);
    expect(f(1)).toBe(10);
    for (let x = 1; x <= 2; x += 0.1) expect(f(x)).toBeCloseTo(10);
  });
});
