/** One output-aware projection of stock school fragments through the shared display graph. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import { planeReference } from '../claim/planes';
import { stableKey } from '../claim/identity';
import { allocateRenderNames, buildGraphRenderPlan, renderFingerprint, renderGraphProof } from '../claim/renderGraph';
import type { RenderGraph, GraphRenderPlan } from '../claim/renderGraphTypes';
import { inTaskPlaneOrder } from '../planeNameOrder';
import type { Solution, SolutionStep, SolveInput } from '../types';
import { proofRenderSource } from '../claim/render';
import {
  nativeConstructedRuleRelationRows,
  nativeConstructedRuleFormulaRows,
  nativeConstructedRuleSupport,
} from './nativeConstructedRuleRender';
import type { NativeSectionRuleSourceContext } from './nativeSectionRuleSource';
import { claimPoints } from '../claim/truth';
import type { Claim, EvidenceRef, NamingContext, ProofSnapshot, RenderBlock, RenderedProof, ReplayedProof } from '../claim/types';
import { createMathNames } from '../templates/math';
import type { AngleFragmentRenderer } from '../templates/angleTypes';
import { witnessCues, type NamedWitnesses } from '../templates/witnesses';
import type { NativeSectionPublicationMeter } from './nativeSectionPublicationBudget';
import { fitsNote } from '../types';
import { groupNativeSectionRuleFragments } from './nativeSectionRuleGrouping';
import {
  inspectNativeSectionRules,
  NativeSectionPublicationError,
  type NativeSectionRuleObligations,
} from './nativeSectionRuleObligations';
import { boxEdgesNote, isCubeFigure } from '../boxWording';

export interface NativeSectionRuleFragment {
  readonly id: string;
  readonly owner: string;
  readonly introduces: readonly string[];
  readonly role: string;
  readonly lines: readonly string[];
  readonly title: string;
  readonly note: string;
  readonly points: readonly string[];
  readonly witnesses: NamedWitnesses;
}
export interface NativeSectionRulePlan extends GraphRenderPlan<NativeSectionRuleFragment> {
  readonly kind: 'native-section-rule-plan';
  readonly rootCompletion: string;
}
export interface NativeSectionRuleRendering {
  readonly rendered: RenderedProof;
  readonly plan: NativeSectionRulePlan;
}

const METRIC = new Set([
  'metric.pythagoras',
  'metric.pythagoras-leg',
  'metric.congruent-right-triangles',
  'metric.equal-segment',
  'area.right-triangle',
  'area.heron',
  'section.area-rectangle',
  'section.area-fan',
  'section.area-partition',
  'section.area-goal',
]);
const physicalRows = (line: string) => (line.match(/\\\\/g)?.length ?? 0) + 1;

function claimWitnesses(claims: readonly Claim[], points: readonly string[]): NamedWitnesses {
  const segments: NonNullable<NamedWitnesses['segments']>[number][] = [];
  const polygons: NonNullable<NamedWitnesses['polygons']>[number][] = [];
  const planes: NonNullable<NamedWitnesses['planes']>[number][] = [];
  for (const claim of claims) {
    if ('line' in claim && Array.isArray(claim.line)) segments.push({ line: claim.line, color: 'a' });
    if ('first' in claim && 'second' in claim && Array.isArray(claim.first) && Array.isArray(claim.second))
      for (const line of [claim.first, claim.second])
        if (line.length === 2) segments.push({ line: line as readonly [string, string], color: 'a' });
    if (claim.kind === 'length-sq') segments.push({ line: claim.segment, color: 'a' });
    if ('plane' in claim && typeof claim.plane === 'string') planes.push({ plane: claim.plane, color: 'aux' });
    if ('cycle' in claim) polygons.push({ cycle: claim.cycle, color: 'a' });
    if ('triangle' in claim) polygons.push({ cycle: claim.triangle, color: 'a' });
    if (claim.kind === 'polygon-partition') for (const cycle of claim.parts) polygons.push({ cycle, color: 'b' });
  }
  return { points, segments, polygons, planes };
}

export function nativeSectionRuleNaming(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  fixedNames: Readonly<Record<string, string>> = {},
): NamingContext {
  const source = proofRenderSource(snapshot, proof);
  const names = allocateRenderNames(source.graph, source.scene, fixedNames);
  if (!Object.values(names).every((name) => /^[A-Z][0-9]?$/.test(name)))
    throw new NativeSectionPublicationError('unsupported-schema', 'outside the admitted allocated point notation');
  const naming: NamingContext = {
    names,
    point(id) {
      const point = snapshot.points[id];
      if (!point || !proof.points[id] || !names[id]) throw new NativeSectionPublicationError('invalid', 'unknown original point');
      return { id, name: names[id], position: proof.points[id] };
    },
    plane(id) {
      const plane = snapshot.planes[id];
      if (!plane || !('triple' in plane))
        throw new NativeSectionPublicationError('unsupported-schema', 'a plane has no point-defined notation');
      return (plane.displayOrder ?? plane.triple).map((id) => naming.point(id));
    },
    planeRef(id) {
      const plane = snapshot.planes[id];
      if (!plane) throw new NativeSectionPublicationError('invalid', 'unknown plane');
      return planeReference(plane);
    },
    forApplication: () => naming,
  };
  return naming;
}

/** Every relation here has an admitted concrete port; this is not an inference engine. */
export function nativeSectionRuleRelationRows(claim: Claim, naming: NamingContext): readonly string[] {
  const n = createMathNames(naming),
    line = n.line,
    point = n.tex;
  const polygon = (cycle: readonly string[]) => cycle.map(point).join('');
  switch (claim.kind) {
    case 'in-plane':
      return [point(claim.point) + '\\in (' + n.plane(claim.plane) + ')'];
    case 'not-in-plane':
      return [point(claim.point) + '\\notin (' + n.plane(claim.plane) + ')'];
    case 'line-in-plane':
      return [line(claim.line) + '\\subset (' + n.plane(claim.plane) + ')'];
    case 'line-perp-plane':
      return [line(claim.line) + '\\perp (' + n.plane(claim.plane) + ')'];
    case 'direction-in-plane':
      return ['\\overrightarrow{' + line(claim.line) + '}\\parallel (' + n.plane(claim.plane) + ')'];
    case 'equal-length':
      return [line(claim.first) + '=' + line(claim.second)];
    case 'equal-directed-segments':
      return ['\\overrightarrow{' + line(claim.first) + '}=\\overrightarrow{' + line(claim.second) + '}'];
    case 'parallel-directions':
      return ['\\overrightarrow{' + line(claim.first) + '}\\parallel\\overrightarrow{' + line(claim.second) + '}'];
    case 'orthogonal-directions':
      return ['\\overrightarrow{' + line(claim.first) + '}\\perp\\overrightarrow{' + line(claim.second) + '}'];
    case 'noncollinear':
      return [point(claim.triangle[2]) + '\\notin ' + line([claim.triangle[0], claim.triangle[1]])];
    case 'length-sq':
      return [line(claim.segment) + '^2=' + radToTex(claim.value)];
    case 'triangle-area-sq':
      return ['S_{' + polygon(claim.triangle) + '}^2=' + radToTex(claim.value)];
    case 'polygon-area-sq':
      return ['S_{' + polygon(claim.cycle) + '}^2=' + radToTex(claim.value)];
    case 'section-area-sq':
      // The section area itself is the answer: its root closes the squared form.
      return [
        'S_{' + polygon(claim.cycle) + '}^2=' + radToTex(claim.value),
        'S_{' + polygon(claim.cycle) + '}=' + rootValue(claim.value).tex,
      ];
    case 'convex-polygon':
      return [polygon(claim.cycle) + '\\;\\text{' + tr('выпуклый многоугольник') + '}'];
    case 'shape':
      return [polygon(claim.cycle) + '\\;\\text{' + tr(claim.property === 'rectangle' ? 'прямоугольник' : 'параллелограмм') + '}'];
    case 'section-boundary':
      return ['\\Sigma=' + polygon(claim.cycle)];
    case 'polygon-partition': {
      const rows: string[] = [];
      for (let at = 0; at < claim.parts.length; at += 2)
        rows.push(
          (at === 0 ? polygon(claim.cycle) + '=' : '\\qquad{}\\cup ') +
            claim.parts
              .slice(at, at + 2)
              .map(polygon)
              .join('\\cup '),
        );
      return rows;
    }
    default:
      throw new NativeSectionPublicationError('unsupported-schema', 'no relation port for ' + claim.kind);
  }
}

