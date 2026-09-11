# Independent help delivery review

Date: 2026-09-11. Status: **help delivery accepted with separately recorded existing product findings**.

## Current acceptance

The final illustrated handbook and explicitly requested companion reduce the instructions a
teacher must remember while acting. The root-input detour, actual M/C/C₁ task entry, normal
save-to-presentation handoff, focus restoration, and compact first-visit discovery passed
independent browser review. No unresolved issue in the new help, arithmetic correction, or
save acknowledgement remains. The historical checkpoints below record findings before their
corrections; they are not the current acceptance status.

The broader teacher walkthrough is not entirely green. Journey 1 passed with an existing
angle-cue inconsistency, journey 4 failed on a pre-existing contextual point-to-face task
reload defect, and journey 5 passed with the presentation menu scope respected. The focused
input-recovery portion of journey 6 passed in the root review. Journeys 2 and 3 and the other
journey-6 probes were not run because they are outside this change. The material journey-4
failure is independently reproduced and documented in [the bounded triage](help-j4-reload-triage.md).

Source review accepted the coefficient-weighted radical sign proof, fail-closed precision
behavior, metadata-only save acknowledgement, document-identity guards, asynchronous modal
ownership, and the architecture's final save-acknowledgement description. An ordinary save
retains the prepared solution; actually opening/reloading a document resets computed and
reveal state as documented. The final actual Save → Presentation replay used no extra Solve.

The root confirmed final typecheck, full unit suite, production build, and relevant browser
checks passed. This review does not turn the separate pre-existing journey-4 failure into a
passing manual scenario.

## Original plan judgment

Support the illustrated handbook plus an explicitly requested, compact instruction strip.
The acceptance criterion is a teacher starting real work with less remembered instruction,
not the amount of engineering needed. A resumable modal is necessary for lookup continuity,
but insufficient by itself for the proposed five-step lesson: its third step currently asks
the teacher to remember a task category, a panel action, a point, and two separate endpoints
while discovering unfamiliar controls. Keeping those instructions visible addresses a real
learning burden. A fourth column or floating card would consume or cover those controls.

This judgment follows the current `HelpModal`, `HelpWelcome`, `ExpressionPractice`, help
styles and tests, the architecture's built-in-help section, accepted desktop/board decision
D-009, the two fresh reviews, and `help-delivery.md`. It is a source/plan assessment, not a
claim that the proposed layout has already passed a browser walkthrough.

The strip should be one clear instruction surface, not a miniature second handbook. Show
the current step, two or three brief actions, manual previous/next navigation, and explicit
open-help/hide actions. Do not add a second five-step map, thumbnail, repeated example
statement, or permanent warning paragraph to it. References remain in the handbook.
Static examples remain useful for recognition; live work must remain visibly the teacher's
own document, performed through its ordinary controls.

## Required plan refinements

1. Use **«Попробовать с подсказкой»** for the handoff. **«Выполнить на чертеже»** can sound
   like a command that executes the step. The action must close the reading view and show
   instructions without changing the document, selected object, active tool, or editor
   mode. One nearby sentence can explain that the teacher performs the actions manually.
2. Previous/Next means reading progress, not verified accomplishment. Do not show completed
   checkmarks or auto-advance. Starting from meaningful existing work must never replace it
   to make the example match. Refer to the midpoint's actual assigned name in the wording;
   do not claim the interface has detected or renamed it unless it really has.
3. Replace “real controls remain reachable” as the only laptop criterion with an actual
   task-entry check: with the strip visible, the teacher reads the instruction and fills
   the point/line fields through the real chooser. The text and current target must be
   usable together; hiding the strip to do its central step defeats its purpose. At
   1366 × 768 this is the critical composition, not a screenshot of an empty workspace.
4. Test applying a notation learned in help to a real dimension. A working practice field
   alone does not establish the user's card → understand input → act → return journey.
   Preserve the reference detour and tutorial step independently so closing and reopening
   do not silently restart either journey.

## Five teacher-centered acceptance scenarios

### 1. First visible invitation leads to the first real action

