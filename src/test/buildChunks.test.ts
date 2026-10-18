import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';
import config from '../../vite.config';
import { sourceFilesIn } from './sourceFiles';

function chunkSelector(worker = false) {
  const output = worker ? config.worker?.rollupOptions?.output : config.build?.rollupOptions?.output;
  if (!output || Array.isArray(output) || typeof output.manualChunks !== 'function') {
    throw new Error('Both runtime builds need an explicit chunk selector');
  }
  return output.manualChunks;
}

test('the main thread and worker share the same chunk boundaries and keep locale initialization together', () => {
  const select = chunkSelector();
  expect(chunkSelector(true)).toBe(select);
  const api = { getModuleIds: () => [][Symbol.iterator](), getModuleInfo: () => null };
  const locale = select(resolve('src/i18n/locale.ts'), api);
  expect(locale).toBeDefined();
  expect(select(resolve('src/i18n/messages.ts'), api)).toBe(locale);
  expect(select(resolve('src/i18n/en.json'), api)).toBe(locale);
});

test('the runtime source graph has no circular dependencies between named chunks', () => {
  const files = sourceFilesIn(resolve('src')).filter((file) => !/\.test(?:Support)?\.tsx?$/.test(file));
  const sources = new Set(files);
  const select = chunkSelector();
  const api = { getModuleIds: () => sources.values(), getModuleInfo: () => null };
  const chunks = new Map(files.map((file) => [file, select(file, api)]));
  const imports = new Map<string, string[]>();

  for (const file of files) {
    // Type-only imports do not cross a runtime boundary. Transpile before reading the
    // imports so mixed declarations and types used only in annotations disappear too.
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    });
    const parsed = ts.createSourceFile(file, outputText, ts.ScriptTarget.Latest, true);
    const dependencies: string[] = [];
    for (const statement of parsed.statements) {
      if (
        !(ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) ||
        !statement.moduleSpecifier ||
        !ts.isStringLiteral(statement.moduleSpecifier)
      )
        continue;
      const specifier = statement.moduleSpecifier.text;
      if (!specifier.startsWith('.')) continue;
      const path = resolve(dirname(file), specifier);
      const dependency = [path, `${path}.ts`, `${path}.tsx`, resolve(path, 'index.ts')].find((candidate) => sources.has(candidate));
      if (dependency) dependencies.push(dependency);
    }
    imports.set(file, dependencies);
  }

  const edges = new Map<string, Set<string>>();
  for (const [file, chunk] of chunks) {
    if (!chunk) continue;
    const dependencies = edges.get(chunk) ?? new Set<string>();
    edges.set(chunk, dependencies);
    const visited = new Set<string>();
    const follow = (dependency: string): void => {
      const target = chunks.get(dependency);
      if (target) {
        if (target !== chunk) dependencies.add(target);
        return;
      }
      // A manual chunk also pulls in unassigned dependencies; follow those until
      // another named boundary rather than pretending every directory is a chunk.
      if (visited.has(dependency)) return;
      visited.add(dependency);
      imports.get(dependency)?.forEach(follow);
    };
    imports.get(file)?.forEach(follow);
  }

  const cycles = new Set<string>();
  const visited = new Set<string>();
  const visit = (chunk: string, path: string[]): void => {
    const start = path.indexOf(chunk);
    if (start >= 0) {
      cycles.add([...path.slice(start), chunk].join(' → '));
      return;
    }
    if (visited.has(chunk)) return;
    for (const dependency of edges.get(chunk) ?? []) visit(dependency, [...path, chunk]);
    visited.add(chunk);
  };
  for (const chunk of edges.keys()) visit(chunk, []);
  expect([...cycles], 'circular chunks can reorder initialization or deadlock top-level await').toEqual([]);
});
