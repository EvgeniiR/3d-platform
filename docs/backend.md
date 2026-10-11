# Custom backend: sign-in, cloud saves, sharing, and the taskbook

The cloud is an **optional online layer** on top of an app that is offline by default, not
its foundation. The built `dist/app.html` opens with a double click over `file://`, with no
server and no internet: it has no sign-in interface, “Online” in sharing is
disabled, and no request to `/api` is ever made. The cloud is turned on by one explicit
build flag, `VITE_CLOUD_ENABLED=true` (`src/cloud/config.ts`), not by the presence of a key
in the environment.

When the flag is set, the board is served by a backend the project owns, on the same
origin: Caddy serves static files and proxies `/api/*` to Fastify, which writes to
PostgreSQL. There are no cross-domain requests, so there is no CORS, no preflight, and no
credentials in the browser: the session lives in an `HttpOnly` cookie, and the client never
reads it.

The full shape of requests, response codes, and the client's required reaction are in
[the contract](backend-api.md). This document describes the design: what the system is made
of, why it is built this way, and where things live.

## Stack and environment

| Layer | What |
|---|---|
| Host | one VPS in the EU, Docker Compose |
| TLS and static files | Caddy: `dist/` with compression and revalidation, `/api/*` to Fastify, a request body limit |
| API | Node 22 + Fastify + TypeScript, a single build file (`tsup`) |
| Database | PostgreSQL 17, migrations applied on server start |
| Sign-in | password by email address, Google, or Yandex ID — one account per address |
| Logging | pino JSON; the API journal is kept by the host's journald |

The server and the client live in one package and import the same code: `parseDocument`
(`src/app/persist.ts`) and the limits (`src/app/cloudLimits.ts`). This is the main argument
for TypeScript on the server — one document validator for both ends, not two copies that
drift apart. Workspaces are deliberately not introduced: pulling the core out into a
separate library is a task of its own, with its own questions about a public API.

**The page is revalidated, never assumed fresh.** The application is one self-contained
`index.html`, so the whole build is exactly as stale as that one file. Caddy answers it with
`Cache-Control: no-cache` (`infra/Caddyfile`): store the page, but ask before reusing it.
With the file server's ETag an unchanged page costs a conditional request and a `304`, and
the megabytes travel only after a deploy. Without that header a browser is free to invent a
lifetime from the file's age, and a teacher keeps the build they first opened until a hard
reload — the service worker does not rescue them, because its own network-first `fetch`
reads through the same HTTP cache. Opening without a network is unaffected: that copy lives
in Cache Storage (`public/sw.js`), which no cache header governs. The worker gives the
network three seconds and then serves that copy, if there is one, while the request keeps
running to refresh it (D-089).

Already-open pages check the build's adjacent `version.json` with `cache: no-store` and
offer an explicit reload when its build ID differs from the embedded one. Vite generates
both together; deploy the entire build directory, including this manifest. This is a
static-file request, independent of cloud configuration and the API. The service worker
handles only navigations and does not cache the manifest. See the hosted-update flow in
`architecture.md` for polling, postponement and draft-preservation behavior.

**Server environment variables.** `DATABASE_URL` and `PUBLIC_ORIGIN` are required; `HOST`
(default `127.0.0.1` — Caddy faces outward, not Node), `PORT`, `LOG_LEVEL`, `NODE_ENV`,
`ADMIN_EMAIL` and `GEOIP_DATABASE` (see "Anonymous service metrics"; the image sets the
latter). The
check runs once at startup and fails on the very first gap, collecting every problem at once
(`server/config.ts`): a server that comes up without a database looks alive to an uptime
ping and answers `500` to a teacher — the worst possible failure.

Provider application secrets are separate, as `OAUTH_<PROVIDER>_CLIENT_ID` /
`OAUTH_<PROVIDER>_CLIENT_SECRET` pairs (`server/auth/providerEnv.ts`), and their absence
**does not fail startup**. There are two providers, each registered at its own time, and a
server without Google configured still has to serve everything else: reading publications,
syncing already signed-in teachers, the liveness check. An unconfigured provider is the
absence of one sign-in method, checked at the moment its route is hit.

**Liveness check.** `GET /api/health` reaches the database. A server that has lost the
database still answers requests but is useless, and an external pinger has to be able to see
that.

## Sign-in: password or external provider

A teacher has three equally valid ways to sign in: a password by email address, Google, and
Yandex ID. A password is set only after following a one-time link from an email; the
external providers use authorization code + PKCE. All methods converge on one account by
verified email address (D-029, D-065).

Both providers use authorization code + PKCE: `state` and `code_verifier` are placed in
short-lived cookies with `Path=/api/auth` and `Max-Age=600`, `code_challenge` is sent to the
provider's address, and the code-for-token exchange happens only on the server
(`server/auth/oauthProviders.ts`, `server/auth/loginState.ts`). `SameSite=Lax` is mandatory
here: the return from the provider is a top-level navigation, and the cookie would not
arrive under `Strict`.

**Registering the provider applications** happens in each provider's own console (Google
Cloud Console, `oauth.yandex.ru`), outside this repository, and produces the
`OAUTH_<PROVIDER>_CLIENT_ID`/`_CLIENT_SECRET` pair for the server's environment. Both
consoles require a privacy policy and terms-of-service link before a provider's app can be
used by everyone rather than a hand-picked test list; the pages live at `/privacy` and
`/terms` on the production domain (English: `/privacy/en` and `/terms/en`), built from static files in `public/legal/` and routed by
`infra/Caddyfile` — plain HTML, outside the offline single-file app build, because they are
documents about the platform as a whole rather than about the geometry tool. The sign-in
form links to both (`src/ui/Account.tsx`).

