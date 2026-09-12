# Tasks workspace redesign

Status: implemented after iterative planning and implementation review; see [planning review](tasks-redesign-review.md) and [implementation review](tasks-redesign-implementation-review.md). The confirmed separate sharing/publication, live public profile, reversible catalog withdrawal, and social features are reflected in the architecture and accepted decisions. Focused development walkthrough evidence is retained in `walkthrough/2026-09-10-tasks-redesign/teacher/report.md`; independent cloud screenshots are in the sibling `reviewer/` directory. This development check adapts geometry-heavy journeys 2–4 and does not claim a complete release walkthrough.

## Intended result and evidence

A teacher should be able to resume the right lesson, recover replaced work, browse curated and teacher-published exercises, inspect an exercise before opening it, publish their own scene to the task book, and see who created a public scene and how often it was opened.

Read before proposing changes: `docs/architecture.md`, `docs/decisions.md`, `docs/backend.md`, `docs/backend-api.md`, and `docs/testing/teacher-walkthrough.md`. Current implementation inspected: `ScenesModal` and `ShareModal` in `src/ui/Modals.tsx`; `PublishedSharesPanel` in `src/ui/Account.tsx`; library refresh/replacement/publication handlers in `src/app/App.tsx`; document/share types; task-book definitions; HTTP and memory backends; server share routes/store/session/schema. Existing `e2e/documents.spec.ts`, `e2e/cloud.spec.ts`, and modal tests define useful preserved behavior.

Observed problems:

- Own work is one long scroll mixing draft, named scenes, collapsed recovery, and device copies.
- Search sees only the first 50 loaded saved scenes and can incorrectly suggest an older lesson does not exist.
- No-results and empty collection are conflated; task-book filtering and preview are absent.
- Public sharing exists only as immutable link snapshots with an owner list in Account. This is not publication into a public task book.
- Public scenes have no author/profile metadata or views.
- Card actions compete for attention; task-book cards immediately initiate opening; task tabs lack complete keyboard behavior.

Preserve local-first durability, account/device isolation, independent copies, explicit replacement, recoverability, unique-title handling, readable incompatible records, existing immutable links, and hidden solution/answer state.

## Product decisions and lifecycle

**Confirmed: separate actions.** `Поделиться сценой` retains existing `#i=` immutable link snapshots and `#s=` embedded documents. `Опубликовать в задачник` explicitly creates a public catalog publication. Old links never join the catalog, whether through migration, search, or a background write. Public catalog publication does not silently create a second share record.

**Confirmed: one public profile name.** A profile has a chosen public display name; current name is shown for all catalog publications. Changing it updates all public bylines without mutating scene content. Email, provider identity, and internal uid remain private. D-064 is amended to permit the public name. Empty legacy profiles are allowed; first publication asks the author to choose a name. Do not infer one from email. Public display names are not proof of verified real-world identity. Do not auto-attribute legacy link-only shares.

**Confirmed: reversible soft-delete.** `Убрать из задачника` removes the entry from public discovery; its known `#p=` address stays readable with a `Снята с публикации` notice. Its owner can find it in My publications and restore it. Existing independent copies and `#i=` shares remain unaffected. This is soft-delete of discovery, not revocation of a public snapshot.

**Routine: new public publication entity.** Catalog snapshots use separate `catalog_publications` records and `#p=<publicationId>` addresses. They may reuse content-addressed `share_payloads` storage, but are not owned/listed through `shares`. The chosen withdrawal lifecycle belongs to the catalog table. Publishing changes creates a new frozen scene publication; there is no silent live editing of a recipient's scene. If the user later wants editing published content in place, that is a new product decision.

Account deletion has a defined fallback: public byline becomes `Автор не указан`, with no name/email backfill. Account deletion keeps a known publication address readable, removes it from discovery, and leaves no account able to relist it. Existing share links continue to outlive account deletion by D-026.

## Information architecture and visual design

Keep the topbar entry `Задачи`. Use one large responsive dialog with three main tabs: `Мои задачи`, `Задачник`, `Мои публикации`. An optional concise subtitle states their purpose. Account links into My publications instead of hosting a duplicate catalog browser. Existing issued share links remain separately labeled `Ссылки на сцены`; they must not appear to be public task-book publications.

