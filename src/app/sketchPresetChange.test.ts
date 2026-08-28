import { describe, expect, it } from 'vitest';
import { addSketchLabel, addSketchPoint, emptySketch } from '../model/sketch';
import { sketchClearConfirmation, sketchPresetReplacementConfirmation } from './sketchPresetChange';

describe('sketch preset replacement confirmation', () => {
  it('does not interrupt inserting into an empty sketch', () => {
    expect(sketchPresetReplacementConfirmation(emptySketch(), 'Два перпендикуляра к плоскости')).toBeNull();
  });

  it('asks before replacing a sketch that already has a point', () => {
    const { sketch } = addSketchPoint(emptySketch(), 0, 0);
    const confirmation = sketchPresetReplacementConfirmation(sketch, 'Три параллельных отрезка');
    expect(confirmation).toEqual({
      title: 'Заменить набросок?',
      consequence: 'Текущий набросок будет заменён готовой схемой «Три параллельных отрезка».',
      confirmLabel: 'Вставить схему',
    });
  });

  it('also asks when the only content is a blob or a label, not just a point', () => {
    const withLabel = addSketchLabel(emptySketch(), 0, 0, 'note').sketch;
    expect(sketchPresetReplacementConfirmation(withLabel, 'x')).not.toBeNull();
  });
});

describe('sketch clear confirmation', () => {
  it('does not interrupt clearing an already-empty sketch', () => {
    expect(sketchClearConfirmation(emptySketch())).toBeNull();
  });

  it('asks before clearing a sketch that already has a point', () => {
    const { sketch } = addSketchPoint(emptySketch(), 0, 0);
    expect(sketchClearConfirmation(sketch)).toEqual({
      title: 'Очистить набросок?',
      consequence: 'Все точки, линии, облака и надписи текущего наброска будут удалены.',
      confirmLabel: 'Да, очистить набросок',
    });
  });

  it('also asks when the only content is a blob or a label, not just a point', () => {
    const withLabel = addSketchLabel(emptySketch(), 0, 0, 'note').sketch;
    expect(sketchClearConfirmation(withLabel)).not.toBeNull();
  });
});
