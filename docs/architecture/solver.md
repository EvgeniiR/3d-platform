# Solvers and the solution walkthrough

The step-by-step solvers, the contract of a step, how the arguments relate, method and route choice, the freshness of a solution, and the walkthrough that presents it. Code: `src/solve/`, `src/app/questionScene.ts`, `src/ui/Walkthrough.tsx`, `src/ui/MethodChooser.tsx`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## Solvers and visualization

Solvers in `src/solve/` do not depend on Three.js. They return steps, formulas and semantic cues (a
vector, a normal, an angle arc, a perpendicular, a polygon); `src/scene/` only draws them and
never re-solves a task. Transient execution evidence preserves generation limits, actual search
allocation and work, unsearched candidates, active rules and cap hits through selected results and method
discovery; admitted coordinate sections share request accounting separately from proof certificates,
while legacy section fallback leaves typed preflight evidence explicitly unavailable; optional synchronous phase observations stay outside memoized outcomes and certificates. Scoped checked-view observations bind at job creation and expose the owned archive only after cached completion, with discovery and generation coverage retained separately. Every answer is
exact, and an input outside a method's certified support returns
an explanation, never a relabelled coordinate proof or a silent fallback (D-069, D-091).

### Module map of `src/solve/`

| Group | Files | Responsibility |
|---|---|---|
| Contract | `types.ts`, `question.ts`, `steps.ts` | Task kinds and field specs (`SlotSpec`, the target a body field names), `Solution`/`SolutionStep`/`Cue`, `SolveInput`, the note budget and the one way a wording is fitted to it, reconciliation of revealed steps after a recompute |
| Entry and registry | `solvers.ts`, `methodScope.ts`, `solveMemo.ts`, `solveInputFaces.ts`, `methods.ts`, `methodSupport.ts`, `routes.ts` | `solve()` dispatches a kind to its method (after the one scope gate, `methodScope.ts`, which refuses a method that never answers the kind with a sentence of its own) and solves each method once per input (`solveMemo.ts`: the key is the input's own immutable objects plus the kind, method, route, language, curriculum chapter and symbolic scale, so a changed scene is another key); method labels, availability and `KIND_METHODS` (which arguments can ever answer a kind) with the refusal wording, which names the other methods in a placeholder that is filled in once the methods that answer are known, so nothing is solved again to reword a refusal; the faces of an input are put into the order of the figure's own hull first (`solveInputFaces.ts`), so a solution never depends on the order they were handed in; routes of one argument and their cost |
| Coordinate-vector method | `coordinate.ts` (the table of solvers, exhaustive over task kinds) with `coordinateShared.ts`, `coordinateSolids.ts`, `coordinateAngles.ts`, `coordinateDistances.ts`, `coordinateLengths.ts`, `coordinateMeasures.ts`, `coordinateSections.ts`, `coordinates/`, `templateCoordinates.ts`, `constructedPoints.ts`, `roundPointCoordinates.ts`, `sectionCoordinates.ts`, `segmentPlaneCoordinates.ts`, `planeSteps.ts`, `polyhedronMeasureSteps.ts`, `proofSolvers.ts`, `lineMeeting.ts` | Source-bound affine coefficients for dimensionless vector demands, or a metric frame from verified original template givens with coordinates derived only as needed; legacy section and body consumers retain full-contour parallelogram and central-triangle area witnesses, share source-bound raw cross products with signed references and explicit proportional-normal factors, reuse independently checked area norms only for cyclic or reversed contours of the same source points, and cancel common determinants for complementary tetrahedron volumes; bounded section algebra compares distinct vertex fans, checked parallelograms and directed boundary vector sums over shared source provenance, prices their exact operations independently of printed blocks, and folds scalar and geometric fragments into a dependency-checked presentation, where a fan triangle reads a side or the whole normal from the plane's printed directions by point identity and sign and a mixed product is a dot product with the printed cross product; the coordinate proofs of the proof tasks |
| Typed proof framework | `claim/`, `rules/`, `algebra/`, `pointPlane/`, `pointLine/`, `angles/`, `sections/`, `positions/`, `measures/`, `skew/`, `solids/`, `templates/`, `planning/`, `perpendicular/`, `perpendicularPublic.ts`, `parts/`, `partsPublic.ts`, `inverseVolume/`, `inverseVolumePublic.ts`, `pilot/` | Immutable proof provenance, semantic plane carriers (including native endpoints recovered from two distinct authored collinear anchors, and the homothetic carrier of three equal-share points on the rays of one vertex, recognised by `planning/planeCarrier.ts` from the points' own definitions and shared by every consumer of its parallel reference plane), independent replay and checked application grouping (`claim/`, with complete semantic partitions checked before heuristic inlining), semantic source admission and typed theorem hypotheses (`rules/`), and bounded strategies for angles, distances, perpendicularity, section areas and classification, measures, whole-solid and selected volumes with a standalone pilot wrapper; object-specific backward obligations retain value constraints for forward checks, expanded recipe macros complement goal-directed inference under recorded bounds, fixed constructor catalogues seal exact definitions with separate auxiliary, ancestry and enumeration limits, with distinct admitted construction snapshots sampled before formula siblings within each technique, one active closure resumed in bounded agenda dispatches, immutable section inference records shared only within an identical source and proof context, captured shape indexes for paid theorem discovery, and bounded completed-support interning and immutable application reuse during materialization of independently replayed concrete certificates, request-local byte-bounded hypothesis reuse, and diagnostic arithmetic audited only for complete candidates or explicit replay, targeted scale/congruence/angle transfers and ready finite descriptor jobs served first and independent fact-driven discovery resumed cyclically after each proposal; bounded discovery uses school technique, distinct computation and construction costs; complete rivals rank uniformly by this base then semantic wiring (enrolled domains, listed in `claim/teachingEnrollment.ts`, rank them by the shared fitted teaching objective of `claim/teachingObjective.ts`, D-100), and formatting continues in that order until a publishable proof passes its own final formatter, with a separately versioned operand arithmetic audit, with shared and compound work independent of printed blocks and explicit allowed chapters enforced separately from inferred chapter preferences; the expected winners and lengths of library tasks live in the preference table `bench/preferences.ts`, structural probes with an independent floating-point answer oracle (`bench/atlasProbes.ts`, `bench/atlasOracle.ts`) and the revision-comparable per-method export (`bench/comparisonExport.ts`, measured by `bench/atlasRun.ts`) that separate exact public success, reference agreement and readability and classify every refusal by pipeline stage without merging mixed diagnoses, and enrolled references require independently replayed provenance and absolute final-step ceilings, with pedagogical review status and held-out membership recorded separately; offline same-pool teaching audits retain complete theorem witnesses, operand work and explicit missing features, with order-independent dependency/comparison components, a final displayed-derivation contract read from the proof and the final printed stages alone, owned by `claim/` (`derivationEvidence.ts`, entered through the one finalization of `presentationFinalize.ts` by the angle, point-line, point-plane, skew, measure, solid, selected-body and section adapters: stage structure and dependency order, consumed conclusions with their objects and exact values, operands, the arithmetic of printed equations over quantities the stage's theorems consume, drawn perpendicular witnesses; family obligations such as the section ratio laws are extensions, qualitative incidence/parallel/perpendicular chains are reported as unvalidated, and the gaps of a published argument are recorded in the selection diagnostics), versioned weights fitted to attributable pedagogical review (explicitly authorized agent assessment remains distinct from teacher approval); production dispatch preserves semantic names and transient checked-DAG diagnostics for admitted qualitative position, angle, point-to-line and point-to-plane configurations (D-091, D-100) |
| Trace method | `traces.ts`, `traceTypes.ts`, `traceFaces.ts`, `traceContext.ts`, `traceDirections.ts`, `traceReach.ts`, `traceRoute.ts`, `traceWalk.ts`, `traceBoard.ts`, `traceWording.ts`, `traceSentences.ts`, `traceMeasurement.ts`, `traceSchoolMeasurement.ts`, `standardSections.ts`, `traceAuxiliaryCarriers.ts`, `figureParallels.ts`, `constructionTraces.ts`, `sectionVertexRatios.ts`, `traceSimilarity.ts`, `planarRatio.ts`, `tracePrimitives.ts` | The school construction of a section by traces on native faces and justified auxiliary carriers; measurement belongs to a separately checked continuation. A construction is three explicit objects, one per stage: the context a task fixes (letters, premises, given points, sides, the figure's parallels), the closure of the face planes a route reaches, and one walk round the section with its board; the stages' functions take their object; geometric recognition and walk mutations select typed teaching events for pure trace templates to render |
| Construction tasks | `constructionTasks.ts`, `parallelSections.ts`, `givenPlane.ts` | Tasks whose answer is a constructed object, over the pure cores of `model/parallelPlans.ts` |
| Classification | `sectionKind.ts`, `polyhedronKind.ts` (with `geometry/polygonKind.ts`, `polyhedronKind.ts`), `claims.ts`, `incidence.ts` | Exact naming of a section polygon or a polyhedron; decisions made once before any method runs |
| Presentation | `publicPresentation.ts`, `stepViews.ts`, `cueLabels.ts`, `solutionLabels.ts`, `planeNames.ts`, `answerShape.ts`, `helpers.ts` | Shared public question/view/name decoration, where each step is looked at from, point and plane lettering, answer shape checks, shared formula and sum generators; checked teaching motifs own finite geometric witnesses and comparison roles independently of proof dependency coverage |
| Dimensions | `dimensions.ts`, `roundDimensions.ts`, `templateDimensionSteps.ts` | Normalizing and scale-restoring steps; derived round-body dimensions |

A new task kind needs a spec in `types.ts`, a row in the coordinate table (an explicit refusal until supported), a place in `KIND_METHODS` and exact-result tests; bounded section, skew-distance, perpendicularity, measure, selected-part and whole-solid adapters are enabled for their certified source domains, and ordered volume ratios use coordinate volume decompositions or certified geometric comparisons.

Explicit finite goal-graph and affine/Gram compilers preserve a fixed source/construction context and original theorem checks; complete-program section lowering binds private typed finite and whole-rule jobs to the original policy and publisher under separate cumulative phase limits; resumable goal cursors publish atomic grammar events under cumulative limits with supply affecting only scheduling, and the Gram path independently checks source equations before reconstructing ordinary school applications, while finite explanation profiles retain a private checked rendering frame and validated plan at admission, derive consumed-evidence obligations from replay and separately audit actual bilingual equations, relations, dependencies and cues, all through opt-in adapters under existing proof and publication policies. Explicit finite plan manifests bind their original frozen inference graphs and retain separate generation, extraction, checking, current-policy and publication completion.

### The step contract

- **Every step has a non-empty set of cues**, because the active step's drawing replaces the previous one
  entirely; an empty set would mean "erase everything" and an arithmetic step would extinguish the
  construction whose numbers it discusses. A cue set shared by several steps is declared once in the solver.
  Normalization uses the first drawing unless the proof constructs points, when only source point and body cues
  remain; scale restoration keeps the final drawing. `solvers.test.ts` checks the rule over the corpus.
- **Every step has a non-empty `note`** that explains the mathematics of that step, not the branch the
  solver took, and is bounded by a note budget in `types.ts` (the walkthrough column is ~309 px wide: a sentence fits under
  a screen of formulas). A note describes the solution on screen, not the construction in general. A step's
  title says what its lines actually hold and names its own objects; titles in one solution are unique
  (`printedProof.regression.test.ts`).
- A step may name where it is read from (`SolutionStep.view`, D-060): one rule per geometric situation in
  `stepViews.ts`, applied to every method alike, decided in exact arithmetic from the step's cues, never from
  a title or an id (dihedral angle along its edge, line–line angle across both lines, line–plane angle across
  the line and the normal, distance to a plane along the plane, complete planar triangle witnesses before
  the task's section or distance view, otherwise triangle/section face on, none for a plane
  equation, volume, surface). `trueShape` means the step's figure lies in a plane across the view direction;
  the view is turned to the side of the opening isometry so two methods agree and a flight is under a quarter
  turn. `stepViews.regression.test.ts` checks every step of every library task against an oracle.
- A point the solution builds is announced where it is defined (`SolutionStep.defines`), and a point is
  defined before the class first reads its name even though premises enter lazily (the finished list is
  ordered, not patched per construction). Auxiliary points are numbered by the ones the class sees (gaps are
  closed on the finished steps; indices the scene uses are skipped). A point the statement gives is not
  "built"; steps that rely on it say so. A section's corners are lettered by one rule for all methods
  (one rule in `helpers.ts`: the teacher's names first, then `P₁…` along the polygon), because switching method must
  not rename a corner.
- A refusal states a limit of the platform in mathematical words, names what is missing for this figure or
  task from its retained premise, point-construction or measurement boundary, and sends the teacher only to arguments that answer these data; it never exposes search internals or
  claims school mathematics cannot do something. A degenerate task (by its own statement) is answered once,
  before any method.
- Some answers are words ("Lines AB and CC₁ are skew"); KaTeX has no Cyrillic, so `Solution.answerText`
  carries the sentence and `answerTex` the deciding facts, both following the answer's disclosure (D-024,
  D-059); exact scalar aliases carry their numeric definition closure in transient answer data, available
  through answer-local Notation independently of step reveal.
- An angle that is not a table angle is printed as a teacher writes it (`arctg` when the tangent is rational
  and the sine/cosine would be irrational), chosen by the exact value alone so every method prints one answer
  and it stays comparable with `expected`. Coordinate angles choose a non-obtuse pair of directions and say
  so before drawing; the renderer never folds oriented angles.

### How the arguments relate

- **One registry.** `solutionMethodSpecs.ts` holds labels and explanations without importing the solver;
  `methods.ts` computes availability, and the app assembles one
  `SolveInput` (structured fields, resolved points, faces, bodies, the original scene) that serves
  availability and the chosen solver. It is assembled in one place (`tasks/taskSolveInput.ts`) for the
  app, the task book and the tests alike; the app only prunes it to the question on view. A task-book
  entry states the argument it opens with and the ones it advertises (`method`, `methods` in
  `tasks/library.ts`). Round-body tasks are formula-only (shown as "Solid formulas", D-091). Labels are
  never inferred from a title or prose. Template premises hold only while rebuilding the template
  reproduces the current vertices; admitted inverse cube, box and regular-pyramid dimensions retain the stated diagonals, lateral edges or apothems and derive missing edges and heights through checked Pythagorean arguments, while general-source metric proofs retain the authored SAS/SSS base and height premises, or all six tetrahedron edges with regularity independently replayed before regular-face and height arguments; inverse volume givens retain the original volume and known dimensions separately from the recovered length, deriving a semantically identified canonical edge or height through a replayed school formula proof before the coordinate frame uses it.
- **The geometric method is a complete school argument** (D-091). Coordinates may certify a candidate and
  place cues, but a displayed proof derives lengths and perpendiculars through theorems; area, length and
  position are checked against the coordinate result before they are shown. Typed claims carry admitted
  premises and theorem applications through independent replay and checked presentation; the shared section
  source inventory owns admissible edge slots; bounded source-face closure derives incidences, directions
  and directed shares, while reusable reflection, perpendicular-section and independent base-height compositions join goal-driven metric, partition and projection proposals (`planning/planeProjection.ts` projects a vertex onto a vertical section or a lateral face; a line parallel to a line of the plane reads zero; a skew distance reduces to the distance from a point of one line to the plane of the other line and a parallel, searched only where the native orbits prove nothing) that compete independently
  of accelerator recipes under the shared proof-quality objective, and unsupported requests are refused. In regular or six-edge tetrahedra, unique authored line–line and unshifted line–plane intersections retain their definitions and admit only incidence and parallelism; the bounded median-ratio proof counts its four parallel-projection and intersection auxiliaries explicitly.
- **The volume method must derive the volume independently of the distance it then computes**: when the
  supporting height equals the answer it refuses by name (symmetric figures) and points to the geometric
  argument; a vertical the figure states is a given, not a re-derivation.
- **The trace construction** (`traces.ts`) proves incidence and directed shares; measurement has its own proof. It reads the plane
  field (a plane by parallelism is argued from its own construction), closes the knowledge of which face
  planes have a known trace through checked direction transfers between parallel native faces, allocates bounded branches by exterior auxiliary burden, walks the section both ways round and chooses its walk by mathematical event work and auxiliary burden, then semantic wiring. Carriers include
  native faces and catalogue sections, plus bounded triangular sections through named hull vertices whose
  sides lie in native faces and whose initial trace follows two source-defined point incidences or one
  with a contained premise line;
  routes (`routes.ts`) are priced and the cheapest is the default, the others listed. Every meeting is
  computed twice and the closed polygon is compared with the exact section; a disagreement is a refusal,
  never a step (D-069). A refusal names the missing justified construction or an incomplete carrier search
  when its recorded allocation stops enumeration. `traces*.test.ts` sweep grids of figures and point triples, plane forms and
  routes. Construction provenance supplies exact corner ratios through planar similarity
  (`sectionVertexRatios.ts`, `traceSimilarity.ts`, `planarRatio.ts`); every claimed vertex incidence
  requires a displayed derivation, and unsupported claims refuse the route. Certified section and
  segment–plane measurements replay the retained construction definitions, incidences and directed shares
  from original source authority with the same point names, and segment–plane certificates also serve the geometric method, including native prism transversals cut by equal-share planes (`traceSchoolMeasurement.ts`,
  `traceSchoolContinuation.ts`); failed school attempts remain separate from a selected coordinate
  continuation, and explicitly saved legacy routes and other retained boundaries continue
  with coordinate derivations identified separately from the stable trace-method name by the selected solution’s continuation (`traceMeasurement.ts`, `sectionCoordinates.ts`).
- **Constructions answer with the object** (group "Constructions"): the section, parallel sections, a line
  through a point parallel to a line, a projection. The answer is the constructed object's sentence and
  certificate; nothing is built on reveal, the object appears on the drawing only through the explicit press
  in "Problem data" (one history step). Refusals shared with the drawing press come from the pure cores of
  `model/parallelPlans.ts`; the geometric method refuses constructions.
- **Classification** (`geometry/polygonKind.ts`, `geometry/polyhedronKind.ts`) is exact (squared lengths,
  exact parallelism, zero scalar products, never a tolerance), the most specific name wins, and it selects
  and certifies a candidate but does not supply the displayed proof; `classification/` independently proves the selected six cube face centres using a square, opposite polar arrangement, complete supporting triangular fans and midpoint edge lengths; it shares the source-bound midpoint frame with selected face-centre volumes, whose complete bipyramid partition precedes the two pyramid formulas; a selected right prism or pyramid is measured through its proved shape certificate (`rules/selectedBodies.ts`), which also lists the exterior faces once for its surface sum and names the body (a regular tetrahedron by six equal edges), while the exact hull only proposes the base. A plane that only touches the polyhedron
  is refused once, before any method.
- **Measurements** are shared exact model data: `model/solidMeasures.ts` (round solids; the factor before π
  as a sum of rational multiples of square roots), `model/polyhedronMeasures.ts` (volume by a signed
  triple-product fan, exact face areas), `model/measures.ts` (inspector). Solvers and the inspector use the
  same numbers; the geometric method never returns a number the coordinate method would not agree with.
  The measurement task kinds take a `solid` field (the figure, a round body or a polyhedron on points)
  resolved once in `types.ts`, and a round body wearing a polyhedron-only school task is refused by one gate
  before the proof is built. A polyhedron on points is measured over its own faces (`SolveInput.polyhedra`).
- A polygon's area is derived in the step that prints it, once, through shared generators; faces of equal
  area are measured once and named by their ends; a step that measures several polygons tells them apart on
  the drawing (faces of one area share a colour, neighbouring groups alternate) and a face has one name in
  both methods.
- An arrow that shows a direction is drawn at a share of the figure (a power-of-two rescale, direction
  untouched), because a normal's magnitude is not a claim the drawing makes; a perpendicular the figure
  contains keeps its length.
- The net uses the same measurements for labels; its geometry is numeric layout. One `FoldPlan`
  (`geometry/foldPlan.ts`) describes everything that moves under the global unfold command (polyhedron
  faces and visible cones; cylinders and spheres remain spatial context; a section is drawn on the faces so
  it hides while the plan is open). A cone sector is animated as an isometry (D-084) ending exactly at the net
  sector. The plan has a geometry-derived identity (topology, coordinates, ids, dimensions); when it changes
  the animation is cancelled, stale progress becomes inactive before effects run and the recorded camera is
  restored. The final framing keeps the saved viewing direction unless it is nearly edge-on to the sheet.

### Writing conventions for generated steps

These are enforced piecemeal by corpus tests, not by one rule, so they are recorded here.

- A formula is stated in letters, **substituted, then answered**; the substitution is one more line of the
  same step, never a step of its own (the walkthrough counter is the class's only navigation). A substitution
  carries the name it is the value of. Shared generators in `helpers.ts` write the lines so the coordinate and
  school arguments write one sum one way.
- Generated formulas are bounded by construction, not trimmed afterwards: at most two summands per line and
  the result on its own line, equal summands collected, a polygon of more than six vertices named with an
  ellipsis, a chain of one relation shortened, factors joined by an explicit `·`. The gate is
  `e2e/walkthrough-formula-width.spec.ts`, a property test over every line of every library task by every
  method.
- A positive number is not written starting with a minus. A quotient is not stacked
  bar-over-bar: a colon replaces nested fraction bars, with the divisor bracketed unless it is a whole number or one fraction. A directed share
  is substituted where it stands. Heron's factors are multiplied out in pairs.
- A triangle is not a sum of triangles; a sentence never names steps that do not exist; a step whose whole
  content is a construction draws that construction; a premise states the one reason that applies to it.
- A TeX command needs a double backslash in a TypeScript string; `printedProof.regression.test.ts` finds bare command
  words (`dfrac`) over the corpus.

### Method and route choice

`src/ui/MethodChooser.tsx` shows the method as one line that opens a radio group in place; a method that cannot
answer says why in its own row, and routes appear only when there are two or more. `solutionRoute` (a
`RouteCode` over point ids) is saved preparation: absent means the default, a method change clears it, a code
that no longer fits falls back quietly (`Solution.routeFallback` is a preparation flag, never a `warnings` line,
because warnings are shown in front of the class). A method or route change is saved but is not an undo step
and restarts the reveal.

## Solution steps

`Solution.warnings` holds only always-visible computation limits and omitted context; a task-specific
conclusion (section type, contact, zero distance, collinearity) belongs to a revealed proof step, and
collapsing steps hides it again. A word answer sits in the answer card, hidden and shown with the answer.
Every step has a stable `id`; reveal state is tracked by id, and `src/solve/steps.ts` carries it across a recompute (a revealed step is not closed, a scale step inserted in front just shifts the
counter).

**The freshness boundary.** Editing the figure, the task kind or the data invalidates the previous solution;
switching the length unit preserves reveal progress while the answer is recomputed; an
undo that touched none of them does not either.
`src/app/solverService.ts` owns a cancellable Web Worker: selected results precede method availability,
request generations reject stale replies, the first selected explanation stays fixed until recomputation while availability only refines refusal advice, and pending computation hides previous answers and cues while
retaining progress for reconciliation; a bounded worker-local inventory reuses exact inputs across cloned requests, and worker faults offer retry rather than synchronous fallback.

- **"Update answer as you edit"** (D-024) moves the boundary for one deliberate exploration: transient
  `AppState.exploring`, set under a shown answer. An edit, a drag end or an undo/redo whose question keeps its
  `questionShape`, task kind and data keeps the reveal intent and recomputes from the latest values
  (exploration coalesces drag updates; ordinary dragging waits for its end). Any other change invalidates. The
  reducer ends it whenever the task stops being solved or the answer is hidden. A refused position shows the
  refusal in the answer's place and the reveal progress waits, returning when the point does.
- **Inside the walkthrough** (D-024, D-099) what the teacher draws after entry is drawing, not question, until
  the task names it. An object absent from `lessonCheckpoint` is a lesson addition; `src/app/lessonAdditions.ts` keeps those nothing reaches (a `vertex` point never; what a checkpoint
  object, task data or a statement token is built from or names is reached). `questionView(state)` is the scene
  without them, and every comparison reads it (reducer invalidation, drag end, exploration, `taskKey`, the solver input); the solver input is pruned with the key, or a stale solution would stay on screen. With
  nothing excluded it is the scene object itself, so outside the walkthrough nothing differs.
- **A point the teacher creates never takes a reserved solution label**: transient `reservedLabels`
  survive pending recomputation, while a returned proof that conflicts with an existing lesson addition
  waits for the teacher to rename or remove that point; authored names are never changed by the solver.

**Two-press steps.** The saved `stepReveal` option and the transient `revealedStage` let a step open in two
presses: at `question` it shows number, title and cues (it becomes the active step, D-060) while formulas and
note stay behind a visibly closed area; "Next step" completes the waiting step before opening the next one's
question. Only the last revealed step can wait, so one stage beside the counter suffices; the reducer resets it
to `full` when nothing is revealed or the option is off.

### Where a step is read from

A revealed step whose solver named a view carries two presses under its row, only on the step in focus (a trace
solution has a dozen steps), and both keep that step active.

- "View …" flies the scene camera to the view (`Viewport.flyAlong`, aimed into what an overlay drawer leaves);
  with no figure on screen the figure is first put beside the flat drawing through `set-with-figure`. The flight
  is the teacher's camera and never document state.
- "Show in a plane …" (where the view is `trueShape`) stands the orthographic drawing on the step's plane beside
  the figure. The tab and pairing go through ordinary preparation actions; the plane itself is transient
  `AppState.stepPlaneId` (only the id is kept: the plane is that step's `view` read from the solution as it is
  now, so a followed answer carries the drawing along). It is dropped when a base is chosen in the drawing's own
  list or another step's plane is asked for, and with the revealed steps when they are reset. The drawing is
  built on a `DirectionBase` (`src/geometry/project.ts`): an exact direction plus a point of the plane, beside
  the four saved `ProjectionBase` kinds; only `ProjectionBase` is in `PresentationState`, so the document format
  does not know the fifth. Plane names follow one rule (`StepPlane.short`: the spanning points, else the angle in
  school notation; longer than twelve characters becomes a phrase carried in the accessible name).
- The projection draws the active step's cues whenever it has them (`src/ui/projectionCues.ts`), and every mark
  is the parallel projection of the scene's own mark (the angle mark's geometry is `src/scene/cueShapes.ts`, which
  both consume), never one redrawn on paper: a foreshortened angle is not
  dressed up as its true size (D-069) while a right angle, decided exactly, is marked by its corner. Cue labels
  use one placement rule and their halo is a number in drawing units. Line and plane cues are
  left to the scene, and the net draws no step cues.

## The solution walkthrough

"Solution walkthrough" (D-099) turns the workspace into a card beside the drawing carrying the statement and the
steps; nothing becomes read-only. State is `AppState.walkthrough` (`'card' | 'collapsed' | null`) and
`lessonCheckpoint`; both are transient like `revealed` and every replaced document ends them.

- **Entering and leaving.** The press in the problem column is disabled with its reason while data are
  incomplete, a blocked surface refuses the task or the method does not fit (`src/app/taskReadiness.ts`).
  Opening waits for the worker result bound to the current task and opening intent; a refusal is shown in the
  problem column, an accepted solution is entered by `enter-walkthrough`, which cancels what is half done,
  folds the construction column to its stub and puts the problem column away. Leaving restores both columns and
  keeps the tool, the solution and its progress; Escape does not leave it. **The solution is visible only inside
  the walkthrough**: outside it no drawing carries a step or answer cue and no statement token an accent.
- **Layout.** `workspace--walkthrough` is a grid: above 1400 px stub, drawing (3fr) and card (2fr); up to 1400 px
  the drawing and card side by side under a "Panels" row; up to 760 px the card is under the drawing. The
  problem column stays mounted but inert behind the card. Collapsed, the strip carries `StepRemote` (which
  presses the card row's actions and keeps no state; one function says what the next press is) and a caption
  over the drawing names the step in focus. The canvas width changes on entering, folding and leaving, so the
  scene gets `layout` and makes one refit of an untouched automatic frame; revealing and stepping move
  no camera, and a step's own views still do.
- **The card** (`src/ui/Walkthrough.tsx`): head, scrolling area (statement, question, warnings, method line,
  steps as rows, the step in focus written out, final drawing), lesson-changes row and a navigation that does not
  scroll away; the answer stands in its own band so it is never below the fold. Step Back is the exact inverse
  of one `reveal-next`. Its type follows "View → Size" through `--walkthrough-scale`, and a narrow card draws
  formulas smaller by its own width so a proof line is whole.
- **What was drawn.** `lessonCheckpoint` holds the document as it stood on entry plus the reveal, method and
  route. `src/app/lessonChanges.ts` describes the difference in words by object. `return-to-walkthrough-start`
  restores scene, task, statement and unit (not class variants, not preparation) as one ordinary undo step. On
  `exit-walkthrough` the solution and progress stay; if the drawing differs from the checkpoint the strip offers
  Remove / Keep until the next content change or entry. Nothing here is in the document, history, autosave, a
  share or an export.
- **Freshness is one flag, not two**: `solved` and `solutionStale` form three states (none; one belonging to the
  current figure; a previous one that is stale and no longer on screen). An edit that raises `solutionStale`
  clears `solved` in the same action and an opened document has both cleared; pinned by an exhaustive sweep in
  `src/app/solutionFreshness.test.ts`.
