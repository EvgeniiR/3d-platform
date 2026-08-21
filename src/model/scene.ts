/** Сцена: точки, отрезки, грани. Здесь же — вычисление координат производных точек. */

import { radToPlain } from '../math/format';
import { ExprError, parseExact, tryParseExact } from '../math/parse';
import { rat, ratSign, type Rat } from '../math/rational';
import { type V3, vAdd, vCentroid, vCross, vDivide, vEq, vIsZero, vMid, vScale, vSub } from '../math/vec3';
import { crossFailureText, crossLines, crossPlane } from '../geometry/cross';
import { planeFromPoints } from '../geometry/section';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import { type BuildContext, getTemplate } from './templates';
import { bodyRefs, mapBodyRefs, resolveBodyGeometry } from './bodies';
import { pointOnBody } from './bodySurface';
import type { BodyRadius, NewBody, PointDef, ResolvedPoint, ResolvedScene, Scene, SceneBody, SceneCircle, ScenePoint, Segment } from './types';

/**
 * Идентификаторы точек читаемы и выводятся из имени: точка A получает id `A`,
 * вершина B₁ — `B1`, вспомогательная M — `M`.
 *
 * Так документ можно написать и прочитать руками: `slots: { l1: ["A","C1"] }` вместо
 * таблицы соответствий непрозрачных ключей. Прежний сквозной счётчик сеанса этого не
 * умел и вдобавок сталкивался: после открытия документа, где точек больше, чем успел
 * выдать счётчик, следующая точка получала уже занятый id.
 *
 * Id остаётся у точки навсегда: переименование меняет имя, но не id — иначе всё, что
 * на точку ссылается, пришлось бы переписывать. Поэтому id — это «имя при рождении»,
 * а не текущее имя, и полагаться на их совпадение нельзя.
 *
 * Освободившийся id может быть выдан заново: удалили M, создали новую M — id тот же.
 * Ссылки на удалённую точку к этому моменту либо удалены вместе с ней, либо уже
 * помечены сломанными, и попадание в одноимённую новую точку — то, чего человек и ждёт.
 */
const ID_ALLOWED = /[^\p{L}\p{N}_.-]/gu;

export function idFromName(name: string): string {
  const cleaned = name.normalize('NFC').replace(ID_ALLOWED, '');
  return cleaned === '' ? 'p' : cleaned;
}

/** Свободный id на основе имени: занятое имя получает суффикс `_2`, `_3`, … */
export function allocateId(name: string, used: ReadonlySet<string>): string {
  const root = idFromName(name);
  if (!used.has(root)) return root;
  for (let index = 2; ; index += 1) {
    const candidate = `${root}_${index}`;
    if (!used.has(candidate)) return candidate;
  }
}

export function pointIdSet(scene: Scene): Set<string> {
  return new Set(scene.points.map((point) => point.id));
}

/**
 * Id отрезка выводится из концов, а не хранится отдельно: отрезок между двумя точками
 * в сцене ровно один (`withSegment` не заводит второй), поэтому пара концов и есть его
 * имя. Порядок концов не важен — «обратить вектор» меняет направление, но не отрезок.
 */
export function segmentId(a: string, b: string): string {
  return `s:${canonicalEdgeKey(a, b)}`;
}

/**
 * Id окружности выводится из того, что она такое: какая из двух и по какой грани.
 * Одна грань несёт не больше одной вписанной и одной описанной, поэтому вторая такая
 * же — это та же самая, а порядок обхода вершин на её имя не влияет.
 */
export function circleId(kind: SceneCircle['kind'], refs: readonly string[]): string {
  const mark = kind === 'face-incircle' ? 'in' : 'out';
  return `c:${mark}:${[...refs].sort().join('|')}`;
}

export function withCircle(scene: Scene, kind: SceneCircle['kind'], refs: readonly string[]): Scene {
  const id = circleId(kind, refs);
  if (scene.circles.some((circle) => circle.id === id)) return scene;
  return { ...scene, circles: [...scene.circles, { id, kind, refs: [...refs] }] };
}

export function withoutCircle(scene: Scene, id: string): Scene {
  return { ...scene, circles: scene.circles.filter((circle) => circle.id !== id) };
}

export function updateCircle(scene: Scene, id: string, patch: Partial<SceneCircle>): Scene {
  return { ...scene, circles: scene.circles.map((circle) => (circle.id === id ? { ...circle, ...patch } : circle)) };
}