Start from a fresh desktop visit, with the welcome card and default figure visible. Open
«Короткое знакомство». Before acting, identify the page as an illustrated example. Select
«Попробовать с подсказкой»: the actual figure remains unchanged and the current instruction
appears beside the usable workspace. Follow its named route to «Изменить», type `4` into
«Длина ребра», and see the figure update. No mandatory account, extra setup decision, or
memorized sequence beyond the visible instruction is needed. Advance manually; opening or
advancing help alone never changes geometry or creates an undo entry.

### 2. Learn a root, enter it in the real field, and recover the reading position

From step one, follow the input reference. Read `2*sqrt(3)` as the typed form of 2√3; change
or copy it in the safe practice. Return to the workspace and enter that expression in the
real edge field. The accepted value changes the figure only after that explicit field
edit. Reopen help and recover the input reference's place; its return action restores step
one, not the start of an unrelated article. Check that returning to the tutorial's worked
answer requires manually using its stated edge 4; help must not silently normalize the
teacher's chosen dimension or units. Repeat with a malformed expression and repair it,
without losing the input or inventing a claim that unsupported syntax is impossible math.

### 3. Build and fill the task while instructions remain usable

At 1366 × 768, use the strip to select AB and add its midpoint. The strip's text explains
that an existing drawing may assign another point name. Advance to task entry, select
«Расстояние от точки до прямой», expose its fields, and use the point chooser to enter the
midpoint and separate C/C₁ endpoints. Verify each actual control and instruction together,
including the opened chooser, not only their bounding boxes before interaction. The
teacher can reopen a larger screenshot for recognition and return to exactly this step.
The strip neither covers the chooser nor consumes so much height that the field becomes
unusable. No scene reset is performed to rescue the workflow.

### 4. Interrupt the lesson without losing work or creating false completion

Start from a non-default meaningful document. Open any tutorial step, start its companion,
then inspect a reference and expand one disclosure. Close and reopen help: topic, scroll,
disclosure identity and current step remain coherent within the page. Hide the strip and
continue ordinary editing; reopen it through the lesson without returning to step one.
Navigation does not mark the work completed, change a tool, append undo history, or rewrite
the document. Reload keeps normal document restoration and resets transient help progress.
The first-board/reload walkthrough must inspect the whole visible workspace state.

### 5. Solve, reveal, save, and present using the real controls

Continue the manually prepared cube example to «Решить», then explicitly show a first step
and the answer. Save under a name, enter presentation, and find «Задача и решение» without
hunting for an unnamed panel. The strip disappears for presentation and resumes coherently
when preparation returns. Repeat the open-file/link → «Решить» → presentation route using
help's actual wording; opening the file is not described as restoring computed solution
steps. On the coarse-pointer board profile, all companion/navigation targets meet the
project's scaled touch size and primary instructions grow to the agreed 18 px minimum.
Inspect the visible controls and illustration labels; DPR alone is not larger teaching
text. A keyboard is not needed merely to navigate, return, hide, or reveal.

## Implementation review gate

Before acceptance, inspect the resulting notebook/laptop and coarse-pointer screenshots,
then perform scenarios 1–3 through real controls. Run the required relevant checks; do not
substitute a passing navigation test for performing the lesson. The input and task-entry
round trips are the main evidence for lowering the threshold to start work. If a short
strip cannot leave the real action usable, revise its composition before declaring success;
retreating to a modal solely because it is cheaper does not satisfy the stated outcome.

No product source or commits were changed by this review.

## Independent arithmetic review

The additional review of `src/math/rad.ts`, `src/math/parse.ts`, and the new
`src/math/parse.test.ts` found no correctness defect in the coefficient-weighted sign
bound or the absolute-value repair as inspected on 2026-09-11. This is a source proof
review; implementation and root own the recorded test runs.

For a scale S, integer square-root computation gives k = floor(S√r), so the root error is
strictly less than one scaled unit. A coefficient c contributes root error below |c|;
truncating c·k toward zero contributes error below one, for either sign of c. Therefore
`ceil(abs(n)/d) + 1` bounds that term's error, using the existing positive-denominator Rat
invariant. The rational radicand r = 1 has zero root error, so its extra bound of one is
also safe. Summing those bounds and accepting only `abs(sum) > tolerance` certifies the
true sign. The comparison is conservative; it cannot certify the wrong sign merely
because positive and negative terms almost cancel.

