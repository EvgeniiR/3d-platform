/**
 * Reading the repository's own source from a test: the files of a directory tree and their
 * parsed syntax. Used by the checks that enforce a rule over the whole code base.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

/** Every `.ts` / `.tsx` file under the directory, tests and their support modules included. */
export function sourceFilesIn(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFilesIn(resolve(directory, entry.name))
      : /\.tsx?$/.test(entry.name)
        ? [resolve(directory, entry.name)]
        : [],
  );
}

/** A file of the product itself: not a test and not a module that exists only for tests. */
function isProductFile(file: string): boolean {
  return !/\.test(?:Support)?\.tsx?$/.test(file);
}

/** The product source of `src/` and `server/`. */
export function productFiles(): string[] {
  return [...sourceFilesIn(resolve('src')), ...sourceFilesIn(resolve('server'))].filter(isProductFile);
}

export function parseSource(file: string): ts.SourceFile {
  return ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
}
