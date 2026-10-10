# HTTP contract of the custom backend

The server for this contract is written and covered by tests, and the client has been
switched over to it. The former Firebase cloud layer has been removed from the project
entirely.

This document covers `CloudBackend` (`src/app/cloud.ts`), `CatalogBackend`
(`src/app/catalog.ts`), and sign-in, and is written so that the server and the client can be written against it
independently of each other: for every request it specifies the body shape, the required
headers, every response code, and the client's required action.

## General

**Transport.** Everything is under `/api`, on the same origin as the static files: Caddy
serves `dist/` and proxies `/api/*` to Fastify. There are no cross-domain requests, so there
are no CORS headers, no preflight, and no `Authorization`. The response to any cross-domain
request is an ordinary browser refusal; the server knows nothing about such requests.

**Session.** The `session` cookie, with attributes `HttpOnly; Secure; SameSite=Lax; Path=/`.
The value is 32 opaque random bytes in base64url; the database stores only its `sha256`
(`sessions`). The lifetime is 30 days, sliding: `expires_at` is extended no more than once a
day on any request with a working cookie. The client neither stores nor reads credentials
(`HttpOnly`), so the browser holds neither a token nor any logic to refresh one.

**CSRF.** `SameSite=Lax` already cuts off cross-site `POST`/`PUT`/`DELETE` requests carrying
the cookie. In addition, any mutating request must arrive either with `Origin` equal to the
platform's own origin, or with `Sec-Fetch-Site: same-origin`. Otherwise: `403
forbidden-origin`. There is no separate CSRF token.

**Content-Type.** Requests with a body accept only `application/json; charset=utf-8`; any
other type gets `400 unsupported-content-type`. Responses are always `application/json;
charset=utf-8`, except for `302` sign-in redirects and `204`. A `204` response body is
empty.

**Body size.** A hard limit of 2 MiB per request, in both Caddy and Fastify. This value is
deliberately not equal to the `payload` limit: it covers the document together with its
envelope, with a margin. Exceeding it gives `413`; when the proxy layer cuts the connection,
the client gets a `413` with no JSON body and must treat it the same way.

**Unknown path.** Any path under `/api` not described here gets `404 not-found` with a JSON
error body. The server never serves HTML or the `index.html` SPA under `/api`: client-side
response parsing must never run into HTML instead of JSON. A method not described for an
existing path gets `405 method-not-allowed` with an `Allow` header; the client never
receives this response — it exists for diagnostics.

**Language.** The application sends `Accept-Language: ru|en` on authentication, cloud and
problem-library requests. The server honors supported language tags and quality weights;
legacy requests without a supported preference keep Russian responses. Error responses
include `Vary: Accept-Language` and `Cache-Control: no-store`. Error codes and document
content remain language-independent; password emails use the request language. English
email links include `?lang=en`, with the secret token still confined to the fragment.

**Error shape.** The same for every code ≥ 400:

```json
{ "error": { "code": "payload-too-large", "message": "This work is too large for cloud storage…" } }
```

- `code` — a stable machine string from the code table below, `kebab-case`. The client
  makes decisions only based on the pair "HTTP status + `code`".
- `message` — ready-made product text in the request language, shown to the teacher verbatim. This is a
  transport requirement, not a wish: `CloudSync` puts the thrown exception's `error.message`
  into `CloudStatus.error` (the `message` function in `src/app/cloud.ts`) and into
  `OutboxOperation.lastError` via `markOperationFailed`, and from there the text reaches
  `DocumentDurability.error` and the interface. The message is written in complete
  sentences, with no codes, no identifiers, and no phrase like "server error"; it says what
  happened to the teacher's work and what to do next.
  Permanent refusals also retain their code and request language in the local rejected
  queue. After a manual interface-language switch, the client displays the corresponding
  localized recovery advice; it keeps the original server text in the stored diagnostic.
- `details` — an optional array of `{ path, message }` in the shape of `DocumentIssue`
  (`src/app/persist.ts`). Populated only for `400 invalid-document`, intended for logs and
  tests, not for display.
- `409` adds a `current` field to the body (see below). There are no other top-level fields.

**Units.** All byte limits are UTF-8 bytes, as in `src/app/cloudLimits.ts`
(`utf8ByteSize`); in the database they correspond to `octet_length` on a UTF-8 database.

**Time.** A document's `createdAt`/`updatedAt` are strings from the device; the server
neither interprets nor rewrites them: sorting and conflict resolution run on them. Server
time is recorded separately (`synced_at`) and is never sent back out.

## Anonymous language bootstrap

### `GET /api/locale`

No session, body or credentials are required. The response is `200` with
`{ "country": "RU" }`, where `country` is an ISO 3166-1 alpha-2 code or `null` when the
server’s local database cannot resolve the connection. The response contains no region,
address, visitor marker or account information, sets no cookie and carries
`Cache-Control: private, no-store`. The lookup does not record a visit or call an external
service. The client performs it only for the cloud build when an explicit choice and
Russian browser preferences have not already decided the language. It keeps the result and
uses it on the next open without waiting, repeating the request after the page has loaded. A lookup failure or
startup timeout falls back to browser preferences. The country-selection rule lives in
`src/i18n/locale.ts`, not in the API.

## Anonymous telemetry

### `POST /api/telemetry`

The cloud build may send a best-effort aggregate increment. The credential-free body names
one of the four events and one random UUID from browser local storage:

```json
{ "event": "application-opened", "browserId": "96311f90-8d5f-4f16-afc2-fd0269db5c3f" }
```

`browserId` may be omitted — by an old client, or by a browser that keeps no local
storage; the event then counts in its total but adds no visitor. The server accepts no other
keys. It increments the event total, hashes the browser id, and inserts its daily visitor
row with the country and region resolved from the request address. A raw browser id,
account, session, IP address, cookie, task or scene identifier, timestamp, and free text are
neither stored nor returned. The visitor row expires after 90 days.

A request whose `User-Agent` is missing or names a crawler, link preview, or headless
browser receives the same `204` and changes nothing.

The route requires the same-origin headers required by every mutation. It returns `204` on
acceptance and does not expose the resulting aggregate. `400 invalid-telemetry` means the
body was not exactly allowed. `403 forbidden-origin` and `429 rate-limited` follow the
general rules. The client ignores every failure and never retries in a way that delays
teacher work.

### `GET /api/admin/telemetry?days=7|30|90`

This private read route is enabled only when the server has `ADMIN_EMAIL`. It requires a
normal session for that exact normalized address; all other callers receive `404`. The
client returns those visitors to the ordinary application without rendering the dashboard,
so the route does not become an account feature or a public statistics API. Its response is
`private, no-store` and has this shape:

```json
{
  "days": 30,
  "rows": [{ "day": "2026-09-22", "event": "application-opened", "count": "41" }],
  "visitorWindows": [{ "days": 7, "visitors": 84 }, { "days": 30, "visitors": 212 }, { "days": 90, "visitors": 468 }],
  "dailyVisitors": [{ "day": "2026-09-22", "visitors": 23 }],
  "places": [{ "country": "RU", "region": "Tatarstan Republic", "visitors": 12 }, { "country": null, "region": null, "visitors": 1 }],
  "comparison": {
    "current": { "from": "2026-08-23", "to": "2026-09-21" },
    "previous": { "from": "2026-07-24", "to": "2026-08-22" },
    "values": [
      { "metric": "visitors", "current": 197, "previous": 164 },
      { "metric": "application-opened", "current": 1022, "previous": null }
    ]
  }
}
```

`rows` are the event totals of the requested period; `count` is a decimal string.
`visitorWindows` always holds the distinct hashed browser tokens of the last 7, 30, and 90
UTC days including today, whatever `days` is. `dailyVisitors` and `places` cover the
requested period: `places` counts each visitor once, at the latest place known for them, so
its sum equals the period's distinct visitors. `country` is an ISO 3166-1 alpha-2 code and
`region` is the location database's English name; either may be `null` when unknown, and
`region` is `null` whenever `country` is. No raw identifier, hash, account, session, IP, or
request timestamp is returned.

`comparison` sets the last `days` whole UTC days, ending yesterday, against the `days` days
before them; both ranges are inclusive. `values` holds `visitors` (distinct browsers in each
range) when both ranges lie within the 90 retained days — for 7 and 30 — and then every
event code in the fixed order. `previous` is `null` when the record did not cover the whole
earlier range.

Omitting `days` selects 30 days; other values receive
`400 invalid-telemetry`.

## Authentication

Three ways to sign in: a password by email address, `google`, `yandex`. Any other
`:provider` gets `400 unknown-provider`. Both providers use authorization code + PKCE, with
the code-for-token exchange happening only on the server.

Account identity is a verified email address (D-065): methods that share an address
verified by both sides lead into the same account.

### `GET /api/auth/:provider`

The start of sign-in. Response: `302` to the provider's consent page. Before the redirect,
the server sets two short-lived cookies:

| Cookie | Content | Attributes |
|---|---|---|
| `oauth_state` | 32 random bytes in base64url, the same value used as `state` in the provider's address | `HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=600` |
| `oauth_verifier` | the PKCE code_verifier (43-128 characters); the address carries `code_challenge` = base64url(sha256(verifier)), `code_challenge_method=S256` | the same |

`SameSite=Lax` is mandatory here: the return from the provider is a top-level `GET`
navigation, and under `SameSite=Strict` the cookie would not arrive and sign-in would break.
`Path=/api/auth` keeps them from riding along on ordinary requests. Both cookies are deleted
in the callback regardless of the outcome.

The optional `?next=<path>` parameter is remembered in the `oauth_next` cookie with the same
attributes and is applied in the callback only if it is a same-origin path starting with
`/`. Any other value is silently ignored — an open redirect is not acceptable.

### `GET /api/auth/:provider/callback`

Parameters from the provider: `code`, `state`, or `error`. Handling:

1. The `state` from the address is compared against the `oauth_state` cookie in constant
   time. A mismatch, absence, or expired cookie means the session **is not created**, the
   sign-in cookies are deleted, and the event is logged (provider, IP, reason). Response:
   `302` to `/?auth=failed`, or, with `Accept: application/json`, `400 oauth-state` (this
   branch exists for integration tests). A forged `state` leaves no partial state behind;
   the navigation lands on `/stereometry/?auth=failed`.
2. `?error=access_denied` — the teacher declined consent. This is not an error: the sign-in
   cookies are deleted, the response is `302` to `/stereometry/?auth=cancelled`, and nothing
   alarming is logged. The client opens the account window and shows “Sign-in canceled” as plain text, not as a failure. Any other `error` from the provider gets
   `302` to `/stereometry/?auth=failed`.
3. `code` is exchanged for the provider's token on the server, with the `code_verifier` from
   the cookie. A failed exchange or a response with no identifier gets `302` to
   `/stereometry/?auth=failed`, with `500` logged.
4. The `identities` row is looked up by identifier, as the pair `(provider,
   provider_user_id)`. If found — sign-in to that account. If it is free but the request
   arrived with a working session, this is adding a sign-in method to the current account:
   the link is made to the session's account regardless of address, because the session and
   the provider's consent both prove ownership. Otherwise the **email address** decides: if
   the provider reports it as verified and we already have that address, the identity is
   linked to that account (D-065). An account that has not verified its address loses it
   entirely: it is marked verified, and the account's `password_hash` and all previous
   provider links disappear — they were set up on someone else's mailbox, and nobody proved
   ownership of them. Otherwise a new account is created. A provider that does not verify
   the address never merges with anything.
5. The session is rotated: if a `session` cookie is presented, its row is deleted; a new one
   is created with a new token. This closes session fixation.
6. `302` to `/stereometry/` or to the saved `next`; `Set-Cookie: session=…`; the sign-in
   cookies are deleted. A failed return lands on `/stereometry/?auth=failed` (or
   `?auth=cancelled` on a declined consent) — the client shows this in the account window: a
   failure in red, a cancellation as plain text. It is the full path, not `/`, because Caddy
   redirects the root with a static address and the query string would be lost there
   (`server/appPath.ts`).

There is nothing to update on a repeat sign-in: besides the address, the `users` row carries
no field coming from the provider. The narrowest scope that still yields an identifier and
an address is requested (`scope` in `server/auth/oauthProviders.ts`): neither a name nor an
avatar is requested. The address is needed because it is the account's identity.

### Password sign-in

| Route | Body | Response |
|---|---|---|
| `POST /api/auth/register` | `{ email, password }` | `204` + `register_binding` cookie |
| `POST /api/auth/confirm` | `{ token }` | `204` + session cookie, or `409 confirm-elsewhere` |
| `POST /api/auth/send-link` | `{ email }` | `204` |
| `POST /api/auth/login` | `{ email, password }` | `204` + session cookie |
| `POST /api/auth/reset` | `{ token, password }` | `204` + session cookie |
| `POST /api/auth/password` | `{ current, next }` | `204` |
| `DELETE /api/auth/:provider` | — | `204`, or `409 last-way-in` |

**Password rule.** A new password is at least 6 and at most 200 characters, counted in
characters rather than UTF-16 units; nothing else is required. It is checked on `register`,
`reset` and `password`, and never on `login`, so that a change of the rule cannot lock anyone
out. A shorter or longer password is `400 weak-password`.

**`register` creates an account whose password waits for the address to be confirmed.** The
address and the password are validated (`400 bad-email`, `400 weak-password`), and then the
answer is always `204` whatever the state of the address, with the same cookie. For a new
address, or one held by an account that has not verified it, the server creates the account
row if needed, stores the `scrypt` hash of the typed password **in the one-time token, not in
the account**, together with the `sha256` of a random secret, and sets that secret as the
cookie `register_binding` (`HttpOnly`, `SameSite=Lax`, `Secure` over https, `Path=/api/auth`,
`Max-Age` equal to the token's hour). The letter “confirm your address” carries the link
`#confirm=<token>`. For an address whose account is already verified nothing is stored: the
password typed into the form is never applied to an existing account, a random secret is set
in the cookie all the same, and the letter says an account already exists and carries an
ordinary recovery link `#reset=<token>`. Issuing a token replaces the account's earlier ones.

