/** Drawing and name entry share one guarded form field; drafts stay in their owning form. */
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { tr } from '../../i18n/messages';
import { plainName } from '../../math/format';
import { formOperandKinds, formOperandValue, type FormOperandKind, type FormOperandRequest } from '../../app/formOperand';
import { Button, Select } from '../atoms';
import './operandFields.css';

export const FormOperandContext = createContext<{
  active: string | null;
  start?: (request: FormOperandRequest) => void;
  cancel?: (owner?: string) => void;
}>({ active: null });

export function OperandSelect({
  operand,
  retainSource,
  ...props
}: ComponentProps<typeof Select<string>> & { operand: FormOperandKind; retainSource?: true }) {
  const capture = useContext(FormOperandContext);
  const owner = useId();
  const latest = useRef({ props, operand });
  latest.current = { props, operand };
  const cancel = useRef(capture.cancel);
  cancel.current = capture.cancel;
  useEffect(() => () => cancel.current?.(owner), [owner]);
  const [byName, setByName] = useState(false);
  const active = capture.active === owner;
  const eligible = !props.disabled && props.options.some((option) => option.value !== '' && !option.disabled);
  useEffect(() => {
    if (active && !eligible) capture.cancel?.(owner);
  }, [active, eligible, capture.cancel, owner]);
  return (
    <div className={`operand-field${active ? ' operand-field--active' : ''}`}>
      <div className="operand-field__value">
        <Select
          {...props}
          onChange={(value) => {
            if (props.disabled) return;
            capture.cancel?.();
            props.onChange(value);
          }}
        />
      </div>
      {capture.start ? (
        <div className="operand-field__actions">
          <Button
            size="sm"
            variant={active ? 'primary' : 'ghost'}
            disabled={!eligible}
            onClick={() => {
              if (active) {
                capture.cancel?.(owner);
                return;
              }
              setByName(false);
              capture.start?.({
                owner,
                title: props.ariaLabel ?? tr('Объект построения'),
                accepts: formOperandKinds(operand),
                retainSource,
                pick: (selection) => {
                  const current = latest.current;
                  if (current.props.disabled) return false;
                  const value = formOperandValue(
                    current.operand,
                    selection,
                    current.props.options.filter((option) => option.value !== '' && !option.disabled).map((option) => option.value),
                  );
                  if (value === null) return false;
                  current.props.onChange(value);
                  return true;
                },
              });
            }}
          >
            {active ? tr('Отмена') : tr('На чертеже')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={!eligible}
            ariaExpanded={byName}
            onClick={() => {
              capture.cancel?.(owner);
              setByName(!byName);
            }}
          >
            {tr('По имени')}
          </Button>
        </div>
      ) : null}
      {byName && eligible ? (
        <OperandNamePicker
          options={props.options.filter((option) => option.value !== '' && !option.disabled)}
          onPick={(value) => {
            if (latest.current.props.disabled) return;
            capture.cancel?.();
            props.onChange(value);
            setByName(false);
          }}
        />
      ) : null}
    </div>
  );
}

export function OperandNamePicker({
  options,
  onPick,
}: {
  options: readonly { value: string; label: string }[];
  onPick: (value: string) => void;
}) {
  const [query, setQuery] = useState('');
  const normalized = plainName(query.trim()).toLocaleLowerCase();
  const rows = options.filter((option) => plainName(option.label).toLocaleLowerCase().includes(normalized));
  return (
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
        {rows.map((option) => (
          <button key={option.value} type="button" onClick={() => onPick(option.value)}>
            {option.label}
          </button>
        ))}
        {rows.length === 0 ? <p className="hint">{tr('Ничего не найдено.')}</p> : null}
      </div>
    </div>
  );
}
