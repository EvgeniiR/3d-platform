/**
 * Which rules are general-purpose tools and which tool class each belongs to: the one table that the teaching objective
 * (the presence price), the search agenda (structure first) and the optimality gate (`bench/optimality.ts`) read.
 *
 * A general-purpose tool is an argument that works on any admissible input. A teacher uses it when the figure gives
 * no shorter route. Examples include the law of cosines, Heron's formula, Stewart-type lengths and the tetrahedron
 * formula in terms of opposite edges. Every rule absent from the table is a structural step.
 * A class carries the vocabulary of the textbook routes (`bench/textbook-routes.json`): a route that names one of the
 * class's `routeTools` is allowed to use the class.
 */
import type { RuleId } from './types';

const GENERAL_TOOL_CLASSES = {
  'law-of-cosines': { routeTools: ['law-of-cosines'], priced: true, deferred: true },
  heron: { routeTools: ['heron'], priced: true, deferred: true },
  'converse-pythagoras': { routeTools: ['converse-pythagoras'], priced: true, deferred: true },
  'translation-length': { routeTools: ['median-formula'], priced: true, deferred: true },
  'affine-length': { routeTools: ['median-formula'], priced: true, deferred: true },
  'share-scale': { routeTools: ['similarity', 'intercept-theorem'], priced: true, deferred: true },
  'opposite-edge-volume': { routeTools: ['volume-method', 'volume-formula'], priced: true, deferred: false },
  /** The volume method's own step: not priced or deferred (it is the method), but a route must name the volume method. */
  'volume-method': { routeTools: ['volume-method', 'volume-formula'], priced: false, deferred: false },
} as const satisfies Record<string, GeneralToolClassSpec>;
interface GeneralToolClassSpec {
  /** Textbook-route tool names that make the class an expected tool of a route. */
  readonly routeTools: readonly string[];
  /** The teaching objective charges a proof once for using the class. */
  readonly priced: boolean;
  /** The search considers the class's rules only after the structural alternatives of the goal have stalled. */
  readonly deferred: boolean;
}
export type GeneralToolClass = keyof typeof GENERAL_TOOL_CLASSES;

/** Rule id to tool class. */
export const RULE_TOOL_CLASS: Readonly<Partial<Record<RuleId, GeneralToolClass>>> = Object.freeze({
  'angle.cosine': 'law-of-cosines',
  'length.cosine': 'law-of-cosines',
  'area.heron': 'heron',
  'metric.pythagoras-converse': 'converse-pythagoras',
  'metric.translation-length': 'translation-length',
  'metric.affine-length': 'affine-length',
  'metric.foot-line-lengths': 'affine-length',
  'distance.share-scale': 'share-scale',
  'distance.from-volume': 'volume-method',
  'distance.lines-volume': 'opposite-edge-volume',
});

/** The class of a general-purpose rule, or undefined for a structural one. */
export const toolClassOf = (rule: RuleId): GeneralToolClass | undefined => RULE_TOOL_CLASS[rule];

/** The rules of one tool class. */
export const rulesOfToolClass = (tool: GeneralToolClass): ReadonlySet<RuleId> =>
  new Set((Object.entries(RULE_TOOL_CLASS) as [RuleId, GeneralToolClass][]).filter(([, owner]) => owner === tool).map(([rule]) => rule));

const rulesOf = (keep: (spec: GeneralToolClassSpec) => boolean): ReadonlySet<RuleId> =>
  new Set(
    (Object.entries(RULE_TOOL_CLASS) as [RuleId, GeneralToolClass][])
      .filter(([, tool]) => keep(GENERAL_TOOL_CLASSES[tool]))
      .map(([rule]) => rule),
  );
/** The rules whose presence in a proof the teaching objective prices. */
export const PRICED_TOOL_RULES: ReadonlySet<RuleId> = rulesOf((spec) => spec.priced);
/** The rules the search holds back until the structural alternatives of a goal have stalled. */
export const DEFERRED_TOOL_RULES: ReadonlySet<RuleId> = rulesOf((spec) => spec.deferred);

/** Whether a textbook route that names `routeTools` may use `tool`. */
export const routeAllows = (routeTools: readonly string[], tool: GeneralToolClass): boolean =>
  GENERAL_TOOL_CLASSES[tool].routeTools.some((name) => routeTools.includes(name));
