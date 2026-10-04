/**
 * Prepares the built page for publication as an embeddable artifact.
 *
 * The artifact host itself wraps the content in <!doctype html><head></head><body>,
 * so the "filling" has to be extracted from the self-contained dist/index.html: the title,
 * the inline styles, the root container and the inline script. The result must contain no
 * external references — the security policy forbids them.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSelfContained, tagContent } from './lib/html.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(resolve(root, 'dist/index.html'), 'utf8');
const target = resolve(root, 'dist/artifact.html');

const title = tagContent(source, /<title[^>]*>/, '</title>').trim();
// Not the introduction's own `<style>` in the search metadata block.
const style = tagContent(source, /<style rel="stylesheet"[^>]*>/, '</style>');
const script = tagContent(source, /<script type="module"[^>]*>/, '</script>');

const page = [
  `<title>${title}</title>`,
  '<style>',
  style,
  '</style>',
  '<div id="root"></div>',
  '<script type="module">',
  script,
  '</script>',
  '',
].join('\n');

assertSelfContained(page);
writeFileSync(target, page);
console.log(`dist/artifact.html: ${Math.round(page.length / 1024)} KB, title «${title}»`);
