/**
 * Готовит katex.min.css к инлайну в автономный HTML-файл.
 *
 * Оригинальный CSS ссылается на 60 файлов шрифтов (woff2/woff/ttf) трёх форматов
 * и 20 семейств. Для автономной сборки нужны только woff2 и только те семейства,
 * которые реально встречаются в наших формулах, иначе в HTML уедет лишний мегабайт.
 *
 * Результат: src/vendor/katex-inlined.css — все url() заменены на data:-URI.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const katexDist = resolve(root, 'node_modules/katex/dist');
const outFile = resolve(root, 'src/vendor/katex-inlined.css');

/** Семейства, используемые в выкладках: обычный текст, курсивные переменные,
 *  увеличенные радикалы и скобки, символы AMS (∡, ⃗ и пр.). */
const KEEP = new Set([
  'KaTeX_Main-Regular',
  'KaTeX_Main-Bold',
  'KaTeX_Main-Italic',
  'KaTeX_Main-BoldItalic',
  'KaTeX_Math-Italic',
  'KaTeX_Math-BoldItalic',
  'KaTeX_Size1-Regular',
  'KaTeX_Size2-Regular',
  'KaTeX_Size3-Regular',
  'KaTeX_Size4-Regular',
  'KaTeX_AMS-Regular',
  'KaTeX_SansSerif-Regular',
]);

const css = readFileSync(resolve(katexDist, 'katex.min.css'), 'utf8');

let kept = 0;
let dropped = 0;
let bytes = 0;

// @font-face{font-family:KaTeX_AMS;src:url(fonts/KaTeX_AMS-Regular.woff2) format("woff2"),url(...woff)...;...}
const processed = css.replace(/@font-face\{[^}]*\}/g, (block) => {
  const woff2 = /url\((?:"|')?fonts\/([A-Za-z0-9_-]+\.woff2)(?:"|')?\)/.exec(block);
  if (!woff2) return block;
  const file = woff2[1];
  const name = file.replace(/\.woff2$/, '');
  if (!KEEP.has(name)) {
    dropped += 1;
    return '';
  }
  const data = readFileSync(resolve(katexDist, 'fonts', file));
  bytes += data.length;
  kept += 1;
  const uri = `url(data:font/woff2;base64,${data.toString('base64')}) format("woff2")`;
  // Оставляем единственный src — только woff2 с встроенными данными.
  return block.replace(/src:[^;}]*/, `src:${uri}`);
});

if (/url\((?!data:)/.test(processed)) {
  const leftovers = [...processed.matchAll(/url\((?!data:)([^)]*)\)/g)].map((m) => m[1]);
  throw new Error(`В CSS остались внешние ссылки, автономная сборка невозможна: ${leftovers.join(', ')}`);
}

if (!existsSync(dirname(outFile))) mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(
  outFile,
  `/* Сгенерировано scripts/gen-katex-css.mjs — не редактировать вручную. */\n${processed}\n`,
);

const kb = (n) => `${Math.round(n / 1024)} КБ`;
console.log(
  `katex-inlined.css: встроено шрифтов ${kept} (${kb(bytes)}), отброшено ${dropped}, итого CSS ${kb(
    processed.length,
  )}`,
);
