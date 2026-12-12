import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { expect, test } from 'vitest';
import config from '../../vite.config';
import type { Plugin } from 'vite';
import { sourceFilesIn } from './sourceFiles';

function chunkSelector(worker = false) {
  const output = worker ? config.worker?.rollupOptions?.output : config.build?.rollupOptions?.output;
  if (!output || Array.isArray(output) || typeof output.manualChunks !== 'function') {
    throw new Error('Both runtime builds need an explicit chunk selector');
  }
  return output.manualChunks;
}

test('the board and workers share chunk boundaries and can resolve the locale before loading translations', () => {
  const select = chunkSelector();
  expect(chunkSelector(true)).toBe(select);
  const api = { getModuleIds: () => [][Symbol.iterator](), getModuleInfo: () => null };
  const locale = select(resolve('src/i18n/locale.ts'), api);
  expect(locale).toBe('locale');
  for (const file of ['sitePage.ts', 'publicPage.ts']) expect(select(resolve('src/i18n', file), api)).toBe(locale);
  expect(select(resolve('src/i18n/messages.ts'), api)).toBe('i18n');
  expect(select(resolve('src/i18n/en.json'), api)).toBe('english');
  expect(select(resolve('src/tasks/book/supplement1.ts'), api)).toBe('taskbook');
  expect(select(resolve('src/solve/claim/resourceClosureEncoding.ts'), api)).toBe('solve-proof');
  expect(select(resolve('src/solve/planning/constructionRequests.ts'), api)).toBe('solve-proof');
  expect(select(resolve('src/solve/definitions/declarations.ts'), api)).toBe('solve-proof');
  expect(select(resolve('src/solve/claim/schoolProofNames.ts'), api)).toBe('solve-proof');
  for (const file of [
    'claim/crossedFaceRatios',
    'claim/semanticPublication',
    'claim/semanticExplanationRender',
    'claim/menelausReading',
    'claim/presentationFinalize',
    'planeNames',
    'planeNameOrder',
    'sectionProjectionArea',
  ])
    expect(select(resolve(`src/solve/${file}.ts`), api)).toBe('solve-presentation');
  expect(select(resolve('src/solve/sections/solve.ts'), api)).toBe('solve-sections');
  expect(select(resolve('src/solve/solvers.ts'), api)).toBe('solve');
  for (const file of ['PresentationPage.tsx', 'engine/timeline.ts', 'stage/threeStage.ts', 'stage/diagram.ts'])
    expect(select(resolve(`src/present/${file}`), api)).toBe('present');
  for (const id of ['projection', 'sections', 'angles', 'distances', 'volume', 'paths', 'coordinates']) {
    expect(select(resolve(`src/present/topics/${id}/topic.ts`), api)).toBe(`present-topic-${id}`);
  }
  // Shared with the application: inside `present` they would make the application import that chunk.
  expect(select(resolve('node_modules/react/jsx-runtime.js'), api)).toBe('react');
  expect(select('\0vite/preload-helper.js', api)).toBe('react');
});

function bundleHook(name: string) {
  const plugin = (config.plugins ?? [])
    .flat()
    .find((entry) => entry && typeof entry === 'object' && 'name' in entry && entry.name === name) as Plugin | undefined;
  const hook = plugin?.generateBundle;
  if (!hook) throw Error(`Missing build gate ${name}`);
  return (typeof hook === 'function' ? hook : hook.handler) as (
    this: { error(message: string): never; emitFile(file: unknown): string },
    options: unknown,
    bundle: Record<string, unknown>,
    write: boolean,
  ) => void;
}

test('the hosting gate counts bytes for every emitted file, including WASM and worker assets', () => {
  const gate = bundleHook('bounded-runtime-assets');
  const context = {
    error(message: string): never {
      throw Error(message);
    },
    emitFile() {
      return '';
    },
  };
  for (const bytes of [1899999, 1900000, 1900001]) {
    for (const file of [
      { type: 'asset', source: new Uint8Array(bytes) },
      { type: 'chunk', code: 'x'.repeat(bytes) },
    ]) {
      const run = () => gate.call(context, {}, { 'assets/runtime': file }, false);
      if (bytes <= 1900000) expect(run).not.toThrow();
      else expect(run).toThrow('1.9 MB');
    }
  }
  expect(() => gate.call(context, {}, { 'assets/worker.js': { type: 'asset', source: 'Я'.repeat(950001) } }, false)).toThrow('1.9 MB');
});

test('the build refuses a presentation chunk that anything but a dynamic import reaches', () => {
  const gate = bundleHook('isolated-present-chunk');
  const context = {
    error(message: string): never {
      throw Error(message);
    },
    emitFile() {
      return '';
    },
  };
  const chunk = (fileName: string, name: string, imports: string[] = []) => ({ type: 'chunk', fileName, name, imports });
  const bundle = (entryImports: string[], playerImports = ['three.js'], topicImports = ['present.js']) => ({
    'index.js': chunk('index.js', 'index', entryImports),
    'present.js': chunk('present.js', 'present', playerImports),
    'first.js': chunk('first.js', 'present-topic-first', topicImports),
    'second.js': chunk('second.js', 'present-topic-second', ['present.js']),
    'three.js': chunk('three.js', 'three'),
  });
  expect(() => gate.call(context, {}, bundle(['three.js']), false)).not.toThrow();
  expect(() => gate.call(context, {}, bundle(['present.js']), false)).toThrow('index.js statically imports present.js');
  expect(() => gate.call(context, {}, bundle(['first.js']), false)).toThrow('index.js statically imports first.js');
  expect(() => gate.call(context, {}, bundle([], ['first.js']), false)).toThrow('present.js statically imports first.js');
  expect(() => gate.call(context, {}, bundle([], [], ['second.js']), false)).toThrow('first.js statically imports second.js');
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
