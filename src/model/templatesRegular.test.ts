import { describe, expect, it } from 'vitest';
import { cosDeg, parseExact, sinDeg } from '../math/parse';
import { radToPlain } from '../math/format';
import { type Rad, radAdd, radDiv, radEq, radMul, radMulRat, radSqrt, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vCentroid, vEq, vLenSq, vMid, vSub } from '../math/vec3';
import { computeFigure } from './figure';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { activeParams, getTemplate, resolveTemplateDimensions, statedParams, SUPPORTED_NGONS, templateBuildContext } from './templates';

function points(id: string, params: Record<string, string>): V3[] {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(`${id} ${JSON.stringify(params)}: ${built.error}`);
  const resolved = resolveScene(built.scene);
  expect(computeFigure(built.scene, resolved).analysis.status).toBe('valid');
  return resolved.valid.map((point) => point.position);
}

function sameFigure(id: string, expected: Record<string, string>, actual: Record<string, string>): void {
  const a = points(id, expected),
    b = points(id, actual);
  expect(b).toHaveLength(a.length);
  for (let index = 0; index < a.length; index++) expect(vEq(a[index], b[index]), `${id} point ${index}`).toBe(true);
}

const squared = (value: Rad): Rad => radMul(value, value);
const scaled = (scale: Rad, value: string): string => radToPlain(radMul(scale, parseExact(value)));

