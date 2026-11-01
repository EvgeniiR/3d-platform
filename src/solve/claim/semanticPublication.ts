/** Localized presentation consumes checked mathematical assertions, never the old formula strings. */
import { appLocale, setAppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { capitalize, displayName, escapeName } from '../../math/format';
import { vEq, type V3 } from '../../math/vec3';
import { schoolGoalTitle, schoolIntroducedClause, schoolIntroducedTitle } from './schoolProofNames';
import { NOTE_BUDGET, type Cue } from '../types';
import { inTaskPlaneOrder } from '../planeNameOrder';
import { planeReference } from './planes';
import { claimPoints } from './truth';
import { semanticPlaneCue } from './planeCue';
import { figureFaces } from './sectionTruth';
import { proofRenderSource, renderProof } from './render';
import { buildGraphRenderPlan } from './renderGraph';
import { checkSemanticExplanation, proposeSemanticExplanation } from './semanticExplanation';
import {
  budgetSemanticNode,
  mainAssertions,
  renderSemanticExplanationNode,
  type SemanticExplanationFragment,
} from './semanticExplanationRender';
import type { SemanticExplanationGap } from './semanticExplanationTypes';
import type { GraphNamingContext } from './renderGraphTypes';
import type { BlockTemplate, Claim, ProofSnapshot, RenderedProof, RenderPlan, ReplayedProof } from './types';
import { STEP_ROW_LIMIT, physicalRows } from './stepRows';

/**
 * The note of a paragraph says what follows and why, as a teacher would: one sentence per theorem, with the reason
 * attached to the fact it proves. Definitions, incidence and the given values are not narrated; where no theorem is
 * left, the note falls back to the definitions the paragraph stands on.
 */
function mathematicalNoteParts(fragment: SemanticExplanationFragment): readonly string[] {
  const covered = new Set(fragment.justifications.flatMap((reason) => reason.goals));
  const sentences = (reasons: SemanticExplanationFragment['justifications'], most: number): string[] => {
    const byBasis = new Map<string, { facts: string[]; quantities: string[] }>();
    for (const reason of reasons) {
      const entry = byBasis.get(reason.basis) ?? { facts: [], quantities: [] };
      for (const fact of reason.facts) if (!entry.facts.includes(fact)) entry.facts.push(fact);
      for (const quantity of reason.quantities) if (!entry.quantities.includes(quantity)) entry.quantities.push(quantity);
      byBasis.set(reason.basis, entry);
    }
    return [...byBasis].flatMap(([basis, { facts, quantities }]) => [
      ...(facts.length ? [tr('Получаем: {{0}} {{1}}.', [facts.slice(0, most).join('; '), basis])] : []),
      ...(quantities.length ? [tr('Найдём {{0}} {{1}}.', [quantities.slice(0, most).join(', '), basis])] : []),
    ]);
  };
  const reasons = fragment.justifications.filter((reason) => !reason.foundational && !reason.bookkeeping);
  // A predicate without a theorem of its own is still a statement of the paragraph.
  const stated = [...new Set(fragment.notes)]
    .filter((note) => !covered.has(note))
    .map((note) => capitalize(/[.!?]$/.test(note) ? note : `${note}.`));
  const wordings = (most: number, withStated: boolean): string[] => {
    const reasoned = sentences(reasons, most),
      said = withStated ? stated : [];
    const definitions =
      reasoned.length || said.length
        ? []
        : sentences(
            fragment.justifications.filter((reason) => reason.goals.length <= 3 && !reason.bookkeeping),
            most,
          );
    return [...fragment.introductions, ...reasoned, ...said, ...definitions];
  };
  // The fullest wording that fits the reading budget; the last one names no goals and always fits. A point the step puts on
  // the board is always introduced: it is the first thing a reader needs, and it is never dropped for room.
  for (const [most, withStated] of [
    [99, true],
    [3, true],
    [2, false],
    [1, false],
  ] as const) {
    const parts = wordings(most, withStated);
    if (parts.length && parts.join(' ').length <= NOTE_BUDGET) return parts;
  }
  // Too many theorems for a sentence each: the paragraph still says which it stands on, without the goals they prove.
  // A definition is not a theorem of the step: «По теореме косинусов и по формуле площади прямоугольного треугольника.»
  const bases = [...new Set(reasons.map((reason) => reason.basis))].filter((basis) => !/^(по определению|by the definition)/.test(basis));
  const said = (count: number) => {
    const names = bases.slice(0, count);
    const sentence = names.length === 1 ? names[0] : tr('{{0}} и {{1}}', [names.slice(0, -1).join(', '), names.at(-1)!]);
    return [...fragment.introductions, `${capitalize(sentence)}.`];
  };
  for (let count = bases.length; count > 0; count--) if (said(count).join(' ').length <= NOTE_BUDGET) return said(count);
  if (bases.length) return said(1);
  if (fragment.introductions.length) return [...fragment.introductions];
  return [tr('Используем данные условия и определения построений.')];
}
const mathematicalNote = (fragment: SemanticExplanationFragment) => mathematicalNoteParts(fragment).join(' ');

/** Claims that restate an incidence, a position or a definition: a step is never titled by one while it proves something else. */
const TRIVIAL_TITLES: ReadonlySet<string> = new Set([
  'in-plane',
  'not-in-plane',
  'on-line',
  'line-in-plane',
  'direction-in-plane',
  'division',
  'convex-polygon',
  'noncollinear',
  'not-parallel-directions',
  'not-orthogonal-directions',
  'unequal-length',
  'length-less',
  'parallel-plane-directions',
]);

/** What one step of the board holds: its formula lines and the rows they wrap into. */
const BOARD_ITEMS = 6;

/** Omitting whole checked statements is a gap; changing or adding a statement is a contradiction. */
function onlyOmittedStatements(actual: string, expected: readonly string[]): boolean {
  let remainder = actual;
  for (const statement of expected)
    if (remainder === statement) remainder = '';
    else if (remainder.startsWith(`${statement} `)) remainder = remainder.slice(statement.length + 1);
  return remainder === '';
}

function fixedNaming(snapshot: ProofSnapshot, proof: ReplayedProof, names: RenderedProof['names']): GraphNamingContext {
  const naming: GraphNamingContext = {
    names,
    point(id) {
      const name = names[id],
        position = proof.points[id];
      if (name === undefined || !position) throw Error('Semantic publication lacks a displayed point');
      return { id, name, position };
    },
    planeRef(id) {
      if (!snapshot.planes[id]) throw Error('Semantic publication lacks a plane definition');
      return planeReference(snapshot.planes[id]);
    },
    plane(id) {
      const record = snapshot.planes[id];
      if (!record || !('triple' in record)) throw Error('Semantic publication requires a plane through points');
      return (record.displayOrder ?? record.triple).map((point) => naming.point(point));
    },
    forApplication() {
      return naming;
    },
  };
  return naming;
}

function retainedCues(cues: readonly Cue[], available: ReadonlySet<string>, names: RenderedProof['names'], proof: ReplayedProof): Cue[] {
  const positions = [...available].map((id) => proof.points[id]).filter((point): point is V3 => !!point);
  const known = (point: V3) => positions.some((value) => vEq(value, point));
  return cues.filter((cue) => {
    switch (cue.kind) {
      case 'point':
        return (
          known(cue.at) && (cue.label === undefined || [...available].some((id) => displayName(names[id]) === displayName(cue.label!)))
        );
      case 'segment':
      case 'vector':
        return known(cue.from) && known(cue.to);
      case 'angle':
        return known(cue.at) && known(cue.toward1) && known(cue.toward2);
      case 'plane':
        return !cue.outline || cue.outline.every(known);
      case 'polygon':
        return cue.points.every(known);
      case 'line':
        return known(cue.through);
      case 'circle':
        return known(cue.center);
      case 'body':
        return true;
    }
  });
}

/** Refine presentation paragraphs for readability without changing a mathematical application or its price. */
export function renderSemanticProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  originalPlan: RenderPlan,
  layout: BlockTemplate,
  fixedNames: Readonly<Record<string, string>> = {},
  keepParagraphs = false,
): { readonly rendered: RenderedProof; readonly plan: RenderPlan } {
  const graph = proofRenderSource(snapshot, proof).graph;
  const genericLayout: BlockTemplate = (block, context) => {
    const named = new Map<string, ReturnType<GraphNamingContext['point']>>();
    const cues: Cue[] = [];
    let active = context;
    const point = (id: string) => {
      const value = active.point(id);
      named.set(id, value);
      return value;
    };
    const segment = (line: readonly [string, string]) => {
      const first = point(line[0]),
        second = point(line[1]);
      if (!vEq(first.position, second.position))
        cues.push({
          kind: 'segment',
          from: first.position,
          to: second.position,
          label: `${displayName(first.name)}${displayName(second.name)}`,
          color: 'aux',
        });
    };
    for (const application of block.applications) {
      active = block.grouped ? context.forApplication(application.id) : context;
      for (const id of [...application.introduces, ...application.outputs.flatMap((claim) => claimPoints(snapshot, claim))]) point(id);
      for (const claim of application.outputs) {
        if (claim.kind === 'length-sq') segment(claim.segment);
        else if (claim.kind === 'on-line') segment(claim.line);
        else if (claim.kind === 'foot-line') {
          segment(claim.line);
          segment([claim.point, claim.foot]);
        } else if (
          claim.kind === 'orthogonal-directions' ||
          claim.kind === 'parallel-directions' ||
          claim.kind === 'equal-directed-segments' ||
          claim.kind === 'equal-length'
        ) {
          segment(claim.first);
          segment(claim.second);
        } else if (claim.kind === 'line-perp-plane' || claim.kind === 'line-in-plane' || claim.kind === 'line-plane-parallel') {
          segment(claim.line);
          cues.push(semanticPlaneCue(snapshot, active, claim.plane));
        } else if (claim.kind === 'foot-plane') {
          segment([claim.point, claim.foot]);
          cues.push(semanticPlaneCue(snapshot, active, claim.plane));
        } else if (claim.kind === 'triangle-area-sq')
          cues.push({ kind: 'polygon', points: claim.triangle.map((id) => point(id).position), color: 'a' });
        else if ('cycle' in claim) cues.push({ kind: 'polygon', points: claim.cycle.map((id) => point(id).position), color: 'a' });
      }
    }
    const names = [...named.values()],
      points = [...named.keys()];
    cues.push(...names.map((point): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })));
    return {
      title: tr('Свойства заданной фигуры'),
      lines: [`\\{${names.map((point) => escapeName(point.name)).join(',')}\\}`],
      note: tr('Используем данные условия и определения построений.'),
      cues,
      uses: points,
    };
  };
  const layoutOnly: BlockTemplate = (block, context) => {
    const fallback = genericLayout(block, context);
    const hints: GraphNamingContext = { ...context, forApplication: () => hints };
    try {
      const proposed = layout(block, hints);
      return { ...fallback, title: proposed.title, cues: proposed.cues, uses: [...new Set([...fallback.uses, ...proposed.uses])] };
    } catch {
      return fallback;
    }
  };
  // Optional family layout can suggest drawings; a historical mathematical fragment cannot authorize or veto a checked explanation.
  let old: RenderedProof;
  try {
    old = renderProof(snapshot, proof, originalPlan, layoutOnly, fixedNames);
  } catch {
    const individual = buildGraphRenderPlan(graph, {
      anchors: new Set(graph.order),
      policy: {
        id: 'semantic-layout-only-v1',
        split: (block) => block.applications.map((app) => [app.id]),
      },
    });
    old = renderProof(snapshot, proof, individual, genericLayout, fixedNames);
  }
  const naming = fixedNaming(snapshot, proof, old.names),
    reserved = [...snapshot.reservedNames, ...Object.values(old.names)];
  const oldOwner = new Map(old.steps.flatMap((stage) => old.diagnostics[stage.id].map((owner) => [owner, stage] as const)));
  // Contiguous topological groups preserve the checked quotient and make grouping independent of discovery and locale.
  const planFor = (groups: readonly (readonly string[])[]) =>
    buildGraphRenderPlan(graph, {
      anchors: new Set(graph.order),
      policy: {
        id: 'semantic-explanation-paragraphs-v1',
        partition: () => groups,
        split: (block) => [block.applications.map((app) => app.id)],
      },
    });
  const make = (groups: readonly (readonly string[])[]) => {
    const plan = planFor(groups);
    return { plan, checked: checkSemanticExplanation(snapshot, proof, proposeSemanticExplanation(snapshot, proof, plan.blocks)) };
  };
  /** An unchecked proposal of a candidate partition, for budgeting only: the packed partition is checked once at the end. */
  const budgeted = (groups: readonly (readonly string[])[]) => proposeSemanticExplanation(snapshot, proof, planFor(groups).blocks);
  const fits = (checked: Pick<ReturnType<typeof checkSemanticExplanation>, 'nodes' | 'expressions'>, owners: readonly string[]) => {
    const node = checked.nodes.find(
      (item) => item.owners.length === owners.length && item.owners.every((owner) => owners.includes(owner)),
    )!;
    const previousLocale = appLocale();
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = budgetSemanticNode(checked, node.id, naming, false, proof.root, reserved);
        if (fragment.lines.length > BOARD_ITEMS || physicalRows(fragment.lines) > STEP_ROW_LIMIT) return false;
      }
      return true;
    } finally {
      setAppLocale(previousLocale);
    }
  };
  /**
   * One idea per step. Walking the proof from its answer back, each application joins the paragraph of the application
   * that first uses it, while the board still holds that paragraph (`fits`): a helper computation, a side fact and a
   * construction are written where they are used, and an application used by several paragraphs is written in the
   * first. A paragraph that would overflow keeps the application as a paragraph of its own. Bookkeeping that prints
   * no row (`mainAssertions`) always folds into its consumer. Every merge stays a checked acyclic quotient.
   */
  /** Whether contracting the partition keeps the dependency quotient acyclic (a cheap Kahn pass over the graph). */
  const acyclic = (groups: readonly (readonly string[])[]): boolean => {
    const owner = new Map(groups.flatMap((group, at) => group.map((id) => [id, at] as const)));
    const parents = groups.map(() => new Set<number>());
    const children = groups.map(() => [] as number[]);
    for (const [id, ids] of graph.dependencies)
      for (const parent of ids) {
        const from = owner.get(parent)!,
          to = owner.get(id)!;
        if (from !== to && !parents[to].has(from)) {
          parents[to].add(from);
          children[from].push(to);
        }
      }
    const pending = parents.map((set) => set.size);
    const ready = pending.flatMap((count, at) => (count === 0 ? [at] : []));
    for (let at = 0; at < ready.length; at++) for (const child of children[ready[at]]) if (--pending[child] === 0) ready.push(child);
    return ready.length === groups.length;
  };
  const inlineIntoConsumers = (order: readonly string[]): string[][] => {
    const position = new Map(order.map((id, at) => [id, at]));
    const consumers = new Map<string, string[]>(order.map((id) => [id, []]));
    for (const id of order) for (const parent of graph.dependencies.get(id)!) consumers.get(parent)!.push(id);
    const introduces = (id: string) => graph.applications.get(id)!.introduces.length;
    let groups: string[][] = order.map((id) => [id]);
    const groupOf = (id: string) => groups.find((group) => group.includes(id))!;
    for (let at = order.length - 1; at >= 0; at--) {
      const id = order[at];
      const users = [...consumers.get(id)!].sort((x, y) => position.get(x)! - position.get(y)!);
      if (!users.length) continue;
      const source = groupOf(id);
      // The first user's paragraph, else the next one that keeps the quotient acyclic and the board within its budget.
      for (const target of [...new Set(users.map(groupOf))]) {
        if (target === source) break;
        const merged = [...target, id];
        if (merged.reduce((sum, member) => sum + introduces(member), 0) > 1) continue;
        const candidate = [...groups.filter((group) => group !== target && group !== source), merged];
        try {
          if (!acyclic(candidate) || !fits(budgeted(candidate), merged)) continue;
        } catch {
          continue; // a merge that makes the quotient cyclic or a paragraph unsupported is not made
        }
        groups = candidate;
        break;
      }
    }
    // Paragraphs left over because their user's board is full are siblings: those that feed the same paragraph and are
    // small together share one step instead of leaving a one-line step each.
    const firstUser = (group: readonly string[]): string[] | undefined => {
      const users = group
        .flatMap((id) => consumers.get(id)!)
        .filter((user) => !group.includes(user))
        .sort((x, y) => position.get(x)! - position.get(y)!);
      return users.length ? groupOf(users[0]) : undefined;
    };
    for (const user of [...new Set(groups.map(firstUser))]) {
      if (!user) continue;
      let base: string[] | undefined;
      for (const sibling of groups.filter((group) => firstUser(group) === user).sort((x, y) => position.get(x[0])! - position.get(y[0])!)) {
        if (!groups.includes(sibling)) continue;
        if (!base) {
          base = sibling;
          continue;
        }
        const merged = [...base, ...sibling];
        if (merged.reduce((sum, member) => sum + introduces(member), 0) > 1) {
          base = sibling;
          continue;
        }
        const candidate = [...groups.filter((group) => group !== base && group !== sibling), merged];
        try {
          if (acyclic(candidate) && fits(budgeted(candidate), merged)) {
            groups = candidate;
            base = merged;
            continue;
          }
        } catch {
          /* a merge that makes the quotient cyclic is not made */
        }
        base = sibling;
      }
    }
    return groups;
  };
  let suggested = originalPlan.blocks.map((block) => block.applications.map((application) => application.id));
  let suggestedFits = false;
  try {
    const suggestedExplanation = make(suggested);
    suggestedFits =
      keepParagraphs && suggested.length < graph.order.length && suggested.every((owners) => fits(suggestedExplanation.checked, owners));
  } catch {
    suggested = graph.order.map((owner) => [owner]);
  }
  const groups: string[][] = suggestedFits ? suggested : [];
  if (!suggestedFits) groups.push(...inlineIntoConsumers(suggested.flat()));
  // Optional teaching paragraphs may keep a separate conclusion or construction stage after compact packing.
  // Every refinement remains a checked graph quotient and must fit the same exact semantic budgets.
  if (keepParagraphs && groups.length < suggested.length) {
    const boundaries: number[] = [];
    let offset = 0;
    for (const group of suggested.slice(0, -1)) {
      offset += group.length;
      boundaries.push(offset);
    }
    for (const boundary of boundaries.reverse()) {
      if (groups.length >= suggested.length) break;
      let start = 0;
      for (let index = 0; index < groups.length; index++) {
        const group = groups[index],
          split = boundary - start;
        if (split > 0 && split < group.length) {
          const first = group.slice(0, split),
            second = group.slice(split);
          try {
            const candidate = [...groups.slice(0, index), first, second, ...groups.slice(index + 1)],
              tested = make(candidate);
            if (fits(tested.checked, first) && fits(tested.checked, second)) groups.splice(index, 1, first, second);
          } catch {
            /* A drawing hint never authorizes an invalid quotient. */
          }
          break;
        }
        start += group.length;
      }
    }
  }
  const { plan, checked } = make(groups);
  const seenTitles = new Map<string, number>();
  const blockAncestry = new Map<string, Set<string>>();
  const definer = new Map<string, string>();
  const established = new Set(
    Object.entries(snapshot.points)
      .filter(([, record]) => record.origin === 'given')
      .map(([id]) => id),
  );
  const rendered = renderProof(
    snapshot,
    proof,
    plan,
    (block, context) => {
      const fragment = renderSemanticExplanationNode(checked, block.id, context, !!block.grouped, proof.root, reserved);
      for (const point of fragment.uses) established.add(point);
      // A point is available to a step that depends on the step that introduced it, not to every earlier step.
      const ancestors = new Set(block.dependsOn);
      for (const parent of block.dependsOn) for (const earlier of blockAncestry.get(parent) ?? []) ancestors.add(earlier);
      blockAncestry.set(block.id, ancestors);
      const available = new Set(
        [...established].filter((point) => !definer.has(point) || definer.get(point) === block.id || ancestors.has(definer.get(point)!)),
      );
      for (const application of block.applications) for (const point of application.introduces) definer.set(point, block.id);
      const goalNames = {
        points: (ids: readonly string[]) => ids.map((id) => displayName(old.names[id])).join(''),
        plane: (id: string) => {
          const record = snapshot.planes[id];
          return record && 'triple' in record
            ? `(${(record.displayOrder ?? record.triple).map((point) => displayName(old.names[point])).join('')})`
            : undefined;
        },
      };
      const titleOf = (claim: Claim) =>
        claim.kind === 'polyhedron-kind'
          ? claim.value === 'regular-tetrahedron'
            ? tr('Тело — правильный тетраэдр')
            : tr('Тело — правильный октаэдр')
          : schoolGoalTitle(claim, goalNames);
      // The title states the idea of the step: its last result that is more than an incidence or a restated definition.
      const node = checked.nodes.find((entry) => entry.id === block.id)!;
      const visible = mainAssertions(node, proof.root);
      const results = visible.map((assertion) => assertion.claim);
      const headline = [...visible].reverse().find((assertion) => !TRIVIAL_TITLES.has(assertion.claim.kind) && titleOf(assertion.claim));
      // Several polygon areas in one step (the equal faces of a prism) are titled as a set, not by the last of them.
      const areas = visible.filter((assertion) => assertion.claim.kind === 'polygon-area-sq').length;
      const goal =
        (headline?.claim.kind === 'polygon-area-sq' && areas >= 3 ? tr('площади {{0}} многоугольников', [areas]) : undefined) ??
        (headline && titleOf(headline.claim)) ??
        (fragment.introducedClaims[0] &&
          (schoolIntroducedTitle(fragment.introducedClaims[0], goalNames) ?? titleOf(fragment.introducedClaims[0]))) ??
        (results.length || node.assertions.length ? titleOf((results.at(-1) ?? node.assertions.at(-1)!.claim) as Claim) : undefined);
      // The drawing and the fallback wording are those of the step the headline belongs to.
      const stage = oldOwner.get(headline?.evidence.app ?? block.applications.at(-1)!.id) ?? oldOwner.get(block.applications.at(-1)!.id)!;
      // A title is read before the note that introduces a point: a title that names a point of this step defines it.
      const namedIn = (text: string, id: string) =>
        [...text.matchAll(/(?<!\p{L})((?:[A-Z][₀-₉]*)+)(?!\p{L})/gu)].some((run) =>
          (run[1].match(/[A-Z][₀-₉]*/g) ?? ([] as string[])).includes(displayName(old.names[id])),
        ) && !text.includes(`${displayName(old.names[id])} —`);
      const placedTitle = fragment.introducedClaims[0] && schoolIntroducedTitle(fragment.introducedClaims[0], goalNames);
      const defined = fragment.introducedPoints.flatMap((id, at) => {
        if (!goal || goal === placedTitle || !namedIn(goal, id)) return [];
        const clause = schoolIntroducedClause(fragment.introducedClaims[at], id, goalNames);
        return clause ? [clause] : [];
      });
      const title = (goal && defined.length ? tr('{{0}}, где {{1}}', [goal, defined.join('; ')]) : goal) ?? stage.title,
        ordinal = (seenTitles.get(title) ?? 0) + 1;
      seenTitles.set(title, ordinal);
      const cues = retainedCues(stage.cues, available, old.names, proof);
      for (const id of fragment.uses) {
        if (cues.some((cue) => cue.kind === 'point' && cue.label === displayName(old.names[id]))) continue;
        cues.push({ kind: 'point', at: proof.points[id], label: displayName(old.names[id]), color: 'aux' });
      }
      return {
        title: ordinal === 1 ? title : `${title} (${ordinal})`,
        // An unsupported display is retained as an explicit gap by the independent regeneration below.
        lines: fragment.lines.length ? fragment.lines : stage.lines,
        note: mathematicalNote(fragment),
        cues: cues.length ? cues : stage.cues,
        uses: [...available],
      };
    },
    old.names,
  );
  return { plan, rendered: { ...rendered, semanticExplanation: checked.proposal, semanticLocale: appLocale() } };
}

