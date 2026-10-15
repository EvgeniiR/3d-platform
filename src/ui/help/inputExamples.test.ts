import { describe, expect, it } from 'vitest';
import { parseExact, tryParseExact } from '../../math/parse';
import { radToPlain } from '../../math/format';
import { parseAnglePart, parseRatioPart } from '../../model/definitions';
import { INPUT_EXAMPLES } from './inputExamples';

describe('help keyboard recipes', () => {
  it.each(INPUT_EXAMPLES)('evaluates $input to the promised exact result', ({ input, plain }) => {
    expect(radToPlain(parseExact(input))).toBe(plain);
  });
  it.each(['|-3|', '3^(1/2)', 'sin(20)', 'tg(90)', 'ctg(0)', 'sqrt(-1)', 'pi', 'π', '1/0'])(
    'refuses the documented unsupported input %s',
    (input) => {
      expect(tryParseExact(input).ok).toBe(false);
    },
  );
  it('respects the documented difference between expressions, ratios, and angles', () => {
    expect(parseRatioPart('1/2').ok).toBe(true);
    expect(parseRatioPart('sqrt(3)').ok).toBe(false);
    expect(parseAnglePart('30').ok).toBe(true);
    expect(parseAnglePart('cos(30)').ok).toBe(false);
    expect(parseAnglePart('30°').ok).toBe(false);
    expect(parseAnglePart('37').ok).toBe(false);
  });
});
