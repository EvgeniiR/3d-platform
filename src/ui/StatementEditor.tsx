import { Fragment, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Action, AppState } from '../app/store';
import {
  createStatementNodeId,
  type StatementNode,
  type StatementReference,
} from '../app/document';
import { displayName, plainName } from '../math/format';
import { describePlane, faceRefsForDisplay, lineEndsForDisplay } from '../model/scene';
import { choiceLabel, getTemplate, statedParams } from '../model/templates';
import { getTaskSpec, isPlaneSlotValue, slotIds, type PlaneSlotValue, type SlotSpec } from '../solve/types';
import { fillSlotActions, slotAcceptsReference } from '../app/slotFill';
import { referencedSlot, statementNodeRemoval } from '../app/statementTokens';
import {
  resolveStatementReference,
  statementParts,
  type FieldAccent,
  type StatementPart,
} from '../tasks/statement';
import { Button, Callout, Segmented } from './atoms';
import { ConfirmModal } from './Modals';

export interface ReferenceOption {
  key: string;
  label: string;
  group: string;
  reference: StatementReference;
}

const REFERENCE_TYPE_LABEL: Record<StatementReference['kind'], string> = {
  figure: 'фигура',
  point: 'точка',
  line: 'прямая',
  face: 'грань',
  body: 'тело',
  polyhedron: 'многогранник',
  parameter: 'параметр',
  taskField: 'данные задачи',
};

/**
 * Объекты, которые можно назвать в условии.
 *
 * Со `forSlot` список сужается до того, что это поле задачи принимает: у «Плоскости»
 * остаются точки и грани, у «Круглого тела» — тела и, если поле это допускает, сам
 * многогранник. Правило приёма здесь не своё — оно то же самое, по которому поле
 * принимает щелчок по чертежу (`src/app/slotFill.ts`).
 */
export function referenceOptions(
  state: AppState,
  faces: readonly { ids: readonly string[] }[],
  forSlot?: SlotSpec,
): ReferenceOption[] {
  const nameOf = (id: string) => displayName(state.scene.points.find((point) => point.id === id)?.name ?? '?');
  // Auto-created first endpoints disappear if their unfinished line is cancelled. A
  // statement outlives that private gesture, so it may only offer durable scene points.
  const provisionalPointIds = new Set(state.pendingSegmentPointIds);
  const options: ReferenceOption[] = [];
  for (const field of getTaskSpec(state.taskKind).slots) {
    const resolved = resolveStatementReference(state, { kind: 'taskField', key: field.key });
    options.push({
      key: `taskField:${field.key}`,
      label: resolved.label,
      group: 'Данные задачи',
      reference: { kind: 'taskField', key: field.key },
    });
  }
  for (const point of state.scene.points) {
    if (provisionalPointIds.has(point.id)) continue;
    options.push({
      key: `point:${point.id}`,
      label: `Точка ${displayName(point.name)}`,
      group: 'Точки',
      reference: { kind: 'point', pointId: point.id },
    });
  }
  const lineKeys = new Set<string>();
  const addLine = (from: string, to: string) => {
    if (provisionalPointIds.has(from) || provisionalPointIds.has(to)) return;
    const key = [from, to].sort().join('|');
    if (from === to || lineKeys.has(key)) return;
    lineKeys.add(key);
    // The list offers a line under the name the figure gives it, and inserts the very same
    // pair — a face traversal that happens to run B→A must not put «Прямая BA» in a list
    // whose token then reads AB.
    const [a, b] = lineEndsForDisplay(state.scene, from, to);
    options.push({
      key: `line:${key}`,
      label: `Прямая ${nameOf(a)}${nameOf(b)}`,
      group: 'Прямые',
      reference: { kind: 'line', a, b },
    });
  };
  for (const face of faces) {
    for (let index = 0; index < face.ids.length; index += 1) {
      addLine(face.ids[index], face.ids[(index + 1) % face.ids.length]);
    }
  }
  for (const segment of state.scene.segments) addLine(segment.a, segment.b);
  for (const face of faces) {
    if (face.ids.some((id) => provisionalPointIds.has(id))) continue;
    options.push({
      key: `face:${face.ids.join('|')}`,
      label: `Грань ${face.ids.map(nameOf).join('')}`,
      group: 'Грани',
      reference: { kind: 'face', refs: [...face.ids] },
    });
  }
  const template = getTemplate(state.scene.template?.id ?? '');
  for (const parameter of template ? statedParams(template) : []) {
    const stored = state.scene.template?.params[parameter.key];
    if (stored === undefined) continue;
    options.push({
      key: `parameter:${parameter.key}`,
      label: `${parameter.label} (${parameter.kind === 'choice' ? choiceLabel(parameter, stored) : stored})`,
      group: 'Параметры фигуры',
      reference: parameter.kind === 'choice' && parameter.given === 'phrase'
        ? { kind: 'parameter', key: parameter.key, clause: true }
        : { kind: 'parameter', key: parameter.key },
    });
  }
  for (const body of state.scene.bodies) {
    options.push({
      key: `body:${body.id}`,
      label: resolveStatementReference(state, { kind: 'body', bodyId: body.id }).text,
      group: 'Круглые тела',
      reference: { kind: 'body', bodyId: body.id },
    });
  }
  for (const polyhedron of state.scene.polyhedra) {
    options.push({
      key: `polyhedron:${polyhedron.id}`,
      label: resolveStatementReference(state, { kind: 'polyhedron', polyhedronId: polyhedron.id }).text,
      group: 'Многогранники на точках',
      reference: { kind: 'polyhedron', polyhedronId: polyhedron.id },
    });
  }
  options.push({ key: 'figure', label: 'Обозначение фигуры', group: 'Фигура', reference: { kind: 'figure' } });
  if (!forSlot) return options;
  return options
    .filter((option) => slotAcceptsReference(forSlot, option.reference))
    // В поле задачи фигура — не подпись в тексте, а предмет: «что сечём — многогранник».
    .map((option) => option.reference.kind === 'figure'
      ? { ...option, label: 'Многогранник', group: 'Фигура' }
      : option);
}