**`confirm` applies the pending password in the browser that registered.** It needs three
things: a valid token that carries a pending password, the `register_binding` cookie whose
`sha256` equals the stored binding, and an account that is still unverified. Then, in one
transaction, the token is spent, the address is taken over (any earlier password and provider
links of the unverified account disappear) and the pending hash becomes the password; every
session of the account is invalidated, a new one is issued, and the binding cookie is
cleared. An unknown or expired token is `400 reset-token`. A valid token that cannot be
confirmed here — no cookie, another browser's cookie, a plain recovery token, or an address
that became verified in the meantime — is `409 confirm-elsewhere`, and the token is **not**
spent: the client shows a password form and sends the new password to `reset` with the same
token. The pending password is then discarded, so a password typed by whoever filled in the
form is activated only for someone who controls the mailbox and used that browser (D-029).

**`send-link` is the entry point of password recovery.** The person names an address and
receives a link that lets them set a password; no password is accepted. An unfamiliar address
still creates an account (with no password and unverified) and receives the same kind of
letter, a familiar one receives a recovery link.

**A password is not accepted at `send-link`.** If whoever filled in the form could set it,
then the real owner following the link would **legitimize** someone else's password: the
server cannot tell the address's owner apart from whoever entered someone else's address
(D-065). `register` takes a password only because of the browser binding above.

**The response of `send-link` and `register` is always `204`** — whatever the address's
state. Otherwise the form turns into a way to find out whether a given person has an account
here. The difference travels in the email, seen only by the mailbox owner: the subject line,
after the fixed brand prefix `MathPlatform · Solid geometry:`, is “set your password”,
“recover your account” (`send-link`), “confirm your email address” or “you already have an
account” (`register`).

**`reset` is one link for every letter that carries `#reset=`** — recovery, the first
password of an account created by `send-link`, and registration opened outside the browser
that registered. The token is spent in the same request that checks it, so following the link
again does nothing. Password strength is checked **before** the token is spent, so a failed
attempt does not burn the link. It takes the address away from whoever has not proven
ownership: their password and provider links disappear. It invalidates **every** session on
the account and issues a new one. A pending password on the token is ignored and discarded.

**`DELETE /api/auth/:provider`** unlinks a sign-in method and refuses if none would remain
afterward (`409 last-way-in`). What is counted is exactly what remains: an account can have
two records for the same provider — a work one and a personal one — and removal takes both
out at once. An account with no password and no links becomes unreachable, while its library
stays behind. This route exists because otherwise linking would be irreversible — clicking
“link” in the wrong account would permanently redirect the teacher's button into
someone else's library.

**`password`** likewise invalidates every session and issues a new one in its place: a
password change is usually started because someone else has gained access. An account
created through a provider has no password — `current` is not asked there.

**Failure codes.** `401 bad-credentials` covers every cause: a wrong password, a nonexistent
address, no password set, an unverified address. Telling them apart would tell an attacker
where to continue; for the same reason, the hash comparison runs even when there is nothing
to compare against — otherwise response time would give the difference away. `400
bad-email`, `400 weak-password`, `400 reset-token` and `409 confirm-elsewhere` are input-form errors. `403
bad-credentials` on `password` means the previous password did not match.

