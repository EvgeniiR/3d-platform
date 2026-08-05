/**
 * Согласование раскрытых шагов после пересчёта решения.
 *
 * Учитель раскрывает шаги по одному перед классом. Пересчёт — например, включение
 * единицы длины `a` — не должен сворачивать то, что уже показано: набор шагов при этом
 * меняется всего на нормировку масштаба в начале и возврат масштаба в конце.
 * Поэтому шаги сопоставляются по устойчивым id, а не по порядковым номерам.
 */

export interface StepProgress {
  /** Сколько шагов раскрыто — счётчик от начала списка. */
  revealed: number;
  activeStepId: string | null;
}

export interface Reconciled extends StepProgress {
  /**
   * Учитель потерял своё место в решении: исчез подсвеченный шаг или не осталось
   * ни одного из показанных. Об этом нужно сказать вслух.
   *
   * Само по себе исчезновение отдельного шага сообщением не сопровождается: выключая
   * единицу длины, учитель именно этого и добивается, а список шагов у него перед
   * глазами. Сообщение на каждый такой случай было бы шумом, а не помощью.
   */
  dropped: boolean;
}

export function reconcileProgress(
  previousIds: readonly string[],
  nextIds: readonly string[],
  progress: StepProgress,
): Reconciled {
  const shown = previousIds.slice(0, Math.max(0, progress.revealed));
  const positions = shown.map((id) => nextIds.indexOf(id)).filter((index) => index >= 0);

  // Раскрытый шаг не закрывается обратно: счётчик тянется до самого дальнего из тех,
  // что уже видели. Вставленный в начало шаг нормировки при этом просто сдвигает счёт.
  const revealed = positions.length > 0 ? Math.max(...positions) + 1 : 0;

  const activeStepId =
    progress.activeStepId !== null && nextIds.includes(progress.activeStepId) ? progress.activeStepId : null;

  const dropped =
    (progress.activeStepId !== null && activeStepId === null) || (shown.length > 0 && positions.length === 0);

  return { revealed, activeStepId, dropped };
}
