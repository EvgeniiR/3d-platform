/**
 * Кадр плоского чертежа: что из него видно и в каком масштабе.
 *
 * Общее для развёртки и выносного чертежа. Оба показывают чертёж в SVG с `viewBox`,
 * оба дают его двигать и масштабировать и оба держат поверх него плавающие группы
 * кнопок — «+ − вписать» сверху, переключатели подписей снизу.
 *
 * Отсюда и правило посадки. «Вписать» — это обещание показать чертёж целиком, а
 * целиком он виден только тогда, когда ни один его край не ушёл под эти группы:
 * подпись угловой вершины, накрытая кнопкой, читается как «B(B₁» без скобки, и
 * ничем, кроме как отодвинув чертёж, этого не видно. Прежняя посадка считала поле
 * долей от размера чертежа и о кнопках не знала вовсе: доля живёт в координатах
 * чертежа, а кнопки занимают неизменные экранные точки, и совпадали они только при
 * подходящих пропорциях окна.
 *
 * Поэтому посадка считается в точках экрана: берётся всё нарисованное, включая
 * подписи, и вписывается в ту часть холста, которую не занимают кнопки.
 *
 * Две вещи при этом обязаны выполняться точно, и обе — не про размер, а про место.
 *
 * Середина холста — это середина чертежа. Щелчок в центр холста должен попадать в
 * центр грани, а не рядом: привязка «центр грани» узкая, и промах в пару десятков
 * точек уводит её в привязку к четвертям. Поэтому центр кадра берётся от геометрии,
 * а подписи и кнопки остаются условием на размер: кадр растёт, пока не вместит всё
 * измеренное, но не сдвигается ради этого вбок. Подписи стоят несимметрично —
 * «A(A₁)» тянется вправо от своей вершины, — и центрировать кадр по ним значит
 * сдвинуть чертёж на ширину подписи.
 *
 * «Вписать» на неизменном чертеже даёт один и тот же кадр. Мешает этому то, что
 * `getBBox` у `<text>` не инвариантен к масштабу: очертания глифов считаются по
 * растру устройства, и то же слово при другом зуме меряется на доли процента иначе
 * (геометрия — полигоны, линии, дуги — меряется бит-в-бит одинаково). Поэтому обмер
 * делается один раз на чертёж и притом на заранее известном кадре, а не на том,
 * который случайно показан в этот момент.
 *
 * An overlay drawer changes what «the canvas» means. In presentation the task column comes
 * over the drawing without resizing it, and a fit into the whole pane would leave half of a
 * step's triangle under the drawer. So a fit takes the part of the canvas the drawers leave
 * (`drawerCover`): the middle of that strip is the middle of the drawing, and the drawing
 * fits the strip's width. The canvas box itself does not change, so opening or closing a
 * drawer does not refit by itself — as with the scene's camera — and the next fit, a press
 * of «вписать» or a new drawing, takes the drawers as they are then.
 */

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { drawerCover, NO_COVER, type SideCover } from './drawerCover';

/** Кадр чертежа — то, что попадает в `viewBox` его SVG. */
export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Прямоугольник в точках экрана, отсчитанный от левого верхнего угла холста. */
export interface StageRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Плавающая группа кнопок и край холста, к которому она прижата. */
export interface FloatingControl extends StageRect {
  side: 'top' | 'bottom';
}

/** Поле от края холста — то же, с каким стоят от края сами группы кнопок. */
const MARGIN = 8;

/**
 * The least share of the canvas a drawer must leave for a fit to aim into it; below it the
 * strip is a sliver, and the drawing is fitted to the whole canvas as if nothing covered it.
 */
const LEAST_VISIBLE_SHARE = 0.25;

/**
 * The strip of the canvas a fit aims into: what the drawers leave, or the whole canvas when
 * they leave too little to draw in.
 */
export function visibleStrip(width: number, cover: SideCover): { left: number; width: number } {
  const left = Math.max(0, cover.left);
  const rest = width - left - Math.max(0, cover.right);
  return rest >= width * LEAST_VISIBLE_SHARE && rest > 0 ? { left, width: rest } : { left: 0, width };
}

