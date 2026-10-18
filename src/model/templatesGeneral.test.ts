import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radToPlain } from '../math/format';
import { radDiv, radEq, radMul, radSqrt, radSquare } from '../math/rad';
import { type V3, v3, vAdd, vCross, vDot, vEq, vLenSq, vMid, vScale, vSub } from '../math/vec3';
import { computeFigure } from './figure';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { activeParams, defaultParams, getTemplate, resolveTemplateDimensions, templateBuildContext } from './templates';
import { planTemplateParamChange } from './templateTransitions';
import { presentTemplate } from './templatePresentation';

const triangleIds = ['general-prism', 'general-triangular-pyramid', 'general-tetrahedron'];
const allIds = ['parallelepiped', 'parallelogram-pyramid', ...triangleIds];

function build(id: string, patch: Record<string, string>) {
  const template = getTemplate(id)!;
  const params = { ...defaultParams(template, patch), ...patch };
  const result = sceneFromTemplate(id, params);
  if (!result.ok) throw new Error(`${id} ${JSON.stringify(patch)}: ${result.error}`);
  const resolved = resolveScene(result.scene);
  const at = new Map(resolved.valid.map((point) => [point.name, point.position]));
  return { scene: result.scene, resolved, at };
}

function exactPoint(x: string, y: string, z = '0'): V3 {
  return v3(parseExact(x), parseExact(y), parseExact(z));
}

function length(a: V3, b: V3): string {
  const root = radSqrt(vLenSq(vSub(a, b)));
  if (!root) throw new Error('Test fixture must have an expressible edge length');
  return radToPlain(root);
}

function expectSide(at: Map<string, V3>, a: string, b: string, value: string) {
  expect(radEq(vLenSq(vSub(at.get(a)!, at.get(b)!)), radSquare(parseExact(value))), `${a}${b}=${value}`).toBe(true);
}

