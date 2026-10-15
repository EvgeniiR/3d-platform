import { Fragment, type ReactNode } from 'react';
import { trPattern } from '../i18n/messages';

/**
 * `tr` for a sentence that carries elements: the message is looked up whole, with `{{0}}`,
 * `{{1}}` … standing where the elements go, so a translator and a reader see the sentence and
 * not the pieces around its markup. Strings and numbers among the values are placed as they are.
 */
export function trRich(source: string, values: readonly ReactNode[]): ReactNode {
  // Splitting on a capturing group leaves the placeholder numbers at the odd positions.
  return trPattern(source)
    .split(/\{\{(\d+)\}\}/)
    .map((part, index) => (index % 2 === 1 ? <Fragment key={index}>{values[Number(part)]}</Fragment> : part === '' ? null : part));
}
