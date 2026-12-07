const { randomBytes } = require('node:crypto');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const stateDir = mkdtempSync(join(tmpdir(), 'dibs-smoke-'));
const cleanup = () => rmSync(stateDir, { recursive: true, force: true });
process.on('exit', cleanup);
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));

Object.assign(process.env, {
  NODE_ENV: 'development',
  PORT: '4370',
  CORS_ORIGINS: 'http://127.0.0.1:4371',
  DB_PATH: ':memory:',
  MOCK_BOOKINGS_PATH: join(stateDir, 'bookings.json'),
  INSTRUCTOR_PHOTO_CACHE_DIR: join(stateDir, 'instructor-photos'),
  ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  JAB_BOXING_ENABLED: 'true',
  AARMY_ENABLED: 'false',
});
writeFileSync(process.env.MOCK_BOOKINGS_PATH, '[]');

// The real entry point loads the repo's .env twice. Ignore it for this fixture process.
require('../../server/node_modules/dotenv').config = () => ({ parsed: {} });
const express = require('../../server/node_modules/express');
const listen = express.application.listen;
express.application.listen = function (port, callback) {
  return listen.call(this, port, '127.0.0.1', callback);
};

const { getGymConfig } = require('../../server/gyms.config');
const fixtureClass = require('../../server/__fixtures__/marianatek/class-detail-with-layout.json');
const fixturePhotoUrls = new Set(fixtureClass.instructors.flatMap(({ photo_urls }) => Object.values(photo_urls)));
const fixtureImage = readFileSync(join(__dirname, '../../client/public/icons/favicon-32.png'));
const classLookup = new URL(`${getGymConfig('jab-boxing').apiBaseUrl}/classes`);

// Instructor photos use a public class lookup and a separate image download.
// Supply both from fixtures and stop on any other outbound request.
globalThis.fetch = async (input, { method = 'GET' } = {}) => {
  const url = new URL(input);
  const instructorId = url.searchParams.get('instructor');
  if (method === 'GET' && instructorId && url.origin === classLookup.origin && url.pathname === classLookup.pathname) {
    const results = fixtureClass.instructors.some(({ id }) => id === instructorId) ? [fixtureClass] : [];
    return Response.json({ results });
  }
  if (method === 'GET' && fixturePhotoUrls.has(url.href)) {
    return new Response(fixtureImage, { headers: { 'content-type': 'image/png' } });
  }
  console.error('[Smoke] Unexpected outbound fetch from fixture server');
  process.exit(1);
};

require('../../server/server');
