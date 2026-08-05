import { describe, expect, it } from 'vitest';
import { choosePoint, type ScreenCandidate } from './screenPick';

function candidate(id: string, x: number, y: number, extra: Partial<ScreenCandidate> = {}): ScreenCandidate {
  return { id, x, y, depth: 10, occluded: false, ...extra };
}

describe('choosePoint', () => {
  it('за пределами радиуса никто не выбирается', () => {
    expect(choosePoint([candidate('a', 30, 0)], [0, 0], 20)).toBeNull();
  });

  it('палец достаёт туда, куда не достаёт мышь', () => {
    const points = [candidate('a', 18, 0)];
    expect(choosePoint(points, [0, 0], 10)).toBeNull();
    expect(choosePoint(points, [0, 0], 20)).toBe('a');
  });

  it('ближняя точка выигрывает у дальней, даже если та ближе к указателю', () => {
    const points = [candidate('far', 1, 0, { depth: 30 }), candidate('near', 8, 0, { depth: 5 })];
    expect(choosePoint(points, [0, 0], 20)).toBe('near');
  });

  it('открытая точка выигрывает у закрытой телом', () => {
    const points = [candidate('hidden', 1, 0, { depth: 5, occluded: true }), candidate('shown', 9, 0, { depth: 20 })];
    expect(choosePoint(points, [0, 0], 20)).toBe('shown');
  });

  it('на равной глубине выигрывает ближайшая к указателю', () => {
    const points = [candidate('far', 9, 0), candidate('near', 3, 0)];
    expect(choosePoint(points, [0, 0], 20)).toBe('near');
  });

  it('совпавшие точки разбираются устойчиво, а не по порядку в списке', () => {
    const points = [candidate('b', 2, 0), candidate('a', 2, 0)];
    expect(choosePoint(points, [0, 0], 20)).toBe('a');
    expect(choosePoint([...points].reverse(), [0, 0], 20)).toBe('a');
  });

  it('крошечная разница глубин не перебивает близость к указателю', () => {
    // Две вершины на одной грани: глубины отличаются в шестом знаке, и выбор
    // не должен прыгать между ними от кадра к кадру.
    const points = [candidate('deep', 2, 0, { depth: 10.000001 }), candidate('shallow', 12, 0, { depth: 10 })];
    expect(choosePoint(points, [0, 0], 20)).toBe('deep');
  });
});
