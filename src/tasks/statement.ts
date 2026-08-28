import {
  statementReferenceNode,
  statementTextNode,
  type StatementNode,
  type StatementReference,
  type StatementState,
} from '../app/document';
import type { AppState } from '../app/store';
import { displayName } from '../math/format';
import { faceRefsForDisplay } from '../model/scene';
import { getTemplate } from '../model/templates';
import type { TaskKind } from '../solve/types';
import { getTaskSpec } from '../solve/types';

export interface ResolvedStatementReference {
  text: string;
  label: string;
  valid: boolean;
  broken: boolean;
  pointIds: string[];
  type: StatementReference['kind'];
}

export type StatementPart =
  | { id: string; kind: 'text'; text: string }
  | ({ id: string; kind: 'reference'; reference: StatementReference } & ResolvedStatementReference);

function sameFace(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const doubled = [...b, ...b];
  if (doubled.some((_, start) => a.every((id, index) => id === doubled[start + index]))) return true;
  const reversed = [...b].reverse();
  const doubledReversed = [...reversed, ...reversed];
  return doubledReversed.some((_, start) => a.every((id, index) => id === doubledReversed[start + index]));
}

/** Отображение ссылки всегда строится из текущей модели; русский текст не анализируется. */
export function resolveStatementReference(
  state: AppState,
  reference: StatementReference,
  validFaces?: readonly (readonly string[])[],
): ResolvedStatementReference {
  const byId = new Map(state.scene.points.map((point) => [point.id, point]));
  const names = (ids: readonly string[]) => ids.map((id) => byId.get(id)).filter((point) => point !== undefined);
  const displayNames = (ids: readonly string[]) => names(ids).map((point) => displayName(point.name));

  switch (reference.kind) {
    case 'figure': {
      const vertices = state.scene.points.filter((point) => point.role === 'vertex');
      return {
        text: vertices.length > 0 ? vertices.map((point) => displayName(point.name)).join('') : 'фигура не задана',
        label: 'Обозначение фигуры',
        valid: vertices.length > 0,
        broken: vertices.length === 0,
        pointIds: vertices.map((point) => point.id),
        type: reference.kind,
      };
    }
    case 'body': {
      const body = state.scene.bodies.find((item) => item.id === reference.bodyId);
      if (!body) {
        return {
          text: 'удалённое тело',
          label: 'Тело больше не существует',
          valid: false,
          broken: true,
          pointIds: [],
          type: reference.kind,
        };
      }
      const at = (id: string) => displayName(byId.get(id)?.name ?? '?');
      const radius = (() => {
        switch (body.radius.kind) {
          case 'expr': return body.radius.value;
          case 'to-point': return `${at(body.radius.from)}${at(body.radius.to)}`;
          case 'face-incircle': return `вписанной окружности ${body.radius.refs.map(at).join('')}`;
          case 'face-circumcircle': return `описанной окружности ${body.radius.refs.map(at).join('')}`;
        }
      })();
      const text = body.kind === 'cylinder'
        ? `цилиндр ${at(body.base)}${at(body.top)} радиуса ${radius}`
        : body.kind === 'cone'
          ? `конус с вершиной ${at(body.apex)}, центром основания ${at(body.base)} и радиусом ${radius}`
          : `шар с центром ${at(body.center)} и радиусом ${radius}`;
      const anchors = body.kind === 'sphere'
        ? [body.center]
        : body.kind === 'cylinder'
          ? [body.base, body.top]
          : [body.base, body.apex];
      return {
        text,
        label: text.charAt(0).toUpperCase() + text.slice(1),
        valid: true,
        broken: false,
        pointIds: anchors,
        type: reference.kind,
      };
    }
    case 'point': {
      const point = byId.get(reference.pointId);
      return {
        text: point ? displayName(point.name) : 'удалённая точка',
        label: point ? `Точка ${displayName(point.name)}` : 'Точка больше не существует',
        valid: point !== undefined,
        broken: point === undefined,
        pointIds: point ? [point.id] : [],
        type: reference.kind,
      };
    }
    case 'line': {
      const found = names([reference.a, reference.b]);
      const valid = found.length === 2 && reference.a !== reference.b;
      return {
        text: valid ? displayNames([reference.a, reference.b]).join('') : 'линия удалена',
        label: valid ? `Прямая через ${displayNames([reference.a, reference.b]).join(' и ')}` : 'Концы линии больше не существуют',
        valid,
        broken: !valid,
        pointIds: valid ? [reference.a, reference.b] : found.map((point) => point.id),
        type: reference.kind,
      };
    }
    case 'face': {
      const found = names(reference.refs);
      const topologicallyValid = validFaces === undefined || validFaces.some((face) => sameFace(reference.refs, face));
      const valid = found.length === reference.refs.length && reference.refs.length >= 3 && topologicallyValid;
      const shownRefs = faceRefsForDisplay(state.scene, reference.refs);
      return {
        text: valid ? displayNames(shownRefs).join('') : 'грань недоступна',
        label: valid ? `Грань ${displayNames(shownRefs).join('')}` : 'Эта грань больше не является гранью фигуры',
        valid,
        broken: !valid,
        pointIds: found.map((point) => point.id),
        type: reference.kind,
      };
    }
    case 'parameter': {
      const template = state.scene.template;
      const definition = template ? getTemplate(template.id)?.params.find((param) => param.key === reference.key) : undefined;
      const value = template?.params[reference.key];
      const valid = definition !== undefined && value !== undefined;
      return {
        text: valid ? value : 'параметр недоступен',
        label: valid ? `${definition.label}: ${value}` : 'Параметр больше не существует',
        valid,
        broken: !valid,
        pointIds: valid ? state.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id) : [],
        type: reference.kind,
      };
    }
    case 'taskField': {
      const field = getTaskSpec(state.taskKind).slots.find((candidate) => candidate.key === reference.key);
      const ids = state.slots[reference.key] ?? [];
      if (field?.target) {
        const target = ids[0] ?? (field.target === 'figure-or-body' ? 'figure' : null);
        if (target === 'figure') {
          const resolved = resolveStatementReference(state, { kind: 'figure' }, validFaces);
          return { ...resolved, label: `${field.label}: ${resolved.text}`, type: reference.kind };
        }
        if (target) {
          const resolved = resolveStatementReference(state, { kind: 'body', bodyId: target }, validFaces);
          return { ...resolved, label: `${field.label}: ${resolved.text}`, type: reference.kind };
        }
        return {
          text: 'тело не выбрано',
          label: `${field.label}: не заполнено`,
          valid: false,
          broken: false,
          pointIds: [],
          type: reference.kind,
        };
      }
      const found = names(ids);
      const valid = field !== undefined && ids.length === field.count && found.length === ids.length;
      const broken = field === undefined || found.length !== ids.length;
      return {
        text: found.length > 0 ? found.map((point) => displayName(point.name)).join('') : 'объект не выбран',
        label: field ? `${field.label}: ${valid ? found.map((point) => displayName(point.name)).join('') : 'не заполнено'}` : 'Поле задачи больше не существует',
        valid,
        broken,
        pointIds: found.map((point) => point.id),
        type: reference.kind,
      };
    }
  }
}

