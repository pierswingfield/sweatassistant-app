# Phase 1 — approved signed-in observations

**Date:** 22 November 2026. **Authorization:** user approved the previously described read-only gym checks and work on Heartcore, Nobu and brand assets. The user signed in to the existing Chrome sessions. No credentials, tokens, account identifiers, personal profile fields or private account data are retained in this receipt. No booking, waitlist join/leave, cancellation, purchase, checkout, provider registration, activation or external message was performed.

## 1Rebel — release labels observed in signed-in UI

The existing dashboard showed an authenticated account state. On the official schedule, classes for 23 November from the [previous public capture](1rebel-2026-11-23-public-catalogue.json) with 21-day and seven-day published leads both displayed Book Now; their releases had already passed.

A more discriminating comparison used the signed-in website's own 12 December date selection. At the 22 November observation, a 07:00 RESHAPE REPS class at Clapham (`641634`) displayed **View**, while a 07:30 RESHAPE class at High Street Kensington (`641862`) displayed **Book Now**. An independently requested **anonymous**, previously website-observed public classes page returned HTTP 200 and showed:

| Website class ID | Public start (UTC) | Public `booking_start_datetime` (UTC) | Signed-in website label |
|---|---|---|---|
| `641634` | 2026-12-12 07:00 | 2026-12-05 07:00 | View |
| `641862` | 2026-12-12 07:30 | 2026-11-21 07:30 | Book Now |

The first release was in the future and the second had passed. This is a point-in-time correlation of separate public payload and UI labels; View could have other causes, and a Book Now label is not evidence of account entitlement or a successful booking. Do not infer a membership-tier rule. The inspected first visible page did not expose distinct standby or waitlist action details; no action was invoked. Signed-in navigation's observed response metadata included `/api/customer/v1/classes` and `/api/customer/v1/regions/48541/schedule_filters`, both HTTP 200; no response body, query credential, token or header was captured from the account session.

## KARVE — signed-in UI and bounded network observation

The existing official schedule showed My Account and Sign out, establishing a signed-in UI state. Selecting another timetable date and opening My Account worked; the schedule showed available and waitlist controls, neither of which was invoked. The signed-in navigation observed during this bounded pass did not expose a provider-host response or class-specific release field. An account-level eligibility decision, exact upstream tenant, session-renewal contract and waitlist/booking behaviour remain unproven. The user's original schedule page was restored.

## Heartcore and Nobu — provider access

Mindbody's official [API guidance](https://support.mindbodyonline.com/s/article/203267383-Application-Programming-Interface-API?language=en_US) describes its developer partner and business activation route. The public widgets are Heartcore `6f62919958b` and Nobu `37727419e9c`; neither has been established as a site ID. The specific integration route, site identity and technical scopes remain to be verified.

## Remaining gates

1Rebel still needs authorized read-only class-detail/payment-option and existing reservation shapes where safely available, and separate permission for any state-changing validation. KARVE session, release and membership-specific eligibility remain unverified; the user subsequently observed `karveclub.marianatek.com` in the official app; the observed first-party UI did not expose the upstream host. Heartcore/Nobu API integration needs a working technical route and site identity. Phase 1 is incomplete.


## Phase 1 — additional bounded signed-in UI checks, 22 November 2026

On 1Rebel's 23 November schedule, the afternoon filter's first visible 20 rows showed Book Now. The evening filter showed separate **STANDBY** and **WAITLIST** links for the same full-class rows, including public class `634256`. Neither link was opened; UI affordances do not prove reservation types, eligibility, payment or mutation behaviour. On KARVE, the read-only Account → Sessions navigation loaded the Upcoming classes view; no populated booking row was available to validate a booking or waitlist state. The signed-in Victoria timetable separately displayed Join Waitlist for full classes, without invoking it. No personal account fields, credentials or session data are recorded. Both original user pages were restored.


## Phase 1 — current browser session check, 6 December 2026

The supported Chrome extension connected to the running `testing` profile. Its existing inventory contained only a new tab, so the official [KARVE schedule](https://karve.club/schedule) and [1Rebel reserve](https://www.1rebel.com/en-gb/reserve) pages were opened in separate tabs. KARVE's visible Manage Account link led to a settled page stating “Sign in to your account”; the 1Rebel header displayed “Sign in.” Both are signed out in this accessible profile; a transient KARVE loading header is not proof of authentication. The tabs were left open for the account owner to sign in. No credentials, tokens, personal account details, booking or waitlist actions were captured or used.

Previously authorized read-only profile/credit/reservation/history and any safely navigable class-detail checks remain unperformed in this session. Once the owner signs in to both tabs in this Chrome profile, verify settled signed-in state before inspecting them. UI labels are not proof of provider request or response contracts.


## Phase 1 — signed-in account UI observations, 6 December 2026

The user signed into both existing tabs in the connected Chrome testing profile. Observations below are visible website UI only; no request headers, credentials, tokens, raw account responses, personal values, screenshots or provider mutations were collected.

| Gym | Read-only UI observed | Limits |
|---|---|---|
| KARVE | Dashboard, Sessions and Membership + Packages loaded. The account displayed no upcoming or past sessions and no active memberships or packs. The dashboard showed an empty credits state. | Empty-state UI does not establish populated object shape, waiter status, entitlement, API endpoint or session-renewal behavior. No standalone waitlist list or nonmutating spot-map entry was observed in these views. |
| 1Rebel | Account navigation, Sessions and Membership + Packages loaded. Upcoming sessions showed an empty state; past sessions were populated with distinct checked-in and penalty-no-show labels. Membership + Packages showed no data in the overview. | UI does not prove wire format, membership eligibility, complete history or waitlist state. No booking, waitlist, cancellation or purchase control was used. |

The owner-controlled sign-ins supersede the earlier signed-out observation; user account specifics are deliberately omitted. Phase 1 still needs tenant-specific sanitized endpoint/envelope and renewal evidence, populated current entitlements/reservations where available, waitlist and class-detail/layout contracts, and remaining per-candidate dossier work. Actual action implementation and live acceptance remain later work.
