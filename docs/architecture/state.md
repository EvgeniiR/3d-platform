# State, persistence and cloud sync

The document and workspace state, the reducer, validation and migration, local storage, the cloud exchange, hosted page updates and crash recovery. Code: `src/app/store/`, `src/app/document.ts`, `persist.ts`, `repository*.ts`, `cloud.ts`, `src/cloud/`. The module map, data flow and shared invariants are in [the architecture](../architecture.md).

## State and persistence

`DocumentState` (`src/app/document.ts`, version and migration chain in `src/app/persist.ts`) separates lesson content, preparation and validated solution progress; `documentPayload.ts` owns compact wire encoding while reads return normalized state.

- **Lesson content**: UUID, monotonic content revision, the mathematical scene, structured task fields,
  statement mode, length scale, provenance, the manually-edited-figure marker and the set of problem
  variants (lesson layer, but not part of the task, so a publication leaves it out). A task field holds
  point ids (a body id in a target field); only a plane field that accepts it
  (`SlotSpec.planeDefinitions`) may hold `{ refs, form }` (D-097).
- **Preparation** (`PresentationState`, held whole in `AppState.presentation` and set by one `set-presentation`
  action): the selected drawing, side-by-side choice, projection base,
  scene switches, measurement labels, drawing size (`labelScale`), perspective vs parallel projection and the
  way steps open (`stepReveal`); the chosen explanation method (`solutionMethod`) is prepared alongside. It is saved and
  bumps the revision (otherwise autosave would not notice), but it is not an edit: no history snapshot, no
  invalidation of the mathematical question (`PREPARATION_ACTIONS`), and it does not turn a fresh board
  into work (`pristineRevision`).

Saved progress holds bounded language-independent whole-proof intent, original question membership and
proof-bound disclosure, never a computed proof or live session handle; reopening reconstructs the argument
against current givens before restoring matching reveal. Migration discards retired research histories,
retaining only an existing complete selected argument; otherwise results reopen hidden.
Progress advances the document revision for ordinary local/cloud/file/share saving without mathematical Undo; catalog publication starts
neutral. Camera, flights, hover, selection, tools, gestures, incidental windows, live-answer mode and the old
lesson checkpoint remain workspace state (D-016); a restored walkthrough uses the current drawing as its
new return baseline. `expected` exists only in a problem-book
fixture as a test oracle and is never copied into state, storage, exports or shares (D-012, D-091).

**The reducer.** `src/app/store.ts` is the import path of `reducer`, `Action`, `AppState` and the document and
history projections; the work is in `src/app/store/`. Each area owns a module with its action union and a
`Handlers` table keyed by action type, so an action without a handler does not compile: `figure` (template,
points, dragging), `objects` (segments, circles, bodies, polyhedra, styling, hiding), `tools` (the tool, snapping,
picking), `sections`, `sketch` (touches only `scene.sketch` and the pending sketch picks), `task`, `walkthrough`,
`presentation` and `document`. `actions.ts` joins the unions and `base.ts` the tables. Around them `reducer.ts`
applies the transaction rules (`transactions.ts`), the history (`undo.ts`; edit keys live in `history.ts`) and the
invariants that must hold after every action (`invariants.ts`). The handlers trust the types of their own actions
and refuse only what is stale (an id no longer in the scene) or not finite; what a point definition or a statement
node must look like is asked of the document parser (`isWellFormed*` in `persist.ts`), and the closed lists of
codes are declared once in `model/types.ts`.

**The teacher's solution** (`Scene.teacherSolution`, `src/model/teacherSolution.ts`, D-104) is document content like the sketch: edited by `teacher-*` actions (`store/teacherSolution.ts`, typing folds into one undo step by its `gesture`), parsed with bounds as document errors (`app/teacherSolutionParser.ts`), kept by a rebuild of the figure and dropped by "New problem", and outside `questionScene`, so no edit of it stales a solution. A reference to a vanished object is ignored where it is drawn and never blocks a deletion.

**Question identity.** `src/app/questionScene.ts` is the whitelist projection of the scene that decides
reducer freshness and proof caching (point names/roles/definitions, template provenance, exact object
definitions; not titles, styling, visibility, sketch ink). `questionShape` is the same key with every
value left out; an edit that changes the key but keeps the shape and task data is a change of values,
which is what "Update answer as you edit" (D-024) follows. `src/app/taskComputation.ts` binds worker results
to the exact current task: ordinary gestures defer computation, following the answer retains only the latest pending
edit, and mismatched proofs stay hidden while reveal progress waits. Scene-view types live in
`src/scene/view.ts` so persistence tests need no Three.js.

**Interaction transactions are not document states.** An unfinished two-click construction and an active
drag are projected back to their settled origin before the document is produced and before the draft-history record, so autosave cannot capture a line-owned orphan point or an uncommitted drag. Unrelated actions
first settle the construction; presentation-only notices do not. Statement-reference insertion is the
deliberate exception: it commits the statement edit against the settled document and resumes the
transient scene on a new private origin, so cancelling the line keeps the reference and completing it
makes the line the next Undo step.

