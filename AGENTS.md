# AGENTS.md — Dibs

Dibs (formerly Sweat Assistant / Psycle PWA) is a multi-gym class-booking assistant: an Express + SQLite server that runs auto-book, auto-upgrade, booking sync, reminders and a calendar feed 24/7, plus a Vite PWA (iOS 16.4+ via Add to Home Screen, Web Push). Gyms: Psycle London (CodexFit platform) and JAB Boxing (MarianaTek platform), each behind a provider adapter.

## Start here

- **What is deployed, where, and how to ship**: [Operations/CURRENT.md](Documentation/Operations/CURRENT.md). Read it before any deploy. `./deploy.sh` targets dev, `--experiment` experiment, `--prod` prod (typed confirmation). All three ship the working tree: review the diff and target first.
- **What to work on next**: [Workstreams/README.md](Documentation/Workstreams/README.md), the roadmap and single source of status.
- **How to work an item**: [Workstreams/AGENT_PROTOCOL.md](Documentation/Workstreams/AGENT_PROTOCOL.md). Mandatory: verify, change, re-verify.
- **How the system works**: [Architecture/README.md](Documentation/Architecture/README.md) indexes one file per topic. Read the one matching the code you touch before editing it.
- **Other references**: [DESIGN.md](Documentation/DESIGN.md) (how the UI looks and reads; behaviour is in client.md), [TESTING.md](Documentation/TESTING.md) (test layers; read before adding a test), [LIVE_VERIFICATION_PLAYBOOK.md](Documentation/LIVE_VERIFICATION_PLAYBOOK.md) (any check against a live gym API), [Services/](Documentation/Services/) (provider platform notes), [QA/USER_FLOW_VALIDATION_PLAN.md](Documentation/QA/USER_FLOW_VALIDATION_PLAN.md).

## Commands

```bash
npm run install:all   # install everything
npm run dev           # server (:3000) + Vite client (:5173, proxies /api)
npm test              # ALL server suites + client vitest
npm run build:client  # production client build
```

