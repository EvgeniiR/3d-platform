import { describe, expect, it } from 'vitest';
import { cosDeg, parseExact, sinDeg } from '../math/parse';
import { rat } from '../math/rational';
import { RAD_ZERO, radEq, radMul, radMulRat } from '../math/rad';
import { type V3, v3, vCentroid, vCross, vDot, vEq, vLenSq, vMid, vSub } from '../math/vec3';
import { computeFigure } from './figure';
import { measuresOfPolyhedron } from './polyhedronMeasures';
import { resolveScene } from './resolveScene';
import { positiveLengthError } from './templateGeometry';
import { rebuildFromTemplate, sceneFromTemplate } from './sceneTemplate';
import type { Scene } from './types';
import {
  activeParams,
  choiceLabel,
  defaultParams,
  getTemplate,
  isRoundTemplate,
  lowerFirstWord,
  statedClause,
  statedParams,
  statedPrefix,
  TEMPLATES,
  type ChoiceParamDef,
} from './templates';

describe('stated parameter words', () => {
  it('lowercases only a leading Russian word', () => {
    expect(lowerFirstWord('Длина ребра')).toBe('длина ребра');
    expect(lowerFirstWord('Вершина A₁ проектируется в')).toBe('вершина A₁ проектируется в');
    expect(lowerFirstWord('Высота')).toBe('высота');
    for (const label of ['AB', 'AA₁', '∠BAD', 'a', '']) expect(lowerFirstWord(label), label).toBe(label);
  });

  it('labels a choice by its option and falls back to the stored value', () => {
    const param: ChoiceParamDef = {
      key: 'k',
      label: 'K',
      kind: 'choice',
      default: 'x',
      options: [{ value: 'x', label: 'икс' }],
    };
    expect(choiceLabel(param, 'x')).toBe('икс');
    expect(choiceLabel(param, 'other')).toBe('other');
  });

  it('states every length and only the choices that are givens', () => {
    for (const template of TEMPLATES) {
      const stated = statedParams(template);
      for (const param of activeParams(template)) {
        const isStated = param.kind === 'expr' || param.given !== undefined;
        expect(stated.includes(param), `${template.id}.${param.key}`).toBe(isStated);
      }
    }
    const length = TEMPLATES.find((t) => t.id === 'cube')!.params.find((param) => param.key === 'a')!;
    expect(statedPrefix(length)).toBe('длина ребра = ');
    const foot = getTemplate('general-tetrahedron')!.params.find((param) => param.key === 'foot') as ChoiceParamDef;
    expect(statedPrefix(foot)).toBe('');
    expect(statedClause(foot, 'A')).toBe('ребро DA перпендикулярно плоскости ABC');
    expect(statedClause(foot, 'mid-AB')).toBe('вершина D проектируется в середину AB');
  });
});

// ---- the five general bodies, swept over their whole parameter space ----

const LENGTHS: [string, string, string][] = [
  ['4', '3', '5'],
  ['1/2', '7/3', '√2'],
];
const GENERAL_IDS = ['parallelepiped', 'general-prism', 'parallelogram-pyramid', 'general-triangular-pyramid', 'general-tetrahedron'];
const SHAPE: Record<string, { vertices: number; faces: number; prism: boolean; parallelogram: boolean }> = {
  parallelepiped: { vertices: 8, faces: 6, prism: true, parallelogram: true },
  'general-prism': { vertices: 6, faces: 5, prism: true, parallelogram: false },
  'parallelogram-pyramid': { vertices: 5, faces: 5, prism: false, parallelogram: true },
  'general-triangular-pyramid': { vertices: 4, faces: 4, prism: false, parallelogram: false },
  'general-tetrahedron': { vertices: 4, faces: 4, prism: false, parallelogram: false },
};

function positions(scene: Scene): Map<string, V3> {
  return new Map(resolveScene(scene).valid.map((point) => [point.name, point.position]));
}

function cellsOf(id: string) {
  const template = getTemplate(id)!;
  const angles = (template.params.find((p) => p.key === 'angle') as ChoiceParamDef).options.map((o) => o.value);
  const feet = (template.params.find((p) => p.key === 'foot') as ChoiceParamDef).options.map((o) => o.value);
  const cells: { where: string; params: Record<string, string>; angle: number; foot: string }[] = [];
  for (const [a, b, h] of LENGTHS) {
    for (const angle of angles) {
      for (const foot of feet) {
        cells.push({ where: `${id}(${a},${b},${angle},${h},${foot})`, params: { a, b, angle, h, foot }, angle: Number(angle), foot });
      }
    }
  }
  return cells;
}

