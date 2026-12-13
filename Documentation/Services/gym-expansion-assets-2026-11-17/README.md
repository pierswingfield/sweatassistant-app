# KARVE design inputs — 17 November 2026

These are original files from the official [KARVE schedule](https://karve.club/schedule), saved for internal design review. The approved wordmark and derived K are installed in the app and enabled in DEV; the original favicon remains reference material. [Manifest](manifest.json) records source URLs, response status, bytes, hash, geometry and evidence limits. [Catalogue summary](karve-catalogue-summary.json) retains aggregate counts only; instructor names and source HTML are excluded.

The [white wordmark](karve-wordmark-white.svg) is a 110×14 vector (7.86:1). The [square favicon](karve-favicon.svg) is an SVG containing a 256×256 PNG, so SVG format alone does not establish vector quality or safe recolouring. Both files parse as XML with no script, event handlers or remote resource dependencies. This checks file structure, **not rendered appearance**.

## Mapping and presentation proposal

| Observed public value | Proposal | Validation still required |
|---|---|---|
| `KARVE` — 416 rows | Keep KARVE brand label; comparable family apparatus Pilates, provisional existing reformer glyph. | Upstream type ID/description; product approval. Do not rename to Lagree. |
| `KARVE Advance` — 2 rows | Preserve exact Advance qualifier; same provisional family/icon. Do not collapse into a generic KARVE filter option. | Upstream type ID, level/eligibility and distinction from website prose “Advanced”. |
| Kensington / Chelsea / Victoria | Keep location names unchanged; proposed row label may omit the redundant ` Studio` suffix when location is already shown. | Stable upstream location/classroom IDs and collisions. No provider display-name mutation. |
| 28 distinct instructor display strings, longest 16 characters | No blanket name shortening justified by this capture. Preserve names; measure on actual cards before proposing aliases. | Instructor IDs, duplicate first names, actual mobile width and theme review. |
| White 7.86:1 wordmark | Use contain sizing in wide rails/landing; draft a theme-safe container for light backgrounds. | Real Chrome dark/light rendering, marquee speed/spacing, narrow cards and reduced motion. |
| Square raster favicon | Candidate for compact chip/avatar slots only after visual inspection. | Legibility at actual sizes; full/compact/mark asset approval. |

Names and mapping labels above are proposals, not configuration. The catalogue contains 418 unique session IDs across three London locations from 17 November through 1 December 2026. The source was server-rendered frontend data, not an upstream response or authenticated feed. That visible date range is **not evidence of a 14-day booking window**. It omits stable type/location/instructor IDs, release instants, entitlement, waitlist/standby state and spot maps, so it cannot substitute for MarianaTek captures or drive an auto-book harness.

## Reproducible capture method and completeness

Decode the JSON argument of each `self.__next_f.push` script, concatenate string payloads, then JSON-decode the `sessions` value with a balanced decoder. Assert decoded row count equals the count of `startDatetime` keys in the Flight payload; here both are 418. Check unique IDs and aggregate all enum values before choosing mapping samples. A regex limited to blank `publicNote` matched only 416 rows and silently omitted both `KARVE Advance` sessions. That attempt was discarded; this summary uses complete JSON decoding.

The source hash identifies the temporary HTML capture without committing it. Occupancy, date range and counts are a point-in-time observation, not a performance benchmark or claim of full upstream catalogue coverage. No private account/session data was used. Real Chrome remains unavailable, so no contact sheet, in-situ mockup or rendered acceptance is claimed. See the [discovery receipt](../gym-expansion-discovery-2026-11-17.md) and [campaign plan](../../Workstreams/PLAN-gym-expansion.md).

## User-directed mobile preview revision

For the standalone review, the user chose **Reformer** as the comparable class type and **KARVE Advanced** as the display name for observed `KARVE Advance`. This is a proposed display mapping, not a claim about the provider's type IDs, exact native spelling, level or eligibility. The [derived K](karve-k-derived.svg) copies the K path from the original white wordmark exactly; its compact use is a proposal. The original wordmark and favicon remain unchanged.

## User-supplied Nobu vector — 17 November 2026

The user provided `nobu.svg`, copied unchanged as [nobu-user-original.svg](nobu-user-original.svg) (SHA-256 `d6ef8e0b7eed59ac3f2b7021f8681897e00c8a71151fcfbdaecef45a82b00793`). It has separate N, O, B and U vector paths and no embedded image. [nobu-word-vector.svg](nobu-word-vector.svg) retains all paths and changes the fill to white for the dark preview plate; [nobu-n-vector.svg](nobu-n-vector.svg) retains only the exact N path in a tight viewBox. These replace the prior raster-derived preview marks. The supplied original remains unchanged; the earlier hotel PNG remains for provenance. Visual review of this new vector treatment is pending.
