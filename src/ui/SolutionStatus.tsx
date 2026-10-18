import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { Button, Callout } from './atoms';

export interface SolutionStatusProps {
  computationPending?: boolean;
  computationError?: string | null;
  onRetryComputation?: () => void;
  solutionNameConflict?: { id: string; name: string } | null;
  onInspectNameConflict?: (pointId: string) => void;
}

/** A computing service failure never becomes a mathematical refusal. */
export function SolutionStatus({
  computationPending,
  computationError,
  onRetryComputation,
  solutionNameConflict,
  onInspectNameConflict,
}: SolutionStatusProps) {
  if (solutionNameConflict)
    return (
      <Callout kind="info" live="polite">
        <p>
          {tr(
            'В решении используется имя {{0}}, но так уже названа добавленная точка. Переименуйте или удалите эту точку, чтобы продолжить разбор.',
            [displayName(solutionNameConflict.name)],
          )}
        </p>
        {onInspectNameConflict ? (
          <Button onClick={() => onInspectNameConflict(solutionNameConflict.id)}>
            {tr('Открыть свойства точки {{0}}', [displayName(solutionNameConflict.name)])}
          </Button>
        ) : null}
      </Callout>
    );
  if (computationError)
    return (
      <Callout kind="error" live="polite">
        <p>{tr('Не удалось подготовить решение. Попробуйте ещё раз.')}</p>
        <Button onClick={onRetryComputation}>{tr('Повторить')}</Button>
      </Callout>
    );
  return computationPending ? (
    <p className="hint" role="status">
      {tr('Подготавливаем решение…')}
    </p>
  ) : null;
}
