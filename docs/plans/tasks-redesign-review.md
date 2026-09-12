# Independent Tasks redesign plan review

Status: second review complete; the revised core plan is approved for implementation. The newly requested votes/comments extension is being added to the same plan. This is review evidence, not a description of current product behavior.

## Review basis

Reviewed actual `ScenesModal`, share and Account controls, App replacement/import/incoming-link handlers, repository pagination, cloud session ownership, share parsing/storage/routes, authentication response shape, existing document/cloud/board/server tests, architecture and accepted decisions, backend design/API contract, and the teacher walkthrough. The first plan was read in full. The root also supplied the initial visual finding: a narrow 760 px dialog and a long undifferentiated list, with file controls before the useful content.

## Findings requiring the next plan revision

1. **P1 — Sharing and catalog publication must become distinct operations.** The user explicitly distinguished sharing a scene from publishing in the task book. The first draft still makes the topbar Share action an accelerator into the same publication flow and extends existing immutable shares. Replace that design with a separate catalog publication entity, explicit publication confirmation, anonymous discovery and detail routes, and a separate owner management view. Existing `#i` and `#s` links must remain unlisted and readable. The user subsequently confirmed soft deletion: unlisting removes discovery, a known `#p` remains readable, the owner sees withdrawn entries and can relist them; independent local copies are unaffected.
2. **P1 — Attribution must use the chosen live profile.** The user chose one public profile name for every publication. Remove publish-time frozen signatures and the new `shares.author_name` column. Public catalog responses must derive attribution from the current public profile; the authenticated owner remains server-derived. Specify a neutral deleted/missing-profile fallback and never derive a public label from email or OAuth private data. Profile editing must not change the document namespace, replace the active draft, or clear pending work.
3. **P1 — Freeze the independent catalog API before parallel edits.** Agree one shared typed module for profile, metadata-only catalog pages, owner listing, publication detail/create, lifecycle actions, and best-effort views. Creation must be idempotent for the same owner, identifier and canonical content. Pagination must be bounded and stable with a server timestamp and identifier tie-breaker. Filter changes reset pagination; late responses from an old filter or account must not overwrite the new view.
4. **P2 — Specify preview and open as separate states.** The catalog and built-in task book need a deliberate detail/preview surface that leaves the current board intact. Publication metadata and the full statement can appear before the explicit open action, but expected answers remain hidden. Count a view according to the accepted successful-open definition, not a list render or detail GET. Preserve a retryable open target after local persistence fails and ignore obsolete request/apply completions after hash navigation or a namespace change.

These findings have been sent to the planner, root, and backend owner. The draft already handles the local-first model, complete collection search, meaningful-draft startup, recovery/device separation, keyboard/touch controls, explicit errors, idempotent share retry, and required verification coherently. Those portions can be retained while the dependent publication design is amended.

## Second-pass result

Read the fully revised plan and compared it with each first-pass finding. All four core findings are resolved: a separate catalog publication entity and `#p` route, one live public profile service, concrete typed profile/catalog/listing/view contracts, and preview-first application with request-generation protection. The lifecycle now exactly matches the user: public discovery removal is reversible, known addresses remain readable, and account deletion withdraws discovery while preserving neutral-attribution access. Existing `shares` stay independent and unlisted.

Core implementation is approved. Two small textual amendments were returned to the planner: replace the now-obsolete exclusion of likes/comments with the newly confirmed social scope, and explicitly limit remote community ordering to server newest-first instead of implying alphabetic sorting of individual pages. No unresolved core product fork remains. The implementation acceptance matrix below remains the review checklist, not a claim that these checks have already passed.

## User-confirmed social extension

The user subsequently requested likes, dislikes and comments on both built-in and public task-book tasks. Anonymous visitors can read; signed-in users with a public profile name can contribute. The next plan revision must specify these alongside the original catalog scope:

