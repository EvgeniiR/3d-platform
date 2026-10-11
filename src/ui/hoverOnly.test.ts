import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A touch leaves no pointer behind, but the browser keeps `:hover` on whatever was last tapped:
 * on a board the statement chip tapped a minute ago keeps its outline, and nothing the teacher
 * can do clears it. Hover feedback therefore exists only where the primary pointer can hover —
 * `@media (hover: hover)` — and every `:hover` rule of the stylesheets is held to that.
 */

function stylesheets(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return stylesheets(path);
    return name.endsWith('.css') && !path.includes('vendor') ? [path] : [];
  });
}

/** The selectors of the style rules that mention `:hover`, with the at-rules they stand inside. */
function hoverRules(css: string): { selector: string; context: string[] }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found: { selector: string; context: string[] }[] = [];
  const stack: string[] = [];
  let header = '';
  for (const char of text) {
    if (char === '{') {
      const prelude = header.trim();
      stack.push(prelude);
      if (!prelude.startsWith('@') && prelude.includes(':hover')) found.push({ selector: prelude, context: stack.slice(0, -1) });
      header = '';
    } else if (char === '}') {
      stack.pop();
      header = '';
    } else if (char === ';') {
      header = '';
    } else {
      header += char;
    }
  }
  return found;
}

describe('hover feedback on a board', () => {
  it('every :hover rule stands inside @media (hover: hover)', () => {
    const outside: string[] = [];
    let total = 0;
    for (const path of stylesheets('src')) {
      for (const rule of hoverRules(readFileSync(path, 'utf8'))) {
        total += 1;
        if (!rule.context.some((header) => /@media[^{]*\(hover:\s*hover\)/.test(header))) outside.push(`${path}: ${rule.selector}`);
      }
    }
    expect(total, 'the scan found no hover rule at all').toBeGreaterThan(20);
    expect(outside).toEqual([]);
  });

  it('the scan sees a bare :hover rule and one inside a hover media query', () => {
    expect(hoverRules('.a:hover { color: red; }')).toEqual([{ selector: '.a:hover', context: [] }]);
    expect(hoverRules('@media (hover: hover) { .a:hover { color: red; } }')[0].context).toEqual(['@media (hover: hover)']);
    expect(hoverRules('.a { color: red; } .b:focus { color: blue; }')).toEqual([]);
  });
});