describe('general figure school givens', () => {
  it('sweeps SSS bases across all strict integer triangles, projection feet and triangle families', () => {
    for (const id of triangleIds)
      for (let a = 1; a <= 4; a += 1)
        for (let b = 1; b <= 4; b += 1)
          for (let c = 1; c <= 4; c += 1) {
            if (a + b <= c || a + c <= b || b + c <= a) continue;
            for (const foot of ['A', 'B', 'C', 'mid-AB', 'mid-AC', 'mid-BC', 'centroid', 'circumcenter', 'incenter', 'orthocenter']) {
              const { at, scene, resolved } = build(id, { baseMode: 'sss', a: String(a), b: String(b), c: String(c), h: '3/2', foot });
              expectSide(at, 'A', 'B', String(a));
              expectSide(at, 'A', 'C', String(b));
              expectSide(at, 'B', 'C', String(c));
              const top = at.get(id === 'general-prism' ? 'A1' : id === 'general-tetrahedron' ? 'D' : 'S')!;
              expect(radEq(top.z, parseExact('3/2'))).toBe(true);
              if (foot === 'A') expect(radEq(top.x, parseExact('0')) && radEq(top.y, parseExact('0'))).toBe(true);
              if (foot === 'mid-AB') expect(radEq(top.x, parseExact(`${a}/2`)) && radEq(top.y, parseExact('0'))).toBe(true);
              if (foot === 'mid-AC') {
                const middle = vMid(at.get('A')!, at.get('C')!);
                expect(radEq(top.x, middle.x) && radEq(top.y, middle.y)).toBe(true);
              }
              if (foot === 'B' || foot === 'C') {
                const vertex = at.get(foot)!;
                expect(radEq(top.x, vertex.x) && radEq(top.y, vertex.y)).toBe(true);
              }
              if (foot === 'mid-BC') {
                const middle = vMid(at.get('B')!, at.get('C')!);
                expect(radEq(top.x, middle.x) && radEq(top.y, middle.y)).toBe(true);
              }
              if (foot === 'circumcenter') {
                const projection = v3(top.x, top.y, parseExact('0'));
                const distances = ['A', 'B', 'C'].map((name) => vLenSq(vSub(projection, at.get(name)!)));
                expect(radEq(distances[0], distances[1]) && radEq(distances[1], distances[2])).toBe(true);
              }
              if (foot === 'orthocenter') {
                const projection = v3(top.x, top.y, parseExact('0'));
                const [A, B, C] = ['A', 'B', 'C'].map((name) => at.get(name)!);
                for (const [vertex, oppositeA, oppositeB] of [
                  [A, B, C],
                  [B, A, C],
                  [C, A, B],
                ]) {
                  expect(radEq(vDot(vSub(projection, vertex), vSub(oppositeB, oppositeA)), parseExact('0'))).toBe(true);
                }
              }
              if (foot === 'incenter') {
                const projection = v3(top.x, top.y, parseExact('0'));
                const [A, B, C] = ['A', 'B', 'C'].map((name) => at.get(name)!);
                const distanceSq = (start: V3, end: V3) =>
                  radDiv(vLenSq(vCross(vSub(projection, start), vSub(end, start))), vLenSq(vSub(end, start)))!;
                const distances = [distanceSq(A, B), distanceSq(A, C), distanceSq(B, C)];
                expect(radEq(distances[0], distances[1]) && radEq(distances[1], distances[2])).toBe(true);
              }
              expect(computeFigure(scene, resolved).analysis.status).toBe('valid');
            }
          }
  });

  it('preserves arbitrary exact common scales in SSS and six-edge constructions', () => {
    for (const scaleText of ['1/7', '√2', '1+√2+√3', '1+√2+√3+√5+√7+√11']) {
      const scale = parseExact(scaleText);
      const s = (coefficient: string) => radToPlain(radMul(scale, parseExact(coefficient)));
      for (const id of triangleIds) {
        const { at } = build(id, { baseMode: 'sss', a: s('3'), b: s('4'), c: s('5'), h: s('2'), foot: 'circumcenter' });
        expect(vEq(at.get('C')!, vScale(exactPoint('0', '4'), scale))).toBe(true);
        expectSide(at, 'B', 'C', s('5'));
      }
      const { at } = build('general-tetrahedron', {
        baseMode: 'six-edges',
        a: s('3'),
        b: s('4'),
        c: s('5'),
        d: s('2'),
        e: s('√13'),
        f: s('2√5'),
      });
      expect(vEq(at.get('D')!, vScale(exactPoint('0', '0', '2'), scale))).toBe(true);
    }
  });

  it('reconstructs six distances over a grid of scalene tetrahedra, including exterior apex projections', () => {
    for (const ab of ['1', '3'])
      for (const cx of ['-1', '1/2', '2'])
        for (const cy of ['1/2', '2'])
          for (const dx of ['-1', '0', '2'])
            for (const dy of ['-1', '1'])
              for (const dz of ['1/2', '3']) {
                const points = [exactPoint('0', '0'), exactPoint(ab, '0'), exactPoint(cx, cy), exactPoint(dx, dy, dz)];
                const [A, B, C, D] = points;
                const edges = { a: length(A, B), b: length(A, C), c: length(B, C), d: length(A, D), e: length(B, D), f: length(C, D) };
                const { at } = build('general-tetrahedron', { baseMode: 'six-edges', ...edges });
                for (const [index, name] of ['A', 'B', 'C', 'D'].entries())
                  expect(vEq(at.get(name)!, points[index]), JSON.stringify(edges)).toBe(true);
                for (const [a, b, key] of [
                  ['A', 'B', 'a'],
                  ['A', 'C', 'b'],
                  ['B', 'C', 'c'],
                  ['A', 'D', 'd'],
                  ['B', 'D', 'e'],
                  ['C', 'D', 'f'],
                ])
                  expectSide(at, a, b, edges[key as keyof typeof edges]);
              }
  });

  it('recovers the same height from a lateral edge for every angle and projection foot', () => {
    for (const id of allIds) {
      const template = getTemplate(id)!;
      const footParam = template.params.find((param) => param.key === 'foot')!;
      if (footParam.kind !== 'choice') throw new Error('A projection foot must be a choice');
      for (const angle of ['30', '45', '60', '90', '120', '135', '150'])
        for (const { value: foot } of footParam.options) {
          const params = { a: '4', b: '3', angle, foot, h: '5' };
          const candidate = sceneFromTemplate(id, { ...defaultParams(template), ...params });
          if (!candidate.ok) {
            expect(foot).toBe('incenter');
            expect(candidate.error).toContain('корень');
            continue;
          }
          const original = build(id, params);
          const topName = id === 'parallelepiped' || id === 'general-prism' ? 'A1' : id === 'general-tetrahedron' ? 'D' : 'S';
          const lateral = radSqrt(vLenSq(original.at.get(topName)!));
          // Some lateral lengths themselves are outside Rad; those cannot be given as input.
          if (!lateral) continue;
          const rebuilt = build(id, { ...params, h: 'invalid hidden value', verticalMode: 'lateral-edge', l: radToPlain(lateral) });
          expect(vEq(rebuilt.at.get(topName)!, original.at.get(topName)!)).toBe(true);
        }
    }
  });

  it('refuses degenerate and impossible triangles, tetrahedra and lateral heights', () => {
    for (const [a, b, c] of [
      ['1', '1', '2'],
      ['1', '1', '3'],
      ['3', '1', '1'],
      ['0', '1', '1'],
      ['-1', '1', '1'],
    ]) {
      expect(sceneFromTemplate('general-prism', { baseMode: 'sss', a, b, c, h: '1', foot: 'A' }).ok).toBe(false);
    }
    for (const patch of [
      { a: '3', b: '3', c: '3', d: '8/5', e: '8/5', f: '8/5' },
      { a: '3', b: '4', c: '5', d: '1', e: '2', f: '√17' },
      { a: '3', b: '4', c: '5', d: '0', e: '3', f: '4' },
    ])
      expect(sceneFromTemplate('general-tetrahedron', { baseMode: 'six-edges', ...patch }).ok).toBe(false);
    for (const l of ['1', '2'])
      expect(sceneFromTemplate('general-prism', { a: '4', b: '3', angle: '90', foot: 'mid-AB', verticalMode: 'lateral-edge', l }).ok).toBe(
        false,
      );
  });

  it('accepts thin exact bodies and distinguishes unsupported roots from invalid geometry', () => {
    const { at } = build('general-prism', { baseMode: 'sss', a: '1', b: '1', c: '1999/1000', h: '1/1000', foot: 'A' });
    expectSide(at, 'B', 'C', '1999/1000');
    const thin = build('general-tetrahedron', {
      baseMode: 'six-edges',
      a: '3',
      b: '4',
      c: '5',
      d: '1/1000',
      e: '√9000001/1000',
      f: '√16000001/1000',
    });
    expect(radEq(thin.at.get('D')!.z, parseExact('1/1000'))).toBe(true);
    const unsupported = sceneFromTemplate('general-prism', { baseMode: 'sss', a: '1', b: '2', c: '1+√2', h: '1', foot: 'A' });
    expect(unsupported.ok).toBe(false);
    if (!unsupported.ok) expect(unsupported.error).toContain('корень');
    const vertical = build('general-prism', {
      a: '4',
      b: '3',
      angle: '90',
      foot: 'A',
      verticalMode: 'lateral-edge',
      l: '1+√2+√3+√5+√7+√11',
    });
    expect(radEq(vertical.at.get('A1')!.z, parseExact('1+√2+√3+√5+√7+√11'))).toBe(true);
  });

  it('keeps six-edge data independent of inactive angles, heights and projection choices', () => {
    const params = { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '2', e: '√13', f: '2√5' };
    const template = getTemplate('general-tetrahedron')!;
    expect(activeParams(template, params).map((param) => param.key)).toEqual(['volumeUnknown', 'baseMode', 'a', 'b', 'c', 'd', 'e', 'f']);
    const { at } = build('general-tetrahedron', {
      ...params,
      angle: 'invalid',
      foot: 'invalid',
      h: 'invalid',
      l: 'invalid',
      verticalMode: 'invalid',
    });
    expect(vEq(at.get('D')!, exactPoint('0', '0', '2'))).toBe(true);
  });

  it('derives only exact listed angles and projection feet when changing from six edges', () => {
    const template = getTemplate('general-tetrahedron')!;
    const feet = template.params.find((parameter) => parameter.key === 'foot')!;
    if (feet.kind !== 'choice') throw new Error('A projection foot must be a choice');
    for (const [a, b, c] of [
      ['3', '4', '5'],
      ['2', '3', '4'],
    ])
      for (const { value: foot } of feet.options) {
        const original = build('general-tetrahedron', { baseMode: 'sss', a, b, c, h: '2', foot });
        const [A, B, C, D] = ['A', 'B', 'C', 'D'].map((name) => original.at.get(name)!);
        const params = { baseMode: 'six-edges', a, b, c, d: length(A, D), e: length(B, D), f: length(C, D) };
        const ctx = templateBuildContext(template, params);
        const projected = template.deriveChoice!('foot', ctx);
        expect(projected, foot).not.toBeNull();
        const rebuilt = build('general-tetrahedron', { baseMode: 'sss', a, b, c, h: '2', foot: projected! });
        expect(vEq(rebuilt.at.get('D')!, D), foot).toBe(true);
        expect(template.deriveChoice!('angle', ctx)).toBe(a === '3' ? '90' : null);
      }
    const ctx = templateBuildContext(template, { baseMode: 'six-edges', a: '3', b: '4', c: '5', d: '√6', e: '√21', f: '√30' });
    expect(template.deriveChoice!('foot', ctx)).toBeNull();
  });

  it('sweeps parallelogram diagonals through acute and obtuse bases and every projection foot', () => {
    for (const id of ['parallelepiped', 'parallelogram-pyramid']) {
      const template = getTemplate(id)!;
      const feet = template.params.find((parameter) => parameter.key === 'foot')!;
      if (feet.kind !== 'choice') throw new Error('A projection foot must be a choice');
      for (let a = 1; a <= 4; a += 1)
        for (let b = 1; b <= 4; b += 1)
          for (let diagonal = 1; diagonal < a + b; diagonal += 1) {
            if (diagonal <= Math.abs(a - b)) continue;
            for (const { value: foot } of feet.options) {
              const { at, scene, resolved } = build(id, {
                baseMode: 'diagonal',
                a: String(a),
                b: String(b),
                baseDiagonal: String(diagonal),
                h: '3/2',
                foot,
              });
              for (const [from, to, value] of [
                ['A', 'B', a],
                ['A', 'D', b],
                ['A', 'C', diagonal],
                ['B', 'C', b],
                ['C', 'D', a],
              ] as const)
                expectSide(at, from, to, String(value));
              expect(vEq(at.get('C')!, vAdd(at.get('B')!, at.get('D')!))).toBe(true);
              const top = at.get(id === 'parallelepiped' ? 'A1' : 'S')!;
              const expected =
                foot.length === 1
                  ? at.get(foot)!
                  : foot === 'center'
                    ? vMid(at.get('A')!, at.get('C')!)
                    : vMid(at.get(foot.slice(4, 5))!, at.get(foot.slice(5, 6))!);
              expect(vEq(v3(top.x, top.y, parseExact('0')), expected), `${id} ${a},${b},${diagonal} ${foot}`).toBe(true);
              expect(radEq(top.z, parseExact('3/2'))).toBe(true);
              expect(computeFigure(scene, resolved).analysis.status).toBe('valid');
            }
          }
    }
  });

  it('preserves diagonal geometry and inverse lateral heights at shared radical scales', () => {
    for (const id of ['parallelepiped', 'parallelogram-pyramid'])
      for (const scaleText of ['1/7', '√2', '1+√2+√3', '1+√2+√3+√5+√7+√11'])
        for (const diagonal of ['3', '5', '6']) {
          const template = getTemplate(id)!;
          const feet = template.params.find((parameter) => parameter.key === 'foot')!;
          if (feet.kind !== 'choice') throw new Error('A projection foot must be a choice');
          const scale = parseExact(scaleText);
          const scaled = (value: string) => radToPlain(radMul(scale, parseExact(value)));
          for (const { value: foot } of feet.options) {
            const params = { baseMode: 'diagonal', a: scaled('4'), b: scaled('3'), baseDiagonal: scaled(diagonal), h: scaled('2'), foot };
            const ordinary = build(id, { ...params, a: '4', b: '3', baseDiagonal: diagonal, h: '2' });
            const original = build(id, params);
            for (const [name, point] of ordinary.at) expect(vEq(original.at.get(name)!, vScale(point, scale))).toBe(true);
            const dimensions = resolveTemplateDimensions(id, params);
            const unscaled = resolveTemplateDimensions(id, { ...params, a: '4', b: '3', baseDiagonal: diagonal, h: '2' });
            for (const key of ['baseUnitX', 'baseUnitY', 'baseUnitB']) expect(radEq(dimensions[key], unscaled[key])).toBe(true);
            const lateral = template.deriveInput!('l', templateBuildContext(template, params));
            expect(lateral).not.toBeNull();
            const inverse = build(id, { ...params, verticalMode: 'lateral-edge', l: radToPlain(lateral!), h: 'inactive invalid input' });
            for (const [name, point] of original.at) expect(vEq(inverse.at.get(name)!, point)).toBe(true);
            expect(
              radEq(template.deriveInput!('h', templateBuildContext(template, inverse.scene.template!.params))!, parseExact(params.h)),
            ).toBe(true);
          }
        }
  });

  it('derives first-use diagonal and angle givens without changing the current parallelogram', () => {
    for (const id of ['parallelepiped', 'parallelogram-pyramid'])
      for (const angle of ['30', '45', '60', '90', '120', '135', '150']) {
        const params = { a: '2', b: '2', angle, h: '3', foot: 'center' };
        const original = build(id, params);
        const change = planTemplateParamChange(original.scene, id, params, 'baseMode', 'diagonal');
        if (angle === '45' || angle === '135') {
          expect(change.params.baseDiagonal).toBe('');
          expect(change.error).not.toBeNull();
          continue;
        }
        expect(change.error).toBeNull();
        const diagonal = build(id, change.params);
        for (const [name, point] of original.at) expect(vEq(diagonal.at.get(name)!, point)).toBe(true);
        const reverseDraft = { ...diagonal.scene.template!.params };
        const reverse = planTemplateParamChange(diagonal.scene, id, reverseDraft, 'baseMode', 'sas');
        expect(reverse.params.angle).toBe(angle);
        expect(reverse.error).toBeNull();
        const restored = build(id, reverse.params);
        for (const [name, point] of original.at) expect(vEq(restored.at.get(name)!, point)).toBe(true);
      }
    for (const id of ['parallelepiped', 'parallelogram-pyramid']) {
      const scale = parseExact('1+√2+√3+√5+√7+√11');
      const scaled = (value: string) => radToPlain(radMul(scale, parseExact(value)));
      const current = { a: scaled('4'), b: scaled('3'), angle: '60', h: scaled('2'), foot: 'mid-CD' };
      const built = build(id, current);
      const diagonal = planTemplateParamChange(built.scene, id, current, 'baseMode', 'diagonal');
      expect(diagonal.error).toBeNull();
      const target = build(id, diagonal.params);
      for (const [name, point] of built.at) expect(vEq(target.at.get(name)!, point)).toBe(true);
      const renamed = {
        ...target.scene,
        points: target.scene.points.map((point) => ({ ...point, name: point.name === 'A' ? 'X' : point.name === 'C' ? 'P' : point.name })),
      };
      const shown = presentTemplate(getTemplate(id)!, renamed);
      expect(shown.params.find((parameter) => parameter.key === 'baseDiagonal')!.label).toBe('XP');
      const selector = shown.params.find((parameter) => parameter.key === 'baseMode')!;
      if (selector.kind !== 'choice') throw new Error('The base definition must be a choice');
      expect(selector.options.find((option) => option.value === 'diagonal')!.label).toContain('XP');
      const params = { baseMode: 'diagonal', a: '4', b: '3', baseDiagonal: '3', h: '2', foot: 'center' };
      const original = build(id, params);
      const unmatched = planTemplateParamChange(original.scene, id, params, 'baseMode', 'sas');
      expect(unmatched.params.angle).toBe('');
      expect(unmatched.error).not.toBeNull();
      const remembered = planTemplateParamChange(original.scene, id, { ...params, angle: '120' }, 'baseMode', 'sas');
      expect(remembered.params.angle).toBe('120');
      expect(remembered.error).toBeNull();
    }
  });

  it('rejects diagonal boundaries and unsupported roots while accepting thin exact bases', () => {
    for (const id of ['parallelepiped', 'parallelogram-pyramid']) {
      for (const baseDiagonal of ['0', '-1', '1/2', '1', '7', '8'])
        expect(sceneFromTemplate(id, { baseMode: 'diagonal', a: '4', b: '3', baseDiagonal, h: '2', foot: 'A' }).ok).toBe(false);
      for (const baseDiagonal of ['1000001/1000000', '6999999/1000000']) {
        const { at } = build(id, { baseMode: 'diagonal', a: '4', b: '3', baseDiagonal, h: '1/1000', foot: 'A' });
        expectSide(at, 'A', 'C', baseDiagonal);
      }
      const unsupported = sceneFromTemplate(id, { baseMode: 'diagonal', a: '1', b: '1', baseDiagonal: '1+√2/2', h: '2', foot: 'A' });
      expect(unsupported.ok).toBe(false);
      if (!unsupported.ok) expect(unsupported.error).toContain('этот корень не выражается');
      const params = {
        baseMode: 'diagonal',
        a: '4',
        b: '3',
        baseDiagonal: '3',
        h: '2',
        foot: 'A',
        angle: 'inactive invalid angle',
        c: 'inactive invalid side',
      };
      const { scene } = build(id, params);
      expect(activeParams(getTemplate(id)!, params).map((parameter) => parameter.key)).toEqual([
        'volumeUnknown',
        'baseMode',
        'a',
        'b',
        'baseDiagonal',
        'verticalMode',
        'h',
        'foot',
      ]);
      expect(scene.template!.params.angle).toBeUndefined();
      expect(scene.template!.params.c).toBeUndefined();
    }
  });
});