- Use a typed target (`builtin` plus a real `LIBRARY` id, or `publication` plus an existing public id). Reject invented built-in ids and malformed targets server-side. A known unlisted publication remains readable under the approved soft-delete behavior.
- Keep one vote per owner and target. Setting like/dislike replaces the prior vote atomically; clearing removes it. Responses include authoritative counts and the current viewer's vote, never a public voter list or private account details. Concurrent operations and retries cannot make negative or duplicate counts.
- Comment creation uses a stable client-generated identifier and same-owner/content retry comparison. Return bounded, cursor-paginated plain-text comments with live public names and server timestamps. Only the authenticated comment owner may delete their comment; no client-supplied owner is authoritative.
- Comment and vote mutations use the existing same-origin protection, bounded validation and separate rate limits. A missing public profile returns a recoverable prompt rather than deriving a name from email. Loading, posting or deleting must not replace the board or change draft/save status.
- Agree account deletion behavior explicitly in the implementation contract; a neutral deleted-author label with no public uid/email is the coherent fallback. Public author labels are not verification claims. If the client needs ownership controls, expose a viewer-specific capability rather than another person's private identity.

## Implementation acceptance matrix

| Area | Required outcome | Evidence |
| --- | --- | --- |
| First use and resume | Clean start opens useful ready-made content; meaningful unsaved work opens My tasks; full resumed board remains neutral | Initial/reload `board.spec.ts`, Tasks journey |
| Saved search | Find an older matching scene beyond the initial 50 records; never call incomplete or failed search empty; refresh preserves query | Repository/query test and browser journey |
| Recovery | Explicit destination and limit explanation; restoring preserves current work and never silently updates an unrelated named scene | Document/recovery tests and visible restore journey |
| Account boundaries | Device originals remain explicit copies; previous account lists and late requests never appear under another account | Delayed-response and account-switch tests |
| Task book | Built-in and community content are visibly distinguished; preview preserves board; explicit opening creates an independent copy | Filter coverage and preview/open browser journey |
| Catalog creation | User reviews captured scene, public profile and visibility; transient retries retain identifier/content; no accidental save or listing of old links | API idempotency tests and publish/retry journey |
| Profile | One explicit public name, live updates, no public email/uid fallback, document session survives edit | Profile validation/privacy tests and browser journey |
| Catalog lifecycle | Exactly the user-approved hide/update/delete behavior; old links retain their applicable promises; owner authorization enforced in SQL | Lifecycle route and ownership tests |
| Views | Count only successful accepted opens; no count for GET/cancel/apply failure/owner; duplicate and concurrent events count once; failures never block work | Transaction, day-boundary, rate-limit and client acceptance tests |
| Social interactions | Anonymous reading; validated real targets; profile-gated signed-in writes; one switchable/removable vote; idempotent comments; owner-only deletion; no board replacement | Target, concurrency, ownership, retry and UI discussion tests |
| Compatibility | Old shares and documents still parse/open; immutable share protections and account deletion behavior survive migrations | Existing and new migration/share tests |
| Navigation and accessibility | Dialog retains destination/query across subordinate actions; focus returns correctly; roving tabs and explicit touch controls; primary targets at least 40 px | Keyboard/touch and responsive browser tests |
| Visual product review | Inspect desktop and 4K board screenshots; scan hierarchy, long titles, dense lists, empty/error states, preview and publish review/result | Teacher walkthrough journeys 1–6 plus focused Tasks evidence |

## Shared implementation boundaries

The backend owner owns server migrations, routes, SQL, tests and the agreed shared catalog types/validation. The UI owner owns focused Tasks components, styles and UI callbacks. Root owns App/session/modal orchestration, HTTP and authentication integration, full collection loading, incoming publication application and view signaling, documentation and test orchestration. Each owner coordinates changes to shared files before editing them. Review the actual implementation and screenshots independently after the first pass, return ranked findings, and verify the fixes in a second pass.