Normalized zero is recognized structurally. A single term has its coefficient's sign
because its radicand is positive. The finite precision loop throws if certification
fails, and `tryParseExact` reports that refusal instead of displaying a guessed exact
absolute value. `abs` now delegates to this sign-aware `radAbs`, preserving the radical
representation or negating every coefficient as required. Negative square-root arguments
also receive a mathematically specific real-number diagnostic.

The reviewed regressions include signed rational/radical grids, alternating Pell identities
with denominator 1, 7 and q, negated versions, independently signed three-radical sums,
normalized exact cancellation, and positive/negative expressions below the precision
budget. These address the coefficient, denominator, sign, zero and exhaustion cases that
matter to the proof; the Pell sign oracle derives from p² − 2q² = ±1, independently of the
sign function under test. No broader geometry implementation change is requested.

## Implementation review: initial source pass

Status: live walkthrough pending the delivery agent's compile-stable checkpoint. The
integrated handoff changes only help state; no document reducer, tool or editor action was
found in that transition. The companion is an ordinary labelled region, not a new modal.

Three bounded issues were sent to implementation for correction before browser acceptance:

- Restart cleared the `start` scroll entry although the article restores `start:0`.
- Companion step navigation bypassed the modal's new-step scroll-reset behavior.
- Unconditional companion mount focus could override normal Help-trigger focus restoration
  whenever the full modal closed or presentation ended, rather than only on deliberate
  read/do handoff.

The new keyed article also warrants a live keyboard check: switching via its own step-map
button unmounts the currently focused element, so focus must deliberately move into the
new article instead of falling back to the document body. These are interim review
observations, not a final disposition of the actively edited implementation.

## Implementation review: first live checkpoint

The development checkpoint was typecheck-clean according to the delivery agent. Independent
browser actions used 1366 × 768 CSS pixels, DPR 1, mouse/keyboard and normal browser zoom.
The additional board sample used 1920 × 1080 CSS pixels, DPR 2, touch and emulated coarse
pointer/no hover. Screenshots are in ignored
`walkthrough/2026-09-11-help-delivery-critic/`; every screenshot captured for this checkpoint
was visually inspected. These are focused development checks, not the final post-test
teacher walkthrough.

### Confirmed useful behavior

- Input reference → practice `2*sqrt(3)` → actual edge edit → reopen same input reference
  and return to step one worked. The real dimension changed only through the teacher's
  field edit. The example edge was then restored manually to 4.
- The actual AB canvas selection → midpoint M → task type → real point and line choosers
  with M, C and C₁ worked with the companion visible. [laptop-endpoint-chooser.png](../../walkthrough/2026-09-11-help-delivery-critic/laptop-endpoint-chooser.png) shows
  the open endpoint list; [laptop-task-complete.png](../../walkthrough/2026-09-11-help-delivery-critic/laptop-task-complete.png) shows all filled chips and enabled
  Solve. Instructions and these controls fit together. The strip measured 154 CSS pixels
  high at this checkpoint; both the live drawing and the responsive task drawer remained
  usable. The earlier [laptop-task-fields.png](../../walkthrough/2026-09-11-help-delivery-critic/laptop-task-fields.png) intentionally records the state before
  scrolling the right drawer to its selectors and is not the completion evidence.
- Topbar Help restored focus to topbar Help; companion Open Help restored focus to that
  same button. The tutorial map retained its focused button after switching steps.
- An expanded input disclosure and its 649-pixel article scroll position survived close
  and reopen. Opening every Build disclosure did not open unrelated Solve disclosures.
- Reload preserved the named M/C/C₁ lesson and returned neutral selection with hidden
  answer and no companion or repeat welcome invitation.
- Board companion actions were exercised by tap. Instruction text measured 18 CSS pixels;
  its visible buttons measured 48 CSS pixels high. The 174-pixel strip left the ordinary
  three-column board composition usable ([board-companion.jpg](../../walkthrough/2026-09-11-help-delivery-critic/board-companion.jpg)). DPR was not treated as
  a substitute for CSS text growth.

