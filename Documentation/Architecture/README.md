# Architecture docs

The detail behind the rules in [`AGENTS.md`](../../AGENTS.md). Each file is one topic; read the one that matches the code you are about to touch.

| File | Read before touching |
|------|----------------------|
| [multi-gym.md](multi-gym.md) | `gyms.config.js`, `server/providers/`, per-gym `db.js` accessors, `routes-normalized.js`, booking windows, timezones, credits/capabilities, anything rendering several gyms |
| [providers.md](providers.md) | CodexFit (Psycle) protocol: headers, envelopes, cart, waitlist verbs, swap, profile, events-by-reference |
| [background.md](background.md) | `scheduler.js`, `poller.js`, `booking-sync.js`, `calendar.js`, notifications, schedule cache, spot-map resolution, health |
| [accounts-security.md](accounts-security.md) | Account identity, password reset, email flows, `/not-me`, Teams privacy, CSP/headers, encryption, JWTs, rate limits, backups |
| [client.md](client.md) | `client/`: modals, CSS gotchas, iOS status bar, toasts, caches, client storage keys |
| [reference.md](reference.md) | Lookup tables: project structure, API routes, SQLite schema, env vars, feature status, dev-mode mocks |

**Code comments that cite an `AGENTS.md` section** ("Booking response shape", "GET /events returns events BY REFERENCE", "Known Bugs") mean the bullet of that name, now in one of these files: `grep -rn "<name>" Documentation/Architecture`.

## Writing to these files

- Add a fact to the one file whose topic owns it, beside the related bullets. If it exists elsewhere, link there.
- Lead each bullet with the rule in bold, then the reason, then the test that pins it.
- When code changes a fact, edit or delete the bullet in the same commit. Dated history belongs in commit messages and `Workstreams/`, not here.
