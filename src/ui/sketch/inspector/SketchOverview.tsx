import { type ReactNode, useState } from 'react';
import { trRich } from '../../trRich';
import { sketchClearConfirmation } from '../../../app/sketchPresetChange';
import { tr } from '../../../i18n/messages';
import { isSketchEmpty } from '../../../model/sketch';
import { Button } from '../../atoms';
import { ConfirmModal } from '../../Modals';
import type { SketchInspectorProps } from './types';

/**
 * The whole-sketch actions, and the door into one object's properties.
 *
 * The column owns what applies to the drawing as a whole; the rail beside it owns the
 * tools. It used to own both: two paragraphs (632 of the overview's 755 characters on an
 * empty document, against two buttons) spelled out the tool list a teacher could read off
 * the rail one hand's width to the right — and spelled some of it under names the buttons
 * do not carry, so the prose taught a vocabulary the interface then failed to answer to.
 * The pointer at the rail is not lost with them: `App.tsx`'s status line under the canvas
 * already says «Выберите инструмент на панели инструментов над чертежом» for exactly the state in
 * which nothing is chosen, and it says so where the teacher's eyes already are.
 *
 * What could not be cut is the one sentence separating a sketch from an exact drawing.
 * Mistaking a schematic for computed geometry is this product's central confusion, and
 * the overview of the page that invites it is where that has to be said.
 *
 * «Готовые схемы» inserts; «Очистить набросок» discards a drawing, so it stands alone
 * after a separator, the same idiom the context menu uses for its own destructive entries
 * (`docs/architecture/ui.md`).
 *
 * «Очистить набросок» (`clear-sketch` in `app/store/sketch.ts`) only appears once there is
 * something to clear (`isSketchEmpty`) — an action that could only ever do nothing must
 * not sit there looking available — and asks first through `sketchClearConfirmation`
 * exactly when that would discard a drawing, the same empty-sketch guard
 * `sketchPresetReplacementConfirmation` already uses for inserting a preset over one.
 *
 * There is deliberately no figure-removal action here. A document without a figure is
 * reached only through «Изменить → Заготовка фигуры → Пустая сцена» in the template
 * list — that remains the right door for its own, different scenario (building an
 * arbitrary convex polyhedron vertex by vertex, per the in-app help), and is not this
 * page's concern: the sketch works independently of the figure, never reads its points,
 * and has nothing of its own to say about starting a document without one.
 */
export function SketchOverview(props: SketchInspectorProps & { onOpenPresets: () => void; onOpenObjects: () => void }): ReactNode {
  const { sketch, dispatch } = props;
  const empty = isSketchEmpty(sketch);
  const [confirmClear, setConfirmClear] = useState(false);
  const clearConfirmation = sketchClearConfirmation(sketch);

  const clearSketch = (): void => dispatch({ type: 'clear-sketch' });
  const handleClearSketch = (): void => {
    if (!clearConfirmation) clearSketch();
    else setConfirmClear(true);
  };

  return (
    <div className="panel figure-overview" data-sketch-route="overview">
      {confirmClear && clearConfirmation ? (
        <ConfirmModal
          title={clearConfirmation.title}
          consequence={clearConfirmation.consequence}
          confirmLabel={clearConfirmation.confirmLabel}
          onConfirm={clearSketch}
          onClose={() => setConfirmClear(false)}
        />
      ) : null}
      {props.brand}
      <section className="overview-card" aria-labelledby="sketch-overview-heading">
        <div className="overview-card__head">
          <div>
            <span className="overview-card__eyebrow">{tr('Условный чертёж')}</span>
            <h3 id="sketch-overview-heading">{tr('Набросок')}</h3>
          </div>
        </div>
        {/* The line that must survive every cut: a sketch looks like geometry and is not. */}
        <p className="overview-card__summary">
          {tr(
            'По образцу учебника: иллюстрация к условию, а не точная геометрия — набросок не участвует ни в вычислениях, ни в «Выбрать на чертеже».',
          )}
        </p>
        {empty ? null : (
          <div className="object-counts">
            <span>{trRich('точки: {{0}}', [sketch.points.length])}</span>
            <span>{trRich('линии: {{0}}', [sketch.lines.length])}</span>
            {sketch.circles.length > 0 ? <span>{trRich('окружности: {{0}}', [sketch.circles.length])}</span> : null}
            {sketch.angles.length > 0 ? <span>{trRich('углы: {{0}}', [sketch.angles.length])}</span> : null}
            {sketch.strokes.length > 0 ? <span>{trRich('штрихи: {{0}}', [sketch.strokes.length])}</span> : null}
            {sketch.areas.length > 0 ? <span>{trRich('области: {{0}}', [sketch.areas.length])}</span> : null}
            <span>{trRich('плоскости: {{0}}', [sketch.blobs.length])}</span>
            <span>{trRich('надписи: {{0}}', [sketch.labels.length])}</span>
          </div>
        )}
        {/*
          One line, and it says what this column does — not what the rail does. On an
          empty sketch that is the offer below it; once something is drawn it is the
          route into properties, which is the only place a teacher would not guess.
        */}
        <p className="hint">
          {empty
            ? tr('Начните с готовой схемы — или рисуйте сами инструментами на панели слева.')
            : tr('Щелчок по объекту в режиме «Выбрать» открывает его свойства здесь.')}
        </p>
        <div className="overview-actions">
          {/* On an empty page this is the one move the column offers, so it looks like one. */}
          <Button variant={empty ? 'primary' : 'default'} onClick={props.onOpenPresets}>
            {tr('Готовые схемы')}
          </Button>
          {!empty ? <Button onClick={props.onOpenObjects}>{tr('Объекты наброска')}</Button> : null}
        </div>
        {!empty ? (
          <div className="overview-actions overview-actions--destructive">
            <Button variant="danger" onClick={handleClearSketch}>
              {tr('Очистить набросок')}
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