/**
 * Кадр, в котором нарисованное видно целиком, не заходит под кнопки и стоит по центру.
 *
 * `centre` — середина геометрии в координатах чертежа: она и станет серединой холста.
 * `ink` — всё нарисованное вместе с подписями; отсюда берётся только размер. `stage` —
 * размер холста в точках экрана, `controls` — прямоугольники плавающих групп,
 * отсчитанные от угла холста.
 *
 * Кнопки стоят по углам, а не сплошной полосой, поэтому поле под них отводится не
 * всегда: сперва чертёж вписывается в холст с обычным полем, а затем полоса растёт
 * только тогда, когда кнопка действительно накрыла чертёж. Растёт она с обеих сторон
 * сразу — иначе безопасная область съедет с середины холста и утащит за собой чертёж.
 * Обход конечен: каждая кнопка добавляет не больше одного шага, а после её шага
 * чертёж от неё уже отодвинут.
 *
 * `cover` is what an overlay drawer takes of the canvas's width from each edge: the
 * drawing is then fitted into the strip that remains (`visibleStrip`), centred on its
 * middle. The frame still spans the whole canvas, so the drawing under the drawer is
 * there when it closes.
 */
export function fitFrame(
  centre: { x: number; y: number },
  ink: ViewBox,
  stage: { width: number; height: number },
  controls: readonly FloatingControl[],
  cover: SideCover = NO_COVER,
): ViewBox {
  const reach = reachAbout(centre, ink);
  const strip = visibleStrip(stage.width, cover);
  let side = { x: MARGIN, y: MARGIN };
  let frame = frameAbout(centre, reach, stage, side, strip);
  for (let pass = 0; pass <= controls.length; pass += 1) {
    const grown = clearOfControls(side, inkOnStage(ink, frame, stage), stage, controls);
    if (!grown) break;
    side = grown;
    frame = frameAbout(centre, reach, stage, side, strip);
  }
  return frame;
}

/** Где нарисованное окажется на холсте, если показать его этим кадром. */
export function inkOnStage(ink: ViewBox, frame: ViewBox, stage: { width: number }): StageRect {
  const scale = stage.width / frame.w;
  const left = (ink.x - frame.x) * scale;
  const top = (ink.y - frame.y) * scale;
  return { left, top, right: left + ink.w * scale, bottom: top + ink.h * scale };
}

/**
 * Насколько далеко нарисованное уходит от центра — по самой дальней стороне.
 *
 * Центр задан геометрией, а подписи вокруг него несимметричны, поэтому вместить надо
 * не ширину нарисованного, а удвоенный вылет в худшую сторону: кадр симметричен
 * относительно центра, и более короткая сторона получает столько же места, сколько
 * длинная. Это и есть цена того, что середина холста осталась серединой чертежа.
 */
function reachAbout(centre: { x: number; y: number }, ink: ViewBox): { x: number; y: number } {
  return {
    x: Math.max(centre.x - ink.x, ink.x + ink.w - centre.x, 1e-9),
    y: Math.max(centre.y - ink.y, ink.y + ink.h - centre.y, 1e-9),
  };
}

/**
 * Кадр вокруг центра: холст целиком, поля с обеих сторон одинаковые. The centre stands at
 * the middle of `strip` — the canvas, or the part of it a drawer leaves — and the reach
 * fits the strip's width.
 */
function frameAbout(
  centre: { x: number; y: number },
  reach: { x: number; y: number },
  stage: { width: number; height: number },
  side: { x: number; y: number },
  strip: { left: number; width: number } = { left: 0, width: stage.width },
): ViewBox {
  // Поля не съедают холст целиком: кнопок бывает больше, чем места под них — в узком
  // окне обе полосы разом выше холста, — и тогда чертёж лучше показать мельче, чем
  // не показать вовсе.
  const safeW = Math.max(strip.width - 2 * side.x, strip.width * 0.25);
  const safeH = Math.max(stage.height - 2 * side.y, stage.height * 0.25);
  const scale = Math.min(safeW / (2 * reach.x), safeH / (2 * reach.y));
  const w = stage.width / scale;
  const h = stage.height / scale;
  // Кадр покрывает холст целиком и повторяет его пропорции, поэтому `meet` ничего не
  // добавляет от себя, а середина полосы приходится ровно на центр чертежа.
  const middle = strip.left + strip.width / 2;
  return { x: centre.x - middle / scale, y: centre.y - h / 2, w, h };
}

/** Поля, отодвигающие чертёж от кнопок, которые его накрыли. Ничего не накрыли — null. */
function clearOfControls(
  side: { x: number; y: number },
  ink: StageRect,
  stage: { height: number },
  controls: readonly FloatingControl[],
): { x: number; y: number } | null {
  let grown = side;
  for (const control of controls) {
    if (ink.right <= control.left || ink.left >= control.right) continue;
    if (ink.bottom <= control.top || ink.top >= control.bottom) continue;
    const needed = control.side === 'top'
      ? control.bottom + MARGIN
      : stage.height - control.top + MARGIN;
    if (needed > grown.y) grown = { ...grown, y: needed };
  }
  return grown === side ? null : grown;
}

