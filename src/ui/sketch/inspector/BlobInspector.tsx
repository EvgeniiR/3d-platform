import { type ReactNode, useEffect, useRef } from 'react';
import { trRich } from '../../trRich';
import { tr } from '../../../i18n/messages';
import { SKETCH_BLOB_MIN_SIZE, sketchBlobFrame } from '../../../model/sketch';
import type { SketchBlob } from '../../../model/types';
import { Button, Field, TextInput } from '../../atoms';
import { AccentToggle } from './AccentToggle';
import { GeometryNumber } from './GeometryNumber';
import { LabelPlacementControls } from './LabelPlacementControls';
import { DuplicateButton } from './ObjectRoute';
import type { ObjectRouteProps } from './types';

export const blobTitle = (blob: SketchBlob): string => (blob.label ? tr('Плоскость {{0}}', [blob.label]) : tr('Облако плоскости'));

export function BlobInspector({ sketch, blob, dispatch, onSelect, onDuplicate }: ObjectRouteProps & { blob: SketchBlob }): ReactNode {
  // The route skips the heading's mount-time focus (`focusOnMount={false}`) and puts the
  // caret in the letter field instead — for every distinct cloud the teacher lands on, not
  // only the first: moving between clouds reuses this component and its DOM node, so an
  // `autoFocus` would fire once. Keying the effect on the cloud's id re-focuses each time.
  const labelInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    labelInput.current?.focus();
  }, [blob.id]);
  const blobFrame = sketchBlobFrame(blob);
  const blobGeometry = blobFrame
    ? {
        width: blobFrame.width,
        height: blobFrame.height,
        rotation: blobFrame.rotation,
      }
    : null;
  return (
    <>
      <Field label={tr('Буква плоскости')}>
        <TextInput
          value={blob.label}
          onChange={(label) => dispatch({ type: 'relabel-sketch-blob', id: blob.id, label })}
          placeholder="α"
          ariaLabel={tr('Подпись условной плоскости')}
          inputRef={labelInput}
          width="6em"
        />
      </Field>
      {blob.label.trim() ? <LabelPlacementControls kind="blob" id={blob.id} placement={blob.labelPlacement} dispatch={dispatch} /> : null}
      <p className="hint">{tr('Облако — метка, а не грань: оно двигается и удаляется целиком, без вершин.')}</p>
      {blobGeometry ? (
        <div className="sketch-geometry-fields" role="group" aria-label={tr('Размер и поворот плоскости')}>
          <GeometryNumber
            label={tr('Ширина')}
            value={blobGeometry.width}
            min={SKETCH_BLOB_MIN_SIZE}
            onChange={(width, session) =>
              dispatch({
                type: 'set-sketch-blob-geometry',
                id: blob.id,
                geometry: { ...blobGeometry, width },
                editKey: `width:${session}`,
              })
            }
          />
          <GeometryNumber
            label={tr('Высота')}
            value={blobGeometry.height}
            min={SKETCH_BLOB_MIN_SIZE}
            onChange={(height, session) =>
              dispatch({
                type: 'set-sketch-blob-geometry',
                id: blob.id,
                geometry: { ...blobGeometry, height },
                editKey: `height:${session}`,
              })
            }
          />
          <GeometryNumber
            label={tr('Поворот, °')}
            value={blobGeometry.rotation}
            onChange={(rotation, session) =>
              dispatch({
                type: 'set-sketch-blob-geometry',
                id: blob.id,
                geometry: { ...blobGeometry, rotation },
                editKey: `rotation:${session}`,
              })
            }
          />
        </div>
      ) : null}
      {sketch.lines.length > 0 ? (
        <div className="field">
          <span className="field__label">{tr('Линии за этой плоскостью')}</span>
          <p className="hint">
            {trRich(
              'За плоскостью проходят линий: {{0}}. Выберите нужную линию на холсте и нажмите «Выбрать плоскости на чертеже» — так даже большой чертёж не превращается в длинный неоднозначный список.',
              [sketch.lines.filter((line) => (line.occludedBy ?? []).includes(blob.id)).length],
            )}
          </p>
        </div>
      ) : null}
      <AccentToggle kind="blob" id={blob.id} accent={blob.accent} dispatch={dispatch} />
      <DuplicateButton onClick={onDuplicate} />
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-blob', id: blob.id });
          onSelect(null);
        }}
      >
        {tr('Удалить плоскость')}
      </Button>
    </>
  );
}