**There are two rate limits, and each closes what the other does not.** The per-account
limit (10 per 10 minutes, keyed by the pair "email address + network", or by the network alone where the body has no address, as for `confirm` and `reset`) cuts off password
guessing against one account without affecting a neighbor on the same school NAT. On top of
it, an overall ceiling (60 per 10 minutes, keyed by the requesting address) exists because
without it, working through a list of other people's addresses would get a fresh counter for
every address, while every attempt costs the server one `scrypt` call. The ceiling counts
only `send-link`, `register`, `confirm`, `login`, and `reset`: the client requests `GET /me` on every page open, and
a class behind a shared NAT would exhaust such a counter in one recess. What is checked is
the matched route, not the address text: the router decodes the path, and
`/api/auth/%6Cogin` would reach sign-in past the counter otherwise.

### `POST /api/auth/logout`

No body. Deletes the session row and clears the cookie (`Max-Age=0`). Response: `204` —
including when no cookie is presented or it is already invalid: sign-out is idempotent and
never returns `401`. The client does not touch the account's local data on sign-out: the
`account:<uid>` namespace survives sign-out and sign-in (D-077).

### `GET /api/auth/me`

`200` with a body in exactly the shape the `AuthUser` type expects
(`src/auth/authRequest.ts`):

```json
{ "uid": "6a1c…", "email": "ivanova@example.com", "emailVerified": true, "hasPassword": true, "providers": ["google"] }
```

`email` is the account's address, which is also its identity; the interface shows it in
place of a person's name. `providers` lists the linked external sign-in methods, `google` |
`yandex`; the client discards an unfamiliar value, but treats a response missing `uid` or
`email` as corrupted. `hasPassword` is needed by the account window: accounts created
through a provider have no password, and offering them a “Current password”
field would be meaningless. `uid` is `users.id` (a UUID), stable for the account's whole lifetime and
serving as the key for the local namespace: `CloudSync`'s constructor requires
`repository.scope === accountPersistenceScope(backend.accountId)`, so a change of `uid` for
the same person would mean losing their local cache.

With no working cookie: `401 unauthenticated`. This response is expected at startup and is
not a reason to show an error: the sign-in hook moves the state to `signed-out`.

## Documents

Scenes and the account draft are one table with a `kind` discriminator. This section
describes the shape of a **document record**, shared by every exchange:

```json
{
  "documentId": "9e7c…", "revision": 7,
  "createdAt": "2026-08-10T09:12:03.114Z", "updatedAt": "2026-08-10T10:41:55.902Z",
  "source": "user", "title": "Cube section",
  "payload": { "format": "stereometry-document", "version": 18, "solutionMethod": "synthetic", "…": "…" }
}
```

These are the fields of `DocumentEnvelope` (`src/app/document.ts`) without the `envelope`
and `version` markers: the address and the API version make them redundant. The client
reconstructs the envelope from the response with `envelopeDocument(payload, { createdAt },
updatedAt)`. The `incompatible` and `sync` fields are local and never travel outward.

Document version 17 introduced `solutionMethod`: `coordinate`, `synthetic`, or `volume`.
It is part of the canonical payload and follows the existing byte limit, revision, conflict,
and immutable-snapshot rules. Legacy documents migrate to `coordinate`; the shared validator
rejects an unknown code before any write. Version 18 adds `presentation.labelScale`:
`normal`, `large`, or `huge`. Version 21 adds the optional `classVariants`, the set of problem
variants a teacher printed or edited: numbers and codes only — `count` (an integer from 2 to 40,
never below the number of variants), `perPage`, `drawing`, `nameLine` (absent means true), `repeat`, `print`, `basis`, the
variants and the excluded numbers — at most 40 variants, and a malformed one is dropped with a
warning rather than failing the document. All of these are
payload fields only — no endpoint or envelope field is added, and the server stores the payload
as it arrives. The catalog is the exception: `POST /api/catalog` stores the parsed payload
without `classVariants`, since a teacher's printing of their own variants is not part of a task
that others open.

`payload` is sent as an object. The server parses it with the same `parseDocument`
(`src/app/persist.ts`) as the client.

**`seq`** is the change counter of the user's library (`users.doc_seq`). Every write
advances it in the same transaction and records the new value on the row. One number does
two jobs: the row's ETag (`If-Match`) and the incremental pull cursor (`?since=`). In
responses, `seq` always sits alongside the record, not inside it: in `changes[]` it is a
field of the element, in `GET /api/draft` it is a sibling field.

### Conditional headers

Exactly one of the two headers is required on every write:

- `If-Match: <seq>` — "I am modifying the row I last saw with this `seq`." The server runs
  `UPDATE … WHERE seq = <seq>`; zero rows means `409`.
- `If-None-Match: *` — "there is no row, I am creating it." Succeeds **only if the row does
  not exist at all**. A tombstone in that place is not an absence but a recorded deletion,
  so a write over it is rejected: `409` with `current.deleted === true`. Neither a stale
  client nor a new one can resurrect a deleted scene with this header — otherwise the
  "deletion wins" rule (see the `409` matrix) could be bypassed with a single header. A
  scene whose `documentId` is already occupied by a deletion is never created again; work
  that the deletion caught is saved under a new `documentId`.

Both headers at once, neither one, or a non-numeric `If-Match` — `400
missing-precondition`. The `If-Match` value is a decimal number with no quotes and no `W/`:
this is not a general-purpose HTTP ETag but an internal contract between one client and one
server.

### `GET /api/scenes?since=<seq>`

The incremental list. `since` is the last `seq` this device has fully accepted; omitted or
`0` requests the full list.

```json
{
  "seq": 131,
  "full": false,
  "changes": [ { "seq": 129, "documentId": "9e7c…", "revision": 7, "…": "…" } ],
  "deleted": [ { "seq": 130, "documentId": "1b40…" } ]
}
```

- the top-level `seq` is the new cursor: the value of `users.doc_seq` at the time of
  reading. The client saves it **only after the whole response has been applied**; on a
  dropped connection the cursor stays as it was and part of the changes will arrive again —
  applying them is idempotent.
- `changes` — records with `seq > since`, each with the row's own `seq`, full `payload`.
  Ordered by ascending `seq`.
- `deleted` — tombstones with `seq > since`: a scene deleted on another device. This is an
  **explicit fact**, not something inferred from absence in the list.
- `full: true` — the response is the library's complete list: `deleted` is empty, `changes`
  contains every live scene. The server answers this way when `since` is omitted, equals
  `0`, is greater than the current `seq` (a cursor from someone else's account, or after a
  database restore), or is older than the tombstone collection horizon (90 days). Only in
  this case may the client treat a scene's absence from the response as proof of deletion —
  this is today's `pull` branch, triggered by `remote.complete` (`src/app/cloud.ts`). When
  `full: false`, absence means nothing.

The client assembles a `CloudSceneList` from the response: `documents` — successfully parsed
records, `seenIds` — **every** `documentId` that arrived, including ones whose `payload`
failed to parse, `complete` = `full`, `unreadable` — the unparsed ones. The `unreadable`
field does not exist in the protocol: it is a result of client-side parsing. The server
returns a row written before the validator was tightened exactly as it is; an "unreadable
record" must not look like a deletion.

Errors: `401`, `429`, `500`. An empty library gets `200` with empty arrays, not `404`.

### `PUT /api/scenes/:documentId`

Body: a document record without `seq`. `:documentId` must match the `documentId` in the body
and `payload.documentId`; in addition, the server cross-checks `revision` against
`payload.revision`, `source` against `payload.provenance.source`, and `title` against
`payload.scene.title` — the same checks the client makes at the document boundary. A
mismatch is `400 inconsistent-envelope`.

Success: `200`:

```json
{ "documentId": "9e7c…", "seq": 132 }
```

`200` is returned for both creation and update: the client does not distinguish them —
`push` records the acknowledgment and removes the operation from the queue regardless of
whether the row existed before. `Location` is not sent.

`409` — the precondition was not met:

```json
{
  "error": { "code": "conflict", "message": "The scene was changed on another device…" },
  "current": { "seq": 133, "deleted": false, "document": { "documentId": "9e7c…", "…": "…" } }
}
```

- `current.seq` — the row's current `seq`; the client uses it on retry.
- `current.deleted` — `true` if the server holds a tombstone; then `current.document` is
  `null`. Both headers respond this way: `If-Match` because there is no live row with that
  `seq`, `If-None-Match: *` because a deletion refuses to be written over.
- `current` is `null` if the row never existed at all (an `If-Match` was sent, but the
  record never existed).

