/**
 * What a teacher's formula line is drawn from.
 *
 * A teacher writes a line the way a school solution reads: formulas, and words between them — «tg α = 4√2/3,
 * угол равен 45°». TeX in math mode drops the spaces and sets Cyrillic as italic variables, so a run of words is
 * wrapped in `\text{}` when the line is drawn; the stored line stays as typed (D-104).
 */
import katex from 'katex';

const CYRILLIC = '[\\u0400-\\u04FF]';
/** A run of Cyrillic words with the spaces and the punctuation between them, and the spaces around it. */
const RUN = new RegExp(`[ \\t]*${CYRILLIC}+(?:[ \\t,;:.!?—–-]+${CYRILLIC}+)*[ \\t]*`, 'gu');
/** The functions a school solution names in letters; typed bare, TeX would read them as a product of variables. */
const FUNCTION = /(?<![\\A-Za-z])(sin|cos|tan|cot|tg|ctg)(?![A-Za-z])/g;
const TEXT_COMMANDS = ['\\text{', '\\textrm{', '\\mathrm{', '\\mbox{', '\\operatorname{'];

/** The index just after the brace that closes the group opened at `open` (the `{`), or the end of the text when it never closes. */
function groupEnd(tex: string, open: number): number {
  let depth = 0;
  for (let at = open; at < tex.length; at += 1) {
    if (tex[at] === '\\') at += 1;
    else if (tex[at] === '{') depth += 1;
    else if (tex[at] === '}' && (depth -= 1) === 0) return at + 1;
  }
  return tex.length;
}

/** `tex` with every run of Cyrillic words outside a text group set in `\text{}`, so its spaces survive and it stands upright. */
export function proseTex(tex: string): string {
  let out = '';
  let from = 0;
  const plain = (end: number): void => {
    out += tex
      .slice(from, end)
      .replace(RUN, (run) => `\\text{${run}}`)
      .replace(FUNCTION, (_, name: string) => (name === 'tg' || name === 'ctg' ? `\\operatorname{${name}}` : `\\${name}`));
  };
  for (let at = 0; at < tex.length; at += 1) {
    const command = TEXT_COMMANDS.find((candidate) => tex.startsWith(candidate, at));
    if (!command) continue;
    plain(at);
    const end = groupEnd(tex, at + command.length - 1);
    out += tex.slice(at, end);
    from = end;
    at = end - 1;
  }
  plain(tex.length);
  return out;
}

/** Whether a line reads as a whole formula: no open brace, no command missing its argument. */
export function texIsFinished(tex: string): boolean {
  if (tex.trim() === '') return true;
  try {
    katex.renderToString(proseTex(tex), { throwOnError: true, strict: false });
    return true;
  } catch {
    return false;
  }
}
