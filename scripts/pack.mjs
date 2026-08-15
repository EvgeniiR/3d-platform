/**
 * Упаковывает собранную страницу в самораспаковывающийся dist/app.html.
 *
 * Стили и скрипт складываются в один сжатый блок, а в файле остаётся крошечный
 * загрузчик, который разжимает его штатным DecompressionStream и вставляет обратно.
 * Файл по-прежнему открывается двойным кликом без сервера и интернета, но весит
 * вдвое меньше, а в «Просмотре кода» вместо исходников — база64.
 *
 * Защита тут ровно такая, какой её делает сжатие: от случайного чтения, не от
 * целенаправленного — распаковать base64+gzip несложно. Полноценный обфускатор
 * не подключается намеренно: он раздувает файл в разы и роняет частоту кадров.
 */
import { gzipSync } from 'node:zlib';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSelfContained, kb, tagBlock } from './lib/html.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const requestedOutDir = process.argv[2] ?? 'dist';
const outDir = resolve(root, requestedOutDir);
const relativeOutDir = relative(root, outDir);
if (!relativeOutDir || relativeOutDir.startsWith('..') || isAbsolute(relativeOutDir)) {
  throw new Error('Каталог сборки должен находиться внутри проекта');
}
const sourcePath = resolve(outDir, 'index.html');
const targetPath = resolve(outDir, 'app.html');

const source = readFileSync(sourcePath, 'utf8');
const style = tagBlock(source, /<style[^>]*>/, '</style>');
const script = tagBlock(source, /<script type="module"[^>]*>/, '</script>');

const payload = gzipSync(Buffer.from(JSON.stringify({ css: style.inner, js: script.inner }), 'utf8'), { level: 9 });

/**
 * Загрузчик — обычный скрипт, а не модуль: так он работает и с file://.
 * Разжатый код вставляется инлайновым модулем, который тоже исполняется с file://
 * (ограничение касается только внешних src), поэтому формат сборки менять не нужно.
 */
const loader = `<div id="loading" style="font:14px system-ui;padding:24px;color:#64748b">Загрузка…</div>
<script id="payload" type="application/octet-stream">${payload.toString('base64')}</script>
<script>
(function () {
  var holder = document.getElementById('payload');
  var loading = document.getElementById('loading');
  function fail(text) {
    if (loading) loading.textContent = text;
  }
  if (typeof DecompressionStream !== 'function') {
    fail('Нужен браузер посвежее: Chrome 80+, Firefox 113+ или Safari 16.4+. Рядом лежит несжатый index.html.');
    return;
  }
  var bytes = Uint8Array.from(atob(holder.textContent.trim()), function (c) { return c.charCodeAt(0); });
  var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  new Response(stream).text().then(function (text) {
    var parts = JSON.parse(text);
    holder.remove();
    if (loading) loading.remove();
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: parts.css }));
    // Инлайновый модуль исполняется и с file:// — ограничение касается только внешних src.
    document.body.appendChild(Object.assign(document.createElement('script'), { type: 'module', textContent: parts.js }));
  }).catch(function (error) {
    fail('Не удалось распаковать страницу: ' + error);
  });
})();
</script>`;

// Всё остальное — доктайп, мета-теги, контейнер #root — остаётся из сборки как есть.
// Стиль просто вырезается: загрузчик вернёт его из сжатого блока.
const [first, second] = [style, script].sort((a, b) => a.start - b.start);
const page = source.slice(0, first.start) + source.slice(first.end, second.start) + loader + source.slice(second.end);

assertSelfContained(page);
writeFileSync(targetPath, page);

const saved = Math.round((1 - page.length / source.length) * 100);
console.log(`${relativeOutDir}/app.html: ${kb(source.length)} → ${kb(page.length)} (−${saved} %), распаковка при запуске`);
