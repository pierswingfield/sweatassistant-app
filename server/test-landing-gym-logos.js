// Every gym logo the landing page can ask for must be available to it: the files it names itself, and
// the full wordmark of every gym in the config (it renders those from the live catalogue). The landing
// image ships a copy of client/public/gyms and is deployed separately from the app, so nginx also falls
// back to the app for a logo added since the last landing deploy.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { GYMS } = require('./gyms.config');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const shipped = (ref) => fs.existsSync(path.join(root, 'client/public', ref.split('?')[0]));

const named = fs.readdirSync(path.join(root, 'landing'))
  .filter((f) => f.endsWith('.html'))
  .flatMap((f) => read(`landing/${f}`).match(/(?<=["'(\/])gyms\/[\w.\-]+\.(?:svg|png|avif|webp)/g) || []);
assert.ok(named.length > 0, 'found no logo references in the landing pages');
for (const ref of named) assert.ok(shipped(ref), `landing references ${ref}, not in client/public/gyms`);

for (const gym of Object.values(GYMS)) {
  for (const [form, asset] of Object.entries(gym.presentation.wordmark)) {
    if (asset && asset.src) assert.ok(shipped(asset.src), `${gym.id} ${form} logo ${asset.src} is not shipped`);
  }
}

assert.match(read('landing/sync-gyms.sh'), /cp -R client\/public\/gyms\/\. landing\/gyms\//);
assert.match(read('deploy-landing.sh'), /bash landing\/sync-gyms\.sh/);
assert.match(read('landing/Dockerfile'), /^COPY gyms\/ /m);
const nginx = read('landing/nginx.conf');
assert.match(nginx, /location \/gyms\/ \{[^}]*try_files \$uri @app_gyms;/);
assert.match(nginx, /location @app_gyms \{[^}]*proxy_pass \$gyms_upstream;/);
assert.match(nginx, /location @app_gyms \{[^}]*resolver 127\.0\.0\.11/, "a variable proxy_pass needs a resolver");

console.log('landing gym logos: OK');

// A long-cache header with `always` also lands on 404s, and Cloudflare then caches the 404 for its max-age.
for (const m of nginx.matchAll(/add_header Cache-Control "public, max-age=(\d+)[^"]*"\s*(always)?;/g)) {
  assert.ok(!m[2], `long Cache-Control (max-age=${m[1]}) must not use \`always\`, or 404s get cached`);
}
