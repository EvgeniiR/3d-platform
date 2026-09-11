# Help delivery plan

Status: implemented; focused help verification and independent copy review passed, 2026-09-11. No commits.

## Outcome and choice

A first-time teacher must be able to read an action and immediately perform it without
remembering a closed article. Preserve the illustrated handbook for lookup and add an
explicit handoff from its five-step example to a short instruction strip above the working
area. This is a bounded version of the companion alternative: it uses the same five steps
and keeps the existing construction column, drawing, and task column at their full widths.
It neither opens a fourth column nor covers controls with a floating card.

The reason is the novice workflow, not implementation cost. A modal alone requires repeated
close/read/reopen cycles; a full companion reference rail consumes space needed for the very
controls being taught. The strip should show the current title and two or three short
actions while the teacher does them. Reference reading remains in the wide handbook.

The existing first-visit invitation and its selected “Короткое знакомство” action remain.
At widths where authoring columns are drawers, the same invitation appears once above the
workspace; desktop placement remains in the construction column.
It opens the illustrated lesson. An explicit “Попробовать с подсказкой” action hands the current
step to the strip without changing the real document, current editor, or active task mode. Back/Next in either view changes only help progress. The strip offers
“Открыть справку” and “Скрыть подсказку”; it does not evaluate completion or manipulate the
scene. Navigation is never shown as completed work: no completion checkmarks or automatic advancement. The same lesson state backs both presentations. Normal Help reopens the last reading
position; selecting the invitation deliberately starts the lesson at step one.

## State and interaction contract

- Own transient help state above the conditional modal: current topic, tutorial step,
  reference return step, per-topic scroll position, topic/item disclosure state, and
  companion visibility. A page reload resets it. Only the existing welcome dismissal is
  stored in the browser; no document, account, history, export, or share field is added.
- Selecting First lesson resumes its step. “К первому шагу” explicitly restarts navigation.
  Reference detours and closing/reopening preserve the step; each topic restores its own
  scroll position. Changing a tutorial step starts that step at its top.
- The strip is a non-modal labelled region in normal layout. It does not trap focus and
  introduces no invisible hit areas. Opening full help still uses the existing modal/focus
  layer. Closing full help restores the invoking control or the stable Help entry if the
  former disappeared. Keyboard undo protection applies to modal practice, not to normal
  scene work while the strip is visible.
- Suppress the strip while presentation is active, and restore it when preparation resumes.
  Other dialogs render above the normal workspace; no duplicate modal is created. Hiding
  the strip does not reset progress. A compact arrangement at short/narrow sizes must leave
  the scene and essential workspace panels usable.
- The tutorial never replaces meaningful work. Instructions describe manual actions and
  use the point name actually created in an existing scene. The built-in sample is clearly
  an illustration, not a hidden document load.

## Implementation sequence

1. Refactor help state and shared step content before changing composition. Add the
   read/do handoff and instruction strip. Verify reading-state restoration, modal focus,
   disclosure identity, and scene/history isolation.
2. Redesign the modal rail into “Знакомство” and “Справочник”, remove reference numbers
   and repetitive subtitles, use one coherent type scale including coarse-pointer growth,
   and reclaim reference footer space with a visible close/return action. Keep all seven
   destinations directly reachable; narrow fallback exposes a labelled topic selector.
3. Recompose each reference article around its first useful answer and one media area:
   - Input: practice beside three notation examples, remaining examples under “Все примеры”;
     clearly labelled number/unit/display rows; remaining field grammar under “Другие поля”.
     No duplicated full example table and chip gallery.
   - Build: midpoint instructions beside inspector/result media; short disclosures for
     segments, editing/moving, additional bodies, and finding/restoring objects.
   - Solve: question → fields → solve/reveal beside a useful point chooser crop; preserve
     the prose/data distinction and exact section limits in their relevant details.
   - Draw: four real previews of the same cube, one selected at a time; explain the chosen
     view next to its image. Preserve the sketch/exact-calculation boundary.
   - Save: save → open elsewhere → solve again → present, with stage-relevant media and
     explicit named-save versus draft behavior; file/link/account details stay optional.
   - Troubleshooting: four actionable symptoms first; mouse/board gestures below.
