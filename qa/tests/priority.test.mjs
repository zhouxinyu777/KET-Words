// Priority selection verification (v6 requirement R14: start tests with
// New → Learning → Learned entries first).
//
// Covers:
//   - group All orders New → Learning → Learned; shuffle only reorders within tiers
//   - group 10/20/30 fill New first, then Learning, then Learned, capped at group size
//   - library 10/20/30/50 fill the same way; shuffle never changes the selected set at
//     a tier boundary; zero-seen progress rows count as New
//   - 30/50 use the actual numeric request (t34 / R18), not just the old 10/20 path
//   - mistakes re-tests keep all active mistakes newest-first (R26 later amends
//     active-mistake membership/removal; this ordering/shuffle behavior stays)
//
// Staging: the small group scenarios are created through the real answer API.
// The library scenarios stage user_entry_progress rows directly in
// ket_words_test (via qa/lib/mysql.mjs) so the selection rules can be tested at
// tier boundaries without hundreds of answer requests; every assertion itself
// is made through POST /api/sessions (+ GET /api/mistakes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { entriesByGroup, loadVocab } from '../lib/fixtures.mjs';
import { execSql } from '../lib/mysql.mjs';
import {
  DB_NAME,
  answerCorrect,
  answerWrong,
  getMistakes,
  lit,
  registerUser,
  startSession,
} from './helpers.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const NEW = 'new';
const LEARNING = 'learning';
const LEARNED = 'learned';

/** Stage progress rows for a fresh user in the isolated test DB. */
function stageProgress(userId, specs) {
  if (specs.length === 0) return;
  const tuple = (id, kind) => {
    const head = `(${lit(userId)}, ${lit(id)}, `;
    if (kind === NEW) return `${head}0, 0, 0, 0, 0, NULL, NULL)`; // zero-seen row = New
    if (kind === LEARNING) return `${head}0, 1, 1, 1, 0, NOW(3), NULL)`;
    if (kind === LEARNED) return `${head}1, 2, 2, 2, 0, NOW(3), NOW(3))`;
    throw new Error(`unknown staged tier: ${kind}`);
  };
  const values = specs.map(({ id, kind }) => tuple(id, kind)).join(',\n  ');
  execSql(
    'INSERT INTO `user_entry_progress` ' +
      '(`user_id`, `entry_id`, `learned`, `correct_streak`, `seen_count`, ' +
      '`correct_count`, `wrong_count`, `last_answered_at`, `learned_at`) VALUES\n  ' +
      values,
    { database: DB_NAME },
  );
}

/** Answer the first `learningCount` entries correctly once and the next `learnedCount` twice. */
async function setupGroupTiers(prefix, learningCount, learnedCount) {
  const { client } = await registerUser(prefix);
  const groupEntries = await entriesByGroup('roots', 'prefixes');
  const ids = groupEntries.map((entry) => entry.id);
  const learning = groupEntries.slice(0, learningCount);
  const learned = groupEntries.slice(learningCount, learningCount + learnedCount);

  for (const entry of learning) {
    const body = await answerCorrect(client, entry, 'en-zh');
    assert.equal(body.progress.learned, false, `${entry.id}: one correct answer is not learned`);
  }
  for (const entry of learned) {
    const first = await answerCorrect(client, entry, 'en-zh');
    assert.equal(first.progress.learned, false, `${entry.id}: first correct answer is Learning`);
    const second = await answerCorrect(client, entry, 'en-zh');
    assert.equal(second.progress.learned, true, `${entry.id}: second consecutive correct is Learned`);
  }

  const newIds = ids.slice(learningCount + learnedCount);
  return {
    client,
    ids,
    newIds,
    learningIds: learning.map((entry) => entry.id),
    learnedIds: learned.map((entry) => entry.id),
  };
}

/** Roots-library entries (104) with staged New / Learning / Learned tiers. */
async function setupLibraryTiers(prefix, newCount, learningCount) {
  const { client, userId } = await registerUser(prefix);
  const vocab = await loadVocab();
  const ids = vocab.roots.entries.map((entry) => entry.id);
  assert.equal(ids.length, 104, 'roots library fixture size');
  assert.ok(newCount >= 4 && newCount + learningCount < ids.length, 'staging must leave Learned rows');

  const newIds = ids.slice(0, newCount);
  const learningIds = ids.slice(newCount, newCount + learningCount);
  const learnedIds = ids.slice(newCount + learningCount);
  const specs = [
    // A progress row that has never been seen is still New.
    { id: newIds[0], kind: NEW },
    { id: newIds[1], kind: NEW },
    ...learningIds.map((id) => ({ id, kind: LEARNING })),
    ...learnedIds.map((id) => ({ id, kind: LEARNED })),
  ];
  stageProgress(userId, specs);
  return { client, ids, newIds, learningIds, learnedIds };
}

