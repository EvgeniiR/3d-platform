/**
 * A scene from a template and its rebuild when the template's parameters change.
 */

import { tr } from '../i18n/messages';
import { radToPlain } from '../math/format';
import { radEq } from '../math/rad';
import { vEq } from '../math/vec3';
import { getTemplate, storedTemplateParams, templateBuildContext } from './templates';
import { type NativeName } from './templateParams';
import { templateNativeName } from './templatePresentation';
import { templateNativeSlots } from './templateNativeSlots';
import { bodyBodyRefs, bodyRefs, mapBodyRefs, resolveBodyGeometry } from './bodies';
import { emptySketch } from './sketch';
import { withTeacherSolution } from './teacherSolution';
import { markPoints, sceneMarks, withMarkList } from './markDefinition';
import { sceneRemoval, type SceneRemoval } from './removal';
import { SPACE_TARGET, type Scene, type SceneBody, type ScenePoint } from './types';
import { circlePointRefs, definitionBodyId, definitionCircleId, definitionRefs, definitionSectionId } from './definitions';
import { resolveScene } from './resolveScene';
import { allocateId } from './sceneObjects';
import { withoutLostPyramidBases } from './pyramidBases';

/** Building a scene from a template: the coordinates are immediately reduced to exact text form. */
export function sceneFromTemplate(
  templateId: string,
  params: Record<string, string>,
  name?: NativeName,
): { ok: true; scene: Scene } | { ok: false; error: string } {
  const template = getTemplate(templateId);
  if (!template) return { ok: false, error: tr('Неизвестная заготовка «{{0}}»', [templateId]) };

  const context = templateBuildContext(template, params, name);

  let built;
  try {
    built = template.build(context);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : tr('Не удалось построить фигуру') };
  }

  const used = new Set<string>();
  const byName = new Map<string, string>();
  const points: ScenePoint[] = built.points.map((point) => {
    const id = allocateId(point.name, used);
    used.add(id);
    byName.set(point.name, id);
    return {
      id,
      name: point.name,
      role: point.role,
      def: {
        kind: 'coords' as const,
        x: radToPlain(point.position.x),
        y: radToPlain(point.position.y),
        z: radToPlain(point.position.z),
      },
    };
  });

  // The template names the body's points; ids have just been handed out to them.
  const bodies = (built.bodies ?? []).map((body, index) => {
    const named = mapBodyRefs(body, (ref) => byName.get(ref) ?? ref);
    return { ...named, id: `body-${index + 1}` } as SceneBody;
  });

  return {
    ok: true,
    // The title stays empty: the label «Куб» is assembled by `sceneDisplayTitle` at display time.
    scene: {
      title: '',
      template: { id: templateId, params: storedTemplateParams(template, params) },
      points,
      segments: [],
      circles: [],
      polyhedra: [],
      sections: [],
      bodies,
      edgeStyles: [],
      faceStyles: [],
      sketch: emptySketch(),
    },
  };
}

const followsTemplate = new WeakMap<Scene, boolean>();

/**
 * Whether the figure on the drawing is still the one its template describes: every vertex and
 * native round body has exactly the geometry the template gives it.
 *
 * A scene without a template makes no claim and follows nothing. Once a teacher moves a vertex
 * the figure is no longer «a cube with edge 4», and a sentence that says so is false — the
 * statement asks this before it names a size (`resolveStatementReference`). Positions are
 * compared exactly, as numbers, so a coordinate typed as `2*2` still equals `4`.
 */
