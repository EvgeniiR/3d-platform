# Tasks: links, statements, the task book and variants

How a lesson travels (links), how a task statement is stored and compiled, the library window and the built-in and community task book, favourites and metrics, and problem variants. Code: `src/tasks/`, `src/app/share.ts`, `catalog.ts`, `favorites.ts`, `src/ui/TasksModal.tsx`, `src/ui/classVariants/`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## Scene link and the task statement

### Links

Both link forms give the recipient an independent copy: the author's later edits do not travel and the
recipient breaks nothing of the author's. `#i=<shareId>` is a snapshot published to the cloud; the id is
random and never the `documentId`, because the snapshot is readable by everyone with the link while the
working document's own address must not be exposed. `#s=<base64>` carries the whole scene in the address,
needs no cloud, and does not guarantee the address opens standalone. The type is chosen before creation:
online is the default only when publication and network are both available; an embedded address over the length limit is not shown or copied, and an online snapshot or a file export is offered instead.
Neither form carries the solution or its reveal state.

Every online share is an immutable, irrevocable snapshot (D-026): publishing always creates a new random
`shareId`, the schema forbids update and delete, deleting an account clears the owner without revoking a
handed-out link, and only the owner can list `shareId/title/createdAt`. The listing title is a
publication-time label; opening derives automatic names in the recipient's language and keeps authored
names verbatim.

Opening `#s` and `#i` runs one state machine (`src/app/share.ts`): embedded gives a snapshot at once, online
passes `loading`, no cloud client, offline/temporary error, missing, invalid, `ready`. Before `ready` the
current document does not change. A snapshot that was ready but could not be written locally is held in an
`apply-error` and re-applied without a new fetch. After acceptance or an explicit "Keep current work" the
hash is consumed with `history.replaceState`; an error leaves it for a retry.

**Clean versus work.** Whether the board holds work is decided by the document itself and `AppState.pristineRevision`, not by whether an autosave exists. Any provenance other than `source: new` is
work. A fresh document is clean at revision 1 and stays clean while only preparation changes; any content
revision, undo/redo or drag makes it work for good. The marker is workspace memory, never in a document,
file or link; across reloads only the draft-history companion vouches for it, and only for the exact
revision it was written with. The same answer decides every replacement question, the Save accent, whether
the Library opens on the task book, the welcome and practice completion. On a clean start an incoming copy
with a new UUID is written straight to the draft with no recovery entry; meaningful work moves to recovery
once a link is accepted. One dialog with three occasions (`ReplaceDocumentModal`: open a saved problem,
accept a shared link, "New problem") shares the mechanics (one function puts the current work into the
draft and "Recent replacements", which is what makes it undoable); only the shared link is undismissable.

### The statement

The statement has two modes. `plain` stores independent author text. `scene` stores text nodes and typed
references (figure, round solid, point id, pair of line endpoints, validated face, parameter, task field). A
new task gets a scene template at once; wording editing is explicit, while its reference and task-field
controls remain usable in reading mode. A reference's
label is rebuilt from the current model every time, so renaming or resizing needs no rewrite; a deleted
reference stays a visible error but does not block computation (D-012). A size reference is true only while
the figure follows its template: once a vertex is moved off it, the reference resolves as unavailable
instead of leaving a number beside a disagreeing figure, and "Restore the template" brings it back.
Generated statements name the figure and group compatible givens in dependency order through live references.
Authored coordinates remain coordinate givens, and grammatical roles for references survive linked edits.
Teachers can supply the common givens as authored text.
Optional ordered subquestions retain their text and live proof operands independently of the common givens, and one marked part names the question the walkthrough answers.
Typed authored text is verbatim; legacy prose without a generator identity stays verbatim even if its edited flag
is false. Solvers read the kind, task fields and requested measure scope (a lateral surface or a quotient by π) from structured data
(D-012). Every canonical question field remains available through explicit editing below the statement, independently of which fields its prose names. Hover, focus and "insert by picking" are UI state outside `DocumentState`; a reference pick is
handled by every drawing with the same priority (point, line, round solid, face) and does not change the
standing tool, and the transient auto-created end of an unfinished line is never offered as a reference.
`src/app/statementFocus.ts` classifies a reference once for cues and net focus; naming order never defines
a body surface, plane fields prefer an existing visible section, and a hidden section is not revealed by
focus. Converting to plain text is one undo step.

A reference to a task field is the field itself, not a copy: clicking it arms the field and the value goes
in through the same actions as a click on the drawing (`src/app/slotFill.ts`), and
`replace-statement-reference` never applies to it, so the text cannot name one object while another is
solved for. Volume ratios retain ordered body fields: an explicit numerator and a visible main-figure
default denominator. The remove button follows the field's value, not its label. Canonical fields remain available in both statement modes, and an omitted field has a visible repair action. While a step is on screen a field token carries the accent of its object in the
drawing (one colour per field, none for a field drawn in several colours; pinned to the
solvers by `statementAccent.test.ts`; colours are the `--cue-*` tokens).

