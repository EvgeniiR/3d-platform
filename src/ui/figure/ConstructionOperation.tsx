/** A running contextual construction uses the drawing's same operand acceptance and command. */
import { useMemo, useState } from 'react';
import { tr } from '../../i18n/messages';
import { OperandNamePicker } from './OperandSelect';
import { catalogGroups } from '../../app/catalogGroups';
import type { collectingAction } from '../../app/multiObjectActions';
import { acceptsOperand, describeSelection } from '../../app/objectActions';
import { polyhedronFaceKey, polyhedronFaceName } from '../../app/polyhedronFaces';
import { sameSelection } from '../../app/selection';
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
  const derivedFaces = operation.request.accepts.includes('polyhedron-face')
    ? props.polyhedra.flatMap((polyhedron) =>
        polyhedron.faces.map((face) => {
          const selection = { kind: 'polyhedron-face' as const, polyhedronId: polyhedron.id, ids: [...face.ids] };
          return { key: polyhedronFaceKey(polyhedron.id, face.ids), title: polyhedronFaceName(scene, selection) ?? '', selection };
        }),
      )
    : [];
  const rows = [...groups.flatMap((group) => group.rows), ...derivedFaces].filter(
    (row) =>
      acceptsOperand(operation.request, row.selection, scene) &&
      !props.selections.some((selection) => sameSelection(selection, row.selection)),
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
          <li key={index}>
            <span>{describeSelection(props.state.scene, props.faces, selection, props.state)}</span>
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
          options={rows.map((row) => ({ value: row.key, label: `${row.title}${'detail' in row && row.detail ? ` · ${row.detail}` : ''}` }))}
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
