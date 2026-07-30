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

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(resolve(root, 'dist/index.html'), 'utf8');
const target = resolve(root, 'dist/artifact.html');

/** Содержимое единственного тега: открывающий ищем регулярным выражением, закрывающий — по строке. */
function tagContent(openPattern, close) {
  const match = openPattern.exec(source);
  if (!match) throw new Error(`В сборке не найден тег ${openPattern}`);
  const contentStart = match.index + match[0].length;
  const end = source.indexOf(close, contentStart);
  if (end === -1) throw new Error(`В сборке не найден ${close}`);
  return source.slice(contentStart, end);
}

const title = tagContent(/<title[^>]*>/, '</title>').trim();
const style = tagContent(/<style[^>]*>/, '</style>');
const script = tagContent(/<script type="module"[^>]*>/, '</script>');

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

// Страница обязана быть самодостаточной: ни одной загрузки со стороны.
const external = [...page.matchAll(/(?:src|href)\s*=\s*["'](?!data:|#)([^"']+)["']/g)].map((m) => m[1]);
if (external.length > 0) {
  throw new Error(`Остались внешние ресурсы: ${external.slice(0, 5).join(', ')}`);
}

writeFileSync(target, page);
console.log(`dist/artifact.html: ${Math.round(page.length / 1024)} КБ, заголовок «${title}»`);