export function figureFollowsTemplate(scene: Scene): boolean {
  const cached = followsTemplate.get(scene);
  if (cached !== undefined) return cached;
  const result = ((): boolean => {
    if (!scene.template) return true;
    const template = getTemplate(scene.template.id);
    const slots = template ? templateNativeSlots(template, scene) : null;
    if (!slots?.complete) return false;
    const nativeIds = new Set(slots.points.map((point) => point!.id));
    if (scene.points.some((point) => point.role === 'vertex' && !nativeIds.has(point.id))) return false;
    const built = sceneFromTemplate(scene.template.id, scene.template.params);
    if (!built.ok) return false;
    const wanted = resolveScene(built.scene);
    const actual = resolveScene(scene);
    if (
      !built.scene.points.every((point, index) => {
        const here = slots.points[index];
        const target = wanted.byId.get(point.id)?.position;
        const position = here ? actual.byId.get(here.id)?.position : undefined;
        return target && position ? vEq(position, target) : false;
      })
    )
      return false;
    // Round templates also own a radius: unchanged axis points alone cannot certify it.
    // Additional constructed bodies do not change the template figure's provenance.
    return built.scene.bodies.every((body) => {
      const here = scene.bodies.find((candidate) => candidate.id === body.id);
      if (!here || here.kind !== body.kind) return false;
      const target = resolveBodyGeometry(body, (id) => wanted.byId.get(id)?.position ?? '');
      const geometry = resolveBodyGeometry(here, (id) => actual.byId.get(id)?.position ?? '');
      if (typeof target === 'string' || typeof geometry === 'string' || !radEq(target.radiusSq, geometry.radiusSq)) return false;
      if (target.kind === 'sphere') return geometry.kind === 'sphere' && vEq(target.center, geometry.center);
      if (target.kind === 'cylinder')
        return geometry.kind === 'cylinder' && vEq(target.base, geometry.base) && vEq(target.top, geometry.top);
      if (target.kind === 'frustum')
        return (
          geometry.kind === 'frustum' &&
          radEq(target.topRadiusSq, geometry.topRadiusSq) &&
          vEq(target.base, geometry.base) &&
          vEq(target.top, geometry.top)
        );
      return geometry.kind === 'cone' && vEq(target.base, geometry.base) && vEq(target.apex, geometry.apex);
    });
  })();
  followsTemplate.set(scene, result);
  return result;
}

export interface Rebuilt {
  scene: Scene;
  /** How many extra points and segments had to be dropped — what the class-variants search refuses on. */
  dropped: { points: number; segments: number };
  /**
   * Everything the rebuild takes out of the scene, whatever its kind — the figure's own
   * vertices and solids excepted, the template replaces those by definition. The question
   * before a replacement and the line after it both read this one record.
   */
  removed: SceneRemoval;
  /**
   * Whether the figure is still the same one — that is, whether the vertices moved along
   * with their identifiers. If not, it is another figure, and everything that referred to
   * the points (the task statement, the fields) no longer belongs to it.
   *
   * The flag has to be explicit: since the id is derived from the name, vertex "A" of the
   * new template coincides with "A" of the old one by chance, and the coincidence of
   * identifiers alone can no longer tell a move from a substitution.
   */
  keptIdentity: boolean;
}

/**
 * Rebuilding the figure from a template while keeping the work.
 *
 * An extra point is given not by coordinates but relative to the vertices: "midpoint of AB",
 * "on face ABCD", "intersection of AB and CD". So it suffices to keep the identifiers of the
 * vertices — and everything that rests on them moves by itself, while resolveScene computes
 * the new coordinates. Previously the rebuild handed the vertices new identifiers, and with
 * the link all the work over the figure was lost.
 *
 * Native points are matched by identity, and only if every slot of the same template
 * survives. Another template or another number of base sides is another figure,
 * and the work starts from a clean sheet.
 */
