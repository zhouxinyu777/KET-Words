// Documentation/source contract checks for the v9 corrections (t36):
//   R18  the server API docs mirror the 30/50 library and 30 group counts
//   R22  the guest migration docs/source stay INSERT-only and document the
//        shared account, idempotency and conflict behavior.
//
// These are static reads under qa/** only; no product code is modified and no
// browser automation is involved.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../lib/config.mjs';

const read = (...parts) => fs.readFileSync(path.join(ROOT_DIR, ...parts), 'utf8');

test('[R18] server/API.md documents library 10/20/30/50, group 10/20/30/all/null, and unchanged mistakes', () => {
  const api = read('server', 'API.md');
  // Library allow-list and its rejection of everything else.
  assert.match(api, /`10`, `20`, `30`, or `50` only; `"all"`, `null`, missing -> 400/);
  assert.match(api, /A numeric selection \(10\/20\/30\/50\) fills New first, then Learning, then Learned/);
  // Group allow-list, including 30 and the All markers.
  assert.match(api, /`10`, `20`, `30`, `"all"`, or `null` \(`null`\/`"all"` = every entry in the group\); missing\/other -> 400/);
  assert.match(api, /10\/20\/30 use the same New -> Learning -> Learned priority selection/);
  // Resolved count wording and min(requested, available). Since 004 the wording
  // covers library and all-libraries tests (10/20/30/50) and groups (10/20/30).
  assert.match(api, /requested 10\/20\/30\/50 for a library or all-libraries test or 10\/20\/30 for a group/);
  assert.match(api, /Size = min\(requested, pool size\)/);
  assert.match(api, /size = min\(requested, group size\)/);
  // Mistakes stay all/null-only.
  assert.match(api, /`mistakes`[^\n]*`"all"` or `null`/);
  // The doc must not still claim the old 10/20-only library rule.
  assert.doesNotMatch(api, /must be 10 or 20 when scopeType is library/);
  assert.doesNotMatch(api, /whole-library[^\n]*10\/20 only/);
});

