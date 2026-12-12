import { defineConfig, type Plugin } from 'vite';
import { catalogBuild } from './scripts/catalogBuild';
import react from '@vitejs/plugin-react';
import { randomUUID } from 'node:crypto';
import {
  HEAD_FENCE,
  HEAD_PLACEHOLDER,
  INTRO_FENCE,
  INTRO_PLACEHOLDER,
  renderHtmlOpen,
  renderSiteHead,
  renderSiteIntro,
  siteVariantLocale,
} from './src/i18n/sitePage';
import { renderThemeBoot, THEME_BOOT_PLACEHOLDER } from './src/app/themeStorage';
import { renderLocaleBoot } from './src/i18n/locale';

const buildId = randomUUID();

/**
 * Search and link-preview metadata of the page, from one source (`src/i18n/sitePage.ts`).
 *
 * `index.html` holds placeholders; the first hook fills them — the head block and the
 * introduction with the bare address's variant, and the stored-theme script (`themeStorage.ts`) —
 * in `npm run dev` too. The second hook takes the finished page and emits the two
 * explicit-language documents from it, by swapping the fenced head block, the fenced introduction and the
 * `<html>` tag. Each swap must hit exactly once: a page that silently kept the wrong
 * language's canonical address would be indexed under the wrong URL.
 */
