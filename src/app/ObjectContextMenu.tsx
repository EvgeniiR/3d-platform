/** The object menu: the actions of the object under the press, or of the drawing itself when the press missed. */

import { Fragment, type ReactNode, type RefObject } from 'react';
import { tr } from '../i18n/messages';
import type { MenuPlacement } from '../ui/menuPlacement';
import { Button } from '../ui/atoms';
import type { ProjectionBase } from '../geometry/project';
import type { FigureFace } from '../model/figure';
import { describeSelection, objectMenuActions, sceneMenuActions, sceneMenuTitle, type ObjectAction } from './objectActions';
import type { AppState } from './store';
import type { ContextMenuState } from './useObjectInteraction';

export function ObjectContextMenu({
  menu,
  menuRef,
  placement,
  state,
  faces,
  standingBase,
  sceneShown,
  foldAvailable,
  folded,
  onRun,
}: {
  menu: ContextMenuState;
  menuRef: RefObject<HTMLDivElement | null>;
  placement: MenuPlacement | null;
  state: AppState;
  faces: readonly FigureFace[];
  standingBase: ProjectionBase | null;
  sceneShown: boolean;
  foldAvailable: boolean;
  folded: boolean;
  onRun: (action: ObjectAction) => void;
}): ReactNode {
  return (
    <div
      ref={menuRef}
      className="scene-context-menu"
      role="menu"
      aria-label={tr('Действия с объектом')}
      aria-describedby="scene-context-menu-title"
      style={{ left: placement?.left ?? menu.x, top: placement?.top ?? menu.y }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
        if (items.length === 0) return;
        event.preventDefault();
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? items.length - 1
              : event.key === 'ArrowDown'
                ? (current + 1 + items.length) % items.length
                : (current - 1 + items.length) % items.length;
        items[next]?.focus();
      }}
    >
      {/* The menu names its object: the menu of vertex B₁ and the menu of vertex A must
              not look alike. The name is the one the inspector and the catalogue use. */}
      <p className="scene-context-menu__title" id="scene-context-menu-title">
        {menu.selection ? (describeSelection(state.scene, faces, menu.selection, state) ?? tr('Объект')) : sceneMenuTitle(menu.source)}
      </p>
      {(menu.selection
        ? objectMenuActions({ state, faces: faces, hit: menu.hit, projectionBase: standingBase, sceneShown }, menu.selection)
        : sceneMenuActions({
            state,
            source: menu.source,
            foldAvailable,
            folded,
          })
      ).map((action, index, list) => (
        <Fragment key={action.id}>
          {/* Destructive entries stand behind a rule: a hand travelling down the list
                  meets a deletion only after the ordinary actions have run out. Keyboard
                  traversal steps over it — menu entries are found by role="menuitem". */}
          {/* The group of actions over several objects is set off wherever it is
                  drawn, so that «с другим объектом» reads as a group and not as three
                  more entries of the object's own list. */}
          {list[index - 1]?.separatorAfter ||
          (action.several && !list[index - 1]?.several) ||
          (action.danger && !list[index - 1]?.danger) ? (
            <hr className="scene-context-menu__split" />
          ) : null}
          {/* A menu entry does not show toggle state: its own label says it —
                  «Убрать вписанную окружность», «Сложить». */}
          <Button
            role="menuitem"
            variant={action.danger ? 'danger' : 'ghost'}
            disabled={action.disabled}
            title={action.hint}
            onClick={() => onRun(action)}
          >
            {action.label}
          </Button>
        </Fragment>
      ))}
    </div>
  );
}