**Language independence.** The document holds codes (`template.id`, `scale.unit`), never labels. An
automatic scene name is not stored (`scene.title` is empty until a person enters one; display titles are
derived), and import and cloud recovery preserve the empty title. A generated statement is stored as
`{ mode: "generated", generator }` and compiled in the selected language on open; typed statement nodes
are saved verbatim only after a person edits them, and history never restores an interface language.
Expressions go through one canonical form at the document boundary: the field
keeps what was typed, the file gets the canonical text.

**Identifiers.** A point id is readable and derived from its birth name (`A`, `B1`) so a document can be
written by hand; it never changes on renaming. A segment id derives from its endpoints. Because ids are
names, equal ids across different figures are not equal objects: a template rebuild reports whether identity was kept, and task fields and live statement references survive a rebuild only then; authored prose remains verbatim, and removed references are counted in the confirmation and undo notice.
`src/model/templateNativeSlots.ts` maps template-owned points and bodies to their stable birth ids for
presentation, provenance checks and rebuilds; array position can never turn an auxiliary construction into
a missing native vertex, legacy ids are recognized only on a unique exact position and role match, and
native ids stay reserved after deletion while the template is kept. Rebuilding a polyhedral template
restores its native vertices, removes added vertices and their dependants and keeps independent auxiliary
constructions; the removal record supplies both the confirmation and the undo notice.

**Storage.** `SceneRepository` (`src/app/repository.ts`) is the asynchronous boundary, bound to a `device`
or `account:<uid>` namespace. It has two adapters, `indexedDbRepository.ts` (the browser) and
`memoryRepository.ts` (practice mode and tests), and every rule that decides what is kept, ordered or
queued (recovery shelf, unreadable list, outbox coalescing, unique titles, durability) is a pure function in
`repositoryPolicy.ts` that both call; the repository tests run over both adapters, the IndexedDB one on
`fake-indexeddb`. Per namespace a draft, named scenes, five recovery slots, drafts put aside as
unreadable, an outbox and confirmed revisions live separately. The five recovery slots hold five different
works (one slot per document, latest shelved state wins, an older snapshot is ignored; the shelf lists the newest
state first), otherwise moving
between two scenes would fill the shelf with copies and evict work that has nowhere else to live.
Autosaving the draft never changes a named scene. `useDocumentSession` is the one hook that runs all of this for the
workspace (hydration, the library lists, autosave, replacing and saving work, incoming scene and publication links); a
link's address is consumed in the commit that shows its copy, so following the same link again is a real navigation.

- Autosave tracks the open document and its revision, bounds the delay during continuous edits and
  checks the draft it last saw in the transaction that writes the document and its local undo history.
  Divergent work from another tab goes to recovery.
- A named save is acknowledged by `apply-saved`, which ignores a different source document, adopts only
  identity, revision, provenance, library association and title, and leaves live geometry, expressions,
  solution state, tools and gestures intact; if the base revision moved on, the revision becomes one more
  than both (D-032). Completion callbacks re-check the live workspace identity before touching metadata,
  scheduling or dialogs, and close only the dialog that owns the request.
- Scene names are unique after whitespace normalization and locale-independent case folding (the key is
  stored); check and confirmed overwrite run in one transaction. `titleKey`, `syncedRevision` and an
  outbox error live in IndexedDB, not in the document JSON. The durability of one recorded revision (device / queued / synced / failed) is the sole source for the top-level status and the task badge.

**Validation and migration.** `parseDocument` reports every finding with its path (D-075): duplicate ids,
dangling definition references, foreign task fields, degenerate faces, unknown task kinds and unparseable
expressions reject the document. `src/app/sketchParser.ts` owns independent sketch decoding and
recovery, clearing malformed illustration with a warning. Preparation is repaired field by field and
malformed optional ordinary progress is cleared with a warning;
malformed whole-proof selection or variant data uses unreadable-document recovery, while a statement
reference to a vanished point remains a remark because the platform creates that state itself (D-012).
Some input fields are optional (ids, revision, provenance, template vertices); the application
always writes them. A statement may be a string with placeholders (`{figure}`, `{param:a}`, `{field:l1}`),
with one compiler for hand-written and book problems (`statementSource.ts`). Migration is an explicit
forward chain (D-076): every new persisted field or task kind gets a version, even when the step rewrites
nothing, so an older client refuses a newer lesson instead of erasing fields on save. A feature older than a version just
has none of its objects. Compact trace-section argument choices carry their own wire version and keep the shared solution progress budget.
The read boundary of storage always returns the parsed document,
never the stored bytes; a record with no migration step is marked `incompatible`, stays listed and
exportable.

**Rescue of unreadable work.** A draft is a single row and the clean document that opens in its place is
autosaved over it within a moment, so reading the draft is the rescue point: in the same transaction it copies a
record the parser refused to its own key (`unreadable:<documentId>`). Putting it in the read covers cloud
hydration too; a storage too full to copy fails the read, which stops autosave, so the old
row survives. At most five are kept, keyed by document, leaving only by the teacher's own delete. They show
as a notice with export on the load that found them and under "My problems → Files needing recovery", offering export and delete
only; D-076 makes this permanent (a build rolled back, or the school machine after working at home).

