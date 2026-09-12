# Help redesign plan

Status: implemented and independently reviewed. The user selected the non-modal
first-visit welcome card. The shipped implementation follows the concrete lesson below;
review findings and validation are recorded in [help-redesign-review.md](help-redesign-review.md).

## Goal and evidence

A teacher should find the next action or the correct way to fill a field in seconds,
and be able to prepare and present a first lesson without reading a manual.

The current implementation has seven broad tabs in `src/ui/Modals.tsx`, more than a
thousand lines of help JSX, and a 560 px shared modal. Even the existing wide modal is
only 760 px. The help preserves every fact from its predecessor, mixes elementary and
specialist operations in the same section, and repeats a dense gesture paragraph on
every page. Its number examples use the output symbol `√` without explaining what to
type. Existing tests mostly preserve those tabs and text instead of checking whether a
teacher can complete a workflow.

The parser already accepts keyboard forms: `sqrt(3)`, `корень(3)`, `2*sqrt(3)`,
`5/2`, `2,5`, `2.5`, parentheses, powers, and degree trigonometry. No parser change or
new mathematical capability is needed. Dimensions remain document-wide choices;
letters and units are not typed into number fields.

Relevant constraints are D-009 (desktop, then board), D-021 (language-independent
stored data), D-016 (transient lesson state), D-069 (honest mathematical boundaries),
and D-072 (one command model). The redesign describes existing commands and never
introduces a parallel construction engine.

## Information architecture

Use a wide illustrated guide with a compact left navigation, a readable central body,
and visual space alongside instructions. Opening ordinary help lands on the first
workflow. A concise step sequence and direct topic access share the same authored
content; they are not two separately maintained manuals.

Proposed navigation:

1. `Первый урок` — the five-step guide, one step visible at a time.
2. `Как вводить значения` — typeable number recipes and a safe expression practice box.
3. `Построить и изменить` — common construction recipes and moving/selecting objects.
4. `Задать и решить задачу` — select the question, fill mathematical objects, solve,
   reveal, and correct a mismatch between statement and data.
5. `Чертёж и набросок` — choose 3D, net, projection, or schematic; show/hide/style objects.
6. `Сохранить и показать` — named save, export/share copy, presentation, answer reveal.
7. `Если не получается` — a compact recovery list plus mouse, keyboard, and board controls.

Each reference page starts with one short promise and at most three primary recipes,
each with two to four imperative steps. Put specialist material into named expandable
answers directly below the relevant recipe. Most pages should expose their useful
primary content in one desktop viewport; the input reference may scroll. Do not move
the old article wholesale into accordions. Remove engine details, repeated promises,
and exhaustive tool inventories. Architecture documents remain the internal reference.

Preserve discoverability of supported areas through these concise routes: semantic
points (midpoint, ratio, perpendicular), additional segments, round bodies and their
characteristic constructions, selection/catalogue, visibility/measurements, net/projection,
sketch tools, statement versus task data, recovery/undo, local save/share, and optional
cloud/public task-book behavior. Each needs a useful route, not a paragraph per command.
Avoid absolute statements such as “a keyboard is never required” for text entry.

## Five-step first lesson

The guide uses a cube of edge 4, M the midpoint of AB, and the distance from M to
the vertical line CC₁. The supported task is «Расстояние от точки до прямой», its
fields are «Точка» = M and «Прямая» = C, C1, and its answer is 2√5. The visible UI
agent verified the automatic midpoint name M and «Показать поля» route. It does not load a scene,
change the user's figure, select a real task, or reveal the user's answer.

| Step | Russian heading | Teacher action and visual evidence |
| --- | --- | --- |
| 1 | `Выберите фигуру` | Open `Изменить`, choose the cube, enter an edge length. A real cropped editor screenshot points to the size field. Link directly to the input page. |
| 2 | `Добавьте построение` | Select an edge, open its available mathematical actions, construct its midpoint. Show the selected edge, the actual midpoint action, and the resulting labeled point in a paired image or manually stepped before/after. |
| 3 | `Задайте вопрос` | In `Задача и решение`, choose «Расстояние от точки до прямой», press «Показать поля», then choose M for «Точка» and C, C1 for «Прямая». The image names the active field and the required next selection. Verify the final choice and labels against current UI before authoring. |
| 4 | `Разберите решение` | Press `Решить`; reveal steps and the answer deliberately. Show a real solution panel beside its highlighted geometry. Explain that editing the statement text alone does not change task data. |
| 5 | `Сохраните и покажите` | Save a named lesson, then enter `Режим показа`. Show the touch-accessible reveal/exit controls; say reload retains preparation and closes the answer. |