**Three ways to sign in, one account.** Email address with a password, Google, and Yandex
ID. Their common point is the address: it is the account's identity (D-065). Signing in
through a provider leads into the account with the same address if both sides have verified
ownership of it; otherwise a new account is created.

**Only a verified address merges with a verified one.** Our address is verified by following
the link in an email; a provider's address is verified by its own means. Merging on an
unverified address would hand a stranger's library to whoever registers with someone else's
mailbox at a service that does not check it. An account that has not verified its address
can neither sign in nor keep the address: whoever signs in through a provider takes it, and
the other account's password is reset.

**Passwords use `scrypt` from the standard library**, with cost parameters written into the
hash string itself so they can be raised without cutting off old accounts (D-066). There is
one refusal for every cause of sign-in failure: a wrong password, a nonexistent address, and
an account with no password are indistinguishable from the outside.

**Sign-in methods can be added and removed** from inside the account. Linking a provider
that does not verify the address is only possible this way — it is forbidden from the
outside; the last remaining method cannot be removed, or the account and its library would
become unreachable.

**A typed password does not take effect until the mailbox is proven.** The sign-in window
has two tabs. *Register* sends the address and the chosen password (`POST /api/auth/register`;
at least 6 characters, a length rule and not character classes, shared with the form hint in
`src/auth/passwordRule.ts`). The password does not reach the account: its hash waits in the
`email_tokens` row of the letter, together with the hash of a random secret that the same
response sets as an `HttpOnly` cookie (`register_binding`, scoped to `/api/auth`, living as
long as the token). `POST /api/auth/confirm` applies the pending password only when the link
is opened with that cookie, so it takes both the mailbox and the browser that submitted the
form. Opened elsewhere — another device, or by the real owner of an address someone else
registered — it answers `409 confirm-elsewhere` without spending the token, and the client
asks for a password and sends it to `POST /api/auth/reset` with the same token, which
discards the pending one. Registering with an address that already has a verified account
stores nothing: that owner gets a letter saying so, with an ordinary recovery link, and the
response, including the cookie, is the same as for a new address. *Sign in* has a “Forgot
password?” view that asks for the address and uses `POST /api/auth/send-link`, which accepts
no password. Sign-in never checks password length, so a rule change cannot lock anyone out.

**There are three emails**: “Set your password” (recovery, and the `send-link` of an address
the platform has not seen), “Confirm your email address” (registration) and “You already
have an account” (registration with a verified address). The sender name is the shared
`MathPlatform` brand; the subject uses `MathPlatform · Solid geometry:` or
`MathPlatform · Стереометрия:` in the request language, so the message is recognizable in an
inbox (`server/mail/mailer.ts`, `server/mail/letters.ts`). One-time links live in
`email_tokens`, which stores only the token's `sha256`: the email with the working link
sits in the mailbox, and a database dump must not yield a second one just like it. The link
is valid for an hour, and an account has at most one valid token.

**Signing in through a provider is a redirect, not a popup.** Popups get blocked and work
poorly in mobile browsers, and there is nothing to lose on navigation: the draft is
continuously autosaved to IndexedDB.

**Session.** 32 random bytes, with only the `sha256` stored in the database (`sessions`), a
cookie set as `HttpOnly; Secure; SameSite=Lax; Path=/`, a 30-day lifetime with a sliding
extension no more than once a day — an ordinary request remains a read. The session is
rotated on every sign-in: the old row is deleted, a new token is issued, which closes
session fixation. Sign-out is idempotent and never returns `401`.

**A mutating request must come from its own origin.** `SameSite=Lax` already cuts off
cross-site `POST`/`PUT`/`DELETE`; `Origin` and `Sec-Fetch-Site` are checked in addition
(`server/requestOrigin.ts`), otherwise `403 forbidden-origin`. There is no separate CSRF
token. The check runs before everything else — a request from a third-party site must not
count against the rate limit, nor reach body parsing.

The client side of sign-in is `src/auth/authService.ts` (the only place that knows how
sign-in works on the outside) and the `useAuth()` hook (`src/auth/useAuth.ts`), which
returns `{ user, status }` with statuses `unavailable | loading | signed-in | signed-out`.
There is no subscription to an external sign-in event, because a provider sign-in is a redirect.
A form sign-in — a password, the password set by the emailed link, or a registration link confirmed in this browser — has no page load to carry
its result, so those functions re-read `GET /api/auth/me` themselves after the server accepts
the form and announce the answer to the hook (`refreshAuthUser`); a failed re-read is reported
as an error, not left as a quiet "signed out".

