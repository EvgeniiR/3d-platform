# Independent Tasks redesign implementation review

Status: approved within the reviewed scope. No unresolved implementation blocker remains in the Tasks, catalog, profile, view-counting or discussion changes. This is an implementation review record; the orchestrator records the final whole-project checks separately.

## Scope and approach

Reviewed the actual UI, App replacement and hash-navigation integration, repository collection loading, shared catalog contract, HTTP and memory adapters, server routes and SQL stores, migrations, account-deletion behavior, and related tests. Reviewed the revised plan after returning the initial product-model findings, then repeated implementation review after the owners corrected concrete defects. Public names, separate sharing/publication, reversible withdrawal and signed-in discussion follow the user's confirmed choices.

Independent tests were added in `src/cloud/httpCatalog.test.ts`, `src/app/repositoryCollection.test.ts` and `e2e/tasks.spec.ts`. The final focused Vitest run and the complete Tasks Playwright run passed. The browser run rebuilt its own bundle after the UI owner froze the layout corrections.

## Findings resolved through iteration

- Separated discoverable publications from immutable share links. Existing shares are not automatically listed. A withdrawn publication remains readable by its known address, and account deletion withdraws discovery without exposing a private identity.
- Tightened public HTTP parsing, including strict vote values and safe integer counts. Authenticated failures trigger session handling; a failed anonymous metric does not sign the visitor out.
- Bounded view aggregates in storage and preserved atomic deduplication, including saturation. Public reads do not increment views, and owner openings are excluded.
- Corrected stale asynchronous UI state, same-query refresh behavior, and document replacement ordering. Accepted replacements finish before subsequent hash navigation is presented; an older share completion cannot consume a newer publication address.
- Kept the publication's reviewed title on the recipient's independent copy without mutating the author's captured source scene. Preserved the selected public task through sign-in.
- Added complete namespace-scoped collection loading so an older saved lesson remains searchable beyond the initial page.
- Made footer actions persistently reachable, reduced the initial curated summary, separated list/detail scrolling, enlarged close and profile-navigation targets, restored normal textarea typography, and added recovery timestamps precise enough to distinguish nearby snapshots.

## Verified outcomes

| Area | Evidence and result |
| --- | --- |
| Saved lessons | Repository tests cover complete collections and account/device isolation. A browser imports an archive larger than one page, finds its oldest lesson and repeats the search after reload. |
| Preview and filters | Combined task-kind/text filters, empty-result recovery and keyboard tab navigation pass. Selecting a task leaves the working board intact and does not disclose its answer. |
| Publication lifecycle | Explicit profile and publication review, live author rename, withdrawal, anonymous known-address access, independent opening and relisting pass. View counts remain unchanged before opening and update after accepted recipient opening. |
| Discussion | Built-in and public targets both support switchable/removable votes and plain-text comments. The author can delete their own comment; another account cannot. Public discussion sign-in returns to the same publication. |
| Delayed persistence | Browser tests hold a real draft transaction's completion acknowledgement, navigate to a newer publication and verify visible serialization. The corresponding legacy-share-to-publication case also passes without erasing the newer address. |
| Server boundaries | Inspected owner-derived authorization, idempotent publication/comment retries, real built-in target validation, bounded pagination, live/null author attribution, soft deletion and vote/comment ownership. Backend owner tests exercise migrations, concurrency, validation and rate limits. |
| Responsive interaction | Coarse-touch sweep across 1920, 1280, 768 and 390 CSS-pixel widths passes: primary measured controls are at least 40 px high, the dialog has no horizontal overflow, previews and their return actions remain reachable, and file actions stay available. |
| Visual review | Independently inspected desktop public-profile, publication-review/result, owner-list, discussion, anonymous-preview and reloaded-copy screenshots, plus the UI owner's first-library, preview, saved/recovery and interactive-board Tasks screenshots. The refreshed discussion preserves list context, and the reloaded public copy is durably saved locally. |

## Practical limits

The focused public browser walkthrough used the repository's cloud test adapter and authentication boundary, while server correctness was checked separately through route/store/migration tests. It does not claim a live OAuth-provider or deployed-hosting check. View counts represent accepted scene openings under the documented browser/day deduplication policy, not unique people. A manual browser diagnostic was traced to the preview's missing `favicon.ico`; no application exception was observed in that walkthrough.

The supplemental screenshot report is retained with the local teacher-walkthrough artifacts. The UI owner performed the broader teacher geometry and presentation journeys; this review directly inspected the Tasks and public-product evidence rather than claiming to repeat every geometry action independently.