Dev login: `dev@psycle.com` (any password) links every gym that declares a `devMock` in `gyms.config.js`; details in [reference.md](Documentation/Architecture/reference.md#dev-mode-mocks). `npm test` covers server and client units only: a browser smoke test is required before deploying client changes.

## How to work

- **Verify first, in a real browser.** Before changing code for a backlog item, confirm the bug or change in the code and, for anything user-visible, in a real browser; for server-only items use a failing test or a request. Record the evidence.
- **Real browser:** prefer `agent-browser-oracle` through `mcp-gateway` (`list_commands`, then `invoke_command`) or its direct Codex MCP; pass `project: "dibs"` to every tool. `browser_session` with `action: "open"` returns the project viewer link; navigate first, then give that link to the owner for handover and pause browser calls until they finish. Use `browser_resize` for viewport dimensions. Sessions are separate but project names do not restrict gateway clients; use test accounts and avoid capturing credentials. Use the user's Chrome via CDP or a supported Chrome integration when necessary. jsdom, curl and fresh headless browsers do not count. If no real browser is reachable, report `BLOCKED: no real-browser access`.
- **Measure what the user sees.** A fix is done when the visible symptom is gone in the browser, measured on the element the user looks at, not on a proxy (cell edges, a green suite).
- **Verify pushed changes through GitHub Actions.** Use checks for the latest PR revision or exact pushed commit as the full-suite and build evidence. For local-only work and failure triage, follow [Agent protocol §3](Documentation/Workstreams/AGENT_PROTOCOL.md#3-re-verify-after-the-change).
- **Offload bulk reading to Gemini** (`gemini-delegate`, `Model: 'flash'`) for summarising, triage and locating code. It has no browser and makes no edits.
- **Every ID gets a gloss.** Item IDs (`C3-4`, `U1-2`) are stable; use them bare in commits and code comments. In chat, reports and doc prose, add a few words: "C2-4 (the single ranged timetable fetch)".
- **Large designs get a spec** in `Documentation/Workstreams/`, linked from the item. Archived docs stay archived.

## Invariants

Each is enforced by a test or has bitten in production. Detail and history are in the linked file.

1. **No gym is privileged above `server/providers/`.** Three layers: platform module (protocol), `gyms.config.js` entry (instance + policy), everything else (normalized types + capability flags). No literal gym id, dev email or `Europe/London` in core code. Pinned by `test-no-gym-privilege.js`. → [multi-gym.md](Documentation/Architecture/multi-gym.md)
2. **Per-user reads scope to `db.resolveActiveGymId`; cross-user background scanners do not, and route each row by `row.gym_id` using `db.getUserSession(userId, row.gym_id)`.** → [multi-gym.md](Documentation/Architecture/multi-gym.md), [background.md](Documentation/Architecture/background.md)
3. **Provider ids collide across gyms.** Any Map, Set or cache key built from an event, slot, studio or booking id carries the gym id. Pinned by `test-gym-isolation.js`.
4. **Release times are computed on the server only.** The client reads the stamped `releaseAt`. An unknown release is `null` and means skip, never "open now".
5. **Mocks mirror the live envelope.** Copy shapes from `server/fixtures/codexfit-v2/*.json`; this bug class has shipped three times. → [providers.md](Documentation/Architecture/providers.md)
6. **Unknown means permissive.** An unknown capability flag is ON; an unloaded credit balance is `null`, not `0`; a capability or balance question in a list is asked per row with that row's gym (`canForGym`).
7. **Every modal is a full-screen page on mobile via `openPage` in `client/src/ui/modal-nav.js`, except a short-choice bottom sheet (no text entry except an in-place filter field, nothing opened further) via `pushLayer`; both register on the back stack, and `nav-controller.js` is the only history writer.** → [client.md](Documentation/Architecture/client.md), [DESIGN.md](Documentation/DESIGN.md) §3.7
8. **Provider and server text in markup goes through the one `escapeHtml`**; URLs through `ui/safe-url.js`. Scripts and event handlers stay out of HTML (the CSP blocks them). → [accounts-security.md](Documentation/Architecture/accounts-security.md)
9. **The Dibs account and gym logins are separate.** `users.email` is the account; `user_gyms.gym_email` is the gym login, and NULL never falls back. A gym credential is never a recovery factor.
10. **Secrets at rest stay sealed.** `ENCRYPTION_KEY` is never rotated on a live DB; only `db.js` reads `user_gyms.session_json`.
11. **The app name comes from `APP_NAME` via `config.js`.** Storage keys, CSS classes and caches use the neutral `app` prefix. Pinned by `test-no-hardcoded-app-name.js`.

**Owner modules** are the only reader/writer of their data; go through them: `booking-sync.js` (`booking_cache`, `waitlist_cache`), `class-history.js`, `teams.js`, `email.js` (all mail), `account-email-tokens.js`, `feedback.js`, `announcements.js` (What's New), `landing-events.js`, `account-deletion-requests.js`, `rate-limit-backoff.js`, `ui/credit-allowance.js` (all credit arithmetic), `nav-controller.js` (history).

## Keeping this file small

This file loads on every turn, so it holds only what every task needs: orientation, commands, working rules, invariants, pointers. Budget: under 120 lines.

- **A new fact goes in its topic file** under `Documentation/Architecture/`, beside related bullets. Add a line here only if every task needs it, and then as a one-line rule plus a link.
- **One fact, one place.** Link to the owning file instead of restating it. The code, `package.json` and config files are sources of truth too: point at them rather than copying them.
- **Status and release notes go in `Operations/CURRENT.md`** and workstream files. This file carries no dates, version hashes or "as of" lines.
- **Prefer a test to a sentence.** When a rule can be enforced by a suite, write the suite and name it in the doc.
- **State the rule positively, with its reason in one clause.**
- **Delete stale lines in the same commit that makes them stale.**
