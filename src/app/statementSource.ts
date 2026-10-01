/**
 * Условие, записанное строкой с предметными плейсхолдерами.
 *
 * `В кубе {figure} с ребром {param:a} найдите угол между {field:l1} и {field:l2}.`
 *
 * Это форма записи для человека и для генерации: ссылки называются по смыслу, а не
 * по внутренним ключам, и подпись каждой из них потом строится из текущей модели —
 * переименование точки или смена размера условие не ломают.
 *
 * Одна реализация на задачник и на разбор документа: два разных компилятора одного
 * синтаксиса разошлись бы при первой же правке.
 */

import {
  statementReferenceNode,
  statementTextNode,
  type StatementNode,
  type StatementReference,
} from './document';

const PLACEHOLDER = /\{(figure|body|field|param|given|point|line|face)(?::([^}]+))?\}/g;

export type CompileOutcome =
  | { ok: true; nodes: StatementNode[] }
  | { ok: false; error: string };

/**
 * @param resolvePoint имя точки → её id; `null`, если такой точки нет.
 */
export function compileStatementTemplate(
  template: string,
  resolvePoint: (name: string) => string | null,
): CompileOutcome {
  const nodes: StatementNode[] = [];
  let offset = 0;

  for (const match of template.matchAll(PLACEHOLDER)) {
    const index = match.index ?? 0;
    if (index > offset) nodes.push(statementTextNode(template.slice(offset, index)));
    const kind = match[1];
    const value = match[2] ?? '';
    let reference: StatementReference | null = null;

    if (kind === 'figure') reference = { kind: 'figure' };
    if (kind === 'body' && value) reference = { kind: 'body', bodyId: value };
    if (kind === 'field' && value) reference = { kind: 'taskField', key: value };
    if (kind === 'param' && value) reference = { kind: 'parameter', key: value };
    // «{given:foot}» is the whole clause of a phrase choice, see `StatementReference`.
    if (kind === 'given' && value) reference = { kind: 'parameter', key: value, clause: true };
    if (kind === 'point') {
      const id = resolvePoint(value);
      if (id) reference = { kind: 'point', pointId: id };
    }
    if (kind === 'line') {
      const [aName, bName] = value.split(',');
      const a = resolvePoint((aName ?? '').trim());
      const b = resolvePoint((bName ?? '').trim());
      if (a && b && a !== b) reference = { kind: 'line', a, b };
    }
    if (kind === 'face') {
      const refs = value.split(',').map((name) => resolvePoint(name.trim()));
      if (refs.length >= 3 && refs.every((id) => id !== null)) {
        reference = { kind: 'face', refs: refs as string[] };
      }
    }

    if (!reference) return { ok: false, error: `не удалось разобрать ссылку «${match[0]}»` };
    nodes.push(statementReferenceNode(reference));
    offset = index + match[0].length;
  }

  if (offset < template.length) nodes.push(statementTextNode(template.slice(offset)));
  return { ok: true, nodes: nodes.length > 0 ? nodes : [statementTextNode('')] };
}
