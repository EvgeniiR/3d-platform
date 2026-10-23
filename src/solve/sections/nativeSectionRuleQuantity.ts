/** Pure dimensional readback. Only the caller's current program/publication authenticates the quantity and parent frame. */
import { unitLabel, type AppLocale } from '../../i18n/locale';
import { plainName } from '../../math/format';
import { radEq, radMul, radSign, radSqrt, type Rad } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { stableKey } from '../claim/identity';
import { readTexQuantity } from '../claim/texArithmetic';
import type { Cue, Pt, Solution, SolutionStep } from '../types';
import { readNativeProgramQuantity, type NativeProgramQuantity } from './nativeProgramQuantity';

/** Degrees of unchanged coefficients in the normalized parent frame; squared area is not area. */
export const NATIVE_SECTION_RULE_QUANTITY_DEGREES = Object.freeze({
  length: 1,
  lengthSquared: 2,
  area: 2,
  areaSquared: 4,
  ratio: 0,
  ratioSquared: 0,
} as const);

export interface NativeSectionRuleQuantityArtifact {
  readonly quantity: NativeProgramQuantity;
  readonly solution: Pick<Solution, 'steps' | 'answerTex'>;
  /** Original source points only, before any proof-owned construction. */
  readonly sourcePoints: readonly Pt[];
  readonly sourceBodyIds?: readonly string[];
  readonly locale: AppLocale;
  readonly areaSquared: Rad;
}
export type NativeSectionRuleQuantityReadback =
  | {
      readonly status: 'supported';
      readonly quantity: NativeProgramQuantity;
      readonly mathematical: Pick<Solution, 'steps' | 'answerTex'>;
      readonly conventionStages: readonly SolutionStep[];
    }
  | { readonly status: 'unsupported'; readonly reason: string };

// Independent closed prose grammar, not a call to the emitting translation or scale decorator.
const CONVENTIONS = {
  ru: {
    normalization: 'Нормировка масштаба',
    normalizationNote:
      'Все промежуточные длины ниже записаны в единицах a: работаем с коэффициентами при общем положительном масштабе. В конце возвращаем нужную степень масштаба.',
    restoration: 'Возвращаем масштаб',
    restorationNote: 'Площадь растёт как квадрат линейного масштаба.',
  },
  en: {
    normalization: 'Normalize the scale',
    normalizationNote:
      'All intermediate lengths below are expressed in units of a: we work with coefficients of the shared positive scale. At the end, we restore the appropriate power of the scale.',
    restoration: 'Restore the scale',
    restorationNote: 'Area grows as the square of the linear scale.',
  },
} as const;
const requireQuantity: (condition: unknown, reason: string) => asserts condition = (condition, reason) => {
  if (!condition) throw Error('Native section quantity: ' + reason);
};
const CONVENTION_FIELDS = new Set(['id', 'title', 'lines', 'note', 'cues']);
function conventionShape(stage: SolutionStep): void {
  requireQuantity(
    Object.keys(stage).every((key) => CONVENTION_FIELDS.has(key)),
    'a convention carries a proof or construction field',
  );
  requireQuantity(Array.isArray(stage.cues) && stage.cues.length <= 256, 'invalid convention cues');
}

function sourceCue(cue: Cue, points: readonly Pt[], bodyIds: readonly string[], introduced: ReadonlySet<string>): boolean {
  if (cue.kind === 'body') return bodyIds.includes(cue.id);
  return (
    cue.kind === 'point' &&
    !!cue.label &&
    !introduced.has(plainName(cue.label)) &&
    points.some((point) => vEq(point.position, cue.at) && plainName(point.name) === plainName(cue.label!))
  );
}

/**
 * Read the public area answer and strip only a verified dimensional suffix. The ordinary scalar reader
 * still checks the whole coefficient; it never resolves `a` or a unit as a mathematical variable.
 */
