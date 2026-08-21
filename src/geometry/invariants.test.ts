import { describe, expect, it } from 'vitest';
import { radFromInt, radToNumber } from '../math/rad';
import { radIsReadable, vecToLabel } from '../math/format';
import { v3int, vApprox } from '../math/vec3';
import { bodyClickToPointDef, pointOnBody } from '../model/bodySurface';
import type { BodyGeometry } from '../model/bodies';
import { arcMidpoint, circlePath, pathSpans } from './circle';
import { hiddenOnOwnSurface, solidCircles, solidSilhouette, sphereEquator, type Solid } from './quadric';
import type { Eye, Vec } from './vec';

/**
 * Свойства чертежа и щелчка, проверенные перебором, а не одним удачным случаем.
 *
 * Ошибки, которые здесь ловятся, найдены руками в базовых сценариях: рваный пунктир
 * экватора при вращении шара и десятичные доли щелчка по круглой поверхности, из-за
 * которых координата превращалась в дробь на десяток цифр. Ни один пример-одиночка их не
 * показывал: первая живёт в непрерывном параметре (угол взгляда), вторая — в области
 * значений (любое место поверхности, кроме тех, что я проверил). Поэтому проверяется не
 * пример, а свойство, и сразу на сетке.
 */

/** Направления взгляда по сфере: широта и долгота с шагом, включая полюса и горизонт. */
function eyeDirections(): { name: string; eye: Eye }[] {
  const eyes: { name: string; eye: Eye }[] = [];
  for (let latitude = -90; latitude <= 90; latitude += 15) {
    for (let longitude = 0; longitude < 360; longitude += 30) {
      const phi = (latitude * Math.PI) / 180;
      const theta = (longitude * Math.PI) / 180;
      const at: Vec = [
        20 * Math.cos(phi) * Math.cos(theta),
        20 * Math.cos(phi) * Math.sin(theta),
        20 * Math.sin(phi),
      ];
      eyes.push({ name: `точка ${latitude}°/${longitude}°`, eye: { kind: 'point', at } });
      eyes.push({
        name: `параллельный ${latitude}°/${longitude}°`,
        eye: { kind: 'parallel', direction: [-at[0], -at[1], -at[2]] },
      });
    }
  }
  return eyes;
}

const sphere: Solid = { kind: 'sphere', center: [0, 0, 0], radius: 3 };
const cylinder: Solid = { kind: 'cylinder', base: [0, 0, 0], top: [0, 0, 5], radius: 2 };
const cone: Solid = { kind: 'cone', base: [0, 0, 0], apex: [0, 0, 5], radius: 2 };

/** Как чертёж делит окружность тела на видимые и скрытые куски. */
function splitCircle(solid: Solid, eye: Eye, circle: { center: Vec; normal: Vec; radius: number }) {
  let visible = 0;
  let hidden = 0;
  for (const [from, to] of pathSpans(circlePath(circle.center, circle.normal, circle.radius))) {
    const middle = arcMidpoint(circle.center, circle.radius, from, to);
    if (hiddenOnOwnSurface(solid, eye, middle)) hidden += 1;
    else visible += 1;
  }
  return { visible, hidden };
}

describe('очерк круглого тела с любой стороны', () => {
  it('нарисованный экватор шара всегда показан хотя бы наполовину', () => {
    // Пунктир поверх сплошного очерка — это и был симптом: экватор объявлялся закрытым
    // целиком. Либо он не рисуется вовсе, либо у него есть видимая часть.
    for (const { name, eye } of eyeDirections()) {
      const equator = sphereEquator(sphere, eye);
      if (!equator) continue;
      const { visible, hidden } = splitCircle(sphere, eye, equator);
      expect(visible, `экватор без видимой части: ${name}`).toBeGreaterThan(0);
      expect(hidden, `экватор без скрытой части: ${name}`).toBeGreaterThan(0);
    }
  });

  it('силуэт шара есть с любой стороны и рисуется сплошным', () => {
    for (const { name, eye } of eyeDirections()) {
      const outline = solidSilhouette(sphere, eye);
      expect(outline.circles, `нет очерка: ${name}`).toHaveLength(1);
      const { hidden } = splitCircle(sphere, eye, outline.circles[0]);
      expect(hidden, `очерк ушёл в пунктир: ${name}`).toBe(0);
    }
  });

  it('у цилиндра и конуса очерк не исчезает и не становится пунктиром целиком', () => {
    for (const solid of [cylinder, cone]) {
      for (const { name, eye } of eyeDirections()) {
        const outline = solidSilhouette(solid, eye);
        const circles = solidCircles(solid);
        expect(circles.length, `нет окружностей: ${name}`).toBeGreaterThan(0);
        /*
         * Образующие силуэта есть не всегда, и это правда геометрии: снизу у конуса
         * боковая поверхность целиком за основанием, а вдоль оси тело видно кругом, и его
         * границей служат сами основания. Требование к чертежу другое и оно обязательное:
         * что-то сплошное на нём остаться должно — иначе тело потеряло границу.
         */
        const shownCircles = circles.reduce(
          (total, circle) => total + splitCircle(solid, eye, circle).visible,
          0,
        );
        expect(outline.segments.length + shownCircles, `тело без видимой границы: ${name}`)
          .toBeGreaterThan(0);
      }
    }
  });
});