/** Читаемое описание окружности — «вписанная окружность грани ABCD». */
export function describeCircle(
  scene: Scene,
  circle: Pick<SceneCircle, 'kind' | 'refs'>,
): string {
  const face = circle.refs.map((ref) => pointName(scene, ref)).join('');
  return `${circle.kind === 'face-incircle' ? 'вписанная' : 'описанная'} окружность грани ${face}`;
}

/**
 * Id круглого тела выводится из его определения целиком, а не из одних опорных точек:
 * вписанный и описанный цилиндры призмы стоят на одной оси и различаются только
 * радиусом. Поэтому радиус входит в имя, и повторное построение того же тела —
 * это то же тело, а не второе такое же.
 */
export function bodyDefinitionKey(body: NewBody): string {
  const anchors = body.kind === 'sphere'
    ? body.center
    : body.kind === 'cylinder'
      ? `${body.base}|${body.top}`
      : `${body.base}|${body.apex}`;
  return `b:${body.kind}:${anchors}:${radiusKey(body.radius)}`;
}

/**
 * Legacy documents used the definition key itself as the body identity. Keep the
 * function as the compatibility boundary, but never recompute an existing body's id
 * after its definition changes.
 */
export function bodyId(body: NewBody): string {
  return bodyDefinitionKey(body);
}

function radiusKey(radius: BodyRadius): string {
  switch (radius.kind) {
    case 'expr':
      return `expr(${radius.value})`;
    case 'to-point':
      return `to(${radius.from}|${radius.to})`;
    case 'face-incircle':
      return `in(${[...radius.refs].sort().join('|')})`;
    default:
      return `out(${[...radius.refs].sort().join('|')})`;
  }
}

export function withBody(scene: Scene, body: NewBody): Scene {
  const definition = bodyDefinitionKey(body);
  if (scene.bodies.some((item) => bodyDefinitionKey(item) === definition)) return scene;
  const used = new Set(scene.bodies.map((item) => item.id));
  let index = scene.bodies.length + 1;
  let id = `body-${index}`;
  while (used.has(id)) {
    index += 1;
    id = `body-${index}`;
  }
  return { ...scene, bodies: [...scene.bodies, { ...body, id } as SceneBody] };
}

export function withoutBody(scene: Scene, id: string): Scene {
  return { ...scene, bodies: scene.bodies.filter((body) => body.id !== id) };
}

export function updateBody(scene: Scene, id: string, patch: Partial<SceneBody>): Scene {
  return {
    ...scene,
    bodies: scene.bodies.map((body) => (body.id === id ? ({ ...body, ...patch } as SceneBody) : body)),
  };
}

const BODY_WORD: Record<SceneBody['kind'], string> = {
  cylinder: 'цилиндр',
  cone: 'конус',
  sphere: 'шар',
};

/** Читаемое описание тела — «конус с вершиной S и основанием в O, радиус r ABCD». */
export function describeBody(scene: Scene, body: SceneBody): string {
  const name = (id: string) => pointName(scene, id);
  const radius = describeRadius(scene, body.radius);
  if (body.kind === 'sphere') return `шар с центром ${name(body.center)}, радиус ${radius}`;
  if (body.kind === 'cylinder') {
    return `цилиндр с основаниями ${name(body.base)} и ${name(body.top)}, радиус ${radius}`;
  }
  return `конус с вершиной ${name(body.apex)} и основанием ${name(body.base)}, радиус ${radius}`;
}

export function bodyWord(kind: SceneBody['kind']): string {
  return BODY_WORD[kind];
}

function describeRadius(scene: Scene, radius: BodyRadius): string {
  const face = (refs: readonly string[]) => refs.map((ref) => pointName(scene, ref)).join('');
  switch (radius.kind) {
    case 'expr':
      return radius.value;
    case 'to-point':
      return `${pointName(scene, radius.from)}${pointName(scene, radius.to)}`;
    case 'face-incircle':
      return `вписанной окружности грани ${face(radius.refs)}`;
    default:
      return `описанной окружности грани ${face(radius.refs)}`;
  }
}

/** Имена для вспомогательных точек: сначала обычные M, N, K…, потом с индексами. */
const AUX_NAMES = ['M', 'N', 'K', 'P', 'Q', 'R', 'T', 'F', 'G', 'H'];