test('[R23/R24] server/API.md documents the all-libraries scope, migration 004 and the ranking contract', () => {
  const api = read('server', 'API.md');
  // All-libraries scope in the session table and rules.
  assert.match(api, /`scopeType`: `library` \| `group` \| `libraries` \| `mistakes`/);
  assert.match(api, /`scopeId`: `"all"` for a library or all-libraries test/);
  assert.match(api, /`libraries` \| must be absent or `null`; any non-null value -> 400/);
  assert.match(api, /one test over \*\*all\*\* entries of all three libraries \(units, topics, roots\)/);
  assert.match(api, /Session row: `scope_type = 'libraries'`, `library_id = NULL`, `group_id = NULL`/);
  assert.match(api, /`10`, `20`, `30`, or `50` only; missing\/`"all"`\/`null`\/other -> 400/);
  // Migration 004 docs and source.
  assert.match(api, /004_libraries_scope\.sql/);
  assert.match(api, /chk_sessions_scope_type/);
  const migration = read('server', 'migrations', '004_libraries_scope.sql');
  assert.match(migration, /CHECK \(`scope_type` IN \(''library'', ''group'', ''libraries'', ''mistakes''\)\)/);
  assert.match(migration, /DROP CHECK `chk_sessions_scope_type`/);
  assert.match(migration, /ADD CONSTRAINT `chk_sessions_scope_type`/);
  // Ranking endpoint documentation.
  assert.match(api, /## GET `\/api\/ranking`/);
  assert.match(api, /Requires auth\. Missing\/invalid cookie -> `401 UNAUTHENTICATED`/);
  assert.match(api, /Every registered account is ranked, including the shared `guest` account/);
  assert.match(api, /`learned` DESC, then `learning` DESC/);
  assert.match(api, /share a competition rank \(for example 1, 2, 2, 4\)/);
  assert.match(api, /`entries` is the top 10 in that order \(`topLimit: 10`\)/);
  assert.match(api, /`currentUser` is always the caller's own row/);
  assert.match(api, /Passwords\/hashes and private account data are never returned/);
  assert.match(api, /Each row has exactly the keys `rank`, `username`, `learned`, `learning`, and\s+`isCurrentUser`/);
  assert.match(api, /Read-only: no progress, session, or account row is changed/);
});

test('[R22] guest migration docs/source and username-only account contract', () => {
  const api = read('server', 'API.md');
  assert.match(api, /003_guest_account\.sql/);
  assert.match(api, /005_remove_email\.sql/);
  assert.match(api, /b33293d5-21fc-4a30-927b-a9a2d167e16c/);
  assert.match(api, /no separate guest\s+endpoint or token/);
  assert.match(api, /shared across guest sessions by\s+design/);
  assert.match(api, /handle(?:d|s) by the usual uniqueness/);
  assert.match(api, /no account (?:has the username|with username) `guest`/);
  assert.match(api, /existing guest-named account is left untouched/);
  assert.match(api, /narrow compatibility\s+exception/);
  assert.match(api, /Drops the legacy `users\.email` column/);
  assert.match(api, /bcrypt \(cost 10\) hash of `12345678`/);
  assert.match(api, /User JSON \(exactly these five keys\)/);
  assert.match(api, /it adds no table, column, or endpoint/);
  assert.doesNotMatch(api, /EMAIL_TAKEN/);
  assert.doesNotMatch(api, /identifier` is the username\s+or email/);
  assert.doesNotMatch(api, /"email": "alice@example\.com"/);

  const migration = read('server', 'migrations', '003_guest_account.sql');
  // Only the one INSERT ... SELECT ... WHERE NOT EXISTS statement is allowed:
  // no schema change, no update/delete of an existing account.
  const statements = migration
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((statement) => statement.trim())
    .filter(Boolean);
  assert.equal(statements.length, 1, 'migration 003 must contain exactly one statement');
  assert.match(statements[0], /^INSERT INTO `users`/);
  assert.match(statements[0], /WHERE NOT EXISTS/);
  assert.match(statements[0], /WHERE `username` = 'guest'/);
  assert.doesNotMatch(statements[0], /WHERE `id` = 'b33293d5-21fc-4a30-927b-a9a2d167e16c'/);
  assert.doesNotMatch(migration, /\b(ALTER|CREATE|DROP|UPDATE|DELETE)\b/i);
  for (const value of [
    "'b33293d5-21fc-4a30-927b-a9a2d167e16c'",
    "'guest'",
    "'$2b$10$H836k.dQdVcpG6Yvk.N3HeXrYkV0oJraupLoFqvo1iDZnwtOVTe7u'",
  ]) {
    assert.ok(migration.includes(value), `migration must contain ${value}`);
  }

  const removal = read('server', 'migrations', '005_remove_email.sql');
  assert.match(removal, /DROP INDEX `uq_users_email`/);
  assert.match(removal, /DROP COLUMN `email`/);
  assert.match(removal, /information_schema\.STATISTICS/);
  assert.match(removal, /information_schema\.COLUMNS/);
  assert.doesNotMatch(removal, /\b(UPDATE|DELETE)\b/i);
});

test('[R18/R22] frontend source carries no stale Quick Test count copy or email account fields', () => {
  // The Quick Test hints live in the i18n catalogs. Check the actual source of
  // the rendered copy, not a comment in QuickTestPage.tsx: the old guard grepped
  // that page, so it could stay green while a stale hint rendered from i18n.
  // (t41/F1 retargets it; the rendered EN/ZH proof is the QA frontend test below.)
  const en = read('src', 'i18n', 'en.ts');
  const zh = read('src', 'i18n', 'zh.ts');
  assert.match(en, /libraryOnlyHint: 'Whole-library tests use 10, 20, 30 or 50 questions\.'/);
  assert.match(zh, /libraryOnlyHint: '整库测试仅提供 10、20、30 或 50 道题。'/);
  // The removed 10/20-only copy exists nowhere in either catalog.
  for (const [name, catalog] of [
    ['en.ts', en],
    ['zh.ts', zh],
  ]) {
    assert.doesNotMatch(catalog, /10 or 20 questions?/, `${name} still has the old English hint`);
    assert.doesNotMatch(catalog, /10 或 20 道题/, `${name} still has the old Chinese hint`);
  }
  // The count buttons are derived from the shared allow-lists, never hard-coded.
  const launcher = read('src', 'components', 'TestLauncher.tsx');
  assert.match(
    launcher,
    /allowsAll\s*\?\s*\[\.\.\.GROUP_SESSION_COUNTS,\s*'all'\]\s*:\s*SESSION_COUNTS/,
  );
  assert.doesNotMatch(
    launcher,
    /\[\s*10\s*,\s*20\s*,\s*30\s*,\s*50\s*\]/,
    'TestLauncher must not hard-code the whole-library count options',
  );
  const modes = read('src', 'lib', 'modes.ts');
  assert.match(modes, /export const SESSION_COUNTS = \[10, 20, 30, 50\] as const;/);
  assert.match(modes, /export const GROUP_SESSION_COUNTS = \[10, 20, 30\] as const;/);
  // Rendering proof (executed by the QA frontend suite): EN and ZH
  // /quick-test/:bank pages assert the current hint, the absence of the stale
  // copy, and the button labels against these shared constants.
  const renderProof = read('qa', 'frontend', 't41-quick-test-copy.test.tsx');
  assert.match(renderProof, /SESSION_COUNTS\.map\(String\)/);
  assert.match(renderProof, /queryByText\(\/10 or 20\/\)/);
  assert.match(renderProof, /GROUP_SESSION_COUNTS/);
  assert.match(renderProof, /libraryOnlyHint/);
  // Account menu and auth screens must not reference an email field.
  const accountMenu = read('src', 'components', 'AccountMenu.tsx');
  const register = read('src', 'pages', 'RegisterPage.tsx');
  const login = read('src', 'pages', 'LoginPage.tsx');
  assert.doesNotMatch(accountMenu, /\bemail\b/i);
  assert.doesNotMatch(register, /\bemail\b/i);
  assert.doesNotMatch(login, /\bemail\b/i);
});

test('[R18/F1] the legacy e2e spec no longer expects the removed Chinese 10/20 hint', () => {
  // qa/e2e is a legacy, un-run browser suite (no Playwright in t41). Its text
  // is still kept current so the removed hint cannot survive as a stale
  // expectation in QA-owned files.
  const spec = read('qa', 'e2e', 'specs', 'i18n-default-mode.mjs');
  assert.doesNotMatch(spec, /整库测试仅提供 10 或 20 道题。/);
  assert.match(spec, /整库测试仅提供 10、20、30 或 50 道题。/);
});

test('[R17/R19/F2] R17/FX-01..FX-04/E27 are marked superseded and no current traceability text claims removed intensity levels', () => {
  const matrix = read('qa', 'traceability', 'requirements-matrix.md');
  const plan = read('qa', 'traceability', 'acceptance-test-plan.md');
  const matrixRow = (id) =>
    matrix.split(/\r?\n/).find((line) => line.startsWith(`| **${id}** |`)) ?? '';
  const r17 = matrixRow('R17');
  const e27 = matrixRow('E27');
  const r19 = matrixRow('R19');
  assert.ok(r17, 'R17 row not found in the requirements matrix');
  assert.ok(e27, 'E27 row not found in the requirements matrix');
  assert.match(r17, /SUPERSEDED/);
  assert.match(r17, /R19/);
  assert.match(e27, /SUPERSEDED/);
  assert.match(e27, /E30/);
  assert.match(r19, /Effects intensity[^|]*removed|one fixed rich profile/);

  // No current matrix row may present the removed Calm/Standard/Festive levels
  // as current behavior. Table rows are checked individually; contiguous
  // non-table prose (which may wrap) is checked as a block.
  const intensityClaim = /Calm|Festive|Effects intensity/i;
  // "ignored" covers E30: a stale intensity value is explicitly ignored (the
  // correct current behavior), not presented as a live setting.
  const supersededOrRemoved = /SUPERSEDED|removed|ignored|no intensity/i;
  const matrixLines = matrix.split(/\r?\n/);
  for (const line of matrixLines) {
    if (!line.trimStart().startsWith('|') || !intensityClaim.test(line)) continue;
    assert.ok(
      supersededOrRemoved.test(line),
      `requirements-matrix row still claims the removed intensity levels: ${line.slice(0, 140)}`,
    );
  }
  for (let i = 0; i < matrixLines.length; i += 1) {
    const line = matrixLines[i];
    if (line.trimStart().startsWith('|') || !intensityClaim.test(line)) continue;
    // Gather the prose block around this line (no blank lines in between).
    let start = i;
    while (start > 0 && matrixLines[start - 1].trim() && !matrixLines[start - 1].trimStart().startsWith('|')) start -= 1;
    let end = i;
    while (end + 1 < matrixLines.length && matrixLines[end + 1].trim() && !matrixLines[end + 1].trimStart().startsWith('|')) end += 1;
    const block = matrixLines.slice(start, end + 1).join('\n');
    assert.ok(
      supersededOrRemoved.test(block),
      `requirements-matrix prose still claims the removed intensity levels: ${block.slice(0, 160)}`,
    );
    i = end;
  }

  // The v8 addendum is a historical record: its banner and all four FX headings
  // must say so, while the v9 cases remain the current expectations.
  const v8Start = plan.indexOf('## v8 addendum');
  const v9Start = plan.indexOf('## v9 addendum');
  assert.ok(v8Start > 0 && v9Start > v8Start, 'v8/v9 addenda not found in the QA plan');
  const v8 = plan.slice(v8Start, v9Start);
  assert.match(v8.slice(0, 900), /SUPERSEDED/);
  for (const id of ['FX-01', 'FX-02', 'FX-03', 'FX-04']) {
    const heading = v8.split(/\r?\n/).find((line) => line.startsWith(`### ${id} —`)) ?? '';
    assert.ok(heading, `${id} heading not found in the v8 addendum`);
    assert.match(heading, /SUPERSEDED/, `${id} must be marked SUPERSEDED`);
  }
  const v9 = plan.slice(v9Start);
  assert.match(v9, /### FX-05 — Single rich effects profile: intensity removed/);
  assert.match(v9, /### FX-06 — /);

  // Outside the superseded v8 section, any plan paragraph that mentions the
  // removed levels must be describing their removal/ignoring, never a live
  // setting. (The whole plan is split on blank lines; case bodies stay together.)
  const currentPlan = plan.slice(0, v8Start) + plan.slice(v9Start);
  for (const block of currentPlan.split(/\n\s*\n/)) {
    if (!intensityClaim.test(block)) continue;
    assert.ok(
      /SUPERSEDED|removed|ignored|stale|without intensity|no [^.\n]*intensity/i.test(block),
      `plan still presents the removed intensity levels as current: ${block.slice(0, 160)}`,
    );
  }

  // Pre-v9 count claims in the traceability text were amended, not left as
  // current expectations.
  assert.doesNotMatch(matrix, /whole-library stays 10\/20 only/);
  assert.doesNotMatch(matrix, /scope `all` stays 10\/20/);
  assert.doesNotMatch(plan, /only 10\/20 count choices/);
  assert.doesNotMatch(plan, /library = 10\/20 only/);
});