Other errors: `400`, `401`, `403` (quota), `413`, `429`, `500`.

### `DELETE /api/scenes/:documentId`

No body. `If-Match: <seq>` is required. Success: `200 { "documentId": …, "seq": … }`: the
row becomes a tombstone (`deleted_at` is set, `payload` is cleared), `seq` advances.

Deletion is idempotent: if the row is already a tombstone, the response is `200` with its
current `seq` regardless of the `If-Match` presented. This is a direct requirement of a
repeatable queue — a lost response must not turn into a conflict. If the row never existed
at all, the response is also `200`, with the user's current `seq`; there is no `404` on
this endpoint.

`409` occurs in exactly one case: the row is live and its `seq` did not match `If-Match` —
meaning it was changed on another device. The body is the same as for `PUT`, with a
non-empty `current.document`.

### `GET /api/draft`

The account draft is one document per user.

```json
{ "seq": 128, "document": { "documentId": "3f2a…", "revision": 42, "…": "…" } }
```

If there is no draft: `{ "seq": null, "document": null }`, status `200`. Here `seq` is the
draft row's `seq` (for a later `If-Match`), not the library cursor.

Mapping to `CloudDraftSnapshot`: `document: null` → `{ document: null, seen: false,
complete: true }`; a record exists but the client's `parseDocument` did not accept it → `{
document: null, seen: true, complete: true, unreadable: <raw body> }`. Both branches make
`pullDraft` return immediately, and the local draft stays untouched: a missing or unreadable
cloud draft does not prove that a sound local one should be deleted. `complete` is always
`true` — an unsuccessful request does not return a value, it throws.

### `PUT /api/draft`

Body: a document record without `seq`; the address carries no identifier. Headers: the same
`If-Match: <seq>` / `If-None-Match: *`. Success: `200 { "documentId": …, "seq": … }`.

A peculiarity: the draft's `documentId` **changes over time** — opening a different document
replaces the draft entirely (`replaceDraft` in `src/app/repository.ts`), and `pullDraft`
directly compares `incoming.documentId !== local.documentId`. So `PUT /api/draft` with a new
`documentId` and a valid `If-Match` replaces the draft row entirely.

This is **not an `UPDATE`**: with the primary key `(user_id, kind, document_id)`, a row's
identifier cannot change, so the replacement is deleting the old row and inserting a new one
**in one transaction with a single `seq` increment**. One client operation stays one step of
the counter: there is no intermediate state with zero or two live drafts, and uniqueness is
enforced by the partial index `documents_one_draft`. The `seq` in the response is the new
row's `seq`.

A tombstone for the draft is never created — not on this replacement, not any other way: the
draft does not take part in the incremental list, and deleting the draft is not part of the
product contract.

`409` — the same as for a scene; `current.document` is the entire cloud draft, needed by the
client for `preserveDraftRecovery`.

## Share links

This section covers `/api/shares` and `#i=` only. Explicit publication to the public
catalog is a separate operation described below.

A snapshot for a link is immutable and **irrevocable**: there is creation and reading, no
`UPDATE`, no deletion (D-026). `shareId` is random, 16 base64url characters
(`SHARE_ID_LENGTH`, `isShareId` in `src/app/share.ts`).

**Publishing is irreversible, the snapshot lives forever.** This is D-023's promise carried
through to the end: a link does not break or change when the author edits or deletes the
source scene — meaning it cannot stop working in the middle of a lesson, for any reason,
including the author's regret. There is no revocation flag in `shares` and there never will
be, there is no publication-deletion endpoint, and there is no `410` code in the contract:
there is nothing to revoke, and a link that does not exist is always `404`.

The cost of this falls on the interface side. AGENTS.md requires a destructive action to be
explicit, confirmable, or undoable; undoability is absent here, so the other two are
mandatory: **the publish dialog must state plainly that the link cannot later be revoked**,
and get confirmation. The contract is not technically affected by this, but without such a
warning it becomes a trap, so the requirement is recorded here, not only in a UI task.

This is why `CloudBackend` has no publication-deletion method; `listPublishedShares`
remains.

### `POST /api/shares`

Requires a session. Body: a `ShareRecord`:

```json
{ "format": "stereometry-share", "version": 1, "shareId": "kZ3rQ1p…",
  "createdAt": "2026-08-10T10:44:00.000Z", "title": "Cube section",
  "payload": { "format": "stereometry-document", "version": 18, "solutionMethod": "synthetic", "…": "…" } }
```

`shareId` is generated by the client (`createShareId`). Success: `201` with body
`{ "shareId": "kZ3rQ1p…" }`.

`409 share-exists` — the identifier is already taken: `INSERT … ON CONFLICT DO NOTHING`
returned zero rows. The exception is an exact repeat: if the existing row belongs to the
same owner and its `title`, `createdAt`, and `payload` match what was sent, the response is
`201`, not `409` (see "Idempotency"). This `409` carries no `current` body: someone else's
snapshot is never sent back out.

Other errors: `400`, `401`, `403 forbidden-origin`, `413`, `429`, `500`. There is no quota
at all on this endpoint — neither on the number of publications nor on their bytes (see
"Limits and quotas"); growth is held back only by the rate limit, so `429` here is normal
and means "that's enough for today," not a malfunction. `POST /api/shares` never returns
`403 quota-*`.

### `GET /api/shares/:shareId`

**Public**: no cookie is required or checked, the link's recipient can be anyone. Response
`200` is a `ShareRecord` in the same shape as in `POST`. The mapping to
`ShareFetchOutcome` (`src/app/share.ts`) is a mandatory part of the contract:

| Response | `ShareFetchOutcome` | Why |
|---|---|---|
| `200`, `parseShareRecord` returned a record | `{ kind: 'ready', record }` | the snapshot opened |
| `200`, `parseShareRecord` returned `null` | `{ kind: 'invalid' }` | the record exists but is not a document of this version |
| `404 not-found` | `{ kind: 'not-found' }` | no such snapshot exists — the only reason a snapshot can be missing |
| `400 invalid-share-id` | `{ kind: 'invalid' }` | the address is malformed; the client already filters this out in `readShare` via `isShareId` |
| `401`, `403`, `429`, `5xx`, a dropped connection | **an exception**, not an outcome | see below |

The key rule: **no network, no session, and a temporary server failure never turn into
`not-found`.** `ShareFetchOutcome` describes the snapshot's state, not the connection's
state. The client tells them apart from the outside: `openSharedById` in `src/app/App.tsx`
checks `cloud.available` (`unavailable-client`) and `cloud.online` (`offline`) before the
call, and turns a thrown exception into `offline` or `temporary-error` — states that have a
“Try again” button in the interface. `not-found` has no retry button and tells the
teacher that such a link does not exist: passing a temporary failure off as this would mean
declaring someone's work lost. So the adapter must throw on anything that is not a reliable
answer about the snapshot, and has no right to default to returning `not-found`. Since
publishing is irrevocable, `not-found` for a link that was once opened means a typo in the
address or data loss on the server — but never the owner's own action.

The absence of a session does not concern this endpoint at all: it is public. The HTTP
adapter reads the same address with the same code regardless of sign-in. `useCloud.ts` has
no right to return `invalid` just because the client is unavailable in this build: there is
a separate `unavailable-client` branch in the UI for that.

The rate limit on this endpoint is counted by IP and must survive a whole class behind one
NAT (see "Limits").

### `GET /api/shares`

Owner only. `200`:

```json
{ "shares": [ { "shareId": "kZ3rQ1p…", "title": "Cube section", "createdAt": "2026-08-10T10:44:00.000Z" } ] }
```

Exactly the `PublishedShare` fields; `payload` is not part of the list. The server filters
by the session's owner — someone else's snapshots are never listed, an anonymous request
gets `401`. The server orders by `created_at desc`, and the client applies
`sortPublishedShares` regardless. An empty list is `200 { "shares": [] }`.

The list stays in the contract even though there is nothing to delete from it: the owner
needs to see what they have published — to find the right link and copy it again. The list
is read-only; there are no actions on a row besides copying the address.

## Public profile

`GET /api/profile` requires a session and returns `200 { publicName: string | null }`.
Existing accounts start with `null`. `PUT /api/profile` accepts `{ publicName: string }`
and returns the normalized value in the same shape. The name is explicitly chosen, never
copied from email or an identity provider. Names are not unique and are not account handles.

Normalization is NFC, trimming, and collapsing whitespace to one space. The result must
contain 2–80 Unicode code points; control and format characters are refused. Empty values
and `null` are not accepted by `PUT`: `400 invalid-public-name`. Both responses use
`Cache-Control: private, no-store`. Updating the name changes the byline on every catalog
publication and comment through a live join; it does not rewrite snapshots.

