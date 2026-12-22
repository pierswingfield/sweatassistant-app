// static gym registry (single source of truth for provider wiring).
//
// Why a static registry (not a DB table): gyms are few, and adding one is a code
// change anyway (new provider config, theme, capability flags). Secrets stay in
// env, not the DB. A thin `gyms` DB table mirrors this for referential integrity
// and admin display, but THIS file is authoritative for provider behavior.
// See Documentation/Archive/2026-09-26/Backlog/modular-gyms/PLAN.md §2.3.
//
// Each entry is passed verbatim to the provider adapter constructor (base.js).

/** @type {Record<string, Object>} keyed by gym id */
const GYMS = {
  'psycle-london': {
    id: 'psycle-london',
    name: 'Psycle London',
    shortName: 'Psycle',
    // Short display aliases for locations, keyed by the location's name with the
    // gym prefix stripped and lower-cased. Used wherever space is tight (mobile
    // timetable rows, the filter bar). A location with no entry shows its full
    // name. Display-only: never used as an id or for lookups.
    locationAliases: {
      'oxford circus': 'OC',
      'notting hill': 'NH',
      'london bridge': 'LB',
      'clapham': 'CP',
      'victoria': 'VIC',
      'bank': 'BNK',
    },
    // Development mock identity (NODE_ENV !== 'production' only). Logging in as this
    // email — to the app (auth.js) or to this gym (provider.login) — uses the dev mock
    // instead of the live API; the dev login also seeds every enabled gym that
    // declares one. Core code never names a dev email: it asks the config / adapter.
    devMock: { email: 'dev@psycle.com' },
    // Psycle publishes the concept as "MOVEMENT & WELLNESS"; show it as "Wellness" everywhere.
    classNameRules: [{ match: '^movement\\s*&\\s*wellness$', discipline: 'Wellness' }],
    websiteUrl: 'https://psyclelondon.com/',
    // The gym's own public page for one class ({id} = the provider event id), for
    // the debug modal's "Open native booking page". Per gym because the path is
    // that gym's website, not the platform's; a gym with no such page omits it and
    // the button is hidden (C3-27).
    classPageUrl: 'https://psyclelondon.com/pages/class/{id}',
    // Where a member finishes a credit purchase on the gym's own storefront when the
    // in-app card charge needs 3-D Secure ({handle} = the bundle's product handle).
    // Read only for gyms with capabilities.creditPurchase; the shop's URL layout is
    // that gym's, so core never builds one itself. Omit and the client falls back to
    // websiteUrl.
    creditStoreUrl: 'https://psyclelondon.com/products/{handle}',
    provider: 'codexfit',
    // The gym's local timezone. CodexFit serves timezone-NAIVE datetimes
    // ("2026-09-01T19:30:00", no offset), so every parse has to be anchored
    // somewhere — and where is a property of this gym, not of CodexFit. A
    // CodexFit gym in New York would set America/New_York here and need no
    // adapter change. Never parse a naive gym datetime with bare `new Date()`:
    // that resolves in the SERVER's zone and drifts across DST.
    timezone: 'Europe/London',
    // Spot-map policy: only the ride rooms stagger their rows, so only they offer
    // the whole-row ("row group") preference. Every other studio, and every gym
    // that declares nothing, has no row selector (default off). See
    // providers/spot-map.js.
    // spotNounStudios: the ride rooms are bikes, every other studio keeps the default noun ("spot").
    spotMap: { rowGroupStudios: { namePattern: '^ride' }, spotNounStudios: [{ noun: 'bike', namePattern: '^ride' }] },
    enabled: true,
    // CodexFit HTTP wiring (previously hardcoded in auth.js / server.js / scheduler.js).
    apiBaseUrl: 'https://psycle.codexfit.com/api/v1/customer',
    // CodexFit's v2 cart/checkout API lives at a genuinely different base path
    // (`/api/customer/v2`, not `/api/v2/customer`) — confirmed via a live
    // capture 2026-09-26 (server/fixtures/codexfit-v2/PARITY.md, gate G3).
    // Only the cart lifecycle uses this; every other CodexFit call still goes
    // through the v1 base above. See providers/codexfit-cart.js.
    v2ApiBaseUrl: 'https://psycle.codexfit.com/api/customer/v2',
    // origin/referer/x-organisation were already confirmed from earlier research;
    // accept-language/user-agent added 2026-07-03 from a real browser DevTools
    // capture (LIVE_VERIFICATION_PLAYBOOK.md §3 client-fidelity rationale — same
    // treatment as jab-boxing's headers below: stable, common-to-many-clients
    // values only, no Client-Hints headers).
    headers: {
      origin: 'https://psyclelondon.com',
      referer: 'https://psyclelondon.com/',
      'x-organisation': '[object Object]',
      'accept-language': 'en-GB,en;q=0.9',
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
    },
    loginPath: '/auth/login',
    // GET paths that CodexFit serves without a Bearer token.
    publicPathPattern: /^\/(events|locations|studios|instructors|event-types|event-type-groups|bundles)(\/|$|\?)/,
    theme: { key: 'violet', primary: '#27272A' },
    // Presentation contract (F-7 Stage A). Display only; validated at load.
    presentation: {
      shortName: 'Psycle',
      wordmark: {
        text: 'PSYCLE',
        full: { src: '/gyms/psycle-london.svg?v=1' },
        compact: { src: '/gyms/psycle-london-half.svg?v=1' },
        mark: { src: '/gyms/psycle-london-small.svg?v=1' },
      },
      plate: '#212121',
      // tint stays a SOLID base colour (consumers colour-mix it at 3-36%);
      // wash is the alpha overlay, btn the filled-button bg (`on` sits on it).
      light: { ink: '#27272A', inkHover: '#18181B', tint: '#27272A', on: '#ffffff', btn: '#27272A', wash: 'rgba(39,39,42,0.06)', pip: '#D4F400' },
      dark: { ink: '#E4E4E7', inkHover: '#FFFFFF', tint: '#E4E4E7', on: '#09090b', btn: '#FFFFFF', wash: 'rgba(228,228,231,0.10)', pip: '#D4F400' },
      displayAliases: {},
    },
    labels: { class: 'class', spot: 'spot' },
    // Booking-window POLICY (WP-D8). These are Psycle's rules, not CodexFit's —
    // another gym on the same platform could release Sundays at 09:00 with a
    // 21-day window, so none of this belongs in providers/codexfit.js. The
    // adapter's job is only to know WHERE CodexFit exposes the cutoff; what the
    // cutoff means is here. Evaluated by providers/booking-window.js.
    //
    // Confirmed with a member 2026-08-31: the standard window is a fortnight
    // (was 8 days), and membership tiers extend it by DAYS, not weeks —
    // Psycle 10 +2 (to Thursday), Psycle 15 +3 (to Friday), Unlimited +8. Those
    // tiers are NOT listed here on purpose: they arrive per-account on the
    // profile cutoff, which is server-authoritative. Never snap a detected
    // window to a whole week — that was the pre-2026-08-31 model and it
    // mis-computed 3 of the 4 current tiers in both directions.
    bookingWindow: {
      kind: 'rolling-weekly',
      releaseWeekday: 1,                 // Luxon: Monday
      releaseTime: { hour: 12, minute: 0 },
      // 15, not 14. The window always ends on a TUESDAY: booking for any given
      // Tuesday opens on the Monday, so cutoff = releaseMonday + 15 days
      // (M+14 is a Monday; M+15 is the Tuesday). The old 8-day base landed on a
      // Tuesday the same way (M+8), so the alignment has always held — a 14 here
      // would silently hold Tuesday classes back a whole extra week for anyone
      // on the standard tier. Corrected by the stakeholder 2026-09-01.
      baseOffsetDays: 15,
      minOffsetDays: 1,
      maxOffsetDays: 35,
      // NOTE: Psycle no longer issues Advanced Booking credits (stakeholder,
      // 2026-09-01). The window is the 15-day base plus the member tier's extra
      // days, full stop — and the tier's extra days already arrive on the profile
      // cutoff, so nothing here needs to encode them.
      //
      // The old `extendedCredit: { typeId: 8, floorDays: 15 }` floor is gone, and
      // its evaluation removed from providers/booking-window.js. If a gym ever
      // does need a rule like that again, it belongs in THAT GYM'S adapter
      // (codexfit.js resolveBookingWindow composes the window and is the seam),
      // not back in the shared evaluator where it looked platform-neutral while
      // encoding one gym's promotion.
      // Pre-auto-detection manual toggles; reachable only on a cold start before
      // a profile has been read.
      legacy: { advancedBookingDays: 7 },
    },
    capabilities: {
      atomicSwap: true,         // PATCH v2 /bookings/{id} {slot} (live 2026-10-11); adapter falls back to cancel-rebook only if the endpoint vanishes
      cancelRebookUpgrade: false, // OFF 2026-10-12: native swap exists, so cancel + rebook is never used (hides the member setting; poller policy gates on this)
      nativeWaitlist: false,
      metered: true,            // classes cost credits from a balance
      creditPurchase: true,     // in-app Stripe cart
      bookmarks: true,          // native CodexFit bookmarks
      autoUpgrade: true,        // generic scheduler uses this gym's provider session
      attendanceTotals: true,   // GET /milestones: official attended total + per-period overview (F-10-8)
      bookingWindow: 'rolling-weekly',   // mirrors bookingWindow.kind, for the UI
      maxSpotsPerClass: null,   // unmetered/credits-limited
    },
    // Per-gym notification DEFAULTS. A member can override each one for this
    // gym; this is what they get before they touch anything.
    notifications: {
      // Psycle releases at one moment a week, so "booking opens in an hour" is
      // a real, actionable event worth a push.
      bookingWindowReminder: true,
    },
  },

  'jab-boxing': {
    // Exact provider class titles with documented strength programming. Unknown titles
    // remain unclassified; boxing is intentionally not inferred as strength.
    strengthFocus: {
      'train - chest, back, arms': { key: 'chest-back-arms', label: 'Chest, back & arms' },
      'train - core & glutes': { key: 'core-glutes', label: 'Core & glutes' },
      'train - full body conditioning': { key: 'full-body', label: 'Full body' },
    },
    id: 'jab-boxing',
    name: 'JAB Boxing Club',
    shortName: 'JAB',
    websiteUrl: 'https://jabboxing.club/',
    // Folded (accent-less, lower-case) raw instructor name -> shown name.
    instructorAliases: { 'luis javier pareja munoz': 'Luis Javier' },
    provider: 'marianatek',
    // MarianaTek returns offset-bearing ISO timestamps, so this is used for
    // display grouping rather than for parsing.
    timezone: 'Europe/London',
    // Keep JAB dark in PRODUCTION by default. Staging can opt in with
    // JAB_BOXING_ENABLED=true for live account verification without making a
    // future production deploy expose an unfinished provider integration by
    // accident.
    //
    // In dev it is enabled automatically, because the gate being off is
    // indistinguishable from the feature being broken: with no second gym in the
    // catalogue nothing is "addable", so the Settings → Your Gyms card renders
    // no "Connect another gym" button and collapses to the single-gym inline
    // view — i.e. the multi-gym build looks absent rather than gated. Set
    // JAB_BOXING_ENABLED=false to force it dark in dev too.
    enabled: process.env.JAB_BOXING_ENABLED === 'true'
      || (process.env.NODE_ENV !== 'production' && process.env.JAB_BOXING_ENABLED !== 'false'),
    tenant: 'jabboxingclub',
    // Local mock identity is intentionally separate from the live tenant slug.
    // The original JAB mock predates the public tenant name.
    devMock: { email: 'dev@jabboxing.mock' },
    apiBaseUrl: 'https://jabboxingclub.marianatek.com/api/customer/v1',
    oauthBaseUrl: 'https://jabboxingclub.marianatek.com/o',
    loginPageUrl: 'https://jabboxingclub.marianatek.com/auth/login/',
    // Shared across all MarianaTek tenants (extracted from web-integrations OAuth).
    clientId: 'sbLziNCoF5HcOhkSV6zRL8O7betwd3mDDIQbWZa3',
    redirectUri: 'https://jabboxingclub.marianaiframes.com/iframe/callback/',
    scope: 'read:account',
    // Client-fidelity headers (LIVE_VERIFICATION_PLAYBOOK.md §3) — captured 2026-07-03
    // from a real browser DevTools network-tab request to GET /classes on the real
    // JAB Boxing widget (confirms origin/referer = the marianaiframes.com iframe
    // domain, matching redirectUri above — not the tenant's own marianatek.com
    // domain). Deliberately does NOT include Client-Hints headers (sec-ch-ua*,
    // sec-fetch-*, priority) — those are generated by the real browser's TLS/HTTP2
    // stack; hand-setting them from a Node server without the matching transport
    // fingerprint would be a MORE detectable mismatch than omitting them, and
    // they'd need constant upkeep (e.g. the captured Chrome build number) to not
    // look stale. accept/accept-language/origin/referer/user-agent are stable,
    // meaningful, and common to many legitimate non-browser HTTP clients too.
    headers: {
      accept: 'application/json, text/plain, */*',
      'accept-language': 'en',
      origin: 'https://jabboxingclub.marianaiframes.com',
      referer: 'https://jabboxingclub.marianaiframes.com/',
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
    },
    theme: { key: 'navy', primary: '#6C1F20', font: 'Gothic A1' },
    // Presentation contract (F-7 Stage A). Display only; validated at load.
    presentation: {
      shortName: 'JAB',
      wordmark: {
        text: 'JAB',
        full: { src: '/gyms/jab-boxing.svg' },
        compact: { src: '/gyms/jab-boxing.svg' },
        mark: { src: '/gyms/jab-boxing-mark.svg?v=3' },
        scale: 0.855, // optical: the wordmark sits at 85.5% (0.95 x 0.9) inside its unchanged chip; scales the inner image only
      },
      plate: '#6C1F20',
      light: { ink: '#6C1F20', inkHover: '#4F1617', tint: '#6C1F20', on: '#ffffff', btn: '#6C1F20', wash: 'rgba(108,31,32,0.08)' },
      dark: { ink: '#F87171', inkHover: '#FCA5A5', tint: '#F87171', on: '#2D0A0B', btn: '#F87171', wash: 'rgba(248,113,113,0.12)' },
      // Scoped, exact-match (lower-cased raw name) display aliases. Raw provider
      // names are never rewritten for lookups.
      displayAliases: { studios: { 'recovery 2.0': 'Recovery' } },
    },
    labels: { class: 'class', spot: 'spot' },
    // Provider-published spot sections are humanized per tenant. Unmapped
    // sections keep the provider's numeric spot label.
    spotSectionPrefixes: { Ground: 'G', Bag: 'B' },
    // Which studios show the spot type in spot labels (providers/spot-map.js).
    // BOXING (classroom 6286) does; TRAIN (6282) and anything unlisted do not.
    // namePattern covers the dev mock, whose classroom ids are synthetic.
    //
    // EC1 (Moorgate) Train Studio (6482) is 18 units wide and 2.4 deep (40 spots), so on a phone it is drawn
    // turned 90 degrees (like Aarmy Bootcamp), which makes it a compact vertical map instead of a wide scroll.
    // The front side is not published by MarianaTek; 'top' (the original orientation's top edge, so the LEFT
    // after the turn) is the same convention as Aarmy Bootcamp and is the one thing to confirm with the gym.
    spotMap: {
      spotTypeStudios: { ids: ['6286'], namePattern: '^boxing$' },
      // xStretch: 1.1 opens the columns ~10% (a few px) because the staggered Train columns sat 1px apart.
      mobileRotationStudios: { ids: ['6482'], degrees: 90, xStretch: 1.1 },
      frontStudios: { ids: ['6482'], side: 'top' },
    },
    // JAB publishes "Advanced Fundamentals" and "Beginners Fundamentals" as separate class types. One filter
    // and chip label ("Fundamentals"). The two levels are shortened to "Beginner" / "Advanced" because the chip already
    // says "Fundamentals"; any other Fundamentals class keeps its own name.
    classNameRules: [
      { match: '^beginners?\\s+fundamentals$', discipline: 'Fundamentals', name: 'Beginner' },
      { match: '^advanced\\s+fundamentals$', discipline: 'Fundamentals', name: 'Advanced' },
      { match: '\\bfundamentals\\b', discipline: 'Fundamentals' },
    ],
    // MarianaTek publishes a per-class release instant (`booking_start_datetime`),
    // already resolved server-side for the viewing account — MT supports both
    // interval (weekly) and rolling window configs and just tells us the answer.
    // Confirmed against two independent production captures (marianatek.md §1
    // "Booking window: confirmed self-describing per class"). So: READ it, never
    // compute it.
    //
    // `fallback` is used ONLY if the API omits the field. JAB's window is
    // rolling-continuous and exact to the minute — at 13:30 on 1 Sep the 13:30
    // class on 15 Sep is open and the 14:00 class the same day is not — which is
    // a different shape from Psycle's weekly release, not a variant of it.
    // Confirmed 14 days on captures, matching the membership's own
    // `booking_window_display: "Reserve 14 days in advance"`.
    //
    // NOT confirmed: what a non-member (base tier) sees. If tiers differ, the
    // published value still covers it — this fallback is the only thing that
    // would be wrong, and only when the field is missing entirely.
    bookingWindow: {
      kind: 'per-class',
      fallback: { kind: 'rolling-continuous', offsetDays: 14 },
    },
    capabilities: {
      atomicSwap: true,         // POST /me/reservations/{id}/swap_spots
      cancelRebookUpgrade: false, // swap exists; cancel + rebook is never used
      nativeWaitlist: true,     // MT auto-fills + SMS
      // Membership-based: a class doesn't draw down a credit balance, so any
      // "you need N more credits" arithmetic is meaningless here. Distinct from
      // creditPurchase, which is only about whether we can SELL credits — a gym
      // could be metered without us being able to top it up in-app.
      metered: false,
      creditPurchase: false,    // membership-based; no confirmed purchase API (D3)
      bookmarks: false,         // no MT bookmarks API
      autoUpgrade: true,        // generic scheduler uses this gym's provider session
      attendanceTotals: true,   // GET /me/achievements classes_completed (all-time attended)
      bookingWindow: 'per-class',   // mirrors bookingWindow.kind, for the UI
      bookingEntitlement: true, // resolve self and guest eligibility from authenticated class/payment state
      selfBookingPolicy: 'one-per-class', // membership permits one primary reservation; extra self credits are not supported yet
      guestBooking: true,       // one guest reservation per action, bounded by guest passes and class availability
    },
    notifications: {
      // JAB's window rolls continuously — each class opens at its own instant,
      // so there is no weekly moment to warn about. A "booking opens in an
      // hour" push here would be both untrue and unactionable.
      bookingWindowReminder: false,
    },
  },

  // Aarmy is a separate MarianaTek tenant. Its platform protocol remains in
  // providers/marianatek.js; this entry owns only tenant wiring, presentation,
  // and Aarmy-specific policy.
  'homerun-london': {
    id: 'homerun-london', name: 'Homerun London', shortName: 'Homerun',
    websiteUrl: 'https://homerun.london/', provider: 'marianatek', timezone: 'Europe/London',
    enabled: process.env.HOMERUN_ENABLED === 'true', tenant: 'homerun',
    devMock: { email: 'dev@homerun.mock' },
    // Homerun publishes "Base (Upper Body)" as both class type and class name: show
    // chip/filter "Base" and class name "Upper Body". Speed/Endurance don't match.
    classNameRules: [{ match: '^base\\s*\\((.+)\\)\\s*$', discipline: 'Base', name: '$1' }],
    apiBaseUrl: 'https://homerun.marianatek.com/api/customer/v1',
    oauthBaseUrl: 'https://homerun.marianatek.com/o',
    loginPageUrl: 'https://homerun.marianatek.com/auth/login/',
    clientId: 'sbLziNCoF5HcOhkSV6zRL8O7betwd3mDDIQbWZa3',
    redirectUri: 'https://homerun.marianaiframes.com/iframe/callback/', scope: 'read:account',
    headers: { origin: 'https://homerun.marianaiframes.com', referer: 'https://homerun.marianaiframes.com/' },
    theme: { key: 'mono', primary: '#000000' },
    presentation: {
      shortName: 'Homerun',
      // Three form factors: mark = square 1:1 "H"; compact = half-width cards (the H again);
      // full = full-width wordmark (Settings banner, Home widgets). All white-on-plate, so legible in light AND dark.
      wordmark: { text: 'HOMERUN', full: { src: '/gyms/homerun-wordmark.svg' }, compact: { src: '/gyms/homerun-mark.svg' }, mark: { src: '/gyms/homerun-mark-square.svg' } },
      plate: '#111111',
      light: { ink: '#000000', inkHover: '#27272A', tint: '#000000', on: '#FFFFFF' },
      dark: { ink: '#FFFFFF', inkHover: '#E4E4E7', tint: '#FFFFFF', on: '#000000' },
      displayAliases: {},
    },
    labels: { class: 'class', spot: 'spot' },
    bookingWindow: { kind: 'per-class', summary: 'Published per class by the gym.' },
    capabilities: { atomicSwap: false, cancelRebookUpgrade: false, nativeWaitlist: true, metered: true, creditPurchase: false, bookmarks: false, autoUpgrade: false, attendanceTotals: false, bookingWindow: 'per-class', maxSpotsPerClass: 1, bookingEntitlement: false, guestBooking: false },
    notifications: { bookingWindowReminder: false },
  },
  'barrys-uk': {
    // Explicit titles published by Barry's; never infer the focus from a weekday.
    // Source: https://www.barrys.com/the-workout and https://app.barrys.com/schedule?location=9642
    strengthFocus: {
      'run x lift: arms & abs': { key: 'arms-abs', label: 'Arms & abs' },
      'run x lift: chest, back, & abs': { key: 'chest-back-abs', label: 'Chest, back & abs' },
      'run x lift: chest, back & abs': { key: 'chest-back-abs', label: 'Chest, back & abs' },
      'run x lift: abs & ass': { key: 'abs-glutes', label: 'Abs & glutes' },
      'run x lift: full body-lower focus': { key: 'full-body-lower', label: 'Full body · lower focus' },
      'run x lift: full body (lower focus)': { key: 'full-body-lower', label: 'Full body · lower focus' },
      'run x lift: full body-upper focus': { key: 'full-body-upper', label: 'Full body · upper focus' },
      'run x lift: full body (upper focus)': { key: 'full-body-upper', label: 'Full body · upper focus' },
      'run x lift: total body': { key: 'full-body', label: 'Full body' },
    },
    id: 'barrys-uk', name: "Barry's UK", shortName: "Barry's",
    websiteUrl: 'https://www.barrys.com/', provider: 'marianatek', timezone: 'Europe/London',
    enabled: process.env.BARRYS_UK_ENABLED === 'true', tenant: 'barrysbootcamp',
    // Official public location regions: Manchester, London and Liverpool. Fail closed outside them.
    allowedRegionIds: ['9789', '9790', '9888'],
    devMock: { email: 'dev@barrys-uk.mock' },
    apiBaseUrl: 'https://barrysbootcamp.marianatek.com/api/customer/v1',
    oauthBaseUrl: 'https://barrysbootcamp.marianatek.com/o',
    loginPageUrl: 'https://barrysbootcamp.marianatek.com/auth/login/',
    clientId: 'sbLziNCoF5HcOhkSV6zRL8O7betwd3mDDIQbWZa3',
    redirectUri: 'https://barrysbootcamp.marianaiframes.com/iframe/callback/', scope: 'read:account',
    headers: { origin: 'https://barrysbootcamp.marianaiframes.com', referer: 'https://barrysbootcamp.marianaiframes.com/' },
    theme: { key: 'mono', primary: '#000000' },
    presentation: {
      shortName: "Barry's",
      wordmark: { text: "BARRY'S", full: { src: '/gyms/barrys-wordmark.svg' }, compact: { src: '/gyms/barrys-wordmark.svg' }, mark: { src: '/gyms/barrys-mark-square.svg' }, logoWidth: 48, settingsLogoWidth: 80, squareMark: true },
      plate: '#111111',
      light: { ink: '#000000', inkHover: '#27272A', tint: '#000000', on: '#FFFFFF' },
      dark: { ink: '#FFFFFF', inkHover: '#E4E4E7', tint: '#FFFFFF', on: '#000000' },
      displayAliases: {},
    },
    labels: { class: 'class', spot: 'spot' },
    bookingWindow: { kind: 'per-class', summary: 'Published per class by the gym.' },
    capabilities: { atomicSwap: false, cancelRebookUpgrade: false, nativeWaitlist: true, metered: true, creditPurchase: false, bookmarks: false, autoUpgrade: false, attendanceTotals: true, bookingWindow: 'per-class', maxSpotsPerClass: 1, bookingEntitlement: false, guestBooking: false },
    notifications: { bookingWindowReminder: false },
  },
  // Phase 4 Batch A: MarianaTek tenants; enabled only by environment-specific flags
  // until authenticated acceptance and action contracts are established.
  '1rebel-uk': {
    id: '1rebel-uk', name: '1Rebel UK', shortName: '1Rebel',
    // Tenant concept names map to comparable disciplines; keep the original class name.
    classNameRules: [
      { match: '^RUMBLE(?:\\s|$)', discipline: 'Boxing' },
      { match: '^RESHAPE(?:\\s|\\(|$)', discipline: 'Conditioning' },
      { match: '^RESET(?:\\s|$)', discipline: 'Recovery' },
      { match: '^RADIATE(?:\\s|$)', discipline: 'Infrared' },
    ],
    websiteUrl: 'https://www.1rebel.com/', provider: 'marianatek', timezone: 'Europe/London',
    enabled: process.env.ONE_REBEL_ENABLED === 'true', tenant: '1rebel', allowedRegionIds: ['48541'],
    calendarScopedUids: true,
    devMock: { email: 'dev@1rebel.mock' },
    apiBaseUrl: 'https://1rebel.marianatek.com/api/customer/v1',
    // Public Web Integrations login, observed through Mariana Tools.
    oauthBaseUrl: 'https://1rebel.marianatek.com/o',
    loginPageUrl: 'https://1rebel.marianatek.com/auth/login/',
    clientId: 'sbLziNCoF5HcOhkSV6zRL8O7betwd3mDDIQbWZa3',
    redirectUri: 'https://1rebel.marianaiframes.com/iframe/callback/', scope: 'read:account',
    headers: { origin: 'https://1rebel.marianaiframes.com', referer: 'https://1rebel.marianaiframes.com/' },
    theme: { key: 'mono', primary: '#000000' },
    presentation: {
      shortName: '1Rebel',
      wordmark: { text: '1REBEL', full: { src: '/gyms/1rebel-wordmark.svg?v=2' }, compact: { src: '/gyms/1rebel-wordmark.svg?v=2' }, mark: { src: '/gyms/1rebel-mark-square.svg' } },
      plate: '#111111',
      light: { ink: '#000000', inkHover: '#27272A', tint: '#000000', on: '#FFFFFF' },
      dark: { ink: '#FFFFFF', inkHover: '#E4E4E7', tint: '#FFFFFF', on: '#000000' },
      displayAliases: {},
    },
    labels: { class: 'class', spot: 'spot' },
    bookingWindow: { kind: 'per-class', summary: 'Published per class by the gym.' },
    capabilities: { atomicSwap: false, cancelRebookUpgrade: false, nativeWaitlist: false, metered: true, creditPurchase: false, bookmarks: false, autoUpgrade: false, attendanceTotals: false, bookingWindow: 'per-class', maxSpotsPerClass: 1, bookingEntitlement: false, guestBooking: false },
    notifications: { bookingWindowReminder: false },
  },
  'karve-london': {
    id: 'karve-london', name: 'KARVE London', shortName: 'KARVE',
    // The provider calls this type KARVE; Transformer is the branded reformer format.
    classNameRules: [
      { match: '^KARVE\\s+ADVANCE$', name: 'KARVE Advanced', discipline: 'Transformer' },
      { match: '^KARVE$', discipline: 'Transformer' },
    ],
    websiteUrl: 'https://karve.club/', provider: 'marianatek', timezone: 'Europe/London',
    enabled: process.env.KARVE_ENABLED === 'true', tenant: 'karveclub', allowedRegionIds: ['48541'],
    calendarScopedUids: true,
    devMock: { email: 'dev@karve.mock' },
    apiBaseUrl: 'https://karveclub.marianatek.com/api/customer/v1',
    // Public Web Integrations login, observed through Mariana Tools.
    oauthBaseUrl: 'https://karveclub.marianatek.com/o',
    loginPageUrl: 'https://karveclub.marianatek.com/auth/login/',
    clientId: 'sbLziNCoF5HcOhkSV6zRL8O7betwd3mDDIQbWZa3',
    redirectUri: 'https://karveclub.marianaiframes.com/iframe/callback/', scope: 'read:account',
    headers: { origin: 'https://karveclub.marianaiframes.com', referer: 'https://karveclub.marianaiframes.com/' },
    theme: { key: 'mono', primary: '#000000' },
    presentation: {
      shortName: 'KARVE',
      wordmark: { text: 'KARVE', full: { src: '/gyms/karve-wordmark.svg?v=2' }, compact: { src: '/gyms/karve-mark.svg' }, mark: { src: '/gyms/karve-mark-square.svg' } },
      plate: '#111111',
      light: { ink: '#000000', inkHover: '#27272A', tint: '#000000', on: '#FFFFFF' },
      dark: { ink: '#FFFFFF', inkHover: '#E4E4E7', tint: '#FFFFFF', on: '#000000' },
      displayAliases: {},
    },
    labels: { class: 'class', spot: 'spot' },
    bookingWindow: { kind: 'per-class', summary: 'Published per class by the gym.' },
    capabilities: { spotMaps: false, atomicSwap: false, cancelRebookUpgrade: false, nativeWaitlist: false, metered: true, creditPurchase: false, bookmarks: false, autoUpgrade: false, attendanceTotals: false, bookingWindow: 'per-class', maxSpotsPerClass: 1, bookingEntitlement: false, guestBooking: false },
    notifications: { bookingWindowReminder: false },
  },
  // SoulCycle London: proprietary PHP site (HTML + form posts), its own platform adapter. Dark by default;
  // SOULCYCLE_ENABLED=true turns it on (set in prod .env, dev and experiment compose). Evidence: Documentation/Services/soulcycle.md.
  'soulcycle-london': {
    id: 'soulcycle-london', name: 'SoulCycle London', shortName: 'SoulCycle',
    websiteUrl: 'https://www.soul-cycle.com/', provider: 'soulcycle', timezone: 'Europe/London',
    enabled: process.env.SOULCYCLE_ENABLED === 'true',
    calendarScopedUids: true,
    devMock: { email: 'dev@soulcycle.mock' },
    baseUrl: 'https://www.soul-cycle.com',
    // Region guard inputs (adapter never requests a studio outside allowedStudioIds; writes need rider.region === regionId).
    regionId: 26, allowedStudioIds: ['1103'],
    discipline: 'Ride',
    // Each site has one bike room; shown as the studio so headers read "Soho London · Ride".
    roomName: 'Ride',
    // The site publishes no per-class length (copy says 45 minutes).
    defaultClassMinutes: 45,
    requestGapMs: 400,
    headers: {
      origin: 'https://www.soul-cycle.com',
      referer: 'https://www.soul-cycle.com/',
      'accept-language': 'en-GB,en;q=0.9',
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
    },
    // UK terms s.E: free cancel before 5 PM the night before the class (studio-local).
    cancelPolicy: { freeUntilDaysBefore: 1, freeUntilTime: { hour: 17, minute: 0 } },
    spotMap: { spotNounStudios: [{ noun: 'bike', ids: ['1103'] }] },
    theme: { key: 'mono', primary: '#0A0A0A' },
    presentation: {
      shortName: 'SoulCycle',
      wordmark: {
        text: 'SOULCYCLE',
        full: { src: '/gyms/soulcycle-wordmark.svg?v=1' },
        compact: { src: '/gyms/soulcycle-mark.svg?v=2' },
        mark: { src: '/gyms/soulcycle-mark.svg?v=2' },
      },
      plate: '#0A0A0A',
      light: { ink: '#0A0A0A', inkHover: '#27272A', tint: '#0A0A0A', on: '#FEE000', btn: '#0A0A0A', wash: 'rgba(10,10,10,0.06)', pip: '#FEE000' },
      dark: { ink: '#FEE000', inkHover: '#FFF27A', tint: '#FEE000', on: '#0A0A0A', btn: '#FEE000', wash: 'rgba(254,224,0,0.10)', pip: '#FEE000' },
      displayAliases: {},
    },
    labels: { class: 'ride', spot: 'bike' },
    // Booking opens Monday 12:00 London for everything through the NEXT Monday (Tue-Sun classes open the Monday
    // of their week; a Monday class opens the Monday before). offset 7 encodes that in booking-window.js. Soul
    // Early (paid, opens Sunday noon) is not modelled.
    bookingWindow: {
      kind: 'rolling-weekly', releaseWeekday: 1, releaseTime: { hour: 12, minute: 0 },
      baseOffsetDays: 7, minOffsetDays: 7, maxOffsetDays: 7,
      summary: 'Booking opens at 12:00 on Mondays for the following seven days, through the next Monday. There is nothing to configure.',
    },
    // No swap endpoint: Auto-Upgrade and bike changes cancel then rebook, only while cancelling is free
    // (getCancelPenalty: before 17:00 the day before), >12h out and with >=3 free bikes (cancel-rebook-policy.js).
    capabilities: {
      atomicSwap: false, cancelRebookUpgrade: true, nativeWaitlist: true, metered: true, creditPurchase: false,
      bookmarks: false, autoUpgrade: true, attendanceTotals: true, bookingWindow: 'rolling-weekly',
      maxSpotsPerClass: 1, bookingEntitlement: false, guestBooking: false, spotMaps: true,
    },
    notifications: { bookingWindowReminder: true },
  },
  'aarmy': {
    id: 'aarmy',
    name: 'Aarmy',
    shortName: 'Aarmy',
    locationAliases: {
      'noho': 'NoHo',
    },
    websiteUrl: 'https://www.aarmy.com/',
    provider: 'marianatek',
    timezone: 'America/New_York',
    // Optional per-location override ({locationId: IANA}) for a gym spanning zones.
    // Precedence: this -> provider-published zone -> `timezone` (providers/timezone.js).
    locationTimezones: {},
    // Keep the tenant dark in production until live-account acceptance is
    // recorded. It remains available in development so onboarding is testable.
    enabled: process.env.AARMY_ENABLED === 'true'
      || (process.env.NODE_ENV !== 'production' && process.env.AARMY_ENABLED !== 'false'),
    tenant: 'aarmy',
    devMock: { email: 'dev@aarmy.mock' },
    apiBaseUrl: 'https://aarmy.marianatek.com/api/customer/v1',
    oauthBaseUrl: 'https://aarmy.marianatek.com/o',
    loginPageUrl: 'https://aarmy.marianatek.com/auth/login/',
    clientId: 'sbLziNCoF5HcOhkSV6zRL8O7betwd3mDDIQbWZa3',
    redirectUri: 'https://aarmy.marianaiframes.com/iframe/callback/',
    scope: 'read:account',
    headers: {
      accept: 'application/json, text/plain, */*',
      'accept-language': 'en',
      origin: 'https://aarmy.marianaiframes.com',
      referer: 'https://aarmy.marianaiframes.com/',
      'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36',
    },
    theme: { key: 'mono', primary: '#000000' },
    presentation: {
      shortName: 'Aarmy',
      wordmark: {
        text: 'AARMY',
        full: { src: '/gyms/aarmy-logo.png?v=2' },
        compact: { src: '/gyms/aarmy-logo.png?v=2' },
        mark: { src: '/gyms/aarmy-mark-square.png' },
        logoWidth: 40, // px width of the wordmark inside table chips (see gymChip)
        settingsLogoWidth: 84, // wider full wordmark in Your Gyms and gym settings
        squareMark: true, // wide wordmark: use the mark in square/narrow chips (header badge, settings nav, card rail)
      },
      plate: '#111111', // dark plate + WHITE wordmark/mark, like Psycle and JAB
      light: { ink: '#000000', inkHover: '#27272A', tint: '#000000', on: '#FFFFFF', btn: '#000000', wash: 'rgba(0,0,0,0.06)' },
      dark: { ink: '#FFFFFF', inkHover: '#E4E4E7', tint: '#FFFFFF', on: '#000000', btn: '#FFFFFF', wash: 'rgba(255,255,255,0.10)' },
      displayAliases: {},
    },
    labels: { class: 'class', spot: 'spot' },
    // This room's portrait floor plan is materially easier to read sideways on
    // phones. Exact provider room name keeps Cycle on its original orientation;
    // ids can be added once a stable production room id is captured.
    // Live room: id 6184, provider name "Bootcamp" at the NoHo location ("NoHo Bootcamp" is only how the
    // UI joins location + room). Match the stable id first; the anchored name keeps "Bootcamp Zoom",
    // "Cycle" and the rest on their original orientation. The dev mock names its room "NoHo Bootcamp".
    // Cycle (id 6182, read-only from live /api/metadata 2026-10-11) shares Bootcamp's portrait plan and
    // rotation, matched by id only. The front of both rooms is the TOP of the unrotated plan; a 90 degree
    // turn (x' = y, y' = maxX - x) carries top to LEFT. Other rooms (Zoom, Games, Live Stream) are untouched.
    spotMap: {
      mobileRotationStudios: { ids: ['6184', '6182'], namePattern: '^(NoHo )?Bootcamp$', degrees: 90 },
      frontStudios: { ids: ['6184', '6182'], namePattern: '^(NoHo )?Bootcamp$', side: 'top' },
    },
    // MarianaTek publishes the server-resolved release time per class. Aarmy
    // falls back to the observed 14-day rolling window only when that field is
    // absent, preserving any membership-specific release in normal operation.
    bookingWindow: {
      kind: 'per-class',
      // Shown in Settings -> gym -> Booking Window. 'ET' not 'EST' (DST). All 475 observed classes release Mon 11:00 America/New_York.
      summary: 'Booking opens 11:00 AM ET on Mondays. There is nothing to configure.',
      fallback: { kind: 'rolling-continuous', offsetDays: 14 },
    },
    capabilities: {
      atomicSwap: true,
      cancelRebookUpgrade: false,
      nativeWaitlist: true,
      metered: true,            // credits-only gym: classes draw from a credit balance (like Psycle)
      creditPurchase: false,    // no confirmed in-app purchase API for MarianaTek
      bookmarks: false,
      autoUpgrade: true,
      attendanceTotals: true,   // GET /me/achievements classes_completed (all-time attended)
      bookingWindow: 'per-class',
      maxSpotsPerClass: 1,
      // Credit-based: a guest draws a credit (valid-for-guests option); allowance read from the payment
      // options, one named guest per reservation. Verified read-only 2026-10-10 (aarmy-guest-payment-options.json).
      bookingEntitlement: true,
      selfBookingPolicy: 'one-per-class',
      guestBooking: true,
    },
    notifications: {
      bookingWindowReminder: false,
    },
  },
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const ALIAS_SCOPES = ['studios', 'locations', 'instructors', 'classTypes'];
const COLOUR_KEYS = ['ink', 'inkHover', 'tint', 'on'];
// Optional: button bg, alpha wash (rgba allowed) and accent pip. Clients fall back to ink/tint.
const OPTIONAL_COLOUR_KEYS = ['btn', 'wash', 'pip'];
const CSS_COLOUR = /^(#[0-9a-fA-F]{6}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/;

/**
 * Validate a gym's presentation contract. Throws on anything malformed so a bad
 * entry fails at boot, not as an invisible logo in the browser.
 * @returns {Object} the same presentation object
 */
function validatePresentation(p, gymId = '?') {
  const bad = (m) => { throw new Error(`gym ${gymId}: presentation ${m}`); };
  const str = (v) => typeof v === 'string' && v.trim() !== '';
  if (!p || typeof p !== 'object') bad('is required');
  if (!str(p.shortName)) bad('.shortName must be a non-empty string');
  const w = p.wordmark;
  if (!w || typeof w !== 'object') bad('.wordmark is required');
  if (!str(w.text)) bad('.wordmark.text (text fallback) must be a non-empty string');
  if (w.scale != null && !(typeof w.scale === 'number' && w.scale >= 0.5 && w.scale <= 1.5)) bad('.wordmark.scale must be a number between 0.5 and 1.5');
  if (w.logoWidth != null && !(typeof w.logoWidth === 'number' && w.logoWidth >= 20 && w.logoWidth <= 140)) bad('.wordmark.logoWidth must be a number between 20 and 140');
  if (w.settingsLogoWidth != null && !(typeof w.settingsLogoWidth === 'number' && w.settingsLogoWidth >= 20 && w.settingsLogoWidth <= 88)) bad('.wordmark.settingsLogoWidth must be a number between 20 and 88');
  if (w.squareMark != null && typeof w.squareMark !== 'boolean') bad('.wordmark.squareMark must be a boolean');
  for (const k of ['full', 'compact', 'mark']) {
    if (w[k] == null) continue;
    if (!w[k] || !str(w[k].src) || !/^\/gyms\/[\w.\-]+(\?[\w=&.\-]*)?$/.test(w[k].src)) {
      bad(`.wordmark.${k}.src must be a /gyms/ asset path`);
    }
  }
  if (!HEX.test(p.plate || '')) bad('.plate must be a #rrggbb colour');
  for (const mode of ['light', 'dark']) {
    if (!p[mode] || typeof p[mode] !== 'object') bad(`.${mode} is required`);
    for (const k of COLOUR_KEYS) {
      if (!HEX.test(p[mode][k] || '')) bad(`.${mode}.${k} must be a #rrggbb colour`);
    }
    for (const k of OPTIONAL_COLOUR_KEYS) {
      const v = p[mode][k];
      if (v != null && !CSS_COLOUR.test(v)) bad(`.${mode}.${k} must be #rrggbb or rgb()/rgba()`);
    }
  }
  const a = p.displayAliases;
  if (!a || typeof a !== 'object' || Array.isArray(a)) bad('.displayAliases must be an object');
  for (const [scope, map] of Object.entries(a)) {
    if (!ALIAS_SCOPES.includes(scope)) bad(`.displayAliases has unknown scope "${scope}"`);
    if (!map || typeof map !== 'object' || Array.isArray(map)) bad(`.displayAliases.${scope} must be an object`);
    for (const [raw, shown] of Object.entries(map)) {
      if (raw !== raw.trim().toLowerCase() || !raw) bad(`.displayAliases.${scope} key "${raw}" must be trimmed lower-case`);
      if (!str(shown)) bad(`.displayAliases.${scope}["${raw}"] must be a non-empty string`);
    }
  }
  return p;
}

for (const g of Object.values(GYMS)) {
  validatePresentation(g.presentation, g.id);
  const s = g.bookingWindow && g.bookingWindow.summary;
  if (s != null && (typeof s !== 'string' || s.trim() === '')) throw new Error(`gym ${g.id}: bookingWindow.summary must be a non-empty string when present`);
}

// --- Editable presentation (F-7 Stage B) -------------------------------------
// Only the presentation contract is editable at runtime; protocol, tenant URLs,
// headers and booking policy stay authoritative in this file. The registry's
// own values are kept as a baseline so an admin override can be reset.
const PRESENTATION_KEYS = ['shortName', 'wordmark', 'plate', 'light', 'dark', 'displayAliases'];
const BASELINE_PRESENTATION = {};
for (const g of Object.values(GYMS)) BASELINE_PRESENTATION[g.id] = JSON.parse(JSON.stringify(g.presentation));

/** Whitelist to the contract's keys, then validate. Throws on any problem. */
function sanitizePresentation(input, gymId) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error(`gym ${gymId}: presentation is required`);
  }
  const clean = {};
  for (const k of PRESENTATION_KEYS) if (input[k] !== undefined) clean[k] = JSON.parse(JSON.stringify(input[k]));
  return validatePresentation(clean, gymId);
}

