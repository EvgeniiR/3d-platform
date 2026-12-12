/** Index just the notation printed on the card. Source text and formula strings stay verbatim. */
import { notationName, solutionFocus, type NotationRole, type SolutionFocus, type SolutionScene } from '../app/solutionFocus';
import type { AppState } from '../app/store';
import { revealedCuesOf, stepCuesOf } from '../app/workspaceView/cues';
import { sameCue } from '../scene/cueStrokes';
import type { Cue, Solution } from '../solve/types';
import type { ReferenceRange } from './formulaReferences';
import { proseTex } from './teacherSolution/teacherTex';

const SYMBOLS: Record<string, string> = { '\\varphi': 'φ', '\\phi': 'φ', '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\rho': 'ρ' };

/** A word such as BDC₁ can name both a plane and its triangular base in one paragraph. */
function proseRole(before: string, word: string): NotationRole {
  const noun = /(\p{L}+)\s+$/u.exec(before)?.[1].toLowerCase() ?? '';
  // A plural noun governs the whole list in "vectors PQ and CM". A singular
  // noun applies only to its own name, as in "the plane ABC and the point D".
  const list = /(\p{L}+)\s+(?:[A-Z][A-Za-z₀-₉0-9]*(?:,\s*|\s+(?:и|and)\s+))*$/u.exec(before)?.[1].toLowerCase() ?? '';
  if (/^(?:плоскост[а-я]*|plane)$/u.test(noun) || /^(?:плоскости|плоскост(?:ей|ям|ями|ях)|planes)$/u.test(list)) return 'plane';
  if (/^(?:тетраэдр[а-я]*|многогранник[а-я]*|tetrahedron|polyhedron)$/u.test(noun)) return 'solid';
  if (/^(?:прям(?:ой|ая|ую)|line)$/u.test(noun) || /^(?:прям(?:ые|ых|ым|ыми)|lines)$/u.test(list)) return 'line';
  if (/^(?:вектор[а-я]*|vector)$/u.test(noun) || /^(?:вектор(?:ы|ов|ам|ами|ах)|vectors)$/u.test(list)) return 'vector';
  if (/^(?:угол|угла|углу|углом|angle)$/u.test(noun) || /^(?:угл(?:ы|ов|ам|ами|ах)|angles)$/u.test(list)) return 'angle';
  if (
    /^(?:[A-Z][a-z]*\d*){3,}$/.test(word) &&
    /^(?:(?:треугольник|многоугольник|квадрат|прямоугольник|основани|гран)[а-я]*|triangle|polygon|square|rectangle|base|face)$/u.test(noun)
  )
    return 'polygon';
  return 'name';
}

function groupEnd(source: string, start: number): number {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return i + 1;
  }
  return source.length;
}

/** Only wrap complete TeX atoms. In particular, never link a letter of a command, an unrelated
 * subscript, a word inside \text, or a fragment of an unknown longer name. */