## Catalog publications

Catalog publication is separate from sharing by link. `/api/shares` and `#i=` retain their
existing behavior; no existing share appears in public discovery. The new identity is a
random 16-character base64url `publicationId`, opened as `#p=<publicationId>`.
`src/app/catalog.ts` defines the shared types and `CatalogBackend` interface.

A catalog metadata record has these fields:

```ts
{
  publicationId: string;
  title: string;
  description: string;
  authorName: string | null;
  publishedAt: string; // Server UTC ISO timestamp, millisecond precision.
  taskKind: TaskKind;
  templateId: string | null;
  views: number;
  status: 'published' | 'withdrawn';
}
```

`CatalogDetail` adds `payload: DocumentState`. Public metadata never contains an account
identifier, email, or payload. The document itself is the author-approved scene snapshot;
its authored text is public when published.

| Route | Access and input | Success |
|---|---|---|
| `GET /api/catalog` | Public; optional `q`, `taskKind`, `templateId`, `limit`, `cursor` | `200 { publications: CatalogPublication[], nextCursor: string \| null }`; listed entries only |
| `GET /api/catalog/mine` | Session; same query parameters | Same page shape; only this account's entries, including withdrawn entries |
| `POST /api/catalog` | Session and public name; `{ publicationId, title, description, payload }` | `201 CatalogDetail` |
| `GET /api/catalog/:id` | Public, including known withdrawn entries | `200 CatalogDetail` |
| `PUT /api/catalog/:id/listing` | Owner session; `{ listed: boolean }` | `200 CatalogDetail` |
| `POST /api/catalog/:id/views` | Public; `{ token: string }` | `200 { counted: boolean, views: number }` |

The metadata lists are bounded: default page size 24, maximum 48. `q` is at most 200
Unicode code points, normalized to NFC and trimmed, and searched case-insensitively as a
literal substring of title, description, and current author name. `%` and `_` have no
wildcard meaning. `taskKind` is a known task code; `templateId` is a 1–64-character ASCII
identifier (`A–Z`, `a–z`, digits, `_`, `-`). Filters are combined. Empty results are a
successful page, not an unavailable-service state.

Order is server publication time descending, then publication identifier descending. The
opaque cursor carries this position and a fingerprint of normalized search, filters, and
owner scope. Changing search/filter/scope requires restarting at the first page. A missing
boundary row does not restart the list, and a new publication inserted ahead of a cursor
does not duplicate previous entries. Invalid query parameters or cursor give `400
invalid-cursor`. Public lists and detail responses use `Cache-Control: no-store`; the owner
list uses `private, no-store`.

`POST` normalizes title and description to NFC and trims both. Title is required and at
most 160 Unicode code points; description may be empty and is at most 1,200. A title cannot
contain control/format characters; description permits ordinary line breaks and tabs but
refuses format characters and unsafe controls. Invalid metadata gives `400
invalid-publication`. `parseDocument` validates the payload and derives task and template
codes from it; submitted metadata cannot override them. The canonical serialized payload
must fit the shared 1 MiB limit (`413 payload-too-large`). Missing public name gives `409
profile-required`, and the client offers editing the profile before retrying.

The server supplies owner and publication time. Title, description, snapshot, task/template
codes, and original publication time are immutable in SQL. Repeating the same identifier,
owner, canonical title, description, and payload returns `201` with the existing detail.
Different content or owner gives `409 publication-exists` without exposing the occupying
record. A retry does not relist a withdrawn publication. Publishing an edited scene creates
a new publication explicitly; there is no snapshot-edit endpoint.