/**
 * Всё нарисованное на чертеже, включая подписи: их края и уходят под кнопки.
 *
 * Меряется на заданном кадре, а не на том, который показан сейчас. `getBBox` у текста
 * зависит от масштаба отрисовки — очертания глифов берутся из растра, — и обмер того же
 * чертежа при другом зуме отличается на доли процента. Само по себе это меньше пикселя,
 * но «вписать» обязано давать один и тот же кадр, поэтому масштаб обмера фиксируется:
 * кадр подставляется в разметку, снимается замер и разметка возвращается как была.
 * Всё это происходит внутри одного слоя раскладки, до отрисовки, и на экран промежуточное
 * состояние не попадает.
 */
function inkOf(svg: SVGSVGElement, at: ViewBox): ViewBox | null {
  const shown = svg.getAttribute('viewBox');
  svg.setAttribute('viewBox', `${at.x} ${at.y} ${at.w} ${at.h}`);
  // Оформление холста не считается нарисованным. `getBBox` меряет всех потомков без
  // разбора, а элемент с `data-ink="none"` — не чертёж, а бумага под ним: клетчатая сетка
  // наброска нарочно выходит за кадр, чтобы не обрываться у края холста, и если бы она шла
  // в обмер, «вписать» вписывало бы кадр в им же нарисованную сетку и отъезжало бы от
  // чертежа с каждым разом.
  const decoration = svg.querySelectorAll<SVGElement>('[data-ink="none"]');
  for (const node of decoration) node.style.display = 'none';
  const box = svg.getBBox();
  for (const node of decoration) node.style.removeProperty('display');
  if (shown === null) svg.removeAttribute('viewBox');
  else svg.setAttribute('viewBox', shown);
  return box.width > 0 && box.height > 0
    ? { x: box.x, y: box.y, w: box.width, h: box.height }
    : null;
}

/** Середина чертежа: её и получает середина холста. */
function centreOf(box: ViewBox): { x: number; y: number } {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/** Плавающие группы кнопок этого чертежа — в точках, отсчитанных от угла холста. */
function floatingControls(svg: SVGSVGElement): FloatingControl[] {
  const host = svg.parentElement;
  if (!host) return [];
  const stage = svg.getBoundingClientRect();
  const found: FloatingControl[] = [];
  for (const row of host.querySelectorAll('.canvas-overlay')) {
    const side = row.classList.contains('canvas-overlay--bottom') ? 'bottom' : 'top';
    for (const group of row.querySelectorAll('.overlay-group')) {
      const box = group.getBoundingClientRect();
      // Пустая группа-распорка занимает нулевой прямоугольник и ничего не накрывает.
      if (box.width < 1 || box.height < 1) continue;
      found.push({
        side,
        left: box.left - stage.left,
        top: box.top - stage.top,
        right: box.right - stage.left,
        bottom: box.bottom - stage.top,
      });
    }
  }
  return found;
}

/** Кадр чертежа и то, чем его меняют. */
export interface FlatView {
  /** Что показано сейчас; null — рисовать нечего. */
  box: ViewBox | null;
  /** Кадр, выставленный руками: перетаскивание и масштаб. */
  setBox: Dispatch<SetStateAction<ViewBox | null>>;
  /** Показать чертёж целиком. */
  fit: () => void;
  /** The frame the last fit set, kept after the frame is moved by hand: the text size is read from it. */
  fitted: ViewBox | null;
  /**
   * The drawn text changed size, so the drawing is measured again; a frame set by hand stays.
   * `useReadableFont` calls it.
   */
  remeasure: (key: number) => void;
}

/**
 * Состояние кадра одного плоского чертежа.
 *
 * `content` — чертёж в его собственных координатах: середина берётся отсюда, и отсюда
 * же берётся размер, пока холста ещё нет и мерить нечего. Смена `content` означает
 * новый чертёж, и его показывают целиком: прежний масштаб относился к прежней фигуре.
 */
export function useFlatView(
  svgRef: RefObject<SVGSVGElement | null>,
  content: ViewBox | null,
): FlatView {
  const [box, setBox] = useState<ViewBox | null>(content);
  /** Кадр, выставленный последней посадкой: по нему видно, трогали ли кадр после неё. */
  const fitted = useRef<ViewBox | null>(null);
  const [fittedBox, setFittedBox] = useState<ViewBox | null>(null);
  const shown = useRef<ViewBox | null>(box);
  shown.current = box;
  /**
   * Обмер чертежа — свойство самого чертежа, а не текущего кадра, поэтому делается он
   * раз на чертёж. Мерить заново на каждую посадку значит получать каждый раз слегка
   * другой ответ: масштаб к тому времени уже другой, а очертания текста от масштаба
   * зависят.
   */
  const measured = useRef<{ of: ViewBox | null; ink: ViewBox | null; key: number }>({ of: null, ink: null, key: 0 });
  /** The size class of the text the drawing carries now; a measurement made at another one is stale. */
  const textKey = useRef(0);

  const fit = useCallback(() => {
    const svg = svgRef.current;
    const stage = svg?.getBoundingClientRect();
    if (!content || !svg || !stage || stage.width <= 1 || stage.height <= 1) {
      fitted.current = content;
      setFittedBox(content);
      setBox(content);
      return;
    }
    if (measured.current.of !== content || measured.current.key !== textKey.current) {
      measured.current = { of: content, ink: inkOf(svg, content), key: textKey.current };
    }
    const frame = fitFrame(
      centreOf(content),
      measured.current.ink ?? content,
      stage,
      floatingControls(svg),
      drawerCover(svg),
    );
    fitted.current = frame;
    setFittedBox(frame);
    setBox(frame);
  }, [content, svgRef]);

  // Посадка до отрисовки кадра, а не после: холст уже разложен, и мерить есть что,
  // а обычный эффект показал бы один кадр старой посадки и дёрнул бы чертёж.
  useLayoutEffect(fit, [fit]);

  // Размер холста задан раскладкой, а посадка записана в точках экрана: изменилась
  // раскладка — прежний кадр к холсту больше не относится. Кадр, выставленный руками,
  // при этом не трогаем: его выбрал человек и знает, на что смотрит.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (sameBox(shown.current, fitted.current)) fit();
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [fit, svgRef]);

  const remeasure = useCallback((key: number) => {
    if (textKey.current === key) return;
    textKey.current = key;
    if (sameBox(shown.current, fitted.current)) fit();
  }, [fit]);

  return { box, setBox, fit, fitted: fittedBox, remeasure };
}