function coefficientAnswer(answer: string, quantity: NativeProgramQuantity, locale: AppLocale, areaSquared: Rad): string {
  requireQuantity(typeof answer === 'string' && answer.length > 0 && answer.length <= 2048, 'answer envelope');
  const match = /^S\s*=\s*(.+)$/.exec(answer);
  requireQuantity(match, 'missing area answer');
  let coefficient = match[1].trim();
  const scale = quantity.quantity;
  if (scale.kind !== 'plain') {
    const label = scale.kind === 'symbol' ? 'a^{2}' : `\\text{${unitLabel(scale.unit, locale)}}^{2}`;
    requireQuantity(coefficient.endsWith(label), 'wrong unit, scale or area power');
    const prefix = coefficient.slice(0, -label.length).trim();
    requireQuantity(prefix === '' || prefix.endsWith('\\,'), 'invalid dimensional product');
    coefficient = prefix === '' ? '1' : prefix.slice(0, -2).trim();
  }
  const read = readTexQuantity(coefficient),
    positive = radSqrt(areaSquared);
  requireQuantity(
    read &&
      read.names.length === 0 &&
      positive &&
      radSign(positive) > 0 &&
      radEq(read.value, positive) &&
      radEq(radMul(read.value, read.value), areaSquared),
    'the answer is not the exact positive area coefficient',
  );
  return `S = ${coefficient}`;
}

/**
 * Read bounded already-captured publication data. Successful readback is inert: source authentication,
 * the ordinary proof-row audit and any publication/action receipt remain with the caller. Intermediate
 * lengths/areas stay coefficient-valued under this parent convention; this function never rewrites them.
 */
export function readNativeSectionRuleQuantityArtifact(input: NativeSectionRuleQuantityArtifact): NativeSectionRuleQuantityReadback {
  try {
    requireQuantity(input.locale === 'ru' || input.locale === 'en', 'unknown locale');
    const checked = readNativeProgramQuantity(input.quantity.quantity);
    requireQuantity(checked.status === 'ready', 'unsupported source quantity');
    requireQuantity(
      input.quantity.identity === checked.identity &&
        input.quantity.normalization === checked.normalization &&
        input.quantity.lengthSquaredPower === 2 &&
        input.quantity.areaSquaredPower === 4 &&
        input.quantity.publicAreaPower === 2,
      'quantity metadata disagrees with its source scale',
    );
    const { status: _status, ...quantity } = checked;
    const { steps, answerTex } = input.solution;
    requireQuantity(Array.isArray(steps) && steps.length > 0 && steps.length <= 4098, 'stage envelope');
    requireQuantity(input.sourcePoints.length > 0 && input.sourcePoints.length <= 40, 'source point envelope');
    const answer = coefficientAnswer(answerTex, quantity, input.locale, input.areaSquared);
    const symbolic = quantity.quantity.kind === 'symbol';
    const body = symbolic ? steps.slice(1, -1) : steps;
    requireQuantity(body.length > 0, 'missing mathematical stages');
    requireQuantity(
      body.every((stage) => stage.id !== 'scale-normalization' && stage.id !== 'scale-restore'),
      'an extra or misplaced dimensional convention',
    );
    const conventions: SolutionStep[] = [];
    if (symbolic) {
      const first = steps[0],
        last = steps.at(-1)!;
      conventionShape(first);
      conventionShape(last);
      const prose = CONVENTIONS[input.locale];
      requireQuantity(
        first.id === 'scale-normalization' &&
          first.title === prose.normalization &&
          first.note === prose.normalizationNote &&
          stableKey(first.lines) === stableKey(['a>0,\\qquad \\ell_0=\\dfrac{\\ell}{a}']),
        'missing or changed positive common-scale normalization',
      );
      requireQuantity(
        last.id === 'scale-restore' &&
          last.title === prose.restoration &&
          last.note === prose.restorationNote &&
          stableKey(last.lines) === stableKey(['S=S_0\\,a^{2}', answerTex]),
        'missing or changed area restoration',
      );
      const introduced = new Set(
        body.flatMap((stage) => (stage.defines ? [stage.defines] : [...(stage.definedPoints ?? [])])).map(plainName),
      );
      const bodies = input.sourceBodyIds ?? [];
      requireQuantity(bodies.length <= 40, 'source body envelope');
      requireQuantity(
        first.cues.length > 0 &&
          (introduced.size === 0
            ? stableKey(first.cues) === stableKey(body[0].cues)
            : first.cues.every((cue) => sourceCue(cue, input.sourcePoints, bodies, introduced))),
        'normalization changes the source context or previews a constructed object',
      );
      requireQuantity(stableKey(last.cues) === stableKey(body.at(-1)!.cues), 'restoration changes the proved final drawing');
      conventions.push(first, last);
    }
    return Object.freeze({
      status: 'supported',
      quantity: Object.freeze(quantity),
      mathematical: Object.freeze({ steps: body, answerTex: answer }),
      conventionStages: Object.freeze(conventions),
    });
  } catch (error) {
    return { status: 'unsupported', reason: error instanceof Error ? error.message : 'Invalid native quantity artifact' };
  }
}
