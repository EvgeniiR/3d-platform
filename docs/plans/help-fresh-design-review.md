# Independent help design review

Date: 2026-09-11. Status: second-round design proposal; no product changes or commits.

## Recommendation

Keep a focused help window, but redesign its articles as an illustrated handbook with
compositions chosen for each subject. Preserve the seven direct destinations and the
five-step lesson. The largest improvement is putting the explanation beside the thing it
explains, shortening retrieval paths, and replacing decorative symbols with useful visual
comparisons. A larger window or a different accent colour alone would leave the present
problems intact.

This judgment was formed from the running product before inspecting its help source. No
previous help plan or review was read. Current architecture, accepted decisions, current
help code/CSS and existing help tests supplied constraints after the visual walkthrough.

## Evidence and limits

Evidence is in `walkthrough/2026-09-11-help-fresh-design/` (ignored). The walkthrough
covered the fresh-visit invitation, all seven destinations, all five lesson steps, both
control/drawing variants, every disclosure expanded, input presets, malformed expressions,
negative numbers, unsupported symbolic input and copy feedback. Screenshots were captured
and visually inspected at 1920 × 1080 desktop and a 1920 × 1080 CSS touch-board profile
with device scale factor 2. Shorter-window checks used 1366 × 768 and 1024 × 768; a
600 × 900 sample checked fallback composition, not a supported phone workflow.

The board browser reported a coarse pointer and its example button was exercised by tap.
This is browser emulation, not a claim about physical classroom viewing distance. Device
scale factor improves raster sharpness; it does not enlarge CSS typography.

Key files: `guide-step-1.png` through `guide-step-5.png`, `desktop-step-2-drawing.png`,
`desktop-step-4-drawing.png`, `tab-1-top.png` through `tab-6-top.png`,
`expanded-tab-*-*.png`, `board-tab-*.png`, `board-practice-preset.png`,
`laptop-tab-2.png`, `layout-evidence.json`, and `disclosure-state-leak.png`.

No application logic was changed, so this review did not run the regression suite. Existing
`e2e/help.spec.ts` checks navigation, focus, expression isolation and target heights; those
checks do not assess whether the main image and its instruction are visible together.

## What is working, and what actually needs fixing

The current help has a good foundation: one article at a time, clear large headings, direct
topic navigation, manually controlled lesson steps, real UI screenshots, useful exact
expression practice, and an explicit return to work. The first-visit offer belongs in the
construction column and does not prevent starting work. Exact-model boundaries, deliberate
answer reveal and the independence of help practice from the document must remain.

### Observed defects

- Disclosure state can transfer to unrelated topics. Open all three disclosures in
  «Построить и изменить», then select «Задать и решить задачу»: both of that topic's
  disclosures arrive open without being selected. Opening only the first construction
  disclosure does not reproduce it. This is a reproducible state-identity problem, not a
  preference about default expansion. Key disclosure state by topic/item, whether the
  intended policy is reset-on-navigation or per-topic preservation.
- The help's main instructional prose remains 15 px on both mouse and coarse-pointer
  profiles, while token-based text and targets grow. Current help CSS hardcodes the
  article size. This conflicts with the documented whole-scale growth for a coarse
  pointer. The exact replacement size is a design choice; consistent scaling is a fix.

### Observed usability costs, not claims of broken controls

- On desktop the help is 1200 × 850 px and its article has 708 px of visible height.
  The input article occupies 1754 px, construction 1064 px and solving 942 px with
  disclosures initially closed. Construction and solving place two large text cards first,
  then a roughly 420 px-wide image on the left. Much of the right half beside that image
  is empty, while the key image or subsequent explanation requires scrolling. On the
  1366 × 768 sample only the top of the construction screenshot is initially visible.
- All measured help control heights meet 40 px on desktop and 48 px on the board profile.
  No horizontal article overflow was measured at the sampled widths. A scrolling article
  and a sticky footer are not themselves defects. The issue is information priority and
  the proportion of useful content reached before scrolling.
- On the board, larger navigation labels and subtitles consume nearly the entire rail.
  On the laptop, the last topic's subtitle extends below its first viewport. It remains
  scrollable/reachable, but the navigation is taller than necessary.
- Main screenshot labels are readable in close desktop inspection; small geometry point
  labels in the full-cube result are much weaker at presentation distance. The control
  screenshots and geometry screenshots require different crop/size rules.
