import { readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { RULES } from '../ui/themeTokens.testSupport';
import { parseSource, productFiles, sourceFilesIn } from './sourceFiles';

const SRC = resolve('src');
const PRESENT = resolve('src/present');
/** What a presentation may reach in the repository; nothing else, so that it shares no state with the workspace. */
const ALLOWED_LAYERS = ['i18n', 'math', 'geometry', 'vendor'].map((layer) => resolve(SRC, layer));
const ALLOWED_PACKAGES = /^(?:three|react)(?:\/|$)/;

interface Dependency {
  specifier: string;
  dynamic: boolean;
}

/** Every module a file names, whatever the form: import, re-export, dynamic import or an import type. */
function dependenciesOf(file: string): Dependency[] {
  const found: Dependency[] = [];
  const named = (node: ts.Node | undefined, dynamic: boolean) => {
    if (node && ts.isStringLiteralLike(node)) found.push({ specifier: node.text, dynamic });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) named(node.moduleSpecifier, false);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) named(node.argument.literal, false);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) named(node.arguments[0], true);
    ts.forEachChild(node, visit);
  };
  visit(parseSource(file));
  return found;
}

const within = (path: string, directory: string) => path === directory || path.startsWith(directory + sep);
const name = (file: string) => relative(SRC, file);

describe('the presentations module stands apart', () => {
  it('reaches only three, React and the layers below the document', () => {
    const files = sourceFilesIn(PRESENT).filter((file) => productFiles().includes(file));
    expect(files.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const file of files) {
      for (const { specifier } of dependenciesOf(file)) {
        if (!specifier.startsWith('.')) {
          if (!ALLOWED_PACKAGES.test(specifier)) offenders.push(`${name(file)} → ${specifier}`);
          continue;
        }
        const target = resolve(dirname(file), specifier);
        if (!within(target, PRESENT) && !ALLOWED_LAYERS.some((layer) => within(target, layer)))
          offenders.push(`${name(file)} → ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('is reached from the rest of the source only by the dynamic import of the route', () => {
    const reaches: string[] = [];
    // A test may read a show: the address at its end is checked against the application's own parser.
    const product = new Set(productFiles());
    const outside = sourceFilesIn(SRC).filter(
      (file) => product.has(file) && !within(file, PRESENT) && readFileSync(file, 'utf8').includes('present'),
    );
    for (const file of outside) {
      for (const { specifier, dynamic } of dependenciesOf(file)) {
        if (specifier.startsWith('.') && within(resolve(dirname(file), specifier), PRESENT))
          reaches.push(`${name(file)} ${dynamic ? 'dynamic' : 'static'}`);
      }
    }
    expect(reaches).toEqual(['main.tsx dynamic']);
  });

  it('hangs every rule of its stylesheet under its root class, because the build merges all CSS into one file', () => {
    const rules = RULES.filter((rule) => rule.file.startsWith('present/'));
    const selectors = rules.flatMap((rule) => rule.selector.split(',').map((selector) => selector.trim()));
    expect(selectors.length).toBeGreaterThan(10);
    expect(selectors.filter((selector) => !/^\.present(?![\w-])/.test(selector))).toEqual([]);
    // Responsive rules are plain selectors too. CSS nesting would reach the browser unlowered.
    expect(rules.flatMap((rule) => rule.context).filter((parent) => !parent.startsWith('@media '))).toEqual([]);
  });
});
