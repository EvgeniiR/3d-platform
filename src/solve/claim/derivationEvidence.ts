/**
 * The generic part of the independent displayed-derivation contract (D-091, D-100). It reads only the checked
 * proof and the final printed stages, never an emitter's own account of what it printed:
 *
 * - structure: stages are unique and non-empty, depend only on earlier stages, every theorem of the proof has
 *   exactly one owning stage, and a result is displayed after (and downstream of) the stages that produce
 *   what it consumes;
 * - consumed quantities: each derived scalar conclusion the argument uses is stated, with the objects it is about
 *   and an exactly equal value, in the stage that proves it, or is a plain reading stated where the argument next
 *   uses it;
 * - operands: the quantities a computation is computed from are displayed in its chain of stages;
 * - arithmetic: every printed chain of equal terms that the reader fully understands is true, and the named
 *   lengths it uses are quantities its stage's theorems consume or produce, so a right-valued wrong object, an
 *   altered relation or a foreign prior result is caught;
 * - witnesses: a perpendicular or a projection is drawn by its own stage.
 *
 * Original givens, constructed definitions and the finite incidence/position guards are outside the textual
 * requirement. Qualitative chains are not validated here; `qualitative` in the record keeps that gap visible.
 * A family's own theorem obligations enter as extensions that see the same view. Structural violations throw;
 * content gaps (`DerivationGap`) are collected: they mark a formatted argument that omits part of itself.
 */
import { scalarValue } from './arithmeticWork';
import { stableKey } from './identity';
import { isScalarReading } from './compoundWork';
import { escapeName, radToTex, rootValue } from '../../math/format';
import { vEq } from '../../math/vec3';
import { RAD_ONE, radDiv, radEq, radIsZero, radNeg, radSqrt, radSub, type Rad } from '../../math/rad';
import { isNumericTerm, readTexQuantity, type NamedQuantity } from './texArithmetic';
import type { Application, Claim, ProofSnapshot, RenderedProof, ReplayedProof } from './types';
import { consumedSlots } from './replay';

/**
 * A computed quantity, an operand or a witness the displayed argument omits. Unlike a missing stage or name this is
 * a defect of completeness, not of structure: a competition prefers any rival without it and publishes a rival
 * with it only when no complete one exists.
 */
class DerivationGap extends Error {}

/** Rules whose conclusions are the statement itself or a definition: nothing to derive. */
export const stated = (rule: string) => rule === 'source.admit' || rule.startsWith('definition.') || rule.startsWith('construction.');