Round-body statements name the selected body through its task-field token exactly once. The body overview shows
the template's authored height only after matching the native axis references to that template, and explicit
coordinates are copied from point definitions, not from resolved values (`roundBodyGivens.ts`). An untouched
generated statement checks its stated givens, including a verified relation to the stated figure, before
requesting any necessary dimensions (D-012). `model/roundSectionPremises.ts` certifies level and latitude premises for both the generated
condition and `solve/roundSectionProof.ts`, and certifies the surface membership of the named rim or sphere
points that determine an axial or central section for the condition.

**A line is named by the object, never by the click that reached it.** The hit test answers edge A,B
through one face and B,A through the other, so a pair of ends is ordered by the face
traversal that already names faces and `pick-segment` stores them in that order. Points chosen one at a
time are a list and keep their order; a field is never reordered at display time. Every surface that
writes a line down asks one vocabulary, `src/app/segmentNames.ts`: the noun follows the object (plain
construction "segment", continued "line", with an arrow "vector"; Russian forms are data in `LineNoun`),
and the letters follow the noun (undirected words take the undirected name, a vector's letters come from
its arrow so "Reverse vector" renames it). The line-name and definition-sentence rules live in `src/model/sceneNames.ts` and `src/model/sceneWording.ts` because the model may not reach up a layer, and a second copy beside them is what once
produced two names. A task-field line is always the undirected "line"; the document keeps the ends as drawn.
A definition sentence keeps the undirected carrier name, and a named division point states the ordered
ratio of the two parts explicitly ("on segment AC, CQ : QA = 1 : 2"). A foot is "onto line AC", not an edge.
`definitionNames.test.ts` reads every kind of
definition back letter by letter; `segmentNames.test.ts` compares all surfaces together.

History covers the scene, task kind, fields, statement and scale (typing is grouped, a mode conversion or
kind change is one step). The bounded `DraftHistory` companion keeps at most 30 past and 30 future
snapshots in a separate scoped IndexedDB store keyed to the draft's document id and revision, validated by
the document parser on hydration, and is in no envelope, recovery, archive, share or cloud operation.

## Public task book and discussion

Catalog publication (`#p=<publicationId>`) is separate from immutable sharing (D-090, D-023). The
`CatalogBackend` interface in `src/app/catalog.ts` covers profiles, catalog metadata, listing lifecycle,
accepted-opening statistics, votes and comments; `HttpCatalogBackend` (`src/cloud/httpCatalog.ts`) has no
outbox, the browser test build uses `MemoryCatalogBackend`, and a build without the cloud makes no catalog calls.
Catalog content is a validated immutable snapshot deduplicated in `share_payloads`; only explicitly listed
rows enter anonymous discovery, withdrawing changes the listing state (the address stays readable with a
notice, the author can relist), and author labels join the current public profile with no email or private
ids. An incoming `#p` is an epoch-guarded preview; an independent copy is made only on explicit opening
through the ordinary replacement boundary, a successful apply shows an attribution notice for that session
only and sends a best-effort view event (counts are openings, not people; metrics never block opening).

A discussion target is a checked built-in task id or a catalog publication id. Readers see ratings and
paginated comments; a signed-in user with a public name keeps one vote (-1/+1, replace, remove) and writes
comments with client-generated retry-stable ids. Profile, vote and comment writes are online-only and edit
no lesson.

