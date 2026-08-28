import { describe, expect, it } from 'vitest';
import { axisSpan, quantizeAxis, resolveFigureBox, type AxisFrame, type Box3Like } from './axes';

/**
 * Длина осей проверяется перебором фигур, а не одним кубом на глаз.
 *
 * Дефект, который здесь закрыт, нашёлся руками: у куба подписи x и z стояли за краем
 * холста, а у шара радиуса 3 оси шли от −1 до +5 — отрицательные половины обрывались
 * внутри тела. Оба свойства — «выходит за фигуру» и «остаётся в кадре» — тянут в разные
 * стороны, и удачно выбранный пример показывает только одно из них.
 */

/** Фигура, вписанная в коробку: так её видит сцена после «вписать». */
function frameOf(min: [number, number, number], max: [number, number, number], unit = 1): AxisFrame {
  const centre: [number, number, number] = [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ];
  const radius = Math.max(
    Math.hypot(max[0] - centre[0], max[1] - centre[1], max[2] - centre[2]),
    1,
  );
  return { min, max, centre, radius, unit };
}

/** Фигуры разной формы и положения, включая те, что дали дефект. */
const figures: { name: string; frame: AxisFrame }[] = [
  { name: 'куб из начала координат', frame: frameOf([0, 0, 0], [4, 4, 4]) },
  { name: 'куб с ребром 12', frame: frameOf([0, 0, 0], [12, 12, 12]) },
  { name: 'плоская коробка', frame: frameOf([0, 0, 0], [8, 8, 1]) },
  { name: 'шар вокруг начала координат', frame: frameOf([-3, -3, -3], [3, 3, 3]) },
  { name: 'шар, сдвинутый от начала', frame: frameOf([-1, -1, 2], [5, 5, 8]) },
  { name: 'фигура в отрицательной четверти', frame: frameOf([-6, -6, -6], [0, 0, 0]) },
  { name: 'вытянутый цилиндр', frame: frameOf([-2, -2, 0], [2, 2, 20]) },
  { name: 'мелкая фигура', frame: frameOf([0, 0, 0], [0.5, 0.5, 0.5]) },
  // Пустая сцена — обычное состояние «Наброска» и результат «Пустой сцены» в шаблонах,
  // не край случая. Коробка идёт из `resolveFigureBox(null)`, симметрична вокруг начала
  // координат.
  { name: 'пустая сцена', frame: frameOf(resolveFigureBox(null).min, resolveFigureBox(null).max) },
];

describe('длина осей координат', () => {
  it('ось выходит за фигуру, пока это позволяет кадр', () => {
    for (const { name, frame } of figures) {
      for (const axis of [0, 1, 2] as const) {
        const { forward, backward } = axisSpan(frame, axis);
        const limit = Math.max(frame.radius, 1) * 1.25;
        // Либо ось дотянулась за край фигуры, либо упёрлась в границу кадра «вписать».
        const outward = Math.max(frame.max[axis], 0);
        const inward = -Math.min(frame.min[axis], 0);
        expect(forward >= outward || forward >= limit - frame.unit, `${name}, вперёд по оси ${axis}`).toBe(true);
        expect(backward >= inward || backward >= limit - frame.unit, `${name}, назад по оси ${axis}`).toBe(true);
      }
    }
  });

  it('конец оси остаётся в кадре «вписать»', () => {
    for (const { name, frame } of figures) {
      for (const axis of [0, 1, 2] as const) {
        const { forward, backward } = axisSpan(frame, axis);
        const limit = Math.max(frame.radius, 1) * 1.25 + frame.unit * 0.25;
        for (const [end, side] of [[forward, 'вперёд'], [-backward, 'назад']] as const) {
          const at = [0, 0, 0];
          at[axis] = end;
          const distance = Math.hypot(
            at[0] - frame.centre[0],
            at[1] - frame.centre[1],
            at[2] - frame.centre[2],
          );
          expect(distance, `${name}, ${side} по оси ${axis} — конец за кадром`).toBeLessThanOrEqual(limit);
        }
      }
    }
  });

  it('обе половины оси видны: система координат, а не две палки из угла', () => {
    for (const { name, frame } of figures) {
      for (const axis of [0, 1, 2] as const) {
        const { forward, backward } = axisSpan(frame, axis);
        expect(forward, `${name}: положительная половина оси ${axis}`).toBeGreaterThan(0);
        expect(backward, `${name}: отрицательная половина оси ${axis}`).toBeGreaterThan(0);
      }
    }
  });

  it('длина не убывает при росте фигуры и огрублена до четверти', () => {
    let previous = 0;
    for (const size of [1, 2, 4, 8, 16]) {
      const { forward } = axisSpan(frameOf([0, 0, 0], [size, size, size]), 0);
      expect(forward, `фигура ${size}`).toBeGreaterThanOrEqual(previous);
      // Огрубление держит перестройку сетки редкой: без него оси пересобираются на
      // каждом кадре переноса точки, потому что коробка фигуры дышит непрерывно.
      expect(Math.round(forward * 4)).toBeCloseTo(forward * 4, 10);
      previous = forward;
    }
    expect(quantizeAxis(0.01)).toBe(0.25);
    expect(quantizeAxis(3.3)).toBe(3.25);
  });
});