Initial destination: meaningful current draft, saved work, recovery, or device work opens My tasks; otherwise Task book. Use `isMeaningfulDocument` to include an edited unsaved draft, which the current default misses. Explicit entry from Account opens My publications. Preserve destination/query/filter/order/selected preview while save/delete/share confirmation temporarily replaces the dialog. Clear account-scoped transient state on account switch. Workspace state never enters document JSON.

Use a two-pane list and detail composition when width permits: browse compact cards on the left and inspect selected task on the right. On narrow layouts, details replace the list inside the same dialog with an explicit `Назад к списку`. Selection itself never changes the board. Each detail provides title, full statement, mathematical type/body, source, public author/date/views where relevant, and one `Открыть задачу`/`Открыть копию` primary action. Do not reveal built-in expected answers. Native code/vector illustration is optional only if grounded in actual scene data; a plausible generated thumbnail is not mathematical evidence.

Keep titles readable, use bounded excerpts in cards, and avoid forcing equal-height giant tiles. A saved scene without a problem statement or task remains valid: show its actual scene type without inventing an exercise. Incompatible records show an honest export-only fallback. Unknown metadata does not become a fabricated label.

All primary controls are at least 40 CSS px, preferably 44–48 px. Visible text identifies important actions. No hover-only affordance, tiny icon action, or title-click requirement. Complete tabs use roving tabindex, arrows/Home/End, selected state, linked panels and labels. One dialog owns focus; subordinate modal completion returns focus to the initiating control or section. At narrow widths all navigation, actions, and detail return controls remain reachable without horizontal page overflow.

## My tasks

`Сейчас на доске` is a compact current-work card with actual title, revision-specific durability label, `Продолжить работу`, and save action. A named lesson with newer draft changes stays distinguishable from its last explicitly saved revision. Copy creation remains explicit.

Below it, provide subviews `Сохранённые`, `Восстановление`, and, in account sessions with device work, `На устройстве`. Recovery is a visible destination with a count, not an obscure accordion. Explain that it contains the latest five replaced works, not a recycle bin or full version history. Show recognizable title/excerpt/date; `Восстановить` uses existing replacement protection and preserves current work. It never overwrites a named save silently.

Saved cards have a clear primary Open action and a quiet visible `Действия` surface for copy, file export, and confirmed deletion. Menus must work by touch/keyboard. Deletion returns to the same list/filter; unsupported stored formats remain listed and downloadable.

Device records retain `Добавить в аккаунт`: a named new-id copy into the account, preserving the device original. Do not confuse the account's offline cache with device ownership or show a represented device draft twice. Sign-out/user switch preserves all durable namespaces and ignores late responses from the previous one.

Use descriptive file actions, `Открыть файл` and `Скачать архив`, with scope explained in the existing dialogs. They remain discoverable without scrolling through the collection.

## Task book and search

Task book offers clear source filters `Все`, `Готовые задачи`, `Задачи учителей`. Built-in curated tasks remain available offline and clearly attributed to the platform/task-book source, not a fictitious person. Public catalog uses the live profile name. Search and mathematical type filters work in combination; kind/template values use stable existing codes with Russian labels. Do not invent grades/difficulty ratings or new geometry support.

Use per-destination query state so a personal lesson name does not silently filter the task book. Personal subviews search visible title and rendered statement. Task book searches title/statement, public catalog also the current author name. Personal collections support `Сначала новые` or `По названию`; remote community results use newest-first server ordering only, and curated tasks retain a stable deterministic order. No popularity ranking is needed for this request.

Complete-search requirement: personal search must reach beyond the first 50 scenes. Prefer repository-backed query/pagination or a lightweight collection index; do not fetch all 1 MiB documents on every keystroke. Loading all existing pages once per dialog session is acceptable as an initial implementation only if it exposes loading/failure and cannot announce definitive no-results until search is complete. Device storage is unbounded. Bound rendered cards and keep `Показать ещё` over matches. Refreshes preserve loaded/search scope.