/** Regeneration is independent of the emitter and also runs on retained/transported proposed semantics. */
export function auditSemanticPublication(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rendered: Pick<RenderedProof, 'names' | 'diagnostics' | 'semanticExplanation' | 'semanticLocale'>,
  steps: RenderedProof['steps'],
): { readonly checked: ReturnType<typeof checkSemanticExplanation>; readonly gaps: readonly SemanticExplanationGap[] } | undefined {
  if (!rendered.semanticExplanation) return undefined;
  const checked = checkSemanticExplanation(snapshot, proof, rendered.semanticExplanation);
  const naming = fixedNaming(snapshot, proof, rendered.names),
    reserved = [...snapshot.reservedNames, ...Object.values(rendered.names)];
  const nativeFaces = snapshot.figure ? figureFaces(snapshot.figure) : [];
  const planeNames = [
    ...nativeFaces
      .filter((cycle) => cycle.every((id) => rendered.names[id] !== undefined && proof.points[id]))
      .map((cycle) => cycle.map((id) => naming.point(id))),
    ...Object.values(snapshot.planes).flatMap((record) =>
      'triple' in record && record.triple.every((id) => rendered.names[id] !== undefined && proof.points[id])
        ? [record.triple.map((id) => naming.point(id))]
        : [],
    ),
  ];
  const normalize = (lines: readonly string[], note = '') =>
    inTaskPlaneOrder(
      {
        question: '',
        answerTex: '',
        cues: [],
        warnings: [],
        steps: [{ id: 'semantic-check', title: '', lines: [...lines], note, cues: [] }],
      },
      { planeNames, faces: nativeFaces.map((cycle) => cycle.map((id) => proof.points[id])).filter((face) => face.every(Boolean)) },
    ).steps[0];
  const gaps: SemanticExplanationGap[] = [...checked.gaps];
  const previousLocale = appLocale();
  if (rendered.semanticLocale) setAppLocale(rendered.semanticLocale);
  try {
    for (const node of checked.nodes) {
      const fragment = renderSemanticExplanationNode(checked, node.id, naming, false, proof.root, reserved);
      gaps.push(...fragment.obligations);
      const suppliedStage = steps.find((step) => step.id === node.id);
      const stage = suppliedStage ? normalize(suppliedStage.lines, suppliedStage.note) : undefined;
      const expected = normalize(fragment.lines, mathematicalNote(fragment));
      if (stage?.lines.some((line) => !expected.lines.includes(line)))
        throw Error('Semantic publication contains an unexpected mathematical assertion');
      if (!stage || JSON.stringify(stage.lines) !== JSON.stringify(expected.lines))
        gaps.push({ kind: 'assertion', node: node.id, detail: 'Displayed mathematical rows differ from the checked semantic assertions' });
      const expectedNotes = mathematicalNoteParts(fragment).map((part) => normalize([], part).note!);
      if (stage && !onlyOmittedStatements(stage.note ?? '', expectedNotes))
        throw Error(
          `Semantic publication contains an altered or additional mathematical statement in ${node.id}: ${JSON.stringify({ actual: stage.note, expected: expected.note })}`,
        );
      if (!stage || stage.note !== expected.note)
        gaps.push({
          kind: 'assertion',
          node: node.id,
          detail: 'Displayed mathematical wording differs from the checked semantic assertions',
        });
      if (JSON.stringify(rendered.diagnostics[node.id]) !== JSON.stringify(node.owners))
        throw Error('Semantic publication stage ownership differs from its mathematical paragraph');
    }
  } finally {
    setAppLocale(previousLocale);
  }
  return { checked, gaps };
}