function fragments(
  obligations: NativeSectionRuleObligations,
  registered: AngleFragmentRenderer,
  meter?: NativeSectionPublicationMeter,
  fixedNames: Readonly<Record<string, string>> = {},
): {
  readonly graph: RenderGraph<NativeSectionRuleFragment>;
  readonly completion: ReadonlyMap<string, string>;
} {
  const { snapshot, proof } = obligations;
  const naming = nativeSectionRuleNaming(snapshot, proof, fixedNames);
  const source = proofRenderSource(snapshot, proof);
  const introductions = new Map<string, string>();
  const nodes = new Map<string, NativeSectionRuleFragment>(),
    dependencies = new Map<string, Set<string>>();
  const signatures = new Map<string, string>(),
    completion = new Map<string, string>();
  const order: string[] = [];
  for (const owner of obligations.order) {
    const app = obligations.archive.get(owner)!;
    const block: RenderBlock = { id: owner, applications: [app], dependsOn: [] };
    const fragment = registered(app, { block, naming });
    const extension = obligations.sourceContext && nativeConstructedRuleSupport(snapshot, app, app.premises.map(obligations.output));
    const rowsFor = (claim: Claim) =>
      (obligations.sourceContext && nativeConstructedRuleRelationRows(claim, naming, app)) || nativeSectionRuleRelationRows(claim, naming);
    const sourceTriple = obligations.sourceConsequences.get(owner);
    const sourceClaim: Claim | undefined = sourceTriple && { kind: 'noncollinear', triangle: sourceTriple };
    const title = fragment?.title || tr('Свойства заданной фигуры');
    let reason = fragment?.notes.join(' ') || tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.');
    if (app.rule === 'section.polygon-partition' || app.rule === 'section.area-partition')
      reason = tr('Внутренние области указанных частей не пересекаются; вместе части составляют весь многоугольник.');
    if (app.rule === 'incidence.line-in-plane') reason = tr('Прямая через две точки плоскости лежит в этой плоскости.');
    const dimension = obligations.dimensions.get(owner);
    if (dimension) reason = dimension.equality ? boxEdgesNote(isCubeFigure(snapshot.figure)) : tr('По условию');
    const allPoints = [
      ...new Set([
        ...(dimension?.axis.segment ?? []),
        ...app.premises.flatMap((ref) => claimPoints(snapshot, obligations.output(ref))),
        ...(obligations.active.get(owner) ?? []).flatMap((ref) => claimPoints(snapshot, obligations.output(ref))),
        ...(obligations.explanatory.get(owner) ?? []).flatMap((ref) => claimPoints(snapshot, obligations.output(ref))),
        ...(fragment?.uses ?? []),
        ...(sourceTriple ?? []),
      ]),
    ];
    const witnesses = claimWitnesses(
      [
        ...(dimension ? [dimension.axis] : []),
        ...(sourceClaim ? [sourceClaim] : []),
        ...app.premises.map(obligations.output),
        ...(obligations.active.get(owner) ?? []).map(obligations.output),
        ...(obligations.explanatory.get(owner) ?? []).map(obligations.output),
      ],
      allPoints,
    );
    let last: string | undefined;
    const append = (role: string, lines: readonly string[], note = reason, points = allPoints) => {
      if (!lines.length) return;
      for (let row = 0; row < lines.length; row++) {
        const text = lines[row];
        meter?.add('displayFragments', 1);
        meter?.add('physicalRows', physicalRows(text));
        if (physicalRows(text) > 9 || text.length > 2048 || !fitsNote(note))
          throw new NativeSectionPublicationError('incomplete', 'the physical formula or note budget is exhausted', app.rule);
        const signature = renderFingerprint(stableKey([obligations.signatures.get(owner), role, row]));
        const id = 'section-row:' + owner + ':' + role + ':' + row + ':' + signature;
        if (nodes.has(id)) throw new NativeSectionPublicationError('invalid', 'display fragment identity collision');
        const introduces = last ? [] : app.introduces;
        for (const point of introduces) introductions.set(point, id);
        nodes.set(id, { id, owner, introduces, role, lines: [text], title, note, points, witnesses });
        dependencies.set(id, new Set(last ? [last] : [...obligations.dependencies.get(owner)!].map((id) => completion.get(id)!)));
        signatures.set(id, signature);
        order.push(id);
        last = id;
      }
    };
    if (dimension) {
      const n = createMathNames(naming);
      const axisPoints = [...dimension.axis.segment];
      append(
        'original-dimension',
        [n.line(dimension.axis.segment) + '=' + rootValue(dimension.axis.value).tex],
        tr('По условию'),
        axisPoints,
      );
      if (dimension.equality) {
        const edge = obligations.output(dimension.edge);
        if (edge.kind !== 'length-sq') throw new NativeSectionPublicationError('invalid', 'foreign source transfer');
        append('edge-transfer', [n.line(edge.segment) + '=' + n.line(dimension.axis.segment)], boxEdgesNote(isCubeFigure(snapshot.figure)));
      }
    }
    if (sourceClaim)
      append(
        'source-noncollinear',
        rowsFor(sourceClaim),
        tr(
          'Вершина выпуклого параллелепипеда не лежит внутри отрезка между двумя другими его точками. Поэтому три указанные различные вершины неколлинеарны.',
        ),
      );
    app.premises.forEach((ref, index) => append('premise-' + index, rowsFor(obligations.output(ref))));
    (obligations.explanatory.get(owner) ?? []).forEach((ref, index) => append('explanation-' + index, rowsFor(obligations.output(ref))));
    if (METRIC.has(app.rule) || (extension && extension.status === 'supported' && extension.formula)) {
      if (!fragment?.lines.length)
        throw new NativeSectionPublicationError('unsupported-schema', 'registered metric schema has no formula', app.rule);
      const lines = obligations.sourceContext ? nativeConstructedRuleFormulaRows(app, fragment.lines) : fragment.lines;
      lines.forEach((line, index) => append('formula-' + index, [line]));
    }
    if (app.binding.kind === 'section.boundary') {
      const n = createMathNames(naming),
        b = app.binding;
      b.faces.forEach((face, index) =>
        append('face-chord-' + index, [
          n.line([b.cycle[index], b.cycle[(index + 1) % b.cycle.length]]) + '\\subset (' + face.map(n.tex).join('') + ')',
        ]),
      );
    }
    for (const ref of obligations.active.get(owner) ?? []) append('output-' + ref.output, rowsFor(obligations.output(ref)));
    if (!last) throw new NativeSectionPublicationError('invalid', 'an application has no active display output');
    completion.set(owner, last);
  }
  const ancestry = new Map<string, Set<string>>();
  for (const id of order) {
    const before = new Set<string>();
    for (const parent of dependencies.get(id)!) {
      before.add(parent);
      for (const prior of ancestry.get(parent)!) before.add(prior);
    }
    ancestry.set(id, before);
  }
  return {
    graph: {
      applications: nodes,
      dependencies,
      signatures,
      order,
      introductions,
      ancestry,
      cost: proof.cost,
      checkIntroductions(ids, grouped) {
        if (ids.some((id) => !nodes.has(id))) throw new NativeSectionPublicationError('invalid', 'foreign display fragment');
        source.graph.checkIntroductions([...new Set(ids.map((id) => nodes.get(id)!.owner))], grouped);
      },
    },
    completion,
  };
}

