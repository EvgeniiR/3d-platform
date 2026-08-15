import { cp } from 'node:fs/promises';
import { defineConfig } from 'tsup';

/**
 * Сборка сервера в один файл.
 *
 * Внешними остаются только пакеты из `node_modules` — образ ставит их сам
 * (`npm ci --omit=dev`); склеивается ровно наш код, вместе с валидаторами из `src/`,
 * которые сервер импортирует относительным путём. Один пакет на клиент и сервер выбран
 * сознательно: `parseDocument` и `cloudLimits` обязаны быть буквально одним модулем на
 * обоих концах, иначе серверная валидация начинает жить своей жизнью.
 */
export default defineConfig({
  entry: ['server/index.ts'],
  outDir: 'server/dist',
  format: ['esm'],
  platform: 'node',
  target: 'node24',
  clean: true,
  sourcemap: true,
  esbuildPlugins: [{
    name: 'copy-migrations',
    setup(build) {
      // Runner читает каталог миграций рядом с собой (`new URL('./migrations/', import.meta.url)`),
      // поэтому в сборке `.sql` обязаны лежать рядом с бандлом — так один и тот же путь
      // работает и в исходниках, и в образе.
      build.onEnd(async () => {
        await cp('server/db/migrations', 'server/dist/migrations', { recursive: true });
      });
    },
  }],
});
