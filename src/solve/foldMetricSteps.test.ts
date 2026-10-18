import { describe, expect, it } from 'vitest';
import { foldMetricSteps } from './sectionCoordinates';
import { NOTE_BUDGET, type SolutionStep } from './types';

const step = (id: string, title: string, lines: string[], note = 'n'): SolutionStep => ({
  id,
  title,
  lines,
  note,
  cues: [{ kind: 'point', at: [0, 0, 0] as never, label: 'A', color: 'aux' }],
});

describe('foldMetricSteps', () => {
  it('joins adjacent coordinate steps and the area while the rows and the note fit', () => {
    const folded = foldMetricSteps([
      step('traces-coordinate-frame', 'Система координат', ['a', 'b']),
      step('traces-coordinate-height', 'Координаты вершины S', ['c']),
      step('section-area', 'Площадь сечения', ['d']),
    ]);
    expect(folded.map((entry) => entry.id)).toEqual(['section-area']);
    expect(folded[0].lines).toEqual(['a', 'b', 'c', 'd']);
    expect(folded[0].cues).toHaveLength(1);
  });

  it('keeps steps apart past nine physical rows or the note budget, and never joins a step of another kind', () => {
    const wide = step('traces-coordinate-base', 'Основание', [
      'x',
      '\\begin{aligned}a&=b\\\\&=c\\end{aligned}',
      'y',
      'z',
      'w',
      'v',
      'u',
      't',
    ]);
    const long = step('traces-coordinate-height', 'Вершины', ['h'], 'я'.repeat(NOTE_BUDGET));
    const folded = foldMetricSteps([
      step('traces-coordinate-frame', 'Система координат', ['a']),
      wide,
      long,
      step('traces-section-corners', 'Вершины сечения', ['k']),
      step('section-area', 'Площадь сечения', ['d']),
    ]);
    expect(folded.map((entry) => entry.id)).toEqual([
      'traces-coordinate-frame',
      'traces-coordinate-base',
      'traces-coordinate-height',
      'traces-section-corners',
      'section-area',
    ]);
  });
});
