/** Localized presentation consumes checked mathematical assertions, never the old formula strings. */
import { appLocale, setAppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { displayName, escapeName } from '../../math/format';
import { vEq, type V3 } from '../../math/vec3';
import { schoolGoalTitle } from './schoolProofNames';
import { NOTE_BUDGET, type Cue } from '../types';
import { inTaskPlaneOrder } from '../planeNameOrder';
import { planeReference } from './planes';
import { claimPoints } from './truth';
import { semanticPlaneCue } from './planeCue';
import { figureFaces } from './sectionTruth';
import { proofRenderSource, renderProof } from './render';
import { buildGraphRenderPlan } from './renderGraph';
import { checkSemanticExplanation, proposeSemanticExplanation } from './semanticExplanation';
import { renderSemanticExplanationNode, type SemanticExplanationFragment } from './semanticExplanationRender';
import type { SemanticExplanationGap } from './semanticExplanationTypes';
import type { GraphNamingContext } from './renderGraphTypes';
import type { BlockTemplate, ProofSnapshot, RenderedProof, RenderPlan, ReplayedProof } from './types';

/** Every derived implication names its checked theorem and exact conclusion; prior typed rows supply its premises. */
function mathematicalNoteParts(fragment: SemanticExplanationFragment): readonly string[] {
  // The exact conclusions are already in the checked rows or predicate sentences; prose names their theorem once.
  const predicates = [...new Set(fragment.notes)].map((note) => (/[.!?]$/.test(note) ? note : `${note}.`));
  const reasons = [
    ...new Set(
      fragment.justifications.map((reason) =>
        reason.foundational ? tr('по определениям фигуры и построений и аксиомам принадлежности') : reason.basis,
      ),
    ),
  ].map((basis) => `${basis}.`);
  return [...predicates, ...(reasons.length ? reasons : [tr('Используем данные условия и определения построений.')])];
}
const mathematicalNote = (fragment: SemanticExplanationFragment) => mathematicalNoteParts(fragment).join(' ');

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
  const make = (groups: readonly (readonly string[])[]) => {
    const plan = buildGraphRenderPlan(graph, {
      anchors: new Set(graph.order),
      policy: {
        id: 'semantic-explanation-paragraphs-v1',
        partition: () => groups,
        split: (block) => [block.applications.map((app) => app.id)],
      },
    });
    return { plan, checked: checkSemanticExplanation(snapshot, proof, proposeSemanticExplanation(snapshot, proof, plan.blocks)) };
  };
  const fits = (checked: ReturnType<typeof checkSemanticExplanation>, owners: readonly string[]) => {
    const node = checked.nodes.find(
      (item) => item.owners.length === owners.length && item.owners.every((owner) => owners.includes(owner)),
    )!;
    const previousLocale = appLocale();
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = renderSemanticExplanationNode(checked, node.id, naming, false, proof.root, reserved);
        if (fragment.lines.reduce((sum, line) => sum + line.split('\\\\').length, 0) > 9 || mathematicalNote(fragment).length > NOTE_BUDGET)
          return false;
      }
      return true;
    } finally {
      setAppLocale(previousLocale);
    }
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
  let current: string[] = [],
    introduced = false;
  // A checked quotient may keep independent chains together; layout proposes grouping, never mathematical assertions.
  const order = suggested.flat();
  for (const [index, id] of (suggestedFits ? [] : order).entries()) {
    const nextIntroduction = graph.applications.get(id)!.introduces.length > 0;
    if (current.length && introduced && nextIntroduction) {
      groups.push(current);
      current = [];
      introduced = false;
    }
    const candidate = [...current, id];
    const tested = make([...groups, candidate, ...order.slice(index + 1).map((owner) => [owner])]);
    if (current.length && !fits(tested.checked, candidate)) {
      groups.push(current);
      current = [id];
      introduced = nextIntroduction;
    } else {
      current = candidate;
      introduced ||= nextIntroduction;
    }
  }
  if (current.length) groups.push(current);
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
      const available = new Set(established);
      const stage = oldOwner.get(block.applications.at(-1)!.id)!;
      const last = checked.nodes.find((node) => node.id === block.id)!.assertions.at(-1);
      const goal =
        last?.claim.kind === 'polyhedron-kind'
          ? last.claim.value === 'regular-tetrahedron'
            ? tr('Тело — правильный тетраэдр')
            : tr('Тело — правильный октаэдр')
          : last
            ? schoolGoalTitle(last.claim, {
                points: (ids) => ids.map((id) => displayName(old.names[id])).join(''),
                plane: (id) => {
                  const record = snapshot.planes[id];
                  return record && 'triple' in record
                    ? `(${(record.displayOrder ?? record.triple).map((point) => displayName(old.names[point])).join('')})`
                    : undefined;
                },
              })
            : undefined;
      const title = goal ?? stage.title,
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
