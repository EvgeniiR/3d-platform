/** Packs the offline page into a self-extracting HTML file using native gzip decoding. */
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
  throw new Error('The build directory must be inside the project');
}
const sourcePath = resolve(outDir, 'index.html');
const targetPath = resolve(outDir, 'app.html');

const source = readFileSync(sourcePath, 'utf8');
// The application's own style: the search metadata block carries a small `<style>` of its
// own (the introduction), which is dropped below and must not be taken for it.
const style = tagBlock(source, /<style rel="stylesheet"[^>]*>/, '</style>');
const script = tagBlock(source, /<script type="module"[^>]*>/, '</script>');

const payload = gzipSync(Buffer.from(JSON.stringify({ css: style.inner, js: script.inner }), 'utf8'), { level: 9 });

/** A plain inline loader also works on file://; the decoded application is an inline module. */
const loader = `<div id="loading" style="font:14px system-ui;padding:24px;color:#64748b">Загрузка / Loading…</div>
<script id="payload" type="application/octet-stream">${payload.toString('base64')}</script>
<script>
(function () {
  var holder = document.getElementById('payload');
  var loading = document.getElementById('loading');
  var preference = new URL(location.href).searchParams.get('lang');
  if (preference !== 'ru' && preference !== 'en') {
    for (var store of ['localStorage', 'sessionStorage']) {
      try {
        var saved = window[store].getItem('stereometry.locale');
        if (saved === 'ru' || saved === 'en') { preference = saved; break; }
      } catch (_) {}
    }
  }
  var russian = preference === 'ru' || (preference !== 'en' && (navigator.languages || [navigator.language]).some(function (tag) { return /^ru(?:-|$)/i.test(tag); }));
  function fail(text) {
    if (loading) loading.textContent = text;
  }
  if (typeof DecompressionStream !== 'function') {
    fail(russian ? 'Нужен современный браузер с поддержкой DecompressionStream. Можно открыть несжатый index.html рядом с этим файлом.' : 'Use a modern browser with DecompressionStream support, or open the uncompressed index.html beside this file.');
    return;
  }
  var bytes = Uint8Array.from(atob(holder.textContent.trim()), function (c) { return c.charCodeAt(0); });
  var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  new Response(stream).text().then(function (text) {
    var parts = JSON.parse(text);
    holder.remove();
    if (loading) loading.remove();
    document.head.appendChild(Object.assign(document.createElement('style'), { textContent: parts.css }));
    // Inline modules work on file://; only external module sources are restricted.
    document.body.appendChild(Object.assign(document.createElement('script'), { type: 'module', textContent: parts.js }));
  }).catch(function (error) {
    fail((russian ? 'Не удалось распаковать страницу: ' : 'Could not unpack the application: ') + error);
  });
})();
</script>`;

/**
 * The page that travels on a flash drive carries no search metadata: its canonical address,
 * favicon links and preview picture point at the website, and the introduction would sit
 * next to the loader's own message. The fences are written by `src/i18n/sitePage.ts`; the
 * tab title is kept.
 */
function withoutSiteMetadata(text) {
  const head = /<!--site-head:begin-->[\s\S]*?<!--site-head:end-->/.exec(text);
  const intro = /<!--site-intro:begin-->[\s\S]*?<!--site-intro:end-->/.exec(text);
  const title = head && /<title>[\s\S]*?<\/title>/.exec(head[0]);
  if (!head || !intro || !title) throw new Error('The search metadata fences were not found in the build');
  return text.replace(head[0], () => title[0]).replace(intro[0], () => '');
}

// Keep the doctype, metadata and root element; the loader restores styles and the module.
const [first, second] = [style, script].sort((a, b) => a.start - b.start);
const page = withoutSiteMetadata(source.slice(0, first.start) + source.slice(first.end, second.start) + loader + source.slice(second.end));

assertSelfContained(page);
writeFileSync(targetPath, page);

const saved = Math.round((1 - page.length / source.length) * 100);
console.log(`${relativeOutDir}/app.html: ${kb(source.length)} → ${kb(page.length)} (−${saved} %), unpacked at startup`);