function sameBox(a: ViewBox | null, b: ViewBox | null): boolean {
  if (!a || !b) return a === b;
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/**
 * The least size, in screen pixels, of the smallest text on a flat drawing: an edge length, a
 * ratio, a mark beside a vertex. The text is set in the drawing's own units, so a sheet that is
 * fitted small on a notebook screen drew them at about nine pixels.
 */
export const MIN_ANNOTATION_PX = 12;

/**
 * How many screen pixels one unit of the drawing takes at the frame shown: the `meet` scale
 * of the svg's box into its canvas. `null` until the canvas has been measured.
 */
export function useScreenScale(svgRef: RefObject<SVGSVGElement | null>, box: ViewBox | null): number | null {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const read = (): void => {
      const rect = svg.getBoundingClientRect();
      setSize((current) => (current && Math.abs(current.width - rect.width) < 0.5 && Math.abs(current.height - rect.height) < 0.5
        ? current : { width: rect.width, height: rect.height }));
    };
    read();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(read);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [svgRef]);
  if (!size || !box || box.w <= 0 || box.h <= 0 || size.width <= 1 || size.height <= 1) return null;
  return Math.min(size.width / box.w, size.height / box.h);
}

/**
 * The font size, in drawing units, of text whose designed size is `font` and which stands at
 * `ratio` of it: raised so that it is never under `MIN_ANNOTATION_PX` on the screen. A large
 * label size already clears the floor and is left as it is.
 */
export function readableFont(font: number, ratio: number, screenScale: number | null): number {
  if (!screenScale) return font;
  return Math.max(font, MIN_ANNOTATION_PX / (ratio * screenScale));
}

/**
 * The readable font of a flat drawing, and the refit its growth needs.
 *
 * The floor makes the font depend on the scale the frame is shown at, and the fit measures the
 * ink with the labels at the font they have then: a fit made before the floor applied reserved
 * room for labels of the designed size, and the raised ones reached under the floating
 * controls. So each change of the font — quantised to a percent, so that the pass settles —
 * measures the drawing again and fits it again, unless the frame was set by hand. The font only
 * grows as the frame shrinks and the frame only shrinks as the font grows, so the passes end.
 */
export function useReadableFont(
  svgRef: RefObject<SVGSVGElement | null>,
  view: FlatView,
  designed: number,
  ratio: number,
): number {
  // The scale of the fitted frame, not of the one shown: a fit made after a zoom by hand has to
  // see the same text as the fit before it, or the same drawing would be fitted differently
  // from one press of «вписать» to the next.
  const screenScale = useScreenScale(svgRef, view.fitted);
  const font = readableFont(designed, ratio, screenScale);
  const key = font > 0 ? Math.round(Math.log(font) * 100) : 0;
  const { remeasure } = view;
  // The labels are in the layout with the new size by the time this runs, so the measure sees them.
  useLayoutEffect(() => remeasure(key), [remeasure, key]);
  return font;
}
