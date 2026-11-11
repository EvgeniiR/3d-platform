/**
 * The keys of the formula keypad and the insertion they make. A key puts its notation at the caret and the
 * preview under the line shows what it reads as; the teacher may type a line in TeX but never has to for the
 * signs a solution of solid geometry is made of.
 */
import { appLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';

export interface TexKey {
  id: string;
  /** What is printed on the key. */
  label: string;
  /** The words for a screen reader and the tooltip. */
  title: string;
  /** TeX inserted at the caret. */
  tex: string;
  /** Where the caret goes inside `tex`; the end when absent. */
  caret?: number;
}

export function texKeys(): readonly TexKey[] {
  // An English teacher writes tan and cot; a Russian one tg and ctg.
  const english = appLocale() === 'en';
  return [
    { id: 'fraction', label: 'a⁄b', title: tr('Дробь'), tex: '\\frac{}{}', caret: 6 },
    { id: 'root', label: '√', title: tr('Корень'), tex: '\\sqrt{}', caret: 6 },
    { id: 'power', label: 'xⁿ', title: tr('Степень'), tex: '^{}', caret: 2 },
    { id: 'index', label: 'xₙ', title: tr('Индекс'), tex: '_{}', caret: 2 },
    { id: 'dot', label: '·', title: tr('Умножить'), tex: '\\cdot ' },
    { id: 'degree', label: '°', title: tr('Градус'), tex: '^\\circ ' },
    { id: 'angle', label: '∠', title: tr('Угол'), tex: '\\angle ' },
    { id: 'triangle', label: '△', title: tr('Треугольник'), tex: '\\triangle ' },
    { id: 'perpendicular', label: '⊥', title: tr('Перпендикулярно'), tex: '\\perp ' },
    { id: 'parallel', label: '∥', title: tr('Параллельно'), tex: '\\parallel ' },
    { id: 'approx', label: '≈', title: tr('Приближённо равно'), tex: '\\approx ' },
    { id: 'sin', label: 'sin', title: tr('Синус'), tex: '\\sin ' },
    { id: 'cos', label: 'cos', title: tr('Косинус'), tex: '\\cos ' },
    { id: 'tg', label: english ? 'tan' : 'tg', title: tr('Тангенс'), tex: english ? '\\tan ' : '\\operatorname{tg} ' },
    { id: 'ctg', label: english ? 'cot' : 'ctg', title: tr('Котангенс'), tex: english ? '\\cot ' : '\\operatorname{ctg} ' },
    { id: 'vector', label: 'a⃗', title: tr('Вектор'), tex: '\\overrightarrow{}', caret: 16 },
    { id: 'overline', label: 'x̄', title: tr('Черта сверху'), tex: '\\overline{}', caret: 10 },
    { id: 'notEqual', label: '≠', title: tr('Не равно'), tex: '\\neq ' },
    { id: 'lessOrEqual', label: '≤', title: tr('Меньше или равно'), tex: '\\leq ' },
    { id: 'greaterOrEqual', label: '≥', title: tr('Больше или равно'), tex: '\\geq ' },
    { id: 'pi', label: 'π', title: tr('Число пи'), tex: '\\pi ' },
  ];
}

/** `text` with `inserted` in place of the selection `[start, end)`, and the caret after what was inserted. */
export function insertAtCaret(
  text: string,
  start: number,
  end: number,
  inserted: string,
  caret = inserted.length,
): { value: string; caret: number } {
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(end, text.length));
  return { value: text.slice(0, from) + inserted + text.slice(to), caret: from + caret };
}