Every step has a short action list, one useful image, an outcome caption, `Назад`,
`Далее`, a visible `Шаг N из 5`, and direct step buttons. The last action returns to
work by closing the guide. A persistent close control permits leaving on any step.
Reference links show an explicit «Вернуться к шагу N» button; it restores the prior
step. Selecting the ordinary «Первый урок» navigation item instead restarts step one. Guide progress
lives only in UI state; reopening via `Первый урок` restarts predictably at step one.

Do not build a spotlight tour that has to manipulate the underlying editor or follow
moving elements. The teacher may already have a lesson open, and drawings can be used
at many widths. The safe demonstration is understandable independently of document state.

## Input help and safe practice

Lead with: `Корень можно набрать словами: sqrt(3) или корень(3). Символ √ искать не нужно.`
Display mathematical output next to literal keyboard input, never output alone.

| In the problem | Type in the field | Meaning |
| --- | --- | --- |
| 2√3 | `2*sqrt(3)` | `*` means multiplication; `sqrt(...)` means square root. |
| √3 | `sqrt(3)` or `корень(3)` | Latin or Russian keyboard forms both work. |
| 5/2 | `5/2` | `/` means division. |
| 2.5 | `2,5` or `2.5` | Either decimal separator works. |
| (1+√5)/2 | `(1+sqrt(5))/2` | Parentheses keep the whole numerator together. |
| 4 cos 30° | `4*cos(30)` | Arguments are degrees; supported exact angles are multiples of 15°. |
| 3 squared | `3^2` | Use the keyboard caret for powers. |

Add two visible dimension cards: `5 см → выберите «см» в «Единица длины», введите 5`
and `2√3a → выберите «Масштаб a», введите 2*sqrt(3)`. The unit chooser is in the
construction overview, outside `Изменить`. Tell the reader that every length uses the
same unit/scale, with no independent `b` or `h` in number fields. Numbers used for
lengths must be positive; coordinates may be negative or zero.

A separate compact field guide covers `A1` displayed as `A₁`; x, y, and z are filled
in their separate coordinate fields; ratio `AM:MB = 1:2` is entered into two separate
ratio boxes. Do not imply every numeric field uses identical constraints: a fraction
along a segment or surface has its own allowed range, and ratios must follow the real
ratio parser: non-negative rational values only, not both zero. Angle fields require
rational multiples of 15, entered without the degree glyph. The demonstration of expression
syntax does not override these field constraints.

Provide a local `Попробуйте запись` field initialized with `2*sqrt(3)`, a clearly labeled
exact result, and selectable example buttons usable on a board without typing. Reuse
`tryParseExact` and the existing math formatter. The box changes only its own React
state and says `Это пример — ваша фигура не изменится`. An error stays beside the
field and preserves the typed string. A successful parse is not a claim that a size or
angle field accepts that result: the sandbox demonstrates expression syntax only.

Offer a labeled copy button for a recipe if clipboard capability works in supported
contexts. If unavailable or rejected, give an honest selected-text/manual-copy fallback;
never report a copy that did not happen. Prefer example selection in the sandbox as the
board-friendly action. Do not add a new general calculator, numeric keyboard, or CAS.

As part of the same change, replace the main figure editor's unusable `√`-only hint
with typeable examples, so the help fixes the real point of confusion before a teacher
has to open it. Root may wire a contextual `Как вводить значения` entry if it is a
straightforward shared help-open action; do not invent an unrelated navigation system.

## Layout and accessibility

The help needs its own modal size, not a global increase for unrelated dialogs:
approximately 1120–1200 px maximum width, a compact 220–240 px navigation column,
and readable 15–16 px body text. Use available desktop height with the header and step
controls reachable. Text paragraphs stay around 55–70 characters per line; extra width
belongs to visuals and paired cards, not long prose lines.

At narrower widths, move navigation above the article and stack visual/text columns.
At 320 px there is no horizontal page overflow and all commands remain reachable.
At board sizes, navigation, steps, close, example choices, and media controls meet the
existing 40 px minimum and coarse-pointer token sizes without overlapping hit areas.

Keep modal focus containment, Escape dismissal, and return focus to the opener. Preserve
real tab semantics, a visible selected state, roving focus, arrow/Home/End navigation,
and matching tab/panel names if using tabs. When navigation is vertical, expose the correct
orientation. On topic/step changes reset only the article scroll, not the whole page;
move or announce focus predictably without stealing focus while typing in the sandbox.
Do not use URL hashes for help navigation: a hash may contain a shared task.

## Visuals and build

Use real screenshots captured through visible app controls. The useful image shows the
exact control the text names and its result. Avoid whole-screen miniature screenshots,
fake controls, decorative generic solids, and AI-generated UI or mathematics.

