import { useId, useState } from 'react';
import { tr } from '../../i18n/messages';
import { faceMeasures, segmentLength } from '../../model/measures';
import { MAX_POLYGON_NAME_LENGTH, polygonErrorText, polygonName, resolvePolygonBoundary, scenePolygons } from '../../model/polygons';
import { segmentColor } from '../../scene/palette';
import { Button, Callout, Field, TextInput } from '../atoms';
import type { InspectorContext } from './inspectorContext';
import { ObjectStyleEditor } from './ObjectStyleEditor';

function PolygonNameEditor({ name, apply }: { name: string; apply: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  const errorId = useId();
  const label = tr('Название многоугольника');
  const error = draft.length > MAX_POLYGON_NAME_LENGTH ? polygonErrorText('name') : null;
  const save = () => {
    if (error === null && draft !== name) apply(draft);
  };
  return (
    <>
      <Field label={label} error={error} errorId={errorId}>
        <TextInput
          value={draft}
          onChange={setDraft}
          onEnter={save}
          ariaLabel={label}
          ariaDescribedBy={error ? errorId : undefined}
          invalid={error !== null}
        />
      </Field>
      <Button size="sm" disabled={error !== null || draft === name} onClick={save}>
        {tr('Применить')}
      </Button>
    </>
  );
}

export function inspectPolygon(ctx: InspectorContext, id: string) {
  const { props, scene, main, furtherActions, appearance, removals, title, shell, unavailable } = ctx;
  const polygon = scenePolygons(scene).find((candidate) => candidate.id === id);
  if (!polygon) return unavailable;
  const found = resolvePolygonBoundary(props.resolved, polygon.refs);
  const scale = props.state.scale;
  const measures = found.positions ? faceMeasures(found.positions, scale) : [];
  if (found.positions && polygon.refs.length === 3) {
    const { positions } = found;
    for (const [index, from] of positions.entries()) {
      const next = (index + 1) % positions.length;
      const value = segmentLength(from, positions[next], scale);
      if (value !== null)
        measures.push({ label: tr('Сторона {{0}}', [`${ctx.nameOf(polygon.refs[index])}${ctx.nameOf(polygon.refs[next])}`]), value });
    }
  }
  return shell(
    title,
    <>
      {polygon.name ? <p className="hint">{tr('Вершины: {{0}}', [polygon.refs.map(ctx.nameOf).join(', ')])}</p> : null}
      {found.error ? <Callout kind="error">{polygonErrorText(found.error)}</Callout> : null}
      {main}
      {furtherActions}
      {appearance(
        <>
          <PolygonNameEditor
            key={polygon.name ?? ''}
            name={polygon.name ?? ''}
            apply={(name) => props.dispatch({ type: 'rename-polygon', id, name })}
          />
          <ObjectStyleEditor
            current={polygon.color ?? 'default'}
            label={polygonName(scene, polygon)}
            colorOf={(color) => segmentColor('drawn', color)}
            onColor={(color) => props.dispatch({ type: 'set-polygon-color', id, color })}
          />
        </>,
      )}
      {removals}
    </>,
    measures,
  );
}
