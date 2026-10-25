/** Titles of choices at one goal that would read alike: display only, never part of a saved intent. */
import type { AppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { stableKey } from '../claim/identity';
import { valueFreeKey } from '../claim/valueFree';
import type { Claim } from '../claim/types';
import type { SchoolProofMacro } from './schoolProofProjection';
import { schoolTheoremLabel } from './schoolProofNames';
import type { SchoolProofAction } from './schoolProofLanguage';
import { planeName, planePoints, type SchoolProofNaming } from './schoolProofText';
import type { ExplorationPresentation } from './types';

export interface SchoolChoiceMember {
  readonly action: SchoolProofAction;
  readonly presentation: ExplorationPresentation;
  readonly requires: readonly ExplorationPresentation[];
  /** The facts the choice relies on, from which its idea is read. */
  readonly premises?: readonly Claim[];
}

/**
 * The idea of a choice, named by what it does rather than by the facts it uses: a line carried to another point so that
 * an angle appears, a perpendicular to a plane, a right triangle, the base of a pyramid. Undefined when the choice shows none, or names a point
 * not yet built.
 */
function ideaTitle(member: SchoolChoiceMember, naming: SchoolProofNaming, locale: AppLocale): string | undefined {
  const shown = (ids: readonly string[]) => renderField(ids, naming);
  const { binding } = member.action;
  if (binding.kind === 'metric.pythagoras') {
    const triangle = shown([binding.a, binding.at, binding.b]);
    return triangle ? tr('{{0}} в треугольнике {{1}}', [member.presentation.title, triangle], locale) : undefined;
  }
  if (binding.kind === 'volume.base-height') {
    const base = shown(binding.base);
    return base ? tr('{{0}} с основанием {{1}}', [member.presentation.title, base], locale) : undefined;
  }
  for (const premise of member.premises ?? []) {
    // «Vectors BX and AC₁ are equal» with X built for the purpose: the line AC₁ is carried to the point B.
    if (premise.kind === 'equal-directed-segments') {
      const moved = [premise.first, premise.second].find((pair) => pair.some((id) => id.startsWith('aux:')));
      const source = moved === premise.first ? premise.second : premise.first;
      const origin = moved?.find((id) => !id.startsWith('aux:'));
      const line = shown(source),
        point = origin && shown([origin]);
      if (line && point) return tr('через параллельный перенос вектора {{0}} в точку {{1}}', [line, point], locale);
    }
    if (premise.kind === 'line-perp-plane') {
      const line = shown(premise.line),
        plane = shown([premise.plane]);
      if (line && plane) return tr('через перпендикулярность прямой {{0}} плоскости {{1}}', [line, plane], locale);
    }
  }
  return undefined;
}

/** The value of a binding field as the reader names it: a point, a segment or polygon, or a plane; nothing that names a point not built. */
function renderField(value: unknown, naming: SchoolProofNaming): string | undefined {
  const ids =
    typeof value === 'string'
      ? [value]
      : Array.isArray(value) && value.every((item) => typeof item === 'string')
        ? (value as string[])
        : [];
  if (!ids.length) return undefined;
  if (ids.some((id) => id.startsWith('plane:')))
    return ids.length === 1 && planePoints(naming, ids[0])?.every((point) => naming.built?.(point) !== false)
      ? planeName(naming, ids[0])
      : undefined;
  return ids.every((id) => naming.built?.(id) !== false) ? ids.map((id) => naming.point(id)).join('') : undefined;
}

/**
 * Presentations of choices that share a title, told apart in turn by what the choice uses that the others do not (its own
 * requirements), by the fields of its rule binding in which they differ, and last by a number. The first qualifier that
 * makes every title unique is kept; a member that needs none keeps its title.
 */
export function distinguishChoices(
  members: readonly SchoolChoiceMember[],
  naming: SchoolProofNaming,
  locale: AppLocale,
): readonly ExplorationPresentation[] {
  const titles = members.map((member) => member.presentation.title);
  const unique = (list: readonly string[]) => new Set(list).size === list.length;
  const required = members.map((member) => [...new Set(member.requires.map((entry) => entry.title))]);
  const common = required.reduce((shared, list) => shared.filter((title) => list.includes(title)), required[0] ?? []);
  const ideas = members.map((member) => ideaTitle(member, naming, locale));
  let current = members.map((_, index) => {
    if (ideas[index]) return ideas[index]!;
    const own = required[index].filter((title) => !common.includes(title));
    return own.length ? tr('{{0}} — используя: {{1}}', [titles[index], own.join('; ')], locale) : titles[index];
  });
  if (!unique(current)) {
    current = members.map((member, index) => {
      if (current.filter((title) => title === current[index]).length < 2) return current[index];
      const fields = Object.keys(member.action.binding).filter((key) => key !== 'kind');
      const differing = fields.filter(
        (key) => new Set(members.map((entry) => JSON.stringify((entry.action.binding as Record<string, unknown>)[key]))).size > 1,
      );
      const shown = differing
        .map((key) => renderField((member.action.binding as Record<string, unknown>)[key], naming))
        .filter((text): text is string => !!text);
      return shown.length ? tr('{{0}} — {{1}}', [current[index], shown.join(', ')], locale) : current[index];
    });
  }
  if (!unique(current)) current = current.map((title, index) => tr('{{0}} (вариант {{1}})', [title, String(index + 1)], locale));
  return members.map((member, index) => ({ ...member.presentation, title: current[index] }));
}

/**
 * What a teacher sees of a choice, as one key: the goal, the theorems that name it, what it requires, what it produces and
 * the points it builds. The claims are keyed value-free and orientation-free, so the same triangle read from the other leg or
 * the same pair of lines in the other order is the same content. Choices of equal content are one choice.
 */
export function choiceContentKey(macro: SchoolProofMacro): string {
  const claims = (list: readonly { readonly claim: Parameters<typeof valueFreeKey>[0] }[]) =>
    [...new Set(list.map((entry) => valueFreeKey(entry.claim)))].sort();
  const basis = macro.basis ?? [];
  // Only the first two theorems reach the title; a choice no theorem names is told by the step it prints.
  const theorems = [...new Set(basis.map((rule) => schoolTheoremLabel(rule as Parameters<typeof schoolTheoremLabel>[0]) ?? rule))].slice(
    0,
    2,
  );
  return stableKey({
    target: macro.target,
    theorems: theorems.length ? theorems : [macro.action.rule],
    requires: claims([...macro.requires, ...(macro.sourceRequires ?? [])]),
    produces: claims(macro.produces),
    introduces: [...(macro.introduces ?? [])].sort(),
  });
}