### Findings and disposition

1. **Compact first-visit discovery — corrected, visually verified.** Initially the
   invitation was hidden inside the closed construction drawer. For the explicit
   start-work goal, pre-existing behavior was not a sufficient reason to keep that gap.
   The revised compact invitation is visible below the topbar, while both drawers stay
   closed and selection remains neutral ([laptop-fresh-invitation.png](../../walkthrough/2026-09-11-help-delivery-critic/laptop-fresh-invitation.png)). It adds no
   permanent space after dismissal. The desktop invitation remains in its column.
2. **Task panel entry — corrected in shared copy, replay pending.** The companion's
   “Справа…” did not name the route when the task drawer was closed. The delivery agent
   changed it to the actual «Задача и решение» panel name, also fixing the former narrow
   note's inaccurate «Задача» label.
3. **Save → presentation loses solution — blocking until independently replayed.** The
   exact tutorial sequence solved/revealed the example, saved it under a name, and entered
   presentation. Its panel then said the solution was not prepared
   ([laptop-presentation.png](../../walkthrough/2026-09-11-help-delivery-critic/laptop-presentation.png)). Source tracing found `apply-saved` calling document-open
   initialization, which clears computed/reveal state and refits the scene. This happens
   on ordinary save, not only reload. Root chose to fix save acknowledgement itself rather
   than teach an unnecessary recomputation workaround. The new acknowledgement requires
   independent state review and a replay without an extra Solve action after saving.
4. **Input density — non-blocking.** The reference detour's extra return row means the
   scale/common-unit/other-fields content requires scrolling at the laptop height. The
   primary root notation, practice and copy action remain visible and the actual root
   workflow succeeds. This is not a claim that the entire agreed compact content budget
   fits that particular detour screen.

No unhandled page errors occurred during these focused actions. Missing media was explicitly
provisional at the first checkpoint; it was not passed as final content. Final regression
and the requested full teacher journeys remain separate acceptance work.


## Final visual and journey evidence

Focused development review used the stable local development build after the final App/store
checkpoint, with Chrome at 100% browser zoom. Desktop was 1920 × 1080 CSS pixels, DPR 1,
mouse/keyboard, producing 1920 × 1080 screenshots. Board was 1920 × 1080 CSS pixels, DPR 2,
touch/coarse pointer/no hover, producing 3840 × 2160 screenshots. The 1366 × 768 DPR-1 sample
was an additional compact-shell stress case, not the baseline. All retained screenshots
named here were visually inspected; evidence lives in the ignored
`walkthrough/2026-09-11-help-delivery-critic/` directory.

All seven help topics and all five tutorial steps were inspected in both baseline profiles.
Expanded reference disclosures and the final alternative drawing/save illustrations were
also exercised on the board. The reference first screens expose short actions and routes to
optional detail, rather than a long initial wall of text. The final board controls measured
at least 48 CSS pixels high. Real net, projection, sketch, saved-dialog, transfer and
presentation images replace the provisional media. The images remain clearly labelled
examples, and media switches do not edit the working document.

The final compact invitation remains visible with both ordinary drawers closed. The actual
M/C/C₁ endpoint chooser and completed data controls fit beside the companion, with the same
named panel entry used by the live interface. The final input spacing was tightened by the
delivery agent without reducing instructional font size; the earlier density note records
an intermediate checkpoint. Root independently inspected the final compact input composition.

