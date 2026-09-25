/** One palette for the scene and the panels, so a step's highlight and its labels match. */

/**
 * Hues shared by both themes.
 *
 * The bright signal colours — a constructed segment, hover, selection, the practice halo, a
 * point that can be dragged — are saturated and light enough to hold on either canvas: each
 * clears 4.5:1 against the dark one and keeps the distance to its neighbours it has on the
 * light one. The step cue colours are not among them (see `THEMED`).
 */
const SHARED = {
  /**
   * Every segment the teacher constructs. A shade deeper than the bright orange it replaced
   * (#e07b1a), which stood at 2.8:1 against the light canvas — below the 3:1 a line that
   * carries meaning needs, and the first to wash out on a projector. The deeper shade also
   * sits further from `hover` and `practice` for a red-green deficient eye.
   */
  drawn: 0xd06e12,
  practice: 0xffa400,
  /**
   * Лаймовый, а не соседний оттенок красного: рядом с `cue.result` любой розовый
   * или алый почти сливался с ним по светлоте, различить их выручал бы только тон
   * в 10-15°, а не хватало бы и его. Ореол выбора теперь не в тёплой части круга вовсе.
   */
  selection: 0x84cc16,
  /**
   * Жёлтый, а не оранжевый: рядом с `axisX` и `drawn` тот же тёплый тон терялся.
   * Не самый яркий жёлтый: тот слишком светлел на фоне сцены и терял контраст.
   */
  hover: 0xeab308,
  /** Ореол вокруг точки, которую можно взять и перенести. */
  draggable: 0x0ea5e9,
};

/**
 * Hues that change with the theme: the canvas, the figure itself, the axes, and the cue
 * colours of a solution step.
 *
 * The cue colours belong here because the light set is tuned against a light canvas: its
 * blue and violet sit at 3.1–3.4:1 against the dark one, the first lines a projector would
 * lose. `--cue-*` in `styles.css` carries the same numbers per theme, and
 * `statementAccent.test.ts` holds each CSS set to its palette.
 */
const LIGHT = {
  /** Тот же цвет, что и `--scene-surface` в стилях: с ним сливается активная вкладка. */
  background: 0xf4f6fa,
  face: 0xa9c1de,
  edge: 0x33415a,
  /** Round solids are mathematical objects, not orange user constructions. */
  solid: 0x0e7490,
  vertex: 0x1e293b,
  aux: 0x0f766e,
  /**
   * Тёмный, приглушённый ржавый, а не тот же оранжевый, что `drawn`: при протанопии
   * и дейтеранопии (~8% мужчин) их прежняя пара почти сливалась — цвет держал
   * различие только тоном, а именно тон и подводит при красно-зелёной слепоте.
   * Разница в светлоте здесь выручает даже там, где оттенок уже не помогает.
   */
  axisX: 0x7c2d12,
  axisY: 0x15803d,
  /** Тёмный индиго, а не тот же синий, что `cue.a`: ось — фон, а не подсказка шага,
   *  и почти неотличимым синим их было не развести. */
  axisZ: 0x312e81,
  grid: 0xc9d2e0,
  cue: {
    a: 0x2563eb,
    b: 0x7c3aed,
    /** Малиновый, а не тот же красный, что `--danger` в стилях: подсказка «ответ» —
     *  не сообщение об ошибке, и в цвете это не должно читаться одинаково. */
    result: 0xe11d48,
    /** Приглушённый: держит плоскость проекции и прочий фон шага не громче фигуры. */
    aux: 0x64748b,
    /** Отдельный от `aux`: тем же серым красили и объект, на который наведена ссылка
     *  в условии, — а фигура и так серо-голубая, такая подсветка на ней терялась. */
    focus: 0xc026d3,
  },
  /** The two segment colours of `SEGMENT_COLORS` that are not cue colours. */
  segment: {
    /**
     * Emerald rather than the bright #22c55e it replaced (2.1:1 against the light canvas):
     * dark enough for 3:1, and leaning to blue-green so that darkening it did not walk it
     * onto the Y axis or, for a deuteranope, onto `cue.result`.
     */
    green: 0x059669,
    /** The neutral ink: near-black on the light canvas. */
    neutral: 0x57534e,
  },
};

/**
 * The dark theme keeps the light one's differences in lightness, inverted: what was dark on
 * the light canvas (edges, vertices) turns light on the dark one. `--scene-surface` in the
 * dark block of the stylesheet holds the same number as `background` here —
 * `contrast.test.ts` and `palette.test.ts` keep the two in step.
 */
