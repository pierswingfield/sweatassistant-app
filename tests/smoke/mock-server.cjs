const { randomBytes } = require('node:crypto');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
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

// Mock providers answer in process. A real provider fetch is a smoke failure.
globalThis.fetch = () => {
  console.error('[Smoke] Unexpected outbound fetch from fixture server');
  process.exit(1);
};

require('../../server/server');