export function suggestAuxName(scene: Scene): string {
  const used = new Set(scene.points.map((p) => p.name));
  for (const name of AUX_NAMES) if (!used.has(name)) return name;
  for (let i = 1; i < 100; i += 1) {
    for (const name of AUX_NAMES) {
      const candidate = `${name}${i}`;
      if (!used.has(candidate)) return candidate;
    }
  }
  return `X${scene.points.length + 1}`;
}

export function suggestVertexName(scene: Scene): string {
  const used = new Set(scene.points.map((p) => p.name));
  const letters = 'ABCDEFGHKLMNPQRSTUVWXYZ'.split('');
  for (const letter of letters) if (!used.has(letter)) return letter;
  for (let i = 1; i < 100; i += 1) {
    for (const letter of letters) {
      const candidate = `${letter}${i}`;
      if (!used.has(candidate)) return candidate;
    }
  }
  return `V${scene.points.length + 1}`;
}

/**
 * Название пустое, пока его не ввёл человек.
 *
 * Автоматическое название — это подпись, а не данные: положить в документ строку
 * «Куб» значило бы навсегда прибить сцену к русскому языку. В документе остаётся
 * `template.id`, а видимое название собирает `sceneDisplayTitle` при выводе.
 */
export function emptyScene(title = ''): Scene {
  return { title, template: null, points: [], segments: [], circles: [], bodies: [], edgeStyles: [] };
}

/** Что показать вместо названия, пока учитель его не ввёл. */
export function sceneDisplayTitle(scene: Scene): string {
  if (scene.title.trim() !== '') return scene.title;
  const template = scene.template ? getTemplate(scene.template.id) : undefined;
  return template?.title ?? 'Своя фигура';
}