describe('general bodies', () => {
  it('offer the seven angles and the projection points of their base kind', () => {
    for (const id of GENERAL_IDS) {
      const template = getTemplate(id)!;
      expect(statedParams(template).map((p) => p.key)).toEqual(['a', 'b', 'angle', 'h', 'foot']);
      const angle = template.params.find((param) => param.key === 'angle') as ChoiceParamDef;
      expect(angle.options.map((o) => o.value)).toEqual(['30', '45', '60', '90', '120', '135', '150']);
      expect(angle.given).toBe('equals');
      const foot = template.params.find((param) => param.key === 'foot') as ChoiceParamDef;
      expect(foot.given).toBe('phrase');
      expect(foot.options.map((o) => o.value)).toEqual(
        SHAPE[id].parallelogram
          ? ['A', 'B', 'C', 'D', 'mid-AB', 'mid-AD', 'mid-BC', 'mid-CD', 'center']
          : ['A', 'B', 'C', 'mid-AB', 'mid-AC', 'mid-BC', 'centroid', 'circumcenter', 'incenter', 'orthocenter'],
      );
    }
  });

  it('sweep: every angle, projection point and length builds the exact figure its data state', () => {
    for (const id of GENERAL_IDS) {
      const shape = SHAPE[id];
      for (const cell of cellsOf(id)) {
        const built = sceneFromTemplate(id, cell.params);
        if (!built.ok && cell.foot === 'incenter') {
          // The incenter needs BC itself; an unsupported nested root is refused.
          expect(built.error).toContain('этот корень не выражается');
          continue;
        }
        if (!built.ok) throw new Error(`${cell.where}: ${built.error}`);
        const figure = computeFigure(built.scene, resolveScene(built.scene));
        expect(figure.analysis.status, cell.where).toBe('valid');
        expect(figure.faces.length, cell.where).toBe(shape.faces);
        const at = positions(built.scene);
        expect(at.size, cell.where).toBe(shape.vertices);
        const [a, b, h] = [cell.params.a, cell.params.b, cell.params.h].map((v) => parseExact(v));
        const A = at.get('A')!,
          B = at.get('B')!;
        const D = at.get(shape.parallelogram ? 'D' : 'C')!;
        const ab = vSub(B, A),
          ad = vSub(D, A);
        expect(radEq(vLenSq(ab), radMul(a, a)), `${cell.where} |AB|`).toBe(true);
        expect(radEq(vLenSq(ad), radMul(b, b)), `${cell.where} |AD|`).toBe(true);
        const cosine = cosDeg(rat(BigInt(cell.angle)));
        expect(radEq(vDot(ab, ad), radMul(radMul(a, b), cosine)), `${cell.where} AB·AD`).toBe(true);
        if (shape.parallelogram) {
          expect(vEq(vSub(at.get('C')!, B), ad), `${cell.where} parallelogram`).toBe(true);
        }

        const n = shape.prism ? shape.vertices / 2 : shape.vertices - 1;
        const names = [...at.keys()];
        // Vertex order is load-bearing: the base ring first, then the top ring or the apex.
        const ring = names.slice(0, n).map((name) => at.get(name)!);
        let foot: V3;
        if (shape.prism) {
          const shift = vSub(at.get(names[n])!, ring[0]);
          expect(radEq(shift.z, h), `${cell.where} shift.z`).toBe(true);
          for (let i = 0; i < n; i += 1) {
            expect(vEq(vSub(at.get(names[n + i])!, ring[i]), shift), `${cell.where} top ${i}`).toBe(true);
          }
          foot = v3(shift.x, shift.y, RAD_ZERO);
        } else {
          const apex = at.get(names[n])!;
          foot = v3(apex.x, apex.y, RAD_ZERO);
          expect(radEq(apex.z, h), `${cell.where} apex height`).toBe(true);
        }
        // The foot is the point the code names; A is the origin.
        const expected: V3 | undefined = {
          A: ring[0],
          B: ring[1],
          C: ring[2],
          D: ring[3],
          'mid-BC': vMid(ring[1], ring[2]),
          ...(shape.parallelogram ? { 'mid-CD': vMid(ring[2], ring[3]) } : {}),
          'mid-AB': vMid(ring[0], ring[1]),
          'mid-AD': vMid(ring[0], ring[n - 1]),
          'mid-AC': vMid(ring[0], ring[n - 1]),
          center: vMid(ring[0], ring[2]),
          centroid: vCentroid(ring),
        }[cell.foot];
        if (expected) expect(vEq(foot, expected), `${cell.where} foot`).toBe(true);
        else if (cell.foot === 'orthocenter') {
          expect(radEq(vDot(vSub(foot, ring[0]), vSub(ring[2], ring[1])), RAD_ZERO), cell.where).toBe(true);
          expect(radEq(vDot(vSub(foot, ring[1]), vSub(ring[2], ring[0])), RAD_ZERO), cell.where).toBe(true);
        } else if (cell.foot === 'incenter') {
          const distances = ring.map((point, index) => {
            const side = vSub(ring[(index + 1) % ring.length], point);
            return { numerator: vLenSq(vCross(vSub(foot, point), side)), denominator: vLenSq(side) };
          });
          for (const distance of distances.slice(1))
            expect(
              radEq(radMul(distance.numerator, distances[0].denominator), radMul(distances[0].numerator, distance.denominator)),
              cell.where,
            ).toBe(true);
        } else {
          const [pa, pb, pc] = ring;
          expect(radEq(vLenSq(vSub(foot, pa)), vLenSq(vSub(foot, pb))), `${cell.where} |HA|=|HB|`).toBe(true);
          expect(radEq(vLenSq(vSub(foot, pa)), vLenSq(vSub(foot, pc))), `${cell.where} |HA|=|HC|`).toBe(true);
        }

        const measures = measuresOfPolyhedron(figure.faces.map((face) => face.positions));
        const baseArea = radMul(radMul(a, b), sinDeg(rat(BigInt(cell.angle))));
        const area = shape.parallelogram ? baseArea : radMulRat(baseArea, rat(1n, 2n));
        const volume = shape.prism ? radMul(area, h) : radMulRat(radMul(area, h), rat(1n, 3n));
        expect(radEq(measures!.volume, volume), `${cell.where} volume`).toBe(true);
      }
    }
  });

  it('keeps identity and dependent points while angle and projection change, not across bodies', () => {
    const built = sceneFromTemplate('parallelepiped', defaultParams(getTemplate('parallelepiped')!));
    if (!built.ok) throw new Error(built.error);
    const ids = built.scene.points.map((p) => p.id);
    const withMid: Scene = {
      ...built.scene,
      points: [...built.scene.points, { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: ids[0], b: ids[1] } }],
    };
    let scene = withMid;
    let params = defaultParams(getTemplate('parallelepiped')!);
    for (const patch of [{ angle: '90' }, { foot: 'center' }, { angle: '135', foot: 'A' }] as Record<string, string>[]) {
      params = { ...params, ...patch };
      const rebuilt = rebuildFromTemplate(scene, 'parallelepiped', params, { keepWork: true });
      if (!rebuilt.ok) throw new Error(rebuilt.error);
      expect(rebuilt.rebuilt.keptIdentity).toBe(true);
      scene = rebuilt.rebuilt.scene;
      expect(scene.points.find((p) => p.name === 'K')).toBeDefined();
    }
    const triangle = sceneFromTemplate('general-triangular-pyramid', defaultParams(getTemplate('general-triangular-pyramid')!));
    if (!triangle.ok) throw new Error(triangle.error);
    const other = rebuildFromTemplate(triangle.scene, 'parallelogram-pyramid', defaultParams(getTemplate('parallelogram-pyramid')!), {
      keepWork: true,
    });
    if (!other.ok) throw new Error(other.error);
    expect(other.rebuilt.keptIdentity).toBe(false);
  });
});

