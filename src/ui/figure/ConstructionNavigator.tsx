/** The inspector keeps access to the same catalog and semantic selection as the drawing. */
import { useMemo, useState } from 'react';
import { tr } from '../../i18n/messages';
import { catalogGroups } from '../../app/catalogGroups';
import { Button, Popover } from '../atoms';
import { CatalogGroupView } from './ObjectCatalog';
import type { FigurePanelProps } from './types';

export function ConstructionNavigator(props: FigurePanelProps) {
  const [query, setQuery] = useState('');
  const groups = useMemo(
    () =>
      catalogGroups({
        scene: props.state.scene,
        resolved: props.resolved,
        circles: props.circles,
        polyhedra: props.polyhedra,
        sections: props.sections,
        bodies: props.bodies,
        faces: props.faces,
        edges: props.edges,
        task: { taskKind: props.state.taskKind, slots: props.state.slots },
      }),
    [
      props.state.scene,
      props.resolved,
      props.circles,
      props.polyhedra,
      props.sections,
      props.bodies,
      props.faces,
      props.edges,
      props.state.taskKind,
      props.state.slots,
    ],
  );
  const filtered = groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => `${row.title} ${row.detail}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
    }))
    .filter((group) => group.rows.length > 0);
  return (
    <>
      {props.onAddToSelection ? (
        <Button
          size="sm"
          active={Boolean(props.addingToSelection)}
          onClick={() => props.onAddToSelection?.(!props.addingToSelection)}
          title={tr('Следующий объект, названный на чертеже или в списке, войдёт в выбор — как при Ctrl или Cmd + щелчке')}
        >
          {tr('Добавить к выбору')}
        </Button>
      ) : null}
      <Popover size="md" label={tr('Другой объект')} placement="below">
        <div className="construction-navigator">
          <input
            className="text-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={tr('Поиск объектов по имени')}
            aria-label={tr('Поиск объектов по имени')}
          />
          <div className="construction-navigator__list">
            {filtered.map((group) => (
              <CatalogGroupView
                key={group.id}
                group={group}
                state={props.state}
                dispatch={props.dispatch}
                selected={props.selections}
                onSelect={props.onSelect}
                onHover={props.onHover}
              />
            ))}
            {filtered.length === 0 ? <p className="hint">{tr('Ничего не найдено.')}</p> : null}
          </div>
        </div>
      </Popover>
    </>
  );
}
