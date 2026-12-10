# UI: panels, text, layout and gestures

The interface: the composition root, emphasis, the construction column, selection and actions, text and theme, layout, density, pointer gestures, and the built-in help with the practical introduction. Code: `src/app/App.tsx`, `src/ui/`, `src/input/`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## UI

The primary scenario is a teacher at a PC; the second is an interactive whiteboard, where significant
actions need neither keyboard nor hover and targets are large. The interface speaks domain terms; an
internal model distinction becomes a user-facing action only where a correct geometric operation stands
behind it. The "Problem" tab leads with the statement, with canonical data behind an explicit edit action (open automatically for incomplete questions) and compact operand rows that expand without clearing their values; the walkthrough explains the current task in the Solution tab beside the live drawing (D-099).
The givens editor lets the teacher supply common givens or restore the automatic ones as undoable edits, with questions linked to the drawing.
The same walkthrough compares complete arguments and restores a saved selection, keeping unavailable results
hidden and preserving the teacher's drawing when automatic choice resumes.

**The composition root.** `src/app/App.tsx` holds `WorkspaceSessions` and the workspace component, which owns the reducer
and wires the rest; each concern has its own module and the workspace passes them values and setters. Persistence is
`useDocumentSession` (its windows are `DocumentDialogs`, its notices `WorkspaceNotices`); selection, the object menu and the
sketch selection are `useSelectionState`, `useObjectInteraction` and `useSketchSelection`; the keyboard is
`useWorkspaceKeys`; panel navigation is `useShellLayout`; `drawingPicks.ts` says what a press on each drawing means. What is
drawn is derived in `src/app/workspaceView/`: pure builders (the render model, the net sheet and fold plan, the projection,
hover previews, cues, the centre layout, the status strip's precedence and the capture bar) with thin hooks that run them
under `useMemo`, so the rules are tested without React. `CenterTabs`, `CenterStatus` and `ObjectContextMenu` are the
presentational parts of the centre. The net and the projection share their hit testing and gestures
(`src/ui/flatHitTest.ts`, `src/ui/useFlatDrawingInteraction.ts`) and receive one props object built once in `drawingPicks.ts`.

**Stylesheets.** `src/styles.css` keeps the tokens, the base rules and the workspace layout; a part with its own
vocabulary keeps its rules in a stylesheet its component imports (`sketch/sketch.css`, `flatDrawing.css` for the
net and the projection, `walkthrough.css`, `modals.css`, `account.css`, and the older ones beside their components).
A rule of one family never lives in two places, and tests that read styles take them all through
`stylesheets.testSupport.ts`.

**Emphasis is a hierarchy.** `Button` has three levels: `primary` (the one thing a region exists for; a
region shows at most one at a time; a disabled primary keeps its tint), `default` (outlined), `ghost`
(frequent minor actions, navigation, cancel). Inside a column a border belongs to inputs, outlined buttons
and the column itself; sections are told apart by heading, space and a divider, so no bordered box nests in
another. **Explanations are read on request**: text saying what a control or mode does sits behind one "?"
per section (local state, never persisted, never hover). What stays on screen: why something is disabled or
refused, empty-state guidance, a status or result, the one instruction of an active mode, a warning about
data loss, a number format.

**Construction** retains its overview, figure editor and add-form routes while an inspector is open; every non-overview state starts with the same header row, whose labelled "Обзор фигуры" button (the add form opened from an inspector says "К добавлению") leads back and which names the current place; an inspector header also owns its selected title and searchable navigator, which reads the same object catalogue and semantic selection as the drawing; full dimensions stay in the overview and editor. The figure editor owns the figure, while the catalogue and inspector own its constructions; a secondary polyhedron's face inspector offers guarded measurements and owner navigation, with alternative coplanar owners and the body's face list behind disclosures; result-first Add forms keep their own operands and submit, sharing explicit drawing and name-based operand collection with contextual operations; a chosen set lists what can run now under headings and folds the refusals with their reasons, and the figure card keeps pouring a liquid behind the bodies disclosure; active collection owns the instruction and suppresses unrelated inspector commands, while figure dimensions precede their alternative givens; invalid drafts keep the last valid drawing, and rebuilding remains one undoable edit.

**The teacher's solution editor** (`src/ui/teacherSolution/`, D-104) is a route of the problem column, not a dialog, so the drawing stays pressable. Its objects come from a capture the teacher starts and ends (the form-operand capture with `keep`, so one list takes several presses) or from a by-name list, and a press on a point during a formula's capture writes its name in the formula notation. A line is drawn with its runs of words in text mode (`teacherTex.ts`), and the card puts the statement over the teacher's steps only when it is complete or typed, never a half-filled template.

**The coordinate frame is offered on every point** (D-102): the inspector's "Coordinate system" group (open by default
only where the axes are drawn and the scene has no polyhedron or round body) holds the box, the radius vector and the
projections (two labelled rows of short buttons), and the figureless "Coordinate system" entry shows a first-point card on the overview.

