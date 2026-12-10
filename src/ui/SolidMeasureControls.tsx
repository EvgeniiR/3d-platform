import type { Action, AppState } from '../app/store';
import { tr } from '../i18n/messages';
import { isSolidMeasureKind, solidMeasureRefusal, solidMeasureSupport, type SolidMeasureOptions } from '../solve/solidMeasureOptions';
import { taskTarget } from '../solve/types';
import { Button } from './atoms';

export function SolidMeasureControls({ state, dispatch }: { state: AppState; dispatch: (action: Action) => void }) {
  const { taskKind, scene, slots, solidMeasure } = state;
  if (!isSolidMeasureKind(taskKind)) return null;
  const support = solidMeasureSupport(scene, taskTarget(taskKind, slots));
  const lateral = solidMeasure?.surface === 'lateral';
  const quotient = solidMeasure?.divideByPi === true;
  const showLateral = taskKind === 'solid-surface-area' && (support.lateral || lateral);
  const showQuotient = support.divideByPi || quotient;
  if (!showLateral && !showQuotient) return null;
  const change = (wantLateral: boolean, wantQuotient: boolean) => {
    const options: SolidMeasureOptions = {
      ...(wantLateral ? { surface: 'lateral' } : {}),
      ...(wantQuotient ? { divideByPi: true } : {}),
    };
    dispatch({ type: 'set-solid-measure', options: wantLateral || wantQuotient ? options : null });
  };
  const refusal = solidMeasure && solidMeasureRefusal(taskKind, solidMeasure, support);
  return (
    <>
      <div className="solve-row" role="group" aria-label={tr('Искомая величина')}>
        {showLateral ? (
          <Button active={lateral} onClick={() => change(!lateral, quotient)}>
            {tr('Площадь боковой поверхности')}
          </Button>
        ) : null}
        {showQuotient ? (
          <Button active={quotient} onClick={() => change(lateral, !quotient)}>
            {tr('Разделить на π')}
          </Button>
        ) : null}
      </div>
      {refusal ? <p className="hint hint--tight">{refusal}</p> : null}
    </>
  );
}