/** Squared quantities are shown as their root: the claim stores 25, the reader sees 5. */
const SQUARED = new Set([
  'length-sq',
  'triangle-area-sq',
  'polygon-area-sq',
  'section-area-sq',
  'tetra-volume-sq',
  'solid-volume-sq',
  'polyhedron-volume-sq',
  'distance-sq',
  'distance-to-line-sq',
  'distance-between-lines-sq',
  'length-ratio-sq',
]);
/** An angle whose cosine is a standard one is written in degrees. */
function angleDegrees(claim: Extract<Claim, { kind: 'angle' }>): readonly number[] {
  const cos2 = radToTex(claim.value.cosSquared);
  const base = { '0': [90], '\\dfrac{1}{4}': [60, 120], '\\dfrac{1}{2}': [45, 135], '\\dfrac{3}{4}': [30, 150], '1': [0, 180] }[cos2] ?? [];
  const sign = claim.value.cosSign;
  return base.filter((degrees) => (degrees === 90 ? sign === 0 : degrees < 90 ? sign > 0 : sign < 0));
}
/** The exact numbers an argument may write for a scalar conclusion. */
function valueReadings(claim: Claim): readonly Rad[] {
  const value = scalarValue(claim);
  if (!value) return [];
  const readings: Rad[] = [value];
  const add = (x: Rad | null) => x && readings.push(x);
  if (SQUARED.has(claim.kind)) {
    add(radSqrt(value));
    add(rootValue(value).exact);
  }
  if (claim.kind === 'division') {
    add(radSub(RAD_ONE, value));
    add(radNeg(value));
    add(radSub(value, RAD_ONE));
  }
  if (claim.kind === 'directed-scale' || claim.kind === 'parallel-triangles') {
    add(radNeg(value));
    add(radDiv(RAD_ONE, value));
    add(radDiv(RAD_ONE, radNeg(value)));
  }
  if (claim.kind === 'angle') {
    // The cosine and the sine, with the sign the angle carries, are how a law of cosines or a right triangle writes it.
    const cosine = radSqrt(value);
    if (cosine) add(claim.value.cosSign < 0 ? radNeg(cosine) : cosine);
    add(radSqrt(radSub(RAD_ONE, value)));
    // A right triangle writes the same angle by its tangent and cotangent (`\operatorname{tg}\varphi=\dfrac54`, `\operatorname{arctg}`).
    const squaredTangent = radIsZero(value) ? null : radDiv(radSub(RAD_ONE, value), value);
    const tangent = squaredTangent && radSqrt(squaredTangent);
    if (tangent) {
      const signed = claim.value.cosSign < 0 ? radNeg(tangent) : tangent;
      add(signed);
      add(radIsZero(signed) ? null : radDiv(RAD_ONE, signed));
    }
  }
  return readings;
}
/** What the reader sees for a scalar conclusion: every exact way the argument may write its value. */
function valueForms(claim: Claim): readonly string[] {
  const value = scalarValue(claim);
  if (!value) return [];
  const forms = new Set<string>(valueReadings(claim).map(radToTex));
  if (SQUARED.has(claim.kind)) forms.add(rootValue(value).tex);
  if (claim.kind === 'angle') for (const degrees of angleDegrees(claim)) forms.add(`${degrees}^\\circ`);
  return [...forms];
}
/** A displayed number token: `4` is not part of `14`, `1.5` or `\\dfrac{4}{7}` read as a bare `4`. */
const tokens = (form: string) =>
  new RegExp(`(?<![0-9.{^_\\\\])${form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9}]|\\.[0-9]|\\\\sqrt|\\\\dfrac)`);
export const shown = (lines: readonly string[], forms: readonly string[]) =>
  lines.some((line) => forms.some((form) => tokens(form).test(line)));

/** The points a qualitative conclusion is about, which its stage must draw; a drawn plane cue shows its outline. */
function ownPoints(claim: Claim): readonly string[] {
  switch (claim.kind) {
    case 'in-plane':
    case 'not-in-plane':
      return [claim.point];
    case 'on-line':
      return [claim.point, ...claim.line];
    case 'line-in-plane':
    case 'direction-in-plane':
    case 'line-perp-plane':
      return [...claim.line];
    case 'parallel-directions':
    case 'orthogonal-directions':
    case 'not-parallel-directions':
    case 'equal-directed-segments':
      return [...claim.first, ...claim.second];
    case 'noncollinear':
      return [...claim.triangle];
    default:
      return [];
  }
}

/** Ratios may be passed over inside a visible argument; only quantities that feed a displayed number must be shown. */
const RATIO = new Set(['division', 'directed-scale', 'parallel-triangles']);
/** Where a perpendicular or a projection is the explanation, the reader sees it drawn. */
const WITNESSED = /^(perpendicular|projection)\./;

/** The points whose displayed names a statement of the claim must carry, when the claim is written by its objects. */
type ObjectLabel =
  | { readonly kind: 'segment'; readonly ends: readonly [string, string] }
  | { readonly kind: 'points'; readonly points: readonly string[]; readonly symbols?: readonly string[] };