The server's answer is the only authority on the session, and it is asked for at once:
`src/main.tsx` starts `GET /api/auth/me` at module start (`src/auth/authRequest.ts`, the
single implementation of the request, free of `messages.ts` so that it does not wait for the
interface language), and the hook takes that answer when React mounts. The initial state
does not wait for it, though (D-098). After every authoritative answer, and on sign-out and
on a lost session, the device records the outcome — the `AuthUser` fields, or "signed out" —
in `localStorage` (`src/auth/rememberedAuth.ts`). A start with a record opens with it, with
no loading status; the answer then reconciles it: the same uid refreshes the user object, a
`401` becomes `signed-out`, another or a newly signed-in uid switches the workspace by its
scope key (D-077), and a failure keeps the record. `loading` therefore remains only for a
first visit on the device and for the return from a sign-in redirect (the address carries
`?auth=`, or a mark kept in `sessionStorage` before the redirect says a provider round trip is
under way), where the record is deliberately not trusted. With no record a failure means
`signed-out`.

Opening an account library never waits for the cloud longer than three seconds
(`CloudSync.runAtStart`): offline the exchange fails at once and leaves the outbox whole; on a
network that hangs, the cached draft is shown and the exchange continues behind it. Replacing
the cached draft with the cloud's is allowed only inside an explicit window that the start
opens and closes when the patience runs out; a write already begun is waited for, and any later
answer goes to recovery like any other branch (D-078). A `401` during the exchange ends it with the queue intact and reports the
lost session, which moves the workspace to the device namespace until the next sign-in.

## Exchange: `seq` and conditional writes

For a signed-in person, the account owns the library; IndexedDB is its durable offline
cache, recovery store, and queue. The technical rule never changes: **write to disk first.**
Saving the draft, saving a scene, and deleting a scene all place the operation into the
`outbox` in the same transaction as the work itself; sending it is `CloudSync`'s
(`src/app/cloud.ts`) job, triggered by an occasion — sign-in, the network coming back, a
save, a button — never by a timer.

**The server**, not the client, determines a conflict. The mechanism is a single column.

`seq` is the change counter of the user's library (`users.doc_seq`). Every write advances it
in the same transaction and records the new value in the row. One number does two jobs:

- **The row's ETag.** A write sends `If-Match: <seq>`, and the server runs
  `UPDATE … WHERE seq = $n`; zero rows means `409` with the current state. A write to another
  scene advances the user's counter but leaves this row's `seq` untouched, so no false `409`
  ever occurs. A new row is created with the `If-None-Match: *` header.
- **The cursor.** `GET /api/scenes?since=<seq>` returns only what has changed.

The write transaction opens with a lock on the user's row (`select … for update`): the
counter increment, the precondition check, the quota check, and the write itself become one
indivisible step. The cost is serializing writes for **one** person, which costs nothing for
a board where one teacher writes from their own devices.

Why this is needed shows up in a race that local detection did not catch: two devices are in
sync, one edits and queues the operation, performs the exchange (the cloud still has the old
version — no conflict), the second manages to write its own version in the meantime, the
first one sends — and the other device's work disappears silently. Revision numbers do not
help here: from a shared ancestor, both sides produce the same number. `seq` only advances on
a write, so a conflict is always visible.

The product rule itself never changed: **on a conflict, both pieces of work are kept**
(D-078). What changed is only that this now holds in the race too.

| What happened | What the client does |
|---|---|
| the scene was changed on another device | the cloud version is placed alongside as a separate scene with a free title (`acceptAsCopy`), the local one stays in place |
| the scene was deleted there while it is being edited here | deletion wins; the local edit is saved as a separate scene with a new `documentId` |
| the draft was changed by another device | the other branch goes to recovery (`preserveDraftRecovery`), then **one** retry per exchange; when the pull or the `409` sets it aside (once per cloud draft), the teacher is told and offered the other version (“Open the other version”), which opens through the ordinary replace confirmation |
| the scene was changed there while it is deleted here | the cloud version goes to recovery (`preserveSceneRecovery`), the deletion is carried out, **one** retry per exchange |

Both deletion rows follow one rule: **an explicit confirmed deletion is the teacher's
decision, an edit is not.** So deletion wins in both directions, but the work it caught never
disappears silently.

The "one retry per exchange" limit is mandatory: without it, two devices open at the same
time fall into a livelock over autosaves. The budget is counted for the whole exchange and
shared between `PUT /api/draft` and `DELETE /api/scenes/:id`.

**Idempotency is mandatory.** An operation leaves the queue only after the server responds,
so a dropped connection after a successful write is guaranteed to leave it in the `outbox`,
and the retry will go out with the old `If-Match`. Without protection this is `409` → a
duplicate of the teacher's work because of one lost packet. So before issuing a `409`, the
server compares the content: if `documentId`, `revision`, `updatedAt`, and `payload` match,
it is the same fact, and the answer is `200` with the current `seq`. `DELETE` is idempotent
for the same reason: deleting an already-deleted scene returns `200`.

**A permanently rejected operation leaves the queue.** Codes split into temporary (`401`,
`429`, `500`, a dropped connection — the queue is left untouched) and permanent (`400`,
`403`, `413` — removed). Otherwise, one impossible operation would jam the queue forever:
nothing after it would ever be sent. A removed operation does not vanish without a trace —
the local copy stays intact, and a record of the failure goes into the `rejected` store
(`src/app/repository.ts`) and into the teacher-visible “Not uploaded to cloud” list, with
the scene's name and the reason. The list has a retry action: a teacher who hit a quota and
then freed up space would otherwise never send that scene — it has not changed since, and no
new operation would ever arise for it.

**Server-side content validation.** The document is parsed in full with the same
`parseDocument` used on the client, before the write; in addition, the `documentId` of the
address, the envelope, and the content are cross-checked, along with `revision`, `source`,
and `title` against their values inside `payload` (`server/documents/record.ts`). A mismatch
is `400 inconsistent-envelope`.

