import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The stylesheets of the platform as the checks of its two themes see them: every rule with
 * the at-rules around it, and the token set each theme resolves to.
 *
 * A theme is the top-level `:root` blocks of every stylesheet, with the dark one's
 * `:root[data-theme='dark']` blocks laid over them — the same cascade the browser applies,
 * since a dark block outweighs `:root` wherever it stands. Blocks inside an at-rule (the
 * coarse-pointer type scale) change sizes, not colours, and are left out.
 */

export type Theme = 'light' | 'dark';

export interface CssRule {
  file: string;
  /** Enclosing at-rules, outermost first: `@media (pointer: coarse)`, `@keyframes x`. */
  context: string[];
  selector: string;
  declarations: { property: string; value: string }[];
}

const root = fileURLToPath(new URL('..', import.meta.url));

function stylesheetPaths(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'vendor' ? [] : stylesheetPaths(path);
    return entry.name.endsWith('.css') ? [path] : [];
  });
}

/** Every stylesheet under `src`, without vendored ones (KaTeX), by path relative to `src`. */
export const STYLESHEETS: ReadonlyMap<string, string> = new Map(
  stylesheetPaths(root).map((path) => [relative(root, path), readFileSync(path, 'utf-8')]),
);

function parseDeclarations(body: string): CssRule['declarations'] {
  return body.split(';').flatMap((part) => {
    const at = part.indexOf(':');
    if (at < 0) return [];
    const property = part.slice(0, at).trim();
    const value = part.slice(at + 1).trim();
    return property && value ? [{ property, value }] : [];
  });
}

/** A rule is a block without nested blocks; an at-rule is a block that holds rules. */
function parse(file: string, text: string): CssRule[] {
  const source = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: CssRule[] = [];
  const walk = (from: number, to: number, context: string[]): void => {
    let start = from;
    let at = from;
    while (at < to) {
      const open = source.indexOf('{', at);
      if (open < 0 || open >= to) break;
      const head = source.slice(start, open).trim();
      let depth = 1;
      let close = open + 1;
      let nested = false;
      for (; close < to && depth > 0; close += 1) {
        if (source[close] === '{') {
          depth += 1;
          nested = true;
        }
        if (source[close] === '}') depth -= 1;
      }
      const body = source.slice(open + 1, close - 1);
      if (nested || head.startsWith('@')) walk(open + 1, close - 1, [...context, head]);
      else rules.push({ file, context, selector: head, declarations: parseDeclarations(body) });
      start = close;
      at = close;
    }
  };
  walk(0, source.length, []);
  return rules;
}

export const RULES: readonly CssRule[] = [...STYLESHEETS].flatMap(([file, text]) => parse(file, text));

const LIGHT_ROOT = ':root';
const DARK_ROOT = ":root[data-theme='dark']";

/** Is this rule one of the two token sets rather than a component rule? */
export function isThemeBlock(rule: CssRule): boolean {
  return rule.context.every((at) => at.startsWith('@media')) && (rule.selector === LIGHT_ROOT || rule.selector === DARK_ROOT);
}

function tokensOf(selector: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const rule of RULES) {
    if (rule.context.length > 0 || rule.selector !== selector) continue;
    for (const { property, value } of rule.declarations) if (property.startsWith('--')) tokens.set(property, value);
  }
  return tokens;
}

export const LIGHT_TOKENS: ReadonlyMap<string, string> = tokensOf(LIGHT_ROOT);
export const DARK_OVERRIDES: ReadonlyMap<string, string> = tokensOf(DARK_ROOT);

export function tokens(theme: Theme): ReadonlyMap<string, string> {
  return theme === 'light' ? LIGHT_TOKENS : new Map([...LIGHT_TOKENS, ...DARK_OVERRIDES]);
}

type Rgba = [number, number, number, number];

function parseColor(value: string, theme: Theme): Rgba {
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  if (reference) return resolve(reference[1], theme);
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit).join('') : hex[1];
    return [0, 2, 4].map((offset) => Number.parseInt(digits.slice(offset, offset + 2), 16)).concat(1) as Rgba;
  }
  const rgb = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/.exec(value);
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : Number(rgb[4]) / (rgb[5] ? 100 : 1);
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha];
  }
  if (value === '#fff' || value === 'white') return [255, 255, 255, 1];
  throw new Error(`Not a colour this check can read: ${value}`);
}

function resolve(name: string, theme: Theme): Rgba {
  const value = tokens(theme).get(name);
  if (value === undefined) throw new Error(`Token ${name} is not defined for the ${theme} theme`);
  // A veil given as bare channels (`--label-veil: 255 255 255`) is read as an opaque colour;
  // its opacity is the caller's to lay over something.
  if (/^\d+\s+\d+\s+\d+$/.test(value)) return [...value.split(/\s+/).map(Number), 1] as Rgba;
  return parseColor(value, theme);
}

/** The colour a token paints, composited over `over` when it is translucent. */
export function color(name: string, theme: Theme, over?: string, alpha = 1): string {
  let [r, g, b, a] = resolve(name, theme);
  a *= alpha;
  if (a < 1) {
    if (!over) throw new Error(`${name} is translucent: say what it lies over`);
    const [br, bg, bb] = parseColor(color(over, theme), theme);
    [r, g, b] = [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)];
  }
  return `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG 2.1 contrast of two `#rrggbb` colours. */
export function contrast(one: string, two: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5]
      .map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
      .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(one), luminance(two)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}