**Selection** is one transient ordered `SceneObjectSelections` of at most three (`MAX_SELECTED_OBJECTS`) (a
cutting plane is named by three points and nothing takes four), the only selection state there is (D-082),
never in the document, history or autosave. A plain click replaces the set; Ctrl/Cmd-click toggles, appends
while there is room and then replaces the member added last (the first is the object an action started from);
"Add to selection" arms one bit (`useSelectionState`) that makes the next press or row choice take the same additive path,
so a board forms a pair with taps.
`src/app/selection.ts` keeps the set live after deletion, rebuild or undo, and one function gives the string that stands for an object's identity. Every drawing maps its hit to the same semantic selection and highlight;
hovering a catalogue row or focusing a statement reference lights the same object in `focus` colour on every
drawing. A topology edge edits `scene.edgeStyles`, never a fabricated segment.

**Actions.** One list per object (`src/app/objectActions.ts`, computed from the scene alone) feeds the
inspector and the context menu, which draws the entries marked for it in the same order and wording and adds
"Properties…" (the menu is derived, never picked). Each action carries its removal question, so dependants are
asked about in one voice from the inspector button, the menu and the Delete key; destructive entries sit last
behind a separator. `ObjectAction.group` (mathematical categories) changes presentation only. Measurements,
names, definition cards and the colour palette are not actions; thickness is (one press, one result), and a current-style summary opens appearance and visibility controls after the mathematical commands.
Ordered comparisons use the same contextual collection and measurement disclosure, with staged objects excluded through the authored walkthrough.
The hide/show action is shared by the list and the catalogue eye. "View this face / from this vertex" are ordinary
store actions on the projection base, as are the plane view and the isolated true-shape drawing of an auxiliary polygon, polygonal section or marked angle. "Make this the front face" is a `turn` effect (camera only, no undo step,
only where the 3D scene is on screen). A transient "Repeat: …" accelerator copies only a semantic kind
(`AppState.lastConstruction`, workspace state, never target ids or closures), so geometry and undo stay
single-sourced. Click-location placement ("Place point here") exists only in the menu and goes through the one function every way of clicking uses.
Inscribed and circumscribed bodies are one planner (`src/app/inscribedBodies.ts`) offered by the figure card, a base
face, a round solid and a polyhedron on points; a press builds the missing centres and the body as one history step (D-072).

**An action that needs more than one object is offered on the object it starts from** (D-093).
`src/app/multiObjectActions.ts` is the one table: asked with one object it returns every action that can
start there, including surface routes whose form takes the selected rectangular faces as initial values, and
with more objects selected returns the same entries ready or disabled with a reason; it plans nothing itself (each construction's own planner
in `src/app/*Constructions.ts` and `lineIntersections.ts` owns wording, availability and refusals once,
D-072). An action whose next object does not exist in the scene is not listed. Constructions come before the
two questions (angle, distance) because the questions replace the task, the step least expected by accident. A
construction whose operand is a typed value stays a form, including the polygon inspector’s image form for translation, central symmetry and homothety; "+ Add an object" forms remain as the by-name route.
Pressing a `collect` entry starts an ordinary capture (D-042): the workspace keeps only `collectingActionId` and the
request bar is recomputed from it plus the current selection; while it waits the drawings stop offering what
cannot answer it (the accepted kinds go to all three drawings, which share one pick rule in `src/ui/flatPicking.ts`), a point is the one
exception that takes the press whatever was asked, a click that cannot be taken is answered in words and
changes nothing (at a board a slip of the finger is ordinary), a right press names an object too, and the
capture is exclusive with task-slot and statement captures. The last object runs the construction as one
history step; a refusal keeps the objects and says the same sentence the disabled inspector button shows
(D-069). Successful constructions expose transient `AppState.created`; the drawing hands it to selection, while Add names the live result with explicit inspection and retains its form.

