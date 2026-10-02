import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { randomUUID } from 'node:crypto';

const buildId = randomUUID();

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
  }],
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
