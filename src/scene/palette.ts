/** Единая палитра сцены и панелей: чтобы подсветка шага и подписи совпадали по цвету. */

export const PALETTE = {
  background: 0xf4f6fa,
  face: 0xa9c1de,
  edge: 0x33415a,
  drawn: 0xe07b1a,
  vertex: 0x1e293b,
  aux: 0x0f766e,
  axisX: 0xc2410c,
  axisY: 0x15803d,
  axisZ: 0x1d4ed8,
  grid: 0xc9d2e0,
  cue: {
    a: 0x2563eb,
    b: 0x7c3aed,
    result: 0xdc2626,
    aux: 0x64748b,
  },
  selection: 0xdc2626,
  hover: 0xf59e0b,
  /** Ореол вокруг точки, которую можно взять и перенести. */
  draggable: 0x0ea5e9,
} as const;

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
  { key: 'green', label: 'зелёный', value: PALETTE.axisY },
  { key: 'dark', label: 'тёмный', value: PALETTE.edge },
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

/** CSS-строка того же цвета — для подписей и легенды в панелях. */
export function cssColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}
