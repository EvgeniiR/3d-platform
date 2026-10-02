import { tr } from '../i18n/messages';
/**
 * A statement written as a string with subject placeholders.
 *
 * `In the cube {figure} with edge {param:a} find the angle between {field:l1} and {field:l2}.`
 *
 * This is a form of writing for a person and for generation: references are named by meaning,
 * not by internal keys, and the label of each one is then built from the current model —
 * renaming a point or changing the size does not break the statement.
 *
 * One implementation for the taskbook and for document parsing: two different compilers of one
 * syntax would diverge at the first edit.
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
 * @param resolvePoint a point's name → its id; `null` if there is no such point.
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

    if (!reference) return { ok: false, error: tr("не удалось разобрать ссылку «{{0}}»", [match[0]]) };
    nodes.push(statementReferenceNode(reference));
    offset = index + match[0].length;
  }

  if (offset < template.length) nodes.push(statementTextNode(template.slice(offset)));
  return { ok: true, nodes: nodes.length > 0 ? nodes : [statementTextNode('')] };
}