function sitePages(): Plugin {
  return {
    name: 'site-pages',
    configurePreviewServer(server) {
      server.middlewares.use((request, _response, next) => {
        const url = new URL(request.url ?? '/', 'http://localhost');
        if (url.pathname === '/' && url.searchParams.get('lang') === 'en') request.url = '/index.en.html' + url.search;
        next();
      });
    },
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        const buildPlaceholder = '<!--site-build-->';
        const localePlaceholder = '<!--locale-boot-->';
        for (const placeholder of [THEME_BOOT_PLACEHOLDER, HEAD_PLACEHOLDER, INTRO_PLACEHOLDER, buildPlaceholder, localePlaceholder]) {
          if (html.split(placeholder).length !== 2) throw new Error(`index.html must hold ${placeholder} exactly once`);
        }
        // The theme script stays outside the fenced head block: the language variants swap
        // that block, and every variant needs the script.
        const english =
          !context.bundle && context.originalUrl && new URL(context.originalUrl, 'http://localhost').searchParams.get('lang') === 'en';
        return html
          .replace(renderHtmlOpen('bare'), renderHtmlOpen(english ? 'en' : 'bare'))
          .replace(THEME_BOOT_PLACEHOLDER, () => renderThemeBoot())
          .replace(HEAD_PLACEHOLDER, () => renderSiteHead(english ? 'en' : 'bare'))
          .replace(localePlaceholder, () => renderLocaleBoot())
          .replace(INTRO_PLACEHOLDER, () => renderSiteIntro(english ? 'en' : 'ru'))
          .replace(buildPlaceholder, context.bundle ? `<meta name="site-build" content="${buildId}" />` : '');
      },
    },
    generateBundle(_options, bundle) {
      const page = bundle['index.html'];
      if (!page || page.type !== 'asset') throw new Error('The built index.html is missing');
      // Start fetching the board while the locale and authentication requests are pending.
      // Direct visits to presentations and analytics skip the workspace.
      const board = Object.values(bundle).find((file) => file.type === 'chunk' && file.name === 'App');
      if (!board) throw new Error('Missing workspace entry');
      const modules = new Set([board.fileName]);
      for (const name of modules) {
        const chunk = bundle[name];
        if (chunk?.type !== 'chunk') continue;
        for (const id of chunk.imports) modules.add(id);
      }
      const imports = Array.from(modules).filter((id) => {
        const chunk = bundle[id];
        return chunk?.type === 'chunk' && !chunk.isEntry && chunk.code.length > 32_768;
      });
      const preload = `<script>if(location.hash!=='#analytics'&&!location.hash.startsWith('#presentation=')){for(const name of ${JSON.stringify(imports)}){const link=document.createElement('link');link.rel='modulepreload';link.href='./'+name;document.head.append(link)}}</script>`;
      // The initial background, status and fallback work while the board stylesheet downloads.
      const html = String(page.source);
      const stylesheet = html.match(/<link rel="stylesheet"[^>]*>/)?.[0];
      if (!stylesheet) throw new Error('Missing board stylesheet');
      const source = html
        .replace(stylesheet, stylesheet.replace('rel="stylesheet"', 'rel="preload" as="style"'))
        .replace('</head>', preload + '</head>')
        .replace('</body>', stylesheet + '</body>');
      page.source = source;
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

/** The solver modules outside `solve/sections/` that the section engine imports (and that import nothing above it). */
const SECTION_SUPPORT =
  /\/src\/solve\/(?:measures\/recipes|restatedLines|routes|solveInputFaces|sectionKind|publicPresentation|dimensions|cueLabels|question|solveMemo|methodSupport|searchDiagnostics)\.ts$/;

/** Main-thread and worker assets obey the same per-file hosting limit. */
function runtimeChunk(id: string): string | undefined {
  if (id.includes('/node_modules/three/')) return 'three';
  if (id.includes('/node_modules/katex/')) return 'katex';
  // Reached only by the dynamic import of the presentation route (`src/main.tsx`), so the application never loads it.
  // A chunk assigned by name takes the dependencies nothing else claims: React and the preload helper need a name of
  // their own, or they fall into this one and the whole application imports it, the 3D library behind it included.
  const topic = /\/src\/present\/topics\/([^/]+)\//.exec(id);
  if (topic) return `present-topic-${topic[1]}`;
  if (id.includes('/src/present/')) return 'present';
  if (id.includes('/node_modules/react/') || id.includes('vite/preload-helper')) return 'react';
  // The built-in problems are shared by the board and the variants worker. Keeping
  // them together leaves the board under the file limit and the dashboard independent.
  if (id.includes('/src/tasks/book/')) return 'taskbook';
  // Keep the exact model below both solver chunks. Its plane adapter and runtime task
  // contract live in solve/, but the model imports them too; splitting those off would
  // make exact and solve import each other during translated metadata initialization.
  if (/\/src\/(?:math|geometry|model)\//.test(id) || /\/src\/solve\/(?:types|answerDefinitions|givenPlane)\.ts$/.test(id)) return 'exact';
  // Shared mathematical presentation and its leaf helpers never import feature adapters. The explanation
  // profile renders through the shared templates, so it sits with them and nothing below imports it.
  if (
    /\/src\/solve\/templates\//.test(id) ||
    /\/src\/solve\/(?:helpers|polygonStructure|sectionProjectionArea|stepViews|boxWording|planeNames|planeNameOrder|solutionLabels)\.ts$/.test(
      id,
    ) ||
    /\/src\/solve\/claim\/(?:explanationProfile(?:Audit|Render)?|semanticPublication|semanticExplanationRender|presentationFinalize|planarAreaParagraph|crossedFaceRatios|\w+Reading)\.ts$/.test(
      id,
    )
  )
    return 'solve-presentation';
  // These proof primitives depend only on the exact model and translations, never on
  // the feature adapters. Keep the dependency direction exact <- solve-proof <- solve-presentation <- solve.
  if (/\/src\/solve\/(?:claim|rules|planning|definitions)\//.test(id) || /\/src\/solve\/observation\.ts$/.test(id)) return 'solve-proof';
  // The section engine and the few shared modules it needs (its import closure inside solve/) sit below the rest of the solver: the
  // public adapters import the engine and the engine never imports them back. Keep the direction
  // exact <- solve-proof <- solve-presentation <- solve-sections <- solve.
  // The finite-program competition report sits on the optimization runtime above the section engine and nothing imports it.
  if (/\/src\/solve\/sections\/finiteProgramCompetition\.ts$/.test(id)) return 'solve';
  if (/\/src\/solve\/sections\//.test(id) || SECTION_SUPPORT.test(id)) return 'solve-sections';
  if (id.includes('/src/solve/')) return 'solve';
  if (/\/src\/i18n\/(?:locale|sitePage|publicPage)\.ts$/.test(id)) return 'locale';
  // The board and both independent worker builds can share one hashed dictionary.
  if (id.endsWith('/src/i18n/en.json')) return 'english';
  if (id.includes('/src/i18n/')) return 'i18n';
}

/** The hosting bound also applies to WASM and worker files, which JS warnings omit. */
function boundedRuntimeAssets(): Plugin {
  return {
    name: 'bounded-runtime-assets',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        for (const [name, file] of Object.entries(bundle)) {
          const source = file.type === 'chunk' ? file.code : file.source;
          const bytes = typeof source === 'string' ? Buffer.byteLength(source) : source.byteLength;
          if (bytes > 1900000) this.error(`${name} exceeds the 1.9 MB per-file hosting limit (${bytes} bytes)`);
        }
      },
    },
  };
}

/** Only the route may load the player, and each topic loads independently of all the others. */
function isolatedPresentChunk(): Plugin {
  return {
    name: 'isolated-present-chunk',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const chunks = Object.values(bundle).filter((file) => file.type === 'chunk');
        const player = chunks.find((chunk) => chunk.name === 'present')?.fileName;
        const topics = new Set(chunks.filter((chunk) => chunk.name.startsWith('present-topic-')).map((chunk) => chunk.fileName));
        for (const chunk of chunks) {
          const reached = chunk.imports.find((name) => topics.has(name) || (name === player && !topics.has(chunk.fileName)));
          if (reached) this.error(`${chunk.fileName} statically imports ${reached} across the presentation boundary`);
        }
      },
    },
  };
}

