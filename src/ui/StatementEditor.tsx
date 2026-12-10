import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
import {
  Fragment,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Action, AppState } from '../app/store';
import { createStatementNodeId, type StatementNode, type StatementReference } from '../app/document';
import { plainName } from '../math/format';
import { faceRefsForDisplay } from '../model/sceneNames';
import { describePlane } from '../model/sceneWording';
import { getTaskSpec, isPlaneSlotValue, slotHasValue, slotIds, type PlaneSlotValue } from '../solve/types';
import { fillSlotActions } from '../app/slotFill';
import { referencedSlot, statementNodeRemoval } from '../app/statementTokens';
import { statementParts, statementStemParts, type FieldAccent, type StatementPart } from '../tasks/statement';
import { StatementQuestionEditor } from './StatementQuestionEditor';
import { Button, Callout, Explanation, type ExplanationState, Segmented } from './atoms';
import { ConfirmModal } from './Modals';
import { referenceOptions } from '../tasks/statementReferences';
import { StatementGivensEditor } from './StatementGivensEditor';

const REFERENCE_TYPE_LABEL: Record<StatementReference['kind'], string> = {
  figure: tr('фигура'),
  point: tr('точка'),
  line: tr('прямая'),
  face: tr('грань'),
  body: tr('тело'),
  polyhedron: tr('многогранник'),
  parameter: tr('параметр'),
  taskField: tr('данные задачи'),
};

/**
 * How the drawing calls the accent it gave this object. The colour is never the only
 * carrier: the token still says which object it is, and this word says it again for
 * whoever the colour does not reach — the projector at the back of the class, a teacher
 * who does not separate blue from violet.
 */
const ACCENT_WORD: Record<FieldAccent, string> = {
  a: tr('синий на чертеже'),
  b: tr('фиолетовый на чертеже'),
  result: tr('малиновый на чертеже'),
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
  ]
    .filter((name) => name !== null)
    .join(' ');
}

/** The title and the spoken name of a token — one sentence, built once for both views. */
function tokenDescription(part: Extract<StatementPart, { kind: 'reference' }>): { title: string; aria: string } {
  const accent = part.accent ? ` (${ACCENT_WORD[part.accent]})` : '';
  const name = part.reference.kind === 'parameter' && !part.reference.clause && part.valid ? part.label : part.text;
  return {
    title: `${part.label}${accent}`,
    aria: tr('Объект условия, {{0}}: {{1}}{{2}}', [REFERENCE_TYPE_LABEL[part.type], name, part.broken ? tr(' — недоступен') : accent]),
  };
}

function ReferenceToken({
  part,
  ending,
  activePointId,
  onFocus,
  onEdit,
  onRemove,
}: {
  part: Extract<StatementPart, { kind: 'reference' }>;
  ending: string;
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
      // Hover is a mouse's: a touch fires the same compatibility events on a tap and then
      // sends no leave, so the highlight it raised would stay on the drawing and in the chip.
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') onFocus(part.reference);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') onFocus(null);
      }}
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
        <span className="statement-token__label">{part.text}</span>
        {ending && <span className="statement-reference-ending">{ending}</span>}
      </button>
      {onRemove ? (
        <button
          type="button"
          className="statement-token__remove"
          aria-label={tr('Удалить объект «{{0}}» из условия', [part.text])}
          onClick={onRemove}
        >
          ×
        </button>
      ) : null}
    </span>
  );
}

