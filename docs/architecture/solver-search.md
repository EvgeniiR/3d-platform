# Checked proofs, search and selected arguments

This is the design reference for the typed proof framework in `src/solve/`. Start with
[solver.md](solver.md) for methods, adapters and the walkthrough; [state.md](state.md) owns document
storage and [tasks.md](tasks.md#problem-variants) owns variant generation. D-091 defines a complete
mathematical method, D-100 defines competition between arguments, and D-016 defines saved intent
in the [decision record](../adr.md). The measured behaviour of the geometric method and the
direction for making it general are in [solver-direction.md](../solver-direction.md).

## Pipeline and authority

```text
Exact structured question
  → source admission and immutable construction context
  → bounded goals, theorem discovery and checked inference records
  → concrete proof with ordered producer/output references
  → independent original-rule replay and goal checks
  → complete-proof ranking and retained candidates
  → independently checked semantic explanation or scoped native certificate publication
  → localized formatting, output checks, cues and quantity restoration
```

These stages answer different questions. Source admission establishes which givens and definitions a
proof may use. Replay establishes the theorem argument. Publication establishes that this argument can
be shown through a particular presentation contract. Optimization establishes a minimum only over its
explicit proof language and objective. A checked answer does not establish search completeness; a
mathematical minimum does not establish a publishable minimum.

The authority for each boundary stays with its owner: `rules/` admits source facts and checks theorem
hypotheses, `claim/` owns evidence and replay, family adapters own goal and presentation obligations,
and `runtime/` owns command resources and the optional finite backend. Plain diagnostics, hashes,
serialized graphs and copied receipt views carry no source, replay or publication authority. A retained
worker snapshot can describe an earlier result; adopting it requires current private validation.

Coordinate/vector proofs use the same exact-source boundary with a separate displayed argument:
affine coefficients serve dimensionless demands, while metric frames derive coordinates from verified
original givens only as needed. Reused cross products retain their source points, sign and any
proportional-normal factor; an area norm is reused only for cyclic/reversed contours of the same
points. Complementary tetrahedron volumes can cancel a common determinant. Section alternatives
compare vertex fans, proved parallelograms and directed boundary sums by exact operation work,
independently of printed blocks, then combine scalar and geometric fragments in dependency order.
Point identity and orientation decide whether a triangle can read the printed plane directions or
normal; a matching numerical value is insufficient.

## Proof identity and construction contexts

A semantic fact, a checked inference template, a concrete theorem application and a plan are distinct
identities. Equal conclusions or coordinates do not make their evidence interchangeable. An application
keeps its rule revision, full binding, ordered premises and every output in the original bundle; an
evidence reference identifies the concrete producer and output slot as well as the fact. Repeated
premise roles remain separate even when they request the same fact. This preserves invisible theorem
witnesses, different ways to obtain one quantity and the dependencies of unused cooutputs.

The immutable source snapshot binds the structured givens, point definitions, semantic plane carriers,
source authority and exact quantities. Template premises apply only while the template reproduces the
current geometry. Common definition packages own authored/generated semantics, eligibility, dependencies and checked introduction roles, while original theorem declarations own discovery/output metadata; the incremental owner separates authenticated givens, an eligible definition inventory, its lazily activated domain and the selected argument, retaining checked work across compatible helper, name and research-bound changes under observed checker dependencies and cumulative work charges. A constructor catalogue admits exact definitions with separate enumeration,
auxiliary and ancestry bounds, and fixed-world compilers namespace that catalogue. Coordinates can propose
or certify geometry, but cannot supply a missing school premise,
construction or theorem (D-091). Semantic plane carriers come from definitions: native endpoints can
be recovered from two distinct authored collinear anchors, and three equal-share points on rays from
one vertex share a homothetic carrier parallel to the ray-end plane; all consumers use the same
carrier recognition in `planning/planeCarrier.ts`.

Independent replay checks the current source, original rule hypotheses, full outputs, ordered evidence,
construction ownership and goal/curriculum restrictions. Ordinary solving, checked fragments, adoption
and selected-argument reconstruction accept acyclic producer programs; explicit finite ancestor
membership additionally requires every full output bundle to be disjoint from its strict descendants'
bundles. Search normalization may exclude repeated templates along one branch;
this is a bounded discovery restriction, not a mathematical rejection of repeated cooutputs.

Immutable inference records and checked theorem fragments share the same source authority, registry and proof
context; the opt-in point arena preserves independent checked templates across compatible definition
growth, conservatively invalidating its session on original-frame or existing-definition edits. Concrete
fragment ports retain ordered producers and full cooutputs: composition authenticates
compatible construction unions, and local replacement rebuilds compatible downstream applications under
fresh replay; ordinary family adapters rebuild their goal and publication obligations for an adopted snapshot.
Available worksheet outputs remain separate from the exact ports a continuation must consume.
Mutable agenda state, construction ownership, point names and selected history remain context-owned;
metric transactions run once on private forks and adopt their constructed points and theorem requests only
on success. Completed-support interning recognizes complete ordered payloads, and materialization reuses only identical immutable
applications; saturating an interner stops retention rather than deleting alternatives. Request-local
hypothesis caches are byte-bounded and cannot turn a matching value into source authority.
Repeated publication reuses a private accepted result only for the same family frame, complete checked root and allocated-name ledger within its issuing job; cache saturation leaves fresh publication available.
Diagnostic arithmetic is audited for complete candidates or explicit replay, avoiding repeated work
while discovery is still building a proof.
Ordinary family adapters share their authenticated agenda and live, demand-tabled extraction cursor
between quick publication, Explorer and continued research in one bounded worker owner; selected semantic argument closures reconstruct through original acyclic replay,
method checks and the same bilingual publisher without requiring search enrollment or rediscovery.

`sections/qualifiedNativeSection.ts` retains two source-job-local certificates over deeply owned
immutable references: one reuses the exact raw-descriptor index, and the other reuses a checked
program's source/task/snapshot/context/proof comparison and constructor-free scan. Matching original
references eliminate those repeated traversals and key constructions while authentic getters still
check the current source and issued program on every use; certificate admission, reference checks
and retained metadata remain charged. Their lifetime stays within the issuing source job and bounded
receipt retention, and serialized selectors supply neither these certificates nor mathematical authority.

## Discovery and extraction

Source-only family adapters authenticate the question independently of proposal catalogues.
`planning/incrementalSearch.ts` retains tabled consumers, original checked rows and typed point,
plane and fact wakeups over the common definition arena. Original theorem packages own inverse
roles, ordered prerequisites and optional fact-driven proposers; one retained proposer per original
rule consumes shared checked-fact revisions, and declared dependency kinds activate relevant
producers without making their discovery hints mathematical authority. Constructor admission and
original replay remain independent checks, including for authored and generated definitions.

Angles, distances, measures, qualitative relations, sections and solid quantities adapt this owner to
their own root, method and publication obligations. Specialized exact boundary and trace algorithms
supply checked construction certificates; once a section's boundary is held, the same producer reads the
classified polygon and its direction relations and issues the area of a rectangle, parallelogram or trapezoid, or
the kind of a parallelogram, rectangle, rhombus, trapezoid or isosceles triangle, as one further checked fragment
(`sections/measureProducer.ts`; a side that crosses a face is measured by Pythagoras on demand), so the search
does not have to rediscover those theorem chains. The extraction reads such a certificate back from the producers it
names, one support per fact, before it searches the alternatives (`certified` in `claim/liveInferenceExtraction.ts`);
native section programs retain an explicitly scoped
constructor-free theorem language. Source admission, constructor inventory, table residency, concrete
support retention and cumulative work have separate limits. Widening extraction work resumes its
original synchronization, producer and product cursors without refunding prior work.

`planning/modelScreen.ts` evaluates a ground relational demand in the exact snapshot, once per snapshot and
claim, and the search neither opens a goal nor adds a row nor proposes a construction that the model
refutes; the snapshot satisfies the admitted givens, so such a claim is unprovable and dropping it grants
no authority. Producers that scan facts or sources keep per-snapshot indexes instead of rescanning per
goal. An interactive command runs under a wall-clock allowance (`claim/searchAllowance.ts`); every other
caller keeps a work-unit allowance, so tests, the probe and the grid stay deterministic.

A goal's roles (feet, translations, parallels) come from its theorems' inverse roles in one generator, figure points
before constructed ones; a request for an object that depends on no earlier construction waits in a backlog and is
released oldest first when the job queue drains or a research tranche asks (never on a work timer), so that one
pending object never starves the later roles of its goal. A rule dispatches again only for facts of the kinds it
declares reading (`deferredReads`, `theorem.reads`); an idle independent proposer lane is served after the active ones,
and each fact is paid for once per dispatch round rather than once per rule.

Structural producers are those inverse roles that read `planning/structure/` and the exact positions of the snapshot: they
offer an equilateral triangle its angle and area theorems, an isosceles apex the midpoint of its base as the foot of its
altitude, a foot the figure already has before a constructed one, the perpendicular to a divided segment's whole for its
part, the midline of two points that cut two sides in one share (and, through the midpoint of the common side, of two
triangle centres), the altitude of a triangle of known area, and a point of a dihedral angle's half-plane in place of another
(D-101). They never read the figure kind, and what they offer is an
open obligation that a rule check and replay decide; a role that is cheap to offer comes before one that waits for a new
object, so that the waiting one does not hold back the rest of its goal. A goal that states a relation between objects (an
incidence, a direction, a perpendicularity) or that a given fact already establishes opens no further derivation once it holds
a checked fact. The tool-free rival does not hold the foot of an isosceles apex in the backlog behind an earlier independent
request.

A rule that declares `backwardEarly` proposes its roles just before the broad backward scans of a goal, and only for the
shapes it names (the radius of a regular polygon of four or more sides, the fan of one of six or more): the structural measure of a
polygon is then the first one a goal tries, and the vertex fans, diagonal partitions and the proofs of a body's rectangular
faces that the textbook never measures are not opened beside it. The area of a face congruent to an earlier face of its
orbit is derived once, for the first face.

Optional techniques and fixed-domain compiler utilities propose school arguments; their graphs,
recipe identifiers and priorities grant no source or replay authority to an ordinary adapter. Explicit
finite experiments retain their declared grammar and membership checks separately from universal
acyclic replay. The affine/Gram compiler independently checks source equations and lowers them to
original school theorem applications; an algebraic demand is not itself a synthetic proof.

`claim/` extracts concrete supports from checked inference records. The support arena represents
families by demanded fact and remaining depth; productions retain the original template, selected
output and ordered child roles, while live extraction retains queried producer and ordered-product
cursors with explicit late-inference wakeups, residency bounds and open-domain waiting states. Each repeated role can choose a different concrete producer. Full
bundles, concrete wiring, constructed-point ancestry and the allowed roots survive decoding and fresh
replay. A set of rule/resource names or a semantic fact graph loses this information and cannot replace
the concrete certificate. Complete section goal-program lowering also requires its family-owned
compiler origin and single-use consumer lease, binding the original source, rules, goal policy and
finalizer; a generic completed goal graph does not grant that authority.

Extraction streams combinations and reserves products, references, nodes and retained content before
allocation. Queue estimates order exploration; they are not certified lower bounds. A compact graph
can describe many concrete proofs, and a small visit count says little about the cost of enumerating
its products. Worksheet inventory has its own bounded envelope; final proofs retain the family's
construction caps, while extraction work, structural and byte ceilings remain independent.

## Ranking and publication

Ordinary competition uses the checked mathematical-work and construction objective, with stable
semantic wiring and plan identity resolving ties. Enrolled domains use the shared teaching objective
in `claim/`: connected instances of a teaching idea, transitions between ideas, operand arithmetic,
construction burden, repeated derivations, and the presence of a general-purpose tool (law of cosines, Heron, converse of
Pythagoras, translation length, Stewart-type lengths, distance scaling) or of an auxiliary point outside the solid; the section domains keep a profile that
prices neither. Shared quantities count once; the incidence facts of one section boundary (membership, non-parallelism, direction transfer) are one idea, as the printer shows them inside the boundary and construction cards; a compound rule retains
its underlying work. The chapter context constrains admission separately from chapter preferences.
The enrollment table and objective version bind the rating, whose cache includes the plan's goal
obligations, source, proof, registry and context (D-100).

Structure comes before general-purpose tools in the search itself: the agenda (`planning/incrementalSearch.ts`) holds the
obligations of a rule that `claim/toolClasses.ts` classes as a tool until the goal's structural alternatives have stalled for a
bounded head start or nothing else is left, and a search that held a tool back and found nothing runs again in the old order.
After a first proof that applies a tool, `claim/ordinaryFamily.ts` searches the same question once more with every tool class
forbidden, within half of the work allowance, and the rival joins the competition only with a proof that the objective rates
strictly cheaper. Most competitions still hold one
candidate, because a rival exists only where a structural producer is reachable. `npm run solve:optimality` reports per task-book entry the tools that
no textbook route names.

Printed block count, macro count, application count and arithmetic-only weight are different measures.
Packing equations into one stage does not reduce the proof's teaching score. Weights express
attributable reviewed preferences; they do not establish teacher approval or universal pedagogical
optimality. Offline comparison and structural probes in `bench/` keep answer agreement, readability,
review status and held-out coverage separate.

Incomplete pricing is a pool policy. Under `control-pool`, any eligible unpriced candidate, including
one omitted from retention, sends the whole competition to the base objective. Grandfathered section
domains use `measured-first`, ranking priced proofs ahead of unpriced proofs. Final publication
rejection does not erase an eligible candidate's earlier effect on that regime. A candidate's local
score or a page of winners cannot decide the global pool policy.

Complete candidates are rated before retention limits. The common competition tail checks exact
value agreement, ranks retained candidates and finalizes them in order. Structural publication
violations reject a candidate. A formatted argument with content gaps waits behind every gap-free
rival; the best such argument is a fallback only when no gap-free one survives, with the gaps retained
in diagnostics. Consequently, exact selection under the current policy must preserve pricing-regime
and publication effects, not just the cheapest mathematical witness.

`claim/presentationFinalize.ts` is the common boundary between checked proof and finished family
output; ordinary section rendering uses one presentation selected for its snapshot, allocated names and
locale for grouping, templates and dependency-ready stage order, composing checked phases with unique application
ownership and exact boundary ports while unsupported contractions retain ordinary fragments locally.
Legacy measure and angle paragraph refinements check source-, name- and locale-aware whole-application groups before ranking and display, retaining ordinary boundaries when a join exceeds reading bounds or creates a cycle.
Ordinary typed publishers check assertions, concrete ordered operands, original declaration and
introduction closure, and qualitative justifications against the replayed proof. Mathematical rows
and notes consume those checked nodes, with the same semantic paragraphs fitting both languages
independently of discovery and price. Proposed semantics are freshly checked and actual output
regenerated: missing content remains an explicit obligation, while an altered assertion rejects
publication. Optional legacy grouping and cue hints cannot replace these checks or veto the generic
original-graph presentation; string observations alone issue no ordinary publication authority.

The native section publisher has its own checked row/stage partition and explanation profiles. It
retains private checked rendering plans, validates actual bilingual relations, equations, dependencies
and cues, and groups only the already checked proof. These profiles have explicit admitted languages;
their stricter coverage does not retroactively extend the ordinary generic audit. Reformatting one
fixed proof changes its reading order, not its mathematical certificate or search coverage.

Quantity identity belongs to the source and publication frame. Length squared has degree two, area
squared degree four, and public area degree two; units and the one positive common scale are restored
only after normalized exact quantities are checked. Supporting a quantity schema in the core does not
admit it through every UI/provider profile.

## Finite domains, resources and guarantees

Finite extraction manifests name source workspaces, goals, allowed constructors/rules, depth and
publication policy. Depth can define the proof language; an execution cap only limits how much of it
is examined. Coverage records generation, inference closure, extraction, checking, policy and
publication independently. A captured-complete archive is complete as an archive, even when its
producer stopped at a prefix. Facts, templates, concrete applications and plans have different counts.

Authenticated outer catalogues and resumable sessions in `claim/` retain one global competition over
all declared plans. Paging controls residency, not the policy pool. Catalogue admission, guards,
aggregate extraction, retained serialization and each child's original limits remain separate. Opening
more plans does not widen a child's theorem or depth language. Section proposal acquisition in
`sections/` likewise separates enumerated world/header/continuation syntax from freshly admitted
checked worlds; completed syntax is not proof coverage.

The optional local WASM backend solves a bounded finite resource problem through CNF and checked
solver/checker receipts bound to the exact query. SAT models are decoded into full concrete wiring
and rechecked by the native owner; checked UNSAT proves only the encoded decision in its declared
domain. Source acquisition, literal catalogue materialization, resource closure, native acyclic replay,
qualified demand monitoring and publication each retain their own authority and limits. The raw
native adapter admits constructor-free ground records; the named midpoint-section adapter admits its
own construction source under full-cooutput ancestor replay. A checked native program by itself
certifies neither finite-domain membership nor permission to optimize it.
Qualified section transport uses compact bridge-local symbols only as locators, with a private exact
inverse restoring original typed identities under current issuer and source checks and retaining
charges for symbol-table allocation and backmapping work.

The native resource objective is `captured-ground-rule-count-v1`, a union of used paid resources in
an admitted captured source. It is distinct from the current school teaching objective and from an
arithmetic-only comparison; fixed native face notation has zero price only under its explicitly
checked declaration policy. A raw mathematical incumbent/lower bound and a published incumbent
remain separate: a cheapest raw witness may fail native replay or formatting, and publication may
leave other candidates unexamined. A minimum in one captured world says nothing about unopened
worlds, omitted constructors or unrestricted school arguments.

Resource operations in `runtime/` own a common command deadline and cumulative allowances across
source admission, compilation, runtime, decoding, replay and publication. Retries inside that command,
new worlds and resumed acquisition do not reset spent capacity; tighter caller/per-operation ceilings
remain effective. Native restoration alone derives one shared source-work allowance from preparation and
admitted saved-history stages, retaining ordinary per-call ceilings, lower caller caps and all other
limits; the event ceiling does not guarantee that every history restores. Inclusive phase times overlap and are not an additive total. Buffer reservations and
encoded byte counts describe their stated storage boundary, not measured whole-VM memory or CPU
speed. Observations are transient and stay outside proof certificates and memoized mathematical
outcomes. Checked-archive observations bind at job creation and expose their owned archive only
after cached completion, preserving discovery and generation coverage separately.

Interpret completion records literally:

| Result | Guarantee |
|---|---|
| Exact optimum in a named finite domain | The stated objective is minimized over that complete domain; publication and tie guarantees require their separately recorded checks |
| Checked incumbent with a bound | A valid retained answer and a separately justified bound in the same stated domain/metric |
| Bounded best found | A checked answer among examined candidates; no certified gap |
| Exhausted with no admissible proof | No admissible proof in the completely examined declared domain |
| Inconclusive | A recorded limit, cancellation or incomplete stage prevents the requested conclusion |

For a nonnegative finite objective, zero can be a valid but uninformative lower bound. Scheduling
heuristics, partial teaching-component counts and independent fact-price sums do not certify stronger
bounds. Resource exhaustion proves no mathematical impossibility and justifies no logical pruning.
Neither finite optimization nor a checked selected proof establishes a global or unrestricted school
optimum. Offline tree/episode comparisons restrict their proof languages and sharing interfaces;
additive tree pricing cannot silently replace the current objective's shared work, connected teaching
ideas, pool-regime effects and final publication choices.

## Guided solution exploration

`exploration/` owns the source-bound session, generic goal/action language, backtracking and
completion; providers supply checked mathematical choices and, in the generic profile, bounded ordinary
continuation from checked fragments, with arbitrary theorem and construction input unavailable. The UI presents open obligations,
performed facts and retained compatible continuations separately. A method is offered from an actual
consumed witness, not merely because an action label or unused theorem occurs in a catalogue. A
shape probe permits an admission attempt; it is not a guarantee that a continuation exists.

Two providers keep distinct closed profiles and action vocabularies. The generic school-proof
provider serves every question the synthetic method answers with a checked school proof, including the
cube/box section questions the native provider refuses (its profile is the box-diagonal rectangle frame); the app offers
the native entry first and falls back to this one on a native refusal, never when a native saved path is restored. Its witnesses are complete proofs that the ordinary
solve retains and publishes: a scoped seam (`claim/competitionScope.ts`) reads each competition's ranked pool
and constrains its goal policies, so every published solution is the ordinary one. Admission uses an ordinary retained witness, while source-admitted point-line, point-plane and skew distance preparations may open only an unanswered value-free goal until prolonged search supplies a freshly published witness.
Semantic moves follow constructor and theorem applications with their exact ports and inline supports,
independently of printed cards (at most the move budget per witness). The retained pool is a bounded sample
of proofs, not all of them. Goals and choices are value-free claims and rule bindings; titles come from
`claim/schoolProofNames.ts`, and the card enables controls only when every goal, choice, requirement,
produced item and history entry has a title and every perform choice states whether it calculates or
establishes. A path names only the points on its board, the scene's and those built by performed steps: a
point the proof builds is announced by the claim that places it, building it is a choice of its own offered
before any goal that mentions it, and a figure whose vertices are still to be built (the section polygon with
its shape and centre) is titled by its plane alone. A choice is named by the theorem that concludes its goal
under any definition or transfer (a second one when the same step concludes with it). Choices that show the
teacher the same theorems, requirements and consequences are one choice only under declared undirected
theorem symmetries; directed, ordered and repeated roles remain distinct, and choices of one goal that would
still read alike are named by their idea or told apart by what each uses.

“Search further” opts into a source/path-owned worker that resumes ordinary competition discovery and extraction cursors in event-loop slices, keeps cumulative work diagnostics and distinct equal-quality compatible arguments, and pauses with its resident frontier when stopped, hidden or at a reported memory boundary; declared generator restrictions remain distinct from complete domain exhaustion. Adoption freshly replays and publishes transferred candidates through the ordinary family boundary, appends choices without invalidating issued handles, and never replaces the selected proof; changing the active path discards its obsolete transport and compatibility query, while ordinary
family owners retain compatible source-owned mathematical work.
The view also carries a value-free outline of the path's goal tree and, per choice, a session-stable way id and which
requirements are known; local replacement of a proved goal preflights exact ports, rechecks compatible
descendants and the ordinary final root, retains unused checked work separately and derives dependency-safe
proof order. A state and its proved replacement target have a separate bounded search purpose, while compound
choices and automatic moves record semantic goal/action intent without history indices; a proved root is
completed at once.

The native entry profile admits plain-scale cube/box vertex-plane section questions; the worker freshly admits the
original three native dimensions and source geometry. Source-bound local choices fix the intended
producer and demanded output role without freezing future premise witnesses. Performed facts keep
their concrete producer at the Known boundary; internal support facts do not silently become Known.
The final compatible continuation must actually consume the selected role and retain its full ancestry.
If acquisition stops, the UI describes retained coverage rather than claiming the alternatives complete.
Live history shares the durable-intent ceiling, while native retained-state capacity covers bounded
paths across admitted witnesses and remains spent after backtracking.

Before changing history or adopting completion, the provider revalidates the current source, locale,
prefix and private checked publication, including after callbacks. A cancelled or stale command cannot
install facts into a newer question. Native source, queries, replay and publication share one operation
for a command; an idle session has no new wall-clock expiry. An explicit later command creates its own
bounded operation.

## Saved intent and ordinary argument selection

`app/solutionProgress*` saves language-independent choices, original question membership and
proof-bound disclosure. It stores no proof, computed answer, old checkpoint drawing or live session.
Opening replays semantic Explorer intent through the current provider and validates the current
argument before restoring answer, steps or a step plane (D-016, D-024). A selected completed argument
and an independent active Explorer prefix can diverge and remain separate intents.

For native restoration, selected history is freshly replayed and completed, and its validated issued
state is reused in the same job and operation only when the complete current view's full canonical
captured intent matches the saved active intent; distinct active history is replayed from the root.
An ordinary selected walkthrough is published by the ordinary worker before joining the independent
native restore. The app adopts matching disclosure only after both required providers validate, retaining recovery intent on failure.
Selected and active school-proof histories replay through one fresh source-owned session with independent
states and shared checked witnesses, retaining version-one printed-step intent for an explicit unique current-choice bridge; a saved choice the fresh session does not offer yet
keeps the search running until it appears; when the teacher stops the search or it ends
without that choice, the stale-path recovery shows and the saved intent is kept. The
profile stores claims and rule bindings as bounded plain JSON, validated structurally only; the fresh
provider decides whether they still apply. An entry is offered from a shape probe, the session is created
when it is opened, and a search that finds nothing reads as not found by the search, never as impossible.
There is one selected display authority for answer, steps, cues and names; background availability must
not replace it with another optimizer result.

`solve/argumentSelection/` stores a distinct complete ordinary school argument as a bounded closed
language: owner and curriculum/goal identity, exact construction choices, rule revisions and bindings,
topologically ordered producer/output references, full ordered output roles and the selected root.
Computed outputs, application ids, source snapshots, rendering and costs are reconstructed. Exact
literals are stored only when they are actual binding or construction choices. Auxiliary ids are resolved
against the declared local construction closure, not assumed to be authored scene points. Each selector
is bounded to 64 KiB of UTF-8 JSON, and saved walkthrough progress must also fit the existing
64 KiB whole-record limit, including source membership and disclosure; oversized capture is refused
as a whole rather than saved as a partial history.

Capture round-trips through the same codec and fresh reconstruction. Restoration prepares the current
family, uniquely locates the same owner, checks every original theorem and complete output bundle,
independently replays full ancestry, checks goal/curriculum restrictions and publishes through the
current family formatter and quantity boundary. The mathematical source fingerprint is a mismatch
guard, never authority; request freshness uses the full selector identity including source binding,
separately from semantic argument identity. Current names and locale are chosen at publication.

Version-two ordinary selectors carry bounded structural bindings and relative definitions across the
supported school families, while the first profile keeps its strict compatibility grammar. Fresh
source-owned adapters, current original registries, independent replay and semantic publication validate
their meaning without discovery plans; independently checked native and coordinate producers retain
their original certificate languages. Selected trace measures validate their route against consumed original carriers, with
alternative availability queried separately; auxiliary aliases are display requests subordinate to
current teacher names, while malformed or ambiguous aliases reject. Structural series retains distance
and volume consumers: same-source reopening admits exact numeric choices, while cross-number transport
refuses numeric division bindings. Selected Explorer completions carry their bounded argument alongside
independent active intent; unsupported implicit capture may retain automatic generation where no choice
is pinned, while stale, invalid, capacity or inconclusive selections do not authorize that fallback.

A well-formed unavailable or stale selection remains saved while its old answer, steps and cues stay
hidden. A source edit requires explicit recheck of the same argument; successful recheck can refresh
its source binding. A changed printed-stage fingerprint keeps the selection and resets disclosure.
Retry, an explicit Automatic choice, or a deliberate method/route change resolves recovery; Automatic
clears the selected walkthrough without erasing an independent Explorer prefix. Reconstruction never
falls back to another ordinary optimizer winner. Malformed or unbounded argument-bearing progress
uses unreadable-document recovery rather than silently deleting the selection and autosaving over it.

The core series contract freezes one freshly reconstructed original argument for a bounded command,
reconstructs that complete argument on each candidate's exact data and compares the freshly printed
arithmetic through the existing printed-value comparison grammar, retaining skipped-comparison
counts in diagnostics. Automatic generation rejects harder arithmetic or unsupported transport rather than
substituting another winning proof. Teacher-authored numbers retain the existing difficulty warnings
and deliberate override, while still requiring a correct freshly checked chosen argument. Other
advertised methods retain their ordinary independent checks. A selected witness establishes that
publication, independently of whether ordinary bounded search would rediscover it.

`tasks/classVariants.ts` owns generation, revalidation and arithmetic comparison, while the variant
worker reuses each fresh primary publication for its card answer instead of optimizing it again.
`app/classVariantsTypes.ts` and its codec store one versioned original series selector and, per row, only
the source binding of its candidate selector; Fill and Replace retain that original policy after reload. Legacy sets
without the profile use automatic checking, including unpinned task families and unsupported ordinary
method/source profiles outside reconstruction; regeneration adopts preservation where supported. The existing 40-row bound,
selector limits and whole-progress limit apply, and full-payload preflight follows the existing
1 MiB cloud limit and local/exportable recovery policy.
Opening a preserved row freshly checks its exact current selector before creating a new document with
hidden selected progress through the existing replacement transaction. Automatic/legacy rows use
fresh ordinary validation and create independent ordinary work without inherited selected progress.
The destination reconstructs a retained intent again on open; returned diagnostics never become saved
proof authority. The consumer flow is in
[tasks.md](tasks.md#problem-variants).
