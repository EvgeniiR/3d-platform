import { cp } from 'node:fs/promises';
import { defineConfig } from 'tsup';

/**
 * Building the server into a single file.
 *
 * Only packages from `node_modules` stay external — the image installs them itself
 * (`npm ci --omit=dev`); exactly our own code is bundled, together with the validators from
 * `src/` that the server imports by a relative path. A single package for the client and the
 * server is chosen deliberately: `parseDocument` and `cloudLimits` must be literally one
 * module at both ends, otherwise the server-side validation starts living its own life.
 */
export default defineConfig({
  entry: ['server/index.ts'],
  outDir: 'server/dist',
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  clean: true,
  sourcemap: true,
  esbuildPlugins: [
    {
      name: 'copy-migrations',
      setup(build) {
        // The runner reads the migrations directory next to itself (`new URL('./migrations/', import.meta.url)`),
        // so in the build the `.sql` files must lie next to the bundle — that way the same path
        // works both in the sources and in the image.
        build.onEnd(async () => {
          await cp('server/db/migrations', 'server/dist/migrations', { recursive: true });
        });
      },
    },
  ],
});
