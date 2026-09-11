import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radToPlain } from '../../math/format';
import { parseAnglePart, parseRatioPart } from '../../model/scene';
import { INPUT_EXAMPLES } from './inputExamples';

describe('help keyboard recipes', () => {
  it.each(INPUT_EXAMPLES)('evaluates $input to the promised exact result', ({ input, plain }) => {
    expect(radToPlain(parseExact(input))).toBe(plain);
  });
  it('respects the documented difference between expressions, ratios, and angles', () => {
    expect(parseRatioPart('1/2').ok).toBe(true);
    expect(parseRatioPart('sqrt(3)').ok).toBe(false);
    expect(parseAnglePart('30').ok).toBe(true);
    expect(parseAnglePart('cos(30)').ok).toBe(false);
    expect(parseAnglePart('30°').ok).toBe(false);
    expect(parseAnglePart('37').ok).toBe(false);
  });
});