`PUT …/listing` is idempotent. Unlisting removes an entry from public discovery while its
known `#p` address remains readable; the owner can relist it. Neither action changes the
snapshot, publication date, views, votes, or comments. A missing publication or another
owner's mutation gives `404 not-found`; malformed identifiers give `400
invalid-publication`. There is no `410` state. If an account is deleted in the database, its
catalog entries become withdrawn and their author becomes `null`; their known addresses
continue to work. Ownerless entries cannot be relisted. Account deletion itself has no
public endpoint yet.

### Views

List reads, detail reads, previews, cancellation, and failed scene application never count.
The client calls `POST …/views` only after a scene successfully opens on the board, using a
random 16-character base64url token scoped to that publication and browser UTC day. A
repeated opening with that token on the same server UTC day returns `counted: false`.
This measures accepted openings with daily browser deduplication, not verified unique
people. The service cannot prove browser identity, and rate limits bound obvious abuse.

The server optionally reads the session to exclude the publication owner. Anonymous and
expired-cookie requests remain valid. Within one transaction it locks the publication,
inserts a unique receipt `(publication_id, UTC day, token hash)`, and increments the total
only if that insertion succeeded. The hash includes publication and day. No email, user id,
IP address, or long-lived visitor identifier is stored in a receipt. Totals saturate at
`Number.MAX_SAFE_INTEGER`; a saturated counter returns `counted: false`. Known withdrawn
publications use the same opening rule.

Maintenance deletes receipts older than the previous UTC day, on the existing six-hour
schedule; aggregate totals are preserved. Receipt expiry can lag until the next maintenance
run. A bad token gives `400 invalid-publication`; a missing publication gives `404`.

## Taskbook votes and comments

Discussion targets are `{ source: 'builtin' | 'publication', id: string }`: an existing
built-in `LIBRARY` task or a known catalog publication, including withdrawn publications.
Private scene ids, unknown task ids, and other source values give `404 not-found`.
The common route prefix below is `/api/discussion/:source/:id`.

| Route | Access and body | Success |
|---|---|---|
| `GET <prefix>` | Public; optional `cursor`; optional session personalizes the result | `200 { summary, comments, nextCursor }` |
| `PUT <prefix>/vote` | Session and public name; `{ value: -1 \| 0 \| 1 }` | `200 SocialSummary` |
| `POST <prefix>/comments` | Session and public name; `{ commentId, text }` | `201 TaskbookComment` |
| `DELETE <prefix>/comments/:commentId` | Comment author's session | `200 { deleted: true }` |

`SocialSummary` is `{ likes, dislikes, myVote: -1 | 0 | 1, commentCount }`. Anonymous readers
have `myVote: 0`. There is exactly one vote per account and task: `1` is like, `-1` is
dislike, and `0` removes the vote. Repeating, replacing, or removing a vote is idempotent;
a transaction and composite unique key enforce this under concurrent requests.

A comment is `{ commentId, authorName: string | null, text, createdAt, canDelete: boolean }`.
The client creates a random 16-character base64url `commentId`; the server sets the time.
Text is NFC-normalized, trimmed, required, and at most 2,000 Unicode code points. Ordinary
newlines and tabs are allowed; format characters and unsafe controls are refused. Comment
text is plain text, not HTML. Invalid votes or comments give `400 invalid-discussion`;
missing public name gives `409 profile-required`.

Comments are newest first with identifier as the tie breaker, in pages of 30. The opaque
cursor binds the date/identifier position to the target. Invalid or cross-target cursors
give `400 invalid-cursor`. `summary.commentCount` counts all current comments, not just the
page. `canDelete` is true only for the currently signed-in author. The GET response uses
`Cache-Control: private, no-store`, including for anonymous requests, so a viewer's vote and
author controls cannot be cached for another viewer.

The same comment id, owner, target, and canonical text returns the original comment with
`201`; different content, target, or owner gives `409 comment-exists`. Deletion is
idempotent for its owner, removes the text, and leaves a receipt so a retried POST cannot
resurrect it (`404 not-found`). A missing comment or another author's deletion also gives
`404`. There is no comment-edit endpoint. Deleting an account removes its votes; existing
comments remain with `authorName: null` and `canDelete: false`. Changing a profile name
updates all comment bylines immediately.

Catalog and discussion mutations are direct user actions. They never enter the document
sync outbox and cannot block scene saving or become a queued offline publication.

## Taskbook favourites

A favourite is a private mark on a taskbook address, with the same target rules as a
discussion: an existing built-in `LIBRARY` task or a known catalog publication, withdrawn
ones included. It needs a session but no public name, and every response here is
`Cache-Control: private, no-store`.

| Route | Access and body | Success |
|---|---|---|
| `GET /api/favorites` | Session | `200 { favorites: FavoriteEntry[] }` |
| `PUT /api/favorites/:source/:id` | Session; no body | `200 FavoriteEntry` |
| `DELETE /api/favorites/:source/:id` | Session; no body | `200 { deleted: true }` |
| `GET /api/catalog/favorites` | Session; `q`, `taskKind`, `templateId`, `limit`, `cursor` | `200 CatalogPage` |

`FavoriteEntry` is `{ source: 'builtin' | 'publication', id, addedAt }`. `GET /api/favorites`
answers with the whole set, newest mark first, bounded by `FAVORITES_LIMIT`
(`src/app/favorites.ts`); it is not paged, because the browser needs every address at once
to draw a mark anywhere in the taskbook.

`PUT` is idempotent: repeating a mark returns the original `addedAt`, does not move the row,
and does not count against the limit. A new mark beyond the limit gives `409
favorites-limit` with a message naming what to unmark. An address that is not a taskbook
target gives `404 not-found`.

`DELETE` is idempotent and checks only the shape of the address — `source` must be
`builtin` or `publication` and `id` at most 128 characters, otherwise `400
invalid-discussion`. It deliberately accepts an address this release no longer knows, so a
mark left behind by a renamed exercise can always be cleared; deleting an address that was
never marked also gives `200`.

`GET /api/catalog/favorites` is the catalog listing of marked publications: the same
metadata, search and filters as `GET /api/catalog`, ordered by the mark rather than the
publication date, including publications the author has since withdrawn. Its cursor is
bound to that ordering as well as to the query, so a cursor from another list gives `400
invalid-cursor`.

Marking is a direct call, like a vote or a comment: it never enters the document sync
outbox and cannot block scene saving. Signed-out marks never reach the server at all — the
browser keeps them on the device until the teacher transfers them into an account.

## Response codes and the client's required action

Below, "enter `pending`" means: the operation stays in the outbox, `push` throws, `exchange`
moves `CloudStatus` to `error` with the text of `error.message`, and the queue moves on to
the next exchange — triggered by a save, the network returning, or a button. There is no
timer-based polling in the client.

"Remove permanently" means the opposite: the operation is deleted from the outbox and never
sent again, the local copy of the work stays completely intact, and a record of the failure
goes into the **teacher-visible “Not uploaded to cloud” list in the account window** —
with the scene's name and the reason from `error.message`. There is no silent
disappearance: being unable to send work to the cloud is an event the teacher must learn
about, not a line in a log.

The “Not uploaded to cloud” list must provide an explicit retry action. Without it, some causes are
unfixable in principle: a teacher who hit a quota frees up space — but the scene has not
changed since, so no new operation arises, and the work stays out of the cloud forever even
though the obstacle is gone. This is a requirement on the client, not the protocol: a retry
is an ordinary write through an ordinary endpoint, the server needs nothing new.

**Two kinds of calls.** Everything said about the queue applies to **outbox operations** —
scene and draft writes that the client sends on its own, without a person involved. The
platform also has **direct calls**: sharing, catalog/profile/discussion operations, reading
a snapshot by link, sign-in, sign-out, and `GET /api/auth/me`. A person initiates these and waits for the answer here and
now; there is no queue behind them, nothing to remove from one, and no deferring to a "next
exchange." A failure on a direct call is shown immediately, and a person retries it — with a
button the interface must keep available. Below, this distinction is noted wherever it
changes the behavior.

| Code | `code` | Where it occurs | What the client does |
|---|---|---|---|
| `400` | `invalid-json`, `unsupported-content-type`, `invalid-document`, `inconsistent-envelope`, `invalid-document-id`, `invalid-share-id`, `invalid-cursor`, `invalid-publication`, `invalid-public-name`, `invalid-discussion`, `missing-precondition`, `unknown-provider`, `oauth-state` | any writes and parameterized reads | **Permanent failure.** A retry is pointless: the same body will give the same response. **Queue operation** → remove permanently: it is deleted from the queue, `documentId`+`revision` is marked `failed` with the server's text, the work stays on disk, a row appears in the “Not uploaded to cloud” list, the queue is not blocked. **Direct call** → the text is shown to the person immediately; a retry button would be useless and is not offered. |
| `401` | `unauthenticated` | session-required routes; public shares, catalog reads/views, and discussion reads remain anonymous | **Temporary, but does not clear on its own: sign-in is needed.** **Queue operation** → the exchange stops, the queue is **kept in full**. **Direct call** → the failure is shown to the person immediately, the action is not performed. In both cases the client re-requests `GET /api/auth/me`; a `401` there moves the state to `signed-out`, and a retry becomes possible after signing in. The account's local namespace is not cleared. |
| `403` | `quota-scenes`, `quota-bytes` | document writes (queue only) | **Permanent failure → remove permanently.** The operation is deleted from the queue, the work stays on disk, a row appears in the “Not uploaded to cloud” list with text about the exhausted quota and what exactly to delete. There is no auto-retry and there cannot be one: until the teacher clears out their library, a retry would give the same response, and a stuck operation would block the queue for every other scene. After freeing up space, the teacher sends the work again from the same list. |
| `403` | `forbidden-origin` | any mutating request | **Permanent failure.** **Queue operation** → remove permanently; **direct call** → shown immediately, no retry button. A correctly working client never receives this code: it means a malfunction or a forged request, and a retry will not fix it. |
| `404` | `not-found` | share/catalog reads, unknown discussion targets, foreign catalog/comment mutations, an unknown path | For reading a link: `ShareFetchOutcome.not-found` — no such snapshot exists. There is no `404` on document paths. |
| `409` | `conflict`, `share-exists`, `publication-exists`, `comment-exists`, `profile-required`, `favorites-limit` | conditional document writes and direct sharing/catalog/discussion mutations | Per the matrix below. |
| `413` | `payload-too-large`, `title-too-large`, `body-too-large` | writes | **Permanent failure**, like `400`. **Queue operation** → remove permanently: deleted from the queue, the revision is marked `failed`, a row appears in the “Not uploaded to cloud” list, the text explains that the work is saved locally and needs to be shrunk. **Direct call** (publishing a large scene) → the same text is shown to the person immediately. The client also produces the same text on its own before sending (`checkedCloudPayload`); the server's `413` is the authoritative check. |
| `429` | `rate-limited` | any group | **Temporary.** The `Retry-After` header (in seconds) is folded into the message in both cases. **Queue operation** → stays in the queue, the exchange stops, state `error`, the retry will happen on its own at the next occasion for an exchange. **Direct call** → the failure is shown to the person immediately along with the time from `Retry-After`, the retry button stays available, and the person performs the retry. Direct calls have no automatic retry: nobody is responsible for them except whoever called them. |
| `500` | `internal` | any | **Temporary.** The message is neutral. **Queue operation** → stays in the queue, state `error`, text “Could not connect to cloud storage. Your work is saved locally; try again later.”; the retry will happen on its own. **Direct call** → the failure is shown immediately, the retry button is available, the person performs the retry; for reading a snapshot this is `temporary-error`, which has a “Try again” button by construction. The same handling applies to `502`/`503`/`504` from Caddy and to a dropped connection. |

The split between "permanent" and "temporary" is essential and has no middle ground:
**every rejected queue operation either gets retried or is removed from the queue
permanently**, there is no third behavior. The one exception is `409`: it is not a failure
but a notice of a conflict, and it is resolved per the matrix below, always in a finite
number of steps. `push` removes from the queue everything permanently rejected by codes
`400`, `403`, and `413`, saves the reason in `DocumentDurability`, and shows it in the “Not uploaded to
cloud” list. The temporary codes `401`, `429`, `500`, and a dropped connection leave
the queue untouched.

For direct calls, the same axis reads differently: a person retries them, so "temporary"
means "keep the retry button," and "permanent" means "do not offer a retry." Direct calls
never touch the queue in any case.

### The `409` matrix

| Operation | What it means | Client action |
|---|---|---|
| `PUT /api/scenes/:id` | the scene was changed on another device after our `pull` | `acceptAsCopy(current.document)` — exactly what `pull` does for `movedHere && movedThere`: the cloud version is placed alongside as a separate scene with a free title (`suggestUniqueSceneTitle`, `copyDocument`), the local one stays in place. The operation is considered complete and is removed from the queue: both pieces of work survive, and the local one cannot be sent over the other. |
| `PUT /api/scenes/:id`, `current.deleted === true` | the scene was deleted on another device while it is being edited here | **Deletion wins.** There is no retry: the local edit is saved as a separate scene with a new `documentId` and a free title — the same `acceptAsCopy` operation (`copyDocument` issues the new `documentId`, `suggestUniqueSceneTitle` the unused title), just applied to the local work instead of the cloud version. The former row stays a tombstone, and the operation is removed from the queue as complete. |
| `PUT /api/scenes/:id`, `current === null` | the row does not exist, but we sent `If-Match` (a stale cursor, or a restored database) | One retry with `If-None-Match: *`. |
| `PUT /api/draft` | the cloud draft was changed by another device | `preserveDraftRecovery(current.document)` — the other branch goes to recovery (at most 5 entries), the local draft and its queue stay in place — then **one** retry with `If-Match: current.seq`. A repeated `409` within the same exchange is not retried again: the queue waits for the next occasion. Without this limit, two open devices fall into a livelock over autosaves. |
| `DELETE /api/scenes/:id` | the scene was changed there while it is deleted here | The deletion is carried out: the cloud version is saved to recovery via `preserveSceneRecovery`, then **one** `DELETE` retry with `If-Match: current.seq`. An explicit confirmed deletion is the teacher's decision and must go through, but the other edit does not disappear without a trace. |
| `POST /api/shares` | `shareId` is taken by someone else's or a different record | A publish error is shown; a retry is only possible with a new `shareId` (`createShareId`). There is no automatic retry — a collision of a 96-bit random identifier signals not a race but a broken generator. |
| `POST /api/catalog` | `publicationId` belongs to another owner or different canonical content | Preserve the input; creating a different publication requires a new id. Retry unchanged input with the same id after temporary transport failures. |
| `POST …/comments` | `commentId` belongs to another owner, target, or text | Preserve the text and use a new id for a new comment. Retry unchanged input with the same id after temporary transport failures. |
| Catalog creation, votes, comment creation | `profile-required`: no chosen public name | Open profile editing, retain the pending form, and allow retry after saving the name. |
| `PUT /api/favorites/:source/:id` | `favorites-limit`: the account already holds the largest list it may | Show the server's text beside the list and keep the mark on the device; the teacher unmarks something and the next mark goes through. Retrying the same request unchanged is pointless. |

Both deletion rows follow one rule: **an explicit confirmed deletion is the teacher's
decision, an edit is not.** So deletion wins in both directions: whether it arrives from the
cloud against a local edit, or it goes out from here against someone else's edit. But the
work that the deletion caught never disappears silently — in one direction it is placed as a
separate scene with a free title, in the other it goes to recovery. D-078's rule, "do not
choose for the teacher which work to lose," is upheld: neither piece is lost.

The "one retry per exchange" rule applies to `PUT /api/draft` and `DELETE
/api/scenes/:id` and is counted **for the whole exchange**, not per operation: the counter
lives in `CloudSync.exchange` and resets along with it. It does not apply to `PUT
/api/scenes/:id`: there are no retries there at all — any of the three outcomes except
`current === null` is resolved in one step.

The resolution branch in `pull` (`movedHere && movedThere → acceptAsCopy`) remains, but it
is an optimization: it saves uploading hundreds of kilobytes that the server would reject
anyway. `409` is authoritative.

## Limits and quotas

The values live in one module, `src/app/cloudLimits.ts`, imported from there by the client,
the server, and the migration generator; the same numbers are repeated in the database as
`CHECK` constraints.

| Value | Limit | Source |
|---|---|---|
| `payload`, bytes UTF-8 | 1,048,576 (1 MiB) | `CLOUD_PAYLOAD_MAX_BYTES` |
| `title`, bytes UTF-8 | 2,048 | `CLOUD_TITLE_MAX_BYTES` |
| `createdAt`/`updatedAt`, bytes UTF-8 | 64 | `CLOUD_TIMESTAMP_MAX_BYTES` |
| `revision` | integer `1…2,147,483,647` | `CLOUD_REVISION_MAX` |
| `documentId` | `^[A-Za-z0-9_-]{1,128}$` | `checkedCloudDocumentId` |
| `shareId` | `^[A-Za-z0-9_-]{16}$` | `isShareId`, `SHARE_ID_LENGTH` |
| request body | 2 MiB | Caddy and Fastify |

The limit applies to the compact serialization of `payload`. The client computes it itself
(`checkedCloudPayload`); the server computes it after `parseDocument`, from its own
canonical record. The values can differ by a few bytes if the validator dropped an unknown
field, so client-side validation is a courtesy, and `413` is authoritative.

**Per-user quotas** are checked in the same transaction as the write. A quota is acceptable
only where the teacher has a way to work through it: scenes can be deleted, so their limit
is surmountable, and hitting it is a temporary nuisance, not a dead end.

| Quota | Value | Rationale |
|---|---|---|
| scenes | 500 (**number not confirmed**) | an annual course is about 200 lessons; 500 leaves margin while still bounding a full pull |
| total `payload` bytes across documents (scenes + draft) | 128 MiB (**number not confirmed**) | 500 scenes at the current limit come to ~94 MiB, so the quota does not get in the way of normal work, but once the limit is raised to 1 MiB it becomes a binding constraint — as intended |

Exceeding it gives `403` with `quota-scenes` / `quota-bytes` and a message naming exactly
what has run out and what to delete. The existence of these two quotas is a settled
decision; their numbers are a proposal and can change without editing the contract: the
shape of requests and codes does not depend on them.

Share-link and catalog snapshot bytes **do not** count toward the quota — this is a settled decision, not
something left for later. A teacher cannot reclaim an immutable snapshot by unlisting it, so they have no way to free
up bytes that landed in `shares`; include them in `quota-bytes`, and sufficiently active
link sharing would one day lock a person out of saving scenes forever — exactly the dead end
that led to dropping the quota on the number of publications. The quota is counted only over
live `documents` rows; publications are held back by the daily rate limit and by watching
disk usage. There is not a single impassable limit in the contract: every quota counts
something the teacher can delete.

**There is no quota on the number of publications.** It would be a wall the teacher could
never take apart: there is no revoking a publication, so anyone who hit the limit would
never publish again — with starting a second account as their only way out. A rate limit
does not have this property: it is bounded in time and releases on its own, with no action
from the person and no need to contact the platform's owner. So the growth of publications
is bounded only by speed, not by volume.

The cost of this decision is stated plainly: **the total volume of `shares` grows
monotonically and never shrinks.** Neither deleting a scene nor deleting an account should
take away links already open to others, so space for publications only accumulates. This
makes free disk space a value that has to be watched, not one that can be forgotten by
relying on a quota.

**The rate limit** is `@fastify/rate-limit`, per group; the key is given in parentheses.
All the numbers below are **a proposal, not confirmed**; they are tuned by observing
production load, and the contract only fixes the group structure and the fact that
exceeding it gives `429` with `Retry-After`:

| Group | Limit |
|---|---|
| `GET /api/auth/:provider`, `…/callback` | 20 / 10 min (IP) |
| `GET /api/auth/me`, `POST /api/auth/logout` | 120 / min (session) |
| `PUT`/`DELETE` under `/api/scenes`, `PUT /api/draft` | 240 / min (user) |
| `GET /api/scenes`, `GET /api/draft` | 60 / min (user) |
| `POST /api/shares` | 20 / day and 10 / hour (user) |
| `GET /api/shares` | 60 / hour (user) |
| `GET /api/shares/:shareId` (public) | 300 / 5 min (IP) |
| `GET` / `PUT /api/profile` | 60 / min (user) |
| `POST /api/catalog` | 20 / day and 10 / hour (user), separate from share-link creation |
| `GET /api/catalog`, `GET /api/catalog/:id` | 300 / 5 min (IP) |
| `GET /api/catalog/mine` | 120 / min (user) |
| `PUT /api/catalog/:id/listing` | 60 / min (user) |
| `POST /api/catalog/:id/views` | 300 / 5 min (IP) |
| `GET /api/discussion/:source/:id` | 300 / 5 min (IP) |
| `PUT …/vote`, `DELETE …/comments/:commentId` | 60 / min (user) |
| `POST …/comments` | 10 / min and 100 / day (user) |

The daily limit on `POST /api/shares` is exactly the substitute for a publication quota: it
holds back disk growth but releases on its own by morning and locks no one out forever.

The write limit is sized for uploading the queue in batches of 25 operations in a row and
for draft autosaving; the public-read limit is sized for a class behind one school NAT. So
the IP serves as the key only where the request has not yet identified a user.

## Idempotency and ordering

The queue repeats — this is not rare, it is the ordinary course of events: `push` sends
operations one at a time in the order they appeared and removes them from the outbox only
after a successful response, so any drop between the write on the server and receiving the
response leads to the same operation being sent again on the next exchange.

**Ordering.** Operations are sent strictly in outbox order: it is the change history
itself. A batch is 25 operations; the very first failure stops the whole exchange. The
server has no right to reorder: every write is a separate request, pipelining is forbidden.

**A retry of the same write.** The first (successful) attempt already advanced the row's
`seq`, so a retry arrives with a stale `If-Match` and, by the general rule, would give
`409` — and per the matrix that is `acceptAsCopy`, i.e. **a duplicate scene in the teacher's
library because of one lost response**. This is unacceptable, so before issuing a `409` the
server must compare the incoming record against the stored one: if `documentId`,
`revision`, `updatedAt`, and `payload` match, it is the very same fact, and the response is
`200` with the current `seq`, no conflict at all. This rule applies to `PUT
/api/scenes/:id` and `PUT /api/draft`.

**A retry of a deletion.** `DELETE` on an already-deleted row gives `200` with the current
`seq` regardless of `If-Match` (see above). A retried deletion never gives `409` and is
never `404`.

**A retry of a publish.** `POST /api/shares` with an already-existing `shareId` from the
same owner and fully matching content gives `201`, not `409`: the record is immutable, so
"this was already written" and "I just wrote it" are indistinguishable in their
consequences. Different content or a different owner gives `409 share-exists`.

**A retry of a pull.** `GET /api/scenes?since=` is idempotent by definition: the cursor
advances only after the response has been fully applied, and re-applying the same record is
an ordinary `acceptRemoteScene`, which overwrites the row and creates no operation in the
outbox.

**What the server does not do.** There are no idempotency keys (`Idempotency-Key`) in the
contract: the pair "`documentId` + `seq`" already serves as a key, and comparing content
closes the case of a lost response. Introducing a separate header would mean maintaining a
second table for the same result.

## Coverage of protection rules

The table links every access, write-shape, and publication rule to a current server test.
It records not a historical migration between stores but the contract's present
completeness: a new protection branch is added here together with its check, and a retired
one stays as a row with a reason.

Test names are given as they appear in the files; the path for `documents.test.ts` is
`server/documents/`, for `shares.test.ts` it is `server/routes/`, for `schema.test.ts` it is
`server/db/`.

### Access and ownership

| Rule scenario | Where it's covered |
|---|---|
| Anonymous scene read — refused | `app.test.ts` “does not give out account data without a session”; `documents.test.ts` “does not allow writing without a session or reading someone else\'s library” |
| Anonymous scene write — refused | `documents.test.ts` “does not allow writing without a session or reading someone else\'s library” |
| Anonymous scene delete — refused | **added**: same file, the `DELETE`-with-no-session branch |
| Owner writes their own scene | `documents.test.ts` “creates a scene by If-None-Match and returns it in the full list” |
| Writing into another user's space — refused | `documents.test.ts` “a write to the same documentId by another person does not touch someone else\'s row”: there is no address for someone else's uid, the owner is taken from the session |
| Reading someone else's library — refused | `documents.test.ts` “does not allow writing without a session or reading someone else\'s library” (an outsider's list is empty) |
| Owner lists their own scenes | `documents.test.ts` “creates a scene by If-None-Match and returns it in the full list” |
| Owner writes and reads the account draft | `documents.test.ts` “writes and returns the draft together with its own seq” |
| Unknown account path — refused | `app.test.ts` “returns an unknown path under /api as JSON, not as markup” |
| Exactly one draft, no other draft ids | `schema.test.ts` “keeps a single live draft per user”; `documents.test.ts` “replaces a draft with a new documentId in one transaction and one seq step” |
| Owner reads with an unverified email allowed | **retired**: an unverified account cannot obtain a session (D-065) |
| Write with an unverified email forbidden | **retired**: with no session this case coincides with an anonymous write (D-065) |

### Document write shape (`validEnvelope`)

| Rule scenario | Where it's covered |
|---|---|
| An extra envelope field does not reach storage | **added**: `documents.test.ts` “does not let into the storage fields that are not in the contract” |
| Wrong type for an envelope field — refused | **added**: `documents.test.ts` “rejects an envelope with a wrong type or a value out of range” |
| `revision` is an integer 1…2,147,483,647 | **added**: same test; in storage — `schema.test.ts` “rejects a revision out of range” |
| `createdAt`/`updatedAt` no longer than 64 bytes UTF-8 | **added**: same test; in storage — `schema.test.ts` “measures the limits in UTF-8 bytes, not in characters” |
| `title` no longer than 2,048 bytes UTF-8 | `documents.test.ts` “rejects a work that does not fit the cloud limit”; `schema.test.ts` “measures the limits in UTF-8 bytes, not in characters” |
| `payload` no longer than 1 MiB, counted in bytes UTF-8 | `documents.test.ts` “measures the payload limit in UTF-8 bytes, not in characters” (the exact boundary and one byte over it) |
| `documentId` in the format `^[A-Za-z0-9_-]{1,128}$` | `schema.test.ts` “decides about documentId the same way as the client check”; `documents.test.ts` “rejects an envelope that diverged from the content” (`invalid-document-id`) |
| The record's `documentId` matches the address | `documents.test.ts` “rejects an envelope that diverged from the content” |
| `source` from a closed set | **added**: `documents.test.ts` “rejects a provenance outside the known set” |
| Content format and version are the expected ones | **added**: `documents.test.ts` “rejects an invalid document before the write”, the `format` and `version` branches |
| Envelope markers `format`/`version` | **retired**: the address and the API version make them redundant, the record travels outward without markers (section "Documents") |
| `syncedAt` equals the request's server time | **retired**: the server sets `synced_at` and never sends it back out; a field sent by the client does not reach the row (“does not let into the storage fields that are not in the contract”) |
| `payload` content is opaque and unchecked | **retired and reversed**: the server parses the content with the same `parseDocument` as the client — `documents.test.ts` “rejects an invalid document before the write” |

### Share links

| Rule scenario | Where it's covered |
|---|---|
| Public `get` of a snapshot without sign-in | `shares.test.ts` “gives a snapshot to anyone without sign-in” |
| `get` by a malformed identifier — refused | `shares.test.ts` “rejects a corrupted link address” |
| Anonymous publication list — refused | `shares.test.ts` “does not list snapshots to an anonymous request” |
| Unrestricted list — refused | `shares.test.ts` “lists only one\'s own snapshots and does not give out their content”: the filter is not chosen by the client |
| A list filtered by another owner — refused | **added**: `shares.test.ts` “does not let someone else\'s list be requested by an address parameter” |
| One's own list allowed | `shares.test.ts` “lists only one\'s own snapshots and does not give out their content”; “returns an empty list, not a refusal, when there are no publications” |
| The publication's owner is the request's author | **added**: `shares.test.ts` “assigns the owner by the session and does not take it from the request body” |
| A snapshot cannot be changed | `shares.test.ts` “does not allow changing an already published snapshot even bypassing the route”; `schema.test.ts` “does not allow an UPDATE of a published snapshot” |
| `shareId` in the format `^[A-Za-z0-9_-]{16}$` | `schema.test.ts` “decides about shareId the same way as the client check”; `shares.test.ts` “rejects a link identifier of the wrong format” |
| Composition, types, and limits of snapshot fields | `shares.test.ts` “rejects a publication record of an unknown format”, “rejects an unintelligible work and names the places of the errors”, “rejects a title above the cloud limit”, “rejects a work above the cloud limit” |
| Deleting a snapshot by a non-owner — refused | **retired**: there is no revoking a publication (D-026), there is nothing to delete and no one to delete it |
| Deleting a snapshot by its owner allowed | **retired**: by the same decision; the opposite claim is checked instead — `shares.test.ts` “knows no revocation: a snapshot survives any attempt to remove it” |
| `publishedAt` equals server time | **retired**: there is no server-side publication timestamp in `shares`, the date comes from the device and is not interpreted by the server |
| `owner` is a non-empty string | **retired**: the owner became a foreign key into `users` and is nulled out when the account is deleted — `shares.test.ts` “leaves the link working and does not give it to anyone\'s list” |


### Catalog and discussion protection

| Rule scenario | Coverage |
|---|---|
| Existing shares stay undiscoverable after migration; names are never derived from email | `server/db/catalogMigration.test.ts`, `server/routes/catalog.test.ts` |
| Canonical idempotent creation, owner isolation, immutable snapshot, unlist/relist and anonymous fallback | `server/routes/catalog.test.ts` |
| Stable query-bound pagination and literal search; GET never increments views | `server/routes/catalog.test.ts` |
| Concurrent view deduplication, owner exclusion, expiry and safe aggregate ceiling | `server/routes/catalog.test.ts` |
| Real task targets, one replaceable vote, concurrent retries and account deletion | `server/routes/discussion.test.ts` |
| Comment idempotency, own deletion, no resurrection, live byline and target-bound pages | `server/routes/discussion.test.ts` |
| Private marks: no public name required, account isolation, idempotent marking and clearing | `server/routes/favorites.test.ts` |
| The bound on one list, room freed by unmarking, and mark-ordered publication pages | `server/routes/favorites.test.ts` |
| Browser fixture parity, including removed cursor boundaries and Unicode normalization | `src/testing/memoryCatalog.test.ts` |