## Deletion: tombstones and the incremental list

Deleting a scene does not remove the row: `payload` is cleared, `deleted_at` is set, and
`seq` advances (`server/documents/store.ts`). Deletion becomes an **explicit fact** in the
response (`deleted[]`), not something inferred from a row's absence in a list.

This is not decoration but a condition for the incremental exchange. Without a cursor, the
list would pull **every** scene with a full payload on every exchange, and an exchange
happens after every save: for a teacher with a hundred scenes that is tens of megabytes on
every press of “Save”. With a cursor this becomes `where seq > $1`, but then a
scene's absence from the response means nothing — deletion has to arrive as a record.

The client saves the cursor **only after the entire response has been applied**: on a
dropped connection, part of the changes will arrive again, and applying them is idempotent.

Tombstones would pile up forever — for an active teacher that is hundreds of dead rows a
year, and every one of them takes part in the query on every exchange. The collection
horizon is 90 days (`server/maintenance/tombstones.ts`). What matters here is not the freed
space but the consequence: a device whose cursor is older than the horizon can no longer
learn about a deletion, because the record of it no longer exists. The server must answer
such a device with `full: true` — only a full list gives it the right to treat a scene's
absence as proof of deletion. So the server can notice this, the collector leaves a trace —
the largest collected `seq` in `users.tombstones_collected_seq`: the absence of a tombstone
looks the same whether there were no deletions or whether they were already collected.

`full: true` can arrive in response to any `since` value, and that is not a bug: a device
learns about a stale cursor only after the fact.

## Share links: irrevocable and deduplicated

This section describes the share-link operation, not catalog discovery.

A snapshot for a link is immutable and **irrevocable**: there is creation and reading, no
`UPDATE`, no deletion. Immutability is enforced by the primary key and a `BEFORE UPDATE`
trigger with `raise exception`, not by an agreement to "never write an UPDATE."

There is no revocation as a matter of principle, not as an unfinished feature: a link handed
to a class must not stop working in the middle of a lesson for any reason, including the
author's regret. The consequences are named explicitly:

- there is no publication-deletion endpoint, no `410` code in the contract; a link that does
  not exist is always `404`;
- deleting an account does not take the link with it: `shares.owner_id` is set to null, not
  cascaded — a pupil with last year's link must not suffer because the teacher has left the
  platform;
- **publishing must be explicit and confirmable.** AGENTS.md requires a destructive action
  to be explicit, confirmable, or undoable; undoability is absent here, so the other two are
  mandatory, and the publish dialog states plainly that the link cannot be revoked;
- **there is no quota on the number of publications.** A quota with no revocation is a wall
  the teacher can never take apart. Growth is bounded by the daily rate limit instead, which
  releases on its own.

Since nothing is ever deleted, the volume grows monotonically, so growth is bounded by
construction. A snapshot's body is addressed by `sha256` and lives in a separate
`share_payloads` table, with `shares` referencing it (`server/shares/store.ts`). The typical
scenario — publish, notice a typo, fix it, publish again — takes up space only once. The same
hash also answers the question "did exactly the same content arrive," without pulling
megabytes of text out of the database: an exact repeat from the same owner gets `201`, not
`409`.

Reading a snapshot is public: no cookie is required or checked. The owner has access to a
list of their own publications — with no content and no actions on the row besides copying
the address: seeing what has been published is needed, and there is nothing to delete.

## Public profiles and the taskbook

Sharing a scene and publishing it to the taskbook are separate operations. Existing
`shares`, `#i` addresses, and private cloud scenes do not become public catalog entries.
Catalog publication is an explicit action in “Teachers’ problems”, with its own `publicationId` and
`#p` address. `src/app/catalog.ts` supplies the shared types; `src/cloud/httpCatalog.ts`
implements the direct HTTP boundary independently from `CloudBackend` and its outbox.
Offline failures never queue a future public publication or interfere with scene saving.

`users.public_name` is an optional name or pseudonym chosen in the profile. It starts empty,
is never populated from email or OAuth data, and is required for catalog publication, votes,
and comments. `/api/profile` is a separate endpoint, leaving the sign-in user model alone.
Names are normalized and limited to 2–80 Unicode code points. They need not be unique: the
name is a public byline, not an account identifier. All bylines join the current profile;
renaming the profile changes all publications and comments without rewriting snapshots.
Neither public catalog metadata nor discussion responses expose email or account ids.

Migration `0005_catalog.sql` adds `catalog_publications` with owner, title, description,
server publication time, derived task/template codes, listing status, and view total. Its
snapshot references the existing content-addressed `share_payloads`, so catalog publication
and ordinary sharing can reuse one canonical document body. No migration enumerates or
publishes existing shares. The server validates each new snapshot with `parseDocument` and
the same 1 MiB payload limit; catalog titles and descriptions have their own shorter limits
in `src/app/catalog.ts`.

The snapshot, title, description, original date, and derived filters are immutable in SQL.
Creating the same id with the same owner and canonical content is idempotent. A collision
with different content or owner rolls back the write and any otherwise orphaned payload.
Updating a prepared scene requires a new explicit catalog publication. The original
publication is not a live view of the owner's working document.