- Four ornamental glyphs in «Чертёж и набросок» name categories but do not show how their
  drawings differ. Replacing them with actual view samples is an educational improvement,
  not a correction of mathematically false content.
- «Если не получается» spends most of its first viewport on general mouse/touch gestures.
  A teacher arriving with a disabled Solve button must pass that material before finding
  the matching symptom. The title promises a different priority.

## Three coherent alternatives

| Dimension | A. Illustrated handbook — recommended | B. Companion beside work | C. Visual task atlas |
| --- | --- | --- | --- |
| Teacher journey | Open help → choose a named topic → read a short procedure beside its evidence → return to work | Open help → choose a task → pin its current instruction beside the drawing → perform it manually → advance | Open help → choose an intended outcome from visual examples → inspect an action sheet → return to work |
| Main structure | Modal with compact persistent topic rail and one article; tutorial alone has a step map | Small non-modal rail/drawer with one instruction and explicit expand-to-reference action | Modal/full-page gallery of teacher intentions, then focused detail sheets with a visible route back |
| Economical switching | Every destination stays one click away; local anchors only for the long input article | Current instruction stays visible during work; switching subject requires compact topic control | Outcome recognition helps first discovery; a persistent compact index is needed to avoid repeated gallery visits |
| Typography/density | 16–17 px procedure text, 28–30 px titles, 60–70 character reading measure; controlled 2-column articles | Larger short instructions, small amount of prose; long reference material needs a separate expanded view | Short image captions on overview; full readable prose only in detail sheets |
| Images | Crops paired with the matching instruction, actual comparison views, labelled control/result switch only where needed | One small crop or instruction marker at a time; room for live drawing is more valuable than a second large image | Results and before/after drawings are the navigation; stronger visual discovery |
| Input teaching | One practice area with an adjacent notation reference; field constraints directly below | Practice can compete with real fields; an explicit visually distinct practice state is essential | Select «Ввести корень», «Задать размер в см», etc.; fewer terms to interpret, but more small destinations |
| Desktop/board fit | Preserves focus and protects the current document; tap targets and larger type are straightforward | Useful on very wide screens, but conflicts with the existing two authoring columns and reduces drawing space | Good for touch browsing, but many preview cards increase scanning and scrolling |
| Main cost | Reading and doing still require closing/reopening help; retain the reader's place | New workspace composition, interaction and focus model; must solve overlap, resizing and presentation behavior | More navigation depth, more media to maintain, less efficient expert lookup |

A is best for the current bounded manual: it directly addresses the observed composition
problems and keeps reliable focus/document isolation. B is a real product choice, not a CSS
variation. It should only be chosen if reading while doing proves the dominant problem;
otherwise it introduces a fourth competing surface into an already dense workspace. C is
credible if discovery of capabilities is the main goal, but this teacher-facing help also
needs fast recovery and precise input lookup. Avoid combining all three into a large help
system.

None of these options implies automatic document edits, tutorial progress saved in lessons,
a second construction engine, student assessment, or expanded mathematical support.

## Recommended shared window design

Keep the modal and existing topbar entry. Use the same visual language as the application:
white reading surface, restrained blue for real active controls, quiet rules between
sections. Rounded cards are useful for a comparison or a practice surface, not for every
paragraph.

Use a rail around 220–240 px wide with two explicit groups: «Знакомство» and «Справочник».
Only the lesson needs a play/step cue. Remove the reference-topic numbers: 01–06 suggest a
sequence that these independently readable topics do not have. Keep clear current labels;
reduce permanent subtitles to the few that disambiguate content. All seven destinations
should fit on a 768 px-high desktop without reducing targets or type. This is a layout
acceptance target, not a claim that the present navigation is inaccessible.

Retain a stable top bar with «Справка» and a visible «Закрыть» text action. For the lesson,
keep the step map and Back/Next footer. For reference articles, use the reclaimed footer
space for content if a visible topbar «К работе» provides the same reliable exit. Do not
show “Next” on independent reference articles. Preserve the active topic, its own scroll position and the tutorial step across closing and
reopening help **within the currently loaded page only**. Topic switches restore that
topic’s scroll position; an explicit reference detour returns to the same tutorial step.
Changing tutorial steps starts the new step at its top. «К первому шагу» restarts only the
tutorial. Reload starts fresh; no local storage, account preference, document history,
export or share field is added. Keep disclosure state keyed by topic/item within this same
page lifetime. This proposed behavior needs implementation and updated documentation; it
is not the current modal-unmount behavior.