Public search is server-filtered and paginated with a bounded page size and opaque stable cursor, not a download of every public payload. Sort keys include publication id for stable tie-breaking. Metadata list never includes full documents or internal ownership. Debounced queries must cancel/ignore stale responses, and namespace/source/query/filter changes reset cursors. Empty collection, no matches, loading, offline, and failure have distinct text and recovery actions. Existing results remain usable during refresh failure. Offline source filter defaults/switches must never silently suggest there are no teacher publications.

Selecting a task opens a preview/detail, fetching a public payload only when needed. Selecting, fetching, searching, and inspecting details do not count as opening the scene. Explicit Open creates a new document id via the existing replacement workflow and preserves meaningful current work. Delayed fetches must not apply a task the teacher already navigated away from.

## My publications and author profile

My publications shows a publish-current action, chosen public name with an edit route, and the author's catalog entries with live byline, date, status, count, copy-address, and open-copy actions. Selected withdrawal/relisting controls use the lifecycle chosen by the user. Signed-out state offers sign-in where available and explains why publication needs an account. Offline state leaves local work, curated exercises, file routes, and existing sharing fallback usable.

`Опубликовать в задачник` captures the settled current document. Review title, statement, public profile name, audience, frozen-content behavior and chosen withdrawal semantics before the explicit final publish action. If profile name is missing, choose it in this flow or Account, with the same profile editor/validation. Publish does not silently create a named personal save. Success shows a readonly public URL, copy action, and My publications route; denied clipboard exposes manual copy.

Keep captured document, publication id and reviewed metadata stable during a transient retry. A lost response must not create duplicate catalog entries. Changed inputs require a distinct attempt. The server is authoritative for publisher identity and publication timestamp; callers cannot publish as another account. The publication title defaults to the captured scene title. Reviewed catalog title/description remain publication metadata; they do not rewrite the frozen mathematical snapshot or the current board.

Recipients opening `#p=` first see a detail preview with title, author, date and views. Opening the scene is an explicit action even on a clean board. A visible source notice after successful application preserves context after the dialog closes. Metadata remains attached to incoming state across local apply failure/retry. An independent saved copy after reload is the recipient's working scene; do not claim it remains the untouched public original. No new language-dependent document/provenance field is needed.

Existing Share flow remains separate, with its existing permanence confirmation and online/embedded fallback. The existing issued-links browser can move beside My publications under an explicit `Ссылки на сцены` subsection/secondary destination; counts and catalog status must not be implied for these links.

## Concrete shared contract

Names below are the implementation handoff; adjust once jointly before parallel edits, then keep client, server and test backend consistent.

The authoritative shared module is `src/app/catalog.ts`, owned by the backend agent. Its exact names are `PublicProfile { publicName }`, `CatalogPublication`, `CatalogDetail { ...metadata, payload }`, `CatalogPage { publications, nextCursor }`, `CatalogQuery { q, taskKind, templateId, cursor, limit }`, `CatalogSubmission { publicationId, title, description, payload }`, and `CatalogViewResult { counted, views }`.

`CatalogPublication` contains `publicationId`, `title`, `description`, `authorName`, `publishedAt`, `taskKind`, `templateId`, `views`, and `status: 'published' | 'withdrawn'`. Public status allows a known withdrawn address to explain its state. Public metadata excludes owner uid, email and provider data. Publish title/description are explicitly reviewed catalog text; the mathematical snapshot stays independent. Defaults derive from the snapshot's title/statement. The server validates canonical payload and derives kind/template; name joins the current profile.

Profile validation is NFC-normalized plain text, whitespace-collapsed, 2–80 Unicode code points, rejecting control/format characters. Legacy null is legal on reads. Catalog title/description limits are 160/1200 code points; default/max page size is 24/48. Existing email is never a public fallback.

Routes:

- `GET /api/profile` and authenticated `PUT /api/profile` with `{ publicName }`. Separate profile service avoids changing AuthUser or remounting the document session on a profile edit.
- `GET /api/catalog` with q/taskKind/templateId/cursor/limit returns CatalogPage; anonymous allowed. Community ordering is server publication time descending with publication-id tie-breaker. Title sorting is local-only where the complete collection is available; do not sort each remote page independently.
- `GET /api/catalog/mine` returns the authenticated owner's paginated metadata, including withdrawn entries; register it before identifier routes.
- `POST /api/catalog` accepts CatalogSubmission and returns 201 CatalogDetail. It authenticates, requires a public profile name, validates content, assigns server publication time and keeps retries idempotent. Same id/owner/canonical submitted content succeeds; different content/owner is `409 publication-exists`. Missing public name is `409 profile-required`.
- `GET /api/catalog/:publicationId` returns CatalogDetail, including withdrawn records by known id. GET is read-only and does not count.
- `PUT /api/catalog/:publicationId/listing` with `{ listed }` returns updated CatalogDetail. Only the owner can change discovery; it never changes `shares` or frozen payload.
- `POST /api/catalog/:publicationId/views` with `{ token }` returns CatalogViewResult. Token is a 16-character random identifier; errors follow existing structured API errors.

Root implements a dedicated public `CatalogBackend` transport and memory test backend against those types. Public reads/views work while signed out; profile/write/mine authenticate. Public fetch outcomes distinguish unavailable build, offline, temporary error, not found and invalid document. Profile/catalog writes never enter CloudSync's document outbox.

`#p=` deep links open publication preview/detail first, without replacing the board or counting. The same explicit Open callback handles both deep links and catalog browsing. Root owns protected replacement and view signaling after repository success. Existing `#i` state machine stays independent; do not introduce catalog-specific attribution/count into old sharing.

## Opening statistics

Metric: successful scene openings, deduplicated to at most one per catalog publication, browser token, and UTC day. Label `Просмотры`; supporting text explains repeated same-browser daily openings do not add views. This is not unique people or live audience. Count after successful accepted local application, including an explicit open after a clean-start deep-link preview; do not count GET, previews, list display, canceled replacement, failed apply, clipboard, or the signed-in publisher's own opening. An anonymous author cannot be distinguished from another anonymous browser.

The dedicated POST carries a bounded random token, never document contents or account identity. Server assigns UTC day; unique publication-id + hashed-token + day key and one transaction deduplicate concurrent requests/retries. A browser token is scoped to publication/day and persisted locally if storage works; stable in-memory fallback deduplicates only the current page lifetime. No raw IP/email/user-agent storage or cross-site identifier is needed. Existing IP rate limits may protect the route transiently; do not equate school NAT with one viewer.

Counters live outside immutable content, with a nonnegative durable aggregate and a short-lived dedup table referencing the publication. Existing maintenance removes expired buckets after current/previous UTC day retention. Count conversion to JSON must stay within JavaScript safe integers; clamp/saturate rather than emit an imprecise number. New catalog entries start at zero; there is no invented historical view count for legacy shares.

A count request never blocks scene opening, enters sync outbox, changes save status, or signs a person out. Failure may undercount. A transient retry uses the same token within the same accepted-open attempt; no timer loop or persistent analytics queue. Return 200 for valid count/duplicate/owner exclusion, 400 malformed input, 404 unavailable publication, 429 rate limit with Retry-After. A separate reasonable route budget must allow a whole class behind one IP.

## Data, migration and asynchronous boundaries

Add a nullable public-name column/profile table without changing document JSON version. Add catalog publication rows with owner FK, content hash, server publication time, derived search metadata and selected listing state. Existing `shares` and their immutability trigger remain untouched unless a shared payload FK requires a specific tested migration. Shared payload deduplication must account for references from both tables; no cleanup may delete data still referenced by either.

Indexes support listed/newest and title/kind search pagination. Live author-name search must join the profile or update its search index transactionally on rename; avoid stale denormalized bylines. The counter is a separately mutable catalog column, while dedup receipts have their own table. The SQL trigger protects snapshot fields and permits only listing/count changes and the one-way owner-null transition.

Incoming public state retains publication identity, metadata and a request generation through loading/ready/apply-error. Ignore stale completions after hash change, modal close, newer selection or namespace remount. Signal a view only for the publication actually applied, once, after repository success. Existing share incoming requests also need a generation guard if touching that shared orchestration exposes their current stale-fetch hole.