const sorted = (values) => [...values].sort();

test('[COUNT-08] group All orders New → Learning → Learned and shuffle only reorders within tiers', async () => {
  const { client, ids, newIds, learningIds, learnedIds } = await setupGroupTiers('prio-all', 6, 5);
  assert.deepEqual([newIds.length, learningIds.length, learnedIds.length], [8, 6, 5]);
  const expected = [...newIds, ...learningIds, ...learnedIds];
  assert.equal(expected.length, ids.length);

  const all = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 'all', shuffle: false,
  });
  assert.equal(all.plannedCount, 19);
  assert.deepEqual(all.entryIds, expected, 'All = every entry, tiered New → Learning → Learned, source order inside tiers');
  assert.notDeepEqual(all.entryIds, ids, 'tiered order differs from plain source order');

  const allNull = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: null, shuffle: false,
  });
  assert.deepEqual(allNull.entryIds, expected, 'plannedCount null behaves like All');

  const shuffled = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 'all', shuffle: true,
  });
  assert.equal(shuffled.plannedCount, 19);
  assert.deepEqual(sorted(shuffled.entryIds), sorted(expected), 'shuffle keeps every entry');
  assert.deepEqual(sorted(shuffled.entryIds.slice(0, 8)), sorted(newIds), 'New tier stays first');
  assert.deepEqual(sorted(shuffled.entryIds.slice(8, 14)), sorted(learningIds), 'Learning tier stays second');
  assert.deepEqual(sorted(shuffled.entryIds.slice(14)), sorted(learnedIds), 'Learned tier stays last');
  assert.notDeepEqual(shuffled.entryIds, expected, 'shuffle randomizes the order inside tiers');
});

test('[COUNT-08] group 10/20 fill New then Learning then Learned; shuffle preserves tier priority', async () => {
  const { client, newIds, learningIds, learnedIds } = await setupGroupTiers('prio-group', 6, 5);
  assert.deepEqual([newIds.length, learningIds.length, learnedIds.length], [8, 6, 5]);

  // 10 = all 8 New + 2 of the 6 Learning; no Learned while Learning is left.
  const g10 = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 10, shuffle: false,
  });
  assert.equal(g10.plannedCount, 10);
  assert.equal(g10.entryIds.length, 10);
  assert.equal(new Set(g10.entryIds).size, 10, 'no duplicate entries');
  assert.deepEqual(g10.entryIds.slice(0, 8), newIds, 'all New entries come first in source order');
  const pickedLearning = g10.entryIds.slice(8);
  assert.equal(pickedLearning.length, 2);
  assert.ok(pickedLearning.every((id) => learningIds.includes(id)), 'remaining slots come from Learning');
  assert.deepEqual(pickedLearning, learningIds.filter((id) => pickedLearning.includes(id)), 'source order inside the tier');
  assert.ok(!g10.entryIds.some((id) => learnedIds.includes(id)), 'Learned is never picked while Learning is available');

  const g10Shuffled = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 10, shuffle: true,
  });
  assert.equal(g10Shuffled.entryIds.length, 10);
  assert.deepEqual(sorted(g10Shuffled.entryIds.slice(0, 8)), sorted(newIds), 'shuffle keeps the New tier first');
  assert.ok(
    g10Shuffled.entryIds.slice(8).every((id) => learningIds.includes(id)),
    'shuffle keeps the Learning fill slots last',
  );

  // 20 requested on a 19-entry group resolves to every entry, still tiered.
  const g20 = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 20, shuffle: false,
  });
  assert.equal(g20.plannedCount, 19);
  assert.deepEqual(g20.entryIds, [...newIds, ...learningIds, ...learnedIds]);

  // Three-tier fill-up: 3 New + 4 Learning + 12 Learned.
  const fill = await setupGroupTiers('prio-fill', 4, 12);
  assert.deepEqual([fill.newIds.length, fill.learningIds.length, fill.learnedIds.length], [3, 4, 12]);

  const fill10 = await startSession(fill.client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 10, shuffle: false,
  });
  assert.equal(fill10.entryIds.length, 10);
  assert.deepEqual(fill10.entryIds.slice(0, 3), fill.newIds, 'New fills first');
  assert.deepEqual(fill10.entryIds.slice(3, 7), fill.learningIds, 'Learning fills second');
  const pickedLearned = fill10.entryIds.slice(7);
  assert.equal(pickedLearned.length, 3);
  assert.ok(pickedLearned.every((id) => fill.learnedIds.includes(id)), 'Learned fills the remaining slots');
  assert.deepEqual(pickedLearned, fill.learnedIds.filter((id) => pickedLearned.includes(id)), 'source order inside Learned');

  const fill10Shuffled = await startSession(fill.client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 10, shuffle: true,
  });
  assert.deepEqual(sorted(fill10Shuffled.entryIds.slice(0, 3)), sorted(fill.newIds));
  assert.deepEqual(sorted(fill10Shuffled.entryIds.slice(3, 7)), sorted(fill.learningIds));
  assert.ok(fill10Shuffled.entryIds.slice(7).every((id) => fill.learnedIds.includes(id)));
});

