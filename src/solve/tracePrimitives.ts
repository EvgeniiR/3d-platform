import { displayName, escapeName, plainName } from '../math/format';
import type { Cue, Pt, SolutionStep } from './types';
export const texPoint = (p: Pt): string => escapeName(p.name);
export const segmentTitle = (a: Pt, b: Pt): string => displayName(a.name) + displayName(b.name);
export const segmentCue = (a: Pt, b: Pt, color: Cue['color'] = 'aux'): Cue => ({
  kind: 'segment',
  from: a.position,
  to: b.position,
  color,
  label: displayName(a.name) + displayName(b.name),
});
export function combineSteps(...groups: readonly SolutionStep[][]): SolutionStep[] {
  const found = new Set<string>();
  return groups.flat().filter((step) => !found.has(step.id) && Boolean(found.add(step.id)));
}
function withoutAreas(line: string): string {
  let out = line;
  for (let at = out.search(/S_\{/); at >= 0; at = out.search(/S_\{/)) {
    let depth = 0,
      end = at + 2;
    for (; end < out.length; end += 1) {
      if (out[end] === '{') depth += 1;
      else if (out[end] === '}' && (depth -= 1) === 0) break;
    }
    out = out.slice(0, at) + ' ' + out.slice(end + 1);
  }
  return out;
}
export function pointNamesIn(line: string): string[] {
  const bare = withoutAreas(line).replace(/\\[a-zA-Z]+/g, ' ');
  return [...bare.matchAll(/(?<![a-z])([A-Z])(?:_\{(\d+)\})?('?)/g)].map((match) => `${match[1]}${match[2] ?? ''}${match[3]}`);
}
function introducedBy(step: SolutionStep): Set<string> {
  const found = new Set<string>();
  if (step.defines !== undefined) found.add(plainName(step.defines));
  for (const line of step.lines) {
    const parts = line.split('=');
    if (parts.length >= 2 && parts.some((part) => part.includes('\\cap'))) {
      for (const part of parts) {
        const names = pointNamesIn(part);
        if (!part.includes('\\cap') && names.length === 1) found.add(names[0]);
      }
    }
    const trace = /^\\alpha\\cap\([^=]*\)=([^\\]*)/.exec(line);
    if (trace) {
      for (const letter of pointNamesIn(trace[1])) {
        const tex = letter.replace(/^([A-Z])(\d+)(.*)$/, '$1_{$2}$3').replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
        const placed = new RegExp(`(?<![A-Za-z])${tex}\\\\in|\\\\in [^,\\\\]*${tex}(?![_{0-9'])`);
        if (step.lines.some((other) => other !== line && placed.test(other))) found.add(letter);
      }
    }
  }
  return found;
}
export function lettersBeforeIntroduction(
  steps: readonly SolutionStep[],
  scene: ReadonlySet<string>,
  introduced: ReadonlySet<string> = new Set(),
): string[] {
  const known = new Set([...scene, ...introduced]);
  const early: string[] = [];
  for (const step of steps) {
    for (const letter of introducedBy(step)) known.add(letter);
    for (const line of step.lines) {
      for (const letter of pointNamesIn(line)) {
        if (!known.has(letter) && !early.includes(letter)) early.push(letter);
      }
    }
  }
  return early;
}