## Local and cloud storage

For a signed-in user the account owns the library and IndexedDB is its durable offline cache; without
sign-in the `device` namespace is the owner. The rule is disk first (D-022): saving a draft and saving or
deleting a named scene put an operation in the `outbox` in the same transaction as the scene, and
`CloudSync` (`src/app/cloud.ts`) sends it, retrying as needed. Signing in, reconnecting, saving, opening the
library or requesting sync starts an exchange. An occasion during a running sync collapses into one
more pass, and after a network error a retry waits for a new occasion. With `navigator.onLine === false`
sync does not start. A pending deletion is a local tombstone, so an old remote snapshot does not resurrect
the scene.

- The account draft is a separate cloud document, not a named scene. Order is pull, then push (the reverse
  would let a local edit overwrite one not yet seen). The server decides divergence: a write presents
  `If-Match: <seq>` and a mismatch is `409` with the current state (revision numbers alone cannot, since two
  sides from one ancestor reach the same number; `seq` advances only on write). The client-side
  both-moved branch only saves an upload the server would reject. Either way both versions are kept
  (D-078) and the cloud one arrives as a separate scene with a free name. Intermediate draft autosaves in
  the outbox collapse to the latest. The initial pull before the document opens may replace a clean cache;
  a background pull in an open session never changes the document behind the UI: a changed remote branch
  goes to recovery.
- Pull is incremental (`GET /api/scenes?since=<seq>`), deletions arrive as tombstones, and the cursor is
  saved only after the whole response was applied. The scene listing returns a completeness flag: absence is a
  deletion only in a complete response. There is no cache between client and server, so no hidden second
  queue can form.
- Name uniqueness is a local invariant restored on pull, not a cloud lock.
- Auth hydration completes before the namespace is chosen and the document loaded. Switching users
  recreates the session in the new namespace; the previous user's cache, recovery and unconfirmed outbox
  stay but are neither visible nor sent under another account. `app/sessionHandoff.ts` serializes the
  departing session's last write with autosave and document replacement and triggers no exchange; provider
  navigation awaits it. If storage fails, the previous namespace's work is retained in memory and session
  storage, and a retained backup never replaces a newer durable revision. Device drafts and scenes are not
  carried into an account automatically: "Add to account" makes a named copy with a new `documentId`.
- `CloudBackend` is a narrow interface (scenes, account draft, publications); the HTTP implementation is
  `src/cloud/httpBackend.ts`. All sync logic stays in `CloudSync` and is tested without a network. The server
  re-checks the envelope and parses the payload with the same `parseDocument`; PostgreSQL enforces only
  storage invariants. Limits come from `src/app/cloudLimits.ts`; a document beyond them remains local and
  exportable. Server design: [backend.md](../backend.md); requests: [backend-api.md](../backend-api.md).

**Save status** is built only from the durable state of the open `documentId+revision` (wording in `src/app/saveState.ts`), so another task's queue cannot pass itself off
as the current one saved. The primary label distinguishes a new draft, edits beyond the named revision and
an explicitly saved revision; device/cloud location is secondary. Retry is offered only for an operation
still in the outbox. The first save names the lesson. Later saves update it while the board keeps
the last explicitly saved title and create an independent copy when the teacher changes the title.

## Hosted page updates

Vite embeds a build ID in the page and in `version.json`; `src/app/siteVersion.ts` polls the manifest
uncached on start, every five minutes while visible and on focus/reconnect (throttled), ignoring
malformed responses and outages. The navigation-only service worker never caches it, development pages do
not poll. `SiteUpdateNotice` offers an explicit reload or postponement and never
reloads automatically; `App` enables reload only while the draft holds exactly the current work.

## When a render fails

One error boundary (`CrashBoundary`, `src/ui/CrashScreen.tsx`) wraps the page router, so the board and
the analytics page fall onto a crash screen instead of a blank page. It catches render and commit
failures only, imports no store and no shared controls, and every action on it catches its own failure.

- The screen says only what it can prove. The ordinary workspace reports the last shown work to
  `app/lastGoodWork.ts` after every commit (a lazy export builder plus the `workStored` flag); the
  practice workspace never reports. Work not yet caught up by the draft makes "Download work as a file"
  the first action; with no report the screen offers no file and says earlier stored work is unchanged.
- A state whose render throws never becomes the draft: a failed render does not commit, and unmount
  cancels the pending autosave. Replacing the draft is the exception, storing an incoming document before its
  first render, so an undrawable document is already the draft, and the displaced work is in "My problems → Recent replacements".
- `app/crashRecovery.ts` keeps two notes in `sessionStorage`; a failure within two minutes of the
  reload after a crash is "repeated" and makes "Start with a clean board" the first action. The clean
  start is a one-shot flag taken by the ordinary workspace, drops the address hash so a link cannot put the
  document back, and moves a meaningful draft into "My problems → Recent replacements" instead of applying it.
