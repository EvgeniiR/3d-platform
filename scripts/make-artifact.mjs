/**
 * Готовит собранную страницу к публикации как встраиваемый артефакт.
 *
 * Хостинг артефактов сам оборачивает содержимое в <!doctype html><head></head><body>,
 * поэтому из автономного dist/index.html нужно достать «начинку»: заголовок,
 * встроенные стили, корневой контейнер и встроенный скрипт. Никаких внешних
 * ссылок в результате быть не должно — их запрещает политика безопасности.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSelfContained, tagContent } from './lib/html.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(resolve(root, 'dist/index.html'), 'utf8');
const target = resolve(root, 'dist/artifact.html');

const title = tagContent(source, /<title[^>]*>/, '</title>').trim();
const style = tagContent(source, /<style[^>]*>/, '</style>');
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
console.log(`dist/artifact.html: ${Math.round(page.length / 1024)} КБ, заголовок «${title}»`);