A line in a definition may be "through a point parallel to a line": `cross-plane` and `cross-lines` take either
the second end or a direction `along: [S, C]` (exactly one), which is how parallels and projections along a
direction are written without a new definition kind (D-039); such a line has no drawn ends and is never a
section corner. Identity is the definition, never the position (`src/model/definitions.ts`): a point standing at a face centre is not that centre, so the button says the spot is
taken. The comparison treats as equal exactly the orders a definition does not mean (a line's ends, the two lines of
a crossing, a face cycle) and keeps the ones it does (a ratio's direction, `on-face` basis), and rewrites
nothing in a stored document (`definitionIdentity.test.ts` sweeps it).

**Gestures and keys.** Three gestures open the one context menu through one function in `src/scene/pointerController.ts`:
right click, a long press (any pointer but the mouse, dropped past the drag threshold, owning
the press so it does not also become a tap) and the keyboard (`ContextMenu`/Shift+F10, at the projected
object). The menu stands beside its anchor, not over it (`src/ui/menuPlacement.ts`, each axis decided on its
own). The menu also lists "Into the statement: …" entries performing the very click they stand for
(rules `slotTakes`/`slotFilled` live beside `SlotSpec` in `solve/types.ts`), so menu, drawing and placeholder
cannot drift. **Escape is one ladder**, one rung per press: cancel what the user started (statement capture,
unfinished segment, point drag, armed task slot, open menu), and only then return to rest (`select`, no
selection, overview); in a text field it belongs to the field. A click on nothing deselects only when a second
pick over every kind also misses, and cancels nothing started. Delete/Backspace take the object's `danger`
action from the list. One question (`keyBelongsElsewhere` in `src/app/workspaceKeys.ts`, which also holds the Escape ladder and the Delete
target as pure decisions) decides which presses belong to the drawing (text field, modal, open menu, drag in progress). Keys `1`–`4` are the rail's tools (`1`–`9` on Sketch) by
physical position (`event.code`) in rail order, `F` fits; Space is bound to nothing. An explicit task-data request continues through incomplete canonical fields in specification order, including body targets and semantic defaults; drawing/name input preference stays transient, and cancel or history ends the request. Entering the walkthrough neutralizes the workspace
(tool Select, pending construction settled, every capture, menu and selection cancelled, Solution tab opened) and
refuses nothing afterwards.

**What just went is said under the drawing**: `state.message` is `AppMessage { text, undo? }`, one channel;
removing reducers set `undo`, and a message with `undo` takes over `.center-status` beside an "Undo" button
(a board has no Ctrl+Z). It is workspace state and expires on the timer. The status strip says what is wanted
next from explicit `ObjectAction.nextStep` metadata and the selection description (never by parsing a button
label), quotes the first available button of a chosen set verbatim instead of retelling it, says the first
refusal when every entry is refused, and ranks errors, tools, unfinished segments and captures above any
neutral hint. A contextual "Start segment here" records transient single-action ownership; a persistent Draw
tool keeps owning clicks.

**Measurements are exact and closed until asked for.** The same reveal holds how two chosen objects of any scene (point, line or axis, and a plane: a face, a polyhedron face or a section on the plane it stands on) stand to each other (`src/model/relations.ts`). `src/model/measures.ts` returns exact measurements for a
selected segment, face, circle, section or solid from the same core as the solvers (π stays symbolic, the
document scale applies), because a volume formula cannot live in markup. The numbers sit behind "Show
dimensions" (they are usually the task's answer and a click happens in front of the class; `ObjectInspector`
is keyed by the selection so the next object arrives closed; a point's coordinates are not an answer and stay
open). "Lengths and areas" writes one measurement beside the selected object, off by default, prepared state;
the scene receives the finished string from the same call the inspector uses, so label and row cannot differ
by a character. The net and projection use `MeasureForm` `exact` for edges (labelling every edge with `≈`
would drown the drawing), the inspector and the scene use `full`. A contextual true-shape drawing and its fallback keep separate, off-by-default length and height switches. The net labels one visible copy per
scene-object id, so a seam never prints a length twice. A hidden endpoint stays mapping data (D-055).

