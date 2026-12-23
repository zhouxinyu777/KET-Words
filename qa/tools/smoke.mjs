#!/usr/bin/env node
// Smoke request checks against a running QA backend (default 127.0.0.1:3101)
// backed by the seeded ket_words_test database. Proves:
//   - /api/health reports the database is up
//   - /api/libraries returns 3 libraries with the expected group/entry counts
//   - every library's groups + all 2,843 entries equal src/data/generated.ts
//   - unknown library / unknown API route return uniform JSON 404s
//   - the test DB itself holds 3 libraries, 76 groups, 2,843 entries with no orphans
//
// Usage: node qa/tools/smoke.mjs [--base-url http://127.0.0.1:3101] [--json]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from '../lib/config.mjs';
import { ApiClient } from '../lib/http.mjs';
import { EXPECTED, loadVocab } from '../lib/fixtures.mjs';
import { collectDbState, assertSeedCounts, orphanChecks, learnedActiveMistakeCount } from '../lib/verify.mjs';

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object') {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined).sort();
    const kb = Object.keys(b).filter((k) => b[k] !== undefined).sort();
    if (ka.length !== kb.length) return false;
    return ka.every((k, i) => k === kb[i] && deepEqual(a[k], b[k]));
  }
  return false;
}

/**
 * Run all smoke checks. Never throws for assertion failures; returns a report.
 * @param {{baseUrl?: string, cfg?: ReturnType<typeof readConfig>}} opts
 */
