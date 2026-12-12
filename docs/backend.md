# Custom backend: sign-in, cloud saves, sharing, and the taskbook

The cloud is an **optional online layer** on top of an app that is local-first, not
its foundation. A build without the flag has no sign-in interface, “Online” in sharing is
disabled, and no request to `/api` is ever made. The cloud is turned on by one explicit
build flag, `VITE_CLOUD_ENABLED=true` (`src/cloud/config.ts`), not by the presence of a key
in the environment.

When the flag is set, the board is served by a backend the project owns, on the same
origin. Caddy serves static files and proxies `/api/*` and `/stereometry/community/*` to Fastify, which writes to
PostgreSQL. There are no cross-domain requests, so there is no CORS, no preflight, and no
credentials in the browser: the session lives in an `HttpOnly` cookie, and the client never
reads it.

`server/community.ts` serves uncached lists, original statements and paged sitemaps under the same public listing predicate, so withdrawal removes discovery while known API links keep working.

The full shape of requests, response codes, and the client's required reaction are in
[the contract](backend-api.md). This document describes the design: what the system is made
of, why it is built this way, and where things live.

## Stack and environment

| Layer | What |
|---|---|
| Host | one VPS in the EU, Docker Compose |
| TLS and static files | Caddy serves `dist/` with compression and revalidation, proxies the API and live publication pages and limits request bodies |
| API | Node 22 + Fastify + TypeScript, a single build file (`tsup`) |
| Database | PostgreSQL 17, migrations applied on server start |
| Sign-in | password by email address, Google, or Yandex ID — one account per address |
| Logging | pino JSON; the API journal is kept by the host's journald |

The server and the client live in one package and import the same code: `parseDocument`
(`src/app/persist.ts`), the document wire encoder and the limits (`src/app/cloudLimits.ts`). This is the main argument
for TypeScript on the server — one document validator for both ends, not two copies that
drift apart. Workspaces are deliberately not introduced: pulling the core out into a
separate library is a task of its own, with its own questions about a public API.

**The page is revalidated, never assumed fresh.** The three start documents name hashed
files under `assets/`, so the build is exactly as stale as those documents. Caddy answers
them with `Cache-Control: no-cache` (`infra/Caddyfile`): store the page, but ask before
reusing it. With the file server's ETag an unchanged page costs a conditional request and a
`304`. Without that header a browser is free to invent a lifetime from the file's age, and a
teacher keeps the build they first opened until a hard reload — the service worker does not
rescue them, because its own network-first `fetch` reads through the same HTTP cache. The
hashed files are the opposite case: a year-long `immutable` lifetime, and an unknown name
under `assets/` is a `404`, never the page, so that a stale page cannot receive HTML as a
script. The publisher installs assets before the HTML and keeps retired hashes for 30 days so
restored tabs can finish loading across deployments. The page and the files listed in
`precache.json` live in Cache Storage (`public/sw.js`), which no cache header governs. The
worker gives the network three seconds and then serves the stored page, if there is one,
while the request keeps running to refresh it (D-089).

Already-open pages check the build's adjacent `version.json` with `cache: no-store` and
offer an explicit reload when its build ID differs from the embedded one. Vite generates
both together; deploy the entire build directory, including this manifest. This is a
static-file request, independent of cloud configuration and the API. The service worker
never caches the manifest. See the hosted-update flow in
`architecture/state.md` for polling, postponement and draft-preservation behavior.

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

**Registering the provider applications** happens in each provider's own console, outside this repository, and
yields the `OAUTH_<PROVIDER>_CLIENT_ID`/`_CLIENT_SECRET` pair. Both consoles require a privacy policy and terms
link before the app is open to everyone; they are static pages in `public/legal/` routed by `infra/Caddyfile`
(`/privacy`, `/terms`, English `/privacy/en`, `/terms/en`), outside the application build, and the
sign-in form links to both.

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