/** Display-only grouping: source text and caret-bearing editor nodes retain their identities. */
function readingParts(parts: readonly StatementPart[]) {
  return parts.map((part, index) => {
    const next = parts[index + 1];
    const ending = part.kind === 'reference' && next?.kind === 'text' ? (next.text.match(/^[.,;:!?…\)\]»”]+/u)?.[0] ?? '') : '';
    const prefix = part.kind === 'text' && parts[index - 1]?.kind === 'reference' ? (part.text.match(/^[.,;:!?…\)\]»”]+/u)?.[0] ?? '') : '';
    return { part: part.kind === 'text' && prefix ? { ...part, text: part.text.slice(prefix.length) } : part, ending };
  });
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
      {readingParts(parts).map(({ part, ending }) =>
        part.kind === 'text' ? (
          <Fragment key={part.id}>{part.text}</Fragment>
        ) : (
          <ReferenceToken key={part.id} part={part} ending={ending} activePointId={activePointId} onFocus={onFocus} />
        ),
      )}
    </p>
  );
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function editorHtml(parts: readonly StatementPart[], removeLabelOf: (part: StatementPart) => string, editing: boolean): string {
  return (editing ? parts.map((part) => ({ part, ending: '' })) : readingParts(parts))
    .map(({ part, ending }) => {
      if (part.kind === 'text') {
        const text =
          part.text === '' ? (editing ? '<br data-caret-placeholder="true">' : '') : escapeHtml(part.text).replace(/\n/g, '<br>');
        return `<span data-text-id="${escapeHtml(part.id)}">${text}</span>`;
      }
      const classes = tokenClassName(part, false);
      const { title, aria } = tokenDescription(part);
      const text = escapeHtml(part.text);
      const label = editing
        ? text
        : `<span class="statement-token__label">${text}</span>` +
          (ending ? `<span class="statement-reference-ending">${escapeHtml(ending)}</span>` : '');
      return (
        `<span class="${classes}" contenteditable="false" data-reference-id="${escapeHtml(part.id)}">` +
        `<button type="button" class="statement-token__value" data-token-edit="${escapeHtml(part.id)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(aria)}">${label}</button>` +
        (editing
          ? `<button type="button" class="statement-token__remove" data-token-remove="${escapeHtml(part.id)}" aria-label="${escapeHtml(removeLabelOf(part))}">×</button>`
          : '') +
        '</span>'
      );
    })
    .join('');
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
  const references = new Map(previous.flatMap((node) => (node.kind === 'reference' ? [[node.id, node] as const] : [])));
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
  const element = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement;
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

function insertBreakAtCaret(nodes: readonly StatementNode[], caret: CaretPoint | null): { nodes: StatementNode[]; focus: CaretPoint } {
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

function insertReference(
  nodes: readonly StatementNode[],
  caret: CaretPoint | null,
  reference: StatementReference,
): { nodes: StatementNode[]; focus: CaretPoint } {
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
  onTaskFieldRequest,
  onReferenceInputStart,
  editing,
  onEditPart,
}: StatementEditorProps & { editing: boolean; onEditPart: () => void }): ReactNode {
  const statement = state.statement.mode === 'scene' ? state.statement : null;
  const nodes = statement?.nodes ?? [];
  const fallbackTextId = [...nodes].reverse().find((node) => node.kind === 'text')?.id;
  const parts = (editing ? statementStemParts : statementParts)(
    state,
    faces.map((face) => face.ids),
  );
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
   * The open list belongs to the task field: it shows only what the field accepts, and puts
   * the chosen object into the field rather than replacing the placeholder with another
   * reference. The drawing is already waiting for an object at that moment — the list and
   * a click on the figure are one and the same waiting.
   */
  const [slotPickKey, setSlotPickKey] = useState<string | null>(null);
  const slotArmedRef = useRef(false);
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null);
  const [activeOptionIndex, setActiveOptionIndex] = useState(0);
  const optionsId = useId();
  const spec = getTaskSpec(state.taskKind);
  const pickSlot = slotPickKey ? (spec.slots.find((slot) => slot.key === slotPickKey) ?? null) : null;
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
  // «A1» and «A₁» are one name: an object must be found by either of the two spellings.
  const normalizedQuery = plainName(query.trim()).toLocaleLowerCase(appLocale());
  const shownOptions = options.filter(
    (option) => !normalizedQuery || plainName(`${option.group} ${option.label}`).toLocaleLowerCase(appLocale()).includes(normalizedQuery),
  );
  const removeLabelOf = (part: StatementPart): string => {
    if (part.kind !== 'reference') return '';
    const removal = statementNodeRemoval(state, part.id, part.reference);
    return removal.kind === 'reset-slot'
      ? tr('Очистить поле «{{0}}»', [removal.slot.label])
      : tr('Убрать «{{0}}» из текста условия', [part.text]);
  };
  const html = useMemo(
    () => editorHtml(parts, removeLabelOf, editing),
    // The label of the cross depends on the value of the task field, which lives in the state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parts, state.slots, state.taskKind, editing],
  );
  const activeOption = shownOptions[activeOptionIndex] ?? null;

  const rememberCaret = () => {
    if (editorRef.current) caretRef.current = caretIn(editorRef.current, fallbackTextId) ?? caretRef.current;
  };

  const restoreEditorFocus = () => {
    requestAnimationFrame(() => {
      const editor = editorRef.current;
      if (!editor) return;
      if (!editing || !caretRef.current || !placeCaret(editor, caretRef.current)) editor.focus();
    });
  };

  const closePicker = (restoreFocus = true) => {
    if (restoreFocus && slotPickKey && state.activeSlot === slotPickKey) dispatch({ type: 'set-active-slot', key: null });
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
    if (!editing) return;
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
      parts.flatMap((part) =>
        part.kind === 'reference' && sceneHoverPointId !== null && part.pointIds.includes(sceneHoverPointId) ? [part.id] : [],
      ),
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

  // The field has received its object — from the drawing or from the list — and the waiting
  // has moved on: the list closes by itself. Before the waiting was switched on, there is nothing to close.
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
    // `closePicker` changes only this list's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotPickKey, state.activeSlot]);

  useEffect(() => {
    setPickerOpen(false);
    setReplaceId(null);
    setSlotPickKey(null);
    setQuery('');
    setPendingRemoveId(null);
    onCancelScenePick();
    // A change of document or type must not leave a picker from the old statement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.documentId, state.taskKind]);

  useEffect(() => () => cancelScenePickRef.current(), []);

  useEffect(() => {
    if (editing) return;
    if (slotPickKey && state.activeSlot === slotPickKey) dispatch({ type: 'set-active-slot', key: null });
    closePicker(false);
    setPendingRemoveId(null);
    onReferenceFocus(null);
    // Finishing wording also ends its transient captures; semantic fields stay unchanged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const choose = (picked: StatementReference) => {
    if (!statement) return;
    // A click reaches a face in whatever traversal the hull gave it, which says nothing about
    // how the face is called. The statement prints a token in its stored order and solutions
    // follow it, so a token made by a click is stored in the platform's own name for the face.
    const reference: StatementReference =
      picked.kind === 'face' ? { ...picked, refs: faceRefsForDisplay(state.scene, picked.refs) } : picked;
    if (pickSlot) {
      // A task field is filled by the same actions as a click on the drawing: the statement
      // text names the field rather than keeping a second copy of its value.
      const fill = fillSlotActions(pickSlot, reference);
      if (!fill) return;
      for (const action of fill) dispatch(action);
      closePicker(false);
      restoreEditorFocus();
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
    restoreEditorFocus();
  };

  useEffect(() => {
    if (!pickedReference) return;
    choose(pickedReference);
    // `choose` deliberately uses the last cursor position and the replace mode.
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

  // Token markup is inserted as HTML, so pointer and keyboard events both delegate here.
  const referenceAt = (target: EventTarget | null): StatementReference | null => {
    const id = target instanceof Element ? target.closest<HTMLElement>('[data-reference-id]')?.dataset.referenceId : undefined;
    const part = parts.find((candidate) => candidate.kind === 'reference' && candidate.id === id);
    return part?.kind === 'reference' ? part.reference : null;
  };

  return (
    <div className="statement-editor">
      {pendingRemove?.part ? (
        <ConfirmModal
          title={pendingRemove.slot ? tr('Не называть это поле в условии?') : tr('Удалить объект из условия?')}
          consequence={
            pendingRemove.slot
              ? // The field stays a task field: the statement is not an input of the solver (D-012),
                // and the teacher may word it in their own words. The task panel will then say that
                // the statement does not name the field, and restore the placeholder with one button.
                tr('Поле «{{0}}» останется в данных задачи, но текст условия перестанет его называть.', [pendingRemove.slot.label])
              : tr('Объект «{{0}}» будет убран из текста условия.', [pendingRemove.part.text])
          }
          confirmLabel={pendingRemove.slot ? tr('Убрать из текста') : tr('Удалить')}
          onConfirm={() => {
            dispatch({ type: 'set-scene-statement', nodes: removeReference(statement.nodes, pendingRemove.id) });
            // The dialog promised «Отменить» under the drawing: the line carries it.
            dispatch({ type: 'set-message', message: tr('Объект убран из текста условия'), undo: true, label: tr('Условие') });
          }}
          onClose={() => setPendingRemoveId(null)}
        />
      ) : null}
      <div
        ref={editorRef}
        className={`statement-editor__surface${editing ? '' : ' statement-editor__surface--reading'}`}
        contentEditable={editing}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-readonly={!editing}
        tabIndex={editing ? 0 : -1}
        aria-label={tr('Условие, связанное с фигурой')}
        data-placeholder={tr('Введите условие задачи')}
        onFocus={(event) => {
          rememberCaret();
          onReferenceFocus(referenceAt(event.target));
        }}
        onBlur={(event) => onReferenceFocus(referenceAt(event.relatedTarget))}
        onMouseUp={rememberCaret}
        // Mouse hover only: after a tap the compatibility mouse events never say "out".
        onPointerOver={(event) => {
          if (event.pointerType === 'mouse') onReferenceFocus(referenceAt(event.target));
        }}
        onPointerOut={(event) => {
          if (event.pointerType !== 'mouse' || referenceAt(event.relatedTarget)) return;
          onReferenceFocus(null);
        }}
        onClick={(event) => {
          const target = event.target as Element;
          const removeId = target.closest<HTMLElement>('[data-token-remove]')?.dataset.tokenRemove;
          if (removeId) {
            const part = parts.find((candidate) => candidate.kind === 'reference' && candidate.id === removeId);
            if (part?.kind !== 'reference') return;
            const removal = statementNodeRemoval(state, part.id, part.reference);
            // A filled (fully or partly) task field: the cross erases the chosen value and leaves
            // the placeholder in place. The mention itself can be removed from an empty field.
            if (removal.kind === 'reset-slot') dispatch({ type: 'restart-slot', key: removal.slot.key });
            else setPendingRemoveId(removeId);
            return;
          }
          const editId = target.closest<HTMLElement>('[data-token-edit]')?.dataset.tokenEdit;
          if (!editId) return;
          const editPart = parts.find((candidate) => candidate.kind === 'reference' && candidate.id === editId);
          const slot = editPart?.kind === 'reference' ? referencedSlot(state, editPart.reference) : null;
          if (slot) {
            if (onTaskFieldRequest) {
              onTaskFieldRequest(slot.key);
              return;
            }
            // A task field's placeholder is the field itself. A click on it switches on waiting
            // for an object on the drawing and opens the list of what this field accepts; a
            // second click cancels the waiting.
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
          if (!nodes.some(({ id }) => id === editId)) {
            onEditPart();
            return;
          }
          rememberCaret();
          onReferenceInputStart?.();
          setReplaceId(editId);
          setSlotPickKey(null);
          setPickerOpen(true);
        }}
        onKeyUp={rememberCaret}
        onKeyDown={(event) => {
          if (!editing) return;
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
        onCompositionStart={() => {
          if (!editing) return;
          composingRef.current = true;
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          commitEditor(event.currentTarget);
        }}
        onBeforeInput={(event) => {
          if (!editing) return;
          const inputType = (event.nativeEvent as InputEvent).inputType;
          if (inputType !== 'insertParagraph' && inputType !== 'insertLineBreak') return;
          event.preventDefault();
          suppressNextInputRef.current = true;
          queueMicrotask(() => {
            suppressNextInputRef.current = false;
          });
          const caret = caretIn(event.currentTarget, fallbackTextId) ?? caretRef.current;
          const inserted = insertBreakAtCaret(statement.nodes, caret);
          caretRef.current = inserted.focus;
          focusRequest.current = inserted.focus;
          dispatch({ type: 'set-scene-statement', nodes: inserted.nodes });
        }}
        onPaste={(event) => {
          if (!editing) return;
          event.preventDefault();
          suppressNextInputRef.current = true;
          queueMicrotask(() => {
            suppressNextInputRef.current = false;
          });
          const caret = caretIn(event.currentTarget, fallbackTextId) ?? caretRef.current;
          const inserted = insertTextAtCaret(statement.nodes, caret, event.clipboardData.getData('text/plain'));
          caretRef.current = inserted.focus;
          focusRequest.current = inserted.focus;
          dispatch({ type: 'set-scene-statement', nodes: inserted.nodes });
        }}
        onInput={(event) => {
          if (!editing) return;
          if (suppressNextInputRef.current) {
            suppressNextInputRef.current = false;
            return;
          }
          if (!composingRef.current) commitEditor(event.currentTarget);
        }}
      />

      {editing ? (
        <div className="statement-editor__toolbar">
          <Button
            size="sm"
            variant="ghost"
            ariaExpanded={pickerOpen}
            ariaControls={optionsId}
            onClick={() => {
              if (pickerOpen) {
                closePicker();
                return;
              }
              onReferenceInputStart?.();
              rememberCaret();
              setReplaceId(null);
              setSlotPickKey(null);
              setPickerOpen(true);
              setActiveOptionIndex(0);
            }}
          >
            {pickerOpen ? tr('Закрыть выбор') : tr('Вставить объект')}
          </Button>
          <span className="hint hint--tight">{tr('или нажмите @')}</span>
        </div>
      ) : null}

      {pickerOpen ? (
        <div className={`statement-picker${pickSlot ? ' statement-picker--slot' : ''}`} id={optionsId}>
          {pickSlot ? (
            <p className="statement-picker__head">
              <strong>{pickSlot.label}</strong>
              <span>
                {pickSlot.target
                  ? tr('выберите тело')
                  : // A plane given by parallelism is one whole value, not points to count;
                    // whatever is picked now starts a plane through points afresh.
                    isPlaneSlotValue(state.slots[pickSlot.key])
                    ? tr('сейчас {{0}}', [describePlane(state.scene, state.slots[pickSlot.key] as PlaneSlotValue, 'field')])
                    : tr('{{0}} из {{1}}', [slotIds(state.slots[pickSlot.key]).length, pickSlot.count])}
                {tr(' · или щёлкните объект на любом чертеже')}
              </span>
            </p>
          ) : null}
          {pickSlot && slotHasValue(state.slots[pickSlot.key]) ? (
            <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'restart-slot', key: pickSlot.key })}>
              {tr('Очистить поле «{{0}}»', [pickSlot.label])}
            </Button>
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
            placeholder={
              pickSlot
                ? tr('Что подставить: {{0}}', [pickSlot.label.toLocaleLowerCase(appLocale())])
                : tr('Точка, прямая, грань или поле задачи')
            }
            aria-label={pickSlot ? tr('Поиск объекта для поля «{{0}}»', [pickSlot.label]) : tr('Поиск объекта для условия')}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${optionsId}-listbox`}
            aria-activedescendant={activeOption ? `${optionsId}-${activeOption.key.replace(/[^a-zA-Z0-9_-]/g, '-')}` : undefined}
            aria-autocomplete="list"
            autoFocus
          />
          {pickSlot ? null : (
            <Button
              buttonRef={scenePickTriggerRef}
              size="sm"
              active={scenePickActive}
              onClick={() => {
                rememberCaret();
                onStartScenePick();
              }}
            >
              {tr('Выбрать на фигуре')}
            </Button>
          )}
          {scenePickActive ? (
            <div className="statement-picker__scene">
              <span>{tr('Щёлкните точку, линию или грань на любом видимом чертеже.')}</span>
              <Button size="sm" variant="ghost" onClick={closePicker}>
                {tr('Отмена')}
              </Button>
            </div>
          ) : null}
          <div
            className="statement-picker__options"
            id={`${optionsId}-listbox`}
            role="listbox"
            aria-label={pickSlot ? tr('Объекты для поля «{{0}}»', [pickSlot.label]) : tr('Объекты для условия')}
          >
            {[...new Set(shownOptions.map((option) => option.group))].map((group) => (
              <section key={group} className="statement-picker__group" role="group" aria-label={group}>
                <h4>{group}</h4>
                {shownOptions
                  .filter((option) => option.group === group)
                  .map((option) => {
                    const optionIndex = shownOptions.indexOf(option);
                    const active = optionIndex === activeOptionIndex;
                    return (
                      <button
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
                      </button>
                    );
                  })}
              </section>
            ))}
            {shownOptions.length === 0 ? (
              <p className="empty">
                {pickSlot && !normalizedQuery
                  ? tr('На чертеже пока нет объектов, которые принимает поле «{{0}}».', [pickSlot.label])
                  : tr('Ничего не найдено.')}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {broken ? (
        <Callout kind="error" live="assertive">
          {tr('В условии есть недоступные объекты. Замените или удалите их; решение использует данные задачи и остаётся доступно.')}
        </Callout>
      ) : null}
    </div>
  );
}

export interface StatementEditorHandle {
  editWording: () => void;
}

export interface StatementEditorProps {
  canEdit?: boolean;
  editorHandle?: Ref<StatementEditorHandle>;
  /** Task-field shortcuts enter the same canonical input session as the Question rows. */
  onTaskFieldRequest?: (key: string) => void;
  onBeginWording?: () => void;
  onReferenceInputStart?: () => void;
  heading?: ReactNode;
  /** The "?" of the statement's heading in the panel: what each mode means is read from it. */
  explanation: ExplanationState;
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
  const { state, dispatch, explanation } = props;
  const [confirmFlatten, setConfirmFlatten] = useState(false);
  const [editing, setEditing] = useState(false);
  const surfaceRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(
    props.editorHandle,
    () => ({
      editWording: () => {
        props.onBeginWording?.();
        setEditing(true);
        surfaceRef.current?.querySelector<HTMLElement>('[contenteditable="true"], textarea')?.focus();
      },
    }),
    [],
  );
  useEffect(() => {
    setEditing(false);
    setConfirmFlatten(false);
  }, [state.documentId, state.taskKind]);
  useLayoutEffect(() => {
    if (editing) surfaceRef.current?.querySelector<HTMLElement>('[contenteditable="true"], textarea')?.focus();
  }, [editing, state.statement.mode]);
  useEffect(() => {
    if (props.canEdit === false) {
      setEditing(false);
      setConfirmFlatten(false);
    }
  }, [props.canEdit]);
  const changeMode = (mode: 'plain' | 'scene') => {
    if (mode === state.statement.mode) return;
    if (mode === 'plain' && state.statement.mode === 'scene' && state.statement.nodes.some((node) => node.kind === 'reference')) {
      setConfirmFlatten(true);
      return;
    }
    dispatch({ type: 'set-statement-mode', mode });
  };

  return (
    <div className="statement-mode" ref={surfaceRef}>
      <div className="task-subsection__head statement-mode__head">
        {props.heading}
        <div className="statement-mode__actions" hidden={props.canEdit === false}>
          <Button
            size="sm"
            active={editing}
            onClick={() => {
              if (!editing) props.onBeginWording?.();
              setEditing(!editing);
              if (editing) {
                props.onCancelScenePick();
                props.onReferenceFocus(null);
              }
            }}
          >
            {editing ? tr('Завершить редактирование') : tr('Редактировать текст')}
          </Button>
        </div>
      </div>
      {confirmFlatten ? (
        <ConfirmModal
          title={tr('Сделать условие обычным текстом?')}
          consequence={tr(
            'Текущие подписи останутся в тексте, но перестанут обновляться вместе с фигурой. Отмена вернёт связанные объекты.',
          )}
          confirmLabel={tr('Заменить связанный текст')}
          onConfirm={() => {
            dispatch({ type: 'set-statement-mode', mode: 'plain' });
            dispatch({ type: 'set-message', message: tr('Условие стало обычным текстом'), undo: true, label: tr('Условие') });
          }}
          onClose={() => setConfirmFlatten(false)}
        />
      ) : null}
      {editing ? (
        <details className="statement-text-options">
          <summary>{tr('Параметры текста')}</summary>
          <p className="hint hint--tight">
            {tr(
              'Связанный текст обновляет имена объектов и значения вместе с чертежом. Обычный текст сохраняет текущие слова без обновления.',
            )}
          </p>
          <Segmented
            value={state.statement.mode}
            onChange={changeMode}
            options={[
              { value: 'plain', label: tr('Обычный текст') },
              { value: 'scene', label: tr('Связанное с фигурой') },
            ]}
          />
        </details>
      ) : null}
      {/* What the chosen mode means is read from the "?" of the statement's heading. */}
      <Explanation explanation={explanation}>
        <p className="hint hint--tight">
          {state.statement.mode === 'plain'
            ? tr('Этот текст не меняется вместе с фигурой и не используется для вычисления.')
            : tr('Точки, линии, грани и параметры обновляются вместе с фигурой. Решение строится по блоку «Вопрос задачи».')}
        </p>
      </Explanation>
      {state.statement.mode === 'plain' ? (
        editing ? (
          <textarea
            className="statement statement--editor"
            value={state.statement.text}
            onChange={(event) => dispatch({ type: 'set-plain-statement', text: event.target.value })}
            aria-label={tr('Обычный текст условия')}
            placeholder={tr('Введите условие задачи')}
          />
        ) : state.statement.parts ? (
          <StatementView parts={statementParts(state)} activePointId={props.sceneHoverPointId} onFocus={props.onReferenceFocus} />
        ) : (
          <p className="statement statement--plain-reading">{state.statement.text || tr('Введите условие задачи')}</p>
        )
      ) : (
        <SceneStatementEditor
          {...props}
          editing={editing}
          onEditPart={() => {
            props.onBeginWording?.();
            setEditing(true);
          }}
        />
      )}
      {editing ? <StatementQuestionEditor key={state.documentId} state={state} dispatch={dispatch} /> : null}
      {state.statement.mode === 'scene' && !state.statement.edited && state.statement.generator?.kind === 'scene' ? (
        <StatementGivensEditor
          key={`${state.documentId}:${state.taskKind}`}
          visible={props.canEdit !== false && !editing}
          text={state.statement.generator.commonGivens}
          onOpen={() => {
            props.onReferenceInputStart?.();
            props.onCancelScenePick();
            props.onReferenceFocus(null);
          }}
          onChange={(text) => dispatch({ type: 'set-statement-givens', text })}
        />
      ) : null}
    </div>
  );
}