Listing is independent from the snapshot. The owner can remove an entry from discovery and
relist it, while the known `#p` address continues to open. The owner list includes withdrawn
entries; the public list includes only listed entries. Neither action resets the date,
views, votes, or comments. Account deletion at the database level nulls the owner and
unlists the entry; the snapshot stays readable with a neutral byline and cannot be relisted
without an owner. There is still no account-deletion endpoint or interface.

Public discovery fetches bounded metadata pages rather than scene payloads: search matches
literal substrings of title, description, or current author name, with optional task and
figure-template filters. Order is original server date and id, both descending. The cursor
binds that position to the query and owner scope. Removing the last visible row does not
restart pagination, and new rows ahead of the cursor do not repeat on the next page.
Opening a card fetches one document; reading either endpoint does not count a view.

### Accepted openings

The browser reports a view separately after a publication has successfully opened on the
board. Looking at a list or detail, dismissing the preview, or failing to replace the
current scene does not count. The browser uses a random token scoped to the publication
and UTC day. The server defines the receipt day independently and excludes a valid signed-in
owner; anonymous and expired-session viewers can still record an opening. The count is
accepted openings with daily browser deduplication, not a claim about unique people.

A transaction locks the publication, inserts a receipt with unique key `(publication_id,
UTC day, token hash)`, and increments the total only for a new receipt. The hash is scoped
to the publication and day. Receipts store neither account identity nor IP; route rate
limits bound request volume. `catalog_view_receipts` keeps the current and previous UTC day,
with expired rows removed by the existing six-hour maintenance schedule. The total survives
receipt cleanup and unlisting and saturates at the largest safe JavaScript integer.

### Votes and comments

Migration `0006_taskbook_discussion.sql` creates `taskbook_targets`, `taskbook_votes`, and
`taskbook_comments`. A target is an existing built-in `LIBRARY` task or a catalog
publication; private scenes and arbitrary source/id combinations are refused. A catalog
target has a foreign key to its publication. Withdrawn publications keep their discussions.

Readers need no account. A valid optional session personalizes `myVote` and `canDelete`, so
discussion responses are always `private, no-store`. Contributions require a session and a
chosen public name. A unique `(source, target_id, user_id)` vote is replaced with like or
dislike, or removed; retrying never adds a second vote. Counts are computed from current
votes and non-deleted comments.

Comments have a client-generated id, canonical plain text, server time, and owner. Repeated
creation with the same id/owner/target/text returns the same comment; conflicting content is
refused. The author can delete their comment explicitly. Its text is erased while a
receipt remains, preventing a delayed create retry from resurrecting the comment. Comments
are not editable. Pages use descending date/id and a target-bound cursor; deletion of a
boundary comment does not break continuation. Account deletion removes votes and leaves
existing comments with an anonymous byline. Changing a name changes all comment bylines.

