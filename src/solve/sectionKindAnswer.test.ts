import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { classifyPolygon } from '../geometry/polygonKind';
import { v3int } from '../math/vec3';
import { nameLabel } from './helpers';
import { sectionKindAnswer } from './sectionKind';

afterEach(() => setAppLocale('ru'));

describe('public section classification answers', () => {
  it.each([
    {
      points: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      tex: 'K_{7}L=LM=MK_{7}',
      ru: 'равносторонний треугольник',
      en: 'equilateral triangle',
    },
    {
      points: [
        [0, 0, 0],
        [3, 0, 0],
        [0, 3, 0],
      ],
      tex: 'MK_{7}=K_{7}L,\\ \\angle MK_{7}L=90^\\circ',
      ru: 'равнобедренный прямоугольный треугольник',
      en: 'isosceles right triangle',
    },
    {
      points: [
        [0, 0, 0],
        [6, 0, 0],
        [4, 2, 0],
        [0, 2, 0],
      ],
      tex: 'K_{7}L\\parallel MN,\\ \\angle NK_{7}L=90^\\circ',
      ru: 'прямоугольная трапеция',
      en: 'right trapezoid',
    },
    {
      points: [
        [0, 0, 0],
        [2, 0, 0],
        [4, 0, 0],
        [5, 3, 0],
        [0, 4, 0],
      ],
      tex: 'K_{7}LMNO',
      ru: 'пятиугольник',
      en: 'pentagon',
    },
    {
      points: [
        [1, -1, 0],
        [1, 0, -1],
        [0, 1, -1],
        [-1, 1, 0],
        [-1, 0, 1],
        [0, -1, 1],
      ],
      tex: 'K_{7}L=LM=\\ldots=PK_{7},\\ \\angle PK_{7}L=\\angle K_{7}LM=\\ldots=\\angle OPK_{7}=120^\\circ',
      ru: 'правильный шестиугольник',
      en: 'regular hexagon',
    },
  ])('prints deciding facts and a separately localized sentence for $en', ({ points, tex, ru, en }) => {
    const polygon = points.map(([x, y, z]) => v3int(x, y, z));
    const labels = ['K7', 'L', 'M', 'N', 'O', 'P'].slice(0, points.length).map(nameLabel);
    for (const locale of ['ru', 'en', 'ru'] as const) {
      setAppLocale(locale);
      const answer = sectionKindAnswer(classifyPolygon(polygon), labels);
      expect(answer.answerTex).toBe(tex);
      const region = labels.map((label) => label.display).join('');
      expect(answer.answerText).toBe(locale === 'ru' ? `Сечение ${region} — ${ru}` : `Section ${region} is ${en}`);
      expect(answer.answerTex).not.toMatch(/\\text\{|[А-Яа-яЁё]/);
    }
  });
});