describe('typed dimensions', () => {
  it('names the reason a typed length is not a positive exact number', () => {
    expect(positiveLengthError('5/2', 'a')).toBeNull();
    expect(positiveLengthError('sqrt(3)', 'a')).toBeNull();
    expect(positiveLengthError('0', 'a')).toContain('a');
    expect(positiveLengthError('-2', 'a')).toContain('a');
    expect(positiveLengthError('1 +', 'a')).not.toBeNull();
  });

  it('knows which templates build a round body', () => {
    expect(TEMPLATES.filter((template) => isRoundTemplate(template.id)).map((template) => template.id)).toEqual([
      'cylinder',
      'cone',
      'frustum-cone',
      'sphere',
    ]);
    expect(isRoundTemplate('missing')).toBe(false);
  });
});

describe('the figureless entries', () => {
  it('lists the coordinate system right after the empty scene, in a group of its own', () => {
    const ids = TEMPLATES.map((template) => template.id);
    expect(ids.indexOf('coordinate-system')).toBe(ids.indexOf('empty') + 1);
    expect(getTemplate('coordinate-system')?.group).not.toBe(getTemplate('empty')?.group);
  });

  it.each(['empty', 'coordinate-system'])('builds no point and no body for %s and says it has no figure', (id) => {
    const template = getTemplate(id)!;
    expect(template.figureless).toBe(true);
    const built = sceneFromTemplate(id, {});
    if (!built.ok) throw new Error(built.error);
    expect(built.scene.points).toEqual([]);
    expect(built.scene.bodies).toEqual([]);
    expect(built.scene.template?.id).toBe(id);
  });

  it('opens the coordinate system with the axes, the grid, the coordinates and the labels, and with the first step of the lesson', () => {
    const template = getTemplate('coordinate-system')!;
    expect(template.openingFlags).toEqual({ axes: true, grid: true, coords: true, labels: true, axisNumbers: true });
    expect(template.firstStep).toBe('coordinate-point');
    expect(getTemplate('empty')?.firstStep).toBeUndefined();
  });

  it('opens the empty scene with the axes and the grid, without the lesson coordinates', () => {
    expect(getTemplate('empty')?.openingFlags).toEqual({ axes: true, grid: true, axisNumbers: true });
  });

  it('is the only figureless entry, so no polyhedron template claims to be one', () => {
    expect(TEMPLATES.filter((template) => template.figureless).map((template) => template.id)).toEqual(['empty', 'coordinate-system']);
  });
});