**A typed password does not take effect until the mailbox is proven.** *Register* sends the address and password, but
the password's hash waits in the one-time `email_tokens` row of the letter, together with the hash of a random secret
that the same response sets as an `HttpOnly` cookie (`register_binding`). `POST /api/auth/confirm` applies the
password only when the link is opened with that cookie, so it takes both the mailbox and the browser that submitted
the form; opened elsewhere it answers `409 confirm-elsewhere` without spending the token and the client sets a new
password through `reset`. Registering with an address that already has a verified account stores nothing and the
response is identical to the new-address case. The password length rule (at least 6; a length, not character
classes) is shared with the form (`src/auth/passwordRule.ts`) and never checked on sign-in, so a rule change cannot
lock anyone out. Exact shapes: [the contract](backend-api.md#authentication).

**There are three emails** ("Set your password", "Confirm your email address", "You already have an account";
`server/mail/`), with the sender name `MathPlatform`, request-language text, and branding and return paths
selected from the fixed subject list in the [auth contract](backend-api.md#password-sign-in). The server needs SMTP
configuration or an in-memory mailer injected by the test harness to offer registration and recovery. One-time links live in
`email_tokens`, which stores only the token's `sha256` (a database dump must not yield a working link); a link is
valid for an hour and an account has at most one valid token.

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

The client side of sign-in is `src/auth/authService.ts` (the only place that knows how sign-in works on the
outside) and `useAuth()`, which returns `{ user, status }` (`unavailable | loading | signed-in | signed-out`). The
server's answer is the only authority on the session: `src/main.tsx` starts `GET /api/auth/me` at workspace startup
(`src/auth/authRequest.ts`, free of `messages.ts` so it does not wait for the interface language), and the device
remembers the last authoritative outcome (`src/auth/rememberedAuth.ts`) so the application opens with it and the
answer then reconciles it (D-098, D-077). A form sign-in has no page load to carry its result, so those functions
re-read `/api/auth/me` themselves; a failed re-read is an error, not a quiet "signed out".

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
`outbox` in the same transaction as the work itself. Signing in, reconnecting, saving, opening the
library or requesting a sync triggers the exchange in `src/app/cloud.ts`.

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
| the scene was changed on another device | preserve the remote version once under a free title and upload the local version with the latest server precondition |
| the scene was deleted there while it is being edited here | keep the remote deletion and record the local edit and its upload as an independent scene in one local transaction |
| the draft was changed by another device | the other branch goes to recovery (`preserveDraftRecovery`), then **one** retry per exchange; when the pull or the `409` sets it aside (once per cloud draft), the teacher is told and offered the other version (“Open the other version”), which opens through the ordinary replace confirmation |
| the scene was changed there while it is deleted here | the cloud version goes to recovery (`preserveSceneRecovery`), the deletion is carried out, **one** retry per exchange |

Both deletion rows follow one rule: **an explicit confirmed deletion is the teacher's
decision, an edit is not.** So deletion wins in both directions, but the work it caught never
disappears silently.

The "one retry per exchange" limit is mandatory: without it, two devices open at the same
time fall into a livelock over autosaves. The budget is counted for the whole exchange and
shared by scene updates, draft updates and scene deletions.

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

Catalog tables hold owner, title, description, server publication time, derived task/template codes, listing status
and view total; the snapshot references the existing content-addressed `share_payloads`, so catalog publication and
ordinary sharing reuse one canonical body. No migration enumerates or publishes existing shares. Each new snapshot
is validated with `parseDocument` and the same 1 MiB limit. The snapshot, title, description, original date and
derived filters are immutable in SQL; creating the same id with the same owner and content is idempotent, and a
collision with different content rolls back the write and any orphaned payload. Updating a prepared scene requires a
new explicit publication.

Listing is independent from the snapshot: the owner can unlist and relist while the `#p` address keeps opening, and
neither action resets date, views, votes or comments. The owner list includes withdrawn entries, the public list
only listed ones. Account deletion at the database level nulls the owner and unlists the entry (no deletion
endpoint exists). Discovery fetches bounded metadata pages: literal-substring search over title, description or
current author name, optional task and template filters, order by original date and id descending, and a cursor
bound to the query and owner scope, so removing the last visible row does not restart pagination.

### Accepted openings

The browser reports a view separately after a publication has opened on the board (previewing or declining does not
count), with a random token scoped to the publication and UTC day. The server defines the receipt day itself and
excludes a valid signed-in owner. One transaction locks the publication, inserts a receipt keyed by
`(publication_id, UTC day, token hash)` and increments the total only for a new receipt; receipts store neither
account nor IP, only the current and previous day are kept (removed by the six-hour maintenance), and the total
survives cleanup and unlisting. The count is accepted openings with daily browser deduplication, not unique people.

### Votes and comments

A discussion target is an existing built-in `LIBRARY` task or a catalog publication (`taskbook_targets`); private
scenes and arbitrary source/id pairs are refused, and withdrawn publications keep their discussions. Readers need no
account; a valid optional session personalizes `myVote` and `canDelete`, so discussion responses are
`private, no-store`. Contributions require a session and a public name. A vote is unique per
`(source, target_id, user_id)` and is replaced or removed, never duplicated by a retry. Comments have a
client-generated id and canonical plain text; repeating a creation returns the same comment, conflicting content is
refused, deletion erases the text but keeps a receipt so a delayed retry cannot resurrect it, and comments are not
editable. Pages use descending date/id and a target-bound cursor. Account deletion removes votes and leaves comments
with an anonymous byline. Rate limits are independent from document sync and ordinary share links, so they protect
snapshot growth and comment volume while the teacher's local work stays available
([the contract](backend-api.md#public-profile)).

### Private favourites

`taskbook_favorites` is keyed by account and taskbook address with a foreign key to `taskbook_targets`: the same
registry decides what may be marked. The list is private (a session, no public name; every response
`private, no-store`; no public count or ordering exposes how many people marked a task). `GET /api/favorites` returns
the whole set in one answer because the browser needs every address at once to tell a marked card from an unmarked
one. `PUT` and `DELETE` on one address are idempotent, removal accepts an address this release no longer knows, and
the bound `FAVORITES_LIMIT` (`src/app/favorites.ts`) is enforced inside the transaction that locks the account row
(`409 favorites-limit`). `GET /api/catalog/favorites` is an ordinary catalog listing joined to the marks and ordered
by the mark; a withdrawn publication stays in it with its listing status.

## Limits, quotas, and rate

The numbers are in [the contract](backend-api.md) ("Limits and quotas"). Byte limits live in one
module, `src/app/cloudLimits.ts`, imported from there by the client, the server, and the migration
test; the same numbers are repeated in the database as `CHECK` constraints. The SQL numbers are
not duplicated blindly: `server/db/migrationLimits.test.ts` reads the migration file and checks
them against the constants, and identifier regular expressions are checked not by text comparison
but by matching decisions over a shared set of examples.

The `payload` limit covers the product boundary with a wide margin: the measurement benchmark — a
closed convex 20-face prism with 40 vertices, all 780 pairs of constructions and presentation,
and a dense statement — takes up 147,313 bytes, i.e. it fits inside the limit seven times over
(`src/app/cloudLimits.test.ts`). This is a heavy, realistic document within the product scope,
not a formal maximum of the open format: the validator deliberately does not cap the length of
every text and array. An oversized document keeps saving locally and exporting as a file; only
the cloud write is rejected, before it ever reaches the network, with an explanation.

Client-side validation is a courtesy; `413` is authoritative: the values can differ by a few
bytes if the validator has dropped an unknown field.

**Per-user quotas** (`server/documents/quota.ts`) are checked in the same transaction as the
write — otherwise two simultaneous writes would slip past them together. The rule guiding
their choice: **a quota is acceptable only where the teacher has a way to work through it.**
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

The shared API receives credential-free reports from both projects at the project paths under
`/api/telemetry`. `server/telemetry.ts` checks the fixed event vocabulary, filters automated
user agents and writes project-scoped daily totals, visitor hashes with coarse location and
independently scoped action hashes in one transaction. Stereometry stores the opening language
with its opening action hash and counts manual language changes in a separate hash namespace.
The in-process maintenance expires all analytics hashes after 90 days. Older Stereometry clients keep their
original endpoint and their edit, solution and link totals remain in historical series. D-095.

`server/geo.ts` resolves country and region in memory from `request.ip` using `GEOIP_DATABASE`
(DB-IP Lite, CC BY 4.0, downloaded by the image build, about 130 MB in memory). The same
locator answers `GET /api/locale`. With no readable database the server logs a startup warning
and records an unknown place. See the [API contract](backend-api.md#anonymous-telemetry).

`server/telemetryReport.ts` reads one database snapshot for both projects' daily and period
totals, distinct and returning browsers, participation by action, geography, Stereometry
language metrics and complete-day comparisons on the database's UTC calendar.
The dashboard at `#analytics` reads those aggregates via `GET /api/admin/telemetry/projects`.
The single `ADMIN_EMAIL` operator uses the ordinary account session. D-096. Release this shared
API and its startup migration before the hosted clients. `/api/telemetry/motion` uses the
existing `/api/*` proxy to the shared Stereometry service. A static rollback can keep using
the updated API through the legacy endpoints. The database migration is forward-only.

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

`server/` is one Fastify process: `index.ts` takes the configuration through the database and
migrations to the port, and `app.ts` is the app factory (error shape, origin check, rate limit,
routes). `routes/` holds one file per contract area; `auth/`, `documents/`, `shares/`,
`catalog/`, `mail/` and `maintenance/` hold the logic behind them; `db/` has the numbered `.sql`
migrations with a minimal idempotent runner and the production `Database` over `pg`; `testing/`
has the same `Database` over PGlite and the harness that tests use.

The client side of the cloud is `src/cloud/` (HTTP backends), `src/auth/` and `src/app/cloud.ts`
(`CloudBackend`, `CloudSync`); what the client and the server share is `src/app/persist.ts`
(`parseDocument`), `src/app/cloudLimits.ts`, `src/app/catalog.ts` and `src/app/favorites.ts`; the
test doubles are in `src/testing/`.

## Tests

**Database and API tests** (`npm run test:integration`) run against real PostgreSQL, brought up through PGlite (the same database
compiled to WASM), so `CHECK` constraints, partial unique indexes, triggers and transactions work for real. The app
is created by the factory and queried through `app.inject()`; one database per file, isolation by table cleanup (a
rollback does not fit, since server code opens its own transactions). They cover access without a session and to
someone else's library, write shape and limits, quotas, rate limiting, session rotation, `state` forgery, snapshot
immutability, public versus owner reading, maintenance and the whole `409` matrix.

**Client doubles must be able to refuse.** `MemoryCloudBackend` reproduces conditional writes by `seq`, tombstones,
the incremental list, idempotent retry and the `409` matrix with the server's own refusal texts; a backend that
accepted any write would stop being an honest model exactly where the server was built to refuse.
`MemoryCatalogBackend` does the same for the direct catalog API, and its test compares normalization and refusals
with the server validators. The cloud interface is also driven in a real browser by
`npm exec -- playwright test -c playwright.cloud.config.ts` (a separate `cloud-e2e` build, see «What each layer checks» in
[automation.md](testing/automation.md)); the ordinary browser run builds without the cloud and checks the cloud-less
safeguard (no sign-in interface, "Online" in sharing disabled). General rules:
[automated testing](testing/automation.md).

## Deployment

Deployment, the daily encrypted backups with their restore drill and the secrets that switch on the
automatic rollout are described in [`infra/README.md`](../infra/README.md).
