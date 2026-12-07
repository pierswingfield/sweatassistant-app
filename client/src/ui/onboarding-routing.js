import { validPrefill } from './name-capture.js';

/** Choose the post-login onboarding destination from the account's saved setup. */
export function getPostLoginDestination({
  linkedGymCount = 0,
  hasPreferredSpotMap = false,
  calendarEnabled = false,
  notificationsEnabled = false,
} = {}) {
  if (linkedGymCount < 1) return 'full';
  if (!hasPreferredSpotMap || !calendarEnabled || !notificationsEnabled) return 'optional';
  return 'home';
}

/**
 * Destination for a COLD LOAD with an existing session (reload, PWA launch, deep link).
 * The optional setup screen is a post-login nudge: once the account has dismissed it ("Set up later"
 * records completion), a cold load must not bring it back, or every launch and every deep link is
 * interrupted. The full flow (no gym linked) is never suppressed.
 */
export function coldBootDestination(destination, dismissed) {
  return destination === 'optional' && dismissed ? 'home' : destination;
}

/** Enable Auto-Upgrade polling for each linked gym that supports the feature. */
export async function enableAutoUpgradeForGyms(linkedGyms, catalogue, updateSettings, eligibleGymIds = null) {
  const configured = new Map((catalogue || []).map((gym) => [gym.id, gym]));
  const gymIds = [...new Set((linkedGyms || []).map((link) => link.gym_id || link.gymId || link.id).filter(Boolean))]
    .filter((gymId) => configured.has(gymId) && configured.get(gymId)?.capabilities?.autoUpgrade !== false)
    .filter((gymId) => !eligibleGymIds || eligibleGymIds.includes(gymId));

  const results = await Promise.allSettled(gymIds.map((gymId) => updateSettings({ autoUpgradeEnabled: true }, gymId)));
  return {
    enabledGymIds: gymIds.filter((_, index) => results[index].status === 'fulfilled'),
    failedGymIds: gymIds.filter((_, index) => results[index].status === 'rejected'),
  };
}

/**
 * T-1 (PLAN-teams.md §5.8): the linked gyms already SET UP for Auto-Upgrade, i.e. whose
 * own settings say `autoUpgradeEnabled: true` (an explicit choice, made here or in
 * Settings). An unset value is the app default, not a choice, so it does not count;
 * otherwise every new account would lose the "turn on for all" tickbox. Gyms without
 * the capability never count. When this is non-empty the onboarding Auto-Upgrade card
 * shows a "change it in Settings" note instead of the tickbox.
 * @param settingsByGym { [gymId]: settings } as read per gym
 */
export function gymsWithAutoUpgradeOn(linkedGyms, catalogue, settingsByGym) {
  const configured = new Map((catalogue || []).map((gym) => [gym.id, gym]));
  return [...new Set((linkedGyms || []).map((link) => link.gym_id || link.gymId || link.id).filter(Boolean))]
    .filter((gymId) => configured.get(gymId)?.capabilities?.autoUpgrade !== false)
    .filter((gymId) => settingsByGym?.[gymId]?.autoUpgradeEnabled === true);
}

/** A single gym is static; multiple gyms share one horizontal marquee. */
export const GYM_LOGO_STATIC_MAX = 1;
export function shouldAnimateGymLogos(count) {
  return Number(count) > GYM_LOGO_STATIC_MAX;
}

/** Only a successfully loaded, saved selection in this gym can unlock onboarding. */
export function gymsWithPreferredSlots(linkedGyms, catalogue, preferencesByGym = {}) {
  const configured = new Map((catalogue || []).map((gym) => [gym.id, gym]));
  return [...new Set((linkedGyms || []).filter((g) => g.account_enabled !== 0 && g.account_enabled !== false && g.status !== 'disabled' && g.gym_enabled !== 0 && g.gym_enabled !== false).map((g) => g.gym_id || g.gymId || g.id).filter(Boolean))]
    .filter((id) => configured.has(id) && configured.get(id).enabled !== false && configured.get(id)?.capabilities?.autoUpgrade !== false)
    .filter((id) => Object.values(preferencesByGym[id] || {}).some((p) => Array.isArray(p?.preferredSlots) && p.preferredSlots.length > 0));
}

/** Existing accounts can review a Team invite without completing optional or gym setup. */
export function shouldOpenInviteImmediately({ hasInvite = false, newSignup = false } = {}) {
  return !!hasInvite && !newSignup;
}

/** Saved account names are already confirmed; profile suggestions still need review. */
export function hasSavedAccountName(settings) {
  return !!validPrefill(settings?.firstName) && !!validPrefill(settings?.lastName);
}