At 1920 CSS width, the revised prototype uses a window around 1280 × 900 px, but enlargement
is not the solution. At short heights, reduce chrome and unnecessary eyebrow/margin repetition
before reducing content size. At widths where two useful columns no longer fit, stack
complete instruction/media units together. Do not separate all prose from all pictures.
At the narrow fallback, replace the tall topic grid with an explicit «Разделы справки»
control plus the current topic; phones remain outside the supported authoring scope.

Set one help type scale that participates in coarse-pointer growth. Start the board
prototype with 18 px primary instruction and 16 px explanation/caption text, then validate
fit and classroom reading. Use proper mathematical rendering for displayed results; keep
literal typed strings monospaced. No automatic slideshow, hover-only explanation, or
interactive-looking screenshot with an invisible click target. Label media «Пример экрана»
and provide explicit «Увеличить» only if an image cannot be read at its normal size.

## Compact first-screen contract: all seven destinations

The second round rejects showing all useful material at once. Each destination has one
primary answer and at most one core media area. Opening optional detail may scroll; the
first screen should expose its useful destinations without displaying every explanation.
No article-level anchor bar is needed for this amount of content. The persistent seven-topic
rail is the only global navigation; disclosures expand locally rather than adding a third
page level.

| Destination | First visible content | On demand, in the same article | Core illustration |
| --- | --- | --- | --- |
| First lesson | Current title, compact example statement, five-step map, 2–3 actions, one illustration and Back/Next | A relevant reference detour; explicit media result view on steps 2/4 | One current-step control crop; a manual image toggle for its result |
| How to enter values | Safe practice input/result/copy, three example mappings, two labelled number/unit/result examples, collapsed «Другие поля» | «Все примеры» expands the remaining existing syntax examples; «Другие поля» expands a five-row field table | The live practice itself; no extra screenshot or repeated chip gallery |
| Build and change | Two actions to construct a midpoint beside its control crop, one result sentence, catalogue fallback, four short disclosure labels | Segment between points; change size/position; body/circle; find/restore an object | One inspector crop; «Показать результат на иллюстрации» replaces it manually with the existing midpoint result |
| Set and solve a task | Three concise stages: choose question, fill data, solve/reveal; one data-entry crop; prose-versus-data distinction beside it | Section/body choice and supported limits; recalculation after edits; alternate linked-statement route | One chooser/data-fields crop; do not show a full strip of additional solution screenshots |
| Drawing and sketch | Four short view selectors/captions and one selected preview, starting on Figure; sketch boundary appears whenever Sketch is selected | Appearance/measurement controls; sketch tools and paired-column focus; fit/camera recovery | One preview of the selected view, using the same cube; optional static 2 × 2 comparison replaces that preview, not appended below it |
| Save and show | Save → transfer/open → solve again → present, with explicit control labels; draft/named-save distinction; one relevant crop | File/link comparison; saved content; optional account/network; separate task-book publication | One save/presentation control crop selected explicitly by stage, not simultaneous screenshots of every stage |
| If something does not work | Four symptom disclosures visible immediately, plus the short status-strip cue | Each symptom’s next action; mouse/board action table below the symptoms | No decorative image; a small status-strip crop only if it measurably explains where to look |

This is a content budget, not a claim that full articles must fit one screen. The longest
input field table and troubleshooting answers remain available without changing sections.
On a short window, the first screen must still contain the matching question, the action,
the relevant image or practice, and the labels of remaining routes.

### First-visit invitation

Keep the selected **«Короткое знакомство»** CTA, dismissal behavior and placement. The first
review’s «Посмотреть пример» was an optional wording alternative; it is not necessary to
the design direction and is withdrawn from the recommended change. No new thumbnail or
blocking onboarding is needed. The current visible benefit and five-step promise already
explain the invitation without consuming another card’s worth of space.

### First lesson: each step, within the same content budget

| Step | Specific improvement | Media decision |
| --- | --- | --- |
| 1 — Figure | Show where «Изменить» opens the size field and that entering 4 rebuilds immediately | Keep current size crop; include enough panel heading to establish location |
| 2 — Construction | Number selection of AB and «Добавить середину»; name M as the result | Keep inspector crop and manual result toggle; no simultaneous second drawing |
| 3 — Task | Teach inserting M and the separate C/C₁ selections, not only the completed state | Replace completed-only crop with a readable chooser/field crop; one static image at a time |
| 4 — Solution | Show «Решить → Показать первый шаг → Показать ответ» with manual reveal ownership | Keep controls/result toggle; crop M, C and CC₁ for legibility without changing the exact geometry |
| 5 — Lesson | Save, then present. If the lesson was reopened/imported, explicitly press «Решить» before opening steps | One stage’s crop at a time; finish with the neutral «К работе» |

