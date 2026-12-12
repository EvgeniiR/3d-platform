import { brotliCompressSync, constants } from 'node:zlib';
import { resolve } from 'node:path';
import { runnerImport, type Plugin } from 'vite';
import { pageUrls, problemPages } from './problemPages';
import { sitemap } from '../src/i18n/readingPage';

export function catalogBuild(): Plugin {
  let cloud = false;
  let root: string;
  let prefix: string;
  let preview: Promise<Map<string, string>> | undefined;
  async function generate() {
    const files = new Map<string, string>();
    const urls: string[] = [];
    for (const locale of ['ru', 'en'] as const) {
      const {
        module: { exercises, topics },
      } = await runnerImport<typeof import('./publicCatalog')>(resolve(root, 'scripts/publicCatalog.ts'), {
        root,
        define: { 'import.meta.env.PUBLIC_LOCALE': JSON.stringify(locale) },
        esbuild: { jsx: 'automatic' },
      });
      const pages = problemPages(locale, exercises, topics, cloud);
      for (const [name, source] of pages) files.set(name, source);
      urls.push(...pageUrls(pages, locale));
    }
    files.set('pages.xml', sitemap(urls));
    return files;
  }
  return {
    name: 'public-catalog',
    enforce: 'post',
    configResolved(config) {
      root = config.root;
      prefix = config.base;
      cloud = config.env.VITE_CLOUD_ENABLED === 'true' || config.define?.['import.meta.env.VITE_CLOUD_ENABLED'] === JSON.stringify('true');
    },
    handleHotUpdate() {
      preview = undefined;
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = new URL(req.url ?? '/', 'http://localhost').pathname;
        if (!path.startsWith(prefix)) return next();
        const name = path.slice(prefix.length);
        if (name !== 'pages.xml' && !/^(?:en\/)?(?:library|topics|problems)\//.test(name)) return next();
        try {
          const files = await (preview ??= generate());
          const source = files.get(name.endsWith('/') ? name + 'index.html' : name);
          if (!source) return next();
          res.setHeader('Content-Type', name === 'pages.xml' ? 'application/xml' : 'text/html; charset=utf-8');
          res.end(source);
        } catch (error) {
          preview = undefined;
          next(error);
        }
      });
    },
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        // Caddy negotiates the encoding. The browser and service worker only request the original URL.
        if (cloud) {
          for (const file of Object.values(bundle)) {
            if (!/^assets\/.*\.(js|css|wasm)$/.test(file.fileName)) continue;
            const raw = file.type === 'chunk' ? file.code : file.source;
            if (raw.length < 8192) continue;
            const compressed = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } });
            this.emitFile({ type: 'asset', fileName: file.fileName + '.br', source: compressed });
          }
        }

        for (const [fileName, source] of await generate()) this.emitFile({ type: 'asset', fileName, source });
      },
    },
  };
}
