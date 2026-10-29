/** Independent reader of the final artifact; no display-node or emitter coverage ledger is accepted. */
import { displayName, escapeName } from '../../math/format';
import { radEq, radMul, radSqrt, type Rad } from '../../math/rad';
import { vEq, vDot, vIsZero, vParallel, vSub } from '../../math/vec3';
import { factKey, stableKey } from '../claim/identity';
import { inspectPrintedProof, DISPLAYED_DERIVATION_CONTRACT, type PresentationRecord } from '../claim/presentationFinalize';
import { readTexQuantity, type NamedQuantity } from '../claim/texArithmetic';
import { claimPoints, resolvePlane } from '../claim/truth';
import type { Claim, EvidenceRef, LineRef } from '../claim/types';
import type { SolutionStep } from '../types';
import { isSectionExplanationProfile, type SectionArtifactAudit, type SectionArtifactInput } from './sectionPublicationTypes';
import {
  inspectNativeSectionRules,
  sectionEvidenceKey,
  sectionOutputRef,
  NativeSectionPublicationError,
  NATIVE_SECTION_RULE_PROFILE,
} from './nativeSectionRuleObligations';
import { SECTION_EXTENSIONS } from './presentationContract';
import { readNativeSectionRuleQuantityArtifact } from './nativeSectionRuleQuantity';
import { createNativeConstructedRuleReadback, type NativeConstructedRuleReadback } from './nativeConstructedRuleAudit';
import { nativeSectionRuleNaming } from './nativeSectionRuleRender';
import { sectionTaskOrderFrame } from './taskOrderFrame';
import { readNativeSectionRuleTrace } from './nativeSectionRuleTrace';

const requireArtifact: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error('Native section artifact: ' + message);
};
const polygonKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
const lineKey = (line: LineRef) => stableKey([...line].sort());
const normalize = (text: string) => text.replace(/\s/g, '').replace(/\^\{2\}/g, '^2');

/* Independent closed prose grammar. It deliberately does not call the template or translation lookup. */
const REASONS: Readonly<Record<string, readonly [string, string][]>> = {
  'source.admit': [
    ['По условию', 'Given'],
    [
      'Рёбра прямоугольного параллелепипеда при одной вершине перпендикулярны; противоположные рёбра равны и параллельны.',
      'The edges of a rectangular box at one vertex are perpendicular; opposite edges are equal and parallel.',
    ],
  ],
  'definition.box': [
    [
      'Рёбра прямоугольного параллелепипеда при одной вершине перпендикулярны; противоположные рёбра равны и параллельны.',
      'The edges of a rectangular box at one vertex are perpendicular; opposite edges are equal and parallel.',
    ],
    [
      'Грани прямоугольного параллелепипеда — прямоугольники; боковые рёбра перпендикулярны плоскостям оснований.',
      'The faces of a rectangular box are rectangles; the lateral edges are perpendicular to the planes of its bases.',
    ],
  ],
  'incidence.definition': [
    [
      'Принадлежность точек и прямых следует из определений плоскостей и построенных точек.',
      'The point and line memberships follow from the definitions of the planes and constructed points.',
    ],
  ],
  'incidence.line-in-plane': [
    ['Прямая через две точки плоскости лежит в этой плоскости.', 'A line through two points of a plane lies in that plane.'],
  ],
  'incidence.noncollinear-plane': [
    [
      'Прямая через две точки плоскости лежит в этой плоскости. Третья точка вне плоскости не может лежать на этой прямой.',
      'The line through two points of a plane lies in that plane. A third point outside the plane cannot lie on this line.',
    ],
  ],
  'metric.pythagoras': [['Треугольник прямоугольный; по теореме Пифагора.', 'The triangle is right-angled; by the Pythagorean theorem.']],
  'metric.pythagoras-leg': [
    [
      'Треугольник прямоугольный; по теореме Пифагора вычитаем квадрат известного катета из квадрата гипотенузы.',
      'The triangle is right-angled; by Pythagoras, subtract the known leg squared from the hypotenuse squared.',
    ],
  ],
  'metric.congruent-right-triangles': [
    [
      'Прямоугольные треугольники равны по двум катетам, поэтому равны и их гипотенузы.',
      'The right triangles are congruent by their two legs, so their hypotenuses are equal too.',
    ],
  ],
  'metric.equal-segment': [['Отрезки равны, поэтому их длины совпадают.', 'The segments are equal, so their lengths coincide.']],
  'perpendicular.plane-direction': [
    [
      'Перпендикуляр к плоскости перпендикулярен направлениям прямых в ней.',
      'A perpendicular to a plane is perpendicular to the directions of its lines.',
    ],
  ],
  'position.native-outside': [
    [
      'У выпуклого многогранника вершина, не принадлежащая грани, лежит вне плоскости этой грани.',
      'A vertex of a convex polyhedron that is not on a face lies outside the plane of that face.',
    ],
  ],
  'section.plane-definition': [
    [
      'Плоскость проходит через определяющие её точки и имеет заданные направления.',
      'The plane passes through its defining points and has the specified directions.',
    ],
  ],
  'section.native-face': [
    [
      'Вершины грани принадлежат её плоскости; грань является выпуклым многоугольником.',
      'The face vertices lie in its plane; the face is a convex polygon.',
    ],
  ],
  'section.direction-contained': [
    ['Вектор вдоль прямой в плоскости параллелен этой плоскости.', 'A vector along a line in a plane is parallel to that plane.'],
  ],
  'section.parallel-membership': [
    ['Эта параллель через точку плоскости лежит в ней.', 'This parallel through a point of the plane lies in it.'],
  ],
  'section.parallelogram': [
    [
      'Равные сонаправленные противоположные стороны невырожденного четырёхугольника определяют параллелограмм; обе пары его противоположных сторон равны и параллельны.',
      'Equal, equally directed opposite sides of a nondegenerate quadrilateral determine a parallelogram; both pairs of its opposite sides are equal and parallel.',
    ],
    [
      'Обе пары противоположных сторон выпуклого четырёхугольника параллельны.',
      'Both pairs of opposite sides of the convex quadrilateral are parallel.',
    ],
  ],
  'section.shape': [],
  'section.boundary': [
    [
      'На каждой пересечённой грани лежит полный отрезок сечения. Их замкнутый контур даёт всё сечение Σ.',
      'Each intersected face carries a complete section segment. Their closed contour gives the whole section Σ.',
    ],
    [
      'Секущая плоскость проходит через три неколлинеарные вершины указанной грани и совпадает с её плоскостью. Выпуклость многогранника гарантирует, что сечение является всей этой гранью.',
      'The cutting plane contains three noncollinear vertices of this face and coincides with its plane. Convexity of the polyhedron ensures that the section is the whole face.',
    ],
  ],
  'area.right-triangle': [
    [
      'Катеты перпендикулярны, поэтому площадь треугольника равна половине их произведения.',
      'The legs are perpendicular, so the triangle’s area is half their product.',
    ],
  ],
  'area.heron': [],
  'section.polygon-partition': [
    [
      'Диагонали выпуклого многоугольника разбивают его на указанные выпуклые части без перекрытий и пропусков; площадь многоугольника равна сумме их площадей.',
      'Diagonals partition the convex polygon into the indicated convex pieces without overlaps or gaps; its area is the sum of their areas.',
    ],
  ],
  'section.area-fan': [
    [
      'Диагонали выпуклого многоугольника разбивают его на указанные треугольники без перекрытий и пропусков; складываем их площади.',
      'Diagonals partition the convex polygon into the indicated triangles without overlaps or gaps; add their areas.',
    ],
    ['Контур является этим треугольником; его площадь найдена.', 'The outline is this triangle; its area is found.'],
  ],
  'section.area-partition': [
    [
      'Диагонали выпуклого многоугольника разбивают его на указанные выпуклые части без перекрытий и пропусков; площадь многоугольника равна сумме их площадей.',
      'Diagonals partition the convex polygon into the indicated convex pieces without overlaps or gaps; its area is the sum of their areas.',
    ],
  ],
  'section.area-rectangle': [
    [
      'Площадь прямоугольника равна произведению длин двух смежных сторон.',
      'The area of a rectangle equals the product of two adjacent side lengths.',
    ],
  ],
  'section.area-goal': [
    [
      'Замкнутый контур является полным сечением; найденная площадь многоугольника даёт площадь сечения.',
      'The closed outline is the complete section; the polygon area found is therefore the section area.',
    ],
  ],
};