/** The letter that stands for the quantity the whole argument asks for. */
const ROOT_SYMBOLS: Readonly<Record<string, readonly string[]>> = {
  'triangle-area-sq': ['S'],
  'polygon-area-sq': ['S'],
  'section-area-sq': ['S'],
  'tetra-volume-sq': ['V'],
  'solid-volume-sq': ['V'],
  'polyhedron-volume-sq': ['V'],
  'distance-sq': ['d'],
  'distance-to-line-sq': ['d'],
  'distance-between-lines-sq': ['d'],
};
/** A section argument writes every area it computes as the area `S` of the section being solved. */
const SECTION_AREA_SYMBOLS = ['S', 'S_{\\Sigma}'];
const SYMBOL = /^[A-Za-z](?:_(?:\{(.*)\}|([0-9A-Za-z-])))?$/;
const DISTANCES = new Set(['distance-sq', 'distance-to-line-sq', 'distance-between-lines-sq']);
const AREAS = new Set(['triangle-area-sq', 'polygon-area-sq', 'section-area-sq']);

function objectLabel(claim: Claim, context: { root?: boolean; section?: boolean } = {}): ObjectLabel | null {
  const label = pointLabel(claim);
  const symbols =
    (context.root ? ROOT_SYMBOLS[claim.kind] : undefined) ?? (context.section && AREAS.has(claim.kind) ? SECTION_AREA_SYMBOLS : undefined);
  return label?.kind === 'points' && symbols ? { ...label, symbols } : label;
}
function pointLabel(claim: Claim): ObjectLabel | null {
  switch (claim.kind) {
    case 'length-sq':
      return { kind: 'segment', ends: claim.segment };
    case 'triangle-area-sq':
      return { kind: 'points', points: claim.triangle };
    case 'tetra-volume-sq':
      return { kind: 'points', points: claim.tetra };
    case 'polygon-area-sq':
    case 'section-area-sq':
      return { kind: 'points', points: claim.cycle };
    case 'distance-to-line-sq':
      // The foot of a perpendicular is not a claim object, so a distance is written by its point (`d_{O}`, `OH_{1}`).
      return { kind: 'points', points: [claim.point] };
    case 'distance-between-lines-sq':
      return { kind: 'points', points: [...claim.first, ...claim.second] };
    case 'length-ratio-sq':
      return { kind: 'points', points: [...claim.numerator, ...claim.denominator] };
    case 'distance-sq':
      return { kind: 'points', points: [claim.point] };
    default:
      return null;
  }
}

/** A coverage record with denominators, so a verdict is never read without what it examined. */
export interface DerivationCoverage {
  readonly applications: number;
  /** Original givens, definitions and constructions: outside the textual requirement. */
  readonly stated: number;
  readonly checked: number;
  readonly conclusions: { readonly consumed: number; readonly stated: number };
  readonly equations: { readonly chains: number; readonly verified: number; readonly unread: number };
  readonly witnesses: { readonly required: number; readonly drawn: number };
  /** Applications that conclude no scalar quantity and are not validated here (incidence, parallelism, perpendicularity). */
  readonly qualitative: { readonly applications: number; readonly rules: readonly string[] };
}

export interface DerivationView {
  readonly proof: ReplayedProof;
  readonly rendered: RenderedProof;
  readonly snapshot?: ProofSnapshot;
  readonly archive: ReadonlyMap<string, Application>;
  readonly steps: ReadonlyMap<string, RenderedProof['steps'][number]>;
  /** The unique stage that proves the application. */
  owner(app: Application): RenderedProof['steps'][number];
  /** Rows of a stage and of every stage it depends on. */
  chain(stageId: string): readonly string[];
  /** The displayed (TeX) name of a point. */
  name(point: string): string;
  /** Applications the stage proves. */
  stageApps(stageId: string): readonly Application[];
  /** Report a content gap. */
  gap(message: string): void;
}
/** A family's own theorem obligations, run over the same view after the generic checks. */
export interface DerivationExtension {
  readonly id: string;
  check(view: DerivationView): void;
}

