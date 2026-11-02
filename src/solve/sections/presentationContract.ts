/** Substantive ratio conclusions cannot disappear inside a contour paragraph. */
import { assertDerivationEvidence, type DerivationExtension, type DerivationView } from '../claim/derivationEvidence';
import { escapeName, radToTex } from '../../math/format';
import { RAD_ONE, radEq, radIsZero, radSub } from '../../math/rad';
import type { ProofSnapshot, RenderedProof, ReplayedProof } from '../claim/types';

/** The members of a displayed equality chain `a=b=c`, split at the equalities outside braces; `,\\quad` separates independent chains of one row. */
function equalityChains(text: string): string[][] {
  return text.split(',\\quad ').map((part) => {
    const members: string[] = [];
    let depth = 0,
      current = '';
    for (const char of part) {
      if (char === '{') depth++;
      if (char === '}') depth--;
      if (char === '=' && depth === 0) {
        members.push(current);
        current = '';
      } else current += char;
    }
    return [...members, current];
  });
}
/** A row states `relation = value` when one of its chains starts with the relation and ends with the value, whatever substitution lies between. */
const statesChain = (text: string, relation: string, value: string) =>
  equalityChains(text).some((chain) => chain.length >= 2 && chain[0] === relation && chain.at(-1) === value);

/** The ratio laws (Menelaus, the parallelogram trace division) a section argument must display: not a generic quantity check. */
function assertRatioLaws({ proof, rendered, steps }: DerivationView): void {
  for (const app of proof.applications) {
    const b = app.binding;
    if (b.kind !== 'section.menelaus' && b.kind !== 'section.parallelogram-trace-division') continue;
    const owners = Object.entries(rendered.diagnostics).filter(([, ids]) => ids.includes(app.id));
    if (owners.length !== 1) throw Error('Missing unique ratio presentation owner');
    const step = steps.get(owners[0][0]);
    if (!step) throw Error('Missing displayed ratio stage');
    const line = (a: string, c: string) =>
      [a, c]
        .map((p) => {
          if (!rendered.names[p]) throw Error('Missing displayed ratio name');
          return escapeName(rendered.names[p]);
        })
        .join('');
    const ratio = (a: string, p: string, c: string) => `\\dfrac{\\overline{${line(a, p)}}}{\\overline{${line(a, c)}}}`;
    const divisions = app.outputs.filter((c) => c.kind === 'division');
    if (!divisions.length) throw Error('Ratio theorem lacks its conclusion');
    // A share of 0 or 1 puts the point on an end of its carrier: the contour already names it, nothing is stated.
    if (divisions.every((c) => radIsZero(c.t) || radEq(c.t, RAD_ONE))) continue;
    for (const c of divisions) {
      const direct = `${ratio(c.a, c.point, c.b)}=${radToTex(c.t)}`;
      const reversed = `${ratio(c.b, c.point, c.a)}=${radToTex(radSub(RAD_ONE, c.t))}`;
      const named = [
        [ratio(c.a, c.point, c.b), radToTex(c.t)],
        [ratio(c.b, c.point, c.a), radToTex(radSub(RAD_ONE, c.t))],
      ];
      const aliased =
        b.kind === 'section.parallelogram-trace-division' &&
        named.some(([relation, value]) =>
          step.lines.some((text) => {
            const alias = text.endsWith('=' + relation) ? text.slice(0, -relation.length - 1) : null;
            return (
              alias !== null &&
              /^x_\{[1-9][0-9]*\}$/.test(alias) &&
              step.lines.some((line) => line.startsWith(alias + '=') && line.split(',\\quad ')[0].endsWith('=' + value))
            );
          }),
        );
      const stated = (text: string) =>
        text.includes(direct) ||
        text.includes(reversed) ||
        statesChain(text, ratio(c.a, c.point, c.b), radToTex(c.t)) ||
        statesChain(text, ratio(c.b, c.point, c.a), radToTex(radSub(RAD_ONE, c.t)));
      if (!aliased && !step.lines.some(stated)) throw Error(`Missing substantive ratio conclusion: ${app.rule}`);
    }
    const law =
      b.kind === 'section.menelaus'
        ? step.lines.some(
            (text) => text.includes('\\dfrac{u}{1-u}\\cdot\\dfrac{v}{1-v}=-\\dfrac{1-w}{w}') || text.includes('-1:(u\\cdot v)'),
          )
        : step.lines.some((text) =>
            text.includes(b.mode === 'adjacent' ? '\\dfrac{x}{q}=\\dfrac{p-1}{p}' : '\\dfrac{x}{x-1}=\\dfrac{p}{q}'),
          );
    const specializedFaceLaw =
      b.kind === 'section.parallelogram-trace-division' &&
      step.lines.some((text) => /^x_\{[1-9][0-9]*\}=\\dfrac\{p_/.test(text)) &&
      step.lines.some((text) => text.includes('\\triangle ') && text.includes('\\sim'));
    // A ratio carried through a substituted formula down to its value is the law at work, on one row or on consecutive
    // rows that each begin with the ratio (a formula too long for a row continues on the next).
    const substitutedLaw = divisions.some((c) => {
      const members = new Set<string>();
      for (const text of step.lines)
        for (const chain of equalityChains(text))
          if (chain[0] === ratio(c.a, c.point, c.b) || chain[0] === ratio(c.b, c.point, c.a))
            for (const member of chain.slice(1)) members.add(member);
      return members.size >= 2 && [...members].some((member) => member.includes('\\dfrac'));
    });
    if (!law && !specializedFaceLaw && !substitutedLaw) throw Error(`Missing substantive ratio derivation: ${app.rule}`);
  }
}

export const SECTION_EXTENSIONS: readonly DerivationExtension[] = [{ id: 'section-ratio-laws', check: assertRatioLaws }];

export function assertSectionPresentation(proof: ReplayedProof, rendered: RenderedProof, snapshot?: ProofSnapshot): void {
  assertDerivationEvidence({ proof, rendered, snapshot, extensions: SECTION_EXTENSIONS });
}
