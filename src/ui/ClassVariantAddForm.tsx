import { tr } from '../i18n/messages';
/**
 * «Add your own variant»: one field for each length the generator varies, prefilled with the task's own numbers.
 *
 * The form only collects the numbers; the dialog judges them (`checkTeacherVariant`) and answers with a refusal
 * sentence, which the form shows in place and keeps the numbers for the next try. Labels are the template's names
 * of the lengths, the same words a card's «given» line uses, so the teacher types what they read on the cards.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClassVariantsLength } from '../tasks/classVariants';
import { Button, Callout, Field } from './atoms';

export function ClassVariantAddForm({
  lengths,
  unit,
  submit,
  onCancel,
}: {
  lengths: readonly ClassVariantsLength[];
  /** The document's unit or scale, written beside the fields (`см`, `a`); empty for plain numbers. */
  unit: string;
  /** Judges the numbers; resolves with the sentence of a refusal, or `null` when the variant was added. */
  submit: (params: Record<string, string>) => Promise<string | null>;
  onCancel: () => void;
}): ReactNode {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(lengths.map((length) => [length.key, length.original])),
  );
  const [refusal, setRefusal] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const send = async () => {
    if (pending) return;
    setPending(true);
    try {
      const sentence = await submit(values);
      if (mounted.current) setRefusal(sentence);
    } finally {
      if (mounted.current) setPending(false);
    }
  };
  return (
    <form
      className="class-variants__add"
      aria-label={tr('Свой вариант')}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <p className="class-variants__add-hint">
        {unit && lengths.every((length) => (length.dimensionPower ?? 1) === 1)
          ? tr('Введите размеры (в единицах «{{0}}»). Подойдут целые числа, дроби и десятичные дроби.', [unit])
          : tr('Введите размеры. Подойдут целые числа, дроби и десятичные дроби.')}
      </p>
      <div className="class-variants__add-fields">
        {lengths.map((length) => (
          <Field key={length.key} label={length.inputLabel ?? length.label}>
            <input
              className="text-input"
              inputMode="decimal"
              disabled={pending}
              value={values[length.key] ?? ''}
              onChange={(event) => {
                setValues((current) => ({ ...current, [length.key]: event.target.value }));
                setRefusal(null);
              }}
            />
          </Field>
        ))}
      </div>
      {refusal ? (
        <Callout kind="error" live="assertive">
          {refusal}
        </Callout>
      ) : null}
      <div className="class-variants__add-actions">
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? tr('Проверяем вариант…') : tr('Проверить и добавить')}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {tr('Отмена')}
        </Button>
      </div>
    </form>
  );
}
