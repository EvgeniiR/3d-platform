import { tr } from '../../i18n/messages';
import { trRich } from '../trRich';
/** The callouts about the figure itself that the overview and the figure editor both show. */

import { type ReactNode, useState } from 'react';
import { pointName } from '../../model/sceneNames';
import type { FigureIssue } from '../../model/figure';
import { getTemplate } from '../../model/templates';
import { templateNativeSlots } from '../../model/templateNativeSlots';
import { figureFollowsTemplate } from '../../model/sceneTemplate';
import type { Scene } from '../../model/types';
import { describeLoss, isLossless, rebuildLoss, type Action, type AppState } from '../../app/store';
import { Button, Callout } from '../atoms';
import { ConfirmModal } from '../Modals';
import type { SceneObjectSelection } from '../../app/selection';

export function FigureEditedCallout({ state, dispatch }: { state: AppState; dispatch: (action: Action) => void }): ReactNode {
  const [lost, setLost] = useState<string | null>(null);
  const template = state.scene.template ? getTemplate(state.scene.template.id) : undefined;
  const native = template ? templateNativeSlots(template, state.scene) : null;
  // Older restores cleared the stored flag while retaining added vertices. Keep the
  // recovery action reachable for those documents, using the same exact provenance check.
  if (!state.figureEdited && (!native?.built.points.some((point) => point.role === 'vertex') || figureFollowsTemplate(state.scene)))
    return null;
  const restore = (): void => {
    const loss = rebuildLoss(state, state.templateId, state.scene.template?.params ?? state.templateParams);
    if (loss && !isLossless(loss)) setLost(describeLoss(loss));
    else dispatch({ type: 'restore-template' });
  };
  return (
    <Callout kind="warning">
      {tr('Вершины изменены вручную — фигура больше не совпадает с заготовкой.')}
      <div className="callout__action">
        <Button
          size="sm"
          onClick={restore}
          title={tr('Восстановить вершины заготовки и убрать добавленные вершины. Независимые построения останутся')}
        >
          {tr('Вернуть заготовку')}
        </Button>
      </div>
      {lost !== null ? (
        <ConfirmModal
          title={tr('Вернуть фигуру к заготовке?')}
          lost={lost}
          confirmLabel={tr('Вернуть заготовку')}
          onConfirm={() => dispatch({ type: 'restore-template' })}
          onClose={() => setLost(null)}
        />
      ) : null}
    </Callout>
  );
}

/**
 * Remarks about the figure with a jump to the offending vertex: saying «вершина D лежит внутри
 * оболочки» (vertex D lies inside the hull) and not letting the teacher open it means leaving
 * the teacher to look for it alone.
 */
export function FigureIssueList({
  issues,
  scene,
  onSelect,
}: {
  issues: readonly FigureIssue[];
  scene: Scene;
  onSelect: (selection: SceneObjectSelection) => void;
}): ReactNode {
  if (issues.length === 0) return null;
  return (
    <>
      {issues.map((issue) => (
        <Callout
          key={`${issue.code}:${issue.message}`}
          kind={issue.severity === 'error' ? 'error' : issue.code === 'insufficient-vertices' ? 'info' : 'warning'}
        >
          {issue.message}
          {issue.pointIds && issue.pointIds.length > 0 ? (
            <div className="callout__action">
              {issue.pointIds.map((id) => (
                <Button key={id} size="sm" onClick={() => onSelect({ kind: 'point', id })}>
                  {trRich('Открыть {{0}}', [pointName(scene, id)])}
                </Button>
              ))}
            </div>
          ) : null}
        </Callout>
      ))}
    </>
  );
}
