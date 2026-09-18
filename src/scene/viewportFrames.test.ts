import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The scene draws a frame when something changed, not sixty times a second, and the rule
 * that keeps it correct is that every call from outside asks for one.
 *
 * The rule is checked here rather than in the browser because of how it fails: a public
 * method written without the request does not throw, does not fail a check and does not
 * look wrong — the drawing simply stops answering that one call, and a whole session can
 * pass before anyone notices which call it was. Reading the source for the rule costs
 * nothing and names the method that broke it.
 *
 * Uniformity is deliberate: `setDragAxis` moves no pixel of its own, and it asks for a
 * frame anyway. «Every public method» is a rule someone can keep without thinking;
 * «the ones that change the picture» is a judgement, and a judgement made wrongly once is
 * the frozen drawing above.
 */
const source = readFileSync(fileURLToPath(new URL('./viewport.ts', import.meta.url)), 'utf-8');

/** Answers for the loop itself instead of changing what it draws. */
const EXEMPT = new Set(['constructor', 'dispose', 'invalidate']);

/** A member of the class, by its indentation, that is neither private nor a comment. */
const PUBLIC_METHOD = /^ {2}(?!private |protected |static |\*|\/)([A-Za-z][A-Za-z0-9]*)\s*\(/;

describe('the viewport draws on request', () => {
  it('asks for a frame in every public method', () => {
    const lines = source.split('\n');
    const opening = lines.findIndex((line) => line.startsWith('export class Viewport'));
    const closing = lines.findIndex((line, index) => index > opening && line === '}');
    expect(opening).toBeGreaterThan(0);
    expect(closing).toBeGreaterThan(opening);

    const methods: string[] = [];
    const silent: string[] = [];
    for (let index = opening + 1; index < closing; index += 1) {
      const name = PUBLIC_METHOD.exec(lines[index])?.[1];
      if (name === undefined || EXEMPT.has(name)) continue;
      methods.push(name);
      if (lines[index + 1]?.trim() !== 'this.invalidate();') silent.push(name);
    }

    // A regular expression that stops matching would otherwise report an empty list as
    // a kept rule.
    expect(methods.length).toBeGreaterThanOrEqual(20);
    expect(silent).toEqual([]);
  });
});
