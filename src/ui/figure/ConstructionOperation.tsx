/** A running contextual construction uses the drawing's same operand acceptance and command. */
import { useMemo, useState } from 'react';
import { tr } from '../../i18n/messages';
import { plainName } from '../../math/format';
import { catalogGroups } from '../../app/catalogGroups';
import { collectingAction } from '../../app/multiObjectActions';
import { acceptsOperand, describeSelection } from '../../app/objectActions';
import { sameSelection } from '../../app/selection';
import { Button } from '../atoms';
import type { FigurePanelProps } from './types';

export function ConstructionOperation(props: FigurePanelProps) {
  const [byName, setByName] = useState(false);
  const [query, setQuery] = useState('');
  const operation = props.collectingActionId
    ? collectingAction(
        { state: props.state, faces: props.faces, projectionBase: props.projectionBase },
        props.collectingActionId,
        props.selections,
      )
    : null;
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
    [props.state, props.resolved, props.circles, props.polyhedra, props.sections, props.bodies, props.faces, props.edges],
  );
  if (!operation) return null;
  const normalized = plainName(query.trim()).toLocaleLowerCase();
  const rows = groups
    .flatMap((group) => group.rows)
    .filter(
      (row) =>
        acceptsOperand(operation.request, row.selection) &&
        !props.selections.some((selection) => sameSelection(selection, row.selection)) &&
        plainName(`${row.title} ${row.detail}`).toLocaleLowerCase().includes(normalized),
    );
  return (
    <section className="construction-operation" aria-label={operation.request.title}>
      <div className="construction-operation__head">
        <strong>{operation.request.title}</strong>
        <Button size="sm" variant="ghost" onClick={props.onCancelCollect}>
          {tr('Отмена')}
        </Button>
      </div>
      <ol className="construction-operation__objects">
        {props.selections.map((selection, index) => (
          <li key={index}>{describeSelection(props.state.scene, props.faces, selection, props.state)}</li>
        ))}
      </ol>
      <p className="hint hint--tight" role="status">
        {operation.request.prompt} ·{' '}
        {operation.request.atLeast === undefined
          ? tr('{{0}} из {{1}}', [props.selections.length, operation.request.total])
          : tr('Выбрано {{0}}; нужно не менее {{1}}.', [props.selections.length, operation.request.atLeast])}
      </p>
      <Button size="sm" ariaExpanded={byName} onClick={() => setByName(!byName)}>
        {tr('Выбрать по имени')}
      </Button>
      {byName ? (
        <div className="construction-operand-picker">
          <input
            className="text-input"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={tr('Поиск объекта для построения')}
            placeholder={tr('Поиск объектов по имени')}
          />
          <div className="construction-operand-picker__options">
            {rows.map((row) => (
              <button type="button" key={row.key} onClick={() => props.onCollectOperand?.(row.selection)}>
                {row.title}
                {row.detail ? ` · ${row.detail}` : ''}
              </button>
            ))}
            {rows.length === 0 ? <p className="hint">{tr('Ничего не найдено.')}</p> : null}
          </div>
        </div>
      ) : null}
      {operation.request.atLeast !== undefined && props.selections.length >= operation.request.atLeast ? (
        <Button onClick={props.onFinishCollect}>{tr('Готово')}</Button>
      ) : null}
    </section>
  );
}
