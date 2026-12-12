import { tr } from '../i18n/messages';
import { appLocale, type AppLocale } from '../i18n/locale';
/** Small interface elements: buttons, fields, switches, panel sections. */

import { linkedFormula, type ReferenceRange } from './formulaReferences';
import { createPortal } from 'react-dom';
import { type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

/** The smallest share of its size a line of a proof is drawn at to fit its card (`Formula`'s `fit`). */
export const FORMULA_FIT_LEAST = 0.5;

/**
 * `fit`: a block formula is drawn smaller, down to half its size, when it is wider than the room
 * it stands in, instead of scrolling sideways — the walkthrough card shows a proof to a class,
 * and a line cut at the card's edge reads as unfinished. The share is written to `--formula-fit`,
 * which the card's stylesheet multiplies into the formula's size; it is measured again when the
 * room changes or the fonts arrive. A line that would still not fit at the smallest share (a
 * narrow card at the largest text size) gets `data-wrap`, and the stylesheet lets it break after
 * its relations and operators instead of scrolling.
 */
/**
 * A Russian decimal comma between digits, braced so TeX reads it as an ordinary symbol: a bare
 * comma is punctuation and is followed by a space, which printed «2, 8868». Russian lists are
 * written with a semicolon, so a comma between two digits is always a decimal one there.
 */
export function decimalCommaTex(tex: string, locale: AppLocale = appLocale()): string {
  return locale === 'ru' ? tex.replace(/(\d),(?=\d)/g, '$1{,}') : tex;
}

/** The Russian school names of the tangent family, as the solver writes them. */
const RUSSIAN_FUNCTION = /\\operatorname\{(tg|ctg|arctg|arcctg)\}/g;
const ENGLISH_FUNCTION: Readonly<Record<string, string>> = {
  tg: '\\tan ',
  ctg: '\\cot ',
  arctg: '\\arctan ',
  arcctg: '\\operatorname{arccot} ',
};

/**
 * An English reader writes tan, cot and arctan where a Russian one writes tg, ctg and arctg. The
 * solver writes the Russian names once; the English interface prints them its own way here.
 */
export function functionNamesTex(tex: string, locale: AppLocale = appLocale()): string {
  return locale === 'en' ? tex.replace(RUSSIAN_FUNCTION, (_, name: string) => ENGLISH_FUNCTION[name]!) : tex;
}

/**
 * A Russian formula separates coordinates and the items of a list with a semicolon, the comma being
 * its decimal mark; an English one writes a comma. The solver writes the semicolon, and the English
 * interface prints a comma here. `\;` is a space, not a separator, and stays.
 */
export function listSeparatorTex(tex: string, locale: AppLocale = appLocale()): string {
  return locale === 'en' ? tex.replace(/(?<!\\);/g, ',') : tex;
}

/**
 * `verbatim`: a line the teacher typed keeps the function names and separators as written (D-104); only the
 * platform's own formulas follow the interface language.
 */
export function Formula({
  tex,
  block = false,
  fit = false,
  verbatim = false,
  references,
}: {
  tex: string;
  block?: boolean;
  fit?: boolean;
  verbatim?: boolean;
  references?: readonly ReferenceRange[];
}): ReactNode {
  const html = useMemo(() => {
    try {
      const format = (source: string) => decimalCommaTex(verbatim ? source : listSeparatorTex(functionNamesTex(source)));
      return linkedFormula(tex, format, block, references);
    } catch {
      // The source as text, never as markup: the line may be a teacher's own, from a shared document (D-104).
      return tex.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
  }, [tex, block, verbatim, references]);
  const markup = useMemo(() => ({ __html: html }), [html]);
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (!fit || !block || !element) return undefined;
    let alive = true;
    const measure = (): void => {
      element.style.removeProperty('--formula-fit');
      element.removeAttribute('data-wrap');
      const room = element.clientWidth;
      if (room <= 0) return;
      // Glyph advances do not shrink exactly in proportion to the font size, so the share is checked against
      // the width it really gives and refined; a line still too wide at the smallest share breaks instead.
      let share = 1;
      for (let attempt = 0; attempt < 4 && element.scrollWidth > room; attempt += 1) {
        share = Math.max(FORMULA_FIT_LEAST, share * (room / element.scrollWidth) * 0.99);
        element.style.setProperty('--formula-fit', String(share));
        if (share === FORMULA_FIT_LEAST) break;
      }
      if (share === FORMULA_FIT_LEAST && element.scrollWidth > room) element.setAttribute('data-wrap', '');
    };
    measure();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (alive) measure();
          });
    observer?.observe(element);
    void document.fonts?.ready.then(() => {
      if (alive) measure();
    });
    return () => {
      alive = false;
      observer?.disconnect();
    };
  }, [html, fit, block]);
  return (
    <span
      ref={host}
      className={block ? 'formula formula--block' : 'formula'}
      // KaTeX returns the ready-made markup of the formula.
      dangerouslySetInnerHTML={markup}
    />
  );
}

