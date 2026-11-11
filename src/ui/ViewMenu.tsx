import { useId, useState, type ReactNode } from 'react';
import { tr } from '../i18n/messages';
import type { Action } from '../app/store';
import type { StepReveal } from '../app/document';
import { LABEL_SCALES, type LabelScale, type Projection, type StandardView, type ViewportFlags } from '../scene/view';
import type { MeasureScale } from '../math/dimension';
import { unitVectorsAvailable } from '../scene/axes';
import { Button, ExplainedTitle, Popover, Segmented, Switch } from './atoms';

/**
 * Camera views for the “View” list: the word on the button and what it does.
 *
 * Views along one axis stand together: “top” and “bottom” are the same `Oz` seen from its
 * two sides, and on a round body the view from below answers what the view from above
 * cannot — what happens on the lower base.
 */
const STANDARD_VIEWS: readonly { value: StandardView; label: string; title: string }[] = [
  { value: 'iso', label: tr('изометрия'), title: tr('Изометрия') },
  { value: 'top', label: tr('сверху'), title: tr('Вид сверху, вдоль Oz') },
  { value: 'bottom', label: tr('снизу'), title: tr('Вид снизу, вдоль Oz') },
  { value: 'front', label: tr('спереди'), title: tr('Вид спереди, вдоль Oy') },
  { value: 'side', label: tr('сбоку'), title: tr('Вид сбоку, вдоль Ox') },
];

/** The four quick looks of the drawing; the guided lesson names them by `id` (`normal` for the first). */
const DISPLAY_PRESETS: {
  id: string;
  label: string;
  title: string;
  flags: ViewportFlags;
}[] = [
  {
    id: 'default',
    label: tr('По умолчанию'),
    title: tr('Исходный вид: подписи, грани, невидимые линии, оси и сетка'),
    flags: { labels: true, coords: false, dashed: true, faces: true, axes: true, grid: true, unitVectors: false, axisNumbers: false },
  },
  {
    id: 'clean',
    label: tr('Чистый чертёж'),
    title: tr('Фигура с подписями и невидимыми линиями, без координатной сетки'),
    flags: { labels: true, coords: false, dashed: true, faces: true, axes: false, grid: false, unitVectors: false, axisNumbers: false },
  },
  {
    id: 'coordinates',
    label: tr('Координатный'),
    title: tr('Показать координаты точек, оси и сетку'),
    flags: { labels: true, coords: true, dashed: true, faces: true, axes: true, grid: true, unitVectors: false, axisNumbers: true },
  },
  {
    id: 'wireframe',
    label: tr('Каркас'),
    title: tr('Снять заливку поверхностей и координатную сетку; останутся линии, точки и очерки тел'),
    flags: { labels: true, coords: false, dashed: true, faces: false, axes: false, grid: false, unitVectors: false, axisNumbers: false },
  },
];

/**
 * The sizes of the drawing, labelled for the teacher. The codes live in `scene/view.ts` and go
 * into the document; the words are chosen here, at display time — so the file stays
 * language-independent.
 */
const LABEL_SCALE_LABELS: Record<LabelScale, string> = {
  normal: tr('обычный'),
  large: tr('крупнее'),
  huge: tr('крупно'),
};

const LABEL_SCALE_TITLE = tr('Размер подписей, точек и линий на всех чертежах: крупнее — чтобы чертёж читался с последних парт');

export interface ViewMenuProps {
  /** The volumetric scene is on screen: only then there is a camera and a look to set. */
  withFigure: boolean;
  flags: ViewportFlags;
  /** The document's scale: the unit vectors i, j, k have a length only where a tick is a number of units. */
  scale: MeasureScale;
  sceneMeasures: boolean;
  labelScale: LabelScale;
  projection: Projection;
  stepReveal: StepReveal;
  /** Dashed hidden lines exist only for a figure that has been checked to be convex. */
  dashedAvailable: boolean;
  /** One unit is shorter than a readable arrow on the screen now: the unit vectors are not drawn though their switch is on. */
  unitVectorsShort?: boolean;
  closeRequested: boolean;
  onStandardView: (view: StandardView) => void;
  onPreset: (flags: ViewportFlags) => void;
  dispatch: (action: Action) => void;
}

/**
 * “View ▾” in the drawing's header: from where to look at the figure, how it is drawn and how
 * large its labels are. What is set here is prepared with the lesson and stays within reach
 * during the walkthrough, where the problem with the back row is noticed. The rarely changed
 * switches stand behind one disclosure so that the first things in the list are the ones that
 * are used every lesson.
 *
 * Without a volumetric figure on screen («фигура рядом» is off) some of the controls have
 * nothing to refer to — they are left out rather than shown in vain: labels, coordinates and
 * dashes are used by flat drawings regardless of whether a scene stands beside them.
 */