export function canonicalEdgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Построение сцены по шаблону: координаты сразу приводятся к точной текстовой записи. */
export function sceneFromTemplate(
  templateId: string,
  params: Record<string, string>,
): { ok: true; scene: Scene } | { ok: false; error: string } {
  const template = getTemplate(templateId);
  if (!template) return { ok: false, error: `Неизвестный шаблон «${templateId}»` };

  const context: BuildContext = {
    value: (key) => {
      const raw = params[key] ?? '';
      const label = template.params.find((p) => p.key === key)?.label ?? key;
      try {
        return parseExact(raw);
      } catch (error) {
        throw new ExprError(`${label}: ${error instanceof Error ? error.message : 'ошибка'}`);
      }
    },
    choice: (key) => params[key] ?? (template.params.find((p) => p.key === key)?.default ?? ''),
  };

  let built;
  try {
    built = template.build(context);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Не удалось построить фигуру' };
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

  // Заготовка называет точки тела именами; идентификаторы им раздали только что.
  const bodies = (built.bodies ?? []).map((body, index) => {
    const named = mapBodyRefs(body, (ref) => byName.get(ref) ?? ref);
    return { ...named, id: `body-${index + 1}` } as SceneBody;
  });

  return {
    ok: true,
    // Название остаётся пустым: подпись «Куб» соберёт `sceneDisplayTitle` при выводе.
    scene: { title: '', template: { id: templateId, params: { ...params } }, points, segments: [], circles: [], bodies, edgeStyles: [] },
  };
}

export interface Rebuilt {
  scene: Scene;
  /** Сколько пришлось выбросить — об этом говорится в сообщении. */
  dropped: { points: number; segments: number };
  /**
   * Осталась ли фигура той же самой — то есть переехали ли вершины со своими
   * идентификаторами. Если нет, это другая фигура, и всё, что ссылалось на точки
   * (условие задачи, поля), относится уже не к ней.
   *
   * Признак нужен явно: с тех пор как id выводится из имени, вершина «A» новой
   * заготовки случайно совпадает с «A» прежней, и по одному лишь совпадению
   * идентификаторов отличить переезд от подмены больше нельзя.
   */
  keptIdentity: boolean;
}

/**
 * Пересборка фигуры по заготовке с сохранением работы.
 *
 * Дополнительная точка задана не координатами, а относительно вершин: «середина AB»,
 * «на грани ABCD», «пересечение AB и CD». Поэтому достаточно сохранить вершинам их
 * идентификаторы — и всё, что на них держится, переедет само, а новые координаты
 * посчитает resolveScene. Раньше пересборка раздавала вершинам новые идентификаторы,
 * и вместе со связью пропадала вся работа поверх фигуры.
 *
 * Вершины сопоставляются по порядку и только если заготовка та же и число вершин
 * совпало. Другая заготовка или другое число сторон основания — это уже другая фигура,
 * и работа начинается с чистого листа.
 */
export function rebuildFromTemplate(
  scene: Scene,
  templateId: string,
  params: Record<string, string>,
  options: { keepWork: boolean },
): { ok: true; rebuilt: Rebuilt } | { ok: false; error: string } {
  const built = sceneFromTemplate(templateId, params);
  if (!built.ok) return built;

  const previousTemplate = scene.template
    ? sceneFromTemplate(scene.template.id, scene.template.params)
    : null;
  const previousTemplatePoints = previousTemplate?.ok ? previousTemplate.scene.points.length : 0;
  const previousTemplateBodies = previousTemplate?.ok ? previousTemplate.scene.bodies.length : 0;
  const oldAnchors = scene.points.slice(0, previousTemplatePoints);
  const oldExtras = scene.points.slice(previousTemplatePoints);
  const oldDrawn = scene.segments.filter((s) => s.kind === 'drawn');

  const fresh = built.scene;
  const sameFigure =
    options.keepWork
    && scene.template?.id === templateId
    && oldAnchors.length === fresh.points.length;

  if (!sameFigure) {
    return {
      ok: true,
      rebuilt: {
        scene: fresh,
        dropped: { points: oldExtras.length, segments: oldDrawn.length },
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
    };
  });

  const templateBodies = fresh.bodies.map((body, index) => {
    const mapped = mapBodyRefs(body, (ref) => anchorId.get(ref) ?? ref);
    const previous = scene.bodies[index];
    return previous && index < previousTemplateBodies && previous.kind === mapped.kind
      ? ({ ...mapped, id: previous.id } as SceneBody)
      : mapped;
  });
  const bodyCandidates = [...templateBodies, ...scene.bodies.slice(previousTemplateBodies)];

  // Points and bodies form one dependency graph. Iteration keeps every acyclic chain,
  // including a body based on a surface point of another body, while a circular
  // body -> point -> same body definition is dropped instead of becoming stale.
  const alive = new Set(anchors.map((p) => p.id));
  const aliveBodies = new Set<string>();
  const extras: ScenePoint[] = [];
  let grown = true;
  while (grown) {
    grown = false;
    for (const body of bodyCandidates) {
      if (aliveBodies.has(body.id)) continue;
      if (bodyRefs(body).every((ref) => alive.has(ref))) {
        aliveBodies.add(body.id);
        grown = true;
      }
    }
    for (const point of oldExtras) {
      if (alive.has(point.id)) continue;
      const ready = point.def.kind === 'on-body'
        ? aliveBodies.has(point.def.bodyId)
        : definitionRefs(point.def).every((ref) => alive.has(ref));
      if (ready) {
        alive.add(point.id);
        extras.push(point);
        grown = true;
      }
    }
  }

  const drawn = oldDrawn.filter((s) => alive.has(s.a) && alive.has(s.b));
  const extraBodies = scene.bodies.slice(previousTemplateBodies).filter((body) => aliveBodies.has(body.id));

  return {
    ok: true,
    rebuilt: {
      scene: {
        ...fresh,
        // Название сцены учитель мог поправить под свою задачу — это тоже работа.
        title: scene.title,
        points: [...anchors, ...extras],
        segments: drawn,
        circles: scene.circles.filter((circle) => circle.refs.every((ref) => alive.has(ref))),
        bodies: [...templateBodies, ...extraBodies],
        edgeStyles: scene.edgeStyles.filter((style) => {
          const [a, b] = style.key.split('|');
          return alive.has(a) && alive.has(b);
        }),
      },
      dropped: {
        points: oldExtras.length - extras.length,
        segments: oldDrawn.length - drawn.length,
      },
      keptIdentity: true,
    },
  };
}

/**
 * Одна часть отношения деления отрезка: точное число, не радикал, и не отрицательное.
 * Общая для резолвера точки и для проверки формы до создания точки — правило должно
 * быть ровно одно, а не сверяться по памяти в двух местах.
 */
export function parseRatioPart(text: string): { ok: true; value: Rat } | { ok: false; error: string } {
  const parsed = tryParseExact(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const terms = parsed.value.terms;
  const asRat = terms.length === 0 ? rat(0n) : terms.length === 1 && terms[0].r === 1n ? terms[0].c : null;
  if (!asRat) return { ok: false, error: 'Часть отношения должна быть рациональным числом' };
  if (ratSign(asRat) < 0) return { ok: false, error: 'Часть отношения не может быть отрицательной' };
  return { ok: true, value: asRat };
}

/** Вычисление координат всех точек с учётом зависимостей (середина середины и т. п.). */
export function resolveScene(scene: Scene): ResolvedScene {
  const byId = new Map<string, ScenePoint>();
  for (const p of scene.points) byId.set(p.id, p);

  const cache = new Map<string, { position: V3 | null; error: string | null }>();
  const visiting = new Set<string>();

  const nameOf = (id: string) => byId.get(id)?.name ?? '?';

  function resolve(id: string): { position: V3 | null; error: string | null } {
    const cached = cache.get(id);
    if (cached) return cached;
    if (visiting.has(id)) {
      const result = { position: null, error: 'Циклическая зависимость точек' };
      cache.set(id, result);
      return result;
    }
    const point = byId.get(id);
    if (!point) return { position: null, error: 'Точка не найдена' };

    visiting.add(id);
    const result = computePoint(point.def);
    visiting.delete(id);
    cache.set(id, result);
    return result;
  }

  function dependency(refId: string): { position: V3 } | { error: string } {
    if (!byId.has(refId)) return { error: 'ссылка на удалённую точку' };
    const r = resolve(refId);
    if (!r.position) return { error: `точка ${nameOf(refId)} задана неверно` };
    return { position: r.position };
  }

  function computePoint(def: PointDef): { position: V3 | null; error: string | null } {
    try {
      switch (def.kind) {
        case 'coords': {
          const x = parseExact(def.x);
          const y = parseExact(def.y);
          const z = parseExact(def.z);
          return { position: { x, y, z }, error: null };
        }
        case 'midpoint': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          return { position: vMid(a.position, b.position), error: null };
        }
        case 'ratio': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const m = parseRatioPart(def.m);
          const n = parseRatioPart(def.n);
          if (!m.ok) return { position: null, error: m.error };
          if (!n.ok) return { position: null, error: n.error };
          if (ratSign(m.value) === 0 && ratSign(n.value) === 0) {
            return { position: null, error: 'Отношение задано неверно' };
          }
          return { position: vDivide(a.position, b.position, m.value, n.value), error: null };
        }
        case 'face-center': {
          const positions: V3[] = [];
          for (const refId of def.refs) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            positions.push(r.position);
          }
          if (positions.length === 0) return { position: null, error: 'Не выбраны точки' };
          return { position: vCentroid(positions), error: null };
        }
        case 'face-incenter':
        case 'face-circumcenter': {
          const positions: V3[] = [];
          for (const refId of def.refs) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            positions.push(r.position);
          }
          const inscribed = def.kind === 'face-incenter';
          const outcome = inscribed ? faceIncircle(positions) : faceCircumcircle(positions);
          // The reason is the whole point of these definitions: a face without such a
          // circle must say so, not receive a point that merely looks like the answer.
          if (outcome.ok) return { position: outcome.circle.center, error: null };
          const circle = inscribed ? 'Вписанная' : 'Описанная';
          return { position: null, error: `${circle} окружность не построена: ${outcome.reason}` };
        }
        case 'on-face': {
          if (def.refs.length < 3) return { position: null, error: 'Для точки на грани нужны три вершины' };
          // Базис — два ребра, выходящие из первой вершины грани; ровно так же
          // раскладывает щелчок мышью faceParameters в model/onFace.ts.
          const base: V3[] = [];
          for (const refId of [def.refs[0], def.refs[1], def.refs[def.refs.length - 1]]) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            base.push(r.position);
          }
          const [p0, p1, p2] = base;
          const legA = vSub(p1, p0);
          const legB = vSub(p2, p0);
          if (vIsZero(vCross(legA, legB))) {
            return { position: null, error: 'Грань вырождена: рёбра базиса лежат на одной прямой' };
          }
          const u = parseExact(def.u);
          const v = parseExact(def.v);
          return { position: vAdd(p0, vAdd(vScale(legA, u), vScale(legB, v))), error: null };
        }
        case 'on-line': {
          const a = dependency(def.a);
          const b = dependency(def.b);
          if ('error' in a) return { position: null, error: a.error };
          if ('error' in b) return { position: null, error: b.error };
          const direction = vSub(b.position, a.position);
          if (vIsZero(direction)) return { position: null, error: 'Концы прямой совпадают' };
          const t = parseExact(def.t);
          return { position: vAdd(a.position, vScale(direction, t)), error: null };
        }
        case 'on-body': {
          const body = scene.bodies.find((item) => item.id === def.bodyId);
          if (!body) return { position: null, error: 'Тело, на котором стояла точка, удалено' };
          const geometry = resolveBodyGeometry(body, (id) => {
            const result = dependency(id);
            return 'error' in result ? result.error : result.position;
          });
          if (typeof geometry === 'string') return { position: null, error: geometry };
          const position = pointOnBody(geometry, def);
          return typeof position === 'string'
            ? { position: null, error: position }
            : { position, error: null };
        }
        case 'cross-lines': {
          const ends = [def.a, def.b, def.c, def.d].map(dependency);
          for (const end of ends) if ('error' in end) return { position: null, error: end.error };
          const [p1, p2, p3, p4] = ends.map((end) => (end as { position: V3 }).position);
          const result = crossLines(p1, vSub(p2, p1), p3, vSub(p4, p3));
          if (!result.ok) {
            return { position: null, error: `Пересечения нет: ${crossFailureText(result.why)}` };
          }
          return { position: result.at, error: null };
        }
        case 'cross-plane': {
          if (def.refs.length < 3) return { position: null, error: 'Для плоскости нужны три точки' };
          const line = [def.a, def.b].map(dependency);
          for (const end of line) if ('error' in end) return { position: null, error: end.error };
          const [p1, p2] = line.map((end) => (end as { position: V3 }).position);

          const corners: V3[] = [];
          for (const refId of def.refs.slice(0, 3)) {
            const r = dependency(refId);
            if ('error' in r) return { position: null, error: r.error };
            corners.push(r.position);
          }
          const plane = planeFromPoints(corners[0], corners[1], corners[2]);
          if (!plane) return { position: null, error: 'Три точки плоскости лежат на одной прямой' };

          const result = crossPlane(p1, vSub(p2, p1), plane);
          if (!result.ok) {
            return { position: null, error: `Пересечения нет: ${crossFailureText(result.why)}` };
          }
          return { position: result.at, error: null };
        }
        default:
          return { position: null, error: 'Неизвестный способ задания точки' };
      }
    } catch (error) {
      return { position: null, error: error instanceof Error ? error.message : 'Ошибка вычисления' };
    }
  }

  const points: ResolvedPoint[] = scene.points.map((p) => {
    const r = resolve(p.id);
    return { id: p.id, name: p.name, role: p.role, position: r.position, error: r.error };
  });

  const resolvedById = new Map(points.map((p) => [p.id, p]));
  const valid = points.filter((p): p is ResolvedPoint & { position: V3 } => p.position !== null);
  const errors = points
    .filter((p) => p.error !== null)
    .map((p) => ({ pointId: p.id, name: p.name, message: p.error as string }));

  return { points, byId: resolvedById, valid, errors };
}

