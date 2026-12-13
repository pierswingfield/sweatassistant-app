# Workstreams — active roadmap

This folder holds the active epics, recurring onboarding playbook, and [central backlog](BACKLOG.md). Detailed completed work and superseded plans live in [`Documentation/Archive/`](../Archive/).

Before starting an item, follow [AGENT_PROTOCOL.md](AGENT_PROTOCOL.md): confirm the issue in the code and, for user-visible work, in a real browser; then verify the change. Keep the stable task IDs below when referring to work.

## Current work

| Epic | Focus | Active work |
|---|---|---|
| [Reported bugs and feedback](EPIC-member-experience.md) | Active register for the bugs and UI changes reported by the user; all U6 items are open pending implementation and verification. | U6-1..U6-15; U4-19 `q` search URL wiring |
| [Admin and operations](EPIC-admin-operations.md) | Improve durable admin data and finish user-owned production setup. | C8-1; C4-14 |
| [Dibs landing page](M-landing-page.md) | Live at `dibs.fit`, with install CTA to `app.dibs.fit` and server-side analytics. | M-D1..M-D8 |
| [Gym onboarding playbook](C9-gym-onboarding.md) | Repeatable tenant onboarding, provider evidence, and activation process. | Ongoing process, used when a gym is added |

Lower-priority, deferred, research-first, and user-dependent items belong in [BACKLOG.md](BACKLOG.md), not in active epic documents.

## Work plans and release records

Each plan records its own implementation and verification status; dated design sections preserve the original proposal.

| Plan | First milestone | Relationship to existing work |
|---|---|---|
| [Multi-gym expansion](PLAN-gym-expansion.md) | Discovery, per-gym mappings and in-situ mockups, then high-priority integration batches | Five high-priority brands; all-candidate local scale harness; extends the [gym onboarding playbook](C9-gym-onboarding.md). 1Rebel and KARVE enabled in DEV; production remains disabled |
| [Optional gym login storage and policy acceptance](PLAN-gym-login-and-policy-acceptance.md) | Experiment only: signup acceptance, policy links, optional gym-login storage, polished choice controls and verified reconnect warnings | Branch `feat/optional-gym-login-policy`; per-gym hiding, durable incidents, forget/renewal races and recovery. [Verification receipt](../QA/browser-runs/gym-login-policy-2026-11-09/README.md); 2026-11-09 |
| [Dibs public domains: dibs.fit and app.dibs.fit](PLAN-domain-dibs-fit.md) | Owner-authorized migration deployed 2026-11-07; new prod/dev/experiment origins deployed, stable calendar UIDs retained | [Migration receipt](../QA/browser-runs/domain-migration-2026-11-07/README.md); old app domains receive the requested holding notice; native device acceptance and 24h settling checks remain |
| [Design refresh](design-refresh/05-proposal.md) | Implemented on branch `design-refresh` (S1 to S28 of [the implementation plan](design-refresh/09-implementation-plan.md)); not yet merged and not on prod | Replaces the app restyling plan. New [DESIGN.md](../DESIGN.md); behaviour rules moved to [client.md](../Architecture/client.md); owner decisions in [08-owner-feedback](design-refresh/08-owner-feedback.md) |
| [Teams: shared classes for small groups](PLAN-teams.md) | Teams design through reach built on branch `teams`, pushed and deployed to prod/dev/experiment; merged into master on 2026-11-08, plus the owner's 2026-11-06 decisions: same-class spot numbers and the weekly Team goal. T-6 (photos, Book next to, Moments, nicknames) is in [BACKLOG.md](BACKLOG.md) | Expands F-3, social class sharing; reads H-0 class history and the booking cache; 2026-11-04 |
| [What's New widget and mobile polish](whats-new-mobile-polish.md) | Scope only (2026-12-06): WN-1..WN-25 in 12 work packages; owner decisions D1-D16 open | Branch `feat/whats-new-mobile-polish`; touches Home, Timetable, Teams, My Bookings, booking modal, install, JAB config |
| [User-facing MCP server](PLAN-mcp-server.md) | Client/auth compatibility spike and threat model, then a read-only pilot | Expands F-4, the MCP integration; includes [current security research](mcp-security-research.md) |

Independent plans can progress separately where their dependencies allow. The MCP connection/consent UI should reuse the app's shared design components.

## Repository context

- Current deployed working branch: `teams` in `App-teams`, unmerged into `master`. See [current operations](../Operations/CURRENT.md). Home was merged into master at `2e93f9e`.
- C4 production-launch details are archived. The remaining C4-14 step is an account setup action on production; verify current production state before acting.
- Historical acceptance and deployment evidence is preserved under [`../Archive/2026-10-08/`](../Archive/2026-10-08/).

## Filing rules

- Keep active epic documents short: current outcomes, task IDs, dependencies, and acceptance notes.
- Move deferred work to BACKLOG.md. Keep its original ID and a short concrete description.
- Archive completed specs and implementation logs; do not keep archived checklists in the active roadmap.
- Put future tenant onboarding evidence in C9. Keep C9 as the recurring playbook rather than duplicating it in each epic.