/**
 * How the drawing calls the accent it gave this object. The colour is never the only
 * carrier: the token still says which object it is, and this word says it again for
 * whoever the colour does not reach — the projector at the back of the class, a teacher
 * who does not separate blue from violet.
 */
const ACCENT_WORD: Record<FieldAccent, string> = {
  a: 'синий на чертеже',
  b: 'фиолетовый на чертеже',
  result: 'малиновый на чертеже',
};

/**
 * The classes of one token: the kind of object it names, whether that object is still
 * available — and, once the solution is on screen, the accent the drawing gave this very
 * object, so that pointing at the word and pointing at the line are the same gesture.
 */
function tokenClassName(part: Extract<StatementPart, { kind: 'reference' }>, active: boolean): string {
  return [
    'statement-token',
    `statement-token--${part.type}`,
    part.accent ? `statement-token--cue-${part.accent}` : null,
    part.broken ? 'is-invalid' : part.valid ? null : 'is-pending',
    active ? 'is-active' : null,
  ].filter((name) => name !== null).join(' ');
}

/** The title and the spoken name of a token — one sentence, built once for both views. */
function tokenDescription(part: Extract<StatementPart, { kind: 'reference' }>): { title: string; aria: string } {
  const accent = part.accent ? ` (${ACCENT_WORD[part.accent]})` : '';
  return {
    title: `${part.label}${accent}`,
    aria: `Объект условия, ${REFERENCE_TYPE_LABEL[part.type]}: ${part.text}${part.broken ? ' — недоступен' : accent}`,
  };
}

export function ReferenceToken({
  part,
  activePointId,
  onFocus,
  onEdit,
  onRemove,
}: {
  part: Extract<StatementPart, { kind: 'reference' }>;
  activePointId: string | null;
  onFocus: (reference: StatementReference | null) => void;
  onEdit?: () => void;
  onRemove?: () => void;
}): ReactNode {
  const active = activePointId !== null && part.pointIds.includes(activePointId);
  const description = tokenDescription(part);
  return (
    <span
      className={tokenClassName(part, active)}
      contentEditable={false}
      data-reference-id={part.id}
      onMouseEnter={() => onFocus(part.reference)}
      onMouseLeave={() => onFocus(null)}
    >
      <button
        type="button"
        className="statement-token__value"
        title={description.title}
        aria-label={description.aria}
        onFocus={() => onFocus(part.reference)}
        onBlur={() => onFocus(null)}
        onClick={() => {
          onFocus(part.reference);
          onEdit?.();
        }}
      >
        {part.text}
      </button>
      {onRemove ? (
        <button
          type="button"
          className="statement-token__remove"
          aria-label={`Удалить объект «${part.text}» из условия`}
          onClick={onRemove}
        >
          ×
        </button>
      ) : null}
    </span>
  );
}

export function StatementView({
  parts,
  activePointId,
  onFocus,
}: {
  parts: readonly StatementPart[];
  activePointId: string | null;
  onFocus: (reference: StatementReference | null) => void;
}): ReactNode {
  return (
    <p className="statement statement--linked-view">
      {parts.map((part) => part.kind === 'text' ? <Fragment key={part.id}>{part.text}</Fragment> : (
        <ReferenceToken key={part.id} part={part} activePointId={activePointId} onFocus={onFocus} />
      ))}
    </p>
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function editorHtml(parts: readonly StatementPart[], removeLabelOf: (part: StatementPart) => string): string {
  return parts.map((part) => {
    if (part.kind === 'text') {
      const text = part.text === ''
        ? '<br data-caret-placeholder="true">'
        : escapeHtml(part.text).replace(/\n/g, '<br>');
      return `<span data-text-id="${escapeHtml(part.id)}">${text}</span>`;
    }
    const classes = tokenClassName(part, false);
    const { title, aria } = tokenDescription(part);
    return `<span class="${classes}" contenteditable="false" data-reference-id="${escapeHtml(part.id)}">` +
      `<button type="button" class="statement-token__value" data-token-edit="${escapeHtml(part.id)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(aria)}">${escapeHtml(part.text)}</button>` +
      `<button type="button" class="statement-token__remove" data-token-remove="${escapeHtml(part.id)}" aria-label="${escapeHtml(removeLabelOf(part))}">×</button>` +
      '</span>';
  }).join('');
}

interface CaretPoint {
  id: string;
  offset: number;
}

const BLOCK_TAGS = new Set(['DIV', 'P', 'LI']);

function textOf(element: Node): string {
  let result = '';
  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      result += node.textContent ?? '';
      return;
    }
    if (!(node instanceof Element) && !(node instanceof DocumentFragment)) return;
    if (node instanceof HTMLElement && node.tagName === 'BR') {
      if (node.dataset.caretPlaceholder) return;
      result += '\n';
      return;
    }
    const block = node instanceof HTMLElement && BLOCK_TAGS.has(node.tagName);
    if (block && result !== '' && !result.endsWith('\n')) result += '\n';
    for (const child of node.childNodes) visit(child);
  };
  visit(element);
  return result.replace(/\u00a0/g, ' ');
}

