import { describe, expect, it } from 'vitest';
import {
  acceptsDelta,
  continuityBudget,
  DRAG_RADIUS_CAP,
  DRAG_SCALE_SLACK,
  refitDecision,
  worldPerPixelAt,
  worldPerPixelParallel,
} from './dragGuard';

/** Обычный снос: точка захвата близко к камере, сцена размером с куб со стороной 4. */
const limits = { worldPerPixel: 0.05, sceneRadius: 5 };

describe('непрерывность переноса', () => {
  it('обычный снос проходит все кадры подряд', () => {
    for (let frame = 0; frame < 50; frame += 1) {
      expect(acceptsDelta(0.3, 6, limits)).toBe(true);
    }
  });

  it('кадр из аудита отвергается', () => {
    // 11 px указателя дали 3678 → 5931 по x при переносе, где мировой масштаб — сотые.
    expect(acceptsDelta(2253, 11, limits)).toBe(false);
  });

  it('нулевое экранное смещение всё же разрешает движение', () => {
    // pointermove приходит и с нулевым смещением: без пола перенос стоял бы колом.
    expect(continuityBudget(0, limits)).toBeCloseTo(limits.worldPerPixel * DRAG_SCALE_SLACK, 12);
    expect(acceptsDelta(limits.worldPerPixel * DRAG_SCALE_SLACK, 0, limits)).toBe(true);
  });

  it('граница бюджета включительная', () => {
    const budget = continuityBudget(6, limits);
    expect(acceptsDelta(budget, 6, limits)).toBe(true);
    expect(acceptsDelta(budget * (1 + 1e-12), 6, limits)).toBe(false);
  });

  it('на быстром жесте бюджет упирается в радиус сцены, а не растёт линейно', () => {
    expect(continuityBudget(10000, limits)).toBe(limits.sceneRadius * DRAG_RADIUS_CAP);
  });

  it('нечисловое смещение отвергается без исключения', () => {
    expect(acceptsDelta(Number.NaN, 6, limits)).toBe(false);
    expect(acceptsDelta(Number.POSITIVE_INFINITY, 6, limits)).toBe(false);
    expect(acceptsDelta(1, Number.NaN, limits)).toBe(false);
  });
});

describe('подбор кадра камеры', () => {
  const steady = { requested: false, sceneRadius: 5, fittedRadius: 5, dragging: false };

  it('мелкие правки координат кадр не трогают', () => {
    expect(refitDecision({ ...steady, sceneRadius: 5.5 })).toBe('no');
  });

  it('заметный рост фигуры подбирает кадр заново', () => {
    expect(refitDecision({ ...steady, sceneRadius: 8 })).toBe('now');
    expect(refitDecision({ ...steady, sceneRadius: 3 })).toBe('now');
    expect(refitDecision({ ...steady, requested: true })).toBe('now');
  });

  it('во время переноса камера не двигается, но кадр не теряется', () => {
    expect(refitDecision({ ...steady, sceneRadius: 8, dragging: true })).toBe('later');
    expect(refitDecision({ ...steady, requested: true, dragging: true })).toBe('later');
    // Причины подбирать кадр нет — откладывать тоже нечего.
    expect(refitDecision({ ...steady, dragging: true })).toBe('no');
  });

  it('первый кадр подбирается всегда', () => {
    expect(refitDecision({ ...steady, fittedRadius: 0 })).toBe('now');
  });
});

describe('worldPerPixelAt', () => {
  const fov = (42 * Math.PI) / 180;

  it('на перпендикулярном луче совпадает с высотой кадра, делённой на пиксели', () => {
    const distance = 20;
    const height = 900;
    // Половина кадра на этом расстоянии — distance·tg(fov/2); весь кадр вдвое больше.
    const analytic = (2 * distance * Math.tan(fov / 2)) / height;
    expect(worldPerPixelAt({ distance, cosIncidence: 1, fov, height })).toBeCloseTo(analytic, 12);
  });

  it('косой луч растягивает пиксель вдоль поверхности сноса', () => {
    const straight = worldPerPixelAt({ distance: 20, cosIncidence: 1, fov, height: 900 });
    const oblique = worldPerPixelAt({ distance: 20, cosIncidence: 0.5, fov, height: 900 });
    expect(oblique).toBeCloseTo(straight * 2, 12);
  });

  it('запас покрывает уход указателя от прямого угла до границы скольжения', () => {
    // Масштаб берётся в точке захвата; к горизонту он растёт, и запас обязан это
    // покрывать, иначе законный косой снос упрётся в правило непрерывности.
    // Луч глуше 0,12 по косинусу до расчёта не доходит: жест отвергается раньше.
    const straight = worldPerPixelAt({ distance: 20, cosIncidence: 1, fov, height: 900 });
    const grazing = worldPerPixelAt({ distance: 20, cosIncidence: 0.12, fov, height: 900 });
    expect(grazing / straight).toBeLessThan(DRAG_SCALE_SLACK);
  });
});

describe('worldPerPixelParallel', () => {
  it('equals the perspective scale at the orbit centre, over a grid', () => {
    let checked = 0;
    for (const distance of [2, 7, 20, 90]) for (const fovDegrees of [20, 42, 70]) for (const height of [200, 600, 1080, 2160]) {
      const fov = (fovDegrees * Math.PI) / 180;
      for (const cosIncidence of [1, 0.6, 0.12]) {
        const perspective = worldPerPixelAt({ distance, cosIncidence, fov, height });
        const parallel = worldPerPixelParallel({ halfHeight: distance * Math.tan(fov / 2), cosIncidence, height });
        expect(parallel / perspective, `${distance} ${fovDegrees} ${height} ${cosIncidence}`).toBeCloseTo(1, 12);
        checked += 1;
      }
    }
    expect(checked).toBe(4 * 3 * 4 * 3);
  });

  it('grows as one over the incidence cosine and is unbounded on a zero-height canvas', () => {
    const straight = worldPerPixelParallel({ halfHeight: 5, cosIncidence: 1, height: 800 });
    for (const cos of [0.9, 0.5, 0.2, -0.5]) {
      expect(worldPerPixelParallel({ halfHeight: 5, cosIncidence: cos, height: 800 })).toBeCloseTo(straight / Math.abs(cos), 12);
    }
    expect(worldPerPixelParallel({ halfHeight: 5, cosIncidence: 0, height: 800 })).toBeCloseTo(straight * 1000, 9);
    expect(worldPerPixelParallel({ halfHeight: 5, cosIncidence: 1, height: 0 })).toBe(Infinity);
  });
});