| Journey | Outcome | Evidence and scope |
| --- | --- | --- |
| 1: cube preparation | Passed with existing visual finding | Fresh desktop; face-centre points M and N, segments BM and C₁N, visible two-object angle action, matching linked statement, solve/reveal, durable reload and full reveal. [j1-clean.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j1-clean.jpg), [j1-complete-reloaded.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j1-complete-reloaded.jpg). |
| 2: pyramid | Not run | Geometry constructions outside the help/save change. |
| 3: round solids | Not run | Round-solid rendering outside the help/save change. |
| 4: representation coherence | Failed, pre-existing reload defect | Face centre M, inscribed face circle and BM segment remained coherent in 3D/net/front-face projection; exact BM length 2√2. Hide stopped BM drawing/picking in all views, catalogue retained it, restore worked. Contextual M/top-face task produced an invalid stored plane slot and reload opened the default cube. [j4-selected-3d.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j4-selected-3d.jpg), [j4-net.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j4-net.jpg), [j4-hidden-projection.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j4-hidden-projection.jpg), [j4-projection-reloaded.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j4-projection-reloaded.jpg); see bounded triage. |
| 5: classroom lifecycle | Passed, with intentional menu-scope adaptation | Fresh desktop preparation and named save; later title edit during save feedback survived reload. Visible file export/import opened an independent fresh board lesson. Touch-only solve/presentation, figure/net, standard views, fit, orbit/pan, step reveal, answer and drawer closure worked. Board exit/reload preserved preparation and reset reveals. [j5-desktop-handoff.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j5-desktop-handoff.jpg), [j5-board-drawer.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j5-board-drawer.jpg), [j5-board-reloaded.jpg](../../walkthrough/2026-09-11-help-delivery-critic/j5-board-reloaded.jpg). |
| 6: recovery | Focused input portion passed, root-owned | Invalid root syntax remained visible after closing the editor; non-positive size was rejected; abs(-3) repaired the actual size; durable reload and help result 3 passed. Other recovery probes were not run. Root evidence: `walkthrough/2026-09-11-help-delivery-root/`. |

### Existing findings outside help delivery

**Journey 4 — blocks that particular lesson's reload.** Selecting M and the quadrilateral top
face through the contextual distance action creates four plane references, while the
unchanged persistence validator accepts at most three. The minimal reproduction needs no
circle, segment, projection, arithmetic change, or named save. The rejected draft can then
be replaced by default-workspace autosave despite the warning's preservation claim. The
pre-reload failing payload is preserved by the independent triage. This is a material
existing defect, not an acceptable successful reload and not fixed by the help work.

**Journey 1 — angle illustration can conflict with the stated line angle.** The displayed
vectors BM = (-2, 0, 2) and C₁N = (0, -2, -2) have dot product -4. The exact answer for the
angle between their supporting lines is correctly 60°, while the visible oriented-ray cue
appears to use the supplementary angle. This observation is supported by the displayed
vectors, not merely a perspective estimate of a screen angle. Geometry rendering was not
changed here. Preserve the exact answer and triage the cue separately.

**Journey 5 — presentation menu scope is intentional.** Long press during presentation opens
the scene menu; Fit and Isometry also have visible controls. Object authoring actions are
intentionally disabled there. After the visible exit action, long press on M opens the point
menu, and ordinary tap on M exposes the same Start Segment action in the inspector. No
keyboard or hover was needed in the board path. This adapts the walkthrough's object-menu
probe to the product's deliberate presentation isolation.

### Strengths and verification limits

The read/do handoff preserves the teacher's scene and keeps unfamiliar point/line choices
visible next to their instructions. Closing full help restores its actual trigger focus;
reference disclosure and scroll state survive a detour; new step navigation resets its own
reading position. Compact discovery does not silently open an editing drawer. During the
classroom journey, closing the task drawer left the rendered M label at exactly the same
screen position, and the final imported lesson reloaded with neutral selection and hidden
answer. These specific properties should be preserved.

No unhandled application page errors were recorded in the independent browser sessions.
Early renderer crashes occurred while several agents' browsers/tests competed for resources;
review continued with one active page at a time. These were infrastructure interruptions,
not passed UI checkpoints. The root's focused recovery run separately recorded a favicon
404 and no application console/page errors. The independent script did not retain a complete
console-message ledger for every early checkpoint, so it does not claim that broader absence.

Automated evidence was supplied by the owning agents: final typecheck and full unit suite,
production build, focused help/layout/touch/document/browser checks, store acknowledgement
and stale-save regressions, and delayed real IndexedDB completion tests. The root also
verified packed/offline/document routes. The walkthrough adds visible workflow evidence; it
does not replace those checks or assert an unrun full release walkthrough.
