import type { Rad } from '../math/rad';
import type { V3 } from '../math/vec3';
import type { ViewportFlags } from '../scene/view';
import type { NewBody } from './types';

/** A canonical native vertex name resolved to the teacher's current displayed name. */
export type NativeName = (nativeName: string) => string;

export type ChoiceParamDef = {
  key: string;
  label: string;
  /** Mathematical notation preserves teacher-authored name case in sentences. */
  labelKind?: 'notation';
  /** Semantic presentation metadata; does not change the stable key or stored choice. */
  labelFor?: (name: NativeName) => string;
  kind: 'choice';
  /** Conditions over stable choice codes; all conditions must match. */
  when?: Record<string, readonly string[]>;
  /** Where the editor presents a choice; never stored in the document. */
  role?: 'givens' | 'coordinates';
  default: string;
  options: {
    value: string;
    label: string;
    when?: Record<string, readonly string[]>;
    stated?: string;
    labelFor?: (name: NativeName) => string;
    statedFor?: (name: NativeName) => string;
  }[];
  /**
   * A choice that is itself a given of the figure, stated in a generated statement:
   * 'equals' → «∠BAD = 60°», 'phrase' → “vertex A₁ is projected to the midpoint of AB” (`statedClause`).
   * Absent for a choice that only shapes the drawing (side count, coordinate origin).
   */
  given?: 'equals' | 'phrase';
  /**
   * 'labelled': the options are bare values (a side count) that mean nothing without the field's
   * name, so the figure's summary says «сторон в основании 4» and not a lone «4». The options of
   * every other choice read as words of their own («в центре основания»).
   */
  summary?: 'labelled';
};

export type ParamDef =
  | {
      key: string;
      label: string;
      labelKind?: 'notation';
      labelFor?: (name: NativeName) => string;
      kind: 'expr';
      /** Power of length for a numeric given; omitted means a length. */
      dimensionPower?: 1 | 2 | 3;
      default: string;
      hint?: string;
      when?: Record<string, readonly string[]>;
    }
  | ChoiceParamDef;

/** The label of a stored choice; the stored value itself only for an unknown option. */
export function choiceLabel(param: ChoiceParamDef, value: string): string {
  return param.options.find((option) => option.value === value)?.label ?? value;
}

/** Parameters a statement states, in declared order, for the selected data. */
export function statedParams(template: TemplateDef, values: Record<string, string> = {}): ParamDef[] {
  return activeParams(template, values).filter((param) => param.kind === 'expr' || param.given !== undefined);
}

/** Lowercases the first letter only when the label opens with a Russian word (“Height” → «высота»; «AB» stays). */
export function lowerFirstWord(label: string): string {
  return /^(?:[А-ЯЁ][а-яё]|[A-Z][a-z])/.test(label) ? label[0].toLowerCase() + label.slice(1) : label;
}

/** Sentence case applies to product nouns, never to names inside mathematical notation. */
export function parameterSentenceLabel(parameter: Pick<ParamDef, 'label' | 'labelKind'>): string {
  return parameter.labelKind === 'notation' ? parameter.label : lowerFirstWord(parameter.label);
}

/**
 * «AB = », «∠BAD = », “edge length = ”, “vertex A₁ is projected to ” — the words before
 * the value. The label stands in the middle of a sentence, so a label that is a common
 * noun loses its capital and a point-name label keeps its letters.
 */
export function statedPrefix(param: ParamDef): string {
  // A phrase is stated whole by `statedClause`, so there are no words to put before it.
  if (param.kind === 'choice' && param.given === 'phrase') return '';
  return `${parameterSentenceLabel(param)} = `;
}

/**
 * The whole sentence part a `given: 'phrase'` choice states: «вершина A₁ проектируется в
 * середину AB», and for an option that has its own wording (`stated`) that wording instead,
 * because some options read better as another sentence than as the label's accusative
 * («боковое ребро AA₁ перпендикулярно плоскости основания» over «…проектируется в вершину A»).
 */
export function statedClause(param: ChoiceParamDef, value: string): string {
  const option = param.options.find((candidate) => candidate.value === value);
  return option?.stated ?? `${parameterSentenceLabel(param)} ${choiceLabel(param, value)}`;
}

/**
 * What a `{given:key}` reference of a statement stands for: the whole clause of a phrase choice,
 * and for any other choice the prefix and the label the parameter is stated with elsewhere —
 * «∠BAC = 90°». The task-book card and the opened statement both ask here; one of them used to
 * drop the angle's name and the other its equals sign.
 */
export function statedGiven(param: ChoiceParamDef, value: string): string {
  return param.given === 'phrase' ? statedClause(param, value) : `${statedPrefix(param)}${choiceLabel(param, value)}`;
}