type TemplateChunk = string | StatementReference;

const TASK_CLAUSES: Record<TaskKind, TemplateChunk[]> = {
  'angle-lines': [' найдите угол между прямыми ', { kind: 'taskField', key: 'l1' }, ' и ', { kind: 'taskField', key: 'l2' }, '.'],
  'angle-line-plane': [' найдите угол между прямой ', { kind: 'taskField', key: 'line' }, ' и плоскостью ', { kind: 'taskField', key: 'plane' }, '.'],
  'angle-planes': [' найдите угол между плоскостями ', { kind: 'taskField', key: 'plane1' }, ' и ', { kind: 'taskField', key: 'plane2' }, '.'],
  'dihedral-edge': [' найдите двугранный угол при ребре ', { kind: 'taskField', key: 'edge' }, '; ', { kind: 'taskField', key: 'p1' }, ' задаёт первую грань, ', { kind: 'taskField', key: 'p2' }, ' — вторую.'],
  'distance-point-plane': [' найдите расстояние от точки ', { kind: 'taskField', key: 'point' }, ' до плоскости ', { kind: 'taskField', key: 'plane' }, '.'],
  'distance-point-line': [' найдите расстояние от точки ', { kind: 'taskField', key: 'point' }, ' до прямой ', { kind: 'taskField', key: 'line' }, '.'],
  'distance-skew-lines': [' найдите расстояние между прямыми ', { kind: 'taskField', key: 'l1' }, ' и ', { kind: 'taskField', key: 'l2' }, '.'],
  'plane-equation': [' составьте уравнение плоскости ', { kind: 'taskField', key: 'plane' }, '.'],
  'triangle-area': [' найдите площадь треугольника ', { kind: 'taskField', key: 'tri' }, '.'],
  'tetrahedron-volume': [' найдите объём тетраэдра ', { kind: 'taskField', key: 'tetra' }, '.'],
  'solid-volume': [' найдите объём указанного круглого тела: ', { kind: 'taskField', key: 'body' }, '.'],
  'solid-surface-area': [' найдите площадь полной поверхности указанного круглого тела: ', { kind: 'taskField', key: 'body' }, '.'],
  section: [' постройте сечение плоскостью ', { kind: 'taskField', key: 'plane' }, ' и найдите его площадь.'],
};