export function ViewMenu(props: ViewMenuProps): ReactNode {
  const { withFigure, flags, dispatch } = props;
  // Why the switch of the unit vectors cannot be pressed, in words: they ride on the axes and need a unit length.
  const unitVectorsReason = !unitVectorsAvailable(props.scale)
    ? tr('В масштабе a длина единичного вектора не задана')
    : !flags.axes
      ? tr('Векторы показываются вместе с осями: включите «Оси»')
      : null;
  // The numbers on the ticks are counted in units like the unit vectors, and ride on the axes the same way.
  const axisNumbersReason = !unitVectorsAvailable(props.scale)
    ? tr('В масштабе a засечки не подписываются числами')
    : !flags.axes
      ? tr('Числа стоят у осей: включите «Оси»')
      : null;
  const [more, setMore] = useState(false);
  const moreId = useId();
  return (
    <Popover
      label={
        <>
          {tr('Вид', [], undefined, 'view.menu')}
          <span aria-hidden="true"> ▾</span>
        </>
      }
      title={tr('Ракурс, оформление и подписи чертежа')}
      wide
      placement="below"
      practiceTarget="view-menu"
      closeRequested={props.closeRequested}
    >
      <div className="display-settings view-menu">
        {withFigure ? (
          <div className="display-settings__group">
            <span className="display-settings__title">{tr('Ракурс')}</span>
            <div className="view-menu__views">
              {STANDARD_VIEWS.map((view) => (
                <Button key={view.value} size="sm" onClick={() => props.onStandardView(view.value)} title={view.title}>
                  {view.label}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {withFigure ? (
          <div className="display-settings__group view-menu__looks">
            <span className="display-settings__title">{tr('Оформление')}</span>
            <div className="display-settings__presets">
              {DISPLAY_PRESETS.map((preset) => {
                const active = Object.entries(preset.flags).every(([key, value]) => flags[key as keyof ViewportFlags] === value);
                return (
                  <Button
                    key={preset.id}
                    practiceTarget={preset.id === 'default' ? 'normal' : preset.id}
                    size="sm"
                    active={active}
                    onClick={() => props.onPreset(preset.flags)}
                    title={preset.title}
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="display-settings__group">
          <span className="display-settings__title">{tr('Подписи')}</span>
          <Switch
            checked={flags.labels}
            onChange={(value) => dispatch({ type: 'set-flag', key: 'labels', value })}
            label={tr('Названия вершин')}
          />
          <Switch
            checked={flags.coords}
            onChange={(value) => dispatch({ type: 'set-flag', key: 'coords', value })}
            label={tr('Координаты')}
            disabled={!flags.labels}
            title={tr('Показывать координаты рядом с каждой точкой')}
          />
          {/* A size is written at the line being spoken about, not only in the column on the
              left: the back row does not read the column. Off until asked for: a selection is a
              question about the object, and the area of a face is usually the answer the class
              is looking for. */}
          {withFigure ? (
            <Switch
              checked={props.sceneMeasures}
              onChange={(value) => dispatch({ type: 'set-presentation', key: 'sceneMeasures', value: value })}
              label={tr('Длины и площади')}
              disabled={!flags.labels}
              title={tr(
                'Подписывать длину выбранного отрезка и площадь выбранной грани прямо в сцене. Обычно это и есть ответ задачи, поэтому по умолчанию подписи выключены',
              )}
            />
          ) : null}
          {/* There is one reason — «not visible from the back desk» — hence one step: it
              enlarges not only the letters but also the points, lines and arrows, and acts on
              all three drawings at once. The setting is prepared with the lesson and does not
              switch itself on when the walkthrough starts: the class must see the drawing the
              teacher prepared. */}
          <span className="display-settings__title">{tr('Размер')}</span>
          <Segmented
            value={props.labelScale}
            onChange={(scale) => dispatch({ type: 'set-presentation', key: 'labelScale', value: scale })}
            ariaLabel={tr('Размер чертежа')}
            options={LABEL_SCALES.map((value) => ({
              value,
              label: LABEL_SCALE_LABELS[value],
              title: LABEL_SCALE_TITLE,
            }))}
          />
        </div>

        <div className="display-settings__group">
          <Button
            variant="ghost"
            size="sm"
            className="view-menu__more"
            ariaExpanded={more}
            ariaControls={moreId}
            onClick={() => setMore(!more)}
          >
            <span aria-hidden="true">{more ? '▾' : '▸'}</span> {tr('Другие настройки')}
          </Button>
        </div>
        {/* Its groups flow into the list's columns like the ones above (`display: contents`). */}
        <div id={moreId} className="view-menu__rest" hidden={!more}>
          {withFigure ? (
            <div className="display-settings__group">
              <ExplainedTitle title={tr('Изображение фигуры')}>
                {tr('Параллельные рёбра остаются параллельными, как на рисунке в учебнике.')}
              </ExplainedTitle>
              <Switch
                checked={props.projection === 'parallel'}
                onChange={(value) => dispatch({ type: 'set-presentation', key: 'projection', value: value ? 'parallel' : 'perspective' })}
                label={tr('Параллельная проекция')}
                title={tr(
                  'Как в учебнике: параллельные прямые изображаются параллельными, середины отрезков — серединами. Выключено — перспектива, как видит глаз',
                )}
              />
            </div>
          ) : null}

          <div className="display-settings__group">
            <ExplainedTitle title={tr('Геометрия')}>
              {tr(
                'Без заливки остаётся каркас: точки ставятся на линии, круглое тело выбирается очерком, а дальние вершины и рёбра доступны насквозь. То же и во вкладке «Проекция».',
              )}
            </ExplainedTitle>
            <Switch
              checked={flags.dashed}
              onChange={(value) => dispatch({ type: 'set-flag', key: 'dashed', value })}
              label={tr('Невидимые линии — штриховые')}
              disabled={!props.dashedAvailable}
              title={
                props.dashedAvailable
                  ? tr('Невидимые рёбра и отрезки — штриховой линией, как на чертеже')
                  : tr('Штриховые линии доступны только для замкнутого выпуклого многогранника')
              }
            />
            {/* A fill belongs to a face and to a round body, and means one thing — that the
                body is opaque. So the switch is one and is always shown: it acts both in the
                scene and on the offset drawing, even when the task has no polyhedron at all. */}
            <Switch
              checked={flags.faces}
              onChange={(value) => dispatch({ type: 'set-flag', key: 'faces', value })}
              label={tr('Заливка поверхностей')}
              title={tr('Заливать грани и круглые тела: залитая поверхность непрозрачна и принимает щелчок')}
            />
          </div>

          {withFigure ? (
            <div className="display-settings__group">
              <span className="display-settings__title">{tr('Координатная система')}</span>
              <Switch checked={flags.axes} onChange={(value) => dispatch({ type: 'set-flag', key: 'axes', value })} label={tr('Оси')} />
              <Switch checked={flags.grid} onChange={(value) => dispatch({ type: 'set-flag', key: 'grid', value })} label={tr('Сетка')} />
              <Switch
                checked={flags.axisNumbers}
                disabled={axisNumbersReason !== null}
                onChange={(value) => dispatch({ type: 'set-flag', key: 'axisNumbers', value })}
                label={tr('Числа на осях')}
                title={axisNumbersReason ?? tr('Целые числа у засечек осей; чем теснее на экране, тем реже')}
              />
              {axisNumbersReason ? <p className="hint hint--tight">{axisNumbersReason}</p> : null}
              <Switch
                checked={flags.unitVectors}
                disabled={unitVectorsReason !== null}
                onChange={(value) => dispatch({ type: 'set-flag', key: 'unitVectors', value })}
                label={tr('Координатные векторы i, j, k')}
                title={unitVectorsReason ?? tr('Единичные векторы вдоль осей из начала координат')}
              />
              {unitVectorsReason ? <p className="hint hint--tight">{unitVectorsReason}</p> : null}
              {!unitVectorsReason && flags.unitVectors && props.unitVectorsShort ? (
                <p className="hint hint--tight" data-testid="unit-vectors-short">
                  {tr('Единица на экране слишком короткая, векторы i, j, k не показаны: приблизьте чертёж')}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="display-settings__group">
            <ExplainedTitle title={tr('Решение')}>
              {tr('Сначала заголовок шага и подсказки на чертеже, вычисление — следующим нажатием.')}
            </ExplainedTitle>
            <Switch
              checked={props.stepReveal === 'question'}
              onChange={(value) => dispatch({ type: 'set-presentation', key: 'stepReveal', value: value ? 'question' : 'full' })}
              label={tr('Шаг в два касания')}
            />
          </div>
        </div>
      </div>
    </Popover>
  );
}
