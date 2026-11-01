import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import english from './en.json';
import { LIBRARY } from '../tasks/library';
import { tr } from './messages';
import { parseSource, sourceFilesIn } from '../test/sourceFiles';

const catalog: Record<string, string> = english;
const tokens = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[0]).sort();

describe('reviewed English product catalog', () => {
  it('covers every literal product message and every complete built-in statement', () => {
    const missing = new Set<string>();
    for (const file of [...sourceFilesIn(resolve('src')), ...sourceFilesIn(resolve('server'))].filter((name) => !/\.test\./.test(name))) {
      const source = parseSource(file);
      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          (node.expression.text === 'tr' || node.expression.text === 'trRich')
        ) {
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
      for (const pattern of [
        /\{\{\d+\}\}/g,
        /\{(?:figure|point|line|face|field|param|given|body|polyhedron)(?::[^{}]*)?\}/g,
        /\\[a-zA-Z]+/g,
      ]) {
        const stripProse = pattern.source.startsWith('\\{(?:');
        const from = stripProse ? source.replace(/\\text\{[^{}]*\}/g, '') : source;
        const to = stripProse ? translated.replace(/\\text\{[^{}]*\}/g, '') : translated;
        if (JSON.stringify(tokens(from, pattern)) !== JSON.stringify(tokens(to, pattern))) failures.push(`Tokens changed: ${key}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('has every key once: a duplicate would be resolved silently, the later one winning', () => {
    // JSON.parse keeps the last of two equal keys, so the file text is what is checked.
    const seen = new Map<string, number>();
    const duplicates: string[] = [];
    readFileSync(resolve('src/i18n/en.json'), 'utf8')
      .split('\n')
      .forEach((line, index) => {
        const key = /^\s*("(?:[^"\\]|\\.)*")\s*:/.exec(line)?.[1];
        if (key === undefined) return;
        const first = seen.get(key);
        if (first !== undefined) duplicates.push(`${key} (lines ${first} and ${index + 1})`);
        else seen.set(key, index + 1);
      });
    expect(duplicates).toEqual([]);
  });

  it('keeps inserted user text literal and distinguishes redo from resetting a plane', () => {
    expect(tr('Имя точки {{0}}', ['Моё имя {{1}}'], 'en')).toBe('Name of the Моё имя {{1}} point');
    expect(tr('Вернуть', [], 'en', 'history.redo')).toBe('Redo');
    expect(tr('Вернуть', [], 'en')).toBe('Reset');
    expect(tr('Вернуть', [], 'ru', 'history.redo')).toBe('Вернуть');
  });
});
