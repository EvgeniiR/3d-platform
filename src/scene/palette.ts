/** Единая палитра сцены и панелей: чтобы подсветка шага и подписи совпадали по цвету. */

/**
 * Оттенки, общие для обеих тем.
 *
 * Это сигнальные цвета — построенный отрезок, наведение, выбор, ореол знакомства, точка,
 * которую можно перенести, — и цвета подсказки шага решения. Они уже подобраны так, чтобы
 * различаться при протанопии и дейтеранопии и не сливаться друг с другом (см. `drawn`,
 * `axisX/Y/Z`, `selection`, `hover` ниже в истории палитры), а тест на контраст сравнивает
 * их с CSS-токенами `--cue-*`, которые от темы тоже не зависят (`statementAccent.test.ts`).
 * Заново подбирать их под тёмный фон означало бы удвоить этот разбор без надобности: все
 * они достаточно яркие и насыщенные, чтобы читаться и на светлом, и на тёмном холсте.
 */
const SHARED = {
  drawn: 0xe07b1a,
  /** Round solids are mathematical objects, not orange user constructions. */
  practice: 0xffa400,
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
 * Оттенки, которые меняются вместе с темой: фон сцены и цвета самой фигуры читаются
 * на светлом холсте иначе, чем на тёмном, и должны заново пройти тот же контрастный
 * разбор, что и текст площадки (`src/ui/contrast.test.ts`).
 */
const LIGHT_STRUCTURE = {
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
};

/**
 * Тёмная тема держит те же различия по светлоте между собой, что и светлая — только
 * перевёрнутые: то, что было тёмным на светлом фоне (рёбра, вершины, оси), становится
 * светлым на тёмном, а то, что уже было ярким сигнальным цветом (`SHARED`), не трогается.
 * `--scene-surface` в тёмной теме стилей хранит то же число, что `background` здесь —
 * `contrast.test.ts` и `palette.test.ts` держат оба места в соответствии друг другу.
 */
const DARK_STRUCTURE: typeof LIGHT_STRUCTURE = {
  background: 0x10192a,
  face: 0x5b82ad,
  edge: 0x9db3cf,
  solid: 0x22b8c7,
  vertex: 0xe8edf5,
  aux: 0x34d3ba,
  axisX: 0xf87171,
  axisY: 0x4ade80,
  axisZ: 0xa5b4fc,
  grid: 0x22304a,
};

export type ThemeName = 'light' | 'dark';

const THEMED_PALETTE: Record<ThemeName, typeof LIGHT_STRUCTURE> = {
  light: LIGHT_STRUCTURE,
  dark: DARK_STRUCTURE,
};

/**
 * Палитра — общий изменяемый объект, а не значение: сцена и оба плоских чертежа читают
 * `PALETTE.xxx` заново при каждой перестройке, а не запоминают число один раз при загрузке
 * модуля, поэтому смена темы меняет именно эти поля, не заменяя сам объект и не заставляя
 * никого, кто уже сделал `import { PALETTE }`, получать новую ссылку.
 */
export const PALETTE = { ...LIGHT_STRUCTURE, ...SHARED };

/** Переключает тему на месте: см. комментарий у `PALETTE`. */
export function setPaletteTheme(theme: ThemeName): void {
  Object.assign(PALETTE, THEMED_PALETTE[theme]);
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
  { key: 'default', label: 'обычный', value: PALETTE.drawn },
  { key: 'blue', label: 'синий', value: PALETTE.cue.a },
  { key: 'violet', label: 'фиолетовый', value: PALETTE.cue.b },
  { key: 'red', label: 'красный', value: PALETTE.cue.result },
  // Свои значения, а не PALETTE.axisY / PALETTE.edge: отрезок вдоль оси или рядом
  // с ребром фигуры не должен сливаться с ними в один и тот же цвет.
  { key: 'green', label: 'зелёный', value: 0x22c55e },
  { key: 'dark', label: 'тёмный', value: 0x57534e },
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
  if (!color || color === 'default') return kind === 'edge' ? PALETTE.edge : PALETTE.drawn;
  return (SEGMENT_COLORS.find((option) => option.key === color) as { value: number }).value;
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