export function findPoint(scene: Scene, id: string): ScenePoint | undefined {
  return scene.points.find((p) => p.id === id);
}

/**
 * Точка сцены, стоящая ровно там же, куда встало бы это определение.
 *
 * Сравниваются положения, а не записи: «центр ABCD», «на грани ABCD, u = v = 1/2»
 * и «координаты (2; 2; 0)» — три разные записи одного места, и без такой проверки
 * они сосуществовали бы тремя точками в одной точке. Сравнение точное (vEq),
 * приближение здесь ни при чём.
 *
 * Определение вычисляется как временная точка сцены, то есть тем же кодом, что и
 * всё остальное, — иначе появился бы второй способ считать координаты.
 */
export function findPointAt(scene: Scene, def: PointDef): ScenePoint | null {
  // Решётка не проходит через `idFromName`, поэтому такой id не может принадлежать точке сцены.
  const probeId = '#probe';
  const probe: ScenePoint = { id: probeId, name: '?', role: 'aux', def };
  const resolved = resolveScene({ ...scene, points: [...scene.points, probe] });

  const target = resolved.byId.get(probeId)?.position;
  if (!target) return null;
  for (const point of scene.points) {
    const at = resolved.byId.get(point.id)?.position;
    if (at && vEq(at, target)) return point;
  }
  return null;
}

