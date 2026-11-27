// Team poke stickers: the Dibs droplet character, one pose per sticker id.
// Ids are the server's POKE_TYPES (server/teams.js) and are stored on every
// poke row, so they never change; only the artwork behind an id does.
// Images are same-origin WebP (client/public/stickers/, 160px = 2x the largest
// rendered size), made from characters/*_alpha.png; never inline markup.
const art = file => `/stickers/${file}.webp`;

export const stickers = {
  'good-luck': { name: 'Good luck!', src: art('champion'), alt: 'Droplet on a podium holding a trophy' },
  'great-sweat': { name: 'Great sweat!', src: art('stretch'), alt: 'Sweaty droplet with a towel and water bottle' },
  'ready-for-more': { name: 'Ready for more', src: art('dropletrun'), alt: 'Droplet in a headband running' },
  'big-pump': { name: 'Big pump!', src: art('dumbbell'), alt: 'Droplet lifting two dumbbells' },
  'rest-up': { name: 'Rest up!', src: art('bed'), alt: 'Droplet asleep in bed' },
  'you-showed-up': { name: 'You showed up!', src: art('droplet'), alt: 'Droplet cheering with arms up' },
};

// A poke row whose id this build does not know (an older or newer client wrote
// it) still shows, as a plain cheering droplet, instead of silently vanishing.
const fallback = { name: 'Poke!', src: art('droplet'), alt: 'Droplet cheering with arms up' };
export const stickerFor = key => (Object.hasOwn(stickers, key) ? stickers[key] : fallback);