The illustration disclaimer belongs above the media, where it remains visible. It should
not become a long repeated warning. Static images are examples: their depicted buttons
never act on the real document. Only controls outside the framed image can navigate media.

### Input teaching details

The workbench stays a number parser, not a pretend universal validator. A negative result
can be a valid number but an invalid length. Keep the scope statement adjacent to the
result. Keep copy next to the literal expression, and retain malformed input for repair.
The example mapping uses explicit trial controls if implemented; the three example rows
replace the duplicated seven-chip strip and seven-row table. «Все примеры» means the
remaining curated examples, not a promise of exhaustive grammar.

Number/unit illustrations use three labelled columns: **«В поле размера»**, **«Единица
длины»**, **«На чертеже»**. For example `5` / «см» / `5 см`, or `2*sqrt(3)` /
«масштаб a» / `2√3a`. Do not use arithmetic plus between a number and a unit selector.
The common-unit and positive-length constraint remains directly underneath. The expanded
«Другие поля» table covers `A1 → A₁`, separate x/y/z fields, two ratio inputs, degrees,
and bounded fractions, with each constraint beside its own example.

### Content that must survive compression

- Construction: dependent points remain attached to their defining object, replacing a
  figure may remove dependants, Undo is explicit, and catalogue search reaches thin/hidden
  objects. Body existence refusals stay next to that optional route.
- Solving: editing prose does not change solver data; two points define a line, three
  non-collinear points define a plane. Exact section limits remain truthful. Re-solving
  hides the answer again.
- Drawing: schematic sketch content does not enter the calculation. «Выбрать» moves
  objects and «Обзор» moves the sheet. In paired mode, «Набросок / Построение» chooses
  the left tools/properties; it does not disable clicks on the other drawing.
- Saving: the named lesson needs explicit Save after changes; autosave protects the draft.
  The transfer flow reads **«Открыть файл или ссылку → Решить → Режим показа → Задача и
  решение»**. Recompute is a normal next step, not a paragraph about hidden answers.
  Immutable link/copy semantics and permanent online publication belong beside their
  respective on-demand transfer options. Task-book publication remains separate.
- Recovery: unwanted edit → Undo; hidden object → catalogue; replaced task → Recovery.
  Keep these as named routes in the relevant symptom answer, not one undifferentiated
  paragraph about something “lost”. The mouse/board table remains available without
  requiring a device choice or hiding the other method.

## Reviewable composition studies

The revised static sketches are in the ignored evidence directory:

- `concept-a-build-desktop.png`, `concept-a-build-laptop.png`, `concept-a-build-board.png`.
- `concept-a-input-desktop.png`, `concept-a-input-laptop.png`, `concept-a-input-board.png`.
- `recommended-composition.html` is the source; `concept-layout.json` records geometry.

They show proposed compositions, not product changes or full interaction prototypes.
Actual application screenshots remain in separately named evidence files. The figure crop
is explicitly labelled as an illustration whose pictured buttons are inactive. Blue
navigation/toggle affordances outside it propose help-only actions. The expression practice
is a static composition placeholder; implementation would keep the existing exact parser.

At desktop 1920 × 1080 and board 1920 CSS × 1080, the input first screen contains the
practice, three mappings, both unit examples, the common-unit/positive-length statement,
and the collapsed other-fields row. The board study uses larger prose/caption text and
48 px control/summary targets. At 1366 × 768, the same content remains visible through
that last row; optional example and field bodies are closed. The revised construction
study shows its primary instruction/image and all four additional-route labels at the
same short height. Full optional answers deliberately create scrollable content.

Final static fit measurements (collapsed optional content):

| Profile | Article height | Construction last row / article bottom | Input last row / article bottom |
| --- | --- | --- | --- |
| Desktop 1920 × 1080 | 832 px | 711 / 943 px | 768 / 943 px |
| Laptop 1366 × 768 | 636 px | 678 / 729 px | 710 / 729 px |
| Board 1920 CSS × 1080, DPR 2, coarse pointer | 832 px | 754 / 943 px | 792 / 943 px |

In all six final states, article scroll height equals article client height. Coordinates
are window-relative and rounded here; exact values are in `concept-layout.json`.

