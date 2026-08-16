import { describe, expect, it } from 'vitest';
import { occludedBySolid, silhouetteCuts, solidSilhouette, solidSpan, type Solid } from './quadric';
import { add, dot, length, scale, sub, unit, type Eye, type Vec } from './vec';

/**
 * Независимая проверка ядра круглых тел: перебор вместо формул.
 *
 * Рядом лежит `quadric.test.ts`, и он проверяет модуль по его собственным понятиям.
 * Здесь оракул другой: «внутри ли точка тела» написано прямо по определению, без единой
 * формулы из проверяемого модуля, а нормаль образующей выведена отдельно. Совпадение
 * двух независимых счётов — это то, чего один набор тестов дать не может.
 */

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Внутри ли точка тела — прямым определением, без единой формулы из модуля. */
function inside(solid: Solid, at: Vec): boolean {
  if (solid.kind === 'sphere') return length(sub(at, solid.center)) <= solid.radius;
  const far = solid.kind === 'cylinder' ? solid.top : solid.apex;
  const axis = unit(sub(far, solid.base));
  const height = length(sub(far, solid.base));
  if (!axis) return false;
  const offset = sub(at, solid.base);
  const along = dot(offset, axis);
  if (along < 0 || along > height) return false;
  const across = length(sub(offset, scale(axis, along)));
  const allowed = solid.kind === 'cylinder' ? solid.radius : solid.radius * (1 - along / height);
  return across <= allowed;
}

function solidsOf(random: () => number): Solid[] {
  const point = (): Vec => [random() * 6 - 3, random() * 6 - 3, random() * 6 - 3];
  const radius = () => 0.4 + random() * 2;
  return [
    { kind: 'sphere', center: point(), radius: radius() },
    { kind: 'cylinder', base: point(), top: point(), radius: radius() },
    { kind: 'cone', base: point(), apex: point(), radius: radius() },
  ];
}

describe('quadric kernel against brute force', () => {
  it('solidSpan agrees with point-in-solid sampling', () => {
    const random = rng(20260816);
    let checked = 0;
    for (let round = 0; round < 400; round += 1) {
      for (const solid of solidsOf(random)) {
        const from: Vec = [random() * 8 - 4, random() * 8 - 4, random() * 8 - 4];
        const to: Vec = [random() * 8 - 4, random() * 8 - 4, random() * 8 - 4];
        const direction = sub(to, from);
        if (length(direction) < 1e-6) continue;
        const span = solidSpan(solid, from, direction);

        // Перебор по той же прямой: где пробы внутри, там и должен лежать span.
        let first = Infinity;
        let last = -Infinity;
        for (let step = 0; step <= 2000; step += 1) {
          const t = -1 + (3 * step) / 2000;
          if (inside(solid, add(from, scale(direction, t)))) {
            first = Math.min(first, t);
            last = Math.max(last, t);
          }
        }
        checked += 1;
        if (first === Infinity) {
          // Перебор ничего не нашёл. Либо span пуст, либо он лежит вне окна перебора,
          // либо тоньше его шага — прямая задевает тело по касательной.
          if (span && span[0] < 2 && span[1] > -1) {
            expect(Math.min(span[1], 2) - Math.max(span[0], -1)).toBeLessThan(0.01);
          }
          continue;
        }
        expect(span, `${solid.kind} round ${round}`).not.toBeNull();
        if (!span) continue;
        expect(span[0]).toBeLessThanOrEqual(first + 0.01);
        expect(span[1]).toBeGreaterThanOrEqual(last - 0.01);
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('every silhouette generatrix is edge-on to the eye', () => {
    const random = rng(77777);
    let touched = 0;
    for (let round = 0; round < 300; round += 1) {
      for (const solid of solidsOf(random)) {
        if (solid.kind === 'sphere') continue;
        const far = solid.kind === 'cylinder' ? solid.top : solid.apex;
        const axis = unit(sub(far, solid.base));
        const height = length(sub(far, solid.base));
        if (!axis || height < 1e-6) continue;
        const eye: Eye = { kind: 'point', at: [random() * 20 - 10, random() * 20 - 10, random() * 20 - 10] };

        for (const [start] of solidSilhouette(solid, eye).segments) {
          // Наружная нормаль вдоль образующей: у цилиндра радиальная, у конуса с наклоном.
          const radial = unit(sub(start, solid.base));
          if (!radial) continue;
          const normal = solid.kind === 'cylinder'
            ? radial
            : unit(add(scale(radial, height), scale(axis, solid.radius)));
          if (!normal) continue;
          touched += 1;
          // Ребром к зрителю: нормаль перпендикулярна лучу взгляда на любую точку образующей.
          expect(Math.abs(dot(normal, sub(start, eye.at))) / length(sub(start, eye.at))).toBeLessThan(1e-9);
        }
      }
    }
    expect(touched).toBeGreaterThan(200);
  });

  it('visibility never changes between two neighbouring cuts', () => {
    const random = rng(4242);
    let mixed = 0;
    let hidden = 0;
    for (let round = 0; round < 300; round += 1) {
      for (const solid of solidsOf(random)) {
        const eye: Eye = random() < 0.5
          ? { kind: 'point', at: [random() * 20 - 10, random() * 20 - 10, random() * 20 - 10] }
          : { kind: 'parallel', direction: unit([random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]) ?? [0, 0, -1] };
        const from: Vec = [random() * 8 - 4, random() * 8 - 4, random() * 8 - 4];
        const to: Vec = [random() * 8 - 4, random() * 8 - 4, random() * 8 - 4];
        const direction = sub(to, from);
        if (length(direction) < 1e-6) continue;

        const cuts = [0, ...silhouetteCuts(solid, eye, from, direction), 1];
        for (let index = 0; index + 1 < cuts.length; index += 1) {
          const lo = cuts[index];
          const hi = cuts[index + 1];
          if (hi - lo < 1e-6) continue;
          const answers = new Set<boolean>();
          for (let sample = 1; sample <= 15; sample += 1) {
            const t = lo + ((hi - lo) * sample) / 16;
            const answer = occludedBySolid(solid, eye, add(from, scale(direction, t)));
            answers.add(answer);
            if (answer) hidden += 1;
          }
          if (answers.size > 1) mixed += 1;
        }
      }
    }
    // Проверка не должна быть пустой: закрытые куски обязаны встречаться.
    expect(hidden).toBeGreaterThan(200);
    expect(mixed).toBe(0);
  });

  it('a point just outside the near surface is visible, just inside is not', () => {
    const solid: Solid = { kind: 'sphere', center: [0, 0, 0], radius: 2 };
    const eye: Eye = { kind: 'point', at: [0, 0, 10] };
    expect(occludedBySolid(solid, eye, [0, 0, 2])).toBe(false);
    expect(occludedBySolid(solid, eye, [0, 0, 1.9])).toBe(true);
    expect(occludedBySolid(solid, eye, [0, 0, -2])).toBe(true);
  });
});
