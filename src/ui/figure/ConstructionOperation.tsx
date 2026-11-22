/** A running contextual construction uses the drawing's same operand acceptance and command. */
import { useMemo, useState } from 'react';
import { tr } from '../../i18n/messages';
import { OperandNamePicker } from './OperandSelect';
import { catalogGroups } from '../../app/catalogGroups';
import type { collectingAction } from '../../app/multiObjectActions';
import { acceptsOperand, describeSelection } from '../../app/objectActions';
import { sameSelection, selectionKey, type SceneObjectSelection } from '../../app/selection';
import { comparisonBodyName } from '../../app/sceneComparison';
import { polyhedronFaceName } from '../../app/polyhedronFaces';
import { hiddenObjects, selectionAppearsAtStep } from '../../app/visibility';
import { Button } from '../atoms';
import type { FigurePanelProps } from './types';

export function ConstructionOperation(props: FigurePanelProps & { operation: NonNullable<ReturnType<typeof collectingAction>> }) {
  const [byName, setByName] = useState(false);
  const { operation } = props;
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
  const scene = props.state.scene;
  const owner = operation.request.polyhedronId;
  const hidden = hiddenObjects(props.state);
  const derivedFaces = operation.request.accepts.includes('polyhedron-face')
    ? props.polyhedra.flatMap((polyhedron) => {
        if (hidden.polyhedra.has(polyhedron.id) || (owner !== undefined && owner !== polyhedron.id)) return [];
        return polyhedron.faces.map((face) => {
          const selection = { kind: 'polyhedron-face' as const, polyhedronId: polyhedron.id, ids: [...face.ids] };
          return { title: polyhedronFaceName(scene, selection) ?? '', detail: null, selection, key: selectionKey(selection) };
        });
      })
    : [];
  const catalogueRows = [...groups.flatMap((group) => group.rows), ...derivedFaces];
  const name = (selection: SceneObjectSelection) =>
    (operation.request.choices ? comparisonBodyName(props.state.scene, selection) : null) ??
    describeSelection(props.state.scene, props.faces, selection, props.state);
  const eligible = operation.request.choices
    ? operation.request.choices.map((selection) => ({ key: selectionKey(selection), label: name(selection) ?? '', selection }))
    : catalogueRows
        .filter(
          (row) =>
            acceptsOperand(operation.request, row.selection, scene) &&
            !props.selections.some((selection) => sameSelection(selection, row.selection)),
        )
        .map((row) => ({ key: row.key, label: `${row.title}${row.detail ? ` · ${row.detail}` : ''}`, selection: row.selection }));
  const rows = eligible.filter(({ selection }) => selectionAppearsAtStep(props.state, selection) === null);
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
          <li key={index}>
            <span>{name(selection)}</span>
            {index > 0 ? (
              <Button size="sm" variant="ghost" onClick={() => props.onCorrectCollect?.(index)}>
                {tr('Изменить')}
              </Button>
            ) : null}
          </li>
        ))}
      </ol>
      <Button size="sm" ariaExpanded={byName} onClick={() => setByName(!byName)}>
        {tr('Выбрать по имени')}
      </Button>
      {byName ? (
        <OperandNamePicker
          options={rows.map((row) => ({ value: row.key, label: row.label }))}
          onPick={(key) => {
            const row = rows.find((row) => row.key === key);
            if (row) props.onCollectOperand?.(row.selection);
          }}
        />
      ) : null}
      {operation.request.atLeast !== undefined && props.selections.length >= operation.request.atLeast ? (
        <Button onClick={props.onFinishCollect}>{tr('Готово')}</Button>
      ) : null}
    </section>
  );
}