/**
 * An ordinary asset build: the three documents plus hashed scripts, the stylesheet and the
 * help pictures under `assets/`, with `base: './'` so that the same files work at
 * `/stereometry/`, under `npm run preview` and in the browser tests. `public/sw.js` keeps
 * the files for offline opening from the list the `site-version` plugin emits.
 *
 * Googlebot reads only the first 2 MB of an HTML file and of each script or stylesheet it
 * loads, so every emitted file stays under about 1.9 MB. The heavy parts therefore have
 * chunks of their own: the 3D library, the formula typesetter, the exact model, the proof
 * primitives, shared presentation, the section engine, the solver adapters and the translation table. A chunk assigned by name
 * pulls in the dependencies nothing else claims, so the translation table must be named
 * too — otherwise it follows the solver
 * into a 2 MB chunk. The small locale resolver runs independently of the translation table
 * so that detection can start during download.
 */
export default defineConfig({
  base: './',
  appType: 'mpa',
  worker: { format: 'es', rollupOptions: { output: { manualChunks: runtimeChunk, generatedCode: 'es2015' } } },
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(buildId) },
  plugins: [
    react(),
    {
      name: 'site-version',
      apply: 'build',
      // After the stylesheet and the page have been added to the bundle.
      enforce: 'post',
      generateBundle(_options, bundle) {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ buildId }) });
        // Everything under `assets/`, including the scripts reached only by a dynamic import and
        // the pictures a script refers to: the service worker cannot find those in the page.
        const assets = Object.keys(bundle)
          .filter((name) => name.startsWith('assets/') && !name.endsWith('.br'))
          .sort();
        this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify({ assets }) });
      },
    },
    sitePages(),
    catalogBuild(),
    boundedRuntimeAssets(),
    isolatedPresentChunk(),
  ],
  // The license comments of three.js and KaTeX are not needed in the finished page:
  // they are extra bytes and extra hints about what is inside.
  esbuild: { legalComments: 'none' },
  // The dependency scan globs every *.html under the root unless told its entries; browser runs
  // keep built bundles under `.runs/`, which made a cold start scan dozens of them.
  optimizeDeps: { entries: ['index.html'] },
  // Browser-run builds and artifacts are rewritten constantly and are never part of the dev page.
  server: { watch: { ignored: ['**/.runs/**'] } },
  build: {
    target: 'es2022',
    minify: 'esbuild',
    cssCodeSplit: false,
    // Vite counts kB as 1000 bytes: the build warns about a chunk the crawler would cut off.
    chunkSizeWarningLimit: 1900,
    rollupOptions: {
      output: {
        manualChunks: runtimeChunk,
      },
    },
  },
});
