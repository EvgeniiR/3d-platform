import { freezeConstructorCatalogue, SECTION_CONSTRUCTOR_LIMITS } from '../planning/constructorCatalogue';
import { sectionBoundaryInventory } from '../rules/sectionBoundaryInventory';
import { sectionNativeFaces } from '../rules/sectionIncidence';
/** Section admission authenticates the original source before shared construction and theorem discovery. */
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { resolveScene } from '../../model/resolveScene';
import { freezeSnapshot, planeId, semanticPlaneId, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { figureVertices } from '../claim/sectionTruth';
import { resolvePlane } from '../claim/truth';
import type { ProofContext, ProofSnapshot, Triple } from '../claim/types';
import { planeOfSlot, planeRecordOf } from '../givenPlane';
type GivenPlane = Exclude<ReturnType<typeof planeOfSlot>, string>;
import { namedPlane } from '../planeNames';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { SECTION_AUTHORITY, sectionCapability, sectionPlaneRecord, type SectionCapability } from '../rules/sectionSources';
import type { SolveInput } from '../types';
import type { SectionBoundaryProposal } from './types';
import { authoredRelativeDefinition } from '../definitions/declarations';

export interface PreparedSectionTask {
  readonly ordinary: import('../claim/ordinaryFamilyTypes').OrdinaryFamilyTask;
  readonly source: PreparedSectionSource;
  readonly input: SolveInput;
  readonly status: 'ready';
  readonly question: SectionBoundaryProposal['question'];
  readonly context: ProofContext;
  readonly capability: SectionCapability;
}
export type SectionPreparation =
  | PreparedSectionTask
  | {
      readonly status: 'outside-framework';
      readonly reason: 'method' | 'route' | 'source-mode' | 'closure' | 'configuration' | 'target';
    }
  | { readonly status: 'invalid-input'; readonly reason: 'fields' | 'geometry' | 'point-mismatch' | 'definitions' };

/** Original scene and plane admission is shared by section and retained-trace measurement sources. */
export function prepareSectionSource(
  input: SolveInput,
  kind: SectionBoundaryProposal['question']['kind'],
  /** Points the question refers to besides the plane's own, such as the ends of a measured segment. */
  referenced: readonly string[] = [],
):
  | Exclude<SectionPreparation, PreparedSectionTask>
  | {
      readonly status: 'ready';
      readonly base: ProofSnapshot;
      readonly context: ProofContext;
      readonly question: SectionBoundaryProposal['question'];
      readonly capability: SectionCapability;
      readonly inventory: NonNullable<ReturnType<typeof sectionBoundaryInventory>>;
      readonly scene: NonNullable<SolveInput['scene']>;
      readonly selected: string[];
    } {
  const method = input.method ?? 'synthetic';
  if (method !== 'synthetic' && method !== 'traces') return { status: 'outside-framework', reason: 'method' };
  if (input.targets?.target && input.targets.target !== 'figure') return { status: 'outside-framework', reason: 'target' };
  if (Object.keys(input.unresolved ?? {}).length) return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene);
  const source = checkedFigureSource(scene);
  if (!source) return { status: 'outside-framework', reason: 'source-mode' };
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { status: 'invalid-input', reason: 'fields' };
  const linePairs = given.lines.every((line) => line.length === 2);
  const validRoles =
    given.form === 'points'
      ? given.through.length >= 3 && given.lines.length === 0 && given.parallelTo === null
      : given.form === 'parallel-plane'
        ? given.through.length === 1 && given.lines.length === 0 && !!given.parallelTo && given.parallelTo.length >= 3
        : given.form === 'parallel-line'
          ? given.through.length === 2 && given.lines.length === 1 && linePairs && given.parallelTo === null
          : given.form === 'parallel-lines' &&
            given.through.length === 1 &&
            given.lines.length === 2 &&
            linePairs &&
            given.parallelTo === null;
  if (!validRoles) return { status: 'invalid-input', reason: 'fields' };
  const ref = parallelFaceReference(given, planeRecordOf(given)),
    sourceRecord = sectionPlaneRecord(ref);
  if (!sourceRecord) return { status: 'outside-framework', reason: 'configuration' };
  const written =
    given.form === 'points'
      ? namedPlane(
          given.through.map((point) => point.position),
          input.planeNames,
        )
      : null;
  const record =
    written &&
    'triple' in sourceRecord &&
    written.every((point) => sourceRecord.triple.includes(point.id)) &&
    written.some((point, i) => point.id !== sourceRecord.triple[i])
      ? { ...sourceRecord, displayOrder: written.map((point) => point.id) as unknown as Triple }
      : sourceRecord;
  const planeRefs = [...new Set(ref.refs)].sort(),
    selected = [...new Set([...ref.refs, ...referenced])].sort();
  const closure = selectedDefinitionClosure(scene, selected),
    resolved = resolveScene(scene);
  if (!closure || [...closure].some((id) => !resolved.byId.get(id)?.position)) return { status: 'invalid-input', reason: 'definitions' };
  const points = [...given.through, ...given.lines.flat(), ...(given.parallelTo ?? []), ...(input.slots.plane ?? [])];
  if (stableKey((input.slots.plane ?? []).map((p) => p.id)) !== stableKey(given.through.map((p) => p.id)))
    return { status: 'invalid-input', reason: 'fields' };
  if (points.some((p) => !resolved.byId.get(p.id)?.position || !vEq(resolved.byId.get(p.id)!.position!, p.position)))
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const native = new Set(figureVertices(source));
  if ([...closure].some((id) => !native.has(id) && !authoredRelativeDefinition(scene.points.find((p) => p.id === id)!.def)))
    return { status: 'outside-framework', reason: 'closure' };
  const plane = semanticPlaneId(record),
    question = { kind, plane };
  // Native face carriers belong to the source domain before any theorem is checked.
  const nativePlanes = Object.fromEntries(
    sectionNativeFaces(source).map((face) => {
      const triple = face.slice(0, 3) as unknown as Triple;
      return [planeId(triple), { triple }];
    }),
  );
  const figure = createFigureSnapshot(scene, selected, { ...nativePlanes, [plane]: record }, {}, 'definition-arena-v1');
  if (!figure) return { status: 'invalid-input', reason: 'geometry' };
  const { id: _baseId, ...baseData } = figure;
  const constructors = freezeConstructorCatalogue(figure, {}, [], SECTION_CONSTRUCTOR_LIMITS);
  if (!constructors.ok) return { status: 'invalid-input', reason: 'definitions' };
  const base = freezeSnapshot({
    ...baseData,
    admission: { ...figure.admission!, initialSelected: planeRefs, question: { kind, plane: ref } },
    section: { ...question, goalCorners: [] },
    constructors: constructors.catalogue,
  });
  const actual = resolvePlane(base, plane);
  if (
    !actual ||
    vIsZero(given.plane.normal) ||
    !vIsZero(vCross(actual.normal, given.plane.normal)) ||
    !radIsZero(vDot(actual.normal, vSub(given.plane.point, actual.point)))
  )
    return { status: 'invalid-input', reason: 'geometry' };
  const capability = sectionCapability(base);
  const inventory = sectionBoundaryInventory(base);
  if (!capability || !inventory || !SECTION_AUTHORITY.validate(base)) return { status: 'outside-framework', reason: 'configuration' };
  // Preserve the caller's actual curriculum; taskChapter's broader mapping belongs to task assembly.
  const context = sectionProofContext(input, method);
  return { status: 'ready' as const, base, context, question, capability, inventory, scene, selected };
}

/**
 * A plane parallel to a plane given by the corners of a face keeps three of them as its reference: the
 * rest lie in that plane and add nothing. The question keeps the plane as it was written.
 */
function parallelFaceReference(given: GivenPlane, ref: ReturnType<typeof planeRecordOf>): ReturnType<typeof planeRecordOf> {
  if (given.form !== 'parallel-plane' || !given.parallelTo || given.parallelTo.length <= 3) return ref;
  const [a, b, ...rest] = given.parallelTo;
  const third = rest.find((point) => !vIsZero(vCross(vSub(b.position, a.position), vSub(point.position, a.position))));
  return third ? { form: 'parallel-plane', refs: [ref.refs[0], a.id, b.id, third.id] } : ref;
}

/** The proof context of a section solve: the one thing a preparation embeds that depends on the method. */
function sectionProofContext(input: SolveInput, method: 'synthetic' | 'traces'): ProofContext {
  return proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? 'perpendicularity',
    method,
    allowBeyondSyllabus: false,
  });
}

export type PreparedSectionSource = Extract<ReturnType<typeof prepareSectionSource>, { status: 'ready' }>;