4. Apply the copy audit’s C1–C10 and concise editorial corrections in these compositions.
   Do not repeat every caveat or add internal engineering principles. Math parser repair
   and shared support-limit messages are owned separately and reviewed independently.
5. Capture missing real product media (point chooser, four views, save controls) with the
   current application. Use stills or manual switches; no automatic slideshow. Keep assets
   bundled/offline and maintain their repeatable capture script. Update changed editor copy
   and its screenshot together. Captions name real controls and useful geometry.
6. Update README and architecture with the final behavior, then run independent functional,
   design, and copy review. Resolve findings and repeat bounded checks of changed surfaces.

## Acceptance and verification

- A fresh teacher can discover the invitation, open a step, perform its actions with the
  instruction visible, advance, use an input reference detour, and return to the same step.
- At 1366 × 768, fill M and C/C₁ using the actual task chooser while the strip remains
  visible. The current instructions and active fields must be readable together.
- Exercise the complete root-entry loop: first lesson → input reference → try/copy
  `2*sqrt(3)` → close into the real size field → enter it → reopen the exact reference
  and return to the same tutorial step. Correct isolated practice is not sufficient.
- At 1366 × 768 and 1920 × 1080, inspect each topic's first screen and the companion:
  relevant action and media/practice are visible together, topic navigation is reachable,
  and the strip does not prevent reaching the real figure/task controls. Check a coarse
  pointer profile with at least 18 px primary instruction text and 48 px controls.
- Sweep help widths from 320 to 2560 for overflow and control reachability, while treating
  narrow screens as fallback rather than a promised mobile authoring workflow.
- Meaningful automated checks cover per-topic scroll/disclosure restoration, modal close
  and reopen, tutorial/reference/companion transitions, reload reset, presentation hiding,
  first-visit/reload behavior, arithmetic practice isolation, and existing undo protection.
- Run `npm run typecheck`, `npm test`, `npm run build`, and directly invoked relevant
  Playwright help/board/layout/target tests using isolated E2E directories and port.
- Complete teacher walkthrough scenarios for first use, construction/solving, transfer and
  presentation with screenshots. Inspect the packed offline page and decode every help
  asset. Evidence belongs in ignored `walkthrough/`; documentation does not record local
  browser paths or changing test totals.

Independent reviewers must assess whether the strip actually reduces the read/do burden.
If it makes primary controls unreachable at the supported laptop size, fix its composition
before calling the workflow complete; do not justify the result by its lower code cost.

## Delivered result

The handbook and explicit companion share one transient lesson state. The laptop invitation
is visible without opening an authoring drawer. Input practice, unit examples, and the route
to other fields fit on the initial laptop article; construction details use the space beside
the actual inspector crop. Four drawing views and save/transfer/presentation stages use real
bundled screenshots. Every topic, lesson step, disclosure, dynamic practice message, and
illustration description received a final independent copy review.

Independent usability review exercised the actual root-entry detour and the actual M/C/C₁
chooser with the instruction strip visible. It exposed the missing compact invitation and
the incorrect task-panel name, both corrected. It also exposed an existing save acknowledgement
that discarded prepared solution state; that defect is repaired separately in the shared save
path rather than teaching an unnecessary recalculation after ordinary Save. Reopening a file,
shared copy, or reloaded page still explicitly requires solving again.

Focused verification passed for help navigation/focus, state and disclosure restoration,
real dimension entry and native text undo, scene undo outside the modal, width/target sweeps,
coarse-pointer first-visit/reload states, and the complete named-save-to-presentation flow.
Screenshot evidence is in `walkthrough/2026-09-11-help-delivery/screenshots/`; independent
workflow evidence and review findings are linked from `help-delivery-review.md`.
