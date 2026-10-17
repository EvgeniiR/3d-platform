import type { SolutionStep } from '../types';

/**
 * The templates write the auxiliary angle they measure as θ, each on its own: a proof that measures a second angle
 * (the central angle of a regular base, then the angle of a triangle) would bind θ to both. One symbol names one angle
 * per proof, so a θ that is bound to an angle other than the first gets the next symbol, in every line and note that
 * reads it until the template binds θ again.
 */
const SYMBOLS = [
  { tex: '\\theta', plain: 'θ' },
  { tex: '\\alpha', plain: 'α' },
  { tex: '\\beta', plain: 'β' },
  { tex: '\\gamma', plain: 'γ' },
  { tex: '\\delta', plain: 'δ' },
  { tex: '\\psi', plain: 'ψ' },
  { tex: '\\chi', plain: 'χ' },
  { tex: '\\omega', plain: 'ω' },
] as const;

const BINDING = /^\\theta=\\angle ((?:[^\\=\s_]|_\{[^}]*\})+)/;
const POINT = /[^\\=\s_](?:_\{[^}]*\})?(?:\^\{\\prime\})?/g;
const THETA_TEX = /\\theta(?![A-Za-z])/g;

/** The angle a binding line names, up to the order of its two rays. */
export function angleKey(written: string): string {
  const points = written.match(POINT) ?? [];
  if (points.length !== 3) return written;
  return `${points[1]}|${[points[0], points[2]].sort().join('|')}`;
}

/** The symbol of the n-th distinct auxiliary angle; φ is the answer and never one of them. A proof is never allowed to reuse one. */
export function auxiliaryAngleSymbol(index: number) {
  const symbol = SYMBOLS[index];
  if (!symbol) throw new Error(`A proof measures more than ${SYMBOLS.length} auxiliary angles; the symbol pool is exhausted`);
  return symbol;
}

export function renameAuxiliaryAngles(steps: readonly SolutionStep[]): SolutionStep[] {
  const symbols = new Map<string, (typeof SYMBOLS)[number]>();
  let current: (typeof SYMBOLS)[number] | undefined;
  return steps.map((step) => {
    const lines = step.lines.map((line) => {
      const binding = BINDING.exec(line);
      if (binding) {
        const key = angleKey(binding[1]);
        let symbol = symbols.get(key);
        if (!symbol) {
          symbol = auxiliaryAngleSymbol(symbols.size);
          symbols.set(key, symbol);
        }
        current = symbol;
      }
      return current && current !== SYMBOLS[0] ? line.replace(THETA_TEX, () => current!.tex) : line;
    });
    const note = step.note && current && current !== SYMBOLS[0] ? step.note.replaceAll('θ', current.plain) : step.note;
    return { ...step, lines, note };
  });
}
