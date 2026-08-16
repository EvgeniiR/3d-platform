import { describe, expect, it } from 'vitest';
import { circleFrame, circlePath, ellipseFromConjugate, pathSpans, projectedCircle } from './circle';
import { dot, sub, type Pt2, type Vec } from './vec';

describe('circles on the drawings', () => {
  it('builds a closed ring in the plane of its face', () => {
    const path = circlePath([1, 2, 3], [0, 0, 2], 5, 32);
    expect(path).toHaveLength(32);
    for (const point of path) {
      expect(point[2]).toBeCloseTo(3, 12);
      expect(Math.hypot(point[0] - 1, point[1] - 2)).toBeCloseTo(5, 12);
    }
    // Замыкание: последнее звено возвращается в первую точку.
    const spans = pathSpans(path);
    expect(spans).toHaveLength(32);
    expect(spans[31][1]).toEqual(path[0]);
  });

  it('keeps the frame orthonormal for a slanted plane', () => {
    const frame = circleFrame([1, 2, -2]);
    expect(frame).not.toBeNull();
    if (!frame) return;
    expect(dot(frame.u, frame.w)).toBeCloseTo(0, 12);
    expect(dot(frame.u, frame.u)).toBeCloseTo(1, 12);
    expect(dot(frame.w, frame.w)).toBeCloseTo(1, 12);
  });

  it('projects a circle seen face-on as a circle', () => {
    // Взгляд вдоль оси z: плоскость z = 0 ложится на чертёж один к одному.
    const flatten = (at: Vec): Pt2 => [at[0], at[1]];
    const ellipse = projectedCircle([0, 0, 0], [0, 0, 1], 3, flatten);
    expect(ellipse).not.toBeNull();
    if (!ellipse) return;
    expect(ellipse.rx).toBeCloseTo(3, 12);
    expect(ellipse.ry).toBeCloseTo(3, 12);
  });

  it('projects a circle seen edge-on as a flattened ellipse', () => {
    // Та же плоскость, но чертёж смотрит вдоль неё: круг вырождается в отрезок 2r.
    const flatten = (at: Vec): Pt2 => [at[0], at[2]];
    const ellipse = projectedCircle([0, 0, 0], [0, 0, 1], 3, flatten);
    expect(ellipse).not.toBeNull();
    if (!ellipse) return;
    expect(ellipse.rx).toBeCloseTo(3, 12);
    expect(ellipse.ry).toBeCloseTo(0, 12);
  });

  it('finds the axes of a circle tilted 60° to the drawing', () => {
    // Плоскость наклонена так, что вдоль одного направления масштаб сохраняется,
    // а поперёк сжимается в cos 60° = 1/2.
    const normal: Vec = [0, Math.sin(Math.PI / 3), Math.cos(Math.PI / 3)];
    const flatten = (at: Vec): Pt2 => [at[0], at[1]];
    const ellipse = projectedCircle([0, 0, 0], normal, 4, flatten);
    expect(ellipse).not.toBeNull();
    if (!ellipse) return;
    expect(ellipse.rx).toBeCloseTo(4, 10);
    expect(ellipse.ry).toBeCloseTo(2, 10);
  });

  it('recovers the axes from a pair of conjugate diameters that are not axes', () => {
    // f₁ и f₂ сопряжены, но не перпендикулярны: Rytz обязан вернуть настоящие оси.
    const ellipse = ellipseFromConjugate([0, 0], [4, 0], [3, 2]);
    expect(ellipse).not.toBeNull();
    if (!ellipse) return;
    // Площадь эллипса равна π·|f₁ × f₂| — величина, которую поворот осей не меняет.
    expect(ellipse.rx * ellipse.ry).toBeCloseTo(Math.abs(4 * 2 - 0 * 3), 10);
    expect(ellipse.rx).toBeGreaterThanOrEqual(ellipse.ry);

    // И обе исходные точки лежат на найденном эллипсе.
    for (const point of [[4, 0], [3, 2]] as Pt2[]) {
      const local = sub([point[0], point[1], 0], [0, 0, 0]);
      const cos = Math.cos(-ellipse.angle);
      const sin = Math.sin(-ellipse.angle);
      const x = local[0] * cos - local[1] * sin;
      const y = local[0] * sin + local[1] * cos;
      expect((x / ellipse.rx) ** 2 + (y / ellipse.ry) ** 2).toBeCloseTo(1, 10);
    }
  });

  it('has nothing to draw for a degenerate circle', () => {
    expect(circlePath([0, 0, 0], [0, 0, 0], 5)).toEqual([]);
    expect(circlePath([0, 0, 0], [0, 0, 1], 0)).toEqual([]);
    expect(projectedCircle([0, 0, 0], [0, 0, 1], 0, (at) => [at[0], at[1]])).toBeNull();
  });
});