const DARK: typeof LIGHT = {
  background: 0x10192a,
  face: 0x5b82ad,
  edge: 0x9db3cf,
  solid: 0x22b8c7,
  vertex: 0xe8edf5,
  aux: 0x34d3ba,
  /**
   * Muted rather than bright: an axis is background, and a light red X axis stood almost on
   * top of `cue.result` — the answer's colour. Lower lightness keeps all three apart from
   * the cue colours for a red-green deficient eye too, the way the light triad is kept apart
   * from `drawn`.
   */
  axisX: 0xb45a32,
  axisY: 0x2f9458,
  axisZ: 0x7078d0,
  grid: 0x22304a,
  cue: {
    /**
     * The first object is the darker blue and the second the light lavender, not two
     * equally light tints: blue and violet of one lightness collapse into one colour for a
     * deuteranope, and on the light theme that pair relies on hue alone. Here the lightness
     * difference carries it (4.8:1 and 9.5:1 against the canvas).
     */
    a: 0x3b82f6,
    b: 0xc4b5fd,
    result: 0xfb7185,
    aux: 0x8391a7,
    focus: 0xe879f9,
  },
  segment: {
    green: 0x22c55e,
    /** The neutral ink stays the colour that stands out least from the page: light grey here. */
    neutral: 0xd6d3d1,
  },
};

export type ThemeName = 'light' | 'dark';

const THEMED: Record<ThemeName, typeof LIGHT> = { light: LIGHT, dark: DARK };

/**
 * Палитра — общий изменяемый объект, а не значение: сцена и оба плоских чертежа читают
 * `PALETTE.xxx` заново при каждой перестройке, а не запоминают число один раз при загрузке
 * модуля, поэтому смена темы меняет именно эти поля, не заменяя сам объект и не заставляя
 * никого, кто уже сделал `import { PALETTE }`, получать новую ссылку.
 */
export const PALETTE = { ...LIGHT, ...SHARED };

/** The palette of a theme without switching to it — for checks that compare the two. */
export function themePalette(theme: ThemeName): typeof PALETTE {
  return { ...THEMED[theme], ...SHARED };
}

/** Переключает тему на месте: см. комментарий у `PALETTE`. */
export function setPaletteTheme(theme: ThemeName): void {
  Object.assign(PALETTE, THEMED[theme]);
}

export type CueColorKey = keyof typeof PALETTE.cue;

/**
 * Цвета, которыми учитель размечает отрезки и векторы. Набор нарочно короткий и взят
 * из той же палитры, что и остальная площадка: эти цвета уже проверены на проекторе
 * и на белом фоне, а свободная пипетка легко даёт линию, которую с задней парты не видно.
 *
 * В сцену и в файл идёт **имя** цвета, а не код: палитру можно перенастроить в одном
 * месте, а сохранённая задача остаётся читаемой.
 */
export const SEGMENT_COLORS = [
  { key: 'default', label: 'обычный' },
  { key: 'blue', label: 'синий' },
  { key: 'violet', label: 'фиолетовый' },
  { key: 'red', label: 'красный' },
  // Свои значения, а не PALETTE.axisY / PALETTE.edge: отрезок вдоль оси или рядом
  // с ребром фигуры не должен сливаться с ними в один и тот же цвет.
  { key: 'green', label: 'зелёный' },
  // Stored as `dark`, the code it has always had; the label names what it is on both
  // themes — near-black ink on the light canvas, light grey on the dark one.
  { key: 'dark', label: 'серый' },
] as const;

export type SegmentColor = (typeof SEGMENT_COLORS)[number]['key'];

export function isSegmentColor(value: unknown): value is SegmentColor {
  return SEGMENT_COLORS.some((color) => color.key === value);
}

/**
 * Цвет отрезка. Без выбранного цвета линия остаётся цвета своего вида — ребро тёмным,
 * построенный отрезок оранжевым, — поэтому у нетронутой фигуры ничего не меняется.
 */
export function segmentColor(kind: 'edge' | 'drawn', color?: SegmentColor): number {
  switch (color) {
    case undefined:
    case 'default': return kind === 'edge' ? PALETTE.edge : PALETTE.drawn;
    // The value is read from the palette at the call, not captured at import: the cue
    // colours and the neutral ink change with the theme.
    case 'blue': return PALETTE.cue.a;
    case 'violet': return PALETTE.cue.b;
    case 'red': return PALETTE.cue.result;
    case 'green': return PALETTE.segment.green;
    case 'dark': return PALETTE.segment.neutral;
  }
}

/** Default bodies have their own colour; an explicit teacher choice still wins. */
export function bodyColor(color?: SegmentColor): number {
  if (!color || color === 'default') return PALETTE.solid;
  return segmentColor('drawn', color);
}

/** CSS-строка того же цвета — для подписей и легенды в панелях. */
export function cssColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}