test('[COUNT-08] library 10/20 fill New → Learning → Learned; shuffle never changes the selection at a tier boundary', async () => {
  // 8 New (2 stored as zero-seen rows) + 12 Learning + 84 Learned.
  const a = await setupLibraryTiers('prio-lib', 8, 12);
  assert.deepEqual([a.newIds.length, a.learningIds.length, a.learnedIds.length], [8, 12, 84]);

  const lib10 = await startSession(a.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 10, shuffle: false,
  });
  assert.equal(lib10.plannedCount, 10);
  assert.equal(lib10.entryIds.length, 10);
  assert.deepEqual(lib10.entryIds.slice(0, 8), a.newIds, 'all New entries first (including zero-seen rows)');
  const pickedLearning = lib10.entryIds.slice(8);
  assert.equal(pickedLearning.length, 2);
  assert.ok(pickedLearning.every((id) => a.learningIds.includes(id)));
  assert.deepEqual(pickedLearning, a.learningIds.filter((id) => pickedLearning.includes(id)));
  assert.ok(!lib10.entryIds.some((id) => a.learnedIds.includes(id)));

  const lib10Shuffled = await startSession(a.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 10, shuffle: true,
  });
  assert.deepEqual(sorted(lib10Shuffled.entryIds.slice(0, 8)), sorted(a.newIds));
  assert.ok(lib10Shuffled.entryIds.slice(8).every((id) => a.learningIds.includes(id)));

  // 20 = exactly 8 New + 12 Learning: deterministic selection, shuffle only
  // reorders within each tier.
  const expected20 = [...a.newIds, ...a.learningIds];
  assert.deepEqual(expected20, a.ids.slice(0, 20));
  const lib20 = await startSession(a.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 20, shuffle: false,
  });
  assert.equal(lib20.plannedCount, 20);
  assert.deepEqual(lib20.entryIds, expected20, 'shuffle=false: New then Learning in source order');
  const lib20Shuffled = await startSession(a.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 20, shuffle: true,
  });
  assert.deepEqual(sorted(lib20Shuffled.entryIds), sorted(expected20), 'shuffle=true selects the same 20 entries');
  assert.deepEqual(sorted(lib20Shuffled.entryIds.slice(0, 8)), sorted(a.newIds), 'New tier stays first');
  assert.deepEqual(sorted(lib20Shuffled.entryIds.slice(8)), sorted(a.learningIds), 'Learning tier stays second');
  assert.notDeepEqual(lib20Shuffled.entryIds, expected20, 'shuffle randomizes within tiers');

  // R18: 30 = 8 New + 12 Learning + 10 of 84 Learned; 50 = 8 New + 12 Learning
  // + 30 of 84 Learned. Partial-tier picks are random, but always stay in the
  // next tier in source order when shuffle=false, and shuffle never crosses a
  // tier boundary.
  const lib30 = await startSession(a.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 30, shuffle: false,
  });
  assert.equal(lib30.plannedCount, 30);
  assert.equal(lib30.entryIds.length, 30);
  assert.deepEqual(lib30.entryIds.slice(0, 20), expected20, '30: New + Learning exactly as for 20');
  const lib30Learned = lib30.entryIds.slice(20);
  assert.equal(lib30Learned.length, 10);
  assert.ok(lib30Learned.every((id) => a.learnedIds.includes(id)), '30: Learned fills the last 10');
  assert.deepEqual(lib30Learned, a.learnedIds.filter((id) => lib30Learned.includes(id)), '30: source order inside Learned');

  const lib30Shuffled = await startSession(a.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 30, shuffle: true,
  });
  assert.equal(lib30Shuffled.entryIds.length, 30);
  assert.deepEqual(sorted(lib30Shuffled.entryIds.slice(0, 8)), sorted(a.newIds), '30 shuffle: New tier first');
  assert.deepEqual(sorted(lib30Shuffled.entryIds.slice(8, 20)), sorted(a.learningIds), '30 shuffle: Learning second');
  assert.ok(lib30Shuffled.entryIds.slice(20).every((id) => a.learnedIds.includes(id)), '30 shuffle: Learned last');
  assert.notDeepEqual(lib30Shuffled.entryIds.slice(8, 20), a.learningIds, '30 shuffle randomizes the Learning tier');

  const lib50 = await startSession(a.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 50, shuffle: false,
  });
  assert.equal(lib50.plannedCount, 50);
  assert.equal(lib50.entryIds.length, 50);
  assert.deepEqual(lib50.entryIds.slice(0, 20), expected20, '50: New + Learning come first');
  const lib50Learned = lib50.entryIds.slice(20);
  assert.equal(lib50Learned.length, 30);
  assert.ok(lib50Learned.every((id) => a.learnedIds.includes(id)), '50: Learned fills the last 30');
  assert.deepEqual(lib50Learned, a.learnedIds.filter((id) => lib50Learned.includes(id)), '50: source order inside Learned');
  assert.equal(new Set(lib50.entryIds).size, 50, '50: no duplicate entries');

  const lib50Shuffled = await startSession(a.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 50, shuffle: true,
  });
  assert.equal(lib50Shuffled.entryIds.length, 50);
  assert.deepEqual(sorted(lib50Shuffled.entryIds.slice(0, 8)), sorted(a.newIds), '50 shuffle: New tier first');
  assert.deepEqual(sorted(lib50Shuffled.entryIds.slice(8, 20)), sorted(a.learningIds), '50 shuffle: Learning second');
  assert.ok(lib50Shuffled.entryIds.slice(20).every((id) => a.learnedIds.includes(id)), '50 shuffle: Learned last');
  assert.notDeepEqual(lib50Shuffled.entryIds, lib50.entryIds, '50 shuffle randomizes within tiers');

  // Three-tier fill-up: 4 New + 6 Learning + 94 Learned.
  const b = await setupLibraryTiers('prio-lib3', 4, 6);
  assert.deepEqual([b.newIds.length, b.learningIds.length, b.learnedIds.length], [4, 6, 94]);

  const lib10Fill = await startSession(b.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 10, shuffle: false,
  });
  assert.deepEqual(lib10Fill.entryIds, b.ids.slice(0, 10), '4 New + 6 Learning exactly, no Learned needed');

  const lib20Fill = await startSession(b.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 20, shuffle: false,
  });
  assert.equal(lib20Fill.entryIds.length, 20);
  assert.deepEqual(lib20Fill.entryIds.slice(0, 4), b.newIds, 'New first');
  assert.deepEqual(lib20Fill.entryIds.slice(4, 10), b.learningIds, 'Learning second');
  const pickedLearned = lib20Fill.entryIds.slice(10);
  assert.equal(pickedLearned.length, 10);
  assert.ok(pickedLearned.every((id) => b.learnedIds.includes(id)), 'Learned fills the remaining 10');
  assert.deepEqual(pickedLearned, b.learnedIds.filter((id) => pickedLearned.includes(id)), 'source order inside Learned');

  const lib20FillShuffled = await startSession(b.client, {
    scopeType: 'library', libraryId: 'roots', mode: 'en-zh', plannedCount: 20, shuffle: true,
  });
  assert.deepEqual(sorted(lib20FillShuffled.entryIds.slice(0, 4)), sorted(b.newIds));
  assert.deepEqual(sorted(lib20FillShuffled.entryIds.slice(4, 10)), sorted(b.learningIds));
  assert.ok(lib20FillShuffled.entryIds.slice(10).every((id) => b.learnedIds.includes(id)));
});