**The overview's Objects list** groups the teacher's objects by kind under foldable headings with counts; the
figure's own topology folds into "Figure elements"; an object that failed to build is named in its row, so an
edit cannot silently break an inscribed solid, and a figure warning names the vertex and offers to open it.

An auxiliary polygon uses the common selection, styling, visibility and measurement disclosure,
and a triangle offers side, centre and altitude actions from its inspector.

**Header and compact shell.** `src/ui/Topbar.tsx` is document-centred: Library (navigation), title, Save and work
state, global Undo/Redo, then Share, Help and "More ▾" (one disclosure, not an ARIA menu, since it holds a select
and a segmented control; it carries the device settings, language and theme). Targets are at least 40 px (48 px
with a coarse pointer). The save button keeps its position and names the pending action, including “Save copy” when
the teacher edits a saved title. Only meaningful work awaiting an explicit save gets the accent. At up to 1279 px, the compact bar keeps Save visible while Share, Undo/Redo and Help move into
"More ▾"; Escape closes it and restores focus, modal commands first focus the persistent trigger, and error rows
wrap instead of clamping. The drawing header holds representation tabs, figure fitting, notes and View; step-disclosure preferences sit under View → More settings → Solution. The "View" list is a `Popover`
portaled inside the app (above drawers, below modal confirmations) so guided target discovery and theme inheritance work.

## Text and readability

Text colour is assigned by role, not by a shade: `--text` primary, `--text-secondary` a meaningful secondary
role (hints, counters, statuses, values), `--text-decorative` a label that explains nothing (capitalized
section headers, chevrons), `--text-disabled`, which only has to differ from a working control. Contrast is at least
4.5:1 (the decorative role on the panels where it is used, the other two on every background), checked by
`src/ui/contrast.test.ts` against the application's stylesheets.
Font size follows the `--fs-body / --fs-secondary / --fs-caption / --fs-micro` scale; instructional text is
never below `--fs-secondary` (it is read from a classroom distance), `--fs-caption` is for dense tables,
`--fs-micro` only for capitalized headers, and the whole scale grows with a coarse pointer. A disabled state
is a style, not transparency: on a projector a translucent button becomes a smudge.

### Theme

The theme (light or dark; the whole application including the scene, flat drawings, sketch, notes, guided
lesson and help) is a device preference like the camera, not lesson preparation (D-016): `src/app/theme.ts`
reads and writes it in `localStorage`, it never enters the document, `DraftSnapshot` or history, and it stays
a fixed pair of themes to bound the testing surface. Without a stored choice it is light whatever the
operating system prefers: the platform is shown to a class first, a projector cannot draw black, and
following the system would carry a teacher's dark desktop onto the classroom projector unchosen.

- One `Theme` value drives both the CSS token set (`documentElement.dataset.theme`) and
  `src/scene/palette.ts`, which repaints the same `PALETTE` object in place. Renderers
  read `PALETTE.xxx` fresh at every rebuild and `App`'s single `figure` memo (the one place a colour name
  becomes a number) lists the theme among its dependencies.
- Every colour a component shows is a token: numbers live only in `:root` / `:root[data-theme='dark']`
  blocks (the shared set in `styles.css` and the local sets a self-contained part keeps beside its rules);
  component rules use `var(--…)`. `src/ui/themeTokens.test.ts` fails on a colour literal elsewhere, a dark
  token the light set lacks and an undefined variable.
- The structure is inverted in lightness. The step cue colours (`PALETTE.cue`, `--cue-*`) have a dark set that
  separates the first and second object by lightness, because the light blue and violet are indistinguishable
  by hue for a deuteranope; signal colours (`drawn`, selection, hover, halos) are the same on both themes;
  on a solid accent fill the dark theme writes dark text (`--on-accent`).