export function notationRanges(
  source: string,
  tex: boolean,
  lookup: (word: string, role: NotationRole) => number | null,
): ReferenceRange[] {
  const ranges: ReferenceRange[] = [];
  const tokens =
    /\([A-Za-z₀-₉0-9_{}, ]+(?:∥|⊥|\\parallel|\\perp)[A-Za-z₀-₉0-9_{}, ]+\)|\\(?:[a-zA-Z]+|.)|[A-Za-zα-ω𝓑](?:[A-Za-z₀-₉0-9…]|_\{\d+\}|_\d|\\ldots\s*)*/gu;
  let match: RegExpExecArray | null;
  while ((match = tokens.exec(source))) {
    const token = match[0];
    let from = match.index,
      to = tokens.lastIndex;
    let role: NotationRole = 'name',
      word = notationName(token);
    const before = source.slice(Math.max(0, from - 50), from);
    const after = source.slice(to);
    if (token.startsWith('(')) {
      word = word.replace(/\\parallel/g, '∥').replace(/\\perp/g, '⊥');
      role = 'plane';
    } else if (token === '𝓑') role = 'body';
    else if (tex && token === '\\mathcal' && /^ B\b/.test(after)) {
      word = '𝓑';
      role = 'body';
      to = tokens.lastIndex = to + 2;
    } else if (token.startsWith('\\')) {
      if (!tex) continue;
      if (/^\\(?:text\w*|mbox|operatorname|mathrm|begin|end|color)$/.test(token) && after.startsWith('{')) {
        tokens.lastIndex = groupEnd(source, to);
        continue;
      }
      if (!SYMBOLS[token]) continue;
      word = SYMBOLS[token];
    } else if (/^[SV]$/.test(token) && after.startsWith('_{')) {
      to = tokens.lastIndex = groupEnd(source, to + 1);
      const subscript = notationName(source.slice(match.index + 3, to - 1));
      if (token === 'S' && subscript === '\\mathrm{tot}') role = 'measure';
      else if (token === 'S' && /^\\(?:text|mathrm)\{(?:бок\.|lat)\}$/.test(subscript)) role = 'lateral';
      else if (token === 'S' && /^\([A-Za-z0-9]+\)$/.test(subscript)) {
        word = subscript.slice(1, -1);
        role = 'section';
      } else {
        word = subscript.replace(/^\\triangle\s*/, '');
        role = token === 'S' ? 'polygon' : 'solid';
      }
    } else {
      if (tex && (before.endsWith('_') || after.startsWith('_'))) continue;
      if (!tex && (/[а-яё]$/iu.test(before) || /^[а-яё]/iu.test(after))) continue;
      if (!tex && word === 'A' && /(?:^|[.!?]\s+)$/.test(before) && /^\s+[a-z]/.test(after)) continue;
      if (!tex && /^[a-z]{2,}$/.test(word)) continue;
      const wrapper = tex && after.startsWith('}') && /\\(overrightarrow|vec|overline|widehat)\{$/.exec(before);
      if (wrapper) {
        from -= wrapper[0].length;
        to = tokens.lastIndex = to + 1;
        role = wrapper[1] === 'overline' ? 'segment' : wrapper[1] === 'widehat' ? 'angle' : 'vector';
      } else if (tex && /\\mathbf\s+$/.test(before)) {
        from -= /\\mathbf\s+$/.exec(before)![0].length;
        role = 'vector';
      } else if (/(?:\\angle|∠)\s*$/.test(before)) {
        role = 'angle';
        from -= /(?:\\angle|∠)\s*$/.exec(before)![0].length;
      } else if (/(?:\\triangle|△|Δ)\s*$/.test(before)) {
        role = 'polygon';
        from -= /(?:\\triangle|△|Δ)\s*$/.exec(before)![0].length;
      } else if (/\(\s*$/.test(before) && /^\s*(?:\\right)?\)/.test(after) && /^(?:[A-Z][a-z]*\d*){3,}$/.test(word)) role = 'plane';
      else if (!tex) role = proseRole(before, word);
      else if ((word === 'S' || word === 'V') && !/^(?:\\left)?\(/.test(after) && !before.endsWith('_{')) role = 'measure';
    }
    // The distance inside an angle or volume argument need not be the final result.
    // Link only the operator, leaving the point and the plane independently selectable.
    const distance =
      tex &&
      (word === 'd' || word === 'ρ') &&
      /^(?:\\left)?\(\s*([A-Z][a-z]*(?:_\{\d+\}|_\d|[0-9₀-₉]+)?)\s*[,;]\s*(?:\\left)?\(([A-Za-z0-9₀-₉_{}]+)(?:\\right)?\)/.exec(after);
    const id = distance ? lookup(notationName(distance[1] + ',' + distance[2]), 'distance') : lookup(word, role);
    if (id !== null) ranges.push({ from, to, id });
    else if (token.startsWith('(')) tokens.lastIndex = match.index + 1;
  }
  return ranges;
}

export function solutionNotation(
  scene: SolutionScene,
  solution: Solution,
  options: Pick<AppState, 'taskKind' | 'slots' | 'revealedStage' | 'walkthroughSource'> & {
    revealed: number;
    index: number;
    question: boolean;
    answer: boolean;
  },
) {
  const { revealed, revealedStage, index, answer, question } = options;
  const teaching = options.walkthroughSource === 'teacher';
  const disclosed = revealedCuesOf(solution, revealed, revealedStage);
  const resolve = solutionFocus(scene, teaching ? null : options, disclosed);
  const targets: SolutionFocus[] = [];
  const links = (text: string | undefined, cues: readonly Cue[], tex = false, symbols?: Solution['steps'][number]['symbolFigures']) =>
    notationRanges(teaching && tex ? proseTex(text ?? '') : (text ?? ''), tex, (word, role) => {
      const target = resolve(word, role, cues, symbols);
      if (!target?.cues.length) return null;
      const known = targets.findIndex(
        (item) =>
          item === target ||
          (item.label === target.label &&
            item.cues.length === target.cues.length &&
            item.cues.every((cue, i) => sameCue(cue, target.cues[i]))),
      );
      if (known >= 0) return known;
      return targets.push(target) - 1;
    });
  const current = solution.steps[index];
  const open = current && !(index === revealed - 1 && revealedStage === 'question');
  const titles = solution.steps
    .slice(0, revealed)
    .map((step, at) =>
      links(
        step.title,
        stepCuesOf(solution, at, revealed, revealedStage),
        false,
        at === revealed - 1 && revealedStage === 'question' ? undefined : step.symbolFigures,
      ),
    );
  return {
    targets,
    titles,
    lines: open ? current.lines.map((line) => links(line, current.cues, true, current.symbolFigures)) : [],
    note: open ? links(current.note, current.cues, false, current.symbolFigures) : [],
    question: question ? links(solution.question, []) : [],
    warnings: solution.warnings.map((warning) => links(warning, [])),
    answerTex: answer ? links(solution.answerTex, solution.cues, true) : [],
    answerText: answer ? links(solution.answerText, solution.cues) : [],
  };
}