test('[COUNT-09] group 30 uses the numeric request and fills New → Learning → Learned across the tier boundary (R18)', async () => {
  // 12 New (no progress rows) + 18 Learning + 28 Learned in unit-01 (58 entries).
  // 30 is exactly New + Learning, so the selected set is deterministic even
  // though the partial-tier pick logic is random: shuffle may only reorder.
  const { client, userId } = await registerUser('prio-group30');
  const groupEntries = await entriesByGroup('units', 'unit-01');
  const ids = groupEntries.map((entry) => entry.id);
  assert.equal(ids.length, 58, 'unit-01 fixture size');
  const newIds = ids.slice(0, 12);
  const learningIds = ids.slice(12, 30);
  const learnedIds = ids.slice(30);
  assert.deepEqual([newIds.length, learningIds.length, learnedIds.length], [12, 18, 28]);
  stageProgress(userId, [
    ...learningIds.map((id) => ({ id, kind: LEARNING })),
    ...learnedIds.map((id) => ({ id, kind: LEARNED })),
  ]);

  const g30 = await startSession(client, {
    scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 30, shuffle: false,
  });
  assert.equal(g30.plannedCount, 30, 'requested count is 30, not the old 10/20 fallback');
  assert.equal(g30.entryIds.length, 30);
  assert.deepEqual(g30.entryIds, [...newIds, ...learningIds], '30 = all New + all Learning in source order, no Learned');
  assert.ok(!g30.entryIds.some((id) => learnedIds.includes(id)), 'Learned is not needed at this boundary');

  const g30Shuffled = await startSession(client, {
    scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 30, shuffle: true,
  });
  assert.equal(g30Shuffled.entryIds.length, 30);
  assert.deepEqual(sorted(g30Shuffled.entryIds), sorted(g30.entryIds), 'shuffle selects the same 30 at the boundary');
  assert.deepEqual(sorted(g30Shuffled.entryIds.slice(0, 12)), sorted(newIds), 'shuffle keeps New first');
  assert.deepEqual(sorted(g30Shuffled.entryIds.slice(12, 30)), sorted(learningIds), 'shuffle keeps Learning second');
  assert.notDeepEqual(g30Shuffled.entryIds, g30.entryIds, 'shuffle randomizes order inside each tier');

  // A second 30 request still starts from New first: the answer state was not
  // changed by simply starting sessions.
  const g30Again = await startSession(client, {
    scopeType: 'group', libraryId: 'units', groupId: 'unit-01', mode: 'en-zh', plannedCount: 30, shuffle: false,
  });
  assert.deepEqual(g30Again.entryIds, g30.entryIds, 'repeated 30 requests keep the tiered selection');
});

