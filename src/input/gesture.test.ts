import { describe, expect, it } from 'vitest';
import { advanceGesture, beginGesture, gestureSlop, isTap, pickRadiusPx, pointerKind } from './gesture';

function sample(x: number, y: number, pointerType = 'mouse'): {
  clientX: number;
  clientY: number;
  pointerId: number;
  pointerType: string;
} {
  return { clientX: x, clientY: y, pointerId: 1, pointerType };
}

describe('пороги', () => {
  it('перо считается грубым указателем', () => {
    expect(pointerKind('mouse')).toBe('mouse');
    expect(pointerKind('touch')).toBe('coarse');
    expect(pointerKind('pen')).toBe('coarse');
  });

  it('касание терпит дрожание до 12 px включительно', () => {
    expect(gestureSlop('touch', 'click')).toBeGreaterThan(12);
    expect(gestureSlop('mouse', 'click')).toBe(5);
  });

  it('радиус выбора у пальца шире', () => {
    expect(pickRadiusPx('mouse')).toBe(10);
    expect(pickRadiusPx('touch')).toBe(20);
  });
});

describe('advanceGesture', () => {
  it('мышь: 4 px ещё щелчок, 6 px уже протяжка', () => {
    const session = beginGesture(sample(100, 100), null);
    expect(advanceGesture(session, sample(104, 100), 'click')).toEqual({ kind: 'below-slop' });
    expect(session.phase).toBe('candidate');

    const move = advanceGesture(session, sample(106, 100), 'click');
    expect(move.kind).toBe('started');
    if (move.kind === 'below-slop') throw new Error('порог не сработал');
    expect(Math.hypot(move.dx, move.dy)).toBeCloseTo(1, 12);
    expect(move.dy).toBeCloseTo(0, 12);
  });

  it('направление смещения сохраняется', () => {
    const session = beginGesture(sample(0, 0), null);
    const move = advanceGesture(session, sample(30, 40), 'click');
    if (move.kind === 'below-slop') throw new Error('порог не сработал');
    // Исходное направление (3,4)/5; длина 50 − 5 = 45.
    expect(move.dx).toBeCloseTo(27, 12);
    expect(move.dy).toBeCloseTo(36, 12);
  });

  it('касание: 12 px ещё щелчок, 15 px уже протяжка', () => {
    const session = beginGesture(sample(0, 0, 'touch'), null);
    expect(advanceGesture(session, sample(12, 0, 'touch'), 'click')).toEqual({ kind: 'below-slop' });
    const move = advanceGesture(session, sample(15, 0, 'touch'), 'click');
    expect(move.kind).toBe('started');
    if (move.kind === 'below-slop') throw new Error('порог не сработал');
    expect(move.dx).toBeCloseTo(1, 12);
  });

  it('чертёж не прыгает в момент срабатывания и дальше идёт за пальцем один к одному', () => {
    const session = beginGesture(sample(0, 0), null);
    const slop = gestureSlop('mouse', 'click');
    let previous = 0;
    for (let x = slop; x <= 100; x += 1) {
      const move = advanceGesture(session, sample(x, 0), 'click');
      if (move.kind === 'below-slop') throw new Error(`порог не сработал на ${x}`);
      expect(move.dx).toBeGreaterThanOrEqual(previous);
      expect(move.dx - previous).toBeLessThanOrEqual(1 + 1e-9);
      previous = move.dx;
    }
    expect(previous).toBeCloseTo(100 - slop, 12);
  });

  it('возврат пальца в точку нажатия возвращает чертёж, а не уводит его назад', () => {
    const session = beginGesture(sample(0, 0), null);
    advanceGesture(session, sample(40, 0), 'click');
    const back = advanceGesture(session, sample(0, 0), 'click');
    if (back.kind === 'below-slop') throw new Error('начатый жест не должен возвращаться в кандидаты');
    expect(back.dx).toBe(0);
    expect(back.dy).toBe(0);
    expect(session.phase).toBe('moving');
  });

  it('порог протяжки ниже порога щелчка', () => {
    const session = beginGesture(sample(0, 0), null);
    expect(advanceGesture(session, sample(4.5, 0), 'drag').kind).toBe('started');
  });
});

describe('isTap', () => {
  it('истинен до порога и ложен после начала движения', () => {
    const session = beginGesture(sample(0, 0), null);
    expect(isTap(session, sample(3, 0))).toBe(true);
    advanceGesture(session, sample(30, 0), 'click');
    expect(isTap(session, sample(0, 0))).toBe(false);
  });

  it('протяжка порогом щелчка не считается щелчком даже без промежуточных событий', () => {
    const session = beginGesture(sample(0, 0), null);
    expect(isTap(session, sample(20, 0))).toBe(false);
  });
});
