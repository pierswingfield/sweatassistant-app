# Phase 4 Batch A — 1Rebel and KARVE acceptance record

Status for both: **incomplete and hard-disabled**. `Mock verified` describes local fake transport, not tenant-specific live acceptance; `UI read` describes prior signed-in website observations, not authenticated API parity. No provider writes or activation have been performed.

| Required coverage | 1Rebel | KARVE |
|---|---|---|
| Link / renewal / unlink | Member-run live link, profile and renewal passed. Chrome fixture unlink removed only 1Rebel. | Member-run live link, profile and renewal passed. Chrome fixture unlink of the last gym led to signed-in onboarding with no gym chips. |
| Timetable / release / London isolation | Mock verified: actual route and adapter with process-local fake transport; public one-day catalogue and per-class release evidence. | Mock verified: actual route and adapter with process-local fake transport; public one-day catalogue and per-class release evidence. |
| Details / layout / availability | Public London sample: class details and 20-slot pick-a-spot layout observed. Actual adapter offline replay normalizes geometry and availability. Authenticated eligibility and booking remain unverified. | Public London sample: first-come-first-serve detail with null layout. Actual adapter offline replay normalizes to no slots. Authenticated eligibility and booking remain unverified. |
| Credits / membership | Live credits and memberships normalized as lists. One sample class returned no usable payment option. Positive entitlement remains unverified. | Live credits and memberships normalized as lists. One sample class returned no usable payment option. Positive entitlement remains unverified. |
| Bookings / waitlists / standby | Live upcoming reservation list returned HTTP 200 and parsed. Positive records, real waitlist, standby and write lifecycle remain unverified. | Live upcoming reservation list returned HTTP 200 and parsed. Positive records, real waitlist and write lifecycle remain unverified. |
| Favourites / preferences | Chrome fixture: independent timetable favourite and saved 1Rebel seat. The actual preference route returned that seat for 1Rebel only. | Chrome fixture: independently saved timetable favourite survived 1Rebel unlink and reload. Preferred Spot Maps is hidden. |
| Automation | Chrome fixture: one correctly scoped Auto-Book job using the saved seat; disabling and re-enabling preserves the pending job. Live execution and positive eligibility remain open. | Chrome fixture: another gym's matching class ID does not mark KARVE scheduled. Local scheduler replay found a first-come-first-served execution blocker. |
| History / calendar / notifications | Live 90-day history read passed. Local calendar and weekly reminder gating passed. Live push delivery remains open. | Live 90-day history read passed. Local calendar and weekly reminder gating passed. Live push delivery remains open. |
| Disabled state | Mock verified: registry and outbound guard prevent provider calls while disabled. | Mock verified: registry and outbound guard prevent provider calls while disabled. |
| Errors / settings | Chrome fixture: connected Settings, membership, booking-window copy and spot-map entry displayed. Tenant errors and settings mutations remain open. | Chrome fixture: connected Settings, membership and booking-window copy displayed. Tenant errors and settings mutations remain open. |

## Reproducible local route verification

Run `node Documentation/QA/gym-preview/batch-a-route-check.cjs` with Node 22. The spawned child alone marks candidates enabled, uses an isolated temporary SQLite database and synthetic local account, and intercepts adapter class-list transport; non-loopback network is blocked. The real normalized timetable route and Mariana Tek adapters receive colliding class IDs and both London and foreign region fixtures. This is a route/adapter isolation test, not a live provider test or shipped activation.

Public sign-in investigation: existing Chrome tabs remain signed in and were not signed out; the supported separate in-app browser was unavailable. The official product OAuth guide describes application-specific client IDs and registered callbacks, but does not provide either gym's client values. No login, registration, credentials or tokens were accessed.


## Synthetic account and reservation routes, 7 December 2026

[Account route check](../../QA/gym-preview/batch-a-account-check.cjs) runs the actual normalized profile, credits, bookings, waitlists and history routes and Mariana Tek adapter with child-only fake tenant responses, isolated temporary SQLite, synthetic accounts and non-loopback networking blocked. Both candidate configs are enabled only inside the disposable child. Different synthetic per-gym sessions and a second account validate ownership; a foreign-region reservation is excluded and a request for an unlinked gym is 403. Fixture responses do not establish real gym envelopes, session refresh, credentials, booking eligibility or action semantics.

```text
PASS 1rebel-uk: real profile, credits, bookings, waitlist, history routes; foreign region excluded
PASS karve-london: real profile, credits, bookings, waitlist, history routes; foreign region excluded
PASS account isolation: independent session and unlinked gym forbidden
```


## Authentication configuration gap, 7 December 2026

The existing [Mariana Tek adapter](../../../server/providers/marianatek.js) uses authorization-code grant with S256 PKCE and a public client: it constructs `${oauthBaseUrl}/authorize/` from configured `clientId`, `scope` and `redirectUri`; follows the login redirect; submits the gym email and password with CSRF and cookies to the returned login form; follows redirects to an authorization code; and exchanges the code plus verifier at `${oauthBaseUrl}/token/`. Refresh uses the same token endpoint with a refresh token and client ID, and can fall back to the stored gym login. The current authorize request does not set a `state` parameter; its token exchange does not supply a confidential-client secret. These facts describe existing adapter code, not verified behavior for the two candidates.