function normalizeNodes(nodes: StatementNode[]): StatementNode[] {
  const normalized = [...nodes];
  if (normalized.length === 0) normalized.push({ id: createStatementNodeId(), kind: 'text', text: '' });
  if (normalized[0].kind === 'reference') normalized.unshift({ id: createStatementNodeId(), kind: 'text', text: '' });
  if (normalized.at(-1)?.kind === 'reference') normalized.push({ id: createStatementNodeId(), kind: 'text', text: '' });
  return normalized;
}

function nodesFromEditor(root: HTMLElement, previous: readonly StatementNode[]): StatementNode[] {
  const references = new Map(
    previous.flatMap((node) => node.kind === 'reference' ? [[node.id, node] as const] : []),
  );
  const nodes: StatementNode[] = [];
  const appendText = (value: string, id?: string) => {
    if (value === '') return;
    const previousNode = nodes.at(-1);
    if (previousNode?.kind === 'text' && (!id || previousNode.id === id)) {
      nodes[nodes.length - 1] = { ...previousNode, text: previousNode.text + value };
    } else {
      nodes.push({ id: id ?? createStatementNodeId(), kind: 'text', text: value });
    }
  };
  const visit = (node: Node, inheritedTextId?: string) => {
    if (node.nodeType === Node.TEXT_NODE) {
      appendText((node.textContent ?? '').replace(/\u00a0/g, ' '), inheritedTextId);
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const referenceId = node.dataset.referenceId;
    if (referenceId) {
      const reference = references.get(referenceId);
      if (reference) nodes.push(reference);
      return;
    }
    if (node.tagName === 'BR') {
      if (node.dataset.caretPlaceholder) return;
      appendText('\n', inheritedTextId);
      return;
    }
    if (BLOCK_TAGS.has(node.tagName) && nodes.length > 0) {
      const last = nodes.at(-1);
      if (last?.kind !== 'text' || !last.text.endsWith('\n')) appendText('\n', inheritedTextId);
    }
    const textId = node.dataset.textId ?? inheritedTextId;
    for (const child of node.childNodes) visit(child, textId);
  };
  const fallbackTextId = [...previous].reverse().find((node) => node.kind === 'text')?.id;
  for (const child of root.childNodes) visit(child, fallbackTextId);
  if (nodes.length === 0) nodes.push({ id: createStatementNodeId(), kind: 'text', text: '' });
  return normalizeNodes(nodes);
}

function caretIn(root: HTMLElement, fallbackTextId?: string): CaretPoint | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) && range.startContainer !== root) return null;
  const element = range.startContainer instanceof Element
    ? range.startContainer
    : range.startContainer.parentElement;
  const textElement = element?.closest<HTMLElement>('[data-text-id]');
  if (textElement) {
    const prefix = range.cloneRange();
    prefix.selectNodeContents(textElement);
    prefix.setEnd(range.startContainer, range.startOffset);
    return { id: textElement.dataset.textId ?? '', offset: textOf(prefix.cloneContents()).length };
  }
  const prefix = document.createRange();
  prefix.selectNodeContents(root);
  prefix.setEnd(range.startContainer, range.startOffset);
  const fragment = prefix.cloneContents();
  const before = [...fragment.querySelectorAll<HTMLElement>('[data-text-id]')].at(-1);
  if (before?.dataset.textId) return { id: before.dataset.textId, offset: textOf(before).length };
  const first = root.querySelector<HTMLElement>('[data-text-id]');
  if (first?.dataset.textId) return { id: first.dataset.textId, offset: 0 };
  return fallbackTextId ? { id: fallbackTextId, offset: textOf(fragment).length } : null;
}

function placeCaret(root: HTMLElement, point: CaretPoint, focus = true): boolean {
  const target = root.querySelector<HTMLElement>(`[data-text-id="${CSS.escape(point.id)}"]`);
  if (!target) return false;
  let remaining = Math.max(0, point.offset);
  let placed = false;
  const range = document.createRange();
  const visit = (node: Node): void => {
    if (placed) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const length = node.textContent?.length ?? 0;
      if (remaining <= length) {
        range.setStart(node, remaining);
        placed = true;
      } else remaining -= length;
      return;
    }
    if (node instanceof HTMLBRElement) {
      const parent = node.parentNode;
      if (!parent) return;
      const index = [...parent.childNodes].indexOf(node);
      if (remaining === 0) {
        range.setStart(parent, index);
        placed = true;
      } else {
        remaining -= 1;
        if (remaining === 0) {
          range.setStart(parent, index + 1);
          placed = true;
        }
      }
      return;
    }
    for (const child of node.childNodes) visit(child);
  };
  visit(target);
  if (!placed) range.setStart(target, target.childNodes.length);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  if (focus) root.focus();
  return true;
}