export interface DerivationInput {
  readonly proof: ReplayedProof;
  /** The final printed stages (after restatement removal and renaming), with the names and the stage-to-theorem map. */
  readonly rendered: RenderedProof;
  readonly snapshot?: ProofSnapshot;
  readonly extensions?: readonly DerivationExtension[];
}
export interface DerivationAudit {
  readonly gaps: readonly string[];
  readonly coverage: DerivationCoverage;
}

/** Point names in a printed term, longest known name first; letters that are no known name are skipped. */
function pointNames(term: string, known: readonly string[]): { readonly names: string[]; readonly rest: string } {
  const names: string[] = [];
  let rest = '';
  for (let at = 0; at < term.length;) {
    const hit = known.find((name) => {
      if (!term.startsWith(name, at)) return false;
      const next = term[at + name.length];
      // `A` is not the head of `A_{1}` or `A'` when only `A` is known.
      return !(next === '_' || next === "'") || name.includes('_');
    });
    if (hit) {
      names.push(hit);
      at += hit.length;
    } else rest += term[at++];
  }
  return { names, rest };
}
const segmentKey = (claim: Extract<Claim, { kind: 'length-sq' }>) => [...claim.segment].sort().join();
const stripPower = (term: string) => term.replace(/\^\{?2\}?$/, '').trim();

/** The chain an `aligned` block wraps over its rows: `L&=a\\&=b` (a further equality), `L&=a\\&\quad-b` or `L={}&a\\&+b` (the
 * same expression continued after an operator), or null when the layout is anything else. A row that starts with an operator or
 * an equality continues the one above it exactly as typeset; a row that starts with an operand has no such reading, and the
 * layouts with several columns or nested environments stay opaque, since dropping their boundaries could invent an equality.
 */
function unwrapAligned(line: string): string | null {
  const aligned = /^\\begin\{aligned\}([\s\S]*)\\end\{aligned\}$/.exec(line.trim());
  if (!aligned || /\\(?:begin|end)\b/.test(aligned[1])) return null;
  const rows = aligned[1].split('\\\\');
  const first = /^\s*([^&=]+?)(=\{\})?\s*&([^&]+)$/.exec(rows[0]);
  if (!first) return null;
  const head = first[2] ? '=' + first[3].trim() : first[3].trim();
  if (!first[2] && !head.startsWith('=')) return null;
  let chain = first[1].trim() + head;
  for (const row of rows.slice(1)) {
    const next = /^\s*&([^&]+)$/.exec(row);
    const text = next?.[1].replace(/^\s*(?:\{\}|\\q?quad)?\s*/, '');
    if (text === undefined || !/^(?:=|[+\-:]|\\cdot\b|\\times\b)/.test(text)) return null;
    chain += text.trim();
  }
  return chain;
}

/** The statements of one printed line: an aligned chain is one statement, other lines hold several separated by `\quad`. */
export function printedClauses(line: string): readonly string[] {
  const chain = unwrapAligned(line);
  return chain === null ? line.split(/,?\\q?quad\s*/) : [chain];
}

