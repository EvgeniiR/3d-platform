import { tr } from '../../i18n/messages';
/** The palette that styles an object. */

import type { ReactNode } from 'react';
import { cssColor, SEGMENT_COLORS, segmentColor, type SegmentColor } from '../../scene/palette';

/**
 * The styling of an object is a palette and nothing else: a colour is chosen from many, and
 * with swatches side by side this is faster than with a list. The thickness moved out of here
 * into the actions — one press with a visible result, also available under the right button.
 *
 * `children` is for the one thing that is also chosen rather than pressed: the direction of a
 * vector. It stands in this same set of fields so that a line does not have two «Оформлений»
 * (stylings).
 */
export function ObjectStyleEditor({
  current,
  label,
  colorOf = (color) => segmentColor('drawn', color),
  onColor,
  children,
}: {
  current: SegmentColor;
  label: string;
  colorOf?: (color: SegmentColor) => number;
  onColor: (color: SegmentColor) => void;
  children?: ReactNode;
}): ReactNode {
  return (
    <fieldset className="segment-inspector__fieldset">
      {/* The disclosure around this fieldset already says «Оформление и видимость»: the legend is for the screen reader. */}
      <legend className="sr-only">{tr('Оформление')}</legend>
      <div className="segment-inspector__field">
        <span className="segment-inspector__label">{tr('Цвет')}</span>
        <div className="segment-colors">
          {SEGMENT_COLORS.map((option) => (
            <button
              key={option.key}
              type="button"
              className={`segment-color${current === option.key ? ' is-active' : ''}`}
              style={{ background: cssColor(colorOf(option.key)) }}
              onClick={() => onColor(option.key)}
              aria-label={tr('Цвет {{0}}: {{1}}', [option.label, label])}
              aria-pressed={current === option.key}
            />
          ))}
        </div>
        {/* Not only a colour patch: a permanently visible caption, not only hover/aria. */}
        <p className="hint hint--tight">
          {tr('Выбран: ')}
          {SEGMENT_COLORS.find((option) => option.key === current)?.label ?? tr('обычный')}
        </p>
      </div>
      {children}
    </fieldset>
  );
}