These proofs establish a plausible content budget at the requested sizes, not final
accessibility measurements. They use placeholder copy and static controls; implementation
must repeat the measurements with actual formulas, errors, hover/focus, expanded detail,
and the application’s real coarse-pointer tokens.

## Media priority and maintenance scope

Keep media static initially. None of the reviewed help operations requires motion to
explain its essential fact. Use manual replacement of a control frame with a result frame
for midpoint and solution; do not automatically cycle. Opening a point list needs one
readable crop, not a recording of cursor movement. A two-frame reveal comparison teaches
less expensively than maintaining a video.

Capture priorities are bounded:

1. Reuse current figure, midpoint, midpoint-result, solution and result assets wherever
   their UI/crop remains current. Correct only the crop/label legibility that fails.
2. Add one point-chooser/data crop and one named-save crop: these fill actual missing
   “how do I perform it?” information.
3. Capture four consistent view previews from the same supported cube/sketch scenario;
   only one is displayed normally. No new 3D renderer or synthetic geometry illustration.
4. Add a recovery/status crop only after a text-first symptom prototype shows a location
   problem. Do not capture every disclosure or create generic decorative artwork.

Each asset should record the UI state, viewport, pointer scale, and the control it teaches
in its capture recipe. Store imported source assets with help, refresh a crop when its
pictured control changes, and check every displayed image in the help walkthrough.
Manually triggered motion is a future option only for a spatial change that static frames
fail to explain, such as a supported unfolding. It is not part of this recommendation and
must preserve the existing isometry/supported-body rules.

## Second-round decisions

| Critique / suggestion | Decision and resulting change |
| --- | --- |
| Multiple illustrated rows and anchors would recreate a long manual | Accepted. First screen now has one primary answer and at most one core media area; other content is locally disclosed. Removed article anchor bars. |
| Practice + mappings + examples + units creates competing navigation | Accepted. Three mappings, one local «Все примеры» disclosure, one local «Другие поля» disclosure; no chip strip or anchor navigation. |
| Demonstrate the input budget at laptop and board sizes | Accepted. Added desktop/laptop/board studies for both construction and input, including the short-height last-row check. |
| State retention was ambiguous | Accepted. Current-page memory only: active topic, per-topic scroll/disclosure state and tutorial step; reload resets; no storage/document extension. |
| Change the selected first-visit CTA | Rejected as unnecessary. Keep «Короткое знакомство» and existing card behavior. |
| «Все записи» and «Начать сначала» wording | Rejected. Use «Все примеры» and tutorial-specific «К первому шагу». Keep neutral «К работе». |
| Reopened/imported lessons need recalculation | Accepted. Add «Решить» as the next action in transfer/presentation flow, not a new warning block. |
| Animated demonstrations might improve polish | Rejected for this scope. Static crops and explicitly switched result frames convey the identified actions with less maintenance. |
| Unit composition looked like number + unit arithmetic | Accepted. Replaced plus signs with labelled size-field / unit-selector / rendered-result columns. |
| «Посмотреть точку на чертеже» implies a live document action | Accepted. Use «Показать результат на иллюстрации» outside a visibly static screenshot. |
| Show all four drawing views simultaneously by default | Refined. One selected preview and four succinct choices; a static comparison may replace the preview on demand. |

## Priorities and next steps

1. Confirm which of A/B/C solves the user's intended problem before implementation. For
   A, review the revised construction and input studies;
   they expose both major layout patterns and now include short-height/touch compositions.
2. Fix verified state/scaling defects, compact the rail, and put matched instructions and
   screenshots in the same first viewport. Preserve keyboard focus, touch targets,
   document isolation and exact-mathematics statements.
3. Replace drawing-category glyphs with truthful examples; add missing chooser and save
   crops. Add a recovery crop only if text-first location guidance proves inadequate. Reuse current screenshots where they still explain the right action.
4. Rework input reference order and troubleshooting priority. Keep sections independently
   useful and do not multiply destinations for every small action.
5. Verify the final compositions at desktop 1920 × 1080, a 768 px-high laptop, and board
   1920 CSS × 1080 with coarse-pointer scaling. Inspect every tab/step and expanded state
   again. Run required checks for implementation, including direct help and first-board
   Playwright tests, and update README/help/architecture together for behavior changes.

Success is a teacher finding the matching action and reading its relevant illustration
without unnecessary navigation or scrolling. It is not an arbitrary limit of one screen
for every reference article, nor a requirement to add more decorative media.
