'use strict';
// Spot-map policy: which of a gym's studios offer the whole-row preference
// ("row group" selector, `preferredRows`) in the preferred-spot-map editor.
//
// It is POLICY, so it is declared per gym in gyms.config.js and never inferred
// from a platform. Default is OFF: a studio only has row groups when the gym
// config names it. Config shape (all optional):
//
//   spotMap: { rowGroupStudios: { ids: ['108'], namePattern: '^ride' } }
//
// `ids` are provider studio ids (compared as strings). `namePattern` is a
// case-insensitive regex source matched against the studio name, for gyms whose
// studio ids are not stable/known up front (ride rooms stagger their rows).
// This module knows no gym; adapters pass their own config in.

function studioMatches(cfg, studio) {
  if (!cfg || !studio) return false;
  if (Array.isArray(cfg.ids) && studio.id != null && cfg.ids.map(String).includes(String(studio.id))) return true;
  if (cfg.namePattern && studio.name) {
    try { return new RegExp(cfg.namePattern, 'i').test(String(studio.name)); } catch (_) { return false; }
  }
  return false;
}

/** @returns {boolean} true only when the gym config flags this studio. */
function studioHasRowGroups(gym, studio) {
  return studioMatches(gym && gym.spotMap && gym.spotMap.rowGroupStudios, studio);
}

/**
 * The studio's own word for a place in a class, from gym config:
 *   spotMap: { spotNounStudios: [{ noun: 'bike', ids: ['108'], namePattern: '^ride' }] }
 * First matching entry wins. @returns {string|undefined} undefined = no override, the
 * client falls back to its default ("spot"). Same matching rules as rowGroupStudios.
 */
function studioSpotNoun(gym, studio) {
  const list = gym && gym.spotMap && gym.spotMap.spotNounStudios;
  if (!Array.isArray(list)) return undefined;
  const hit = list.find((entry) => entry && typeof entry.noun === 'string' && entry.noun.trim() && studioMatches(entry, studio));
  return hit ? hit.noun.trim() : undefined;
}

const DEFAULT_SPOT_NOUN = 'spot';

/**
 * Fill {spotNoun} / {SpotNoun} in server-authored member copy. `noun` is the studio's own word
 * (studioSpotNoun); without it the neutral default applies, the same fallback the client uses.
 */
function spotCopy(template, noun) {
  const word = (typeof noun === 'string' && noun.trim()) || DEFAULT_SPOT_NOUN;
  return String(template)
    .replace(/\{SpotNoun\}/g, word.charAt(0).toUpperCase() + word.slice(1))
    .replace(/\{spotNoun\}/g, word);
}

/**
 * Whether spot labels in this studio carry the provider's spot type / section
 * (e.g. "B 13" vs "13"). Default OFF; a gym opts studios in with
 *   spotMap: { spotTypeStudios: { ids: ['6286'], namePattern: '^boxing$' } }
 * Same matching rules as rowGroupStudios. Unknown studio => off.
 */
function studioShowsSpotType(gym, studio) {
  return studioMatches(gym && gym.spotMap && gym.spotMap.spotTypeStudios, studio);
}

/**
 * Mobile display orientation for a provider studio. This is presentation policy
 * attached to the stable provider room identity in gym config; it never changes
 * normalized layout coordinates used by scheduling or booking.
 */
function studioMobileRotation(gym, studio) {
  const cfg = gym && gym.spotMap && gym.spotMap.mobileRotationStudios;
  if (!cfg || !studioMatches(cfg, studio)) return 0;
  const degrees = Number(cfg.degrees);
  return [0, 90, 180, 270].includes(degrees) ? degrees : 0;
}

/**
 * Which side of the room is the front, in the ORIGINAL (unrotated) provider orientation:
 *   spotMap: { frontStudios: { ids: ['6184'], side: 'top' } }
 * Presentation only; the client moves the marker with the same rotation as the spots.
 * @returns {'top'|'right'|'bottom'|'left'|null} null (no marker) unless the gym config names the studio.
 */
function studioFrontSide(gym, studio) {
  const cfg = gym && gym.spotMap && gym.spotMap.frontStudios;
  if (!cfg || !studioMatches(cfg, studio)) return null;
  return ['top', 'right', 'bottom', 'left'].includes(cfg.side) ? cfg.side : null;
}

/**
 * Extra horizontal air between spots on a rotated mobile map, as a multiplier on the display x axis
 * (e.g. 1.1 = columns 10% further apart):
 *   spotMap: { mobileRotationStudios: { ids: ['6482'], degrees: 90, xStretch: 1.1 } }
 * Presentation only. 1 (no change) unless the rotation entry names the studio and a sane value (1 to 1.5).
 */
function studioXStretch(gym, studio) {
  const cfg = gym && gym.spotMap && gym.spotMap.mobileRotationStudios;
  if (!cfg || !studioMatches(cfg, studio)) return 1;
  const k = Number(cfg.xStretch);
  return Number.isFinite(k) && k >= 1 && k <= 1.5 ? k : 1;
}

module.exports = { spotCopy, studioSpotNoun, studioHasRowGroups, studioShowsSpotType, studioMobileRotation, studioFrontSide, studioXStretch };
