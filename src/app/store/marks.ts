/** Handlers for a teacher's marks on the figure: making a claim, changing its count and colour, and removing it. */
import { tr } from '../../i18n/messages';
import { capitalize } from '../../math/format';
import { computeFigure } from '../../model/figure';
import { edgeKeys } from '../../model/parallelPlans';
import { planDihedral, type DihedralRequest } from '../dihedralConstruction';
import { builtConstruction } from './built';
import { markCount, markPoints, newMarkId, sceneMarks, type NewMark } from '../../model/markDefinition';
import { markRefusal } from '../../model/marks';
import { resolveScene } from '../../model/resolveScene';
import { updateMark, withMark, withoutMark } from '../../model/sceneObjects';
import { describeMark } from '../../model/sceneWording';
import type { MarkCount } from '../../model/types';
import type { SegmentColor } from '../../scene/palette';
import { hasLivePointRefs } from './common';
import { note, undoable } from './messages';
import type { Handlers } from './types';

export type MarkAction =
  /**
   * A claim made on the figure. The exact model checks it first (`markRefusal`): a false claim is refused in
   * words and nothing is stored. The same claim made again with another count changes the count.
   */
  | { type: 'add-mark'; mark: NewMark }
  | { type: 'add-dihedral-angle'; request: DihedralRequest }
  | { type: 'remove-mark'; id: string }
  | { type: 'set-mark-count'; id: string; count: MarkCount }
  | { type: 'set-mark-color'; id: string; color: SegmentColor };

export const markHandlers: Handlers<MarkAction> = {
  'add-mark': (state, action) => {
    if (!hasLivePointRefs(state.scene, markPoints(action.mark))) return state;
    const refusal = markRefusal(state.scene, resolveScene(state.scene), action.mark);
    if (refusal !== null) return { ...state, message: note(refusal) };
    const id = newMarkId(action.mark);
    const existing = sceneMarks(state.scene).find((mark) => mark.id === id);
    if (existing && markCount(existing) === markCount(action.mark)) {
      return { ...state, message: note(tr('Такая отметка уже есть.')) };
    }
    return { ...state, scene: withMark(state.scene, action.mark), message: null };
  },

  'add-dihedral-angle': (state, action) => {
    const resolved = resolveScene(state.scene);
    const plan = planDihedral(state.scene, resolved, edgeKeys(computeFigure(state.scene, resolved).faces), action.request);
    return plan.ok ? builtConstruction(state, plan) : { ...state, message: note(plan.reason) };
  },

  'remove-mark': (state, action) => {
    const mark = sceneMarks(state.scene).find((item) => item.id === action.id);
    if (!mark) return state;
    return {
      ...state,
      scene: withoutMark(state.scene, action.id),
      message: undoable(tr('{{0}} удалена', [capitalize(describeMark(state.scene, mark))])),
    };
  },

  'set-mark-count': (state, action) => {
    const mark = sceneMarks(state.scene).find((item) => item.id === action.id);
    if (!mark || mark.kind === 'right-angle' || markCount(mark) === action.count) return state;
    const patch =
      mark.kind === 'angle' ? { arcs: action.count } : mark.kind === 'equal' ? { ticks: action.count } : { arrows: action.count };
    const changed = updateMark(state.scene, action.id, patch);
    // Two angle marks with the same arcs assert equal angles, so the new count is a new claim.
    const claim = sceneMarks(changed).find((item) => item.id === action.id);
    if (!claim) return state;
    const { id: _id, ...rest } = claim;
    const refusal = markRefusal(withoutMark(state.scene, action.id), resolveScene(state.scene), rest);
    return refusal === null ? { ...state, scene: changed } : { ...state, message: note(refusal) };
  },

  'set-mark-color': (state, action) => {
    const mark = sceneMarks(state.scene).find((item) => item.id === action.id);
    if (!mark || mark.color === action.color) return state;
    return { ...state, scene: updateMark(state.scene, action.id, { color: action.color }) };
  },
};
