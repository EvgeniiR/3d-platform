# Live scene notes: design and implementation plan

Status: implemented and verified.

## Goal and scope

Replace temporary drawing on a captured picture with temporary notes over the live 3D
scene. A teacher can write a formula beside the figure, return to construction or camera
navigation, and keep the formula visible. There is no snapshot annotation mode.

Notes are screen-space explanation, never mathematical objects. They do not follow a
vertex, edge, face, camera orbit or zoom. They do not enter document persistence, exports,
shares or the document's undo history (D-016). Persistent schematic work still belongs to
the Sketch page. No document migration or new ADR entry is required.

## Interaction design

- The existing entry in the upper-right scene corner becomes **«Пометки»**, with a pencil
  icon. During editing the same entry becomes **«К фигуре»**, keeping the primary exit
  in one stable location. It remains available in preparation and presentation. Opening
  notes never changes presentation mode or resizes the workspace.
- Opening notes selects the pencil, restores any existing notes and their undo history,
  and makes hidden notes visible. Starting notes cancels unfinished geometric capture
  through existing cancellation actions and returns the geometry tool to selection.
- While editing, the existing left tool-rail slot contains the notes toolbar: pencil,
  marker, text, whole-note deletion, Undo, Redo and Clear. Keep recognizable icons and
  visible Russian labels. Use the same rail width; scroll vertically on short screens.
  Do not float tools over the figure, side panels, or unrelated controls.
- A prominent **«К фигуре»** action ends notes editing. Completed notes remain visible;
  their overlay then accepts neither pointer input nor keyboard focus. All ordinary scene
  navigation, selection, construction and solution controls work through the overlay.
- When notes exist, the entry area additionally offers **«Скрыть пометки»** or
  **«Показать пометки»**. Hiding ends editing, preserves content/history, and removes all
  note hit targets. Showing does not enter editing. Use visible words, not an eye icon
  alone. Allow the control group to wrap within a narrow scene.
- **«Очистить»** clears notes as one reversible notes-history action and keeps editing
  open, making Undo immediately available. It does not close the mode or change geometry.
- The editing hint states **«Пометки закреплены на экране и не следуют за фигурой.»**
  A compact secondary explanation states that notes are temporary and disappear when
  another task is opened or the page reloads. This information belongs to editing/help,
  not a permanent large banner over the scene.
- Existing pencil, translucent marker, text editing/dragging, eraser sweep, color hierarchy
  and native cursors remain. Text entry retains a visible Done/Cancel route and uses the
  device keyboard on a board. Existing text length limits need not change.
- Escape cancels an unfinished stroke or text edit first; otherwise it ends editing
  without erasing completed notes. Explicitly leaving while text has been edited must
  commit valid text or keep the editor open with its error; never silently lose typing.
- Notes editing owns Undo/Redo when focus is on notes or their tools. Text inputs retain
  native text undo. Normal workspace history works after returning to the figure.
  Workspace shortcuts must not construct, delete, fit or undo geometry behind the notes.
  Ordinary save retains its document meaning, without claiming to save temporary notes.
- Interacting with an ordinary workspace control leaves notes editing before performing
  that control's action. In particular, camera presets, figure tools, solution controls,
  view tabs and dialogs must not leave an invisible notes capture active. Use one clear
  ownership boundary rather than a growing list of disconnected exceptions. A modal
  dialog or an unrelated text field always owns its own keyboard events.
- Primary controls are at least 40 CSS px and work with mouse, touch and keyboard.
  Secondary pointers, pointer cancellation, lost capture and resize cancel an unfinished
  gesture without committing partial work. Camera gestures cannot occur during writing.

## Coordinates and lifetime

Keep one independent 2D reference frame for notes in the scene viewport. Reuse the
existing uniform fitting arithmetic where appropriate, but remove dependence on a bitmap
or its copied labels. Resize scales notes uniformly and keeps completed notes visible;
do not normalize x and y independently and distort handwriting. Camera changes never
change note coordinates. Opening/closing the toolbar must not change the viewport bounds.

Own the notes session above the conditionally mounted ScenePanel, so leaving the Figure
tab or switching the paired figure off preserves notes. On returning, notes are passive.
There is no note overlay on the net, projection or Sketch; they keep their own tools.
Presentation transitions retain notes but end editing. If a responsive layout hides the
scene, cancel any unfinished draft and end editing while retaining completed notes. Ordinary geometry edits, undo,
task-field changes and save/save-as retain notes. Actual document replacement (including
reopening the same saved document), a fresh task and reload clear notes and their history.
Do not use document id alone as the lifetime key: save-as can change identity without
opening a different workspace. Use the existing replacement/action boundaries.

## Implementation sequence

1. Separate notes content/history, visibility and editing state from the rendering
   component. Put session ownership at the workspace level and connect explicit reset
   boundaries. Keep the pure item/history/eraser logic separate from document reducers.
2. Replace the modal captured-image surface with a transparent scene-local overlay.
   Extract the toolbar for the existing rail slot. Retain coordinate conversion, gesture
   batching, text measurement and consistent stroke drawing/picking.
3. Integrate entry, return, visibility and input ownership with App, ScenePanel, the rail,
   camera and keyboard paths. Remove automatic presentation and obsolete snapshot code
   if it has no remaining consumers. Never introduce a second geometry command model.
4. Replace obsolete snapshot browser tests with live-notes user scenarios; retain useful
   pure history, fitting, eraser and gesture checks. Update first-open/reload board coverage.
5. Update README, built-in Russian help and the current architecture description together.
   Keep this plan consistent with any reviewed implementation refinements.
6. Run mandatory checks, relevant browser suites and the affected teacher walkthrough.
   Review screenshots and correct findings before declaring the feature complete.

## Verification and acceptance

- `npm run typecheck`, `npm test`, and a production build.
- Run browser tests directly with `npm exec playwright test`, including notes, board,
  layout and presentation/keyboard scenarios affected by the integration. Never use
  `npm run test:e2e` or `npm run check` in the agent environment. For a concurrent run use
  E2E_PORT=4207, E2E_BUILD_DIR=dist-e2e-notes, E2E_OUTPUT_DIR=test-results-notes.
- Draw and type beside the figure; return; orbit/zoom and create a construction; verify
  notes stay visible and screen-anchored while the real scene changes. Sweep camera
  changes and viewport aspect ratios rather than relying on one example.
- Verify hide/show, editing a hidden session, separate histories, reversible clear,
  text edit/move, fast eraser sweeps, interrupted gestures and secondary pointers.
- Verify mouse and touch without accidental trailing clicks. Confirm passive or hidden
  notes never intercept picking or remain tabbable.
- Verify external controls, modal dialogs, text fields and keyboard shortcuts have one
  active owner. Include Escape from text editing and from idle notes editing.
- Verify notes survive representation/presentation switches and save-as, but actual
  document replacement and reload produce the complete neutral board with no notes.
- Perform the affected teacher walkthrough at desktop 1920x1080 (DPR 1) and board
  1920x1080 (DPR 2, touch/coarse pointer). Include journeys 1, 4 and 5 where affected;
  report any partial/out-of-scope portions honestly. Store evidence under ignored
  walkthrough/<date>-scene-notes/, inspect screenshots, and remove one-off scripts.

The implementation agent owns production code, documentation, unit checks and integration
suites. A separate testing agent owns the notes and neutral-board browser scenarios. Both
use `gpt-5.6-luna`. The parent agent owns this design, independent review and visual acceptance.
