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

/** CSS-строка того же цвета — для подписей и легенды в панелях. */
export function cssColor(value: number): string {
  return `#${value.toString(16).padStart(6, '0')}`;
}
