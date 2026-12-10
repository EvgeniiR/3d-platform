import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { tr } from '../i18n/messages';
import { Button } from './atoms';

export function StatementGivensEditor({
  visible,
  text,
  onOpen,
  onChange,
}: {
  visible: boolean;
  text: string | undefined;
  onOpen: () => void;
  onChange: (text: string | null) => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>();
  const input = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const formId = useId();
  const editing = visible && open;
  const value = draft ?? text ?? '';

  useLayoutEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  const close = () => {
    setOpen(false);
    setDraft(undefined);
    trigger.current?.focus();
  };

  return (
    <div className="statement-givens" hidden={!visible}>
      <Button
        buttonRef={trigger}
        ariaExpanded={editing}
        ariaControls={editing ? formId : undefined}
        onClick={() => {
          if (!open) onOpen();
          setOpen(!open);
        }}
      >
        {tr('Изменить данные условия')}
      </Button>
      {editing ? (
        <form
          id={formId}
          className="statement-givens__form"
          onSubmit={(event) => {
            event.preventDefault();
            onChange(value);
            close();
          }}
        >
          <label className="field">
            <span className="field__label">{tr('Данные условия')}</span>
            <textarea
              ref={input}
              className="text-input"
              rows={4}
              aria-describedby={`${formId}-help`}
              value={value}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
          <p className="hint hint--tight" id={`${formId}-help`}>
            {tr('Введите данные, общие для всех пунктов. Вопросы останутся связаны с чертежом. Пустое поле уберёт данные из условия.')}
          </p>
          <div className="statement-givens__actions">
            <Button type="submit" variant="primary" disabled={value === text}>
              {tr('Применить')}
            </Button>
            {text !== undefined ? (
              <Button
                onClick={() => {
                  onChange(null);
                  close();
                }}
              >
                {tr('Вернуть автоматические данные')}
              </Button>
            ) : null}
            <Button variant="ghost" onClick={close}>
              {tr('Отмена')}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
