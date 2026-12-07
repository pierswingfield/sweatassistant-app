#!/usr/bin/env node
// What's New publisher for humans and agents (D1). Thin wrapper over the admin JSON API.
//
//   DIBS_URL=https://dev.example ADMIN_PASSWORD=... node scripts/whats-new.js <command>
//
//   list
//   create --title T --summary S (--body-file F | --body TEXT) [--publish]
//   edit <id> [--title T] [--summary S] [--body-file F | --body TEXT]
//   publish <id>      unpublish <id>
//
// Base URL and credential come from the environment only (DIBS_URL, ADMIN_PASSWORD), never argv,
// so neither lands in shell history or a process list. Each run signs in once (the admin login
// is limited to 5 per 15 minutes per IP), so prefer `create --publish` to create-then-publish.
// Output is JSON on stdout; errors go to stderr with a non-zero exit.

const fs = require('fs');

function parseArgs(argv) {
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--publish') flags.publish = true;
    else if (a.startsWith('--')) {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      flags[a.slice(2)] = v;
    } else rest.push(a);
  }
  return { flags, rest };
}

function fail(msg) {
  console.error(`whats-new: ${msg}`);
  process.exit(1);
}

async function main() {
  const { flags, rest } = parseArgs(process.argv.slice(2));
  const [cmd, idArg] = rest;
  const base = (process.env.DIBS_URL || '').replace(/\/+$/, '');
  const password = process.env.ADMIN_PASSWORD;
  if (!cmd || !['list', 'create', 'edit', 'publish', 'unpublish'].includes(cmd)) fail('usage: whats-new.js list | create | edit <id> | publish <id> | unpublish <id>');
  if (!base || !password) fail('set DIBS_URL and ADMIN_PASSWORD in the environment');

  const call = async (method, path, body, token) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) fail(`${method} ${path} -> ${res.status} ${json.message || ''} ${json.errors ? JSON.stringify(json.errors) : ''}`.trim());
    return json;
  };

  const { token } = await call('POST', '/api/admin/login', { password });
  const api = (m, p, b) => call(m, `/api/admin/whats-new${p}`, b, token);
  const fields = () => {
    const f = {};
    if (flags.title !== undefined) f.title = flags.title;
    if (flags.summary !== undefined) f.summary = flags.summary;
    if (flags['body-file'] !== undefined) f.body = fs.readFileSync(flags['body-file'], 'utf8');
    else if (flags.body !== undefined) f.body = flags.body;
    return f;
  };
  const id = () => { if (!/^\d+$/.test(idArg || '')) fail(`${cmd} needs a numeric <id>`); return idArg; };

  let out;
  if (cmd === 'list') out = await api('GET', '');
  else if (cmd === 'create') {
    out = await api('POST', '', fields());
    if (flags.publish) out = await api('POST', `/${out.announcement.id}/publish`);
  } else if (cmd === 'edit') out = await api('PATCH', `/${id()}`, fields());
  else out = await api('POST', `/${id()}/${cmd}`);
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => fail(e.message));
