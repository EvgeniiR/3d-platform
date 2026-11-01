/** Explicit original body fields, native source and semantic cut roles precede competition. */
import { vEq } from '../../math/vec3';
import { immutable, stableKey } from '../claim/identity';
import { proofContext } from '../claim/policy';
import { resolvePoint } from '../claim/truth';
import { authoredFigureDefinition, checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import { figureVertices } from '../claim/sectionTruth';
import { resolveScene } from '../../model/resolveScene';
import { requestedPartBody, partConfiguration, partParentVertices } from './authority';
import { decidedBodyKind } from './bodyKind';
import {
  requestedBodies,
  type PartKind,
  type PartPreparation,
  type PartQuestion,
  type PartSolveInput,
  type PreparedPartSource,
} from './types';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { freezeSnapshot, planeId } from '../claim/identity';
import type { PlaneRecord, Triple } from '../claim/types';

export function preparePartSource(
  kind: PartKind,
  input: PartSolveInput,
): PreparedPartSource | Exclude<PartPreparation, { readonly status: 'ready' }> {
  if (kind !== 'solid-volume' && kind !== 'solid-volume-ratio' && kind !== 'solid-surface-area' && kind !== 'polyhedron-kind')
    return { status: 'outside-framework', reason: 'kind' };
  if (input.method && input.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  if (Object.keys(input.unresolved ?? {}).length || Object.values(input.slots).some((points) => points.length))
    return { status: 'invalid-input', reason: 'fields' };
  if (input.surfaceError) return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'source-mode' };
  const scene = structuredClone(input.scene),
    figure = checkedFigureSource(scene);
  // A selected prism or pyramid needs no native parent; the other families do.
  if (!figure || (kind === 'solid-volume-ratio' && !partParentVertices(figure)))
    return { status: 'outside-framework', reason: 'source-mode' };
  const ids =
    kind === 'solid-volume' || kind === 'solid-surface-area' || kind === 'polyhedron-kind'
      ? [input.targetSlots?.body ?? input.targets?.[kind]]
      : [input.targetSlots?.numerator, input.targetSlots?.denominator];
  if (ids.some((id) => !id)) return { status: 'outside-framework', reason: 'target' };
  // Without a native parent only a selected right prism or pyramid can be measured: other bodies are not supported.
  const hasParent = !!partParentVertices(figure),
    undefinedBody = (): Exclude<PartPreparation, { readonly status: 'ready' }> =>
      hasParent ? { status: 'invalid-input', reason: 'definitions' } : { status: 'outside-framework', reason: 'source-mode' };
  const bodies = ids.map((id) => requestedPartBody(scene, id!, figure));
  if (bodies.some((body) => !body)) return undefinedBody();
  let question: PartQuestion = immutable(
    kind === 'solid-volume-ratio'
      ? { kind, numerator: bodies[0]!, denominator: bodies[1]! }
      : kind === 'polyhedron-kind'
        ? { kind, body: bodies[0]!, named: { family: 'prism' as const, n: 0 } }
        : { kind, body: bodies[0]! },
  );
  const wholeVertices = partParentVertices(figure) ?? [];
  if (
    input.polyhedra &&
    requestedBodies(question)
      .filter((body) => body.id !== 'figure')
      .some((body) => {
        const supplied = input.polyhedra!.filter((item) => item.id === body.id);
        return supplied.length !== 1 || !!supplied[0].error || stableKey([...supplied[0].refs].sort()) !== stableKey(body.vertices);
      })
  )
    return undefinedBody();
  const selected = [...new Set([...wholeVertices, ...requestedBodies(question).flatMap((body) => body.vertices)])];
  const closure = selectedDefinitionClosure(scene, selected),
    resolved = resolveScene(scene),
    native = new Set(figureVertices(figure));
  if (!closure || [...closure].some((id) => !resolved.byId.get(id)?.position)) return { status: 'invalid-input', reason: 'definitions' };
  if (
    input.allPoints &&
    (new Set(input.allPoints.map((point) => point.id)).size !== input.allPoints.length ||
      [...new Set([...native, ...closure])].some((id) => {
        const point = input.allPoints!.find((point) => point.id === id),
          exact = resolved.byId.get(id)?.position;
        return !point || !exact || !vEq(point.position, exact);
      }))
  )
    return { status: 'invalid-input', reason: 'point-mismatch' };
  // A valid model construction may still have no school-proof source declaration.
  if (
    [...closure].some((id) => {
      const point = scene.points.find((point) => point.id === id)!;
      return !native.has(id) && point.def.kind !== 'coords' && !authoredFigureDefinition(scene, closure, figure, id);
    })
  )
    return { status: 'outside-framework', reason: 'closure' };
  const admitted = createFigureSnapshot(scene, selected, {}, {}, 'definition-arena-v1');
  let snapshot = admitted && ordinaryConstructorFrame(declareMetricSourcePlanes(admitted));
  if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
  if (
    input.allPoints &&
    Object.keys(snapshot.points).some((id) => {
      const supplied = input.allPoints!.find((point) => point.id === id),
        exact = resolvePoint(snapshot!, id);
      return !supplied || !exact || !vEq(supplied.position, exact);
    })
  )
    return { status: 'invalid-input', reason: 'point-mismatch' };
  const configuration = partConfiguration(snapshot, question);
  if (!configuration) return { status: 'outside-framework', reason: 'configuration' };
  if (question.kind === 'polyhedron-kind') {
    // The exact classification only proposes the name; the certificate below must prove exactly this class.
    const named = decidedBodyKind(snapshot, question.body.vertices);
    if (!named) return { status: 'outside-framework', reason: 'configuration' };
    question = immutable({ ...question, named });
  }
  // A selected base plane is an exact object definition, independently of any proposed body theorem.
  const planes: Record<string, PlaneRecord> = { ...snapshot.planes };
  const cycles =
    configuration.family === 'selected-shape'
      ? configuration.shapes.map((shape) => shape.base)
      : configuration.family === 'face-centres'
        ? [configuration.equator]
        : [];
  for (const cycle of cycles) {
    for (let at = 0; at < cycle.length; at++) {
      const triple = [cycle[at], cycle[(at + 1) % cycle.length], cycle[(at + 2) % cycle.length]] as Triple;
      planes[planeId(triple)] ??= { triple };
    }
  }
  const { id: _id, ...data } = snapshot;
  snapshot = freezeSnapshot({ ...data, planes });
  const context = proofContext({
    ...(input.curriculum ? { curriculum: input.curriculum } : {}),
    chapter: input.chapter ?? (kind === 'polyhedron-kind' ? 'polyhedra' : 'perpendicularity'),
    method: 'synthetic',
    allowBeyondSyllabus: false,
  });
  return immutable({ status: 'ready', question, context, snapshot, scene, selected, configuration });
}