**Anonymous metrics** (D-095, D-096): `src/app/telemetry.ts` sends credential-free, best-effort events from hosted workflows to the [shared analytics API](../backend.md#anonymous-service-metrics), with fixed event codes in `src/analytics/contract.ts`. Visits and edits are sampled once per open page per UTC day, while lesson actions count each completed transition, including document replacements after confirmation.

**Favourites** are one teacher's private mark on a taskbook address, the same `TaskbookTarget` that carries
votes and comments. They are not document state (not in `DocumentState`, history, snapshots or shares) and
join no public count. `src/app/favorites.ts` is the model (marked set, owed changes, ordering) and a hook binds it to the device or the account scope, turning the account exchange on only when the
library opens; marks made before signing in are never adopted silently (D-077) but offered once per browser
and account. The list fixes its order when built (a newly marked card changes its star at once, its place at
the next opening). Marks obey search and filters. Unsent changes are kept per address as the last action, a
reply never overwrites a change made in flight, a refusal the account would repeat drops that one change, and
a mark without an account queues nothing. A mark on an unknown exercise is skipped, never deleted. Every
built-in task has a `collection` code (`src/tasks/catalogMetadata.ts`, D-021); built-in exercises are
grouped in the browser, published tasks are paged by the server, with the marked group drawn above and the
ordinary pages dropping what it shows.

## The library window and built-in tasks

**Library window** (`src/ui/TasksModal.tsx`): task book, saved problems, publications, and [presentations](presentations.md). My problems
separates saved problems, recent replacements, unreadable files and device originals; recovery opens an independent document with
`source: recovery`, never marking it a named problem. The library reads one scoped snapshot at a time
(only the current namespace's key range), refreshes are guarded by an epoch, and collections page by a
sentinel (local collections from memory, server collections by cursor, re-armed only after the request
finishes). Built-in and community sources are two states of one control; a preview or discussion leaves
the board untouched, only the explicit open action goes through replacement and recovery, and expected
fixture answers never enter previews. Public exercise pages enter this preview through a validated `#problem=<id>` after draft hydration. Search and filters are transient `TasksViewState`; results fill the Library until selection opens a preview beside them at wide widths or with a state-preserving return to results.

A built-in task (`src/tasks/library.ts`) defines extra points with any point definition of the model by names that the loader turns into ids (circle-based definitions excepted: the task book authors no
circles). A face-based centre must name exactly the vertices of one hull face and is recognised as the
editor does, so a stated definition that disagrees is refused. An entry may give a polyhedron by vertex
coordinates beside the empty template, and then no premises by definition apply (D-030).

## Problem variants

`src/tasks/classVariants.ts` rebuilds the figure, statement and answers from other values of the
figure's stated quantities, retaining dependent constructions through the template rebuild.
New series for admitted ordinary programs preserve the original's complete selected argument under
the [checked reconstruction contract](solver-search.md#saved-complete-arguments);
other task families and unsupported ordinary method/source profiles retain automatic search when no
argument is pinned.
The deterministic search runs through a locale-bound worker, with cancellation, progress and fully
validated checkpoints; generation, stored-set checks, teacher warnings and card answers share one
immutable original context per command and write no document state themselves.
Variants and their eligibility use the walkthrough's authoritative question-membership projection,
retaining current names and excluding unrelated lesson additions.

- **Eligibility** refuses with a stable code when the numbers do not belong to the figure: a
  non-template figure, plain-text or unavailable statement references, independent numeric
  constructions, no stated length, an answer independent of the lengths, or an argument outside
  the admitted preservation language when that argument is explicitly pinned.
- **Equally hard generated candidates** retain the original's length profile (derived lengths for
  volume givens, otherwise length order, ratio bounds and whole-number structure), answer-complexity
  bounds and freshly printed arithmetic difficulty; preserved series publish the original's complete
  argument while other advertised methods and automatic sets retain ordinary independent solves.
  Teacher-authored numbers keep the existing difficulty warnings and deliberate override, with a
  correct freshly checked chosen argument still required; an unsupported reconstruction never
  substitutes another optimizer winner.
  Sets prefer the original answer form and fill remaining places with other eligible forms; fewer
  accepted candidates are reported explicitly; printing needs two cards, with repetition chosen explicitly.
- **The stored set** (`classVariantsSet.ts`, `app/classVariantsTypes.ts`) holds numeric givens,
  print settings and, for preserved series, the original selector once plus the source binding of each
  row's selector (a row repeating the whole selector would multiply a proof by the number of rows),
  never answers, generated words or proofs.
  Writing it on print or edit is an ordinary document edit, carried by local/cloud/file/share saving
  and omitted from catalogue publication.
  Its basis and every row are freshly validated before printing; the original selector also governs
  Fill and Replace across dialog edits and reload, while a stale set offers regeneration.
  Sets without a preservation profile retain automatic validation and printing; explicit regeneration
  adopts preservation for admitted programs, and malformed argument-bearing sets use document
  recovery rather than silent loss of their selected argument.
- **Open variant** freshly validates the row in the worker and sends a new document through the existing
  document replacement/recovery transaction (`app/classVariantDocument.ts`): preserved rows carry a
  hidden checked chosen walkthrough, while automatic/legacy rows start with ordinary choice.
  The new document inherits neither the parent set nor its lesson checkpoint or unrelated solution intent.
- Printing (`ClassVariantSheets` in `.print-root`, a portal that exists only with a printable set) shares complete A4 pages with the dialog’s printing stage, uses black on white in either theme, and includes exact answers with optional marked approximations only when the teacher selects an answer key.
- The dialog (`ClassVariantsModal.tsx`) first compares numeric givens with deliberate statement and answer disclosure, then configures printing without discarding the collection; hooks in `src/ui/classVariants/` own commands
  over one pure reducer (`dialogState.ts`), and late replies must match the current task, locale,
  preservation policy and complete selector identity before they can update a row or open work.