export function rebuildFromTemplate(
  scene: Scene,
  templateId: string,
  params: Record<string, string>,
  options: { keepWork: boolean },
): { ok: true; rebuilt: Rebuilt } | { ok: false; error: string } {
  const template = getTemplate(templateId);
  const built = sceneFromTemplate(templateId, params, template && options.keepWork ? templateNativeName(template, scene) : undefined);
  if (!built.ok) return built;

  const previousDefinition = scene.template ? getTemplate(scene.template.id) : undefined;
  const previousSlots = previousDefinition ? templateNativeSlots(previousDefinition, scene) : null;
  const oldAnchors = previousSlots?.points.filter((point): point is ScenePoint => point !== null) ?? [];
  const anchorIds = new Set(oldAnchors.map((point) => point.id));
  const oldExtras = scene.points.filter((point) => !anchorIds.has(point.id));
  const nativeBodyIds = new Set(previousSlots?.bodies.flatMap((body) => (body ? [body.id] : [])) ?? []);
  const oldExtraBodies = scene.bodies.filter((body) => !nativeBodyIds.has(body.id));
  const oldDrawn = scene.segments.filter((s) => s.kind === 'drawn');

  const fresh = built.scene;
  const sameFigure =
    options.keepWork && scene.template?.id === templateId && previousSlots?.complete === true && oldAnchors.length === fresh.points.length;

  const owned = {
    points: new Set(oldAnchors.map((point) => point.id)),
    bodies: nativeBodyIds,
  };

  if (!sameFigure) {
    // The sketch names no scene point, so a different figure never makes it stale —
    // it survives whenever the caller asked to keep work at all. `keepWork: false`
    // means «Новая задача»: the whole document restarts, sketch included. The teacher's solution
    // names objects by id and a stale reference is ignored where it is drawn, so it is work like the sketch.
    const rebuilt = options.keepWork ? withTeacherSolution({ ...fresh, sketch: scene.sketch }, scene.teacherSolution ?? null) : fresh;
    return {
      ok: true,
      rebuilt: {
        scene: rebuilt,
        dropped: { points: oldExtras.length, segments: oldDrawn.length },
        removed: sceneRemoval(scene, rebuilt, { figure: owned }),
        keptIdentity: false,
      },
    };
  }

  // Template anchors include both hull vertices and semantic points such as O, O1 and S
  // of a round solid. They keep identity and an edited name while their coordinates come
  // from the new parameters.
  const anchorId = new Map<string, string>();
  const anchors: ScenePoint[] = fresh.points.map((point, index) => {
    const previous = oldAnchors[index];
    anchorId.set(point.id, previous.id);
    return {
      ...point,
      id: previous.id,
      name: previous.name,
      ...(previous.hidden === true ? { hidden: true as const } : {}),
    };
  });

  const templateBodies = fresh.bodies.map((body, index) => {
    const mapped = mapBodyRefs(body, (ref) => anchorId.get(ref) ?? ref);
    const previous = previousSlots?.bodies[index];
    return previous && previous.kind === mapped.kind
      ? ({
          ...mapped,
          id: previous.id,
          ...(previous.color ? { color: previous.color } : {}),
          ...(previous.bold === true ? { bold: true as const } : {}),
          ...(previous.hidden === true ? { hidden: true as const } : {}),
        } as SceneBody)
      : mapped;
  });
  const bodyCandidates = [...templateBodies, ...oldExtraBodies];
  // Rebuilding a polyhedral template restores its vertex set as well as its coordinates.
  // Keeping an added vertex would leave a different hull while clearing figureEdited.
  // Round and empty templates own no polyhedron: a separate hand-built one stays beside them.
  const extraCandidates = fresh.points.some((point) => point.role === 'vertex')
    ? oldExtras.filter((point) => point.role !== 'vertex')
    : oldExtras;

  // Points, circles, sections and bodies form one dependency graph. Iteration keeps every acyclic chain,
  // including a body based on a surface point of another body, while a circular
  // body -> point -> same body definition is dropped instead of becoming stale.
  const alive = new Set(anchors.map((p) => p.id));
  const aliveBodies = new Set<string>();
  const aliveCircles = new Set<string>();
  const aliveSections = new Set<string>();
  const extras: ScenePoint[] = [];
  let grown = true;
  while (grown) {
    grown = false;
    for (const body of bodyCandidates) {
      if (aliveBodies.has(body.id)) continue;
      if (bodyRefs(body).every((ref) => alive.has(ref)) && bodyBodyRefs(body).every((ref) => aliveBodies.has(ref))) {
        aliveBodies.add(body.id);
        grown = true;
      }
    }
    for (const section of scene.sections) {
      if (
        !aliveSections.has(section.id) &&
        (section.target === undefined || section.target === SPACE_TARGET || aliveBodies.has(section.target)) &&
        section.plane.every((ref) => alive.has(ref))
      ) {
        aliveSections.add(section.id);
        grown = true;
      }
    }
    for (const circle of scene.circles) {
      if (
        !aliveCircles.has(circle.id) &&
        (circle.kind !== 'center-radius' || aliveSections.has(circle.planeId)) &&
        circlePointRefs(circle).every((ref) => alive.has(ref))
      ) {
        aliveCircles.add(circle.id);
        grown = true;
      }
    }
    for (const point of extraCandidates) {
      if (alive.has(point.id)) continue;
      const standsOn = definitionBodyId(point.def);
      const onCircle = definitionCircleId(point.def);
      const onSection = definitionSectionId(point.def);
      const ready =
        (onSection === null || aliveSections.has(onSection)) &&
        (onCircle === null || aliveCircles.has(onCircle) || aliveSections.has(onCircle)) &&
        (standsOn === null || aliveBodies.has(standsOn)) &&
        definitionRefs(point.def).every((ref) => alive.has(ref));
      if (ready) {
        alive.add(point.id);
        extras.push(point);
        grown = true;
      }
    }
  }

  const drawn = oldDrawn.filter((s) => alive.has(s.a) && alive.has(s.b) && (!s.faceTrace || s.faceTrace.refs.every((id) => alive.has(id))));
  const extraBodies = oldExtraBodies.filter((body) => aliveBodies.has(body.id));
  const bodies = [...templateBodies, ...extraBodies];
  const polygons = scene.polygons?.filter((polygon) => polygon.refs.every((ref) => alive.has(ref)));
  const rebuilt: Scene = withTeacherSolution(
    withMarkList(
      withoutLostPyramidBases({
        ...fresh,
        // The teacher may have edited the scene title for their own task — that is work too.
        title: scene.title,
        points: [...anchors, ...extras],
        segments: drawn,
        circles: scene.circles.filter((circle) => aliveCircles.has(circle.id)),
        polyhedra: scene.polyhedra.filter((polyhedron) => polyhedron.refs.every((ref) => alive.has(ref))),
        ...(polygons?.length ? { polygons } : {}),
        // A section is its plane and its target, not a picture of a polygon (D-092): a resize
        // moves the vertices and the section follows them. It goes only with a point of its plane
        // or with the solid it cuts. Dropping it here silently, as the figure was redrawn, left a
        // teacher's cut missing after a change of an edge from 4 to 5.
        sections: scene.sections.filter((section) => aliveSections.has(section.id)),
        bodies,
        edgeStyles: scene.edgeStyles.filter((style) => {
          const [a, b] = style.key.split('|');
          return alive.has(a) && alive.has(b);
        }),
        // The colours of faces are keyed by their corners, and a face that stops existing
        // simply stops being drawn: the same figure keeps what the teacher painted.
        faceStyles: scene.faceStyles.filter((style) => style.key.split('|').every((corner) => alive.has(corner))),
        // The sketch names no scene point, so resizing or restoring the same figure
        // never touches it — this branch is only reached with `keepWork: true`.
        sketch: scene.sketch,
      }),
      // A claim names points only, so it follows the figure and goes only with a point that is gone.
      sceneMarks(scene).filter((mark) => markPoints(mark).every((ref) => alive.has(ref))),
    ),
    // The teacher's solution names objects by id; one whose object is gone is ignored where it is drawn.
    scene.teacherSolution ?? null,
  );
  return {
    ok: true,
    rebuilt: {
      scene: rebuilt,
      dropped: {
        points: oldExtras.length - extras.length,
        segments: oldDrawn.length - drawn.length,
      },
      removed: sceneRemoval(scene, rebuilt, { figure: owned }),
      keptIdentity: true,
    },
  };
}