- Guards: `contrast.test.ts` sweeps both token sets, `e2e/theme.spec.ts` measures visible text against what is
  really behind it, `palette.test.ts` holds line colours to 3:1 on light and 4.5:1 on dark and keeps each
  `background` equal to `--scene-surface`, `statementAccent.test.ts` keeps `--cue-*` equal to `PALETTE.cue`.

### The size of the drawing

The drawing has a size of its own ("normal / larger / large" in View → Labels), prepared with the lesson and
saved with it, because on a classroom projector a vertex name is about a centimetre tall. One control
multiplies everything read at a distance (label text, offsets from the marker, point markers, line widths,
arrowheads); enlarging only letters would leave them over hairlines. The factors live only in `src/scene/view.ts`; the scene multiplies every `linewidth` in one place
 so bold stays as much bolder as designed, a marker and its click sphere grow
together, and the stylesheet receives the step as `--scene-label-scale` and `--flat-line`. The step is never
applied on its own: entering the walkthrough enlarges nothing (the class must not be shown another drawing);
the walkthrough card reads the same step through `--walkthrough-scale`.

## Layout

`useShellLayout` owns one permanent right-hand work panel with Construction, Problem and an explanation's Solution tab; ordinary selection never changes its reading tab, explicit navigation preserves compatible captures, and editing another intent cancels them. The panel stands beside the drawing from 900 px and below it on narrower screens; inactive bodies are inert, and the Construction frame keeps the current explanation step visible above its scrolling inspector. A Library corner joins the left tool rail and the representation tabs above the scene, each occupying its own layout area; the fixed status strip owns selection actions, and paired representations follow their drawing container's width: the header's commands on the figure leave with a figure that width hides.

**Layers.** What sits above the drawing obeys one scale of `--z-*` variables; the scene writes a `z-index` on
every vertex label by camera distance, so the label layer needs its own stacking context to keep those numbers
from leaking over buttons and popups. Labels sit above the canvas and below everything a hand reaches for.

**Drawer insets.** The area an overlay drawer covers is recorded in `--drawer-left-inset` /
`--drawer-right-inset` (registered `@property` lengths, so script reads them computed). Corner button groups,
the capture strip, the drawing header, the flat-drawing fit and the camera flight all take them from the same
place (`src/ui/drawerCover.ts`), each only the part that reaches its own canvas. The capture strip hangs over
the drawing and takes no presses except its "Stop selecting" (a swallowed press at a board makes an object
unreachable); standing it in the layout would shift the drawing under the aiming hand. Appearing content must
never resize the canvas during an interaction, because a refit would move the point under the pointer.

**Panel width** is a device preference (`src/app/panelWidth.ts`), never lesson state; one numeric width supplies the rendered panel including its internal resizing strip, accessible separator and pointer drag, and Solution remembers a separate reading width through the same resizing path; the strip leaves drawing and panel controls clear.

**Fitting a flat drawing** ("fit" on the net and projection) is computed in screen points, with
labels, leaving room for the buttons only when the drawing runs into them, and in the strip a drawer leaves. Two
position rules are mandatory. The middle of the canvas is the middle of the *geometry*, not of the area measured
with labels (labels are asymmetric, and a click at the canvas centre must still land in the narrow face-centre
snap); labels and buttons only constrain the size, with room reserved on both sides at once. And the drawing is
measured once per drawing at a frame known in advance, because the bounding box of `<text>` is not scale-invariant and
re-measuring would give a slightly different frame on every "fit".

**Drawing continuity.** Tabs and inspectors stay mounted; navigation never remounts the canvas or resets a manual camera. Captures and undo notices use the fixed status strip, while the hidden explanation keeps its focused step and cues and offers its existing remote when the teacher visits Construction.

**Labels.** DOM labels in the 3D scene are laid out after projection in screen coordinates, in priority order:
vertices, the selected object's size, solution-cue labels, axis letters, and last the integers on the axes' ticks (each stands at its tick or is not written, and only every 1st, 2nd, 5th, … is kept, by the room between ticks on screen); when room is tight a coordinate row
disappears before a point name, and a label never covers its own point (plane letters yield to points; a label standing away from its point shows a leader). Crowded labels search rings around their anchor and keep a still-valid offset
through small camera moves; an off-camera anchor does not take its cue label off-canvas. Visible control wording
is also the accessible name (an `aria-label` may clarify a symbol but must contain the visible label).
The net and projection place names, measurements and solution cues through `projectionLabels.ts`, which normalizes drawing units for the shared screen-space solver, includes painted halos in label bounds, avoids point and right-angle marks, and ties displaced labels to their content with leaders.
A projection standing on a coordinate plane also draws that plane's two axes under the figure (`geometry/drawnAxes.ts`, a switch of the presentation); their numbers (`axisLabels.ts`) keep one side of their axis and take the room every other label leaves beside their ticks, except the numbers at the coordinates of the drawing's points, which are written first and which the other words yield to; a plane's letter and a length also keep off the axes' lines and arrowheads.