describe('окружности оснований при взгляде вдоль оси', () => {
  it('окружность основания либо видна целиком, либо закрыта целиком — но не рвётся', () => {
    // Отсюда очерк приходил рваным: точка окружности лежит на ребре между основанием и
    // боком, и общая проверка заслонения на ней вырождалась — половина дуг случайно
    // объявлялась закрытой. Ответ здесь один на всю окружность, и он проверяется.
    const above: Eye = { kind: 'point', at: [0, 0, 40] };
    const below: Eye = { kind: 'point', at: [0, 0, -40] };
    const whole = (solid: Solid, eye: Eye, circle: { center: Vec; normal: Vec; radius: number }) => {
      const { visible, hidden } = splitCircle(solid, eye, circle);
      expect(visible === 0 || hidden === 0, 'окружность порвана на видимые и скрытые куски').toBe(true);
      return visible > 0;
    };

    const [cylinderBase, cylinderTop] = solidCircles(cylinder);
    // Своё же тело стоит между глазом и дальним основанием, а ближнее смотрит прямо в глаз.
    expect(whole(cylinder, above, cylinderBase), 'низ цилиндра сверху').toBe(false);
    expect(whole(cylinder, below, cylinderBase), 'низ цилиндра снизу').toBe(true);
    expect(whole(cylinder, above, cylinderTop), 'верх цилиндра сверху').toBe(true);
    expect(whole(cylinder, below, cylinderTop), 'верх цилиндра снизу').toBe(false);

    // Конус сужается кверху и собственное основание ниоткуда не закрывает: сверху его
    // окружность видна целиком — ровно та сплошная линия, которая приходила рваной.
    const [coneBase] = solidCircles(cone);
    expect(whole(cone, above, coneBase), 'основание конуса сверху').toBe(true);
    expect(whole(cone, below, coneBase), 'основание конуса снизу').toBe(true);
  });

  it('сбоку у каждой окружности основания есть и видимая, и скрытая половина', () => {
    for (const solid of [cylinder, cone]) {
      const eye: Eye = { kind: 'point', at: [0, -30, 2] };
      for (const circle of solidCircles(solid)) {
        const { visible, hidden } = splitCircle(solid, eye, circle);
        expect(visible, 'нет видимой половины').toBeGreaterThan(0);
        expect(hidden, 'нет скрытой половины').toBeGreaterThan(0);
      }
    }
  });
});

describe('щелчок по поверхности круглого тела', () => {
  const bodies: { name: string; geometry: BodyGeometry }[] = [
    { name: 'шар', geometry: { kind: 'sphere', center: v3int(1, 2, 3), radiusSq: radFromInt(4) } },
    { name: 'цилиндр', geometry: { kind: 'cylinder', base: v3int(0, 0, 0), top: v3int(0, 0, 5), radiusSq: radFromInt(4) } },
    { name: 'конус', geometry: { kind: 'cone', base: v3int(0, 0, 0), apex: v3int(0, 0, 5), radiusSq: radFromInt(9) } },
  ];

  /** Точки попадания луча по поверхности: сетка направлений от центра тела. */
  function hits(geometry: BodyGeometry): [number, number, number][] {
    const center = geometry.kind === 'sphere' ? geometry.center : geometry.base;
    const at = vApprox(center);
    const radius = Math.sqrt(radToNumber(geometry.radiusSq));
    const spots: [number, number, number][] = [];
    for (let latitude = -75; latitude <= 75; latitude += 15) {
      for (let longitude = 0; longitude < 360; longitude += 20) {
        const phi = (latitude * Math.PI) / 180;
        const theta = (longitude * Math.PI) / 180;
        spots.push([
          at[0] + radius * Math.cos(phi) * Math.cos(theta),
          at[1] + radius * Math.cos(phi) * Math.sin(theta),
          at[2] + (geometry.kind === 'sphere' ? radius * Math.sin(phi) : 2.5 + Math.sin(phi)),
        ]);
      }
    }
    return spots;
  }

  it('даёт точку на самой поверхности, и её координаты читаются', () => {
    for (const { name, geometry } of bodies) {
      for (const hit of hits(geometry)) {
        const def = bodyClickToPointDef('body-1', geometry, hit);
        if (!def) continue;
        const point = pointOnBody(geometry, def);
        expect(typeof point, `${name}: ${String(point)} в ${hit.join(';')}`).not.toBe('string');
        if (typeof point === 'string') continue;

        // Точная координата, которую нельзя прочитать, — это та самая дробь
        // −180200000/63057343: подпись обязана оставаться короткой.
        for (const coordinate of [point.x, point.y, point.z]) {
          expect(radIsReadable(coordinate), `${name}: нечитаемая координата в ${hit.join(';')}`).toBe(true);
        }
        expect(vecToLabel(point).length, `${name}: длинная подпись в ${hit.join(';')}`).toBeLessThan(48);
      }
    }
  });

  it('привязка устойчива: щелчок по уже поставленной точке не сдвигает её', () => {
    // Сравниваются места, а не записи: у сферы одна и та же точка выражается двумя
    // картами, и щелчок по ней законно берёт ту, в чьём полушарии она оказалась.
    for (const { name, geometry } of bodies) {
      for (const hit of hits(geometry)) {
        const def = bodyClickToPointDef('body-1', geometry, hit);
        if (!def) continue;
        const point = pointOnBody(geometry, def);
        if (typeof point === 'string') continue;
        const again = bodyClickToPointDef('body-1', geometry, vApprox(point), def.surface);
        if (!again) throw new Error(`${name}: повторный щелчок не дал точки`);
        const repeated = pointOnBody(geometry, again);
        if (typeof repeated === 'string') throw new Error(`${name}: ${repeated}`);
        expect(vApprox(repeated), `${name}: привязка съехала в ${hit.join(';')}`)
          .toEqual(vApprox(point));
      }
    }
  });
});