Mariana Tek's [official OAuth guide](https://guides.marianatek.com/auth) describes public-client PKCE as well as a distinct confidential-client authorization-code flow, includes `state` in its example, and requires the application's issued client ID and registered callback. Its [credentials guide](https://guides.marianatek.com/credentials) describes registering an application to obtain credentials; its [launch guide](https://guides.marianatek.com/launch-guide) describes production configuration and approved studio access. The existing C9 gym-onboarding workflow uses the gym’s publicly exposed web client configuration with the shared adapter and the member’s stored credentials; a separately registered Dibs application is an optional alternative, not an established prerequisite. No registration, communication, secret retrieval or real login was performed.

| Candidate | Verified input | Still needed to establish a supported route |
|---|---|---|
| 1Rebel UK | Public API host and London region; official login origin, authorize path, public client identifier, callback and scope. | Establish whether an official public-client entry supports Dibs’s PKCE exchange and authenticated reads. The observed website client differs from the existing shared embed client. |
| KARVE London | Public API host and London region; first-party modal and published website sign-in route. | Identify a supported Mariana Tek login bootstrap or establish a supported first-party auth and session contract. |

At this stage neither candidate configured `oauthBaseUrl`, `clientId`, `redirectUri` or `scope`. The official Web Integrations evidence below supersedes that state. The product guide’s templated tenant paths and the existing shared web-client precedent are leads, not proof of either candidate’s accepted callback or flow. The user supplies their gym email and password, not these internal public configuration values; follow the existing onboarding playbook to establish them from each official integration.


## Synthetic booking, cancellation and waitlist routes, 7 December 2026

The [isolated loopback check](../../QA/gym-preview/batch-a-write-check.cjs) runs actual normalized booking, cancellation and waitlist join/leave routes plus the actual Mariana Tek adapter for both candidate configurations. A child-only fake provider transport, synthetic accounts and temporary database are used; non-loopback network is forbidden. Success, no eligible payment option, unavailable spot, foreign-region class/reservation, provider waitlist failure and unlinked-account cases are exercised. None of these synthetic cases demonstrates actual tenant write parity or activation readiness.

An initial test wrongly assumed `nativeWaitlist: false` meant waitlist joining must be disabled. [The provider contract](../../../server/providers/base.js) defines it as whether the provider auto-fills, and Psycle legitimately sets it false; an attempted route gate was reverted before completion. The corrected test preserves existing waitlist behavior. Candidate configs remain hard-disabled; real booking, cancellation and waitlist actions were not used.

```text
PASS 1rebel-uk: fake book, eligibility, errors, cancel, waitlist join/leave and region isolation
PASS karve-london: fake book, eligibility, errors, cancel, waitlist join/leave and region isolation
PASS account isolation: unlinked gym write forbidden
```


## Stored-credential playbook correction and 1Rebel public bootstrap, 7 December 2026

[C9 gym onboarding](../../Workstreams/C9-gym-onboarding.md) explicitly reuses the tenant-aware Mariana Tek adapter; [platform research](../marianatek.md) records the JAB web OAuth client from its public web-integrations redirect, and C9 records Homerun and Barry’s public embed configuration. Existing JAB/Aarmy/Homerun/Barry’s registry entries use the same public web-client ID with tenant-specific iframe callbacks. That precedent is a lead, not proof that 1Rebel or KARVE uses the same callback or even the same first-party flow. The member’s gym email and password pass through `linkGymAccount`; if remembered, they are encrypted and used for reauthentication. A separately registered Dibs application is not a prerequisite established by this playbook.

The current official 1Rebel reserve page loads its [first-party site layout](https://www.1rebel.com/_next/static/chunks/app/%5Blang%5D/(site)/layout-4c31c17e22755323.js), whose login component calls `signIn.oauth2` using a provider label exported as `mariana-tek` in [this public chunk](https://www.1rebel.com/_next/static/chunks/1658-14f8da2fb6b88d6b.js). The helper is initialized with 1Rebel’s own origin in [this public chunk](https://www.1rebel.com/_next/static/chunks/3534-ca5643da9ce7fa2a.js). These are first-party frontend facts, not the actual Mariana client ID, callback, credential form or evidence of direct adapter compatibility. No public `marianaiframes` URL was found in the bounded downloaded chunks. KARVE’s public schedule HTML exposed no iframe host or OAuth markers; its actual official web/app bootstrap remains to be traced. The session stopped within the playbook’s 40-request limit. No real login, credential or token was accessed.

The candidates now have distinct mock identities while remaining hard-disabled. [Local mock credential check](../../QA/gym-preview/batch-a-stored-credentials-check.cjs) uses the actual link and re-login functions with synthetic passwords, encrypted storage, isolated database and blocked network. It verifies the application path, not real tenant authentication.


## Official KARVE frontend sign-in source, 7 December 2026

The official KARVE schedule HTML exposed twelve first-party JavaScript assets, fetched sequentially from that HTML without a login attempt. Gemini Flash located sign-in handling in [the official published chunk](https://karve.club/_next/static/immutable/chunks/2hoykl1eyi8u3.js); the exact code was then inspected directly. Its public frontend uses a same-origin JSON `POST /account/auth`, and contains a sign-in branch with `mode: signin`, `email` and `password` fields. It also reads same-origin `/account/status`. No request was made to the authentication endpoint; no credential, token, cookie or response body from a real user was inspected.

This demonstrates the website's frontend entry, not its server-side implementation, upstream Mariana Tek client, callback, session shape or whether Dibs can use the current adapter against the tenant. It is not evidence that this first-party endpoint can safely be substituted as a Dibs provider API. The shared stored-credentials workflow remains the intended route; establish the actual supported public web-integration bootstrap and tenant-compatible auth/read responses before populating OAuth configuration or asking the user to link in an isolated app. A signed-out Safari public timetable was reachable, but its window became unavailable before the 1Rebel sign-in panel could be inspected; existing signed-in Chrome sessions were not signed out.


## Observed signed-out sign-in flows, 7 December 2026

In a new Chrome Incognito window, the official [1Rebel timetable](https://www.1rebel.com/en-gb/reserve) → **Sign in** → **LOG IN** opened `https://1rebel.marianatek.com/auth/login/`, with **Email** and **Password** fields. The browser-visible continuation URL provided the following public parameters:

| Field | Observed value |
|---|---|
| Authorization URL | `https://1rebel.marianatek.com/o/authorize` |
| Client ID | `KLD07dAtVmoiLMrcTtvfwng1u5n008JhQaUSaktN` |
| Callback | `https://www.1rebel.com/api/auth/callback/mariana-tek` |
| Scope | `read:account` |
| Response type | `code` |
| PKCE | No `code_challenge_method` was present in the observed authorization URL. |

The client ID differs from the shared web-embed value in the existing registry; the configured scope and response type match the observed `read:account` and `code`. The adapter also requires `oauthBaseUrl`, `clientId` and `redirectUri`, adds the S256 PKCE challenge to authorization and sends its verifier during token exchange. The initial browser check followed the official sign-in UI. The separately authorized, credential-free S256 check below verifies the redirect only. The [Mariana Tek OAuth guide](https://guides.marianatek.com/auth) documents separate exchanges for confidential authorization-code clients and PKCE clients. The observed pre-login URL does not establish the registered client type, whether it accepts a separate PKCE request, or whether the exchange will work with Dibs. Do not configure this client or treat the read scope as proof of reservation support. No credentials, cookies, codes, tokens or session parameter values were retained in this record.

In that same isolated window, the official [KARVE account page](https://karve.club/account) → **Sign in or create account** opened a same-origin form with **Email** and **Password** fields. No external Mariana Tek redirect occurred before credential submission. This corroborates the published first-party sign-in code described above. The backend exchange and session contract remain unverified. Neither form was submitted. Both registry entries remain disabled.


### One approved credential-free 1Rebel S256 authorization check

A single GET to the observed `https://1rebel.marianatek.com/o/authorize` used the recorded public client ID and callback, `read:account`, response type `code` and a freshly generated S256 challenge. Automatic redirects were disabled. Mariana Tek returned **HTTP 302** to its own `/auth/login/`, matching the destination in the earlier official browser trace. The nested continuation retained the same public client ID, callback and scope, and preserved the S256 method and challenge. No rate-limit signal appeared. No redirect was followed, login page loaded by this request, or credentials submitted. No response cookies or raw session parameters were retained.

The authorization redirect accepts the shape tested. It does not establish credential submission, token exchange with the verifier alone, token scope, renewal or tenant API parity. Next, confirm a controlled end-to-end sign-in on an authorized account in an isolated app without exposing credentials in the receipt. This is a 1Rebel result only. Both runtime entries remain disabled and unchanged.


### Isolated 1Rebel account-link test prepared offline

The original one-shot 1Rebel link check exercised the real Dibs adapter and `linkGymAccount`. The candidate override exists only in that process, with an in-memory SQLite database, no background workers and `rememberLogin=false`. At this preflight stage no live request was performed; the later approved member-run test is recorded below. The Node 22 `--check` mode blocks external sockets, substitutes synthetic responses, and verifies that the stored link contains no remembered email or password. It does not establish real auth parity.

For that original live check, the member ran the script with Node 22 and `--live` in their own interactive terminal. They enter their 1Rebel email and password at hidden prompts. The inputs are never command arguments, environment variables, or log output. The script uses the observed 1Rebel client ID, callback and scope only inside that process. It reports method, path and status without query strings, headers or response bodies.

The live run would issue only the authorize GET, the login form GET and one credential POST to 1Rebel's Mariana Tek host, follow a bounded same-tenant authorization redirect if necessary, exchange the code, and read `/me/account` (with the app's optional profile fallback). The exact browser probe used `/o/authorize`; the unchanged adapter emits `/o/authorize/`, so a live run also checks that path variant. The harness does not follow an off-tenant callback or allow session renewal, bookings, cancellation, waitlist, payments or any other provider route. It caps the run at eight requests and stops on refusal, an unexpected redirect or a rate-limit signal. No real gym or shipped configuration is enabled.


### Approved member-run 1Rebel link stopped at token exchange

The member ran the isolated link check from their own terminal and shared only these statuses:

```text
GET /o/authorize/ HTTP 302
GET /auth/login/ HTTP 200
POST /auth/login/ HTTP 302
GET /o/authorize/ HTTP 302
POST /o/token/ HTTP 401
```

The adapter reaches the final POST only after reading a nonempty authorization code; the test harness also requires it to come from the observed 1Rebel callback. This establishes that the flow reached code exchange. It does not establish an authenticated Dibs session. No profile read or local link followed the 401. The run did not report an OAuth error enum, so the cause remains unknown. The live test did not exercise refresh, booking, cancellation or waitlist.

[RFC 6749 §5.2](https://www.rfc-editor.org/rfc/rfc6749#section-5.2) allows HTTP 401 for `invalid_client`, which narrows investigation toward client authentication settings if the enum is present. `invalid_grant` instead directs investigation toward the code, registered redirect or client binding, and the [OAuth PKCE standard](https://www.rfc-editor.org/rfc/rfc7636#section-4.6) specifies `invalid_grant` for a verifier mismatch. HTTP 401 alone cannot establish a confidential client or identify the required exchange.

The updated harness reports the failing step, HTTP status, allowlisted OAuth error enum and only the Basic/Bearer challenge scheme classification. It never prints descriptions, raw headers or callback URLs. Its offline `--check-401` mode uses a synthetic `invalid_client` response and exercises the full five-request shape through the real adapter. That label is fixture data, not the observed 1Rebel error. No live retry was performed. A separately approved one-shot retry would now distinguish client authentication from grant rejection, without asking the member for OAuth parameters or raw response data. Runtime configurations remain disabled.


### Diagnostic retry identified client rejection — 1Rebel

The member ran the revised isolated harness once. Their redacted output was:

```text
GET /o/authorize/ HTTP 302
GET /auth/login/ HTTP 200
POST /auth/login/ HTTP 302
GET /o/authorize/ HTTP 302
POST /o/token/ HTTP 401
OAuth error: invalid_client; authentication challenge: bearer
```

The unchanged adapter read a nonempty code at the expected callback before making the token request. No profile read or local account link followed. [RFC 6749 §5.2](https://www.rfc-editor.org/rfc/rfc6749#section-5.2) defines `invalid_client` as rejected client authentication, with unknown client, absent authentication and unsupported authentication among its examples. The Bearer challenge classification does not establish a fix. The observed first-party 1Rebel website client was rejected for Dibs's attempted exchange; whether this is a confidential client or what authentication the client requires is still unproven. No token, code, credentials, raw headers or session values were supplied to this record. No further attempt using that configuration is planned without materially different evidence.

### Provider-documented C9 discovery path for both tenants

Mariana Tek distinguishes its [pre-built Web Integrations from custom Customer API implementations](https://guides.marianatek.com/ways-to-build). Its [Mariana Tools documentation](https://docs.marianatek.com/docs/web-integrations/mariana-tools) describes a public tenant demo and a tenant-specific developer page with a customized **All Locations** account embed. Its [setup guide](https://docs.marianatek.com/docs/web-integrations/getting-started) shows that the official embed loads tenant-specific scripts and an account integration. Existing C9 integrations derived their shared web-client settings from their public embed flows. The 1Rebel site's own OAuth client differs from that earlier shared client, and the targeted official-source search found no 1Rebel-specific Web Integration reference.

The documented lookup for known tenant names gives these next read-only checks. Neither page has been requested in this pass:

- **1Rebel:** [1Rebel Mariana Tools developer page](https://1rebel.marianatools.com/developer). If it publishes an account embed, inspect the tenant's own public configuration and, with separate authorization, its sign-out login initiation. A shared web client and a tenant callback observed together would establish a materially different candidate from the rejected website registration. A developer page alone would not prove the availability of that route.
- **KARVE:** [KARVE Mariana Tools developer page](https://karveclub.marianatools.com/developer). Check independently for the same public embed evidence. If it is unavailable or points back to the known first-party sign-in path, determine whether the studio documents a supported session interface. The JavaScript form endpoint alone is not enough to implement one.

If neither tenant supplies a supported public embed, Mariana Tek [documents an issued OAuth client for customer-scoped integrations](https://guides.marianatek.com/credentials) as a distinct legitimate option. Availability for these tenants is unverified. No client secret was requested or inspected, no runtime configuration changed, and neither gym was enabled.


### Official Web Integrations login verified for both candidates

Chrome opened [1Rebel's](https://1rebel.marianatools.com/developer) and [KARVE's](https://karveclub.marianatools.com/developer) official Mariana Tools developer pages. Each verified tenant published its own Web Integrations script host and the All Locations `data-mariana-integrations="/account"` snippet. In a separate signed-out Chrome window, the corresponding official demo showed **Log in**. The account embed opened; its **Log in now** control led to the tenant's Mariana Tek email/password form. No credentials were submitted during these observations.

Both publicly visible authorization continuations used the existing C9 shared web client, scope `read:account`, response type `code`, and PKCE method `S256`:

| Candidate | Observed authorization and login | Observed callback |
|---|---|---|
| 1Rebel | `https://1rebel.marianatek.com/o/authorize/` and `https://1rebel.marianatek.com/auth/login/` | `https://1rebel.marianaiframes.com/iframe/callback/` |
| KARVE | `https://karveclub.marianatek.com/o/authorize/` and `https://karveclub.marianatek.com/auth/login/` | `https://karveclub.marianaiframes.com/iframe/callback/` |

These origins and callback values are configured in [the registry](../../../server/gyms.config.js); both candidates remain disabled. The scopes, client and callbacks are those observed in the official embed, distinct from the 1Rebel first-party website authorization client. No runtime adapter code was changed.

The [two-gym embed link harness](../../QA/gym-preview/batch-a-embed-link-check.cjs) now reads the actual disabled registry config and enables only the selected candidate in its disposable process. The Node 22 `--check 1rebel-uk` and `--check karve-london` offline replays passed authorize → sign-in form → credential POST → authorize → exchange → profile. Synthetic 401 refusals for both stopped at token exchange with redacted details and no linked account; the candidate test still passed disabled guards, London filtering, and release behavior.

The next end-to-end check is one isolated member-run `--live 1rebel-uk` and `--live karve-london` invocation. Credentials are entered at hidden prompts in the member's own interactive terminal. Each process permits at most eight same-tenant requests for authorization, login, token exchange and profile only, with an in-memory database and no remembered credentials. The prior website-client `invalid_client` result remains valid for that different client; the confirmed embed client's exchange and profile read must still be tested.


### Member-run official embed results

The member ran the private one-shot harness against the two configured Web Integrations clients. They supplied only the following request traces and results. No credentials, tokens, cookies or profile values were shared.

| Step | 1Rebel | KARVE |
|---|---|---|
| `GET /o/authorize/` | 302 | 302 |
| `GET /auth/login/` | 200 | 200 |
| `POST /auth/login/` | 302 | 302 |
| `GET /o/authorize/` | 302 | Not reached |
| `POST /o/token/` | 200 | Not reached |
| `GET /api/customer/v1/me/account` | 200 | Not reached |
| Isolated Dibs link | PASS: linked and read profile in memory | Failed at credential submission after 3 requests |

1Rebel's live result confirms the shared embed exchange and initial authenticated profile read through the actual app linking path. The isolated attempt used no remembered credentials or persistent database; live renewal, automatic re-login, and other authenticated operations remain unverified. The earlier HTTP 401 is still evidence about the different first-party client.

KARVE's HTTP 302 does not identify whether the password was accepted or rejected. The original sanitized trace did not include the redirect classification, and neither code exchange nor profile read was attempted. The harness now reports any refusal using a fixed destination class (same tenant, registered callback host or other origin), a fixed path class, and only the presence of `code`, `error` and `next`. It also distinguishes a missing/malformed Location and provider refusal/rate-limit signals. No redirect URI, parameter value, header value, or account value is printed, and the network allowlist has not been enlarged. Offline `--check-redirect` fixtures verify a blocked external target and a blocked same-tenant path, both stopping after three requests with no linked account. One private KARVE-only retry can now identify which branch is needed. No new live action was performed by the agent. Both shipped entries remain disabled.

Node 22 verification for the registry change: `npm test` exited 0 with 135/135 server suites, 139 client test files and 1,145 client tests passing. The client build passed with existing bundle-size warnings. The subsequent harness-only diagnostics passed separate offline success and blocked-redirect replays for both candidates.


### KARVE redirect recheck and 1Rebel renewal preflight

In a later private KARVE run, the member's trace again reached credential submission: authorize 302, login form 200, credential POST 302. The redirect diagnostic identified **same tenant; other auth path; parameter name `next`**. This is not evidence of what page it targets, password acceptance or rejection, or an authentication error. The [Mariana Tek external-auth reference](https://guides.marianatek.com/ext_auth) documents `next` as a continuation parameter, but its documented external-auth path is different and provides no candidate-specific answer. The harness still blocks this unknown redirect.

The updated diagnostic reveals only same-tenant auth-path fragments composed of a fixed vocabulary of generic route words. It masks all other fragments and every query value. In the synthetic check, an unrecognized part was replaced by `[redacted]` and the request stopped before any redirect, profile or exchange call. This fixture does not identify the real KARVE route. The next observation can use [KARVE's official embed demo](https://karveclub.marianatools.com/) in a separate browser session. The member signs in themselves and shares only the next screen heading or whether the account opens. No credentials, codes or URL queries should be shared. This tests the official path without relaxing the harness.

For 1Rebel, `--live-renewal 1rebel-uk` in the [embed link harness](../../QA/gym-preview/batch-a-embed-link-check.cjs) is an opt-in check. It links once into an in-memory database, submits exactly one refresh-token grant through the actual adapter, verifies the returned profile belongs to the same provider account, and reads credits and memberships. No email or password is passed into refresh, and the guard blocks further credential requests once renewal begins. It accepts only the exact 1Rebel host, authorized path/method set and initial/refresh grant types, with eight requests available for initial linking and twelve total. It stops on rejected authentication. Only method/path/status and fixed categorical checks are printed. No booking, waitlist, purchases, background workers or persisted credential or session storage are involved.

Node 22 offline success verified the real refresh call and three post-renewal reads with the synthetic renewed token. Synthetic refresh HTTP 401 stopped after seven requests with no fallback login or later reads. The later member-run checks are recorded below. Bookings, history and eligibility remain separate acceptance rows.


### KARVE browser handoff and 1Rebel credential-response diagnosis

After the member completed sign-in in the isolated Chrome window, the official Mariana Tools demo displayed the KARVE account iframe with the **Account** heading and account navigation. No password form remained in view. This confirms the official browser sign-in reaches the account for this member. The intermediate same-tenant auth route was not visible in the final account state or the existing safe trace. This observation does not establish that Dibs handles it. No account values or session material were recorded. If we need that branch, a single private KARVE harness run with the fixed-vocabulary path diagnostic can identify a safe route category without broadening the allowlist.

The member's separate 1Rebel `--live-renewal` run produced authorize 302, login form 200 and credential POST **200**, then stopped after three requests at credential submission. No code exchange, refresh-token grant, profile, credit or membership read was attempted. The successful initial 1Rebel link and profile read remain separate valid evidence. A 200 status alone cannot distinguish a repeated sign-in screen, an input error, an interaction requirement or another response.

The isolated harness now reports only whether that response is recognized as HTML, has the sign-in controls, or contains fixed, allowlisted phrase indicators for credential rejection, an interactive verification step or a rate-limit or lock message. It does not output page text or values. In the synthetic 200 replay it detects the fixture's sign-in form and phrase while ignoring a second phrase inside a script. It stops before exchange, linking or renewal. The actual response was not captured, so the fixture's classification says nothing about the live cause. Prefer an official 1Rebel embed sign-in with the same credentials in the member's browser to establish whether a user-facing prompt appears. An instrumented one-shot retry is useful only if that check leaves the response unexplained.


### Public class details and layout verification

The official [Customer API documentation](https://docs.marianatek.com/api/customer/v1/redoc/) links the [Customer API OpenAPI schema](https://docs.marianatek.com/api/customer/v1/schema/). Its `GET /classes/{id}` operation, **Get Class Details**, explicitly describes layout data for pick-a-spot classes and distinguishes logged-out requests. That established the route before any member-tenant request.

From the [previous public London timetable capture](public-release-sample-2026-12-19.json), one known class ID per gym for **19 December** was selected. One unauthenticated GET was made per selected tenant class, sequentially without following redirects, sending credentials, or invoking any booking control. Both returned HTTP 200 JSON and region `48541` with no stop signal. The [sanitized detail capture](public-class-details-2026-12-19.json) retains only the class, location, availability and geometry fields needed for adapter verification; it excludes instructors, account fields, credentials and response headers.

| Verified sample | Public class detail | Offline actual adapter |
|---|---|---|
| 1Rebel Clapham, class `644812` | `pick-a-spot` with 20 layout entries and eight available spots | 20 normalized coordinate pairs, eight available slots and no available Trainer slot |
| KARVE Kensington, class `13372` | `first-come-first-serve` with `layout: null` | Zero selectable slots |

The [candidate test](../../../server/test-gym-expansion-candidates.js) replayed both real captures through `fetchEventDetails` with stubbed HTTP and also rejected a foreign-region detail. These samples verify the public class-detail layout branches. They do not establish availability for other classes or authenticated eligibility/action behavior. No runtime capability was changed. Both registry candidates remain disabled.

### Customer contract audit and account pagination

The [official Customer OpenAPI schema](https://docs.marianatek.com/api/customer/v1/schema/) documents `GET /me/account`, paginated `GET /me/credits`, `GET /me/memberships` and `GET /me/reservations`, class payment options, reservation creation, cancellation and spot swap. This establishes the published paths and shapes, not a successful live authenticated action on either tenant.

A single public config read per tenant gave HTTP 200. The [sanitized config receipt](public-customer-config.json) shows external client auth and account verification flags false on both, and post-autofill waitlist notification true. None establishes the actual login redirect or member-specific verification, and an auto-fill notification flag does not establish how either tenant admits members from its waitlist. 1Rebel's response did not echo the hostname slug in the schema-name check; no identity or configuration change was made from that field.

**Reproduced root cause, before adapter edit:** Mariana Tek's credit and membership envelopes expose a continuation, but the Dibs adapter read one page of each. The isolated real account route failed `1rebel-uk credits must include page two`. Chrome Home in the same synthetic app showed 2 credits per gym, omitting the second page's 3 credits. An active membership on a later page could also be missed. The fixture server used no genuine gym traffic and no real account.


**Fix and repeat checks:** the shared Mariana Tek adapter now uses the existing bounded account-collection pattern for credits and memberships, and preserves upcoming-reservation scoping. It follows only same-origin continuations for the same resource, rejects repeated or unsafe links, and reports a page failure rather than returning a partial list. The account-route fixture passes both gyms' complete credit lists and later active memberships, while rejecting a foreign continuation and withholding the first page when the next page returns HTTP 503. Real Chrome on a fresh loopback origin (no previous service worker or storage) displayed **5 credits** for both gyms in Home and the header, up from two each in the baseline. Both Chrome runs used the same synthetic account and no external gym network. This verifies a shared adapter behavior but does not establish either tenant's live entitlement, waiver state, extra login step or session renewal.

The Node 22 full suite exited 0 after the shared change: 135/135 server suites, 139/139 client files and 1,145/1,145 client tests. The isolated account checks, renewal/login offline replays, syntax, local evidence links and `git diff --check` also passed.

## Member-run live links and session renewal, 7 December 2026

The member supplied the sanitized status output from the current [private harness](../../QA/gym-preview/batch-a-embed-link-check.cjs). Both runs completed the same initial link sequence:

```text
GET /o/authorize/ HTTP 302
GET /auth/login/ HTTP 200
POST /auth/login/ HTTP 302
GET /o/authorize/ HTTP 302
POST /o/token/ HTTP 200
GET /api/customer/v1/me/account HTTP 200
```

KARVE reported `PASS karve-london: linked and read profile in memory; no remembered credentials or persistent database`. This establishes the standard link for the tested member; what caused the earlier alternate redirect remains unknown.

1Rebel also completed a second `POST /o/token/` with HTTP 200 and reported `PASS 1rebel-uk: refresh-token grant accepted; no fallback login`. The subsequent profile, credits and memberships requests all returned HTTP 200, and the harness confirmed the same profile and normalized lists. The status output excludes account values and does not establish a usable credit or eligibility for a specific class.

KARVE subsequently passed the same guarded renewal check. The member reported the six initial requests above, then a second `POST /o/token/` with HTTP 200 and `PASS karve-london: refresh-token grant accepted; no fallback login`. The profile, credits and memberships reads all returned HTTP 200 and the harness confirmed the same account and normalized lists. There were also separate passing offline link and renewal replays for KARVE. Neither member-run check verified persisted credential recovery, unlinking, eligibility, or real reservations or waitlists. Both candidates remain disabled.

## Chrome app settings and spot-map capability, 7 December 2026

The actual Dibs app ran in Chrome with the candidates exposed only by a disposable loopback process, an isolated synthetic account, and outbound server traffic blocked. Home and the header displayed both gyms, five fixture credits per gym and two fixture bookings. Both connected Settings pages displayed membership and the per-class release policy.

Before the registry change both Settings pages displayed **Preferred Spot Maps** and **Manage maps**. The Settings renderer treats an omitted capability as enabled. All 22 KARVE classes in the [one-day London sample](public-release-sample-2026-12-19.json) were first-come-first-served (7 Kensington, 8 Chelsea and 7 Victoria), and the selected class detail contained no floor plan. All 247 sampled London 1Rebel classes were pick-a-spot. Based on that bounded sample, the disabled KARVE configuration now explicitly hides the spot-map Settings entry. A fresh loopback origin and database verified in Chrome that KARVE still opened as connected and omitted **Manage maps**, while 1Rebel continued to show **Preferred Spot Maps** and **Manage maps**. The flag applies to this Settings entry. Timetable and booking still use the layout returned for each class.

After the registry change, Node 22 `npm test` exited 0 with 135/135 server suites, 139/139 client test files and 1,145/1,145 client tests passing. `git diff --check` exited 0.

## Class eligibility and reservation read check

The [private harness](../../QA/gym-preview/batch-a-embed-link-check.cjs) can exercise the actual adapter's class payment-options read, upcoming reservation list, and 90-day history in one short member-run check per gym. Use Node 22 and `--live-account-reads 1rebel-uk` or `--live-account-reads karve-london`. Each run links in memory, uses tenant-bound read paths after linking, and reports HTTP statuses, whether the selected class had a usable option, and whether the lists parsed. The class IDs come from the public London capture and both had opened by 7 December: 1Rebel High Street Kensington Reshape `645033` and KARVE Kensington `13372`, both on 19 December. Refresh, booking, waitlist, cancellation and payment are outside this check.

Node 22 offline `--check-account-reads` passed for both with synthetic inputs: valid or ineligible options classified correctly, and upcoming reservations and recent history parsed. A successful live run will establish the read shape and one member's class eligibility result. Empty lists do not establish positive booking or waitlist examples, and one class does not establish entitlement across class types.

The member then supplied passing `--live-account-reads` output for both gyms. The current adapter linked and read the profile, and returned the following read-only results:

| Gym and London class | Payment options | Upcoming reservations | Last 90 days of history |
|---|---|---|---|
| 1Rebel High Street Kensington Reshape `645033` | HTTP 200, no usable option | HTTP 200, parsed | HTTP 200, parsed |
| KARVE Kensington `13372` | HTTP 200, no usable option | HTTP 200, parsed | HTTP 200, parsed |

These status lines do not indicate the count or contents of either reservation list. No eligible payment option was available for the two sampled classes in these runs, so there is no basis for a real booking test on them. The next positive lifecycle check requires a disposable member with an eligible option and a specific low-risk class and action, or an explicit waiver before rollout. 1Rebel standby remains unresolved separately from the reservation list read.

## Chrome timetable favourites and gym unlinking, 7 December 2026

The disposable, network-blocked Chrome fixture offered one class per gym with matching studio identifier, class identifier, weekday and time. Favouriting 1Rebel added only its class to Settings → Favourites. Favouriting KARVE then marked both. Unlinking 1Rebel removed its header chip and favourite from the app while KARVE remained connected and its favourite survived reload.

Before the client change, unlinking the last gym entered onboarding but showed a phantom `psycle-london: 0 credits available` chip because the header used the first catalogue entry for an empty link set. The client now clears the chip region when no usable links remain and still renders the sign-in status for linked gyms that need authentication. A fresh Chrome origin using the rebuilt client repeated both unlinks. KARVE remained the sole chip after unlinking 1Rebel. After unlinking KARVE, the signed-in account entered onboarding with zero gym chips, including after reload. This check used only the fixture's in-memory Dibs account and sent no gym requests.

The actual local routes confirmed the fixture member could still sign in, `GET /api/my-gyms` returned an empty list, and gym-scoped favourites returned HTTP 409. A different fixture account retained its own 1Rebel link and read its favourites with HTTP 200. For reproduction, launch the existing loopback-only account preload with `BATCH_A_BROWSER_FIXTURE=1` and the built client, using a disposable database.

Node 22 `npm test` exited 0 with 135/135 server suites, 139/139 client files and 1,145/1,145 client tests. The production client build exited 0 with existing chunk warnings. The isolated account check and `git diff --check` also passed.

## Chrome spot preferences and Auto-Book queue isolation, 7 December 2026

Chrome selected and saved fixture seat 1 on the real Dibs 1Rebel spot map. The studio displayed **1 preferred spot**. The actual preference endpoint returned the seat in the 1Rebel scope and returned no preference for the colliding studio ID in KARVE's scope.

Before the client change, one 1Rebel job stored by the application made both gyms' matching class IDs appear scheduled. The timetable now reuses the gym-aware queue lookup used by the edit action. A fresh Chrome origin repeated the check and displayed **Sched.** only for 1Rebel, with **Auto-Book** still offered on the KARVE row. The actual queue endpoint returned exactly one pending 1Rebel job with the saved seat. Disabling 1Rebel hid it while KARVE stayed available, and re-enabling restored the same job and preference.

A separate network-blocked replay invoked the actual scheduler for a KARVE first-come-first-served fixture. A class without a layout produced zero booking attempts and went directly to the legacy `PUT /waitlists/fixture-fcfs` fallback, which the fake transport rejected. The scheduler currently never calls the existing adapter's slotless booking path for this case. This is a release-time blocker independent of the queue display. No scheduler replay in this check used a real gym or made a reservation.

## Calendar feed identity and notification settings, 7 December 2026

Chrome enabled the fixture account calendar and included Auto-Book. The actual feed returned HTTP 200 as iCalendar and included the 1Rebel queued class as tentative. It also returned confirmed fixtures from both gyms, but the two shared the same UID. New candidate UIDs now include the stable gym ID and keep the same identity across statuses. Existing tenants retain their published UIDs. The real loopback calendar route recheck returned two distinct confirmed UIDs for the colliding provider class IDs, with both gyms represented.

Notification Preferences in Chrome showed both gyms' weekly-release reminders disabled. The copy now says the reminder is available for gyms with a weekly booking release. After reloading, both toggles remained disabled and the fixture member's cancellation-reminder opt-out persisted. The actual settings route confirmed the saved opt-out. No device was registered and no push was sent.

## First-come-first-served scheduler and paid booking evidence, 7 December 2026

KARVE and JAB Recovery publish the same slotless class-detail shape: `layout_format: first-come-first-serve`, `layout: null`, `available_spot_count`, `spot_options` and a per-class booking start. 1Rebel's captured pick-a-spot class publishes the same availability and release fields with a populated `layout`. Both candidate captures report `is_free_class: false`, and the authenticated payment-option samples had no usable option. JAB's historical production captures document the paid reservation, cancellation and waitlist response shapes. The candidate write probes use fake transport.

The focused scheduler replay now verifies a standard slotless request with an eligible payment option, a synthetic JAB free booking with neither `spot` nor `payment_option`, a full class with an eligible open waitlist, closed and ineligible cases with no writes, and 1Rebel's assigned-seat booking. The user waived a paid live booking test, asked that no credits be purchased, and moved 1Rebel standby to the backlog. Paid booking support on the two candidates is an assumption based on the shared contract. Both candidates remain disabled.