Keep publication retries idempotent across transport errors and profile renames: canonical content equality decides duplicate publication, while live profile name is response metadata, not part of immutable request content. Owner-only listing modification uses ownership in the query and cannot be selected by a caller-supplied uid.

## Work split and iterative review

1. Planning agent writes this proposal; independent reviewer checks current-code grounding, product scope, recovery, complete search, catalog/profile contract, view semantics and testable acceptance. Resolve review findings and verify all three user decisions are reflected consistently.
2. Backend agent owns migration, profile/catalog routes, validation/store, view transaction/maintenance, server integration tests. Agree contract before client edits.
3. UI agent owns focused `src/ui/TasksModal.tsx`, pure collection/presentation helpers, CSS, profile/publication dialog presentation, UI unit tests. Root and UI agent explicitly divide `Modals.tsx`/`Account.tsx` before editing.
4. Root owns App orchestration, transient modal context, repository search integration, catalog HTTP/memory adapters/test seam, incoming apply/count signal, documentation and end-to-end integration. Do not have two agents mutate a shared module concurrently.
5. Independent implementation reviewer checks actual diff/user journeys for data loss, false metrics, privacy exposure, authorization, inaccessible controls, stale async state and fake-backend drift. Owners fix findings; reviewer verifies. Repeat until no unresolved material gap remains.
6. Root runs required checks and visual teacher walkthrough, assigns observed defects for correction, then repeats relevant checks. Final documentation reflects implementation, not abandoned alternatives.

Update README, built-in Russian help, architecture, backend design/API, accepted decisions, and factual `public/legal/privacy.html` statements about public name/catalog/short-lived view dedup. This is factual alignment, not a speculative legal redesign. Do not add follower graphs or a moderation dashboard; likes, dislikes and comments are now explicitly requested below. Public catalog abuse/reporting policy is an operational follow-up to record plainly if no product policy exists, not a reason to silently expand implementation.

## Acceptance and verification

Required checks: `npm run typecheck`, `npm test`, `npm run build`, relevant direct Playwright tests and a full regression run before calling the redesign complete. Use independent `E2E_PORT`, `E2E_BUILD_DIR`, `E2E_OUTPUT_DIR` for concurrent browser runs; cloud tests use their dedicated config. Never nested `npm run test:e2e`/`npm run check`, and no `waitForTimeout` in e2e.

Meaningful coverage:

- My-task search finds a record beyond page one, survives refresh, and never presents incomplete failure as a definitive empty result. Grid over query/source/type/sort combinations, including no matches and long titles.
- Initial Tasks selection covers clean scene, edited unsaved draft, saved/recovery/device-only work. Whole-board first load and reload live in `e2e/board.spec.ts`, separate from feature-specific setup.
- Recovery/copy/device import preserve original ids and namespaces; incompatible records remain exportable; draft and named revision remain distinct after reload.
- Curated and community sources are visibly distinct; previews do not mutate the board or reveal answers; opening either uses the protected independent-copy workflow. Offline curated browsing remains useful.
- Profile has null legacy state, explicit first name, rename across all public bylines, Unicode byte boundaries, control rejection, HTML-like plain text, and no email exposure. Anonymous writes/other-owner edits fail.
- New publication same-id retries/concurrent duplicates create one record; changed content conflicts; no creation/listing/counter operation changes an existing `shares` row. Migration never catalogs old shares.
- Listing/unlisting, anonymous id reading, account deletion and restoration follow the user's exact lifecycle answer; test direct API access and database constraints, not UI alone.
- View matrix: GET/preview/cancel/failure do not count; successful applied copy does; duplicate/concurrent same token, distinct tokens/publications, owner exclusion, anonymous viewer, UTC rollover, maintenance expiry, invalid inputs/rate-limit/storage failure all behave as defined against PGlite.
- Incoming metadata survives apply failure; stale selection/hash/account completions are ignored; a clean deep-link preview shows author, leaves the board untouched and counts only after explicit successful opening. Existing embedded/link/file scenarios remain unchanged.
- Publication loading/offline/errors, denied clipboard/manual copy, save/delete return context, keyboard focus and touch affordances are verified.