export function pointName(scene: Scene, id: string): string {
  return findPoint(scene, id)?.name ?? '?';
}

/**
 * Добавление отрезка без дублей (порядок концов не важен).
 *
 * Рёбра многогранника приходят снаружи: сцена сама их не знает, они выводятся из
 * вершин. Провести отрезок по ребру нельзя — он уже нарисован как ребро.
 */
export function withSegment(
  scene: Scene,
  edges: ReadonlySet<string>,
  a: string,
  b: string,
  kind: Segment['kind'] = 'drawn',
): Scene {
  if (a === b) return scene;
  if (edges.has(canonicalEdgeKey(a, b))) return scene;
  const exists = scene.segments.find((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a));
  // Происхождение существующей линии неизменно: повторное проведение ребра не
  // превращает его в пользовательское построение и наоборот.
  if (exists) return scene;
  const segment: Segment = { id: segmentId(a, b), a, b, kind };
  return { ...scene, segments: [...scene.segments, segment] };
}

/** Удаление точки вместе с отрезками и производными точками, которые на неё ссылались. */
export function withoutPoint(scene: Scene, id: string): Scene {
  const dependants = new Set<string>([id]);
  const removedBodies = new Set<string>();
  let grown = true;
  while (grown) {
    grown = false;
    for (const body of scene.bodies) {
      if (removedBodies.has(body.id)) continue;
      if (bodyRefs(body).some((ref) => dependants.has(ref))) {
        removedBodies.add(body.id);
        grown = true;
      }
    }
    for (const p of scene.points) {
      if (dependants.has(p.id)) continue;
      const refs = definitionRefs(p.def);
      if (refs.some((ref) => dependants.has(ref)) ||
        (p.def.kind === 'on-body' && removedBodies.has(p.def.bodyId))) {
        dependants.add(p.id);
        grown = true;
      }
    }
  }
  return {
    ...scene,
    points: scene.points.filter((p) => !dependants.has(p.id)),
    segments: scene.segments.filter((s) => !dependants.has(s.a) && !dependants.has(s.b)),
    circles: scene.circles.filter((circle) => circle.refs.every((ref) => !dependants.has(ref))),
    bodies: scene.bodies.filter((body) => !removedBodies.has(body.id)),
    edgeStyles: scene.edgeStyles.filter((style) => style.key.split('|').every((endpoint) => !dependants.has(endpoint))),
  };
}

