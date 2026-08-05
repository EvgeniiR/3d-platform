/**
 * Выбор точки по экрану, а не по объёму.
 *
 * Невидимая сфера вокруг вершины растёт вместе с фигурой, поэтому на отдалении зона
 * попадания сжималась до полутора десятков пикселей: у доски палец в неё не попадал,
 * и вместо переноса точки сцена поворачивалась. Экранный радиус от масштаба фигуры
 * не зависит и задаётся видом указателя — 10 px мыши, 20 px пальцу.
 */

export interface ScreenCandidate {
  id: string;
  /** Положение точки на экране в CSS-пикселях относительно канваса. */
  x: number;
  y: number;
  /** Глубина в системе камеры: чем меньше, тем ближе к зрителю. */
  depth: number;
  /** Закрыта ли точка телом фигуры — по обычному рейкасту. */
  occluded: boolean;
}

/**
 * Кого выбрать среди перекрывающихся зон.
 *
 * Порядок: сначала не закрытые телом, затем более близкие, затем более близкие
 * к указателю. Ничья разбирается по идентификатору, чтобы выбор не мигал между
 * совпавшими точками от кадра к кадру.
 */
export function choosePoint(
  candidates: readonly ScreenCandidate[],
  at: readonly [number, number],
  radius: number,
): string | null {
  let best: { candidate: ScreenCandidate; distance: number } | null = null;

  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.x - at[0], candidate.y - at[1]);
    if (distance > radius) continue;
    if (!best || better(candidate, distance, best.candidate, best.distance)) {
      best = { candidate, distance };
    }
  }

  return best?.candidate.id ?? null;
}

/** Глубины считаются равными в пределах этой доли: иначе выбор дрожит на ровном месте. */
const DEPTH_EPSILON = 1e-3;

function better(
  candidate: ScreenCandidate,
  distance: number,
  current: ScreenCandidate,
  currentDistance: number,
): boolean {
  if (candidate.occluded !== current.occluded) return !candidate.occluded;

  const depthGap = Math.abs(candidate.depth - current.depth);
  const scale = Math.max(Math.abs(candidate.depth), Math.abs(current.depth), 1);
  if (depthGap > scale * DEPTH_EPSILON) return candidate.depth < current.depth;

  if (Math.abs(distance - currentDistance) > 1e-9) return distance < currentDistance;
  return candidate.id < current.id;
}