## Density and touch targets

Size is set by tokens: `--target` (minimum touch target), `--control-h` (visible height), `--icon-visual`; all
three grow with a coarse pointer. A touch target need not be as large as it is drawn: `.hit-target` adds a
transparent `::after` expansion, and adjacent targets must not overlap (they would steal each other's presses).
Inputs and lists cannot be expanded that way, so their `min-height` is real. `e2e/targets.spec.ts` sweeps every
interactive element across several states for size and overlap.

## Pointer gestures

`src/input/gesture.ts` is the one place that decides whether something is a click or a drag. Thresholds depend on
the pointer kind (`mouse` vs `coarse`, a stylus counts as coarse) and are the same in the 3D scene, the net and
the projection. The module guarantees that the offset is returned with the threshold already subtracted (no jump
when the gesture fires) and that pointer capture is taken on the stable element (`<svg>`, canvas), not a child.
Panels must handle `pointercancel` and `lostpointercapture`, or a broken drag stays alive and the next touch pans
instead of placing a point. The long-press duration lives here too; the long press has no drag threshold of its own — the
pointer's drag threshold serves, so no gap exists in which the gesture means neither.

## Built-in help and practical introduction

A fresh ordinary visit shows `HelpWelcome` after draft hydration; starting or skipping records the
browser dismissal preference (page memory if storage is unavailable). Restored work, incoming links and
account-return visits never get an automatic invitation. Help (`src/ui/HelpModal.tsx`, `src/ui/help/`)
stays a permanent manual entry.

**Two sessions.** `WorkspaceSessions` in `App.tsx` owns the ordinary `ScopedApp` and at most one temporary
practice `ScopedApp`, with the same reducer, controls, solver and renderer. Each has its own portal host and
only the active one is attached, so inactive UI state and camera survive without duplicate ids, focus
targets or canvas hit areas; a shared activity boundary guards the global keyboard handlers,
`Viewport.setActive` suspends frames and long press, and a detached host never fits the camera to a zero
size. The ordinary session keeps its repository, draft debounce, writes, history, routes and selections
untouched; practice has a memory repository, no authentication, no autosave and no URL imports, and no
unrestricted Undo/Redo. Account-scope changes dispose the scoped sessions.

**Lifecycle.** Return detaches practice without discarding it; restart confirms loss of the practice
only; reload restores the ordinary draft. Completion on a clean original adopts the practice document
through `apply-document` (bumping the draft token). With meaningful ordinary work the primary action
returns to it, and taking the chosen exercise into it goes through the ordinary document-replacement route, so the displaced lesson lands in Recovery and nothing is lost silently.

**The guided lesson** is a bounded sequence of real states observed in the document (`src/app/practice.ts`), not a tour of buttons: milestones the document cannot report (an open window, an
unfolded figure) are passed in as `PracticeStage`; no timer or acknowledgement button advances it. It is
one school construction (a section by trace) ending in a library exercise's solution walkthrough, and it
does not prescribe the exercise. The practice header keeps Library above the instruction strip and shares its labelled training exit with the dialogs.
The command guard gates only the temporary session's user commands
(construction commands only over the lesson's own operands), `PracticeGuide` makes other controls inert and
rings the live target, and one function is the single answer to "what to press next" for the card, the panel and the drawing. Action buttons carry their action id as the practice target, so copy names a
construction rather than a selector. Every drawing target is also available by name through the same
construction or selection handler. The lesson starts with a clean display; ordinary display defaults
stay independent. The fixed status strip holds the practice cancellation actions outside the drawing's hit area.
The `IntroDrawing` illustration is shared by the welcome and the Help overview.
