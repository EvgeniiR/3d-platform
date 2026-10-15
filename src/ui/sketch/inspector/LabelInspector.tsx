import { type ReactNode, useEffect, useRef } from 'react';
import { tr } from '../../../i18n/messages';
import type { SketchLabel } from '../../../model/types';
import { Button, Field, TextInput } from '../../atoms';
import { AccentToggle } from './AccentToggle';
import { DuplicateButton } from './ObjectRoute';
import type { ObjectRouteProps } from './types';

export const labelTitle = (): string => tr('Надпись');

export function LabelInspector({ label, dispatch, onSelect, onDuplicate }: ObjectRouteProps & { label: SketchLabel }): ReactNode {
  // A label is only its text, so landing on its route must land the caret in the text
  // field, not just open the panel (`SketchPanel.handleTap` explains why a freshly placed
  // label selects itself). The route skips the heading's mount-time focus
  // (`focusOnMount={false}`) to leave the caret to this effect. `autoFocus` would fire only
  // once: a second label reuses this component and its DOM node, so the effect is keyed on
  // the label's id to re-focus for every distinct label the teacher lands on.
  const textInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    textInput.current?.focus();
  }, [label.id]);
  return (
    <>
      <Field label={tr('Текст')}>
        <TextInput
          value={label.text}
          onChange={(text) => dispatch({ type: 'edit-sketch-label', id: label.id, text })}
          placeholder={tr('Произвольная надпись')}
          ariaLabel={tr('Текст надписи наброска')}
          inputRef={textInput}
        />
      </Field>
      <AccentToggle kind="label" id={label.id} accent={label.accent} dispatch={dispatch} />
      <DuplicateButton onClick={onDuplicate} />
      <Button
        variant="danger"
        onClick={() => {
          dispatch({ type: 'remove-sketch-label', id: label.id });
          onSelect(null);
        }}
      >
        {tr('Удалить надпись')}
      </Button>
    </>
  );
}
