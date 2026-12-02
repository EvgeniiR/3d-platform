import { describe, expect, it } from 'vitest';
import { typeset } from './typeset';

const tie = (text: string) => text.replaceAll('_', ' ');

describe('the typesetter', () => {
  it.each([
    ['параллельные листу, не меняются', 'параллельные листу, не_меняются'],
    ['Другое солнце, тень та же.', 'Другое солнце, тень та_же.'],
    ['Так находим S. Боковые рёбра', 'Так_находим_S. Боковые рёбра'],
    ['то и на самом деле', 'то_и_на_самом деле'],
    ['меняется, а ребро', 'меняется, а_ребро'],
    ['параллельны: это параллельная проекция', 'параллельны: это_параллельная проекция'],
    ['Перпендикуляр из B не попал', 'Перпендикуляр из_B не_попал'],
    ['соединяем S с вершинами', 'соединяем_S с_вершинами'],
    ['а ребро, параллельное листу, — нет.', 'а_ребро, параллельное листу,_— нет.'],
    ['отношение 2 : 1 сохраняется', 'отношение 2_:_1 сохраняется'],
    ['А что дальше', 'А_что_дальше'],
  ])('ties %s in Russian', (source, set) => expect(typeset(source, 'ru')).toBe(tie(set)));

  it.each([
    ['A lamp is close', 'A_lamp is_close'],
    ['they really cross. A real point', 'they really cross. A_real point'],
    ['That gives S. The lateral edges', 'That gives_S. The_lateral edges'],
    ['join S to the vertices', 'join_S to_the_vertices'],
    ['the ratio 2 : 1 is kept', 'the_ratio 2_:_1 is_kept'],
  ])('ties %s in English', (source, set) => expect(typeset(source, 'en')).toBe(tie(set)));

  it('leaves the words themselves alone, whatever it ties', () => {
    for (const text of [
      'Не всегда: ребро вглубь меняется, а ребро, параллельное листу, — нет.',
      'то и на самом деле (и середины): по ним и строим.',
    ]) {
      expect(typeset(text, 'ru').replaceAll(' ', ' ')).toBe(text);
    }
  });

  it('does not take the end of a longer word for a short one', () => {
    expect(typeset('длина и угол', 'ru')).toBe(tie('длина и_угол'));
    expect(typeset('нота на листе', 'ru')).toBe(tie('нота на_листе'));
    expect(typeset('lines stay in', 'en')).toBe(tie('lines stay in'));
  });
});