/**
 * `resolveFigureBox` — единственное место, где решается, что видит камера и оси, когда у
 * фигуры нет своей коробки. Раньше у камеры и у осей было по своему запасному варианту:
 * несимметричная коробка (0,0,0)–(4,4,4) для камеры — её центр (2,2,2), а не начало
 * координат, и орбита вращалась вокруг него, — и коробка без запасного варианта вовсе
 * для осей, схлопывавшаяся в точку после `expandByPoint(0,0,0)` и дававшая оси длиной в
 * одну клетку. Перебор проверяет оба свойства сразу для любой коробки, не только для
 * пустой сцены.
 */
describe('коробка фигуры для камеры и осей', () => {
  const boxes: { name: string; gathered: Box3Like | null }[] = [
    { name: 'пустая сцена (нет ни точек, ни тел)', gathered: null },
    { name: 'куб из начала координат', gathered: { min: [0, 0, 0], max: [4, 4, 4] } },
    { name: 'фигура целиком в первом октанте', gathered: { min: [1, 1, 1], max: [5, 5, 5] } },
    { name: 'фигура в отрицательной четверти', gathered: { min: [-6, -6, -6], max: [0, 0, 0] } },
    { name: 'фигура уже содержит начало координат', gathered: { min: [-3, -2, -1], max: [3, 2, 5] } },
    { name: 'шар вокруг начала координат', gathered: { min: [-3, -3, -3], max: [3, 3, 3] } },
    { name: 'вырожденная в точку фигура не в начале координат', gathered: { min: [2, 2, 2], max: [2, 2, 2] } },
  ];

  it('коробка всегда содержит начало координат', () => {
    for (const { name, gathered } of boxes) {
      const box = resolveFigureBox(gathered);
      for (const axis of [0, 1, 2] as const) {
        expect(box.min[axis], `${name}, ось ${axis}: минимум`).toBeLessThanOrEqual(0);
        expect(box.max[axis], `${name}, ось ${axis}: максимум`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('пустая сцена даёт коробку, симметричную вокруг начала координат', () => {
    const box = resolveFigureBox(null);
    for (const axis of [0, 1, 2] as const) {
      expect(box.min[axis], `ось ${axis}`).toBe(-box.max[axis]);
      expect(box.max[axis], `ось ${axis}`).toBeGreaterThan(0);
    }
  });

  it('фигура с геометрией не переносится и не масштабируется — только включает начало координат', () => {
    for (const { name, gathered } of boxes) {
      if (!gathered) continue;
      const box = resolveFigureBox(gathered);
      for (const axis of [0, 1, 2] as const) {
        expect(box.min[axis], `${name}, ось ${axis}: минимум`).toBe(Math.min(gathered.min[axis], 0));
        expect(box.max[axis], `${name}, ось ${axis}: максимум`).toBe(Math.max(gathered.max[axis], 0));
      }
    }
  });
});
