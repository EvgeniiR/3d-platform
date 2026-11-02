import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { expect, test } from './fixtures';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const directory = resolve(root, '.runs', process.env.E2E_RUN ?? 'default', 'variant-print-layout');
const output = resolve(directory, 'dist');
const prefix = '/variant-print-layout/';

// A display-only component fixture exercises long notation closures without changing
// any production task, worker result, solver or argument-admission contract.
test.beforeAll(async () => {
  const source = resolve(directory, 'source');
  await mkdir(source, { recursive: true });
  const production = (path: string) => JSON.stringify(resolve(root, path).split(sep).join('/'));
  await writeFile(
    resolve(source, 'index.html'),
    '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Variant print layout</title><div id="root"></div><script type="module" src="./main.tsx"></script>',
  );
  await writeFile(
    resolve(source, 'main.tsx'),
    `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { ClassVariantSheets } from ${production('src/ui/ClassVariantSheets.tsx')};
import { PrintPreview } from ${production('src/ui/classVariants/PrintPreview.tsx')};
import { definitionFixture } from ${production('src/solve/answerDefinitions.testSupport.ts')};
import ${production('src/styles.css')};
import ${production('src/ui/classVariants.css')};
import ${production('node_modules/katex/dist/katex.min.css')};
const definitions = definitionFixture('20',120);
const answer = { answerTex: definitions.unscaledAnswerTex, answerDefinitions: definitions };
const entries = [{variant: {number: 1}, parts: [], drawing: null, givens: [{label:'a',text:'4'}], answer}];
const title = 'An exact answer with a complete, long notation closure. '.repeat(8);
function Fixture() {
  const [print,setPrint] = useState('answers');
  const sheets = <ClassVariantSheets entries={entries} plan={[0]} perPage={2} withFigure={false} nameLine={false} title={title} print={print}/>;
  return <><button className="btn" onClick={()=>setPrint(print === 'answers' ? 'both' : 'answers')}>Toggle output</button><PrintPreview>{sheets}</PrintPreview>{createPortal(<div className="print-root">{sheets}</div>,document.body)}</>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`,
  );
  await build({
    configFile: false,
    root: source,
    base: './',
    logLevel: 'error',
    plugins: [react()],
    build: { outDir: output, emptyOutDir: true, target: 'es2022' },
  });
});

test('complete A4 answer pages retain every notation row through font arrival and match printing', async ({ page, context }) => {
  let releaseFonts!: () => void;
  const fonts = new Promise<void>((resolve) => {
    releaseFonts = resolve;
  });
  await context.route(`**${prefix}**`, async (route) => {
    const relative = decodeURIComponent(new URL(route.request().url()).pathname.slice(prefix.length)) || 'index.html';
    const path = resolve(output, relative);
    if (!path.startsWith(output + sep)) return route.abort();
    if (/\.(woff2?|ttf)$/.test(path)) await fonts;
    await route.fulfill({
      body: await readFile(path),
      contentType: path.endsWith('.html')
        ? 'text/html'
        : path.endsWith('.js')
          ? 'text/javascript'
          : path.endsWith('.css')
            ? 'text/css'
            : path.endsWith('.woff2')
              ? 'font/woff2'
              : path.endsWith('.woff')
                ? 'font/woff'
                : 'font/ttf',
    });
  });
  await page.goto(`${prefix}?lang=en`, { waitUntil: 'domcontentloaded' });
  const preview = page.getByRole('region', { name: 'A4 page preview', exact: true });
  await expect(preview.locator('.answer-definitions__row')).toHaveCount(120);
  releaseFonts();
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => preview.locator('.class-answers').count()).toBeGreaterThan(1);
  const rowFormulas = (scope: string) =>
    page.locator(`${scope} .answer-definitions__row annotation[encoding="application/x-tex"]`).allTextContents();
  const expected = ['q_0=20', ...Array.from({ length: 119 }, (_, i) => `q_{${i + 1}}=q_{${i}}+1`)];
  expect(await rowFormulas('.class-variants__a4-preview')).toEqual(expected);
  const pagination = () =>
    preview.locator('.class-answers').evaluateAll((pages) => pages.map((page) => page.querySelectorAll('.answer-definitions__row').length));
  const before = await pagination();
  await expect
    .poll(() =>
      preview.locator('.class-answers').evaluateAll((pages) =>
        pages.every((page) => {
          const rect = page.getBoundingClientRect();
          return Math.abs(rect.height / rect.width - 297 / 210) < 0.005 && page.scrollHeight <= page.clientHeight + 1;
        }),
      ),
    )
    .toBe(true);
  // Re-entering answer-only mode must remeasure the full source, not its first page.
  await page.getByRole('button', { name: 'Toggle output' }).click();
  await page.getByRole('button', { name: 'Toggle output' }).click();
  expect(await rowFormulas('.class-variants__a4-preview')).toEqual(expected);
  expect(await pagination()).toEqual(before);
  await page.emulateMedia({ media: 'print' });
  // A late font event must measure under the global print-only body filter too.
  await page.evaluate(() => document.fonts.dispatchEvent(new Event('loadingdone')));
  await expect
    .poll(() =>
      page
        .locator('.print-root .class-answers')
        .evaluateAll((pages) => pages.map((page) => page.querySelectorAll('.answer-definitions__row').length)),
    )
    .toEqual(before);
  await expect(page.locator('body > .class-variant-measure')).toHaveCount(0);
  expect(await rowFormulas('.print-root')).toEqual(expected);
  expect(
    await page
      .locator('.print-root .class-answers')
      .evaluateAll((pages) => pages.map((page) => page.querySelectorAll('.answer-definitions__row').length)),
  ).toEqual(before);
  expect(
    await page
      .locator('.print-root .class-answers')
      .evaluateAll((pages) => pages.every((page) => page.getBoundingClientRect().height <= (275 * 96) / 25.4 + 1)),
  ).toBe(true);
});