Minimum useful media set: a size editor crop, an edge/midpoint construction pair,
a task-field selection crop, a solved-task/cue crop, and a presentation crop. Add a
small net/projection/sketch comparison if needed to clarify their distinct roles.
Place concise captions and explanatory callouts in accessible HTML beside each image;
keep the original UI readable at its rendered size. A before/after toggle is preferable
to a video when it teaches the same transition. Any motion is user initiated, has replay/
pause, and honors reduced motion with a complete static alternative. No autoplay loop.

The repository delivers an offline single HTML file. Import compact assets through the
Vite build so they are embedded by the existing single-file pipeline; do not place runtime
media behind external URLs or introduce missing files in the packed artifact. Use only a
handful of carefully cropped compressed assets, inspect the resulting packed size, and
verify actual rendered assets offline. A small self-contained HTML/SVG demo may supplement
screenshots when it truthfully demonstrates an operation; it must be labeled as an example.

Capture scripts for maintainable product assets can live under `scripts/`; temporary
visual-review evidence stays under ignored `walkthrough/`. Record how to regenerate
shipped images without recording local browser installation paths in documentation.
No additional paid or external image-generation tooling is needed for accurate screenshots.

## First-visit product decision

The user selected the recommended non-modal card. The alternatives considered were:

- Recommended: a compact non-modal welcome card on a genuinely fresh ordinary workspace,
  with `Короткое знакомство` and `Не показывать снова`. Either choice dismisses it persistently;
  the guide is always available from help. It asks no checkbox question and does not
  cover the board with a modal before the teacher can orient themselves.
- Automatic guide: open step one on a genuinely fresh ordinary workspace with an obvious
  `Пропустить`/close action. Persist dismissal or completion so it does not reopen on
  every visit. This attracts attention but interrupts the first view.
- Help only: ship the same optional step guide without an automatic entry.

For either first-visit variant: keep device-local onboarding state separate from the
document, history, export, cloud, and share. Use a stable language-independent marker.
Do not show onboarding over an incoming shared lesson, file import/recovery, a restored
meaningful draft, or an existing modal. Resolve readiness before making the eligibility
decision; a transient default cube during draft restoration is not a fresh visit. Storage
failure must not crash the page. No account creation, analytics, or tutorial task is added.

## Implementation and iterative review

1. Independent reviewer checks this plan against current code, teacher workflows, input
   semantics, accessibility, media/build constraints, and scope. Planner revises it until
   blockers are resolved. Root records the user's onboarding choice.
2. Help implementer owns the new help module, its local content and components, extraction
   from `Modals.tsx`, help-specific styles, component tests, and input editor hint. Root
   owns App integration/onboarding, related first-run tests, and documentation coordination.
   Visual agent owns screenshots and asset capture, then visually reviews the result.
3. Build the first lesson and input page early; reviewer checks the actual interaction and
   readability before the remaining recipes are polished. Resolve findings in code and
   content, not only in a report.
4. Run checks below, perform the required teacher walkthrough with screenshots, obtain
   independent implementation review, and fix issues. Repeat affected checks for fixes.
5. Update README and the architecture help section to describe the shipped UX. Add an
   accepted decision only if the confirmed first-visit policy merits a lasting product
   boundary; ordinary content placement belongs in architecture.

## Acceptance checks

- In the actual help a teacher can find how to type `2√3`, test `2*sqrt(3)`, and understand
  the unit/scale distinction without a special keyboard or preceding article.
- The five-step guide uses the actual supported controls and one coherent example. Opening,
  stepping, practicing, copying, and closing it do not mutate the current lesson or history.
- Topic and step navigation, focus return, Escape, scroll reset, and preserved share hash
  work by keyboard; the same primary actions work with touch and no hover.
- First visit, reload after dismissal, restored draft, incoming share, and unavailable
  browser storage satisfy the confirmed entry policy. Whole-board tests live in
  `e2e/board.spec.ts`, not only help-specific tests.
- Sweep representative widths including 320, 600, 768, 1024, 1280, 1920, and 2560 px,
  plus increased text width and coarse pointer; no clipped controls or horizontal overflow.
  Check all help targets, not a lucky topic. No fixed browser sleeps.
- Test the real displayed expression examples against the actual parser and formatter.
  Cover invalid input and field-context differences without reimplementing parser tests.
- Run `npm run typecheck`, `npm test`, `npm run build`, and direct relevant Playwright specs
  (`e2e/help.spec.ts`, `e2e/board.spec.ts`, layout/targets as affected). Use isolated
  `E2E_PORT`, `E2E_BUILD_DIR`, and `E2E_OUTPUT_DIR` for concurrent runs.
- Visually inspect help/inputs/guide in Desktop and 4K board profiles. Follow the teacher
  walkthrough journeys 1, 4, and 5 for navigation, task flow, and presentation; add focused
  invalid-input/recovery probes from journey 6. Mark any unrun journeys explicitly.
- Verify the packed single HTML offline with the new media; report compressed asset cost,
  console/page errors, remaining limitations, and retained screenshot evidence.