/* The same box reasons worded for a cube; accepted only when the three authored edges are equal. */
const CUBE_EDGES: [string, string] = [
  'Рёбра куба при одной вершине перпендикулярны; противоположные рёбра равны и параллельны.',
  'The edges of a cube at one vertex are perpendicular; opposite edges are equal and parallel.',
];
const CUBE_REASONS: Readonly<Record<string, readonly [string, string][]>> = {
  'source.admit': [CUBE_EDGES],
  'definition.box': [
    CUBE_EDGES,
    [
      'Грани куба — квадраты; боковые рёбра перпендикулярны плоскостям оснований.',
      'The faces of a cube are squares; the lateral edges are perpendicular to the planes of its bases.',
    ],
  ],
};

function permutations(cycle: readonly string[]): readonly (readonly string[])[] {
  return [cycle, [...cycle].reverse()].flatMap((direction) =>
    direction.map((_, at) => [...direction.slice(at), ...direction.slice(0, at)]),
  );
}

function mathematicalRows(
  steps: readonly SolutionStep[],
): readonly { readonly text: string; readonly step: SolutionStep; readonly fragments: readonly SolutionStep[] }[] {
  const rows: { text: string; step: SolutionStep; fragments: SolutionStep[] }[] = [];
  for (const step of steps)
    for (const raw of step.lines) {
      if (/^\\qquad\{\}\s*[+]|^\\qquad\{\}\\cup /.test(raw)) {
        requireArtifact(rows.length > 0, 'orphan formula continuation');
        rows[rows.length - 1].text += raw.replace(/^\\qquad\{\}\s*/, '');
        rows[rows.length - 1].fragments.push(step);
        continue;
      }
      const aligned = /^\\begin\{aligned\}([\s\S]+)\\end\{aligned\}$/.exec(raw);
      const text = aligned ? aligned[1].replaceAll('\\\\', '').replaceAll('&', '').replaceAll('\\quad', '') : raw;
      for (const clause of text.split(/,\\quad\s*/)) rows.push({ text: clause.trim(), step, fragments: [step] });
    }
  return rows;
}