function nodesFromChunks(chunks: readonly TemplateChunk[]): StatementNode[] {
  return chunks.map((chunk) =>
    typeof chunk === 'string' ? statementTextNode(chunk) : statementReferenceNode(chunk),
  );
}

/** Стартовая формулировка — редактируемое условие, а не отдельный автоматический режим. */
export function createTaskStatementNodes(state: AppState, kind: TaskKind = state.taskKind): StatementNode[] {
  // Сцена без многогранника начинается со своего тела: «фигура не задана» там было бы
  // не подсказкой, а неправдой — фигура задана, она просто не многогранник.
  const hasVertices = state.scene.points.some((point) => point.role === 'vertex');
  const solid = hasVertices ? null : state.scene.bodies[0];
  // A scene with neither a polyhedron nor a round body — `set-template('empty')`, reached
  // through «Пустая сцена» in the template picker — lands here routinely and has nothing to
  // open the sentence with either.
  // «Для фигуры {фигура не задана}» would not be a placeholder waiting to be filled in;
  // it would be a permanent, self-contradicting claim (see `docs/architecture.md`,
  // «Набросок»). The statement starts at the task's own clause instead.
  const figureless = !hasVertices && !solid;
  const chunks: TemplateChunk[] = figureless
    ? []
    : solid
      ? ['Дан ', { kind: 'body', bodyId: solid.id }]
      : ['Для фигуры ', { kind: 'figure' }];
  // У тела размеры уже названы в нём самом — «шар с центром O и радиусом 5»; повторять их
  // отдельным списком значит писать радиус дважды и разрывать фразу на «, Радиус = 5 найдите».
  const parameters = solid || figureless
    ? []
    : getTemplate(state.scene.template?.id ?? '')?.params.filter(
      (parameter) => parameter.kind === 'expr' && state.scene.template?.params[parameter.key] !== undefined,
    ) ?? [];
  if (parameters.length > 0) {
    chunks.push(' с параметрами ');
    parameters.forEach((parameter, index) => {
      chunks.push(`${parameter.label} = `, { kind: 'parameter', key: parameter.key });
      if (index < parameters.length - 1) chunks.push(', ');
    });
  }
  if (solid) chunks.push(',');
  const clause = [...TASK_CLAUSES[kind]];
  // Every clause opens with a lowercase verb after the space that used to follow «Для
  // фигуры X» or «Дан тело,». Opening the sentence with the clause itself needs that
  // space and the case of its first letter fixed, or the statement would start
  // « найдите …» — a leading space and a verb with no capital.
  if (figureless && typeof clause[0] === 'string') {
    const trimmed = clause[0].trimStart();
    clause[0] = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }
  chunks.push(...clause);
  return nodesFromChunks(chunks);
}

