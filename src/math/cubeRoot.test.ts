import { describe, expect, it } from 'vitest';
import { parseExact } from './parse';
import { radEq, radMul, radSquare } from './rad';
import { exactCubeRoot } from './cubeRoot';

describe('certified bounded cube extraction', () => {
  it('recovers rational and radical lengths over a positive dimension grid', () => {
    for (const rational of ['1/7', '1', '2', '11/3', '1000000000000'])
      for (const radical of ['1', 'sqrt(2)', 'sqrt(3)', 'sqrt(6)', 'sqrt(35)']) {
        const length = parseExact(`(${rational})*(${radical})`),
          volume = radMul(radSquare(length), length),
          root = exactCubeRoot(volume);
        expect(root).not.toBeNull();
        expect(root && radEq(root, length)).toBe(true);
      }
  });
  it('refuses unsupported extraction rather than using numeric cube roots', () => {
    for (const source of ['2', '3', '1/2', '-8', '1+sqrt(2)', '(1+sqrt(2))^3'])
      expect(exactCubeRoot(parseExact(source)), source).toBeNull();
  });
});
