/** An explicit, transient request to fill one construction form field. */
import { isLineSelection, type OperandKind, type SceneObjectSelection } from './selection';
import { acceptsOperand } from './objectActions';
import { canonicalEdgeKey, canonicalFaceKey } from '../model/sceneObjects';

export type FormOperandKind = 'point' | 'line' | 'face' | 'body' | 'plane';
export interface FormOperandRequest {
  owner: string;
  title: string;
  accepts: readonly OperandKind[];
  /** Returns false for an object outside this field's currently offered choices. */
  pick: (selection: SceneObjectSelection) => boolean;
  /** The capture stays open after an accepted pick, until the teacher ends it: a list that takes several objects. */
  keep?: true;
  /** Keep the contextual form's selected source while a missing operand is picked. */
  retainSource?: true;
}
export const formOperandKinds = (kind: FormOperandKind): readonly OperandKind[] => (kind === 'plane' ? ['face', 'section'] : [kind]);

/** Match mathematical identity, preserving the form's own value and allowed-option guards. */
export function formOperandValue(kind: FormOperandKind, selection: SceneObjectSelection, values: readonly string[]): string | null {
  if (!acceptsOperand({ accepts: formOperandKinds(kind) }, selection)) return null;
  if (isLineSelection(selection)) {
    const key = canonicalEdgeKey(...selection.pointIds);
    return values.includes(key) ? key : null;
  }
  if (selection.kind === 'face') {
    const key = canonicalFaceKey(selection.ids);
    return values.find((value) => (kind === 'plane' ? value === `face:${key}` : canonicalFaceKey(value.split('|')) === key)) ?? null;
  }
  if (selection.kind === 'segment' || selection.kind === 'edge') {
    const value = canonicalEdgeKey(...selection.pointIds);
    return values.includes(value) ? value : null;
  }
  if ('id' in selection) {
    const value = kind === 'plane' ? `section:${selection.id}` : selection.id;
    return values.includes(value) ? value : null;
  }
  return null;
}
