import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { randomUUID } from 'node:crypto';
import {
  HEAD_FENCE, HEAD_PLACEHOLDER, INTRO_FENCE, INTRO_PLACEHOLDER,
  renderHtmlOpen, renderSiteHead, renderSiteIntro, siteVariantLocale,
} from './src/i18n/sitePage';
import { renderThemeBoot, THEME_BOOT_PLACEHOLDER } from './src/app/themeStorage';

const buildId = randomUUID();

/**
 * Search and link-preview metadata of the page, from one source (`src/i18n/sitePage.ts`).
 *
 * `index.html` holds three placeholders; the first hook fills them — the head block and the
 * introduction with the bare address's variant, and the stored-theme script (`themeStorage.ts`) —
 * in `npm run dev` too. The second hook runs after the single-file plugin has
 * inlined everything, takes the finished page and emits the two explicit-language
 * documents from it, by swapping the fenced head block, the fenced introduction and the
 * `<html>` tag. Each swap must hit exactly once: a page that silently kept the wrong
 * language's canonical address would be indexed under the wrong URL.
 */
function sitePages(): Plugin {
  return {
    name: 'site-pages',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        for (const placeholder of [THEME_BOOT_PLACEHOLDER, HEAD_PLACEHOLDER, INTRO_PLACEHOLDER]) {
          if (html.split(placeholder).length !== 2) throw new Error(`index.html must hold ${placeholder} exactly once`);
        }
        // The theme script stays outside the fenced head block on purpose: the packed offline
        // page (`scripts/pack.mjs`) drops that block but keeps the rest of the head.
        return html.replace(THEME_BOOT_PLACEHOLDER, () => renderThemeBoot())
          .replace(HEAD_PLACEHOLDER, () => renderSiteHead('bare'))
          .replace(INTRO_PLACEHOLDER, () => renderSiteIntro('ru'));
      },
    },
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (!page || page.type !== 'asset') throw new Error('The built index.html is missing');
      const source = String(page.source);
      const swap = (text: string, from: string, to: string, what: string) => {
        if (text.split(from).length !== 2) throw new Error(`${what} must occur exactly once in the built page`);
        return text.replace(from, () => to);
      };
      const fenced = (text: string, fence: { open: string; close: string }) => {
        const start = text.indexOf(fence.open);
        const end = text.indexOf(fence.close, start);
        if (start < 0 || end < 0) throw new Error(`${fence.open} is missing from the built page`);
        return text.slice(start, end + fence.close.length);
      };
      for (const variant of ['ru', 'en'] as const) {
        let text = swap(source, fenced(source, HEAD_FENCE), renderSiteHead(variant), 'The head block');
        text = swap(text, fenced(source, INTRO_FENCE), renderSiteIntro(siteVariantLocale(variant)), 'The introduction');
        text = swap(text, renderHtmlOpen('bare'), renderHtmlOpen(variant), 'The <html> tag');
        this.emitFile({ type: 'asset', fileName: `index.${variant}.html`, source: text });
      }
    },
  };
}

/**
 * The build produces one self-contained index.html: it can be put on a flash drive or into a
 * folder on a school computer and opened with a double click — without the internet, a
 * server or installing anything.
 */
export default defineConfig({
  base: './',
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(buildId) },
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true }), {
    name: 'site-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ buildId }) });
    },
  }, sitePages()],
  // The license comments of three.js and KaTeX are not needed in the finished page:
  // they are extra bytes and extra hints about what is inside.
  esbuild: { legalComments: 'none' },
  build: {
    target: 'es2022',
    minify: 'esbuild',
    cssCodeSplit: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    chunkSizeWarningLimit: 8000,
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
});