Run `e2e/documents.spec.ts`, cloud scenarios, `e2e/solution.spec.ts`, `e2e/layout.spec.ts`, and `e2e/board.spec.ts`, adding a focused catalog scenario file if separation makes review clearer. Replace brittle legacy DOM selectors with section-scoped accessible intent. Sweep meaningful viewport widths and long/list-heavy states rather than one lucky layout.

Use teacher walkthrough journeys 1–6 as the review matrix with inspected screenshots. The completed development review focuses on Tasks, own lesson preparation, persistence, recovery, and touch handoff; geometry-heavy journeys 2–4 are explicitly adapted, and unrun probes are listed in its report. Run the full unadapted matrix before a release. Include Tasks checkpoints for desktop 1920×1080 and board CSS 1920×1080 at scale 2 with touch/coarse/no-hover: first library opening, own saved/recovery work, filtered mixed task book, detail preview, public profile/publish review, publication success and recipient attribution. Start manual journeys through visible UI, do not seed private state, wait for `.viewport canvas` and observable completion, and inspect every retained image. Evidence stays under ignored `walkthrough/`; report skipped/blocked checks honestly.

## Confirmed extension: ratings and comments

The user additionally requested that signed-in users can like/dislike and comment on any task-book task. This applies both to built-in curated tasks and public teacher publications, including a withdrawn publication reached by its known address. Private saved scenes have no public discussion until explicitly published.

Use one shared task target `{ source: 'builtin' | 'publication', id: string }`, with server validation against actual built-in ids or readable publication records. Root and backend owner freeze the exact social method/types in `src/app/catalog.ts`; the detail panel consumes that one interface. Social storage keys include source and id, so equal text ids across collections never share votes/comments accidentally.

Anonymous visitors can read aggregate likes/dislikes and paginated discussion. Writing requires a session and a chosen public profile name, using the same profile editor and live-name semantics. Each user has one vote per task: like, dislike, or no vote; selecting the other replaces it, selecting the active vote removes it. The server assigns owner from session and returns authoritative totals plus the current user's vote. Repeated same-value writes are idempotent. All state remains outside scene documents and shares.

The task detail shows visible `Нравится` and `Не нравится` controls with counts and selected state, then discussion with current author names, server dates, and plain text. Text supports natural paragraph breaks, but no rendered user HTML. Signed-out/profile-required states explain the next action without hiding readable discussion. Comment creation uses a captured client comment id so a lost response/retry cannot duplicate a comment. The author can explicitly delete their own comment with confirmation or an undoable flow; nobody else's deletion is exposed. Deleted account/comment author fallback stays neutral and never uses an email.

Comments are bounded in code points/bytes, validated server-side, paginated with stable server-time/id ordering, and have visible loading/error/retry/no-comments states. Preserve entered comment text after network failure. Public write limits protect vote/comment endpoints; duplicate retry and failed write must not display optimistic totals as confirmed. Preview/commenting never replaces the board or increments view counts. Closing, switching task, signing out or changing account invalidates stale requests so one task's discussion cannot appear on another.

Add server tests for real builtin/publication validation, anonymous reads/refused writes, public-name requirement, vote replace/remove/concurrent totals, idempotent comment retry, author-only deletion, limits/rate-limits, pagination, live profile rename and deleted-account fallback. Add a browser journey covering discussion on both sources, sign-in/profile route, vote switch/remove, comment retry/delete, retained draft, and delayed-response navigation. Inspect dense discussion in desktop and touch screenshots. This extension does not require a popularity ranking or change the metric called views.

## Final verification

The implementation passed `npm run typecheck`, `npm test`, `npm run build`, and `npm run build:server`. Relevant direct Playwright runs passed for documents, solution, initial/reloaded board behavior, the complete new Tasks suite, and legacy cloud behavior; earlier focused layout, scene, and presentation runs also passed. The final Tasks run includes coarse-touch target and overflow checks across narrow and desktop widths. These are the recorded relevant regression runs, not a claim that the entire browser suite ran as one final invocation.

The focused development walkthrough and independent cloud visual review are complete. Their inspected screenshots informed the final persistent dialog footer, source navigation, recovery timestamps, touch targets, and independently scrolling task-list/detail panes. The walkthrough report explicitly identifies adapted and unrun geometry probes.