/**
 * Вернуть поле задачи в текст условия.
 *
 * Плейсхолдер убирают из предложения, и место, где он стоял, обратно не восстановить:
 * фраза вокруг него с тех пор могла быть переписана. Поэтому поле возвращается отдельным
 * предложением в конце — оно снова названо, а формулировку учитель правит как обычный текст.
 */
export function statementWithTaskFieldMention(
  nodes: readonly StatementNode[],
  key: string,
  label: string,
): StatementNode[] {
  return [
    ...nodes,
    statementTextNode(` ${label}: `),
    statementReferenceNode({ kind: 'taskField', key }),
    statementTextNode('.'),
  ];
}

export function createSceneStatement(state: AppState, kind: TaskKind = state.taskKind): StatementState {
  return { mode: 'scene', nodes: createTaskStatementNodes(state, kind), edited: false };
}

export function statementParts(
  state: AppState,
  validFaces?: readonly (readonly string[])[],
): StatementPart[] {
  if (state.statement.mode === 'plain') {
    return [{ id: 'plain-text', kind: 'text', text: state.statement.text }];
  }
  return state.statement.nodes.map((node) =>
    node.kind === 'text'
      ? node
      : { ...node, ...resolveStatementReference(state, node.reference, validFaces) },
  );
}

export function statementText(state: AppState): string {
  return statementParts(state).map((part) => part.text).join('');
}

export function flattenStatement(state: AppState): StatementState {
  return { mode: 'plain', text: statementText(state), edited: true };
}

export function statementHasReferences(statement: StatementState): boolean {
  return statement.mode === 'scene' && statement.nodes.some((node) => node.kind === 'reference');
}

export function statementReferences(statement: StatementState): StatementReference[] {
  return statement.mode === 'scene'
    ? statement.nodes.flatMap((node) => node.kind === 'reference' ? [node.reference] : [])
    : [];
}

/**
 * A reference that names the figure itself rather than something built on top of it: its
 * own label (`{kind: 'figure'}`) or one of its own size parameters (`{kind: 'parameter'}`,
 * e.g. «Длина ребра = a» — meaningless once there is no figure to measure). Both vanish
 * together with the figure, unlike a point, line, face or body the teacher separately
 * built and could separately delete.
 */
function namesFigureItself(reference: StatementReference): boolean {
  return reference.kind === 'figure' || reference.kind === 'parameter';
}

/** Does a scene-mode statement name the figure itself or one of its own parameters? A plain-text statement is never analysed. */
export function statementReferencesFigure(statement: StatementState): boolean {
  return statement.mode === 'scene'
    && statement.nodes.some((node) => node.kind === 'reference' && namesFigureItself(node.reference));
}

/**
 * Drop every reference to the figure itself from a scene-mode statement — used when the
 * figure is removed (`set-template('empty')`), so the document does not keep a placeholder
 * that can only ever resolve to "фигура не задана" or "параметр недоступен" going forward.
 * This is the same idiom `objectActions.ts` uses for any other dependent: the action that
 * deletes an object takes what depends on it in the same step, rather than leaving a stale
 * reference for a warning to catch later.
 *
 * Only what names the figure itself is touched. A reference to a point, line, face or body
 * the teacher built and then deleted is left exactly as it was — `broken`, and repaired by
 * hand in the statement editor — because that loss belongs to the object the teacher
 * removed, not to removing the figure.
 */
export function statementWithoutFigureReference(statement: StatementState): StatementState {
  if (statement.mode !== 'scene') return statement;
  const nodes = statement.nodes.filter((node) => !(node.kind === 'reference' && namesFigureItself(node.reference)));
  if (nodes.length === statement.nodes.length) return statement;
  if (nodes.length === 0 || nodes[0].kind === 'reference') nodes.unshift(statementTextNode(''));
  if (nodes.at(-1)?.kind === 'reference') nodes.push(statementTextNode(''));
  return { ...statement, nodes };
}