function insertTextAtCaret(
  nodes: readonly StatementNode[],
  caret: CaretPoint | null,
  value: string,
): { nodes: StatementNode[]; focus: CaretPoint } {
  const fallback = [...nodes].reverse().find((node) => node.kind === 'text');
  const targetId = caret?.id || fallback?.id;
  const index = nodes.findIndex((node) => node.kind === 'text' && node.id === targetId);
  const target = index >= 0 ? nodes[index] : fallback;
  const normalized = value.replace(/\r\n?/g, '\n');
  if (!target || target.kind !== 'text') {
    const text = { id: createStatementNodeId(), kind: 'text' as const, text: normalized };
    return { nodes: [...nodes, text], focus: { id: text.id, offset: normalized.length } };
  }
  const offset = Math.max(0, Math.min(caret?.offset ?? target.text.length, target.text.length));
  const next = [...nodes];
  next[index] = { ...target, text: target.text.slice(0, offset) + normalized + target.text.slice(offset) };
  return { nodes: next, focus: { id: target.id, offset: offset + normalized.length } };
}

function insertBreakAtCaret(
  nodes: readonly StatementNode[],
  caret: CaretPoint | null,
): { nodes: StatementNode[]; focus: CaretPoint } {
  const fallback = [...nodes].reverse().find((node) => node.kind === 'text');
  const targetId = caret?.id || fallback?.id;
  const index = nodes.findIndex((node) => node.kind === 'text' && node.id === targetId);
  const target = index >= 0 ? nodes[index] : fallback;
  if (!target || target.kind !== 'text') {
    const after = { id: createStatementNodeId(), kind: 'text' as const, text: '' };
    return { nodes: [...nodes, after], focus: { id: after.id, offset: 0 } };
  }
  const offset = Math.max(0, Math.min(caret?.offset ?? target.text.length, target.text.length));
  const after = { id: createStatementNodeId(), kind: 'text' as const, text: target.text.slice(offset) };
  const next = [...nodes];
  next.splice(index, 1, { ...target, text: `${target.text.slice(0, offset)}\n` }, after);
  return { nodes: next, focus: { id: after.id, offset: 0 } };
}

function insertReference(nodes: readonly StatementNode[], caret: CaretPoint | null, reference: StatementReference): { nodes: StatementNode[]; focus: CaretPoint } {
  const fallback = [...nodes].reverse().find((node) => node.kind === 'text');
  const targetId = caret?.id || fallback?.id;
  const index = nodes.findIndex((node) => node.kind === 'text' && node.id === targetId);
  const target = index >= 0 ? nodes[index] : fallback;
  if (!target || target.kind !== 'text') {
    const text = { id: createStatementNodeId(), kind: 'text' as const, text: '' };
    return { nodes: [{ id: createStatementNodeId(), kind: 'reference', reference }, text], focus: { id: text.id, offset: 0 } };
  }
  const offset = Math.max(0, Math.min(caret?.offset ?? target.text.length, target.text.length));
  const after = { id: createStatementNodeId(), kind: 'text' as const, text: target.text.slice(offset) };
  const next = [...nodes];
  next.splice(
    index,
    1,
    { ...target, text: target.text.slice(0, offset) },
    { id: createStatementNodeId(), kind: 'reference', reference },
    after,
  );
  return { nodes: next, focus: { id: after.id, offset: 0 } };
}

function removeReference(nodes: readonly StatementNode[], id: string): StatementNode[] {
  return normalizeNodes(nodes.filter((node) => node.id !== id));
}

