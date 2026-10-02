import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import english from './en.json';
import { LIBRARY } from '../tasks/library';
import { tr } from './messages';

const catalog: Record<string, string> = english;
function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? files(resolve(directory, entry.name)) : /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [resolve(directory, entry.name)] : []);
}
const tokens = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map(match => match[0]).sort();

describe('reviewed English product catalog', () => {
  it('covers every literal product message and every complete built-in statement', () => {
    const missing = new Set<string>();
    for (const file of [...files(resolve('src')), ...files(resolve('server'))]) {
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'tr') {
          const [message, , , context] = node.arguments;
          if (message && ts.isStringLiteralLike(message)) {
            const key = context && ts.isStringLiteralLike(context) ? `${message.text}::${context.text}` : message.text;
            if (!catalog[key]?.trim()) missing.add(key);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    for (const task of LIBRARY) {
      for (const text of [task.title, task.statement, task.focus]) if (text && !catalog[text]?.trim()) missing.add(text);
    }
    expect([...missing]).toEqual([]);
  });

  it('preserves mathematical and reference placeholders, TeX commands and interpolation arguments', () => {
    const failures: string[] = [];
    for (const [key, translated] of Object.entries(catalog)) {
      const source = key.split('::')[0];
      if (!translated.trim() || /[А-Яа-яЁё]/.test(translated)) failures.push(`Incomplete: ${key}`);
      if (/\b(?:EGE|FIPI)\b|Unified State Exam/i.test(translated)) failures.push(`Unfamiliar exam name: ${key}`);
      for (const pattern of [/\{\{\d+\}\}/g, /\{(?:figure|point|line|face|field|param|given|body|polyhedron)(?::[^{}]*)?\}/g, /\\[a-zA-Z]+/g]) {
        const stripProse = pattern.source.startsWith('\\{(?:');
        const from = stripProse ? source.replace(/\\text\{[^{}]*\}/g, '') : source;
        const to = stripProse ? translated.replace(/\\text\{[^{}]*\}/g, '') : translated;
        if (JSON.stringify(tokens(from, pattern)) !== JSON.stringify(tokens(to, pattern))) failures.push(`Tokens changed: ${key}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('keeps inserted user text literal and distinguishes redo from resetting a plane', () => {
    expect(tr('Добавить точку: {{0}}', ['Моё имя {{1}}'], 'en')).toBe('Add point: Моё имя {{1}}');
    expect(tr('Вернуть', [], 'en', 'history.redo')).toBe('Redo');
    expect(tr('Вернуть', [], 'en')).toBe('Reset');
    expect(tr('Вернуть', [], 'ru', 'history.redo')).toBe('Вернуть');
  });
});
