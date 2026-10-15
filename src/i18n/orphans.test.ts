import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import english from './en.json';
import { LIBRARY } from '../tasks/library';
import { parseSource, productFiles } from '../test/sourceFiles';

/**
 * Every string the product source spells out: a literal, a template without substitutions, a
 * constant concatenation of those, the text of a JSX element. A message is looked up by its
 * Russian source text, so a catalog key that no module spells out can no longer be asked for.
 * A key is not required to sit inside a `tr(...)` call: it may come through a constant, a table
 * or a task record before it reaches one, and any of those spellings keeps it alive.
 */
function spelledOut(): Set<string> {
  const found = new Set<string>();
  const fold = (node: ts.Node): string | null => {
    if (ts.isStringLiteralLike(node)) return node.text;
    if (ts.isParenthesizedExpression(node)) return fold(node.expression);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = fold(node.left);
      const right = fold(node.right);
      return left !== null && right !== null ? left + right : null;
    }
    return null;
  };
  for (const file of productFiles()) {
    const visit = (node: ts.Node): void => {
      const text = fold(node);
      if (text !== null) found.add(text);
      if (ts.isJsxText(node)) found.add(node.text.replace(/\s+/g, ' ').trim());
      ts.forEachChild(node, visit);
    };
    visit(parseSource(file));
  }
  // The built-in tasks are assembled by builders, so their texts exist only once the library is loaded.
  for (const task of LIBRARY) for (const text of [task.title, task.statement, task.focus]) if (text) found.add(text);
  return found;
}

describe('the English catalog', () => {
  it('holds no message that the product no longer asks for', () => {
    const spelled = spelledOut();
    const orphans = Object.keys(english).filter((key) => {
      const [source, context] = key.split('::');
      return !spelled.has(source) || (context !== undefined && !spelled.has(context));
    });
    expect(orphans, 'delete these keys from src/i18n/en.json').toEqual([]);
  });
});