/**
 * A point a template supplies. Vertices go into the convex hull and become the
 * polyhedron; auxiliary ones do not — the centre of a cylinder's base is not a vertex
 * of anything, and letting it into the hull would invent a figure that is not there.
 */
export interface BuiltPoint {
  name: string;
  position: V3;
  role: 'vertex' | 'aux';
}

/**
 * A template supplies points and, for a round solid, the body standing on them. Which
 * vertices share a face, and which pairs are edges, is still worked out from the
 * coordinates by the convex hull — the same way as for a figure typed in by hand.
 *
 * Bodies here refer to their points by name; names become identifiers when the scene is
 * built, and `sceneFromTemplate` rewrites the references then.
 */
export interface BuiltFigure {
  points: BuiltPoint[];
  bodies?: NewBody[];
}

export function vertices(names: readonly string[], positions: readonly V3[]): BuiltPoint[] {
  return positions.map((position, index) => ({ name: names[index], position, role: 'vertex' as const }));
}

export interface BuildContext {
  /** Display name for an exact native vertex slot; mathematical construction uses canonical slots. */
  name: NativeName;
  /** The value of a numeric parameter. */
  value(key: string): Rad;
  /** The chosen option of a switch parameter. */
  choice(key: string): string;
}

export interface TemplateDef {
  id: string;
  title: string;
  /** The picker's group heading (interface text, never stored). */
  group: string;
  note: string;
  /** A description assembled from semantic native vertex references at display time. */
  noteFor?: (name: NativeName) => string;
  params: ParamDef[];
  /**
   * The template builds no polyhedron and no round body: the scene starts as a bare frame and the
   * teacher's points are all there is. Data for the editor and the summary; no capability branches
   * on it (D-102 — the coordinate frame is not a scene type).
   */
  figureless?: true;
  /** View switches merged into the presentation when the template is chosen (preparation, never history). */
  openingFlags?: Partial<ViewportFlags>;
  /** What the overview offers before anything else; the card is drawn for the step, never stored. */
  firstStep?: 'coordinate-point';
  /** Canonical length keys that may be recovered from one positive volume. */
  volumeUnknowns?: readonly string[];
  /** Canonical lengths derived from the selected givens, for exact reasoning. */
  resolveDimensions?(ctx: BuildContext): Record<string, Rad>;
  /** Exact value for a newly opened input, derived from the current committed figure. */
  deriveInput?(key: string, ctx: BuildContext): Rad | null;
  /** A supported named or angular given that exactly describes the current figure. */
  deriveChoice?(key: string, ctx: BuildContext): string | null;
  build(ctx: BuildContext): BuiltFigure;
}

function matchesChoices(
  template: TemplateDef,
  values: Record<string, string>,
  conditions: Record<string, readonly string[]> | undefined,
): boolean {
  return (
    !conditions ||
    Object.entries(conditions).every(([key, options]) => {
      const selected = values[key] ?? template.params.find((candidate) => candidate.key === key)?.default ?? '';
      return options.includes(selected);
    })
  );
}

export function activeChoiceOptions(
  template: TemplateDef,
  param: ChoiceParamDef,
  values: Record<string, string>,
): ChoiceParamDef['options'] {
  return param.options.filter((option) => matchesChoices(template, values, option.when));
}

/** Selects the fields that define the current figure; hidden fields are not givens. */
export function activeParams(template: TemplateDef, values: Record<string, string> = {}): ParamDef[] {
  const unknown = values.volumeUnknown ?? 'none';
  const inverse = !!template.volumeUnknowns && unknown !== 'none';
  const effective = inverse
    ? {
        ...values,
        ...Object.fromEntries(
          template.params
            .filter((param) => param.kind === 'choice' && param.role === 'givens' && param.key !== 'volumeUnknown')
            .map((param) => [param.key, param.default]),
        ),
      }
    : values;
  return template.params.filter((param) => {
    if (inverse && (param.key === unknown || (param.kind === 'choice' && param.role === 'givens' && param.key !== 'volumeUnknown')))
      return false;
    return matchesChoices(template, effective, param.when);
  });
}

/** Defaults include only the currently selected branch, so inactive fields are never required. */
export function defaultParams(template: TemplateDef, values: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(activeParams(template, values).map((param) => [param.key, values[param.key] ?? param.default]));
}

/** Only active givens are committed; omitted legacy default selectors stay omitted. */
export function storedTemplateParams(template: TemplateDef, values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    activeParams(template, values)
      .filter((param) => !(param.kind === 'choice' && param.role === 'givens' && values[param.key] === undefined))
      .map((param) => [param.key, values[param.key] ?? param.default]),
  );
}