export async function runSmoke({ baseUrl, cfg = readConfig() } = {}) {
  const url = baseUrl || cfg.api.baseUrl;
  const client = new ApiClient(url, { label: 'smoke' });
  const checks = [];
  const add = async (name, fn) => {
    try {
      const detail = await fn();
      checks.push({ name, ok: true, detail: detail === undefined ? '' : detail });
    } catch (error) {
      checks.push({ name, ok: false, detail: error.message });
    }
  };
  const assert = (cond, message) => {
    if (!cond) throw new Error(message);
  };

  // 1. Health
  let reachable = true;
  await add('GET /api/health -> 200 ok, database up', async () => {
    let res;
    try {
      res = await client.get('/api/health');
    } catch (error) {
      reachable = false;
      throw new Error(`backend not reachable at ${url}: ${error.message}`);
    }
    assert(res.status === 200, `expected 200, got ${res.status}: ${res.text.slice(0, 200)}`);
    assert(res.body && res.body.ok === true, `expected body.ok=true, got ${res.text.slice(0, 200)}`);
    assert(res.body.database === 'up', `expected database="up", got ${JSON.stringify(res.body.database)}`);
    return `status=${res.status} body=${res.text.slice(0, 160)}`;
  });
  if (!reachable) return { ok: false, baseUrl: url, checks, database: cfg.db.name };

  // 2. Libraries list
  let libraries = null;
  await add('GET /api/libraries -> 3 libraries (units, topics, roots) with expected counts', async () => {
    const res = await client.get('/api/libraries');
    assert(res.status === 200, `expected 200, got ${res.status}: ${res.text.slice(0, 200)}`);
    libraries = res.body?.libraries;
    assert(Array.isArray(libraries), `expected {libraries:[...]}, got ${res.text.slice(0, 200)}`);
    assert(libraries.length === EXPECTED.libraries, `expected ${EXPECTED.libraries} libraries, got ${libraries.length}`);
    assert(
      deepEqual(libraries.map((l) => l.id), EXPECTED.bankIds),
      `library ids/order: expected ${JSON.stringify(EXPECTED.bankIds)}, got ${JSON.stringify(libraries.map((l) => l.id))}`,
    );
    for (const lib of libraries) {
      assert(typeof lib.title === 'string' && lib.title.length > 0, `library ${lib.id} has no title`);
      assert(lib.groupCount === EXPECTED.groups[lib.id], `library ${lib.id} groupCount: expected ${EXPECTED.groups[lib.id]}, got ${lib.groupCount}`);
      assert(lib.entryCount === EXPECTED.entries[lib.id], `library ${lib.id} entryCount: expected ${EXPECTED.entries[lib.id]}, got ${lib.entryCount}`);
    }
    return libraries.map((l) => `${l.id}(${l.groupCount}g/${l.entryCount}e)`).join(', ');
  });

  // 3. Each library detail vs generated.ts
  const vocab = await loadVocab();
  for (const bank of EXPECTED.bankIds) {
    await add(`GET /api/libraries/${bank} -> ${EXPECTED.groups[bank]} groups, ${EXPECTED.entries[bank]} entries equal generated.ts`, async () => {
      const res = await client.get(`/api/libraries/${bank}`);
      assert(res.status === 200, `expected 200, got ${res.status}: ${res.text.slice(0, 200)}`);
      const body = res.body;
      assert(body && body.library && body.library.id === bank, `library.id mismatch: ${JSON.stringify(body?.library?.id)}`);
      assert(Array.isArray(body.groups), 'groups is not an array');
      assert(Array.isArray(body.entries), 'entries is not an array');

      const expectedGroups = vocab[bank].groups;
      const expectedEntries = vocab[bank].entries;
      assert(body.groups.length === expectedGroups.length, `groups count: expected ${expectedGroups.length}, got ${body.groups.length}`);
      assert(body.entries.length === expectedEntries.length, `entries count: expected ${expectedEntries.length}, got ${body.entries.length}`);

      // Groups: every generated group present, same order/title/order index/entryCount.
      const apiGroupById = new Map(body.groups.map((g) => [g.id, g]));
      const countByGroup = new Map();
      for (const e of expectedEntries) countByGroup.set(e.groupId, (countByGroup.get(e.groupId) || 0) + 1);
      const groupProblems = [];
      for (const g of expectedGroups) {
        const api = apiGroupById.get(g.id);
        if (!api) {
          groupProblems.push(`missing group ${g.id}`);
          continue;
        }
        if (!deepEqual(api.id, g.id) || !deepEqual(api.order, g.order) || !deepEqual(api.title, g.title)) {
          groupProblems.push(`group ${g.id} metadata differs: expected ${JSON.stringify({ id: g.id, order: g.order, title: g.title })}, got ${JSON.stringify(api)}`);
        }
        if (g.titleZh !== undefined && api.titleZh !== g.titleZh) {
          groupProblems.push(`group ${g.id} titleZh: expected ${JSON.stringify(g.titleZh)}, got ${JSON.stringify(api.titleZh)}`);
        }
        if (api.entryCount !== countByGroup.get(g.id)) {
          groupProblems.push(`group ${g.id} entryCount: expected ${countByGroup.get(g.id)}, got ${api.entryCount}`);
        }
      }
      if (groupProblems.length) throw new Error(groupProblems.slice(0, 5).join('; ') + (groupProblems.length > 5 ? ` (+${groupProblems.length - 5} more)` : ''));
      assert(
        deepEqual(body.groups.map((g) => g.id), expectedGroups.map((g) => g.id)),
        'groups are not in the generated order (ids sequence differs)',
      );

      // Entries: every generated entry present with exact app Entry shape fields.
      const apiEntryById = new Map(body.entries.map((e) => [e.id, e]));
      assert(apiEntryById.size === body.entries.length, `duplicate entry ids in API response: ${body.entries.length - apiEntryById.size} duplicates`);
      const entryProblems = [];
      for (const expected of expectedEntries) {
        const api = apiEntryById.get(expected.id);
        if (!api) {
          entryProblems.push(`missing entry ${expected.id}`);
          continue;
        }
        for (const field of ['id', 'bank', 'groupId', 'term', 'variants', 'pos', 'clue']) {
          if (!deepEqual(api[field], expected[field])) {
            entryProblems.push(`${expected.id}.${field}: expected ${JSON.stringify(expected[field])}, got ${JSON.stringify(api[field])}`);
          }
        }
        if (entryProblems.length > 20) break;
      }
      if (entryProblems.length) throw new Error(entryProblems.slice(0, 8).join('; ') + (entryProblems.length > 8 ? ` (+${entryProblems.length - 8} more)` : ''));
      return `groups=${body.groups.length}, entries=${body.entries.length}, full field equality vs generated.ts`;
    });
  }

  // 4. Error contract
  await add('GET /api/libraries/nope -> 404 JSON LIBRARY_NOT_FOUND', async () => {
    const res = await client.get('/api/libraries/nope');
    assert(res.status === 404, `expected 404, got ${res.status}: ${res.text.slice(0, 200)}`);
    assert(res.body?.error?.code === 'LIBRARY_NOT_FOUND', `expected error.code LIBRARY_NOT_FOUND, got ${res.text.slice(0, 200)}`);
    assert(typeof res.body.error.message === 'string' && res.body.error.message.length > 0, 'error.message missing');
    return res.text.slice(0, 160);
  });
  await add('GET /api/qa-no-such-route -> 404 JSON NOT_FOUND', async () => {
    const res = await client.get('/api/qa-no-such-route');
    assert(res.status === 404, `expected 404, got ${res.status}: ${res.text.slice(0, 200)}`);
    assert(res.body?.error?.code === 'NOT_FOUND', `expected error.code NOT_FOUND, got ${res.text.slice(0, 200)}`);
    return res.text.slice(0, 160);
  });

  // 5. Database state directly in MySQL. `orphanChecks()` holds only true
  // orphan/invariant counts (all must be 0). R26 learned-but-active mistakes are
  // a valid, possibly non-zero state and are reported separately.
  await add(`MySQL ${cfg.db.name}: 3 libraries, 76 groups, 2843 entries, no orphans`, async () => {
    const state = collectDbState(cfg);
    assert(state.exists, `database ${cfg.db.name} does not exist`);
    const errors = assertSeedCounts(state);
    if (errors.length) throw new Error(errors.join('; '));
    const checkNames = ['entries', 'groups', 'users', 'auth_sessions', 'user_entry_progress', 'user_mistakes', 'user_mode_stats', 'user_daily_stats', 'test_sessions', 'test_session_answers'];
    assert(checkNames.every((t) => state.tables.includes(t)), `missing tables: ${state.missingTables.join(', ')}`);
    const orphans = orphanChecks(cfg);
    const bad = Object.entries(orphans).filter(([, n]) => n !== 0);
    if (bad.length) throw new Error(`orphan rows: ${bad.map(([k, n]) => `${k}=${n}`).join(', ')}`);
    const learnedActive = learnedActiveMistakeCount(cfg);
    assert(Number.isInteger(learnedActive) && learnedActive >= 0, `learned-but-active mistake count invalid: ${learnedActive}`);
    return `libraries=${state.counts.libraries}, groups=${state.counts.groups}, entries=${state.counts.entries}, orphans=0, learnedButActiveMistakes=${learnedActive} (valid R26 state)`;
  });

  return { ok: checks.every((c) => c.ok), baseUrl: url, checks, database: cfg.db.name };
}

function parseArgs(argv) {
  const args = { json: false, baseUrl: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') args.json = true;
    else if (a === '--base-url') args.baseUrl = argv[++i];
    else if (a === '--help' || a === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return args;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
  if (args.help) {
    console.log('Usage: node qa/tools/smoke.mjs [--base-url http://127.0.0.1:3101] [--json]');
    console.log('Requires a running QA backend (start one with qa/tools/run-mysql-harness.mjs or qa/tools/start-backend.mjs).');
    process.exit(0);
  }
  const report = await runSmoke({ baseUrl: args.baseUrl });
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const c of report.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name}${c.ok ? '' : `\n     -> ${c.detail}`}`);
    console.log(report.ok ? `SMOKE PASS (${report.checks.length} checks against ${report.baseUrl})` : 'SMOKE FAIL');
  }
  process.exitCode = report.ok ? 0 : 1;
}