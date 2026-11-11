import { describe, expect, it } from 'vitest';
import { texKeys } from './texKeypad';
import { proseTex, texIsFinished } from './teacherTex';

describe('proseTex', () => {
  it('sets a run of Cyrillic words in text mode with the spaces around it', () => {
    expect(proseTex('x = 3, угол равен 45')).toBe('x = 3,\\text{ угол равен }45');
    expect(proseTex('угол равен')).toBe('\\text{угол равен}');
  });

  it('leaves a formula and an existing text group as typed', () => {
    for (const tex of ['\\frac{1}{2}', '\\text{угол равен}', 'a\\mathrm{см}+b', '\\operatorname{tg} \\alpha'])
      expect(proseTex(tex)).toBe(tex);
  });

  it('names the functions a school solution writes in letters', () => {
    expect(proseTex('tg \\alpha = ctg \\beta')).toBe('\\operatorname{tg} \\alpha = \\operatorname{ctg} \\beta');
    expect(proseTex('sin x + \\cos x')).toBe('\\sin x + \\cos x');
    expect(proseTex('tan \\alpha = cot \\beta')).toBe('\\tan \\alpha = \\cot \\beta');
    expect(proseTex('stg + singular')).toBe('stg + singular');
  });

  it('closes a group that is never closed without running past the end', () => {
    expect(() => proseTex('\\text{слово')).not.toThrow();
  });
});

describe('texIsFinished', () => {
  it('rejects an open brace and a sign with no argument, accepts a finished line and an empty one', () => {
    expect(texIsFinished('\\frac{1}{')).toBe(false);
    expect(texIsFinished('\\sqrt')).toBe(false);
    expect(texIsFinished('\\frac{1}{2}')).toBe(true);
    expect(texIsFinished('tg α = 4√2 / 3, угол равен 45°')).toBe(true);
    expect(texIsFinished('')).toBe(true);
  });
});

describe('the keypad', () => {
  it('writes only finished signs, with the caret inside the empty group of the vector and the overline', () => {
    const keys = texKeys();
    for (const id of ['sin', 'cos', 'tg', 'ctg', 'vector', 'overline', 'notEqual', 'lessOrEqual', 'greaterOrEqual']) {
      const key = keys.find((candidate) => candidate.id === id);
      expect(key, id).toBeDefined();
      expect(texIsFinished(`${key!.tex}x`), id).toBe(true);
    }
    for (const id of ['vector', 'overline']) {
      const key = keys.find((candidate) => candidate.id === id)!;
      expect(key.tex.slice(0, key.caret)).toMatch(/\{$/);
    }
  });
});