test('[COUNT-08] mistakes re-tests keep all active mistakes newest-first, never tiered (R26 membership/removal unchanged by ordering)', async () => {
  const { client } = await registerUser('prio-mist');
  const groupEntries = await entriesByGroup('units', 'unit-01');
  const [a, b, c, d] = groupEntries.slice(0, 4);
  assert.ok(a && b && c && d, 'unit-01 fixture entries');

  // A: wrong once -> active mistake, Learning.
  await answerWrong(client, a, 'en-zh');
  await sleep(20);

  // B: learned (two correct), then wrong -> learned cleared, mistake (re)activated. (newest)
  const bFirst = await answerCorrect(client, b, 'zh-en');
  const bSecond = await answerCorrect(client, b, 'zh-en');
  assert.equal(bFirst.progress.learned, false);
  assert.equal(bSecond.progress.learned, true);
  await sleep(20);
  await answerWrong(client, b, 'zh-en');
  await sleep(20);

  // C: wrong once -> active mistake (newest of all).
  await answerWrong(client, c, 'en-zh');
  await sleep(20);

  // D: learned and never wrong -> not a mistake, never in a re-test.
  await answerCorrect(client, d, 'spelling');
  const dSecond = await answerCorrect(client, d, 'spelling');
  assert.equal(dSecond.progress.learned, true);

  const expected = [c.id, b.id, a.id];
  const list = await getMistakes(client);
  assert.deepEqual(list.map((mistake) => mistake.entryId), expected, 'GET /api/mistakes is newest-first');
  assert.ok(!list.some((mistake) => mistake.entryId === d.id), 'learned entry without a mistake is excluded');

  const session = await startSession(client, {
    scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all', shuffle: false,
  });
  assert.equal(session.scopeType, 'mistakes');
  assert.equal(session.plannedCount, 3);
  assert.deepEqual(session.entryIds, expected, 'mistakes re-test keeps newest-first order (not tier order)');
  assert.deepEqual(session.entryIds, list.map((mistake) => mistake.entryId));

  const shuffled = await startSession(client, {
    scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all', shuffle: true,
  });
  assert.deepEqual(sorted(shuffled.entryIds), sorted(expected), 'shuffle keeps the same active-mistake pool');
  assert.equal(shuffled.plannedCount, 3);
});