/** The graph is presentation-only. Authentication belongs to the two private finalizer callers. */
export function renderNativeSectionRules(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  registered: AngleFragmentRenderer,
  fixedNames: Readonly<Record<string, string>> = {},
  meter?: NativeSectionPublicationMeter,
  extraExplanations: readonly EvidenceRef[] = [],
  sourceContext?: NativeSectionRuleSourceContext,
): NativeSectionRuleRendering {
  const obligations = inspectNativeSectionRules(snapshot, proof, meter, extraExplanations, sourceContext);
  return renderNativeSectionRuleFrame(obligations, registered, fixedNames, meter);
}

/** A conditional presentation projection only. Its model and boundary confer no mathematical authority. */
export function renderNativeSectionRuleFrame(
  obligations: NativeSectionRuleObligations,
  registered: AngleFragmentRenderer,
  fixedNames: Readonly<Record<string, string>> = {},
  meter?: NativeSectionPublicationMeter,
  knownBoundaryPoints: ReadonlySet<string> = new Set(),
): NativeSectionRuleRendering {
  const { snapshot, proof } = obligations;
  if (
    Object.entries(fixedNames).some(
      ([id, name]) => !snapshot.points[id] || (snapshot.points[id].origin === 'given' && snapshot.points[id].name !== name),
    )
  )
    throw new NativeSectionPublicationError('invalid', 'a fixed name changes an original point');
  const { graph, completion } = fragments(obligations, registered, meter, fixedNames);
  const grouping = groupNativeSectionRuleFragments(graph, new Map(proof.applications.map((app) => [app.id, app.rule])), () =>
    meter?.checkpoint(),
  );
  const groups = grouping.groups.map((group) => group.fragmentIds);
  if (groups.length > 4096 || graph.order.length > 32768)
    throw new NativeSectionPublicationError('incomplete', 'the artifact stage budget is exhausted');
  const projected = buildGraphRenderPlan(graph, {
    anchors: new Set(graph.order),
    policy: {
      id: 'native-section-active-ports-v1',
      partition: () => groups,
      priority: (applications) => grouping.rankByFragment.get(applications[0].id)!,
      split: (block) => [block.applications.map((node) => node.id)],
    },
  });
  const plan: NativeSectionRulePlan = {
    ...projected,
    kind: 'native-section-rule-plan',
    rootCompletion: completion.get(obligations.order.at(-1)!)!,
  };
  const sourceScene = proofRenderSource(snapshot, proof).scene;
  // Conditional actions may assume already constructed premise points; the snapshot and proof stay unchanged.
  const scene = knownBoundaryPoints.size
    ? {
        ...sourceScene,
        points: Object.fromEntries(
          Object.entries(sourceScene.points).map(([id, record]) => [
            id,
            record.origin === 'auxiliary' && knownBoundaryPoints.has(id) && !graph.introductions.has(id)
              ? { ...record, origin: 'given' as const, name: fixedNames[id] }
              : record,
          ]),
        ),
      }
    : sourceScene;
  const rendered = renderGraphProof(
    graph,
    scene,
    plan,
    (block, naming) => {
      const nodes = block.applications,
        first = nodes[0];
      const points = new Set<string>(),
        cues = new Map<string, ReturnType<typeof witnessCues>[number]>();
      for (const node of nodes) {
        const context = block.grouped ? naming.forApplication(node.id) : naming;
        for (const point of [...node.points, ...(node.witnesses.points ?? [])]) points.add(point);
        for (const cue of witnessCues(snapshot, context, node.witnesses)) cues.set(stableKey(cue), cue);
      }
      return {
        title: grouping.byFragment.get(first.id)!.title,
        note: grouping.byFragment.get(first.id)!.note,
        lines: nodes.flatMap((node) => node.lines),
        cues: [...cues.values()],
        uses: [...points],
      };
    },
    fixedNames,
  );
  const diagnostics = Object.fromEntries(
    Object.entries(rendered.diagnostics).map(([stage, ids]) => [
      stage,
      ids.flatMap((id) => {
        const node = graph.applications.get(id)!;
        return completion.get(node.owner) === id ? [node.owner] : [];
      }),
    ]),
  );
  const raw = { rendered: { ...rendered, diagnostics }, plan };
  const complete = obligations.sourceContext ? nativeSectionRuleTaskOrder(raw, obligations.sourceContext.task.input!) : raw;
  meter?.artifact(stableKey(complete.rendered));
  return complete;
}

/** Pure shared task-order decoration; identities, port order and mathematical values stay intact. */
export function nativeSectionRuleTaskOrder(
  rendering: NativeSectionRuleRendering,
  input: Pick<SolveInput, 'planeNames' | 'faces'>,
): NativeSectionRuleRendering {
  const taskOrder = (steps: readonly SolutionStep[]) =>
    inTaskPlaneOrder(
      {
        question: '',
        answerTex: '',
        warnings: [],
        cues: [],
        steps: [...steps],
      } satisfies Solution,
      input,
    ).steps;
  return {
    plan: {
      ...rendering.plan,
      blocks: rendering.plan.blocks.map((block) => ({
        ...block,
        applications: block.applications.map((node) => {
          const row = taskOrder([{ id: node.id, title: node.title, lines: [...node.lines], note: node.note, cues: [] }])[0];
          return { ...node, title: row.title, lines: row.lines, note: row.note! };
        }),
      })),
    },
    rendered: { ...rendering.rendered, steps: taskOrder(rendering.rendered.steps) },
  };
}