export function auditNativeSectionRuleArtifact(input: SectionArtifactInput): SectionArtifactAudit {
  if (input.profile !== undefined && !isSectionExplanationProfile(input.profile))
    return { ok: false, stage: 'profile', reason: 'Unknown section explanation profile' };
  let obligations: ReturnType<typeof inspectNativeSectionRules>;
  try {
    const archive = new Map(input.proof.applications.map((app) => [app.id, app])),
      offered = new Map<string, EvidenceRef>();
    // Addresses only propose extra obligations; original checks and literal readback must prove every port.
    for (const block of input.rulePlan?.blocks ?? [])
      for (const fragment of block.applications) {
        input.meter?.checkpoint();
        const match = /^output-(0|[1-9][0-9]*)$/.exec(fragment.role);
        if (!match) continue;
        const owner = archive.get(fragment.owner),
          slot = Number(match[1]);
        requireArtifact(owner && Number.isSafeInteger(slot) && owner.outputs[slot], 'a row offers a foreign output address');
        const reference = sectionOutputRef(owner, slot);
        offered.set(sectionEvidenceKey(reference), reference);
      }
    obligations = inspectNativeSectionRules(input.snapshot, input.proof, input.meter, [...offered.values()], input.sourceContext);
  } catch (error) {
    if (error instanceof NativeSectionPublicationError && error.kind === 'incomplete') throw error;
    return { ok: false, stage: 'profile', reason: error instanceof Error ? error.message : String(error) };
  }
  try {
    const { snapshot, proof, rendered } = input;
    const root = obligations.output(proof.root);
    requireArtifact(root.kind === 'section-area-sq' && typeof input.solution.answerTex === 'string', 'missing section answer');
    const dimensional =
      input.quantityContext &&
      readNativeSectionRuleQuantityArtifact({
        ...input.quantityContext,
        solution: input.solution,
        locale: input.locale,
        areaSquared: root.value,
      });
    requireArtifact(
      !dimensional || dimensional.status === 'supported',
      dimensional?.status === 'unsupported' ? dimensional.reason : 'unread quantity convention',
    );
    const solution = dimensional?.status === 'supported' ? { ...input.solution, ...dimensional.mathematical } : input.solution;
    const readback = readNativeSectionRuleFrame({ ...input, solution }, obligations);
    const answer = /^S\s*=\s*(.+)$/.exec(solution.answerTex!);
    const value = answer && readTexQuantity(answer[1]);
    requireArtifact(
      value && radEq(radMul(value.value, value.value), root.value) && radSqrt(root.value) && radEq(value.value, radSqrt(root.value)!),
      'wrong section answer or restored unit',
    );
    const observations = inspectPrintedProof(proof, { solution, rendered }, snapshot, SECTION_EXTENSIONS);
    requireArtifact(observations.gaps.length === 0, 'the displayed derivation observations have gaps: ' + observations.gaps.join('; '));
    const derivation: PresentationRecord = {
      ...observations,
      contract: DISPLAYED_DERIVATION_CONTRACT,
      semantics: { contract: 'independently-checked-artifact-v1', profile: NATIVE_SECTION_RULE_PROFILE },
    };
    return {
      ok: true,
      profile: NATIVE_SECTION_RULE_PROFILE,
      publication: 'checked-artifact-only',
      totality: 'not-claimed',
      strictComplete: true,
      ...readback,
      derivation,
    };
  } catch (error) {
    if (error instanceof NativeSectionPublicationError && error.kind === 'incomplete') throw error;
    return { ok: false, stage: 'artifact', reason: error instanceof Error ? error.message : String(error) };
  }
}

export type NativeSectionRuleReadback = Pick<
  Extract<SectionArtifactAudit, { ok: true }>,
  'coverage' | 'extraExplanationRefs' | 'sourceDimensionRefs' | 'unsupported'
