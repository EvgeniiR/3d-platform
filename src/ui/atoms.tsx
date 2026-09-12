/** Мелкие элементы интерфейса: кнопки, поля, переключатели, разделы панелей. */

import katex from 'katex';
import { type ReactNode, type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';

export function Formula({ tex, block = false }: { tex: string; block?: boolean }): ReactNode {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { throwOnError: false, displayMode: block, strict: false });
    } catch {
      return tex;
    }
  }, [tex, block]);
  return (
    <span
      className={block ? 'formula formula--block' : 'formula'}
      // KaTeX возвращает готовую разметку формулы.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

interface ButtonProps {
  practiceTarget?: string;
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'default' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  disabled?: boolean;
  title?: string;
  active?: boolean;
  /** Для кнопок, подписанных значком: словами — для скринридера и тестов. */
  ariaLabel?: string;
  ariaExpanded?: boolean;
  ariaControls?: string;
  autoFocus?: boolean;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  role?: 'menuitem';
  /**
   * `submit` — только для кнопки, завершающей форму: без неё браузер не отправляет форму
   * по Enter, и учителю пришлось бы тянуться мышью после набора пароля.
   */
  type?: 'button' | 'submit';
}

export function Button({
  practiceTarget,
  children,
  onClick,
  variant = 'default',
  size = 'md',
  disabled,
  title,
  active,
  ariaLabel,
  ariaExpanded,
  ariaControls,
  autoFocus,
  buttonRef,
  role,
  type = 'button',
}: ButtonProps): ReactNode {
  return (
    <button
      ref={buttonRef}
      data-practice-target={practiceTarget}
      type={type}
      className={`btn hit-target btn--${variant} btn--${size}${active ? ' is-active' : ''}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
      aria-pressed={active === undefined ? undefined : active}
      autoFocus={autoFocus}
      role={role}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  onClick,
  title,
  variant = 'ghost',
}: {
  label: string;
  onClick: () => void;
  title: string;
  variant?: 'ghost' | 'danger';
}): ReactNode {
  return (
    <button
      type="button"
      className={`icon-btn hit-target icon-btn--${variant}`}
      onClick={onClick}
      title={title}
      aria-label={title}
    >
      {label}
    </button>
  );
}

export function Section({
  title,
  children,
  hint,
  actions,
  collapsible = false,
  defaultOpen = true,
}: {
  title: string;
  children: ReactNode;
  hint?: string;
  actions?: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
}): ReactNode {
  const [open, setOpen] = useState(defaultOpen);
  // Раздел, в котором появилось содержимое, раскрывается сам: иначе точка, поставленная
  // щелчком в сцене, не оставляла в панели никакого следа. Сворачивать за пользователем
  // не будем — закрыл, значит закрыл.
  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);
  const isOpen = collapsible ? open : true;
  const headingId = useId();
  return (
    <section className="section" aria-labelledby={headingId}>
      <header className="section__header">
        {collapsible ? (
          // Не section__title: тот же класс на кнопке-переключателе означал бы, что
          // разметка внутри секции повторяется дважды для любого локатора по этому классу.
          <h3 id={headingId} className="section__heading">
            <button type="button" className="section__toggle hit-target" onClick={() => setOpen(!open)} aria-expanded={isOpen}>
              <span className={`chevron${isOpen ? ' chevron--open' : ''}`} aria-hidden="true" />
              {title}
            </button>
          </h3>
        ) : (
          <h3 id={headingId} className="section__title">{title}</h3>
        )}
        {actions ? <span className="section__actions">{actions}</span> : null}
      </header>
      {isOpen ? (
        <div className="section__body">
          {hint ? <p className="hint">{hint}</p> : null}
          {children}
        </div>
      ) : null}
    </section>
  );
}

export function Field({
  label,
  children,
  error,
  errorId,
}: {
  label: string;
  children: ReactNode;
  error?: string | null;
  /** Associates a visible validation message with the field's input. */
  errorId?: string;
}): ReactNode {
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      {children}
      {errorId ? (
        <span
          id={errorId}
          className={error ? 'field__error' : 'sr-only'}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {error ?? ''}
        </span>
      ) : error ? <span className="field__error">{error}</span> : null}
    </label>
  );
}

export function TextInput({
  value,
  onChange,
  onEnter,
  placeholder,
  invalid,
  mono = false,
  width,
  title,
  ariaLabel,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Ввод с клавиатуры завершается по Enter — удобно для коротких форм. */
  onEnter?: () => void;
  placeholder?: string;
  invalid?: boolean;
  mono?: boolean;
  width?: string;
  title?: string;
  ariaLabel?: string;
  /**
   * Lets a caller focus this field imperatively from its own effect — e.g. `SketchInspector`
   * putting the caret straight into a freshly placed label's text field, where a plain
   * `autoFocus` prop would only ever fire once (React applies it at mount, and re-selecting
   * a different object of the same kind reuses the same DOM node instead of remounting it).
   */
  inputRef?: RefObject<HTMLInputElement | null>;
}): ReactNode {
  return (
    <input
      ref={inputRef}
      type="text"
      className={`text-input${mono ? ' text-input--mono' : ''}${invalid ? ' is-invalid' : ''}`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onEnter ? (event) => event.key === 'Enter' && onEnter() : undefined}
      placeholder={placeholder}
      style={width ? { width } : undefined}
      title={title}
      aria-label={ariaLabel}
      spellCheck={false}
      autoComplete="off"
    />
  );
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  disabled,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; group?: string; disabled?: boolean }[];
  ariaLabel?: string;
  disabled?: boolean;
}): ReactNode {
  const groups = options.reduce<Map<string, typeof options>>((acc, option) => {
    const key = option.group ?? '';
    acc.set(key, [...(acc.get(key) ?? []), option]);
    return acc;
  }, new Map());

  return (
    <select
      className="select"
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      aria-label={ariaLabel}
      disabled={disabled}
    >
      {[...groups.entries()].map(([group, items]) =>
        group === '' ? (
          items.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))
        ) : (
          <optgroup key={group} label={group}>
            {items.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ),
      )}
    </select>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  title,
  disabled = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  title?: string;
  disabled?: boolean;
}): ReactNode {
  return (
    <label className="switch hit-target" title={title}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="switch__track" aria-hidden="true">
        <span className="switch__knob" />
      </span>
      <span className="switch__label">{label}</span>
    </label>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (value: T) => void;
  /** Значок — только подспорье подписи: сама подпись остаётся на месте. */
  options: { value: T; label: string; title?: string; icon?: ReactNode; disabled?: boolean }[];
  ariaLabel?: string;
}): ReactNode {
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          data-control-value={option.value}
          type="button"
          className={`segmented__item hit-target${option.value === value ? ' is-active' : ''}`}
          onClick={() => onChange(option.value)}
          title={option.title}
          disabled={option.disabled}
          aria-pressed={option.value === value}
        >
          {option.icon ? (
            <span className="segmented__icon" aria-hidden="true">
              {option.icon}
            </span>
          ) : null}
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Кнопка вертикального рельса инструментов: значок и подпись под ним. Подпись
 * оставлена намеренно — у доски всплывающих подсказок нет, а угадывать значок
 * посреди урока учителю негде.
 */
export function ToolButton({
  icon,
  label,
  ariaLabel,
  active,
  onClick,
  title,
  disabled,
}: {
  icon: ReactNode;
  label: string;
  ariaLabel?: string;
  active: boolean;
  onClick: () => void;
  title?: string;
  disabled?: boolean;
}): ReactNode {
  return (
    <button
      type="button"
      className={`tool hit-target${active ? ' is-active' : ''}`}
      onClick={onClick}
      title={title}
      disabled={disabled}
      aria-pressed={active}
      aria-label={ariaLabel}
    >
      <span className="tool__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="tool__label">{label}</span>
    </button>
  );
}

/**
 * Кнопка со списком настроек. Нужна тому, что настраивают раз в урок: шесть
 * переключателей показа занимали под сценой постоянную полосу, хотя трогают их реже,
 * чем что-либо ещё на площадке.
 *
 * Список раскрывается вверх, поверх чертежа, и размеров сцены не меняет.
 */
export function Popover({
  label,
  title,
  children,
  closeRequested = false,
}: {
  label: ReactNode;
  title?: string;
  children: ReactNode;
  closeRequested?: boolean;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!closeRequested) return;
    if (host.current?.contains(document.activeElement)) host.current.querySelector<HTMLButtonElement>('.popover__button')?.focus();
    setOpen(false);
  }, [closeRequested]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!host.current?.isConnected) return;
      if (!host.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!host.current?.isConnected || event.key !== 'Escape') return;
      // Esc закрывает список и дальше не идёт: иначе он заодно обрывал бы
      // начатый отрезок или выбор объекта для условия.
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div className="popover" ref={host}>
      <button
        type="button"
        className={`btn hit-target btn--sm popover__button${open ? ' is-active' : ''}`}
        onClick={() => setOpen(!open)}
        title={title}
        aria-expanded={open}
      >
        {label}
      </button>
      {open ? <div className="popover__panel">{children}</div> : null}
    </div>
  );
}

export function Callout({
  kind = 'info',
  children,
  live,
}: {
  kind?: 'info' | 'warning' | 'error' | 'success';
  children: ReactNode;
  live?: 'polite' | 'assertive';
}): ReactNode {
  return (
    <div
      className={`callout callout--${kind}`}
      role={live ? (live === 'assertive' ? 'alert' : 'status') : undefined}
      aria-live={live}
    >
      {children}
    </div>
  );
}

export function Chip({
  children,
  onRemove,
  removeLabel = 'Убрать',
  color,
  title,
}: {
  children: ReactNode;
  onRemove?: () => void;
  removeLabel?: string;
  color?: string;
  title?: string;
}): ReactNode {
  return (
    <span className="chip" style={color ? { borderColor: color, color } : undefined} title={title}>
      {children}
      {onRemove ? (
        <button type="button" className="chip__remove hit-target" onClick={onRemove} aria-label={removeLabel}>
          ×
        </button>
      ) : null}
    </span>
  );
}