function SceneStatementEditor({
  state,
  faces,
  sceneHoverPointId,
  onReferenceFocus,
  dispatch,
  scenePickActive,
  pickedReference,
  onStartScenePick,
  onCancelScenePick,
}: StatementEditorProps): ReactNode {
  const statement = state.statement.mode === 'scene' ? state.statement : null;
  const nodes = statement?.nodes ?? [];
  const fallbackTextId = [...nodes].reverse().find((node) => node.kind === 'text')?.id;
  const parts = statementParts(state, faces.map((face) => face.ids));
  const editorRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const scenePickTriggerRef = useRef<HTMLButtonElement>(null);
  const scenePickWasActiveRef = useRef(scenePickActive);
  const caretRef = useRef<CaretPoint | null>(null);
  const focusRequest = useRef<CaretPoint | null>(null);
  const composingRef = useRef(false);
  const suppressNextInputRef = useRef(false);
  const cancelScenePickRef = useRef(onCancelScenePick);
  cancelScenePickRef.current = onCancelScenePick;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [replaceId, setReplaceId] = useState<string | null>(null);
  /**
   * Открытый список принадлежит полю задачи: он показывает только то, что поле принимает,
   * и выбранное кладёт в поле, а не подменяет плейсхолдер другой ссылкой. Чертёж в это
   * время уже ждёт объект — список и щелчок по фигуре суть одно и то же ожидание.
   */
  const [slotPickKey, setSlotPickKey] = useState<string | null>(null);
  const slotArmedRef = useRef(false);
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);
  const [activeOptionIndex, setActiveOptionIndex] = useState(0);
  const optionsId = useId();
  const spec = getTaskSpec(state.taskKind);
  const pickSlot = slotPickKey ? spec.slots.find((slot) => slot.key === slotPickKey) ?? null : null;
  const options = useMemo(() => referenceOptions(state, faces, pickSlot ?? undefined), [faces, pickSlot, state]);

  // The canvas capture bar is outside this component. If it (or the global Escape
  // handler) stops scene picking while this list remains open, focus must return to a
  // live control inside the list instead of falling onto <body> with the picker stranded.
  useEffect(() => {
    const wasActive = scenePickWasActiveRef.current;
    scenePickWasActiveRef.current = scenePickActive;
    if (!wasActive || scenePickActive || pickedReference || !pickerOpen) return;
    const frame = requestAnimationFrame(() => {
      (scenePickTriggerRef.current ?? searchRef.current)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [pickedReference, pickerOpen, scenePickActive]);
  // «A1» и «A₁» — одно имя: искать объект надо по любому из двух написаний.
  const normalizedQuery = plainName(query.trim()).toLocaleLowerCase('ru');
  const shownOptions = options.filter((option) =>
    !normalizedQuery || plainName(`${option.group} ${option.label}`).toLocaleLowerCase('ru').includes(normalizedQuery),
  );
  const removeLabelOf = (part: StatementPart): string => {
    if (part.kind !== 'reference') return '';
    const removal = statementNodeRemoval(state, part.id, part.reference);
    return removal.kind === 'reset-slot'
      ? `Очистить поле «${removal.slot.label}»`
      : `Убрать «${part.text}» из текста условия`;
  };
  const html = useMemo(
    () => editorHtml(parts, removeLabelOf),
    // Подпись крестика зависит от значения поля задачи, а оно живёт в состоянии.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parts, state.slots, state.taskKind],
  );
  const activeOption = shownOptions[activeOptionIndex] ?? null;

  const rememberCaret = () => {
    if (editorRef.current) caretRef.current = caretIn(editorRef.current, fallbackTextId) ?? caretRef.current;
  };

  const restoreEditorFocus = () => {
    requestAnimationFrame(() => {
      const editor = editorRef.current;
      if (!editor) return;
      if (!caretRef.current || !placeCaret(editor, caretRef.current)) editor.focus();
    });
  };

  const closePicker = (restoreFocus = true) => {
    setPickerOpen(false);
    setQuery('');
    setReplaceId(null);
    setSlotPickKey(null);
    slotArmedRef.current = false;
    setActiveOptionIndex(0);
    onCancelScenePick();
    if (restoreFocus) restoreEditorFocus();
  };

  const commitEditor = (root: HTMLElement, requestedCaret?: CaretPoint | null) => {
    caretRef.current = requestedCaret ?? caretIn(root, fallbackTextId) ?? caretRef.current;
    if (requestedCaret) focusRequest.current = requestedCaret;
    dispatch({ type: 'set-scene-statement', nodes: nodesFromEditor(root, statement?.nodes ?? []) });
  };

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor || composingRef.current || editor.innerHTML === html) return;
    const active = editor.contains(document.activeElement);
    const caret = caretIn(editor, fallbackTextId) ?? caretRef.current;
    editor.innerHTML = html;
    if (active && caret) placeCaret(editor, caret);
  }, [html]);

  useLayoutEffect(() => {
    const activeIds = new Set(
      parts.flatMap((part) => part.kind === 'reference' && sceneHoverPointId !== null && part.pointIds.includes(sceneHoverPointId)
        ? [part.id]
        : []),
    );
    editorRef.current?.querySelectorAll<HTMLElement>('[data-reference-id]').forEach((token) => {
      token.classList.toggle('is-active', activeIds.has(token.dataset.referenceId ?? ''));
    });
  }, [parts, sceneHoverPointId]);

  useLayoutEffect(() => {
    const request = focusRequest.current;
    if (!request || !editorRef.current) return;
    if (placeCaret(editorRef.current, request)) {
      caretRef.current = request;
      focusRequest.current = null;
    }
  }, [nodes]);

  useEffect(() => {
    setActiveOptionIndex(0);
  }, [query]);

  useEffect(() => {
    if (activeOptionIndex >= shownOptions.length) setActiveOptionIndex(Math.max(0, shownOptions.length - 1));
  }, [activeOptionIndex, shownOptions.length]);

  useEffect(() => {
    if (!replaceId || statement?.nodes.some((node) => node.id === replaceId)) return;
    setReplaceId(null);
    setPickerOpen(false);
    setQuery('');
    onCancelScenePick();
  }, [onCancelScenePick, replaceId, statement?.nodes]);

  useEffect(() => {
    if (!pendingRemoveId || statement?.nodes.some((node) => node.id === pendingRemoveId)) return;
    setPendingRemoveId(null);
  }, [pendingRemoveId, statement?.nodes]);

  // Поле дождалось объекта — с чертежа или из списка — и ожидание ушло дальше: список
  // закрывается сам. До того как ожидание включилось, закрывать нечего.
  useEffect(() => {
    if (!slotPickKey) {
      slotArmedRef.current = false;
      return;
    }
    if (state.activeSlot === slotPickKey) {
      slotArmedRef.current = true;
      return;
    }
    if (slotArmedRef.current) closePicker(false);
    // `closePicker` меняет только состояние этого списка.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotPickKey, state.activeSlot]);

  useEffect(() => {
    setPickerOpen(false);
    setReplaceId(null);
    setSlotPickKey(null);
    setQuery('');
    setPendingRemoveId(null);
    onCancelScenePick();
    // Смена документа или типа не должна оставлять picker от старого условия.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.documentId, state.taskKind]);

  useEffect(() => () => cancelScenePickRef.current(), []);

  const choose = (picked: StatementReference) => {
    if (!statement) return;
    // A click reaches a face in whatever traversal the hull gave it, which says nothing about
    // how the face is called. The statement prints a token in its stored order and solutions
    // follow it, so a token made by a click is stored in the platform's own name for the face.
    const reference: StatementReference = picked.kind === 'face'
      ? { ...picked, refs: faceRefsForDisplay(state.scene, picked.refs) }
      : picked;
    if (pickSlot) {
      // Поле задачи заполняется теми же действиями, что и щелчком по чертежу: текст
      // условия называет поле, а не хранит вторую копию его значения.
      const fill = fillSlotActions(pickSlot, reference);
      if (!fill) return;
      for (const action of fill) dispatch(action);
      closePicker(false);
      return;
    }
    if (replaceId && statement.nodes.some((node) => node.id === replaceId && node.kind === 'reference')) {
      focusRequest.current = caretRef.current;
      dispatch({ type: 'replace-statement-reference', id: replaceId, reference });
    } else {
      const inserted = insertReference(statement.nodes, caretRef.current, reference);
      focusRequest.current = inserted.focus;
      dispatch({ type: 'set-scene-statement', nodes: inserted.nodes });
    }
    closePicker(false);
  };

  useEffect(() => {
    if (!pickedReference) return;
    choose(pickedReference);
    // `choose` намеренно использует последнюю позицию курсора и режим замены.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedReference]);

  if (!statement) return null;
  const broken = parts.some((part) => part.kind === 'reference' && part.broken);
  const pendingRemove = (() => {
    if (!pendingRemoveId) return null;
    const part = parts.find((candidate) => candidate.kind === 'reference' && candidate.id === pendingRemoveId);
    const slot = part?.kind === 'reference' ? referencedSlot(state, part.reference) : null;
    return { id: pendingRemoveId, part, slot };
  })();

  return (
    <div className="statement-editor">
      {pendingRemove?.part ? (
        <ConfirmModal
          title={pendingRemove.slot ? 'Не называть это поле в условии?' : 'Удалить объект из условия?'}
          consequence={pendingRemove.slot
            // Поле остаётся полем задачи: условие не вход решателя (D-012), и учитель
            // вправе сформулировать его своими словами. Панель задачи после этого скажет,
            // что условие поле не называет, и вернёт плейсхолдер одной кнопкой.
            ? `Поле «${pendingRemove.slot.label}» останется в данных задачи, но текст условия перестанет его называть.`
            : `Объект «${pendingRemove.part.text}» будет убран из текста условия.`}
          confirmLabel={pendingRemove.slot ? 'Убрать из текста' : 'Удалить'}
          onConfirm={() => dispatch({ type: 'set-scene-statement', nodes: removeReference(statement.nodes, pendingRemove.id) })}
          onClose={() => setPendingRemoveId(null)}
        />
      ) : null}
      <div
        ref={editorRef}
        className="statement-editor__surface"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Условие, связанное с фигурой"
        data-placeholder="Введите условие задачи"
        onFocus={rememberCaret}
        onMouseUp={rememberCaret}
        onMouseOver={(event) => {
          const id = (event.target as Element).closest<HTMLElement>('[data-reference-id]')?.dataset.referenceId;
          const part = parts.find((candidate) => candidate.kind === 'reference' && candidate.id === id);
          if (part?.kind === 'reference') onReferenceFocus(part.reference);
        }}
        onMouseOut={(event) => {
          if ((event.relatedTarget as Element | null)?.closest?.('[data-reference-id]')) return;
          onReferenceFocus(null);
        }}
        onClick={(event) => {
          const target = event.target as Element;
          const removeId = target.closest<HTMLElement>('[data-token-remove]')?.dataset.tokenRemove;
          if (removeId) {
            const part = parts.find((candidate) => candidate.kind === 'reference' && candidate.id === removeId);
            if (part?.kind !== 'reference') return;
            const removal = statementNodeRemoval(state, part.id, part.reference);
            // Заполненное (полностью или частично) поле задачи: крестик стирает выбранное и
            // оставляет плейсхолдер на месте. Убрать само упоминание можно у пустого поля.
            if (removal.kind === 'reset-slot') dispatch({ type: 'restart-slot', key: removal.slot.key });
            else setPendingRemoveId(removeId);
            return;
          }
          const editId = target.closest<HTMLElement>('[data-token-edit]')?.dataset.tokenEdit;
          if (!editId) return;
          const editPart = parts.find((candidate) => candidate.kind === 'reference' && candidate.id === editId);
          const slot = editPart?.kind === 'reference' ? referencedSlot(state, editPart.reference) : null;
          if (slot) {
            // Плейсхолдер поля задачи — это само поле. Щелчок по нему включает ожидание
            // объекта на чертеже и открывает список того, что это поле принимает; повторный
            // щелчок ожидание снимает.
            if (state.activeSlot === slot.key && slotPickKey === slot.key) {
              dispatch({ type: 'set-active-slot', key: null });
              closePicker();
              return;
            }
            rememberCaret();
            dispatch({ type: 'set-active-slot', key: slot.key });
            setReplaceId(null);
            setSlotPickKey(slot.key);
            setQuery('');
            setActiveOptionIndex(0);
            setPickerOpen(true);
            return;
          }
          rememberCaret();
          setReplaceId(editId);
          setSlotPickKey(null);
          setPickerOpen(true);
        }}
        onKeyUp={rememberCaret}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && pickerOpen) {
            event.preventDefault();
            event.stopPropagation();
            closePicker();
            return;
          }
          if (event.key === '@') {
            event.preventDefault();
            rememberCaret();
            setReplaceId(null);
            setSlotPickKey(null);
            setPickerOpen(true);
            setActiveOptionIndex(0);
            return;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            const caret = caretIn(event.currentTarget, fallbackTextId) ?? caretRef.current;
            const inserted = insertBreakAtCaret(statement.nodes, caret);
            caretRef.current = inserted.focus;
            focusRequest.current = inserted.focus;
            dispatch({ type: 'set-scene-statement', nodes: inserted.nodes });
          }
        }}
        onCompositionStart={() => { composingRef.current = true; }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          commitEditor(event.currentTarget);
        }}
        onBeforeInput={(event) => {
          const inputType = (event.nativeEvent as InputEvent).inputType;
          if (inputType !== 'insertParagraph' && inputType !== 'insertLineBreak') return;
          event.preventDefault();
          suppressNextInputRef.current = true;
          queueMicrotask(() => { suppressNextInputRef.current = false; });
          const caret = caretIn(event.currentTarget, fallbackTextId) ?? caretRef.current;
          const inserted = insertBreakAtCaret(statement.nodes, caret);
          caretRef.current = inserted.focus;
          focusRequest.current = inserted.focus;
          dispatch({ type: 'set-scene-statement', nodes: inserted.nodes });
        }}
        onPaste={(event) => {
          event.preventDefault();
          suppressNextInputRef.current = true;
          queueMicrotask(() => { suppressNextInputRef.current = false; });
          const caret = caretIn(event.currentTarget, fallbackTextId) ?? caretRef.current;
          const inserted = insertTextAtCaret(statement.nodes, caret, event.clipboardData.getData('text/plain'));
          caretRef.current = inserted.focus;
          focusRequest.current = inserted.focus;
          dispatch({ type: 'set-scene-statement', nodes: inserted.nodes });
        }}
        onInput={(event) => {
          if (suppressNextInputRef.current) {
            suppressNextInputRef.current = false;
            return;
          }
          if (!composingRef.current) commitEditor(event.currentTarget);
        }}
      />

      <div className="statement-editor__toolbar">
        <Button
          size="sm"
          ariaExpanded={pickerOpen}
          ariaControls={optionsId}
          onClick={() => {
            if (pickerOpen) {
              closePicker();
              return;
            }
            rememberCaret();
            setReplaceId(null);
            setSlotPickKey(null);
            setPickerOpen(true);
            setActiveOptionIndex(0);
          }}
        >
          {pickerOpen ? 'Закрыть выбор' : 'Вставить объект'}
        </Button>
        <span className="hint hint--tight">или нажмите @</span>
      </div>

      {pickerOpen ? (
        <div className={`statement-picker${pickSlot ? ' statement-picker--slot' : ''}`} id={optionsId}>
          {pickSlot ? (
            <p className="statement-picker__head">
              <strong>{pickSlot.label}</strong>
              <span>
                {pickSlot.target
                  ? 'выберите тело'
                  // A plane given by parallelism is one whole value, not points to count;
                  // whatever is picked now starts a plane through points afresh.
                  : isPlaneSlotValue(state.slots[pickSlot.key])
                    ? `сейчас ${describePlane(state.scene, state.slots[pickSlot.key] as PlaneSlotValue, 'field')}`
                    : `${slotIds(state.slots[pickSlot.key]).length} из ${pickSlot.count}`}
                {' · или щёлкните объект на любом чертеже'}
              </span>
            </p>
          ) : null}
          <input
            ref={searchRef}
            className="text-input statement-picker__search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closePicker();
                return;
              }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const direction = event.key === 'ArrowDown' ? 1 : -1;
                setActiveOptionIndex((current) => {
                  if (shownOptions.length === 0) return 0;
                  return (current + direction + shownOptions.length) % shownOptions.length;
                });
                return;
              }
              if (event.key === 'Enter' && activeOption) {
                event.preventDefault();
                choose(activeOption.reference);
              }
            }}
            placeholder={pickSlot ? `Что подставить: ${pickSlot.label.toLocaleLowerCase('ru')}` : 'Точка, прямая, грань или поле задачи'}
            aria-label={pickSlot ? `Поиск объекта для поля «${pickSlot.label}»` : 'Поиск объекта для условия'}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${optionsId}-listbox`}
            aria-activedescendant={activeOption ? `${optionsId}-${activeOption.key.replace(/[^a-zA-Z0-9_-]/g, '-')}` : undefined}
            aria-autocomplete="list"
            autoFocus
          />
          {pickSlot ? null : (
            <Button buttonRef={scenePickTriggerRef} size="sm" active={scenePickActive} onClick={() => {
              rememberCaret();
              onStartScenePick();
            }}>
              Выбрать на фигуре
            </Button>
          )}
          {scenePickActive ? (
            <div className="statement-picker__scene">
              <span>Щёлкните точку, линию или грань в любом видимом чертеже.</span>
              <Button size="sm" variant="ghost" onClick={closePicker}>Отмена</Button>
            </div>
          ) : null}
          <div
            className="statement-picker__options"
            id={`${optionsId}-listbox`}
            role="listbox"
            aria-label={pickSlot ? `Объекты для поля «${pickSlot.label}»` : 'Объекты для условия'}
          >
            {[...new Set(shownOptions.map((option) => option.group))].map((group) => (
              <section key={group} className="statement-picker__group" role="group" aria-label={group}>
                <h4>{group}</h4>
                {shownOptions.filter((option) => option.group === group).map((option) => {
                  const optionIndex = shownOptions.indexOf(option);
                  const active = optionIndex === activeOptionIndex;
                  return <button
                    key={option.key}
                    id={`${optionsId}-${option.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={active ? 'is-active' : undefined}
                    onMouseEnter={() => setActiveOptionIndex(optionIndex)}
                    onClick={() => choose(option.reference)}
                  >
                    {option.label}
                  </button>;
                })}
              </section>
            ))}
            {shownOptions.length === 0 ? (
              <p className="empty">
                {pickSlot && !normalizedQuery
                  ? `На чертеже пока нет объектов, которые принимает поле «${pickSlot.label}».`
                  : 'Ничего не найдено.'}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {broken ? <Callout kind="error" live="assertive">В условии есть недоступные объекты. Замените или удалите их; решение использует данные задачи и остаётся доступно.</Callout> : null}
    </div>
  );
}