Catalog and discussion rate limits are independent from document synchronization and
ordinary share links. They protect snapshot growth, comment volume, and public reads while
leaving the teacher's local work available. The precise shapes, limits, and failure actions
are in [the contract](backend-api.md#public-profile).

### Private favourites

Migration `0007_taskbook_favorites.sql` adds `taskbook_favorites`, keyed by account and
taskbook address with a foreign key to `taskbook_targets`: the same registry decides what
may be marked, so a private scene id is refused here exactly as it is for a vote. The row
carries only the moment of the mark.

The list is private. It requires a session but no public name — nothing in it is signed in
front of another teacher — and every favourite response is `private, no-store`. No public
count, ordering, or metric exposes how many people marked a task.

`GET /api/favorites` returns the whole set in one answer rather than a page: the browser
needs every address at once to tell a marked card from an unmarked one anywhere in the
taskbook, and a few hundred short identifiers are smaller than one page of the metadata
they decorate. `PUT` and `DELETE` on one address are idempotent; repeating a mark neither
moves it nor counts against the limit. Removal accepts an address this release no longer
knows, so a mark left by a renamed exercise can always be cleared. The bound is
`FAVORITES_LIMIT` from `src/app/favorites.ts`, enforced inside the transaction that locks
the account row, and exceeding it gives `409 favorites-limit`.

`GET /api/catalog/favorites` is an ordinary catalog listing joined to the marks: the same
search, task and template filters, the same cursor shape bound to the query, ordered by the
mark instead of the publication date. A withdrawn publication the teacher marked stays in
that list, with its listing status, because a mark is a known address and known addresses
keep working.

## Limits, quotas, and rate

Byte limits live in one module, `src/app/cloudLimits.ts`, imported from there by the client,
the server, and the migration test; the same numbers are repeated in the database as `CHECK`
constraints. The SQL numbers are not duplicated blindly: `server/db/migrationLimits.test.ts`
reads the migration file and checks them against the constants, and identifier regular
expressions are checked not by text comparison but by matching decisions over a shared set
of examples.

| Value | Limit |
|---|---|
| `payload`, bytes UTF-8 | 1,048,576 (1 MiB) |
| `title`, bytes UTF-8 | 2,048 |
| `createdAt`/`updatedAt`, bytes UTF-8 | 64 |
| `revision` | integer `1…2,147,483,647` |
| `documentId` | `^[A-Za-z0-9_-]{1,128}$` |
| `shareId` | `^[A-Za-z0-9_-]{16}$` |
| request body | 2 MiB (Caddy and Fastify) |

The `payload` limit covers the product boundary with a wide margin: the measurement
benchmark — a closed convex 20-face prism with 40 vertices, all 780 pairs of constructions
and presentation, and a dense statement — takes up 147,313 bytes, i.e. it fits inside the
limit seven times over (`src/app/cloudLimits.test.ts`). This is a heavy, realistic document
within the product scope, not a formal maximum of the open format: the validator
deliberately does not cap the length of every text and array. An oversized document keeps
saving locally and exporting as a file; only the cloud write is rejected, before it ever
reaches the network, with an explanation.

Client-side validation is a courtesy; `413` is authoritative: the values can differ by a few
bytes if the validator has dropped an unknown field.

**Per-user quotas** (`server/documents/quota.ts`) are checked in the same transaction as the
write — otherwise two simultaneous writes would slip past them together. The rule guiding
their choice: **a quota is acceptable only where the teacher has a way to work through it.**

| Quota | Value |
|---|---|
| scenes | 500 |
| total `payload` bytes across live `documents` rows | 128 MiB |

Share-link and catalog snapshot bytes do not count toward the quota: unlisting does not
reclaim an immutable snapshot. Including those bytes in the limit would eventually block
scene saving without giving the teacher a way to free that space.
There is not a single impassable limit: every quota counts something the teacher can delete.

**The rate limit** (`server/rateLimit.ts`) is set per route group, not as one number for the
whole server. Authenticated writes use the account or session as their key; public reads
and view receipts use IP even when an optional session is present. Public limits allow a
classroom behind one school NAT, while account limits remain shared across that account's
devices. Exceeding it returns `429` with `Retry-After`.

## Anonymous service metrics

`POST /api/telemetry` accepts four fixed event codes and increments one daily aggregate row
in `telemetry_daily`. It receives no cookie (`credentials: omit`) and never reads a session.
With each event the client also sends a random browser token from local storage. The server
hashes it immediately and stores only `(day, browser_hash, country, region)` in
`telemetry_visitors`; no raw token, IP, account, task, scene, or timestamp reaches the
database. Every event from the same browser on one day leaves one row, which keeps the first
place known that day. Rows expire after 90 days through the ordinary in-process maintenance
run.

The place is resolved in memory from `request.ip` — the address Caddy forwards — by
`server/geo.ts`, which reads a city database in MMDB format named by `GEOIP_DATABASE`. The
image downloads DB-IP Lite (CC BY 4.0) for the month given by the `GEOIP_MONTH` build
argument and keeps it at that path; the file holds about 130 MB in the server's memory. The
server records only the country code and the source's English name of the first-level
region; the dashboard maps Russian region spellings to one Russian name. Without the
setting, or when the file is missing or unreadable, the server starts, logs a warning, and
stores visitors with an unknown place. No request ever leaves the machine for geolocation.
The anonymous `GET /api/locale` route shares this in-memory locator to choose the initial
interface language. It returns only the country code, bypasses account/session creation,
sets no cookie, and does not write telemetry. Its contract and fallback behavior are in
[backend-api.md](backend-api.md#anonymous-language-bootstrap).

Every application load of the cloud build calls `GET /api/auth/me`. A non-Russian browser
without an explicit language choice also calls `GET /api/locale` — before the start on the
first visit, after the page has loaded on later ones. So the API journal (see "Logs")
separates a day on which nobody came from one on which only the telemetry write failed.

The endpoint is best effort: the client sends each event once per loaded page and UTC day
and ignores a network failure. The offline build makes no request, and neither does an
automated browser or the operator's browser once it has shown the dashboard. The server
drops, with the same `204`, a request whose user agent is missing or belongs to a crawler,
link preview, or headless browser: each of those starts with empty storage and would add a
visitor per visit. The route allows 600 requests a minute per address, since a school's
classes share one, and a refused report is lost rather than retried.

A private dashboard at `/stereometry/#analytics` reads, through `GET /api/admin/telemetry`,
daily event totals and visitors for 7, 30, or 90 days, distinct visitors over all three
windows, visitors by place, and the period's last whole days against the same number of
days before them. The earlier half counts only when the table's recording migration in
`schema_migrations` ran before it began; visitors are compared for 7 and 30 days only,
because both halves of 90 days exceed the hashes' retention. The dashboard requires the ordinary
session of the one normalized address in `ADMIN_EMAIL`; leave that setting empty to disable
the route. The server returns `404` to every other account, and the client immediately
returns such a visitor to the ordinary application without rendering a dashboard page. The
service never exposes a public analytics endpoint. See D-095 and D-096.

## Logs

Fastify logs each request as JSON lines with the time, method, path and status. The `req`
serializer in `server/app.ts` keeps only the method and path, so an ordinary line carries no
client address, port or host, which D-095 would not allow in a journal kept for weeks.
`GET /api/health` has `logLevel: 'silent'`: the pinger and the container health check make
nearly all requests, and they would bury the rest. The only addresses in the log are the
explicit `ip` field of three rare security events in `server/routes/auth.ts` — the overall
sign-in limit being exceeded, a failed password sign-in, and an OAuth state mismatch — kept
because investigating abuse needs the source.

The `api` container writes to the host's journald (`tag: mathplatform-api`), not to a file
that Docker deletes with the container, so the log survives the re-creation that every deploy
performs. `infra/bootstrap.sh` installs a drop-in that bounds the journal at 200 MB and 30
days. To read a period, on the host (it may need `sudo`):

```
journalctl CONTAINER_NAME=mathplatform-api-1 --since '2026-10-01' --until '2026-10-02'
```

`docker logs mathplatform-api-1` shows the same lines.

## Database maintenance

Tombstone collection, session/account cleanup, and expired view-receipt and visitor-hash collection run on an in-process timer
(`server/maintenance/maintenance.ts`), not an external cron. Deployment is one container on
one machine, the same assumption under which migrations run at startup; an external cron
would add a second copy of the environment and a second way to learn about a failure. The
cost of this choice is known: moving to several instances would make maintenance run in each
of them — it would not break, but it would become redundant work and would need to be pulled
out into a separate command, exactly like the migrations.

The run happens every six hours, with the first one a minute after startup. Maintenance
**never throws**: a cleanup failure is a deferred space problem, not a reason to bring down a
server a lesson depends on; each part runs independently and logs its result. Tombstones are
collected in batches of 500 rows, with a per-run batch limit: deleting everything in one big
command would hold locks until the end of the transaction, and a teacher's write would have
to wait for all of it.

## File map

| File | Role |
|---|---|
| `.env.example` | the only client build variable: `VITE_CLOUD_ENABLED` |
| `src/cloud/config.ts` | the offline-build safeguard and the API address |
| `src/cloud/httpBackend.ts` | `CloudBackend` over `fetch`: conditional headers and code parsing |
| `src/auth/authService.ts` | sign-in with three providers, registration and its confirmation, sign-out, change notifications |
| `src/auth/passwordRule.ts` | the password length rule shared by the forms and the server |
| `src/auth/authRequest.ts` | `AuthUser`, `GET /api/auth/me`, and the early request started at module start |
| `src/auth/rememberedAuth.ts` | the remembered outcome on the device and the pure decisions on it (D-098) |
| `src/auth/useAuth.ts` | the `useAuth()` hook → `{ user, status }` |
| `src/app/cloud.ts` | the `CloudBackend` interface, the `CloudSync` exchange, `409` resolution |
| `src/app/cloudLimits.ts` | cloud write limits, shared by the client, the server, and `CHECK` |
| `src/app/cloudLimits.test.ts` | the measured heavy valid document and the payload budget margin |
| `src/app/repository.ts` | the scoped `SceneRepository`: IndexedDB cache, recovery, `outbox`, `rejected`, cursor |
| `src/app/useCloud.ts` | composing the exchange with the sign-in session; occasions that trigger an exchange |
| `src/app/saveState.ts` | what to show the user about the safety of their work |
| `src/app/share.ts` | creating and opening links: the state machine, the length limit, `shareId` |
| `src/ui/Account.tsx` | sign-in, public profile access, shared-link history, sync state and unsent items |
| `src/ui/TasksModal.tsx` | taskbook, saved problems, recovery, and catalog publication management |
| `src/testing/memoryCloud.ts` | an in-memory backend model: conditional writes, tombstones, the `409` matrix |
| `src/testing/cloudE2e.ts` | sign-in and cloud exchange fixture for the `cloud-e2e` build |
| `src/testing/memoryCatalog.ts` | direct catalog/profile/discussion fixture with validation and ownership |
| `server/index.ts` | the production entry point: configuration → database → migrations → port |
| `server/app.ts` | the Fastify factory: error shape, origin check, rate limit, routes |
| `server/config.ts` | server environment, checked once at startup |
| `server/requestOrigin.ts` | `403 forbidden-origin` for mutating requests |
| `server/rateLimit.ts` | counter keys and group limits |
| `server/errors.ts` | one error body shape for every code ≥ 400, localized per request |
| `server/requestLocale.ts` | supported `Accept-Language` selection for errors and password emails |
| `server/auth/oauthProviders.ts` | two providers behind a narrow interface; addresses and profiles |
| `server/auth/providerEnv.ts` | application secrets; an unconfigured provider does not fail startup |
| `server/auth/loginState.ts` | the `state`/PKCE/`next` cookie and a safe return path |
| `server/auth/session.ts` | issuing, reading, rotating, and cleaning up sessions |
| `server/auth/emailTokens.ts` | one-time letter tokens, with the pending password and browser binding of a registration |
| `server/auth/registrationBinding.ts` | the cookie that ties a registration letter to the browser that submitted the form |
| `server/auth/password.ts` | `scrypt` hashing and the password length check |
| `server/mail/letters.ts` | the three letters: set a password, confirm the address, account already exists |
| `server/auth/accounts.ts` | finding and creating an account by the `(provider, provider_user_id)` pair |
| `server/routes/auth.ts` | sign-in, callback, sign-out, `GET /api/auth/me` |
| `server/routes/scenes.ts` | the incremental list, writing and deleting scenes |
| `server/routes/draft.ts` | reading and writing the account draft |
| `server/routes/shares.ts` | share-link creation, public reading, the owner's private list |
| `server/routes/catalog.ts` | public profile, catalog discovery, publication, listing status, views |
| `server/routes/discussion.ts` | public taskbook discussions and authenticated contributions |
| `server/routes/favorites.ts` | the account's private marks: the whole set, one address at a time |
| `server/telemetry.ts` | fixed anonymous event validation, daily aggregate and visitor writes, the report, and the public best-effort route |
| `server/geo.ts` | country and region of a request address from the local city database |
| `server/catalog/record.ts` | catalog metadata/payload validation and query-bound cursors |
| `server/catalog/store.ts` | profiles, immutable catalog snapshots, listing state, transactional view receipts and collection |
| `server/catalog/discussion.ts` | allowed targets, votes, comment pages, idempotent creation and deletion |
| `server/catalog/favorites.ts` | the private marked set, its bound, and idempotent marking |
| `src/app/favorites.ts` | the mark model shared by both sides: set, pending changes, ordering, bound |
| `src/app/useFavorites.ts` | the scope's list, its account exchange, and the device transfer offer |
| `src/app/catalog.ts` | shared catalog/profile/discussion contract and limits |
| `src/cloud/httpCatalog.ts` | direct catalog HTTP client, response validation and failures |
| `server/documents/record.ts` | parsing a document write and cross-checking the envelope against the content |
| `server/documents/preconditions.ts` | `If-Match` / `If-None-Match` |
| `server/documents/store.ts` | conditional writes by `seq`, tombstones, cursor-based selection |
| `server/documents/quota.ts` | per-user quotas and refusal texts |
| `server/shares/shareRecord.ts` | parsing a `ShareRecord` and its limits |
| `server/shares/store.ts` | writing a snapshot with `sha256` deduplication, reading, listing |
| `server/maintenance/maintenance.ts` | the maintenance schedule inside the server process |
| `server/maintenance/tombstones.ts` | tombstone collection and marking the horizon |
| `server/db/migrate.ts` | numbered `.sql` files and a minimal idempotent runner |
| `server/db/migrations/*.sql` | the account/document/share schema, catalog publications and receipts, taskbook targets/votes/comments, private favourites |
| `server/db/pgDatabase.ts` | the production `Database` implementation over `pg` |
| `server/testing/pgliteDatabase.ts` | the same `Database` over PGlite for tests |
| `server/testing/harness.ts` | a database with migrations and an app instance for integration tests |

## Tests

**Server tests are integration tests against real PostgreSQL.** The database is brought up
through PGlite — the same PostgreSQL, compiled to WASM — so `CHECK` constraints, partial
unique indexes, triggers, and transactions all work for real, and a test checks exactly the
schema that ships to production. The app is created by the factory and queried through
`app.inject()`, with no free port and no waiting on a socket. One database instance is
brought up per file; isolation between tests is table cleanup — a transaction with a rollback
does not fit this role, because the server code opens its own transactions.

Covered: access with no session and to someone else's library, the shape and limits of a
write, an invalid document, exceeding a quota, the rate limit triggering, session rotation
and pinning, `state` forgery, snapshot immutability, public and owner reading of
publications, database maintenance, and the entire `409` matrix — including that very race
between two devices. A comparison of how complete this set is against the protection that
existed before the custom server is a table at the end of [the contract](backend-api.md).

**Client exchange tests** use `MemoryCloudBackend` (`src/testing/memoryCloud.ts`) — a model
of the contract that is able to **refuse**: conditional writes by `seq`, tombstones, the
incremental list, an idempotent retry, and the `409` matrix. A backend that accepted any
write would stop being an honest model at exactly the point the server was built for.
Refusal messages deliberately match the server's: a test reads the same text a person will
see.

**Catalog fixture tests** use `MemoryCatalogBackend` (`src/testing/memoryCatalog.ts`).
It preserves the direct API's ownership, explicit-name requirement, normalized validation,
idempotency, listing lifecycle, stable query-bound pages, daily view deduplication, and
comment deletion receipts. `src/testing/memoryCatalog.test.ts` compares normalization and
refusals with the server validators and exercises continuation after a cursor row disappears.
Rate-limit scheduling and receipt cleanup are covered by the server integration tests.
`server/db/catalogMigration.test.ts` also upgrades populated share data and verifies that
existing shares remain undiscoverable and existing profiles remain unnamed.

**The browser run of the cloud interface** —
`npm exec playwright test --config playwright.cloud.config.ts` — builds a separate
`cloud-e2e` mode into `dist-cloud-e2e`, without overwriting the production `dist`. The UI,
the scoped IndexedDB, and `CloudSync` remain real; the external boundaries are
replaced — sign-in and the online data backends (`CloudBackend` and `CatalogBackend`). Two independent compile-time conditions (the
`cloud-e2e` mode and `VITE_CLOUD_E2E=true`) keep the seam from activating in an ordinary
build.

**The ordinary browser run** (`npm exec playwright test`) builds the page without the cloud
and checks, among other things, the offline safeguard: `dist/app.html` opens over `file://`,
there is no sign-in interface, and “Online” in sharing is disabled.

The general testing rules are in `AGENTS.md` and the
[automated testing rules](testing/automation.md).

## Not done

The deployment infrastructure is written and works ([`infra/README.md`](../infra/README.md)):
a compose setup with Caddy, PostgreSQL, and one image with the client and server built
together, daily encrypted backups to Yandex Object Storage with read verification and a
restore drill. Automatic rollout requires the `DEPLOY_*` secrets, `YC_CI_KEY`,
`YC_REGISTRY_ID`, and `DEPLOY_ENABLED=true` in GitHub; until then the image is built on the
machine. An external uptime monitor still needs to be configured for both the public page
and `/api/health`. CI today runs the type check, unit and integration tests (on PGlite), the
build, and the browser suite; there is no separate job yet against the server in a container
with real PostgreSQL. There is no account deletion, neither in the interface nor in the
contract — only the schema's behavior for when it appears.
