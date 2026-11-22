import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { radAdd, radFromInt, radSqrt, type Rad } from '../math/rad';
import { v3, v3int, type V3 } from '../math/vec3';
import { objectRelation, planeEquation, type RelationObject } from './relations';

const int = radFromInt;
const root = (n: number): Rad => radSqrt(int(n)) as Rad;
const point = (x: number, y: number, z: number): RelationObject => ({ kind: 'point', at: v3int(x, y, z) });
const line = (a: V3, b: V3): RelationObject => ({ kind: 'line', a, b });
const plane = (through: V3, normal: V3): RelationObject => ({ kind: 'plane', plane: { point: through, normal } });
const ORIGIN = v3int(0, 0, 0);

const valueOf = (rows: ReturnType<typeof objectRelation>, label: string): string | undefined =>
  rows.find((row) => row.label === label)?.value;

describe('how two objects stand', () => {
  it('measures the distance of two points exactly, with the root kept', () => {
    expect(valueOf(objectRelation(point(0, 0, 0), point(3, 4, 0), PLAIN_SCALE), 'Расстояние')).toBe('5');
    expect(valueOf(objectRelation(point(0, 0, 0), point(1, 1, 0), PLAIN_SCALE), 'Расстояние')).toMatch(/^√2/);
    expect(valueOf(objectRelation(point(0, 0, 0), point(1, 1, 0), unitScale('cm')), 'Расстояние')).toContain('см');
    expect(valueOf(objectRelation(point(0, 0, 0), point(2, 0, 0), SYMBOL_SCALE), 'Расстояние')).toContain('a');
  });

  it('answers nothing for two points of one place', () => {
    expect(valueOf(objectRelation(point(1, 2, 3), point(1, 2, 3), PLAIN_SCALE), 'Расстояние')).toBeUndefined();
  });

  it('tells a point on a line from a point off it and gives the distance only for the second', () => {
    const axis = line(ORIGIN, v3int(1, 0, 0));
    const on = objectRelation(point(5, 0, 0), axis, PLAIN_SCALE);
    expect(valueOf(on, 'Положение')).toBe('точка лежит на прямой');
    expect(valueOf(on, 'Расстояние')).toBeUndefined();
    const off = objectRelation(axis, point(5, 3, 4), PLAIN_SCALE);
    expect(valueOf(off, 'Положение')).toBe('точка не лежит на прямой');
    expect(valueOf(off, 'Расстояние')).toBe('5');
  });

  it('tells a point in a plane from a point off it, whatever the order of the pair', () => {
    const base = plane(ORIGIN, v3int(0, 0, 1));
    expect(valueOf(objectRelation(point(7, -2, 0), base, PLAIN_SCALE), 'Положение')).toBe('точка лежит в плоскости');
    for (const rows of [objectRelation(point(7, -2, 3), base, PLAIN_SCALE), objectRelation(base, point(7, -2, 3), PLAIN_SCALE)]) {
      expect(valueOf(rows, 'Положение')).toBe('точка не лежит в плоскости');
      expect(valueOf(rows, 'Расстояние')).toBe('3');
    }
  });

  it('classifies two lines: equal, parallel, meeting, perpendicular, skew', () => {
    const x = line(ORIGIN, v3int(1, 0, 0));
    expect(valueOf(objectRelation(x, line(v3int(2, 0, 0), v3int(5, 0, 0)), PLAIN_SCALE), 'Положение')).toBe('прямые совпадают');
    const parallel = objectRelation(x, line(v3int(0, 3, 4), v3int(1, 3, 4)), PLAIN_SCALE);
    expect(valueOf(parallel, 'Положение')).toBe('прямые параллельны');
    expect(valueOf(parallel, 'Расстояние')).toBe('5');
    const perpendicular = objectRelation(x, line(ORIGIN, v3int(0, 1, 0)), PLAIN_SCALE);
    expect(valueOf(perpendicular, 'Положение')).toBe('прямые пересекаются и перпендикулярны');
    expect(valueOf(perpendicular, 'Угол')).toBe('90°');
    const meeting = objectRelation(x, line(ORIGIN, v3int(1, 1, 0)), PLAIN_SCALE);
    expect(valueOf(meeting, 'Положение')).toBe('прямые пересекаются');
    expect(valueOf(meeting, 'Угол')).toBe('45°');
    const skew = objectRelation(x, line(v3int(0, 0, 2), v3int(0, 1, 2)), PLAIN_SCALE);
    expect(valueOf(skew, 'Положение')).toBe('прямые скрещиваются и перпендикулярны');
    expect(valueOf(skew, 'Расстояние')).toBe('2');
  });

  it('gives the table angles exactly over a sweep of directions and the rest as a marked decimal', () => {
    const x = line(ORIGIN, v3int(1, 0, 0));
    const at = (direction: V3) => valueOf(objectRelation(x, line(ORIGIN, direction), PLAIN_SCALE), 'Угол');
    // (1; t; 0) makes the angle arctan t with the axis: the tangents of the table angles.
    expect(at(v3(int(1), root(3), int(0)))).toBe('60°');
    expect(at(v3(root(3), int(1), int(0)))).toBe('30°');
    expect(at(v3int(1, 1, 0))).toBe('45°');
    expect(at(v3int(-1, 1, 0))).toBe('45°');
    for (const t of [2, 3, 5, 7]) {
      const text = at(v3int(1, t, 0)) as string;
      expect(text, `t = ${t}`).toContain('≈');
      expect(text, `t = ${t}`).toMatch(/^(arccos|arcsin|arctg)\(/);
    }
  });

  it('marks an angle that no exact form carries as an approximation from its first symbol', () => {
    // |d₂|² = 1 + (1 + √2)² = 4 + 2√2: its root is not in the exact field.
    const odd = v3(int(1), radAdd(int(1), root(2)), int(0));
    const text = valueOf(objectRelation(line(ORIGIN, v3int(1, 0, 0)), line(ORIGIN, odd), PLAIN_SCALE), 'Угол') as string;
    expect(text.startsWith('≈')).toBe(true);
    expect(text).toMatch(/°/);
  });

  it('classifies a line and a plane: in it, parallel, perpendicular, meeting at the angle', () => {
    const floor = plane(ORIGIN, v3int(0, 0, 1));
    expect(valueOf(objectRelation(line(ORIGIN, v3int(1, 0, 0)), floor, PLAIN_SCALE), 'Положение')).toBe('прямая лежит в плоскости');
    const parallel = objectRelation(floor, line(v3int(0, 0, 4), v3int(1, 0, 4)), PLAIN_SCALE);
    expect(valueOf(parallel, 'Положение')).toBe('прямая параллельна плоскости');
    expect(valueOf(parallel, 'Расстояние')).toBe('4');
    const upright = objectRelation(line(ORIGIN, v3int(0, 0, 3)), floor, PLAIN_SCALE);
    expect(valueOf(upright, 'Положение')).toBe('прямая перпендикулярна плоскости');
    expect(valueOf(upright, 'Угол')).toBe('90°');
    const slanted = objectRelation(line(ORIGIN, v3int(1, 0, 1)), floor, PLAIN_SCALE);
    expect(valueOf(slanted, 'Положение')).toBe('прямая пересекает плоскость');
    expect(valueOf(slanted, 'Угол')).toBe('45°');
  });

  it('classifies two planes over a sweep of normals: equal, parallel at a distance, perpendicular, at the angle', () => {
    const floor = plane(ORIGIN, v3int(0, 0, 1));
    expect(valueOf(objectRelation(floor, plane(v3int(5, 5, 0), v3int(0, 0, 1)), PLAIN_SCALE), 'Положение')).toBe('плоскости совпадают');
    for (const height of [1, 2, 3, 7]) {
      for (const scaleBy of [1, 2, -3]) {
        const rows = objectRelation(floor, plane(v3int(0, 0, height), v3int(0, 0, scaleBy)), PLAIN_SCALE);
        expect(valueOf(rows, 'Положение')).toBe('плоскости параллельны');
        expect(valueOf(rows, 'Расстояние')).toBe(String(height));
      }
    }
    expect(valueOf(objectRelation(floor, plane(ORIGIN, v3int(1, 0, 0)), PLAIN_SCALE), 'Угол')).toBe('90°');
    expect(valueOf(objectRelation(floor, plane(ORIGIN, v3int(0, 1, 1)), PLAIN_SCALE), 'Угол')).toBe('45°');
    expect(valueOf(objectRelation(floor, plane(ORIGIN, v3int(0, 1, 2)), PLAIN_SCALE), 'Угол')).toContain('≈');
  });

  it('is symmetric in the order of a pair for the positions it names', () => {
    const objects: RelationObject[] = [
      point(1, 2, 3),
      line(ORIGIN, v3int(1, 1, 0)),
      plane(v3int(0, 0, 1), v3int(1, 0, 1)),
      plane(ORIGIN, v3int(0, 1, 0)),
      line(v3int(0, 0, 5), v3int(0, 1, 5)),
    ];
    for (const first of objects) {
      for (const second of objects) {
        expect(objectRelation(first, second, PLAIN_SCALE)).toEqual(objectRelation(second, first, PLAIN_SCALE));
      }
    }
  });
});

describe('the equation of a plane', () => {
  const equation = (through: V3, normal: V3) => planeEquation({ point: through, normal }, PLAIN_SCALE).value;

  it('is written in the smallest whole coefficients, the first one positive', () => {
    expect(equation(ORIGIN, v3int(0, 0, 1))).toBe('z = 0');
    expect(equation(v3int(0, 0, 3), v3int(0, 0, 2))).toBe('z − 3 = 0');
    expect(equation(v3int(1, 0, 0), v3int(2, 4, 6))).toBe('x + 2y + 3z − 1 = 0');
    expect(equation(ORIGIN, v3int(-1, 1, 0))).toBe('x − y = 0');
  });

  it('writes the capital letters of the normalized coordinates in the common scale', () => {
    expect(planeEquation({ point: v3int(0, 0, 3), normal: v3int(0, 0, 1) }, SYMBOL_SCALE).value).toBe('Z − 3 = 0');
    const authored = { point: v3int(1, 1, 1), normal: v3int(1, 1, 1) };
    expect(planeEquation(authored, SYMBOL_SCALE, 'constant').value).toBe('X + Y + Z = 3');
    expect(planeEquation(authored, unitScale('cm'), 'constant').value).toBe('x + y + z = 3');
  });

  it('keeps a root in a coefficient that is not a whole number', () => {
    const text = equation(ORIGIN, v3(root(2), int(1), int(0)));
    expect(text).toContain('√2');
  });
});