export interface StatementEditorProps {
  state: AppState;
  faces: readonly { ids: readonly string[] }[];
  sceneHoverPointId: string | null;
  onReferenceFocus: (reference: StatementReference | null) => void;
  dispatch: (action: Action) => void;
  scenePickActive: boolean;
  pickedReference: StatementReference | null;
  onStartScenePick: () => void;
  onCancelScenePick: () => void;
}

export function StatementEditor(props: StatementEditorProps): ReactNode {
  const { state, dispatch } = props;
  const [confirmFlatten, setConfirmFlatten] = useState(false);
  const changeMode = (mode: 'plain' | 'scene') => {
    if (mode === state.statement.mode) return;
    if (mode === 'plain' && state.statement.mode === 'scene' && state.statement.nodes.some((node) => node.kind === 'reference')) {
      setConfirmFlatten(true);
      return;
    }
    dispatch({ type: 'set-statement-mode', mode });
  };

  return (
    <div className="statement-mode">
      {confirmFlatten ? (
        <ConfirmModal
          title="Сделать условие обычным текстом?"
          consequence="Текущие подписи останутся в тексте, но перестанут обновляться вместе с фигурой. Отмена вернёт связанные объекты."
          confirmLabel="Заменить связанный текст"
          onConfirm={() => dispatch({ type: 'set-statement-mode', mode: 'plain' })}
          onClose={() => setConfirmFlatten(false)}
        />
      ) : null}
      <Segmented
        value={state.statement.mode}
        onChange={changeMode}
        options={[
          { value: 'plain', label: 'Обычный текст' },
          { value: 'scene', label: 'Связанное с фигурой' },
        ]}
      />
      {state.statement.mode === 'plain' ? (
        <>
          <textarea
            className="statement statement--editor"
            value={state.statement.text}
            onChange={(event) => dispatch({ type: 'set-plain-statement', text: event.target.value })}
            aria-label="Обычный текст условия"
            placeholder="Введите условие задачи"
          />
          <p className="hint hint--tight">Этот текст не меняется вместе с фигурой и не используется для вычисления.</p>
        </>
      ) : (
        <>
          <p className="hint hint--tight">Точки, линии, грани и параметры обновляются вместе с фигурой. Решение строится по блоку «Данные задачи».</p>
          <SceneStatementEditor {...props} />
        </>
      )}
    </div>
  );
}