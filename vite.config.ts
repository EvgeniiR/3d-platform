import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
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

const buildId = randomUUID();

/**
 * Search and link-preview metadata of the page, from one source (`src/i18n/sitePage.ts`).
 *
 * `index.html` holds three placeholders; the first hook fills them — the head block and the
 * introduction with the bare address's variant, and the stored-theme script (`themeStorage.ts`) —
 * in `npm run dev` too. The second hook takes the finished page and emits the two
 * explicit-language documents from it, by swapping the fenced head block, the fenced introduction and the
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
        // The theme script stays outside the fenced head block: the language variants swap
        // that block, and every variant needs the script.
        return html
          .replace(THEME_BOOT_PLACEHOLDER, () => renderThemeBoot())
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

/** The solver modules outside `solve/sections/` that the section engine imports (and that import nothing above it). */
const SECTION_SUPPORT =
  /\/src\/solve\/(?:measures\/recipes|restatedLines|routes|solveInputFaces|sectionKind|publicPresentation|dimensions|solutionLabels|cueLabels|question|solveMemo|methodSupport|searchDiagnostics)\.ts$/;

/** Main-thread and worker assets obey the same per-file hosting limit. */
function runtimeChunk(id: string): string | undefined {
  if (id.includes('/node_modules/three/')) return 'three';
  if (id.includes('/node_modules/katex/')) return 'katex';
  // Only the SAT backend and its WASM are the leaf chunk. The resource-optimization wallet orchestrates the
  // section modules and those import it back, so it belongs to the solver chunk above them.
  if (/\/src\/solve\/runtime\/(?:browserSat(?:Module)?\.ts|wasm\/)/.test(id)) return 'solve-runtime';
  // Keep the exact model below both solver chunks. Its plane adapter and runtime task
  // contract live in solve/, but the model imports them too; splitting those off would
  // make exact and solve import each other during translated metadata initialization.
  if (/\/src\/(?:math|geometry|model)\//.test(id) || /\/src\/solve\/(?:types|answerDefinitions|givenPlane)\.ts$/.test(id)) return 'exact';
  // Shared mathematical presentation and its leaf helpers never import feature adapters. The explanation
  // profile renders through the shared templates, so it sits with them and nothing below imports it.
  if (
    /\/src\/solve\/templates\//.test(id) ||
    /\/src\/solve\/(?:helpers|polygonStructure|stepViews|boxWording|planeNames|planeNameOrder)\.ts$/.test(id) ||
    /\/src\/solve\/claim\/(?:explanationProfile(?:Audit|Render)?|semanticPublication|semanticExplanationRender|presentationFinalize)\.ts$/.test(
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
  if (id.includes('/src/i18n/')) return 'i18n';
}

/** Native runtime notices remain delivered even when minification removes comments. */
function browserSatNotices(): Plugin {
  return {
    name: 'browser-sat-notices',
    apply: 'build',
    generateBundle() {
      const directory = new URL('./src/solve/runtime/wasm/', import.meta.url);
      const manifest = JSON.parse(readFileSync(new URL('manifest.json', directory), 'utf8')) as {
        licenses: Record<string, string>;
        assets: Record<string, { sha256: string }>;
        runtimePinsSha256: string;
      };
      const verify = (name: string, expected: string) => {
        const source = readFileSync(new URL(name, directory));
        if (createHash('sha256').update(source).digest('hex') !== expected)
          this.error(`The native runtime file ${name} does not match its pin`);
        return source;
      };
      for (const [name, pin] of Object.entries(manifest.assets)) verify(name, pin.sha256);
      verify('runtimePins.ts', manifest.runtimePinsSha256);
      for (const [name, expected] of Object.entries(manifest.licenses)) {
        const source = verify(name, expected);
        this.emitFile({ type: 'asset', name: `sat-${name}`, source });
      }
    },
  };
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
 * into a 2 MB chunk. The translations stay together with `locale.ts`, whose
 * `localeReady` the table awaits (`messages.ts`).
 */
export default defineConfig({
  base: './',
  worker: { format: 'es', rollupOptions: { output: { manualChunks: runtimeChunk } } },
  define: { 'import.meta.env.VITE_BUILD_ID': JSON.stringify(buildId) },
  plugins: [
    react(),
    browserSatNotices(),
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
          .filter((name) => name.startsWith('assets/'))
          .sort();
        this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify({ assets }) });
      },
    },
    sitePages(),
    boundedRuntimeAssets(),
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
