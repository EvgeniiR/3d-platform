import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DARK_OVERRIDES, isThemeBlock, LIGHT_TOKENS, RULES, STYLESHEETS } from './themeTokens.testSupport';

/**
 * Every colour a component shows is a token of the two themes.
 *
 * The dark theme first shipped with a dozen components still painting the light theme's
 * literal colours — a white “Annotations” button with light text, statement tokens at 1.07:1 —
 * because a colour written straight into a rule is invisible to the contrast checks, which
 * read the token sets. So a component rule may name colours only through `var(--…)`, and the
 * numbers live in `:root` and `:root[data-theme='dark']`, where both sets are checked.
 */

/** A colour written as a value: hex, a colour function over numbers, or a named colour. */
const LITERAL = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[\d.]|(?<![\w-])(?:white|black)(?![\w-])/i;

describe('theme tokens', () => {
  it('no component rule names a colour of its own', () => {
    const literal = RULES.filter((rule) => !isThemeBlock(rule)).flatMap((rule) =>
      rule.declarations
        .filter(({ value }) => LITERAL.test(value))
        .map(({ property, value }) => `${rule.file}: ${rule.selector} { ${property}: ${value} }`),
    );
    expect(literal).toEqual([]);
  });

  it('the dark theme overrides only tokens the light theme defines', () => {
    // A token only the dark block knows would leave the light theme with an undefined
    // variable, which the browser drops silently.
    expect([...DARK_OVERRIDES.keys()].filter((name) => !LIGHT_TOKENS.has(name))).toEqual([]);
  });

  it('every variable a stylesheet reads is defined somewhere', () => {
    // An undefined variable is dropped without a word: `var(--line, #ccc)` painted a light
    // grey border on the dark theme for as long as `--line` never existed. Variables are
    // defined in a stylesheet, or set from a component (`style={{ '--flat-line': … }}`).
    const declared = new Set(RULES.flatMap((rule) => rule.declarations.map(({ property }) => property)));
    const src = fileURLToPath(new URL('..', import.meta.url));
    const scripts = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return scripts(path);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [readFileSync(path, 'utf-8')] : [];
      });
    for (const script of scripts(src)) for (const [, name] of script.matchAll(/['"`](--[\w-]+)['"`]/g)) declared.add(name);
    const read = new Set([...STYLESHEETS.values()].flatMap((text) => [...text.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1])));
    expect([...read].filter((name) => !declared.has(name))).toEqual([]);
  });
});