interface ButtonProps {
  practiceTarget?: string;
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'default' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  /** A layout hook for the surrounding component (a row of a list, a link-like row). */
  className?: string;
  disabled?: boolean;
  title?: string;
  active?: boolean;
  /** For buttons labelled with an icon: the words, for the screen reader and the tests. */
  ariaLabel?: string;
  ariaExpanded?: boolean;
  ariaControls?: string;
  autoFocus?: boolean;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  role?: 'menuitem';
  /**
   * `submit` is only for the button that completes a form: without it the browser does not
   * submit the form on Enter, and the teacher would have to reach for the mouse after typing
   * the password.
   */
  type?: 'button' | 'submit';
}

export function Button({
  practiceTarget,
  children,
  onClick,
  variant = 'default',
  size = 'md',
  className,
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
      className={`btn hit-target btn--${variant} btn--${size}${active ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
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
    <button type="button" className={`icon-btn hit-target icon-btn--${variant}`} onClick={onClick} title={title} aria-label={title}>
      {label}
    </button>
  );
}

/**
 * The open/closed state of one section's explanation, shared by its "?" toggle and the text
 * it reveals. The state is local to the mounted section on purpose: it is a reading aid, not
 * lesson preparation, so it is neither persisted nor part of the document (D-016).
 */
export interface ExplanationState {
  open: boolean;
  id: string;
  toggle: () => void;
}

export function useExplanation(): ExplanationState {
  const [open, setOpen] = useState(false);
  const id = useId();
  return { open, id, toggle: () => setOpen((current) => !current) };
}

/**
 * The small "?" in a section heading. What a control does is explained here, on request,
 * instead of in a grey paragraph under every control. A press — mouse or finger — opens it and
 * nothing depends on hovering, because the same page is used on an interactive whiteboard.
 * The button is a whole `--target` square with a small `--icon-visual` circle drawn in it
 * (see `.explain-toggle`), so its real box, not only a transparent extension, is touchable.
 */
export function ExplainToggle({
  explanation,
  subject,
}: {
  explanation: ExplanationState;
  /** The name of the section the explanation belongs to, for the screen reader. */
  subject: string;
}): ReactNode {
  const label = tr('Пояснение: {{0}}', [subject]);
  return (
    <button
      type="button"
      className="explain-toggle"
      aria-expanded={explanation.open}
      aria-controls={explanation.id}
      aria-label={label}
      title={label}
      onClick={explanation.toggle}
    >
      <span aria-hidden="true">?</span>
    </button>
  );
}

/**
 * The text a "?" reveals. The wrapper stays in the markup, empty and hidden, so that
 * `aria-controls` always resolves; its content exists only while it is open.
 */
export function Explanation({
  explanation,
  children,
}: {
  explanation: Pick<ExplanationState, 'open' | 'id'>;
  children: ReactNode;
}): ReactNode {
  return (
    <div id={explanation.id} className="explanation" hidden={!explanation.open}>
      {explanation.open ? children : null}
    </div>
  );
}

/**
 * A capitalised group caption of the display settings with a "?" beside it and, under it,
 * what the group's switches do. The caption is the only heading such a group has, so it keeps
 * its micro style; the explanation text is the ordinary secondary one.
 */
export function ExplainedTitle({ title, children }: { title: string; children: ReactNode }): ReactNode {
  const explanation = useExplanation();
  return (
    <>
      <span className="display-settings__heading">
        <span className="display-settings__title">{title}</span>
        <ExplainToggle explanation={explanation} subject={title} />
      </span>
      <Explanation explanation={explanation}>
        <p className="hint hint--tight">{children}</p>
      </Explanation>
    </>
  );
}

export function Section({
  title,
  children,
  hint,
  explanation: explained,
  actions,
  collapsible = false,
  defaultOpen = true,
  titleHidden = false,
}: {
  title: string;
  /**
   * The title names the section for assistive technology only. For a section whose title the
   * column's own head already says, so that the same word is not written twice in a row.
   */
  titleHidden?: boolean;
  children: ReactNode;
  /** Text that must stay on screen: a status, a refusal, the only instruction of a mode. */
  hint?: string;
  /** What the section's controls do: kept behind a "?" in the heading, one paragraph each. */
  explanation?: readonly ReactNode[];
  actions?: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
}): ReactNode {
  const [open, setOpen] = useState(defaultOpen);
  const explanation = useExplanation();
  const paragraphs = (explained ?? []).filter((paragraph) => paragraph !== null && paragraph !== false && paragraph !== '');
  // A section in which content has appeared expands by itself: otherwise a point placed by a
  // click in the scene left no trace in the panel. We do not collapse it behind the user —
  // closed means closed.
  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);
  const isOpen = collapsible ? open : true;
  const headingId = useId();
  return (
    <section className="section" aria-labelledby={headingId}>
      <header className="section__header" hidden={titleHidden && !actions}>
        {collapsible ? (
          // Not section__title: the same class on the toggle button would mean the markup
          // inside the section repeats twice for any locator that goes by this class.
          <h3 id={headingId} className="section__heading">
            <button type="button" className="section__toggle hit-target" onClick={() => setOpen(!open)} aria-expanded={isOpen}>
              <span className={`chevron${isOpen ? ' chevron--open' : ''}`} aria-hidden="true" />
              {title}
            </button>
          </h3>
        ) : (
          <h3 id={headingId} className={titleHidden ? 'sr-only' : 'section__title'}>
            {title}
          </h3>
        )}
        {paragraphs.length > 0 && isOpen ? <ExplainToggle explanation={explanation} subject={title} /> : null}
        {actions ? <span className="section__actions">{actions}</span> : null}
      </header>
      {isOpen ? (
        <div className="section__body">
          {paragraphs.length > 0 ? (
            <Explanation explanation={explanation}>
              {paragraphs.map((paragraph, index) => (
                <p className="hint" key={index}>
                  {paragraph}
                </p>
              ))}
            </Explanation>
          ) : null}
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
        <span id={errorId} className={error ? 'field__error' : 'sr-only'} role="status" aria-live="polite" aria-atomic="true">
          {error ?? ''}
        </span>
      ) : error ? (
        <span className="field__error">{error}</span>
      ) : null}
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
  ariaDescribedBy,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Keyboard input is completed with Enter — convenient for short forms. */
  onEnter?: () => void;
  placeholder?: string;
  invalid?: boolean;
  mono?: boolean;
  width?: string;
  title?: string;
  ariaLabel?: string;
  /** Connects the input to visible guidance or a field validation message. */
  ariaDescribedBy?: string;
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
      aria-invalid={invalid || undefined}
      aria-describedby={ariaDescribedBy}
      spellCheck={false}
      autoComplete="off"
    />
  );
}

/**
 * Where a coarse pointer is, the option list is drawn by the system rather than by the
 * page, and nothing the page says about an option arrives there: not its colour, not
 * legibly its refusal. Only that screen is asked to give up the native list.
 */
function useCoarsePointer(): boolean {
  const query = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  const [coarse, setCoarse] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const media = query();
    if (!media) return undefined;
    const update = () => setCoarse(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return coarse;
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  disabled,
  taught,
  invalid,
  ariaDescribedBy,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; group?: string; disabled?: boolean }[];
  ariaLabel?: string;
  disabled?: boolean;
  invalid?: boolean;
  ariaDescribedBy?: string;
  /**
   * The value a guided lesson teaches here. The mark on it has to be visible, so while the
   * step lasts and the pointer is coarse the list is drawn by the page instead of by the
   * system. Ordinary work and a mouse keep the native list untouched.
   */
  taught?: T;
}): ReactNode {
  const coarse = useCoarsePointer();
  const groups = options.reduce<Map<string, typeof options>>((acc, option) => {
    const key = option.group ?? '';
    acc.set(key, [...(acc.get(key) ?? []), option]);
    return acc;
  }, new Map());

  if (taught !== undefined && coarse && !disabled) {
    return (
      <TaughtSelect
        value={value}
        onChange={onChange}
        groups={groups}
        ariaLabel={ariaLabel}
        taught={taught}
        invalid={invalid}
        ariaDescribedBy={ariaDescribedBy}
      />
    );
  }

  return (
    <select
      className="select"
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      aria-describedby={ariaDescribedBy}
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

/**
 * The lesson's own option list, drawn in the page. The taught value carries the mark a
 * system popup would not have shown, and the values the step does not accept are dimmed
 * and made inert by the guide's ordinary gating, exactly like every other control it
 * withholds — so what a teacher can reach in this list is what the step will answer.
 */
function TaughtSelect<T extends string>({
  value,
  onChange,
  groups,
  ariaLabel,
  taught,
  invalid,
  ariaDescribedBy,
}: {
  value: T;
  onChange: (value: T) => void;
  groups: Map<string, { value: T; label: string; group?: string; disabled?: boolean }[]>;
  ariaLabel?: string;
  taught: T;
  invalid?: boolean;
  ariaDescribedBy?: string;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const keyboardEntry = useRef(false);
  const id = useId();
  const items = [...groups.values()].flat();
  const chosen = items.find((option) => option.value === value);

  useLayoutEffect(() => {
    if (!open || !host.current || !panel.current) return undefined;
    const owner = host.current;
    const menu = panel.current;
    const position = () => {
      const anchor = owner.getBoundingClientRect();
      const width = Math.max(anchor.width, Math.min(300, window.innerWidth - 16));
      menu.style.width = `${width}px`;
      // The list opens under the field, and over it when the field sits too low for the
      // list to be readable below: a list running off the screen is one a teacher on a
      // board cannot answer, and there is no system popup here to fall back on.
      const below = window.innerHeight - anchor.bottom - 14;
      const above = anchor.top - 14;
      // Under the field unless there is no room to read it there: over the field the list
      // covers the instruction that sent the teacher to it.
      const under = below >= 160 || below >= above;
      menu.style.maxHeight = `${Math.max(120, under ? below : above)}px`;
      const size = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8))}px`;
      menu.style.top = under ? `${anchor.bottom + 6}px` : `${Math.max(8, anchor.top - size.height - 6)}px`;
      menu.style.visibility = 'visible';
    };
    position();
    // The taught value can sit far down a long list; the lesson's own list opens on it.
    const taughtRow = menu.querySelector<HTMLElement>('[data-practice-choice="taught"]');
    if (taughtRow) menu.scrollTop = Math.max(0, taughtRow.offsetTop - (menu.clientHeight - taughtRow.clientHeight) / 2);
    if (keyboardEntry.current) {
      keyboardEntry.current = false;
      (taughtRow ?? menu).focus({ preventScroll: true });
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(owner);
    observer?.observe(menu);
    window.addEventListener('resize', position);
    // The field travels with its own panel or canvas; the list has to travel with it.
    window.addEventListener('scroll', position, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (restoreFocus: boolean) => {
      setOpen(false);
      if (restoreFocus) host.current?.querySelector<HTMLButtonElement>('.select--taught')?.focus({ preventScroll: true });
    };
    const outside = (target: Node | null) => !host.current?.contains(target) && !panel.current?.contains(target);
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event.target as Node)) close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Close only this list; the same key must not cancel a construction beneath it.
      event.preventDefault();
      event.stopPropagation();
      close(true);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const option = (item: { value: T; label: string; disabled?: boolean }) => (
    <button
      key={item.value}
      type="button"
      role="option"
      aria-selected={item.value === value}
      className="taught-select__option"
      disabled={item.disabled}
      data-practice-choice={item.value === taught ? 'taught' : item.value === value ? 'current' : undefined}
      onClick={() => {
        setOpen(false);
        host.current?.querySelector<HTMLButtonElement>('.select--taught')?.focus({ preventScroll: true });
        if (item.value !== value) onChange(item.value);
      }}
    >
      <span>{item.label}</span>
      {item.value === value ? (
        <span className="taught-select__current" aria-hidden="true">
          ✓
        </span>
      ) : null}
    </button>
  );

  return (
    <div className="taught-select" ref={host}>
      <button
        type="button"
        className={`select select--taught${open ? ' is-open' : ''}`}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={ariaDescribedBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        onClick={(event) => {
          keyboardEntry.current = !open && event.detail === 0;
          setOpen(!open);
        }}
      >
        <span className="taught-select__value">{chosen?.label ?? ''}</span>
        <span className="taught-select__arrow" aria-hidden="true">
          ▾
        </span>
      </button>
      {open
        ? createPortal(
            <div className="taught-select__list" id={`${id}-list`} ref={panel} role="listbox" aria-label={ariaLabel} tabIndex={-1}>
              {[...groups.entries()].map(([group, list]) =>
                group === '' ? (
                  list.map(option)
                ) : (
                  <div className="taught-select__group" key={group} role="group" aria-label={group}>
                    <span className="taught-select__group-name" aria-hidden="true">
                      {group}
                    </span>
                    {list.map(option)}
                  </div>
                ),
              )}
            </div>,
            host.current?.closest('.app') ?? document.body,
          )
        : null}
    </div>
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
  /** The icon only supports the label: the label itself stays in place. */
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
 * A button of the vertical tool rail: an icon and a label under it. The label is kept on
 * purpose — there are no tooltips at the board, and a teacher has nowhere to guess an icon
 * in the middle of a lesson.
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

/** Sequential controls for a non-modal settings panel; hidden and gated targets are skipped. */
function popoverTabStops(container: HTMLElement): HTMLElement[] {
  return [
    ...container.querySelectorAll<HTMLElement>(
      'button, input:not([type="hidden"]), select, textarea, a[href], summary, [contenteditable="true"], [tabindex]',
    ),
  ].filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled, [aria-disabled="true"]') &&
      !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
      !['hidden', 'collapse'].includes(window.getComputedStyle(element).visibility) &&
      element.getClientRects().length > 0,
  );
}

/** Widest a `wide` popover grows: three columns of the settings list. */
const WIDE_POPOVER = 960;

/**
 * Settings open next to the drawing without changing its size or trapping keyboard focus: above
 * their button by default (a button in the strip under the drawing), below it for a button in
 * the header above the drawing.
 */
export function Popover({
  label,
  title,
  children,
  closeRequested = false,
  wide = false,
  placement = 'above',
  practiceTarget,
  size = 'sm',
}: {
  label: ReactNode;
  size?: 'sm' | 'md';
  title?: string;
  children: ReactNode;
  closeRequested?: boolean;
  placement?: 'above' | 'below';
  /** Marks the opener for the guided lesson (`data-practice-target`). */
  practiceTarget?: string;
  /**
   * A long list of settings flows into up to three columns, where one column would be taller
   * than the room above the trigger (a notebook screen) and the workspace has the width.
   */
  wide?: boolean;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const keyboardEntry = useRef(false);
  const id = useId();

  // The menu belongs above drawers but below confirmations. Keeping its portal within
  // the app also preserves the guided workspace's target discovery and inherited theme.
  useLayoutEffect(() => {
    if (!open || !host.current || !panel.current) return undefined;
    const owner = host.current;
    const menu = panel.current;
    const workspace = owner.closest('.workspace');
    const position = () => {
      const anchor = owner.getBoundingClientRect();
      const area = workspace?.getBoundingClientRect();
      const ribbon = workspace?.querySelector('.workspace__tabs')?.getBoundingClientRect();
      const left = Math.max(8, (area?.left ?? 0) + 8);
      const right = Math.min(window.innerWidth - 8, (area?.right ?? window.innerWidth) - 8);
      const top = Math.max(8, area?.top ?? 0, ribbon?.height ? ribbon.bottom + 8 : 0);
      // Below the anchor the room runs to the bottom of the window: the workspace's own box is
      // not a safe limit (the guided lesson lays its cards out around it).
      const bottom = window.innerHeight - 8;
      const room = placement === 'below' ? bottom - anchor.bottom - 8 : anchor.top - top - 8;
      menu.style.maxHeight = `${Math.max(40, room)}px`;
      // One column while the list fits above the trigger, columns only when it would
      // otherwise scroll: a tall screen keeps the narrow list that covers least of the drawing.
      menu.classList.remove('popover__panel--wide');
      menu.style.width = `${Math.max(0, Math.min(360, right - left))}px`;
      if (wide && menu.scrollHeight > menu.clientHeight + 1) {
        menu.classList.add('popover__panel--wide');
        menu.style.width = `${Math.max(0, Math.min(WIDE_POPOVER, right - left))}px`;
      }
      const size = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(left, Math.min(anchor.right - size.width, right - size.width))}px`;
      menu.style.top = placement === 'below' ? `${anchor.bottom + 8}px` : `${Math.max(top, anchor.top - size.height - 8)}px`;
      menu.style.visibility = 'visible';
    };
    position();
    if (keyboardEntry.current) {
      keyboardEntry.current = false;
      (popoverTabStops(menu)[0] ?? menu).focus({ preventScroll: true });
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(position);
    observer?.observe(owner);
    observer?.observe(menu);
    if (workspace) observer?.observe(workspace);
    window.addEventListener('resize', position);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', position);
    };
  }, [open, wide, placement]);

  useEffect(() => {
    if (!closeRequested) return;
    if (
      !host.current?.closest('[hidden], [inert]') &&
      (host.current?.contains(document.activeElement) || panel.current?.contains(document.activeElement))
    )
      host.current?.querySelector<HTMLButtonElement>('.popover__button')?.focus();
    setOpen(false);
  }, [closeRequested]);

  useLayoutEffect(() => {
    if (!open || !host.current) return;
    const owner = host.current;
    const dismissUnavailable = () => {
      if (owner.closest('[hidden], [inert]')) setOpen(false);
    };
    dismissUnavailable();
    const observer = new MutationObserver(dismissUnavailable);
    for (let ancestor: HTMLElement | null = owner; ancestor; ancestor = ancestor.parentElement) {
      observer.observe(ancestor, { attributes: true, attributeFilter: ['hidden', 'inert'] });
    }
    return () => observer.disconnect();
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const menu = panel.current;
    if (!menu) return undefined;
    let lastMenuFocus = menu.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const repairFocus = () => {
      if (!host.current?.isConnected || !menu.isConnected) return;
      const active = document.activeElement;
      const controls = popoverTabStops(menu);
      // A browser may retain an invalidated control or blur it to the body. Recover
      // only focus owned by this panel; an outside focus/pointer move relinquishes it.
      const ownsFocus =
        menu.contains(active) ||
        (active === document.body && lastMenuFocus !== null && lastMenuFocus !== menu && !controls.includes(lastMenuFocus));
      if (ownsFocus && !controls.includes(active as HTMLElement)) {
        const next = controls[0] ?? menu;
        if (active !== next) next.focus({ preventScroll: true });
        lastMenuFocus = next;
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!host.current?.isConnected) return;
      if (!host.current?.contains(event.target as Node) && !menu.contains(event.target as Node)) {
        lastMenuFocus = null;
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const trigger = host.current?.querySelector<HTMLButtonElement>('.popover__button');
      const menu = panel.current;
      if (!trigger?.isConnected || !menu) return;
      if (event.key === 'Escape') {
        // Close only this layer; the same key must not cancel a construction beneath it.
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.focus({ preventScroll: true });
        return;
      }
      if (event.key !== 'Tab') return;
      // Attribute gating can happen before its observer callback. Revalidate before
      // interpreting first/last boundaries as well as after the mutation settles.
      repairFocus();
      const active = document.activeElement;
      const controls = popoverTabStops(menu);
      if (active === trigger) {
        if (event.shiftKey) setOpen(false);
        else {
          event.preventDefault();
          (controls[0] ?? menu).focus({ preventScroll: true });
        }
      } else if (menu.contains(active)) {
        if (event.shiftKey && (active === controls[0] || active === menu)) {
          event.preventDefault();
          setOpen(false);
          trigger.focus({ preventScroll: true });
        } else if (!event.shiftKey && (active === controls.at(-1) || controls.length === 0)) {
          // Restore the trigger's place in the document before the browser's native
          // forward Tab. The portal's physical position must not determine the exit.
          setOpen(false);
          trigger.focus({ preventScroll: true });
        }
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      lastMenuFocus = menu.contains(target) ? target : null;
      if (!host.current?.contains(target) && !menu.contains(target)) setOpen(false);
    };
    const availability = new MutationObserver(repairFocus);
    availability.observe(menu, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-disabled', 'hidden', 'aria-hidden', 'inert', 'tabindex', 'class', 'style'],
    });
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      availability.disconnect();
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [open]);

  return (
    <div className="popover" ref={host}>
      <button
        type="button"
        className={`btn hit-target${size === 'sm' ? ' btn--sm' : ''} popover__button${open ? ' is-active' : ''}`}
        data-practice-target={practiceTarget}
        onClick={(event) => {
          keyboardEntry.current = !open && event.detail === 0;
          setOpen(!open);
        }}
        title={title}
        id={`${id}-trigger`}
        aria-controls={open ? `${id}-panel` : undefined}
        aria-expanded={open}
      >
        {label}
      </button>
      {open
        ? createPortal(
            <div className="popover__panel" ref={panel} id={`${id}-panel`} role="group" aria-labelledby={`${id}-trigger`} tabIndex={-1}>
              {children}
            </div>,
            host.current?.closest('.app') ?? document.body,
          )
        : null}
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
    <div className={`callout callout--${kind}`} role={live ? (live === 'assertive' ? 'alert' : 'status') : undefined} aria-live={live}>
      {children}
    </div>
  );
}

export function Chip({
  children,
  onRemove,
  removeLabel = tr('Убрать'),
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
