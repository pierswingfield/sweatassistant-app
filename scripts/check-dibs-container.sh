#!/usr/bin/env bash

# Used on the native image runner and on Oracle through the dev deployment script.
check_dibs_container() {
  local container=$1 expected_image=$2 expected_node=$3

  if [[ $(docker inspect --format '{{.Image}}' "$container") != "$expected_image" ]]; then
    printf 'Container %s is not using the expected image.\n' "$container" >&2
    return 1
  fi

  docker exec -i "$container" node --input-type=module - "$expected_node" <<'NODE'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';

const expectedNodeVersion = process.argv[2];
assert.equal(process.arch, 'arm64');
assert.equal(process.version, expectedNodeVersion);

const base = 'http://127.0.0.1:3000';
const read = (path) => fetch(base + path, { signal: AbortSignal.timeout(2_000) });
let lastError;
for (let attempt = 0; attempt < 30; attempt++) {
  try {
    const response = await read('/api/health');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'ok');
    lastError = undefined;
    break;
  } catch (error) {
    lastError = error;
    await setTimeout(1_000);
  }
}
if (lastError) throw lastError;

const home = await read('/');
assert.equal(home.status, 200);
const html = await home.text();
assert.ok(!html.includes('__APP_NAME__'), 'The app shell must be templated');
const asset = html.match(/src="(\/assets\/[^"/]+\.js)"/)?.[1];
assert.ok(asset, 'The app shell must link to a built JS bundle');
const bundle = await read(asset);
assert.equal(bundle.status, 200);
const servedBytes = Buffer.from(await bundle.arrayBuffer());
const imageBytes = await readFile(`/app/server/public${asset}`);
assert.deepEqual(servedBytes, imageBytes);
console.log(`Health HTTP 200, ARM64 Node ${process.version}, ${asset} matches image bytes`);
NODE
}
