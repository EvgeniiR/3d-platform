/** Substantive ratio conclusions cannot disappear inside a contour paragraph. */
import { assertDerivationEvidence, type DerivationExtension, type DerivationView } from '../claim/derivationEvidence';
import { escapeName, radToTex } from '../../math/format';
import { RAD_ONE, radEq, radIsZero, radSub } from '../../math/rad';
import type { ProofSnapshot, RenderedProof, ReplayedProof } from '../claim/types';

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
      if (!aliased && !step.lines.some((text) => text.includes(direct) || text.includes(reversed)))
        throw Error(`Missing substantive ratio conclusion: ${app.rule}`);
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
    if (!law && !specializedFaceLaw) throw Error(`Missing substantive ratio derivation: ${app.rule}`);
  }
}

export const SECTION_EXTENSIONS: readonly DerivationExtension[] = [{ id: 'section-ratio-laws', check: assertRatioLaws }];

export function assertSectionPresentation(proof: ReplayedProof, rendered: RenderedProof, snapshot?: ProofSnapshot): void {
  assertDerivationEvidence({ proof, rendered, snapshot, extensions: SECTION_EXTENSIONS });
}