export function auditDerivation(input: DerivationInput): DerivationAudit {
  const { proof, rendered, snapshot } = input;
  const gaps: string[] = [];
  const gap = (message: string) => {
    if (!gaps.includes(message)) gaps.push(message);
  };
  const steps = new Map(rendered.steps.map((step) => [step.id, step]));
  const archive = new Map(proof.applications.map((app) => [app.id, app]));

  // Structure of the printed stages.
  const index = new Map<string, number>();
  for (const step of rendered.steps) {
    if (index.has(step.id) || !step.lines.length || step.lines.some((line) => !line.trim()))
      throw Error('Empty or duplicate displayed stage');
    if ((step.dependsOn ?? []).some((id) => !index.has(id))) throw Error('Displayed dependency is absent or follows its use');
    index.set(step.id, index.size);
  }
  for (const [stage, ids] of Object.entries(rendered.diagnostics)) {
    if (!steps.has(stage) && ids.length) throw Error('Missing theorem stage: theorem map names an absent stage');
    if (ids.some((id) => !archive.has(id))) throw Error('Theorem map names an application the proof does not contain');
  }

  const owner = (app: Application) => {
    const owners = Object.entries(rendered.diagnostics).filter(([, ids]) => ids.includes(app.id));
    if (owners.length !== 1) throw Error(`Missing unique theorem owner: ${app.rule}`);
    const stage = steps.get(owners[0][0]);
    if (!stage) throw Error(`Missing theorem stage: ${app.rule}`);
    return stage;
  };
  const reach = new Map<string, ReadonlySet<string>>();
  const ancestors = (id: string): ReadonlySet<string> => {
    const known = reach.get(id);
    if (known) return known;
    const found = new Set<string>([id]);
    reach.set(id, found);
    for (const parent of steps.get(id)?.dependsOn ?? []) for (const up of ancestors(parent)) found.add(up);
    return found;
  };
  const chains = new Map<string, readonly string[]>();
  const chain = (id: string): readonly string[] => {
    const known = chains.get(id);
    if (known) return known;
    const lines = [...ancestors(id)].flatMap((stage) => steps.get(stage)!.lines);
    chains.set(id, lines);
    return lines;
  };
  const consumers = new Map<string, Application[]>();
  for (const app of proof.applications)
    for (const premise of app.premises)
      consumers.set(`${premise.app}:${premise.output}`, [...(consumers.get(`${premise.app}:${premise.output}`) ?? []), app]);
  const name = (point: string) => {
    const shownName = rendered.names[point];
    if (!shownName) throw Error('Missing displayed name');
    return escapeName(shownName);
  };
  const stageApps = (id: string) => (rendered.diagnostics[id] ?? []).map((appId) => archive.get(appId)!).filter(Boolean);
  const view: DerivationView = { proof, rendered, snapshot, archive, steps, owner, chain, name, stageApps, gap };

  // Dependency order: what an application consumes is proved in its own stage or in a stage it depends on.
  for (const app of proof.applications) {
    if (stated(app.rule)) continue;
    const stage = owner(app);
    for (const premise of app.premises) {
      const producer = archive.get(premise.app)!;
      if (stated(producer.rule)) continue;
      const produced = owner(producer);
      if (!ancestors(stage.id).has(produced.id))
        throw Error(`Displayed dependency order: ${app.rule} does not follow the stage that proves ${producer.rule}`);
    }
  }

  const known = [...new Set(Object.values(rendered.names).map(escapeName))].sort((a, b) => b.length - a.length);
  const lengths = proof.applications
    .flatMap((app) => app.outputs)
    .filter((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
  const quantityOf = (text: string): { readonly claim: Extract<Claim, { kind: 'length-sq' }>; readonly quantity: NamedQuantity } | null => {
    const { names, rest } = pointNames(text, known);
    if (names.length !== 2 || rest.trim()) return null;
    const matches = lengths.filter((claim) => {
      const ends = claim.segment.map((point) => (rendered.names[point] ? escapeName(rendered.names[point]) : ''));
      return (ends[0] === names[0] && ends[1] === names[1]) || (ends[0] === names[1] && ends[1] === names[0]);
    });
    if (!matches.length || matches.some((claim) => !radEq(claim.value, matches[0].value))) return null;
    return { claim: matches[0], quantity: { squared: matches[0].value } };
  };

  /** `\dfrac{DM}{D_{1}L}`: the ratio of two named segments, which a row states without computing from either length. */
  const namedQuotient = (term: string): boolean => {
    const sides = /^\\[dt]?frac\{((?:[^{}]|\{[^{}]*\})*)\}\{((?:[^{}]|\{[^{}]*\})*)\}$/.exec(term);
    return (
      !!sides &&
      sides.slice(1).every((side) => {
        const { names, rest } = pointNames(side, known);
        return names.length === 2 && !rest.trim();
      })
    );
  };
  const namedRatio = (term: string): boolean => {
    const sides = term.split(':');
    return (
      sides.length === 2 &&
      sides.every((side) => {
        const { names, rest } = pointNames(side, known);
        return names.length === 2 && !rest.trim();
      })
    );
  };

  const rootApp = archive.get(proof.root.app);
  const rootKind = rootApp?.outputs[proof.root.output]?.kind;
  const sectionProof = rootKind === 'section-area-sq' || rootKind === 'section-kind';
  /** Whether a printed term is the written name of the labelled object. */
  const writes = (label: ObjectLabel, labelNames: readonly string[], term: string): boolean => {
    const bare = stripPower(term);
    if (label.kind === 'points' && label.symbols?.includes(bare)) return true;
    const { names, rest } = pointNames(bare, known);
    if (label.kind === 'segment')
      return !rest.replace(/[\s{}\\]|overline/g, '') && names.length === 2 && labelNames.every((n) => names.includes(n));
    // A long polygon is written by its first and last vertex: `AB\ldots H`.
    const needed = /\\l?dots/.test(bare) ? [labelNames[0], labelNames[labelNames.length - 1]] : labelNames;
    return needed.every((n) => names.includes(n));
  };

  /** A letter with a subscript that is not a sequence of points: a name the argument gives a quantity, not a written object. */
  const localSymbol = (term: string): boolean => {
    const found = SYMBOL.exec(stripPower(term));
    if (!found || known.includes(stripPower(term))) return false;
    const subscript = found[1] ?? found[2];
    if (subscript === undefined) return false;
    const { names, rest } = pointNames(subscript, known);
    return !names.length || !!rest.trim();
  };

  /** A short symbol the argument itself equates with the written object (`V=V_{ACB_{1}D_{1}}`) names that object from then on. */
  const withAliases = (label: ObjectLabel | null, text: readonly string[]): ObjectLabel | null => {
    if (label?.kind !== 'points') return label;
    const names = label.points.map(name);
    const symbols = text.flatMap((line) =>
      line.split(/,?\\q?quad\s*/).flatMap((clause) => {
        const terms = clause.split('=').map((term) => term.trim());
        if (terms.length < 2 || !terms.some((term) => writes(label, names, term))) return [];
        return terms.filter((term) => /^[A-Za-z](?:_\{?[0-9A-Za-z]+\}?)?$/.test(term) && !known.includes(term));
      }),
    );
    return symbols.length ? { ...label, symbols: [...(label.symbols ?? []), ...symbols] } : label;
  };

  /** The rows printed up to a stage, in display order: where an argument may have named a quantity before computing it. */
  const earlier = (stageId: string): readonly string[] =>
    rendered.steps.slice(0, rendered.steps.findIndex((step) => step.id === stageId) + 1).flatMap((step) => step.lines);
  /** Whether the argument calls this quantity by the letter of the one asked for: a distance in a proof of a distance is `d`. */
  const askedDistance = DISTANCES.has(rootKind ?? '');
  const asked = (claim: Claim, isRoot: boolean) => isRoot || (askedDistance && DISTANCES.has(claim.kind));

  const consumed = consumedSlots(proof);
  const coverage = {
    applications: proof.applications.length,
    stated: 0,
    checked: 0,
    conclusions: { consumed: 0, stated: 0 },
    equations: { chains: 0, verified: 0, unread: 0 },
    witnesses: { required: 0, drawn: 0 },
    qualitative: { applications: 0, rules: new Set<string>() },
  };

  for (const app of proof.applications) {
    const slots = [...(consumed.get(app.id) ?? [])];
    const outputs = slots.map((slot) => app.outputs[slot]);
    const numeric = outputs.filter((claim) => scalarValue(claim) !== undefined && !RATIO.has(claim.kind));
    if (stated(app.rule)) {
      coverage.stated++;
      continue;
    }
    coverage.checked++;
    if (!app.outputs.some((claim) => scalarValue(claim) !== undefined)) {
      coverage.qualitative.applications++;
      coverage.qualitative.rules.add(app.rule);
    }
    const stage = owner(app);
    const lines = chain(stage.id);
    // (S) A computed quantity is stated in its derivation, with its objects, as an equation. Only a plain
    // reading of an already established scalar may be stated where the argument next uses it.
    for (const claim of numeric) {
      coverage.conclusions.consumed++;
      const slot = app.outputs.indexOf(claim);
      const readings = valueReadings(claim);
      const forms = valueForms(claim);
      // Equal computations of one theorem inside one stage are printed once, by one of them: the group is stated when one
      // member is stated with its own objects and the common value.
      const members = [
        claim,
        ...stageApps(stage.id).flatMap((other) =>
          other === app || other.rule !== app.rule
            ? []
            : other.outputs.filter(
                (output) => output.kind === claim.kind && stableKey(scalarValue(output)) === stableKey(scalarValue(claim)),
              ),
        ),
      ];
      const isRoot = proof.root.app === app.id && proof.root.output === slot;
      const label = objectLabel(claim, { root: asked(claim, isRoot), section: sectionProof });
      const labelNames = label ? (label.kind === 'segment' ? label.ends : label.points).map(name) : [];
      const valued = (term: string) => {
        const read = isNumericTerm(term) ? readTexQuantity(term) : null;
        if (read) return readings.some((reading) => radEq(reading, read.value));
        // Degrees and approximations are not arithmetic this reader evaluates: their exact spelling is compared.
        return forms.some((form) => tokens(form).test(term));
      };
      const stateIn = (text: readonly string[]) =>
        members.some((member) => {
          const memberLabel = withAliases(
            objectLabel(member, { root: asked(member, member === claim && isRoot), section: sectionProof }),
            earlier(stage.id),
          );
          const points = memberLabel ? (memberLabel.kind === 'segment' ? memberLabel.ends : memberLabel.points) : [];
          // A sibling printed through its equal twin may have no displayed name of its own: it then states nothing.
          if (member !== claim && points.some((point) => !rendered.names[point])) return false;
          const names = points.map(name);
          // A conclusion with no objects to write (an angle) still needs something named on the left: `1=1` states nothing.
          const labelled = (terms: readonly string[]) =>
            memberLabel
              ? terms.some((term) => writes(memberLabel, names, term)) ||
                // A local name the argument gives the quantity (`S_{0}`, `S_{1}`, `S_{\\mathrm{pr}}`) carries no point to check.
                terms.some(localSymbol)
              : terms.some((term) => !readTexQuantity(term));
          return text.some((line) =>
            // A line may carry several statements (`V\in AC,\quad AV=VC=2`); a label is a term of one equation.
            printedClauses(line).some((clause) => {
              const terms = clause.split('=').map((term) => term.trim());
              return terms.length > 1 && labelled(terms.slice(0, -1)) && terms.slice(1).some(valued);
            }),
          );
        });
      const downstream = (consumers.get(`${app.id}:${slot}`) ?? []).flatMap((user) => chain(owner(user).id));
      const reading = isScalarReading(app) || app.rule === 'angle.parallelogram-supplement';
      if (stateIn(stage.lines) || (reading && (stateIn(lines) || shown(downstream, forms)))) coverage.conclusions.stated++;
      else
        gap(
          `Conclusion is not stated in its derivation: ${app.rule}:${claim.kind}${label?.kind === 'segment' ? ':' + labelNames.join('') : ''}`,
        );
    }
    // (O) A computation shows the quantities it is computed from.
    if (numeric.length)
      for (const premise of app.premises) {
        const producer = archive.get(premise.app)!;
        const used = producer.outputs[premise.output];
        // A ratio fixed by the statement or a construction (a midpoint) is a given or a definition; its effect is in the printed arithmetic.
        if (RATIO.has(used.kind) && stated(producer.rule)) continue;
        const operand = valueForms(used);
        if (operand.length && !operand.some((form) => numeric.some((claim) => valueForms(claim).includes(form))) && !shown(lines, operand))
          gap(`Operand is not displayed: ${app.rule}<-${used.kind}`);
      }
    // (W) A perpendicular or projection is also seen in the drawing of its stage by its own point, segment, polygon or
    // angle cue: the cue of the whole body shows no witness.
    if (WITNESSED.test(app.rule))
      for (const claim of outputs)
        for (const point of ownPoints(claim)) {
          coverage.witnesses.required++;
          const at = proof.points[point];
          const drawn = stage.cues.some((cue) => {
            if (cue.kind === 'point') return vEq(at, cue.at);
            if (cue.kind === 'segment' || cue.kind === 'vector') return vEq(at, cue.from) || vEq(at, cue.to);
            if (cue.kind === 'polygon') return cue.points.some((p) => vEq(at, p));
            if (cue.kind === 'plane') return cue.outline?.some((p) => vEq(at, p)) ?? false;
            if (cue.kind === 'angle') return [cue.at, cue.toward1, cue.toward2].some((p) => vEq(at, p));
            return false;
          });
          if (drawn) coverage.witnesses.drawn++;
          else gap(`Missing finite displayed witness: ${app.rule}:${point}`);
        }
  }

  // (A) Every printed chain of equal terms that is fully understood is true, over quantities its stage consumes.
  for (const stage of rendered.steps) {
    const allowed: Claim[] = [];
    for (const app of stageApps(stage.id)) {
      allowed.push(...app.outputs);
      for (const premise of app.premises) allowed.push(archive.get(premise.app)!.outputs[premise.output]);
    }
    if (!allowed.length) continue;
    const allowedLengths = new Set(allowed.flatMap((claim) => (claim.kind === 'length-sq' ? [segmentKey(claim)] : [])));
    for (const line of stage.lines)
      for (const clause of printedClauses(line)) {
        const terms = clause.split('=').map((term) => term.trim());
        if (terms.length < 2) continue;
        coverage.equations.chains++;
        const foreign: string[] = [];
        const values: Rad[] = [];
        let unread = false;
        for (const term of terms) {
          const read = readTexQuantity(term, (text) => {
            const found = quantityOf(text);
            if (found && !allowedLengths.has(segmentKey(found.claim))) foreign.push(text);
            return found?.quantity ?? null;
          });
          if (read) values.push(read.value);
          else unread = true;
        }
        // A computation names only quantities its theorems consume; a bare relation among named lengths (`AO=OC`) is a statement.
        // A ratio of named lengths (`AO:OH=2:1`, `\dfrac{DM}{D_{1}L}=\dfrac34`) states a division, not a computation from consumed quantities.
        const ratio = terms.some((term) => namedRatio(term) || namedQuotient(term));
        const computation = !unread && terms.some(isNumericTerm) && !ratio;
        if (foreign.length && computation) gap(`Displayed relation uses a quantity its theorems do not consume: ${foreign[0]}`);
        else if (values.length < 2) coverage.equations.unread++;
        else if (values.some((value) => !radEq(value, values[0]))) gap(`Displayed equation is false: ${clause.trim()}`);
        else if (unread) coverage.equations.unread++;
        else coverage.equations.verified++;
      }
  }

  for (const extension of input.extensions ?? []) extension.check(view);
  return {
    gaps,
    coverage: {
      ...coverage,
      qualitative: { applications: coverage.qualitative.applications, rules: [...coverage.qualitative.rules].sort() },
    },
  };
}

/** Throws the first structural violation or content gap: the form tests and assertions use. */
export function assertDerivationEvidence(input: DerivationInput): void {
  const audit = auditDerivation(input);
  if (audit.gaps.length) throw new DerivationGap(audit.gaps[0]);
}
