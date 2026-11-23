const mascotBody = '<path d="M30 8c2-4 6 0 10 6 6 8 11 16 11 25a17 17 0 0 1-34 0c0-10 9-20 13-31Z" fill="#d77b55" stroke="#a75036" stroke-width="1.6"/><path d="M22 27q12-6 25-3l2 5q-15-2-30 4z" fill="#4f7289"/><path d="M22 27q12-6 25-3l1 2q-14-2-27 3z" fill="#96bccb"/><circle cx="29" cy="36" r="1.5" fill="#35231f"/><circle cx="40" cy="35" r="1.5" fill="#35231f"/><path d="M32 41q3 2 6-1" fill="none" stroke="#35231f" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="25" cy="40" rx="2.2" ry="1.3" fill="#bd563f"/><ellipse cx="44" cy="39" rx="2.2" ry="1.3" fill="#bd563f"/>';
const limbs = path => '<path d="' + path + '" fill="none" stroke="#b85a3a" stroke-width="6" stroke-linecap="round"/>';
export const stickers = {
  'good-luck': { name: 'Good luck!', art: '<rect x="22" y="55" width="25" height="8" rx="2" fill="#fff4cf"/><path d="M32 60l2-2v5" fill="none" stroke="#80592d" stroke-width="1.4"/>'
    + limbs('M24 45l-2 9m20-9 2 9M20 33l-9-12m36 13 10-13') + mascotBody
    + '<path d="M7 9h11l-1 7q-5 5-9 0zM6 11H3q1 6 6 6m10-6h2q0 6-5 6m-4 0v5m-3 0h6" fill="#f2bb43" stroke="#9d682d" stroke-width="1.4" stroke-linecap="round"/><path d="m29 31 6 15 6-17" fill="none" stroke="#f7c560" stroke-width="1.5"/><circle cx="35" cy="46" r="3" fill="#f7c560"/>' },
  'great-sweat': { name: 'Great sweat!', art: limbs('M23 45l-2 12m21-10 3 10M23 31Q13 22 20 14m28 21 6 11')
    + '<g transform="rotate(8 32 39)">' + mascotBody + '</g><path d="M56 14q-8 9-4 12t7-2q1-3-3-10Zm4 17q-5 5-2 8t4-2z" fill="#61aecd"/><path d="M9 45h7v11H9z" fill="#7599ad"/><path d="M11 41h3v5h-3z" fill="#537488"/>' },
  'ready-for-more': { name: 'Ready for more', art: '<path d="M4 33h13m-11 8h13m-9 8h9" stroke="#ae8dc9" stroke-width="2" stroke-linecap="round"/>'
    + '<g transform="rotate(-10 32 38)">' + limbs('M27 47l-9 10m23-9 9 7M21 30l-8 10m34-7 9-3') + mascotBody + '</g>' },
  'big-pump': { name: 'Big pump!', art: limbs('M25 46l-2 12m18-12 2 12M20 33 9 21m37 12 10-13') + mascotBody
    + '<path d="m3 25 14-7m29 1 15 6" stroke="#524747" stroke-width="3"/><path d="m4 19 4 10m6-15 4 10m29-9-4 10m16-6-4 11" stroke="#433a3a" stroke-width="5" stroke-linecap="round"/>' },
  'rest-up': { name: 'Rest up!', art: '<rect x="9" y="37" width="46" height="19" rx="4" fill="#9db5bf"/><path d="m43 29 11 6 2 9-22-5z" fill="#f1e9d6"/>'
    + '<g transform="translate(10 10) rotate(25 35 40) scale(.83)">' + mascotBody + '</g>'
    + '<path d="M10 37q13-6 32 5l-6 16H9q-5-8 1-21Z" fill="#d7e7ee" stroke="#789cac" stroke-width="1.5"/><path d="M19 40q-5 8-6 14m15-13q-4 7-6 15" fill="none" stroke="#aac6d2" stroke-width="2"/><path d="M51 11h7l-7 7h7" fill="none" stroke="#527965" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' },
  'you-showed-up': { name: 'You showed up!', art: limbs('M25 45l-3 11m19-10 4 10M21 33l-8 3m33-5 10-7') + mascotBody
    + '<path d="M9 31q5-4 10 2l4 5-6 6-9-2q-4-5 1-11Zm43-12q9-6 11 2l-1 7-7 1-5-3z" fill="#d65a55" stroke="#a84443" stroke-width="1.3"/><path d="m16 37 4 4m34-17 3 4" stroke="#f08a75" stroke-width="1.6" stroke-linecap="round"/>' }
};