export function definitionRefs(def: PointDef): string[] {
  switch (def.kind) {
    case 'coords':
      return [];
    case 'midpoint':
      return [def.a, def.b];
    case 'ratio':
      return [def.a, def.b];
    case 'face-center':
    case 'face-incenter':
    case 'face-circumcenter':
      return def.refs;
    case 'on-face':
      return def.refs;
    case 'on-line':
      return [def.a, def.b];
    case 'on-body':
      return [];
    case 'cross-lines':
      return [def.a, def.b, def.c, def.d];
    case 'cross-plane':
      return [def.a, def.b, ...def.refs];
    default:
      return [];
  }
}

/** Совпадают ли два определения точки — чтобы не плодить дубли при щелчках по грани. */
export function sameDefinition(a: PointDef, b: PointDef): boolean {
  switch (a.kind) {
    case 'coords':
      return b.kind === 'coords' && a.x === b.x && a.y === b.y && a.z === b.z;
    case 'midpoint':
      return b.kind === 'midpoint' && ((a.a === b.a && a.b === b.b) || (a.a === b.b && a.b === b.a));
    case 'ratio':
      return b.kind === 'ratio' && a.a === b.a && a.b === b.b && a.m === b.m && a.n === b.n;
    case 'face-center':
      return b.kind === 'face-center' && a.definition === b.definition && sameRefs(a.refs, b.refs);
    case 'face-incenter':
    case 'face-circumcenter':
      return b.kind === a.kind && sameRefs(a.refs, b.refs);
    case 'on-face':
      return b.kind === 'on-face' && a.u === b.u && a.v === b.v && sameRefs(a.refs, b.refs);
    case 'on-line':
      return b.kind === 'on-line' && a.a === b.a && a.b === b.b && a.t === b.t;
    case 'on-body':
      return b.kind === 'on-body' && a.bodyId === b.bodyId && a.surface === b.surface &&
        a.chart === b.chart && a.u === b.u && a.v === b.v && a.t === b.t;
    case 'cross-lines':
      return (
        b.kind === 'cross-lines' &&
        sameRefs([a.a, a.b, a.c, a.d], [b.a, b.b, b.c, b.d])
      );
    case 'cross-plane':
      return b.kind === 'cross-plane' && a.a === b.a && a.b === b.b && sameRefs(a.refs, b.refs);
    default:
      return false;
  }
}