/** Validate and apply an override to the live registry. Unknown gym throws. */
function setPresentation(gymId, input) {
  if (!GYMS[gymId]) throw new Error(`Unknown gym id: "${gymId}"`);
  GYMS[gymId].presentation = sanitizePresentation(input, gymId);
  return GYMS[gymId].presentation;
}

/** Restore the registry's own presentation for a gym. */
function resetPresentation(gymId) {
  if (!GYMS[gymId]) throw new Error(`Unknown gym id: "${gymId}"`);
  GYMS[gymId].presentation = JSON.parse(JSON.stringify(BASELINE_PRESENTATION[gymId]));
  return GYMS[gymId].presentation;
}

/** @returns {Object|null} the registry's own (non-overridden) presentation. */
function getBaselinePresentation(gymId) {
  return BASELINE_PRESENTATION[gymId] ? JSON.parse(JSON.stringify(BASELINE_PRESENTATION[gymId])) : null;
}

/** @returns {Object|null} gym config or null if unknown. */
function getGymConfig(gymId) {
  return GYMS[gymId] || null;
}

/** @returns {Object[]} all gym configs (including disabled). */
function listGyms() {
  return Object.values(GYMS);
}

/** @returns {Object[]} only enabled gym configs (what users can pick). */
function listEnabledGyms() {
  return Object.values(GYMS).filter((g) => g.enabled);
}

/** Gyms that declare a dev mock identity (`devMock.email`), in registry order. */
function listDevMockGyms() {
  return Object.values(GYMS).filter((g) => g.devMock && g.devMock.email);
}

/** The gym whose `devMock.email` is `email` (case-insensitive), else null. */
function findDevMockGym(email) {
  const wanted = String(email || '').trim().toLowerCase();
  if (!wanted) return null;
  return listDevMockGyms().find((g) => g.devMock.email.toLowerCase() === wanted) || null;
}

// Account-wide poke day policy, independent of any linked gym.
const POKE_DAY_TIMEZONE = 'Europe/London';

module.exports = { POKE_DAY_TIMEZONE, GYMS, validatePresentation, sanitizePresentation, setPresentation, resetPresentation, getBaselinePresentation, getGymConfig, listGyms, listEnabledGyms, listDevMockGyms, findDevMockGym };
