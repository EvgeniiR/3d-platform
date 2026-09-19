import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { randomUUID } from 'node:crypto';

const buildId = randomUUID();

/**
 * Сборка производится в один автономный index.html: его можно положить на флешку
 * или в папку школьного компьютера и открыть двойным кликом — без интернета,
 * сервера и установки чего-либо.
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
  // Лицензионные комментарии three.js и KaTeX в готовой странице не нужны:
  // это лишние байты и лишние подсказки о начинке.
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