// Verify metric givens and exact geometry across scales rather than only field names.
describe('regular figures from alternate givens', () => {
  it('builds every cube definition at rational and radical scales', () => {
    for (const scaleText of ['1/2', '1', '3', '7', '1+√2+√3']) {
      const scale = parseExact(scaleText);
      const edge = scaled(scale, '4');
      sameFigure('cube', { a: edge }, { definition: 'face-diagonal', faceDiagonal: scaled(scale, '4*√2') });
      sameFigure('cube', { a: edge }, { definition: 'space-diagonal', spaceDiagonal: scaled(scale, '4*√3') });
      const values = resolveTemplateDimensions('cube', { definition: 'space-diagonal', spaceDiagonal: scaled(scale, '4*√3') });
      expect(radEq(values.a, parseExact(edge))).toBe(true);
    }
  });

  it('recovers boxes over a grid of three edge lengths in both diagonal definitions', () => {
    for (const a of [1, 3, 5])
      for (const b of [2, 4])
        for (const c of [1, 6]) {
          const actual = { a: String(a), b: String(b), c: String(c) };
          sameFigure('box', actual, {
            definition: 'space-diagonal',
            a: String(a),
            b: String(b),
            spaceDiagonal: `√${a * a + b * b + c * c}`,
          });
          sameFigure('box', actual, {
            definition: 'face-diagonals',
            baseDiagonal: `√${a * a + b * b}`,
            faceDiagonalAB: `√${a * a + c * c}`,
            faceDiagonalAD: `√${b * b + c * c}`,
          });
        }
  });

  it('cancels one shared radical scale before recovering box and pyramid roots', () => {
    const scale = parseExact('1+√2+√3');
    sameFigure(
      'box',
      { a: scaled(scale, '4'), b: scaled(scale, '3'), c: scaled(scale, '5') },
      {
        definition: 'face-diagonals',
        baseDiagonal: scaled(scale, '5'),
        faceDiagonalAB: scaled(scale, '√41'),
        faceDiagonalAD: scaled(scale, '√34'),
      },
    );
    sameFigure(
      'box',
      { a: scaled(scale, '4'), b: scaled(scale, '3'), c: scaled(scale, '5') },
      {
        definition: 'space-diagonal',
        a: scaled(scale, '4'),
        b: scaled(scale, '3'),
        spaceDiagonal: scaled(scale, '5*√2'),
      },
    );
    for (const [heightMode, key, value] of [
      ['lateral-edge', 'lateralEdge', '√34'],
      ['apothem', 'apothem', '5'],
    ]) {
      sameFigure(
        'pyramid',
        { n: '4', a: scaled(scale, '6'), h: scaled(scale, '4') },
        {
          n: '4',
          a: scaled(scale, '6'),
          heightMode,
          [key]: scaled(scale, value),
        },
      );
    }
  });

  it('accepts inradius inputs for every supported base and circumradius inputs when exact', () => {
    for (const id of ['prism', 'pyramid'])
      for (const n of SUPPORTED_NGONS)
        for (const a of ['1/2', '2', '5']) {
          const legacy = { n: String(n), a, h: '4', origin: 'vertex' };
          const base = points(id, legacy).slice(0, n);
          const center = vCentroid(base);
          const inradius = radToPlain(vLenSq(vSub(center, vMid(base[0], base[1]))));
          const r = radSqrt(parseExact(inradius))!;
          sameFigure(id, legacy, { ...legacy, baseMeasure: 'inradius', baseInradius: radToPlain(r) });
          if (n === 8) {
            const refused = sceneFromTemplate(id, { n: '8', baseMeasure: 'circumradius', baseCircumradius: '2', h: '4' });
            expect(refused.ok).toBe(false);
          } else {
            const R = radSqrt(vLenSq(vSub(center, base[0])))!;
            expect(R).not.toBeNull();
            sameFigure(id, legacy, { ...legacy, baseMeasure: 'circumradius', baseCircumradius: radToPlain(R) });
          }
        }
  });

  it('preserves the exact lateral edge or apothem across base types and lengths', () => {
    for (const n of SUPPORTED_NGONS)
      for (const side of ['1', '3', '1+√2+√3'])
        for (const mode of ['lateral-edge', 'apothem']) {
          const reference = points('pyramid', { n: String(n), a: '1', h: '1', origin: 'vertex' });
          const center = vCentroid(reference.slice(0, n));
          const target = mode === 'lateral-edge' ? reference[0] : vMid(reference[0], reference[1]);
          const projectionSq = vLenSq(vSub(center, target));
          // Given e+h=u and e−h=v with uv equal to the projection square.
          // This supplies an independent, exactly realizable family even for an octagon.
          const u = parseExact('8');
          const v = radDiv(projectionSq, u)!;
          const length = radMulRat(radAdd(u, v), rat(1n, 2n));
          const h = radMulRat(radSub(u, v), rat(1n, 2n));
          const scale = parseExact(side);
          const given = radMul(scale, length);
          const result = points('pyramid', {
            n: String(n),
            a: side,
            heightMode: mode,
            [mode === 'lateral-edge' ? 'lateralEdge' : 'apothem']: radToPlain(given),
            origin: 'vertex',
          });
          const foot = mode === 'lateral-edge' ? result[0] : vMid(result[0], result[1]);
          expect(radEq(vLenSq(vSub(result[n], foot)), squared(given))).toBe(true);
          sameFigure(
            'pyramid',
            { n: String(n), a: side, h: radToPlain(radMul(scale, h)), origin: 'vertex' },
            {
              n: String(n),
              a: side,
              heightMode: mode,
              [mode === 'lateral-edge' ? 'lateralEdge' : 'apothem']: radToPlain(given),
              origin: 'vertex',
            },
          );
        }
  });

  it('sweeps every exact inclination, base, origin and supported inclination kind', () => {
    for (const n of SUPPORTED_NGONS)
      for (const angle of ['15', '30', '45', '60', '75'])
        for (const origin of ['vertex', 'center'])
          for (const edge of [true, false]) {
            const params = {
              n: String(n),
              a: '3',
              heightMode: edge ? 'edge-inclination' : 'face-inclination',
              [edge ? 'edgeInclination' : 'faceInclination']: angle,
              origin,
            };
            if (n === 8 && edge) {
              expect(sceneFromTemplate('pyramid', params).ok).toBe(false);
              continue;
            }
            const result = points('pyramid', params);
            const center = vCentroid(result.slice(0, n));
            const target = edge ? result[0] : vMid(result[0], result[1]);
            const theta = rat(BigInt(angle));
            expect(
              radEq(radMul(squared(result[n].z), squared(cosDeg(theta))), radMul(vLenSq(vSub(center, target)), squared(sinDeg(theta)))),
            ).toBe(true);
          }
  });

  it('refuses invalid or degenerate diagonal and pyramid data across the boundary', () => {
    for (const diagonal of ['0', '-1', '4', '5'])
      expect(sceneFromTemplate('box', { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: diagonal }).ok).toBe(false);
    for (const diagonal of ['0', '-1', '3', '√8'])
      expect(
        sceneFromTemplate('box', { definition: 'face-diagonals', baseDiagonal: '2', faceDiagonalAB: '2', faceDiagonalAD: diagonal }).ok,
      ).toBe(false);
    for (const heightMode of ['lateral-edge', 'apothem'])
      for (const given of ['0', '-1', '1', heightMode === 'lateral-edge' ? '3*√2' : '3']) {
        expect(
          sceneFromTemplate('pyramid', { n: '4', a: '6', heightMode, [heightMode === 'lateral-edge' ? 'lateralEdge' : 'apothem']: given })
            .ok,
        ).toBe(false);
      }
    for (const angle of ['0', '90', '180', '12'])
      expect(sceneFromTemplate('pyramid', { n: '4', a: '2', heightMode: 'edge-inclination', edgeInclination: angle }).ok).toBe(false);
  });

  it('distinguishes unsupported exact roots from geometrically impossible data', () => {
    const impossible = sceneFromTemplate('pyramid', { n: '8', a: '2', heightMode: 'lateral-edge', lateralEdge: '1' });
    const unsupported = sceneFromTemplate('pyramid', { n: '8', a: '2', heightMode: 'lateral-edge', lateralEdge: '4' });
    expect(impossible.ok).toBe(false);
    expect(unsupported.ok).toBe(false);
    if (!impossible.ok && !unsupported.ok) expect(impossible.error).not.toBe(unsupported.error);
  });

  it('ignores inactive numerical text and states only the selected mathematical givens', () => {
    sameFigure('cube', { a: '4' }, { a: '4', faceDiagonal: 'broken', spaceDiagonal: '-2' });
    sameFigure('pyramid', { n: '4', a: '2', h: '4' }, { n: '4', a: '2', h: '4', lateralEdge: 'broken', apothem: '-3' });
    const cube = getTemplate('cube')!;
    const params = { definition: 'face-diagonal', faceDiagonal: '4*√2', a: 'broken' };
    expect(activeParams(cube, params).map((parameter) => parameter.key)).toEqual(['volumeUnknown', 'definition', 'faceDiagonal']);
    expect(statedParams(cube, params).map((parameter) => parameter.key)).toEqual(['faceDiagonal']);
    expect(radEq(resolveTemplateDimensions('cube', params).a, parseExact('4'))).toBe(true);
  });

  it('derives newly requested lengths from the current geometry at a shared radical scale', () => {
    const scale = parseExact('1+√2+√3');
    const cases: [string, Record<string, string>, Record<string, string>, string[]][] = [
      ['cube', { a: scaled(scale, '4') }, { definition: 'face-diagonal' }, ['faceDiagonal']],
      ['cube', { definition: 'face-diagonal', faceDiagonal: scaled(scale, '4*√2') }, { definition: 'space-diagonal' }, ['spaceDiagonal']],
      ['cube', { definition: 'space-diagonal', spaceDiagonal: scaled(scale, '4*√3') }, { definition: 'edge' }, ['a']],
      ['box', { a: scaled(scale, '4'), b: scaled(scale, '3'), c: scaled(scale, '5') }, { definition: 'space-diagonal' }, ['spaceDiagonal']],
      [
        'box',
        { a: scaled(scale, '4'), b: scaled(scale, '3'), c: scaled(scale, '5') },
        { definition: 'face-diagonals' },
        ['baseDiagonal', 'faceDiagonalAB', 'faceDiagonalAD'],
      ],
      [
        'box',
        {
          definition: 'face-diagonals',
          baseDiagonal: scaled(scale, '5'),
          faceDiagonalAB: scaled(scale, '√41'),
          faceDiagonalAD: scaled(scale, '√34'),
        },
        { definition: 'edges' },
        ['a', 'b', 'c'],
      ],
      ['prism', { n: '6', a: scaled(scale, '4'), h: '5' }, { baseMeasure: 'circumradius' }, ['baseCircumradius']],
      ['pyramid', { n: '4', a: scaled(scale, '6'), h: scaled(scale, '4') }, { heightMode: 'lateral-edge' }, ['lateralEdge']],
      ['pyramid', { n: '4', a: scaled(scale, '6'), h: scaled(scale, '4') }, { heightMode: 'apothem' }, ['apothem']],
      ['pyramid', { n: '4', a: scaled(scale, '6'), h: scaled(scale, '4') }, { baseMeasure: 'inradius' }, ['baseInradius']],
    ];
    for (const [id, source, patch, keys] of cases) {
      const template = getTemplate(id)!;
      const context = templateBuildContext(template, source);
      const target = { ...source, ...patch };
      for (const key of keys) {
        const value = template.deriveInput!(key, context);
        expect(value, `${id}.${key}`).not.toBeNull();
        target[key] = radToPlain(value!);
      }
      sameFigure(id, source, target);
    }
  });

  it('refuses a mode transition when the current length cannot be expressed exactly', () => {
    const template = getTemplate('pyramid')!;
    const context = templateBuildContext(template, { n: '8', a: '2', h: '4' });
    expect(() => template.deriveInput!('baseCircumradius', context)).toThrow();
    expect(() => template.deriveInput!('lateralEdge', context)).toThrow();
    expect(template.deriveInput!('unrelated', context)).toBeNull();
  });

  it.each(SUPPORTED_NGONS.flatMap((n) => ['edge', 'face'].filter((kind) => n !== 8 || kind !== 'edge').map((kind) => ({ n, kind }))))(
    'matches first-use inclination choices exactly for n=$n, $kind inclination',
    ({ n, kind }) => {
      const template = getTemplate('pyramid')!;
      const edge = kind === 'edge';
      for (const angle of ['15', '30', '45', '60', '75'])
        for (const side of ['2', '1/7', '√2', '1+√2+√3', '1+√2+√3+√5+√7+√11', '√2+√3+√5+√7+√11+√13']) {
          const key = edge ? 'edgeInclination' : 'faceInclination';
          const input = { n: String(n), a: side, heightMode: edge ? 'edge-inclination' : 'face-inclination', [key]: angle };
          const { h } = resolveTemplateDimensions('pyramid', input);
          const current = { n: String(n), a: side, h: radToPlain(h) };
          const context = templateBuildContext(template, current);
          expect(template.deriveChoice!(key, context), JSON.stringify(input)).toBe(angle);
          if (side === '2') sameFigure('pyramid', current, { ...current, heightMode: input.heightMode, [key]: angle });
        }
    },
  );

  it('leaves unsupported or merely nearby inclinations unmatched', () => {
    const template = getTemplate('pyramid')!;
    const ordinary = templateBuildContext(template, { n: '4', a: '6', h: '4' });
    expect(template.deriveChoice!('edgeInclination', ordinary)).toBeNull();
    expect(template.deriveChoice!('faceInclination', ordinary)).toBeNull();
    const nearby = templateBuildContext(template, { n: '4', a: '6', h: '3+1/100000000000000000000' });
    expect(template.deriveChoice!('faceInclination', nearby)).toBeNull();
    for (const scale of ['1+√2+√3+√5+√7+√11', '√2+√3+√5+√7+√11+√13']) {
      const nearbyWide = templateBuildContext(template, { n: '4', a: `2*(${scale})`, h: `(1+1/100000000000000000000)*(${scale})` });
      expect(template.deriveChoice!('faceInclination', nearbyWide), scale).toBeNull();
    }
    const octagon = templateBuildContext(template, { n: '8', a: '2', h: '4' });
    expect(() => template.deriveChoice!('edgeInclination', octagon)).toThrow();
    expect(template.deriveChoice!('unrelated', ordinary)).toBeNull();
  });
});