>;
/** Pure row readback; callers must authenticate source/program and explicitly bind any external boundary. */
export function readNativeSectionRuleFrame(
  input: SectionArtifactInput,
  obligations: ReturnType<typeof inspectNativeSectionRules>,
  boundary?: { readonly external: ReadonlySet<string>; readonly root: import('../claim/types').EvidenceRef },
): NativeSectionRuleReadback {
  const { snapshot, proof, solution, rendered, locale } = input;
  const localeIndex = locale === 'ru' ? 0 : 1;
  requireArtifact(locale === 'ru' || locale === 'en', 'unknown locale');
  const rootClaim = obligations.output(proof.root);
  const taskFrame =
    obligations.sourceContext && 'cycle' in rootClaim
      ? sectionTaskOrderFrame(obligations.sourceContext.task.input!, snapshot, proof.points, rootClaim.cycle)
      : undefined;
  requireArtifact(!obligations.sourceContext || taskFrame, 'missing current section lettering frame');
  const expectedNames = nativeSectionRuleNaming(snapshot, proof, taskFrame?.fixedNames).names;
  requireArtifact(stableKey(rendered.names) === stableKey(expectedNames), 'authored or current constructed names changed');
  const trace = readNativeSectionRuleTrace(input, obligations, boundary);
  const introductionStages = new Map(
    proof.applications.flatMap((app) => app.introduces.map((point) => [point, trace.completion.get(app.id)?.stage] as const)),
  );
  const boundaryPoints = new Set<string>();
  if (boundary)
    for (const app of proof.applications)
      for (const [output, claim] of app.outputs.entries())
        if (boundary.external.has(sectionEvidenceKey(sectionOutputRef(app, output))))
          claimPoints(snapshot, claim).forEach((point) => boundaryPoints.add(point));
  const pointAvailableAt = (point: string, stage: string) => {
    if (snapshot.points[point]?.origin === 'given' || boundaryPoints.has(point)) return true;
    const introduction = introductionStages.get(point);
    return !!introduction && (introduction === stage || trace.stageAncestors.get(stage)?.has(introduction));
  };
  let readingStages: readonly string[] = [];
  const ownerFragments = new Map([...trace.byOwner].map(([id, fragments]) => [id, fragments.map((fragment) => fragment.step)]));
  const witnessClaimsByStage = new Map<string, Claim[]>();
  const tokenToPoint = new Map(Object.entries(rendered.names).map(([id, name]) => [escapeName(name), id]));
  const tokens = [...tokenToPoint.keys()].sort((a, b) => b.length - a.length);
  const points = (text: string): string[] => {
    const result: string[] = [];
    for (let at = 0; at < text.length;) {
      const found = tokens.find((token) => text.startsWith(token, at) && !(text[at + token.length] === '_' && !token.includes('_')));
      requireArtifact(found, 'unknown point in ' + text);
      const id = tokenToPoint.get(found)!;
      requireArtifact(
        readingStages.every((stage) => pointAvailableAt(id, stage)),
        'a printed point precedes its introduction',
      );
      result.push(id);
      at += found.length;
    }
    return result;
  };
  const segment = (text: string): LineRef => {
    const ids = points(text);
    requireArtifact(ids.length === 2 && ids[0] !== ids[1], 'invalid named segment');
    return ids as unknown as LineRef;
  };
  const plane = (text: string): string => {
    const ids = points(text);
    const found = Object.entries(snapshot.planes).filter(
      ([, plane]) => 'triple' in plane && stableKey(plane.displayOrder ?? plane.triple) === stableKey(ids),
    );
    requireArtifact(found.length === 1, 'unknown or changed plane writing order');
    return found[0][0];
  };
  const texPoint = (id: string) => escapeName(rendered.names[id]);
  const texLine = (line: LineRef) => line.map(texPoint).join('');
  const direct = new Set<string>();
  const requiredKeys = new Set(obligations.required.map(sectionEvidenceKey));
  const extraPrinted = new Map(obligations.extra.map((ref) => [sectionEvidenceKey(ref), ref]));
  let scalarChains = 0,
    relationClauses = 0,
    contourDefinitions = 0;
  for (const id of obligations.order) {
    const app = obligations.archive.get(id)!;
    input.meter?.checkpoint();
    const ownSteps = ownerFragments.get(app.id)!;
    const rows = mathematicalRows(ownSteps);
    const allowedRefs = [...app.premises, ...(obligations.active.get(app.id) ?? []), ...(obligations.explanatory.get(app.id) ?? [])];
    const allowedClaims = [...allowedRefs.map(obligations.output), ...app.outputs];
    const dimension = obligations.dimensions.get(app.id);
    if (dimension) allowedClaims.push(dimension.axis);
    const sourceTriple = obligations.sourceConsequences.get(app.id);
    const sourceClaim: Claim | undefined = sourceTriple && { kind: 'noncollinear', triangle: sourceTriple };
    if (sourceClaim) allowedClaims.push(sourceClaim);
    const allowed = new Set(allowedClaims.map(factKey)),
      written = new Set<string>();
    const writtenAt = new Map<string, number>();
    let position = 0;
    let currentFragments: readonly SolutionStep[] = [];
    const readByFragment = new Map<string, Set<string>>();
    const numericByFragment = new Map<string, { readonly fact: string; readonly lhs: string }[]>();
    const consumedRefs = [
      ...app.premises,
      ...(obligations.explanatory.get(app.id) ?? []),
      ...(dimension?.equality ? [dimension.equality] : []),
    ];
    const requireAvailable = (claim: Claim) => {
      const key = factKey(claim),
        matching = consumedRefs.filter((reference) => reference.fact === key),
        derived = app.outputs.some((output) => factKey(output) === key);
      for (const step of currentFragments) {
        const fragment = trace.byId.get(step.id)!;
        if (fragment.role === 'original-dimension' && dimension && key === factKey(dimension.axis)) continue;
        for (const reference of matching.length ? matching : derived ? consumedRefs : [])
          requireArtifact(trace.precedes(reference, fragment), 'a parsed claim precedes its actual producer completion');
      }
    };
    const record = (claim: Claim) => {
      const key = factKey(claim);
      requireArtifact(allowed.has(key), 'a printed relation has no concrete owner port or premise');
      requireAvailable(claim);
      for (const [slot, output] of app.outputs.entries())
        if (factKey(output) === key) {
          const ref = sectionOutputRef(app, slot);
          if (!requiredKeys.has(sectionEvidenceKey(ref))) extraPrinted.set(sectionEvidenceKey(ref), ref);
        }
      for (const fragment of currentFragments) {
        const facts = readByFragment.get(fragment.id) ?? new Set<string>();
        facts.add(key);
        readByFragment.set(fragment.id, facts);
      }
      written.add(key);
      if (!writtenAt.has(key)) writtenAt.set(key, position);
      relationClauses++;
    };
    const acceptedNotes = (REASONS[app.rule] ?? []).map((pair) => pair[localeIndex]);
    const figure = snapshot.figure;
    if (figure?.kind === 'box' && figure.edges.every((edge) => radEq(edge, figure.edges[0])))
      acceptedNotes.push(...(CUBE_REASONS[app.rule] ?? []).map((pair) => pair[localeIndex]));
    if (app.rule === 'section.polygon-partition' || app.rule === 'section.area-partition')
      acceptedNotes.push(
        locale === 'ru'
          ? 'Внутренние области указанных частей не пересекаются; вместе части составляют весь многоугольник.'
          : 'The interiors of the displayed parts are disjoint, and together the parts form the whole polygon.',
      );
    if (app.binding.kind === 'section.shape') {
      const label = app.binding.cycle.map((id) => displayName(rendered.names[id])).join('');
      acceptedNotes.push(
        locale === 'ru'
          ? 'В параллелограмме достаточно одного прямого угла, чтобы все углы были прямыми. ' + label + ' — прямоугольник.'
          : 'One right angle in a parallelogram makes all its angles right. ' + label + ': rectangle.',
      );
    }
    const scalarObjects = new Map<string, { readonly value: NamedQuantity; readonly claims: readonly Claim[] }>();
    const addQuantity = (label: string, value: Rad, claim: Claim) => {
      const known = scalarObjects.get(label);
      requireArtifact(!known || radEq(known.value.squared, value), 'ambiguous equal-named quantity');
      scalarObjects.set(label, { value: { squared: value }, claims: [...(known?.claims ?? []), claim] });
    };
    for (const claim of allowedClaims) {
      if (claim.kind === 'length-sq')
        for (const edge of [claim.segment, [...claim.segment].reverse() as unknown as LineRef])
          addQuantity(texLine(edge), claim.value, claim);
      if (claim.kind === 'triangle-area-sq' || claim.kind === 'polygon-area-sq' || claim.kind === 'section-area-sq')
        for (const cycle of permutations(claim.kind === 'triangle-area-sq' ? claim.triangle : claim.cycle))
          addQuantity('S_{' + cycle.map(texPoint).join('') + '}', claim.value, claim);
    }
    const scalarAliases = new Map<string, NamedQuantity>();
    const scalarAliasClaims = new Map<string, readonly Claim[]>();
    if (app.binding.kind === 'area.heron') {
      const b = app.binding,
        triangle = b.triangle;
      const labels = triangle.map((id, at) => displayName(rendered.names[id]) + displayName(rendered.names[triangle[(at + 1) % 3]]));
      acceptedNotes.push(
        locale === 'ru'
          ? 'Обозначим x=' +
              labels[0] +
              '², y=' +
              labels[1] +
              '², z=' +
              labels[2] +
              '². Записываем формулу Герона через квадраты длин сторон и подставляем найденные значения.'
          : 'Let x=' +
              labels[0] +
              '², y=' +
              labels[1] +
              '², z=' +
              labels[2] +
              '². Write Heron’s formula in terms of squared side lengths and substitute the values found.',
      );
      ['x', 'y', 'z'].forEach((symbol, at) => {
        const key = texLine([triangle[at], triangle[(at + 1) % 3]]),
          value = scalarObjects.get(key)!.value.squared;
        scalarAliases.set(symbol, { squared: radMul(value, value), length: value });
        scalarAliasClaims.set(symbol, scalarObjects.get(key)!.claims);
      });
    }
    const scalarNames = [...scalarObjects.keys()].sort((a, b) => b.length - a.length);
    const readNumber = (text: string): ReturnType<typeof readTexQuantity> => {
      let transformed = text;
      const quantities = new Map<string, NamedQuantity>();
      scalarNames.forEach((name, at) => {
        const symbol = 'q_{' + at + '}';
        if (transformed.includes(name)) {
          transformed = transformed.split(name).join(symbol);
          quantities.set(symbol, scalarObjects.get(name)!.value);
          scalarObjects.get(name)!.claims.forEach(requireAvailable);
        }
      });
      if (app.rule === 'area.heron') transformed = transformed.replace(/([xyz])([xyz])/g, '$1\\cdot $2');
      return readTexQuantity(transformed, (name) => {
        scalarAliasClaims.get(name)?.forEach(requireAvailable);
        return quantities.get(name) ?? scalarAliases.get(name) ?? extension?.aliases.get(name) ?? null;
      });
    };
    const extension: NativeConstructedRuleReadback | null = obligations.sourceContext
      ? createNativeConstructedRuleReadback({
          snapshot,
          app,
          inputs: app.premises.map(obligations.output),
          allowedClaims,
          activeClaims: (obligations.active.get(app.id) ?? []).map(obligations.output),
          names: rendered.names,
          locale,
          rows: rows.map(({ text, step }) => ({ text, role: trace.byId.get(step.id)!.role, note: step.note ?? '', fragmentId: step.id })),
          points,
          segment,
          plane,
          texPoint,
          texLine,
          normalize,
          readNumber,
          record,
          require: requireArtifact,
        })
      : null;
    acceptedNotes.push(...(extension?.reasons ?? []));
    const sourceReason =
      locale === 'ru'
        ? 'Вершина выпуклого параллелепипеда не лежит внутри отрезка между двумя другими его точками. Поэтому три указанные различные вершины неколлинеарны.'
        : 'A vertex of a convex box does not lie inside a segment joining two other points of the box. Therefore the three indicated distinct vertices are noncollinear.';
    requireArtifact(
      ownSteps.every(
        (step) =>
          acceptedNotes.includes(step.note ?? '') ||
          (sourceClaim && trace.byId.get(step.id)!.role === 'source-noncollinear' && step.note === sourceReason),
      ),
      'unread or changed localized theorem reason for ' + app.rule,
    );
    const boundaryChords = new Set<number>();
    let congruentAngles = false;
    for (const { text: clause, step, fragments } of rows) {
      currentFragments = fragments;
      readingStages = fragments.map((fragment) => trace.byId.get(fragment.id)!.stage);
      input.meter?.checkpoint();
      position++;
      if (
        extension?.readClause(
          clause,
          trace.byId.get(step.id)!.role,
          trace.byId.get(step.id)!.expected && obligations.output(trace.byId.get(step.id)!.expected!),
        )
      )
        continue;
      const labeled = /^(.+?)\\;\\text\{(.+)\}$/.exec(clause);
      if (labeled) {
        const cycle = points(labeled[1]),
          label = labeled[2];
        if (label === (locale === 'ru' ? 'выпуклый многоугольник' : 'convex polygon')) record({ kind: 'convex-polygon', cycle });
        else {
          const property =
            label === (locale === 'ru' ? 'прямоугольник' : 'rectangle')
              ? 'rectangle'
              : label === (locale === 'ru' ? 'параллелограмм' : 'parallelogram')
                ? 'parallelogram'
                : null;
          requireArtifact(property, 'unknown shape label');
          record({ kind: 'shape', cycle, property });
        }
        continue;
      }
      const vector = /^\\overrightarrow\{(.+)\}(=|\\parallel|\\perp)\s*\\overrightarrow\{(.+)\}$/.exec(clause);
      if (vector) {
        record({
          kind:
            vector[2] === '=' ? 'equal-directed-segments' : vector[2] === '\\parallel' ? 'parallel-directions' : 'orthogonal-directions',
          first: segment(vector[1]),
          second: segment(vector[3]),
        });
        continue;
      }
      const direction = /^\\overrightarrow\{(.+)\}\\parallel \((.+)\)$/.exec(clause);
      if (direction) {
        record({ kind: 'direction-in-plane', line: segment(direction[1]), plane: plane(direction[2]) });
        continue;
      }
      const contour = /^\\Sigma=(.+)$/.exec(clause);
      if (contour) {
        const cycle = points(contour[1]);
        const boundaries = allowedClaims.filter(
          (claim): claim is Extract<Claim, { kind: 'section-boundary' }> =>
            claim.kind === 'section-boundary' && polygonKey(claim.cycle) === polygonKey(cycle),
        );
        requireArtifact(
          boundaries.length > 0 && boundaries.every((claim) => claim.plane === boundaries[0].plane),
          'a contour has no actual boundary port',
        );
        record(boundaries[0]);
        if (app.rule === 'section.boundary') contourDefinitions++;
        continue;
      }
      if (clause.includes('\\cup')) {
        const split = clause.split('=');
        requireArtifact(split.length === 2, 'unread polygon union');
        const claim: Claim = {
          kind: 'polygon-partition',
          cycle: points(split[0]),
          parts: split[1].split('\\cup').map((part) => points(part.trim())),
        };
        record(claim);
        continue;
      }
      // A point off a line is written bare, `C\notin AB`; membership of a plane keeps its brackets.
      const offLine = /^(.+?)\\notin\s*([^()\s]+)$/.exec(clause);
      if (offLine) {
        const ids = points(offLine[2]),
          left = points(offLine[1]);
        requireArtifact(ids.length === 2 && left.length === 1, 'noncollinearity needs one excluded point and a named line');
        record({ kind: 'noncollinear', triangle: [ids[0], ids[1], left[0]] });
        continue;
      }
      const relation = /^(.+?)\\(subset|perp|notin|in)\s*\((.+)\)$/.exec(clause);
      if (relation) {
        const ids = points(relation[3]);
        if (relation[2] === 'in' || relation[2] === 'notin') {
          const left = points(relation[1]);
          requireArtifact(left.length === 1, 'membership needs one point');
          record({ kind: relation[2] === 'in' ? 'in-plane' : 'not-in-plane', point: left[0], plane: plane(relation[3]) });
        } else if (relation[2] === 'subset' && ids.length !== 3) {
          requireArtifact(app.binding.kind === 'section.boundary', 'a face chord has no boundary producer');
          const b = app.binding,
            edge = segment(relation[1]);
          const at = b.cycle.findIndex((point, i) => lineKey([point, b.cycle[(i + 1) % b.cycle.length]]) === lineKey(edge));
          requireArtifact(at >= 0 && polygonKey(ids) === polygonKey(b.faces[at]), 'wrong native face chord');
          boundaryChords.add(at);
        } else
          record({
            kind: relation[2] === 'subset' ? 'line-in-plane' : 'line-perp-plane',
            line: segment(relation[1]),
            plane: plane(relation[3]),
          });
        continue;
      }
      const angle = /^\\angle\s*(.+?)=\\angle\s*(.+?)=90\^\\circ$/.exec(clause);
      if (angle) {
        requireArtifact(app.binding.kind === 'metric.congruent-right-triangles', 'an angle equation has no congruence owner');
        const first = points(angle[1].trim()),
          second = points(angle[2].trim());
        const matches = (actual: readonly string[], expected: readonly string[]) =>
          actual.length === 3 && actual[1] === expected[0] && lineKey([actual[0], actual[2]]) === lineKey([expected[1], expected[2]]);
        requireArtifact(
          (matches(first, app.binding.first) && matches(second, app.binding.second)) ||
            (matches(second, app.binding.first) && matches(first, app.binding.second)),
          'the displayed right angles change the actual triangle roles',
        );
        for (const triple of [first, second])
          record({ kind: 'orthogonal-directions', first: [triple[1], triple[0]], second: [triple[1], triple[2]] });
        congruentAngles = true;
        continue;
      }
      const terms = clause.split('=').map((term) => term.trim());
      if (terms.length === 2) {
        const matches = (text: string, line: LineRef) =>
          normalize(text) === normalize(texLine(line)) || normalize(text) === normalize(texLine([line[1], line[0]]));
        const equality = allowedClaims.find(
          (claim): claim is Extract<Claim, { kind: 'equal-length' }> =>
            claim.kind === 'equal-length' &&
            ((matches(terms[0], claim.first) && matches(terms[1], claim.second)) ||
              (matches(terms[1], claim.first) && matches(terms[0], claim.second))),
        );
        if (equality) {
          record(equality);
          continue;
        }
      }
      requireArtifact(terms.length >= 2, 'unread mathematical clause ' + clause);
      const values = terms.map((term) => readNumber(term));
      requireArtifact(
        values.every((value) => value !== null) && values.every((value) => radEq(value!.value, values[0]!.value)),
        'false or unread scalar equation ' + clause,
      );
      scalarChains++;
      const lhs = terms[0].replace(/\^\{?2\}?$/, '');
      const object = scalarObjects.get(lhs);
      if (object) {
        object.claims.forEach(record);
        // A literal must conclude this same object equation, not another clause in the fragment.
        const literal = readTexQuantity(terms.at(-1)!);
        if (literal && radEq(literal.value, values[0]!.value))
          for (const fragment of currentFragments) {
            const known = numericByFragment.get(fragment.id) ?? [];
            known.push(...object.claims.map((claim) => ({ fact: factKey(claim), lhs: normalize(terms[0]) })));
            numericByFragment.set(fragment.id, known);
          }
        if (step.note === (locale === 'ru' ? 'По условию' : 'Given'))
          requireArtifact(dimension && lhs === texLine(dimension.axis.segment), 'a derived edge is labelled as an original given');
      }
    }
    extension?.validate();
    const ownFragments = trace.byOwner.get(app.id)!;
    const mandatory = [
      ...app.premises.map((_, i) => 'premise-' + i),
      ...(obligations.active.get(app.id) ?? []).map((ref) => 'output-' + ref.output),
      ...(obligations.explanatory.get(app.id) ?? []).map((_, i) => 'explanation-' + i),
    ];
    if (sourceClaim) mandatory.push('source-noncollinear');
    if (dimension) mandatory.push('original-dimension', ...(dimension.equality ? ['edge-transfer'] : []));
    if (app.binding.kind === 'section.boundary') mandatory.push(...app.binding.faces.map((_, i) => 'face-chord-' + i));
    for (const role of mandatory)
      requireArtifact(
        ownFragments.some((fragment) => fragment.role === role),
        'missing actual addressed rule role ' + role,
      );
    for (const fragment of ownFragments) {
      if (!fragment.expected) continue;
      requireArtifact(readByFragment.get(fragment.step.id)?.has(fragment.expected.fact), 'an addressed row does not state its actual port');
      const claim = obligations.output(fragment.expected);
      if (
        claim.kind === 'length-sq' ||
        claim.kind === 'triangle-area-sq' ||
        claim.kind === 'polygon-area-sq' ||
        claim.kind === 'section-area-sq'
      ) {
        requireArtifact(
          numericByFragment.get(fragment.step.id)?.some((quantity) => quantity.fact === fragment.expected!.fact),
          'an addressed scalar port omits its exact numeric value',
        );
      }
    }
    for (const producer of obligations.dependencies.get(app.id)!) {
      const reference = [
        ...app.premises,
        ...(obligations.explanatory.get(app.id) ?? []),
        ...(dimension?.equality ? [dimension.equality] : []),
      ].find((ref) => ref.app === producer);
      requireArtifact(reference, 'unread explanatory dependency');
      const target = ownFragments.find(
        (fragment) => fragment.expected?.app === producer || (fragment.role === 'edge-transfer' && dimension?.equality?.app === producer),
      );
      requireArtifact(target && trace.precedes(reference, target), 'a concrete producer does not complete before its consumed role');
    }
    for (const ref of [...app.premises, ...(obligations.active.get(app.id) ?? []), ...(obligations.explanatory.get(app.id) ?? [])])
      requireArtifact(written.has(ref.fact), 'missing actual rule role or active output: ' + app.rule + ':' + obligations.output(ref).kind);
    const rolePositions = app.premises.map((ref) => writtenAt.get(ref.fact)!);
    requireArtifact(
      rolePositions.every((at, role) => role === 0 || at >= rolePositions[role - 1]),
      'the displayed ordered premise roles are changed',
    );
    for (const ref of obligations.active.get(app.id) ?? []) {
      const claim = obligations.output(ref),
        at = writtenAt.get(ref.fact)!;
      const scalar =
        claim.kind === 'length-sq' ||
        claim.kind === 'triangle-area-sq' ||
        claim.kind === 'polygon-area-sq' ||
        claim.kind === 'section-area-sq';
      requireArtifact(
        rolePositions.every((prior) => (scalar ? prior <= at : prior < at)),
        'an active output precedes its displayed rule roles',
      );
    }
    for (const ref of obligations.active.get(app.id) ?? []) direct.add(sectionEvidenceKey(ref));
    if (dimension) {
      const axis = texLine(dimension.axis.segment);
      requireArtifact(
        ownFragments.some(
          (fragment) =>
            fragment.role === 'original-dimension' &&
            fragment.step.note === (locale === 'ru' ? 'По условию' : 'Given') &&
            numericByFragment
              .get(fragment.step.id)
              ?.some((quantity) => quantity.fact === factKey(dimension.axis) && quantity.lhs === normalize(axis)),
        ),
        'missing original axis dimension source',
      );
      if (dimension.equality)
        requireArtifact(
          ownFragments.some((fragment) => fragment.role === 'edge-transfer' && trace.precedes(dimension.equality!, fragment)),
          'source edge transfer lacks its retained equality',
        );
    }
    if (app.binding.kind === 'section.boundary')
      requireArtifact(boundaryChords.size === app.binding.cycle.length, 'the complete native face contour is not explained');
    if (app.binding.kind === 'section.parallelogram' && app.premises.length === 1) {
      const noncollinear = obligations.explanatory.get(app.id)?.[0];
      const noncollinearFact = noncollinear?.fact ?? (sourceClaim && factKey(sourceClaim));
      const firstResult = Math.min(...(obligations.active.get(app.id) ?? []).map((ref) => writtenAt.get(ref.fact)!));
      requireArtifact(
        noncollinearFact && writtenAt.get(noncollinearFact)! < firstResult,
        'parallelogram nondegeneracy follows its conclusion',
      );
    }
    if (sourceClaim) {
      const sourceRows = ownFragments.filter((fragment) => fragment.role === 'source-noncollinear');
      requireArtifact(
        sourceRows.length === 1 && readByFragment.get(sourceRows[0].step.id)?.has(factKey(sourceClaim)),
        'missing native-vertex noncollinearity lemma',
      );
      const firstResult = Math.min(...(obligations.active.get(app.id) ?? []).map((ref) => writtenAt.get(ref.fact)!));
      requireArtifact(writtenAt.get(factKey(sourceClaim))! < firstResult, 'native-vertex noncollinearity follows its conclusion');
      requireArtifact(
        new Set(sourceTriple).size === 3 &&
          snapshot.figure?.kind === 'box' &&
          sourceTriple!.every((id) => snapshot.figure?.kind === 'box' && [...snapshot.figure.bottom, ...snapshot.figure.top].includes(id)),
        'foreign native-vertex lemma',
      );
    }
    const cleanRows = rows.map(({ text }) => normalize(text));
    const hasLaw = (law: string) => cleanRows.includes(normalize(law));
    const b = app.binding;
    if (b.kind === 'metric.pythagoras')
      requireArtifact(
        hasLaw(texLine([b.a, b.b]) + '^2=' + texLine([b.at, b.a]) + '^2+' + texLine([b.at, b.b]) + '^2'),
        'missing actual Pythagorean leg roles',
      );
    if (b.kind === 'metric.pythagoras-leg')
      requireArtifact(
        hasLaw(texLine([b.at, b.b]) + '^2=' + texLine([b.a, b.b]) + '^2-' + texLine([b.at, b.a]) + '^2'),
        'missing actual Pythagorean subtraction roles',
      );
    if (b.kind === 'metric.congruent-right-triangles') {
      const [o, a, c] = b.first,
        [p, u, v] = b.second;
      requireArtifact(
        congruentAngles &&
          // A leg the triangles share is one segment; no row says that it equals itself.
          (lineKey([o, a]) === lineKey([p, u]) || hasLaw(texLine([o, a]) + '=' + texLine([p, u]))) &&
          (lineKey([o, c]) === lineKey([p, v]) || hasLaw(texLine([o, c]) + '=' + texLine([p, v]))) &&
          hasLaw(texLine([a, c]) + '=' + texLine([u, v])),
        'missing actual SAS leg, angle or hypotenuse correspondence',
      );
    }
    if (b.kind === 'metric.equal-segment')
      requireArtifact(
        cleanRows.some((row) => row.startsWith(normalize(texLine(b.second) + '=' + texLine(b.first) + '=')) && row.split('=').length === 3),
        'missing actual known-length transfer roles',
      );
    if (b.kind === 'area.heron')
      requireArtifact(
        permutations(b.triangle).some((triangle) => hasLaw('16S_{' + triangle.map(texPoint).join('') + '}^2=2xy+2yz+2zx-x^2-y^2-z^2')),
        'missing Heron law with all three source sides',
      );
    if (b.kind === 'area.right-triangle') {
      const ends = b.triangle.filter((point) => point !== b.rightVertex);
      requireArtifact(
        permutations(b.triangle).some((triangle) =>
          hasLaw(
            'S_{' +
              triangle.map(texPoint).join('') +
              '}=\\dfrac{' +
              texLine([b.rightVertex, ends[0]]) +
              '\\cdot ' +
              texLine([b.rightVertex, ends[1]]) +
              '}2',
          ),
        ),
        'missing actual right-triangle leg product',
      );
    }
    if (b.kind === 'section.area-rectangle')
      requireArtifact(
        hasLaw(
          'S_{' + b.cycle.map(texPoint).join('') + '}=' + texLine([b.cycle[0], b.cycle[1]]) + '\\cdot ' + texLine([b.cycle[1], b.cycle[2]]),
        ),
        'missing actual adjacent-side area product',
      );
    const witnessClaims = allowedClaims.filter((claim) => written.has(factKey(claim)));
    for (const fragment of ownFragments) {
      const previous = witnessClaimsByStage.get(fragment.stage) ?? [];
      witnessClaimsByStage.set(fragment.stage, [...previous, ...witnessClaims]);
    }
    for (const step of ownSteps)
      for (const claim of allowedClaims.filter((claim) => written.has(factKey(claim)))) {
        for (const point of claimPoints(snapshot, claim))
          requireArtifact(
            step.cues.some(
              (cue) => cue.kind === 'point' && vEq(cue.at, proof.points[point]) && cue.label === displayName(rendered.names[point]),
            ),
            'missing or foreign finite point witness',
          );
        const segments: LineRef[] = [];
        if ('line' in claim && Array.isArray(claim.line)) segments.push(claim.line);
        if (claim.kind === 'length-sq') segments.push(claim.segment);
        if (
          claim.kind === 'parallel-directions' ||
          claim.kind === 'orthogonal-directions' ||
          claim.kind === 'equal-directed-segments' ||
          claim.kind === 'equal-length'
        )
          segments.push(claim.first, claim.second);
        for (const edge of segments)
          requireArtifact(
            step.cues.some(
              (cue) =>
                (cue.kind === 'segment' || cue.kind === 'vector') &&
                ((vEq(cue.from, proof.points[edge[0]]) && vEq(cue.to, proof.points[edge[1]])) ||
                  (vEq(cue.to, proof.points[edge[0]]) && vEq(cue.from, proof.points[edge[1]]))),
            ),
            'missing exact segment witness',
          );
        if ('plane' in claim && typeof claim.plane === 'string') {
          const expected = resolvePlane(snapshot, claim.plane)!;
          requireArtifact(
            step.cues.some(
              (cue) =>
                cue.kind === 'plane' &&
                !vIsZero(cue.plane.normal) &&
                vParallel(cue.plane.normal, expected.normal) &&
                radEq(vDot(vSub(cue.plane.point, expected.point), expected.normal), { terms: [] }),
            ),
            'missing exact plane witness',
          );
        }
        const cycle = 'cycle' in claim ? claim.cycle : 'triangle' in claim ? claim.triangle : null;
        if (cycle)
          requireArtifact(
            step.cues.some(
              (cue) =>
                cue.kind === 'polygon' &&
                cue.points.length === cycle.length &&
                cycle.every((id) => cue.points.some((at) => vEq(at, proof.points[id]))),
            ),
            'missing exact polygon witness',
          );
      }
  }
  for (const step of solution.steps) {
    const witnessClaims = witnessClaimsByStage.get(step.id) ?? [];
    for (const cue of step.cues) {
      const actualPoint = (at: (typeof proof.points)[string]) => Object.keys(proof.points).find((id) => vEq(proof.points[id], at));
      if (cue.kind === 'point') {
        const id = actualPoint(cue.at);
        requireArtifact(
          id && pointAvailableAt(id, step.id) && cue.label === displayName(rendered.names[id]),
          'a displayed point cue has a foreign position or label',
        );
      } else if (cue.kind === 'segment' || cue.kind === 'vector') {
        const first = actualPoint(cue.from),
          second = actualPoint(cue.to);
        requireArtifact(
          first && second && first !== second && pointAvailableAt(first, step.id) && pointAvailableAt(second, step.id),
          'a displayed segment has foreign endpoints',
        );
        if (cue.label)
          requireArtifact(
            cue.label === displayName(rendered.names[first]) + displayName(rendered.names[second]),
            'a segment cue changes its actual endpoint names',
          );
      } else if (cue.kind === 'polygon') {
        const ids = cue.points.map(actualPoint);
        requireArtifact(
          ids.every((id) => id !== undefined && pointAvailableAt(id, step.id)) &&
            witnessClaims.some((claim) => {
              const cycle = 'cycle' in claim ? claim.cycle : 'triangle' in claim ? claim.triangle : null;
              const cycles = claim.kind === 'polygon-partition' ? [claim.cycle, ...claim.parts] : cycle ? [cycle] : [];
              return cycles.some((cycle) => polygonKey(cycle) === polygonKey(ids as string[]));
            }),
          'a polygon cue has no actual printed polygon witness',
        );
      } else if (cue.kind === 'plane') {
        requireArtifact(
          !vIsZero(cue.plane.normal) &&
            witnessClaims.some((claim) => {
              if (!('plane' in claim) || typeof claim.plane !== 'string') return false;
              const expected = resolvePlane(snapshot, claim.plane)!;
              return (
                vParallel(cue.plane.normal, expected.normal) &&
                radEq(vDot(vSub(cue.plane.point, expected.point), expected.normal), { terms: [] })
              );
            }),
          'a plane cue has no actual printed carrier witness',
        );
      } else throw Error('Native section artifact: unsupported finite cue kind');
    }
  }
  return {
    coverage: {
      required: obligations.required.length,
      direct: obligations.required.filter((ref) => direct.has(sectionEvidenceKey(ref))).length,
      contracted: 0,
      missing: [],
      orderedPremiseRoles: obligations.orderedPremiseRoles,
      scalarChains,
      contourDefinitions,
      relationClauses,
      certifiedConsequences: obligations.sourceConsequences.size,
    },
    extraExplanationRefs: [...extraPrinted.values()],
    sourceDimensionRefs: [...obligations.dimensions.values()].map((dimension) => dimension.source),
    unsupported: [],
  };
}
