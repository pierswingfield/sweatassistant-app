# Workstreams — active roadmap

This folder holds the active epics, recurring onboarding playbook, and [central backlog](BACKLOG.md). Detailed completed work and superseded plans live in [`Documentation/Archive/`](../Archive/).

Before starting an item, follow [AGENT_PROTOCOL.md](AGENT_PROTOCOL.md): confirm the issue in the code and, for user-visible work, in a real browser; then verify the change. Keep the stable task IDs below when referring to work.

## Current work

| Epic | Focus | Active work |
|---|---|---|
| [Reported bugs and feedback](EPIC-member-experience.md) | Closed (2026-12-22): all U6 bugs/polish and U4-19 (the `q` search URL wiring) resolved or dropped. | None |
| [Admin and operations](EPIC-admin-operations.md) | Improve durable admin data. `C4-14` (initial production account setup) is done. | C8-1 (immutable event trail, booking ledger, profile harvester) |
| [Dibs landing page](M-landing-page.md) | Live at `dibs.fit`, with install CTA to `app.dibs.fit` and server-side analytics. | M-D1 (Dibs name/trademark checks); admin stats tab deferred |
| [Gym onboarding playbook](C9-gym-onboarding.md) | Repeatable tenant onboarding, provider evidence, and activation process. | Ongoing process, used when a gym is added |

Lower-priority, deferred, research-first, and user-dependent items belong in [BACKLOG.md](BACKLOG.md), not in active epic documents.

## Work plans and release records

Each plan records its own implementation and verification status; dated design sections preserve the original proposal.

| Plan | First milestone | Relationship to existing work |
|---|---|---|
| [Multi-gym expansion](PLAN-gym-expansion.md) | 1Rebel UK, KARVE London, and SoulCycle London are implemented and live in production (`d39e5fc`); Mindbody feasibility (Heartcore UK, Nobu Pilates), 1Rebel standby, and Phase 3/6 scale/closeout remain open | Five high-priority brands; all-candidate local scale harness; extends the [gym onboarding playbook](C9-gym-onboarding.md) |
| [Optional gym login storage and policy acceptance](PLAN-gym-login-and-policy-acceptance.md) | Merged to `master` (`4593db3`) and deployed to production; remaining legal/compliance items live in [Legal review notes](../Legal/REVIEW-NOTES.md) | Per-gym hiding, durable incidents, forget/renewal races and recovery. [Verification receipt](../QA/browser-runs/gym-login-policy-2026-11-09/README.md); 2026-11-09 |
| [Dibs public domains: dibs.fit and app.dibs.fit](PLAN-domain-dibs-fit.md) | Owner-authorized migration deployed 2026-11-07; prod/dev/experiment origins live, stable calendar UIDs retained | [Migration receipt](../QA/browser-runs/domain-migration-2026-11-07/README.md); old app domains receive the requested holding notice |
| [Design refresh](design-refresh/05-proposal.md) | Merged to `master` (PR #35) and deployed to production (`87e1af1`) | Replaces the app restyling plan. New [DESIGN.md](../DESIGN.md); behaviour rules moved to [client.md](../Architecture/client.md); owner decisions in [08-owner-feedback](design-refresh/08-owner-feedback.md) |
| [Teams: shared classes for small groups](PLAN-teams.md) | Merged to `master` and deployed to production (`4593db3`), including same-class spot numbers and weekly Team goal. T-6 (photos, Book next to, Moments, nicknames) is in [BACKLOG.md](BACKLOG.md) | Expands F-3, social class sharing; reads H-0 class history and the booking cache; 2026-11-04 |
| [What's New widget and mobile polish](whats-new-mobile-polish.md) | Merged to `master` (PR #33) and deployed to production (`d626a80`) | Touches Home, Timetable, Teams, My Bookings, booking modal, install, JAB config |
| [User-facing MCP server](PLAN-mcp-server.md) | RC3 standing-read staging implemented and paused on branch `mcp_tooling` (`App-mcp_tooling`, tag `mcp-rc.3`); pending rebase onto `master`, write decision, and prod rollout | Expands F-4, the MCP integration; includes [current security research](mcp-security-research.md) |

Independent plans can progress separately where their dependencies allow. The MCP connection/consent UI should reuse the app's shared design components.

## Repository context

- Current deployed branch: `master` (see [current operations](../Operations/CURRENT.md) for the live production commit and release notes).
- Completed worktrees from prior campaigns have been cleaned up; `App-mcp_tooling` (`mcp_tooling` branch, RC3 staging) is preserved.
- Historical acceptance and deployment evidence is preserved under [`../Archive/2026-10-08/`](../Archive/2026-10-08/).

## Filing rules

- Keep active epic documents short: current outcomes, task IDs, dependencies, and acceptance notes.
- Move deferred work to BACKLOG.md. Keep its original ID and a short concrete description.
- Archive completed specs and implementation logs; do not keep archived checklists in the active roadmap.
- Put future tenant onboarding evidence in C9. Keep C9 as the recurring playbook rather than duplicating it in each epic.
