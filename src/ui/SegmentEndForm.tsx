import { type ReactNode, useId, useState } from 'react';
import { tr } from '../i18n/messages';
import { measuredLabel, type MeasureScale } from '../math/dimension';
import { tryParseExact } from '../math/parse';
import { Button, TextInput } from './atoms';

const AXES = ['x', 'y', 'z'] as const;

/** The second end of a segment — a point in space that is not yet in the scene. */
export function SegmentEndForm({
  onSubmit,
  onCancel,
  scale,
}: {
  onSubmit: (x: string, y: string, z: string) => void;
  onCancel: () => void;
  scale: MeasureScale;
}): ReactNode {
  const [coords, setCoords] = useState({ x: '0', y: '0', z: '0' });
  const errorId = useId();
  const fields = AXES.map((axis) => ({ axis, parsed: tryParseExact(coords[axis]) }));
  const invalid = fields.some(({ parsed }) => !parsed.ok);

  const submit = () => {
    if (invalid) return;
    onSubmit(coords.x, coords.y, coords.z);
    setCoords({ x: '0', y: '0', z: '0' });
  };

  return (
    <div className="segment-end">
      <span className="segment-end__label">{tr('…в точку с координатами')}</span>
      {fields.map(({ axis, parsed }) => (
        <TextInput
          key={axis}
          value={coords[axis]}
          onChange={(value) => setCoords((prev) => ({ ...prev, [axis]: value }))}
          onEnter={submit}
          placeholder={measuredLabel(axis, scale)}
          ariaLabel={tr('Координата {{0}} второго конца отрезка', [measuredLabel(axis, scale)])}
          ariaDescribedBy={!parsed.ok ? `${errorId}-${axis}` : undefined}
          mono
          width="70px"
          invalid={!parsed.ok}
        />
      ))}
      <Button size="sm" variant="primary" onClick={submit} disabled={invalid}>
        {tr('провести')}
      </Button>
      {/* A started segment can also be cancelled with the Esc key, but there is no keyboard at the board. */}
      <Button size="sm" variant="ghost" onClick={onCancel} title={tr('Отменить начатый отрезок (Esc)')}>
        {tr('Отменить начатый отрезок')}
      </Button>
      <div className="segment-end__errors" role="status" aria-live="polite" aria-atomic="true">
        {fields.map(({ axis, parsed }) =>
          !parsed.ok ? (
            <p key={axis} id={`${errorId}-${axis}`}>
              {axis}: {parsed.error}
            </p>
          ) : null,
        )}
      </div>
    </div>
  );
}