function sameRefs(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((ref, index) => ref === b[index]);
}

export function edgeName(scene: Scene, a: string, b: string): string {
  return `${pointName(scene, a)}${pointName(scene, b)}`;
}

/**
 * «ребре» или «отрезке» — ребром называем только то, что и правда ребро многогранника.
 * Диагональ грани, диагональ куба и любой проведённый отрезок ребром звать нельзя.
 * Список рёбер приходит снаружи: его знает геометрия фигуры, а не сцена.
 */
export function lineWord(scene: Scene, edges: ReadonlySet<string>, a: string, b: string): string {
  if (edges.has(canonicalEdgeKey(a, b))) return 'ребре';
  const segment = scene.segments.find(
    (s) => (s.a === a && s.b === b) || (s.a === b && s.b === a),
  );
  return segment?.kind === 'edge' ? 'ребре' : 'отрезке';
}

/**
 * Два ребра базиса грани: вдоль каких именно отрезков отсчитываются u и v.
 * Первое — от первой вершины ко второй, второе — от первой к последней; ровно тот же
 * базис, что берёт вычисление точки и разбор щелчка мышью.
 */
export function faceEdges(scene: Scene, refs: readonly string[]): { along: string; across: string } {
  return {
    along: edgeName(scene, refs[0], refs[1]),
    across: edgeName(scene, refs[0], refs[refs.length - 1]),
  };
}

/** Читаемое описание способа задания точки — показывается в таблице. */
export function describeDefinition(scene: Scene, edges: ReadonlySet<string>, def: PointDef): string {
  switch (def.kind) {
    case 'coords':
      return 'координаты';
    case 'midpoint':
      return `середина ${pointName(scene, def.a)}${pointName(scene, def.b)}`;
    case 'ratio':
      return `на ${lineWord(scene, edges, def.a, def.b)} ${edgeName(scene, def.a, def.b)}, ${def.m} : ${def.n} от ${pointName(scene, def.a)}`;
    case 'face-center':
      return `центр грани ${def.refs.map((r) => pointName(scene, r)).join('')}`;
    case 'face-incenter':
      return `центр вписанной окружности грани ${def.refs.map((r) => pointName(scene, r)).join('')}`;
    case 'face-circumcenter':
      return `центр описанной окружности грани ${def.refs.map((r) => pointName(scene, r)).join('')}`;
    case 'on-face': {
      // Числа те же, что в формуле P = A + u·(B−A) + v·(D−A), но названы рёбра:
      // «1/4 по AB» понятнее, чем «u = 1/4», а знать порядок вершин грани для этого не нужно.
      const { along, across } = faceEdges(scene, def.refs);
      return `на грани ${def.refs.map((r) => pointName(scene, r)).join('')}: ${def.u} по ${along}, ${def.v} по ${across}`;
    }
    case 'on-line': {
      const line = edgeName(scene, def.a, def.b);
      return `на прямой ${line}, ${pointName(scene, def.a)}P = ${def.t}·${line}`;
    }
    case 'on-body': {
      const body = scene.bodies.find((item) => item.id === def.bodyId);
      const surface = def.surface === 'base'
        ? 'нижнем основании'
        : def.surface === 'top'
          ? 'верхнем основании'
          : def.surface === 'sphere'
            ? 'сфере'
            : 'боковой поверхности';
      return `на ${surface} ${body ? describeBody(scene, body) : 'удалённого тела'}`;
    }
    case 'cross-lines':
      return `пересечение ${edgeName(scene, def.a, def.b)} и ${edgeName(scene, def.c, def.d)}`;
    case 'cross-plane':
      return `пересечение ${edgeName(scene, def.a, def.b)} с плоскостью ${def.refs
        .map((r) => pointName(scene, r))
        .join('')}`;
    default:
      return '';
  }
}

export function addPoint(scene: Scene, point: Omit<ScenePoint, 'id'>): { scene: Scene; id: string } {
  const id = allocateId(point.name, pointIdSet(scene));
  return { scene: { ...scene, points: [...scene.points, { ...point, id }] }, id };
}

export function updatePoint(scene: Scene, id: string, patch: Partial<ScenePoint>): Scene {
  return { ...scene, points: scene.points.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

export function vertexIds(scene: Scene): string[] {
  return scene.points.filter((p) => p.role === 'vertex').map((p) => p.id);
}
