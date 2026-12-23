// Global ranking API verification (t46 QA, requirement R24):
//   RANK-01  GET /api/ranking: authentication, per-account learned/learning
//            counts, learned DESC then learning DESC order, competition ranks
//            for ties, top 10, currentUser inside and outside the top 10,
//            totalUsers across every account (guest + zero-progress included),
//            and no credentials/private-account fields.
//
// The expected ranking is recomputed from MySQL (users LEFT JOIN aggregated
// user_entry_progress) so the assertions stay valid regardless of accounts
// created by the other API test files in the same run. Runs against the real
// backend + isolated ket_words_test only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DB_NAME,
  countRows,
  getProgress,
  lit,
  loginClient,
  newClient,
  registerUser,
  sortedKeys,
  walkKeys,
} from './helpers.mjs';
import { allEntries } from '../lib/fixtures.mjs';
import { execSql, queryJson } from '../lib/mysql.mjs';

const CATALOGUE = (await allEntries()).map((entry) => entry.id);
const RANKING_ROW_KEYS = ['isCurrentUser', 'learned', 'learning', 'rank', 'username'];
const RANKING_RESPONSE_KEYS = ['currentUser', 'entries', 'topLimit', 'totalUsers'];

/** Stage `learned` learned rows and `learning` seen-not-learned rows for a user. */
function stageCounts(userId, learned, learning) {
  assert.ok(learned + learning <= CATALOGUE.length, 'staged counts fit the catalogue');
  const HEAD =
    'INSERT INTO `user_entry_progress` ' +
    '(`user_id`, `entry_id`, `learned`, `correct_streak`, `seen_count`, ' +
    '`correct_count`, `wrong_count`, `last_answered_at`, `learned_at`) VALUES ';
  const specs = [
    ...CATALOGUE.slice(0, learned).map((id) => ({ id, kind: 'learned' })),
    ...CATALOGUE.slice(learned, learned + learning).map((id) => ({ id, kind: 'learning' })),
  ];
  const tuple = ({ id, kind }) =>
    kind === 'learned'
      ? `(${lit(userId)}, ${lit(id)}, 1, 2, 2, 2, 0, NOW(3), NOW(3))`
      : `(${lit(userId)}, ${lit(id)}, 0, 1, 1, 1, 0, NOW(3), NULL)`;
  for (let index = 0; index < specs.length; index += 400) {
    const chunk = specs.slice(index, index + 400);
    execSql(HEAD + chunk.map(tuple).join(',\n'), { database: DB_NAME });
  }
}

/** Stage a single never-seen progress row (still New, not Learning). */
function stageZeroSeen(userId, entryId) {
  execSql(
    `INSERT INTO user_entry_progress (user_id, entry_id, learned, correct_streak, seen_count, ` +
      `correct_count, wrong_count, last_answered_at, learned_at) ` +
      `VALUES (${lit(userId)}, ${lit(entryId)}, 0, 0, 0, 0, 0, NULL, NULL)`,
    { database: DB_NAME },
  );
}

const compareUsernames = (a, b) => {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  return left < right ? -1 : left > right ? 1 : 0;
};

/** Recompute the expected global ranking straight from MySQL. */
function expectedRanking() {
  const rows = queryJson(
    `SELECT JSON_OBJECT('id', u.id, 'username', u.username, ` +
      `'learned', COALESCE(g.learned, 0), 'learning', COALESCE(g.learning, 0)) AS x ` +
      `FROM users u LEFT JOIN (` +
      `SELECT user_id, ` +
      `SUM(CASE WHEN learned = 1 THEN 1 ELSE 0 END) AS learned, ` +
      `SUM(CASE WHEN learned = 0 AND seen_count > 0 THEN 1 ELSE 0 END) AS learning ` +
      `FROM user_entry_progress GROUP BY user_id` +
      `) g ON g.user_id = u.id`,
    { database: DB_NAME },
  ).map((row) => ({
    id: row.id,
    username: row.username,
    learned: Number(row.learned ?? 0),
    learning: Number(row.learning ?? 0),
  }));

  const sorted = rows.sort(
    (a, b) =>
      b.learned - a.learned ||
      b.learning - a.learning ||
      compareUsernames(a.username, b.username) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  let rank = 0;
  let previousLearned = null;
  let previousLearning = null;
  const ranked = sorted.map((row, index) => {
    if (row.learned !== previousLearned || row.learning !== previousLearning) {
      rank = index + 1;
      previousLearned = row.learned;
      previousLearning = row.learning;
    }
    return { ...row, rank };
  });
  return { ranked, total: ranked.length };
}

function expectedResponse(callerId) {
  const { ranked, total } = expectedRanking();
  const toEntry = (row) => ({
    rank: row.rank,
    username: row.username,
    learned: row.learned,
    learning: row.learning,
    isCurrentUser: row.id === callerId,
  });
  const current = ranked.find((row) => row.id === callerId);
  assert.ok(current, `caller ${callerId} must be a registered account`);
  return {
    entries: ranked.slice(0, 10).map(toEntry),
    currentUser: toEntry(current),
    totalUsers: total,
    topLimit: 10,
  };
}

function expectedRow(userId) {
  const { ranked } = expectedRanking();
  const row = ranked.find((candidate) => candidate.id === userId);
  assert.ok(row, `user ${userId} must be in the expected ranking`);
  return row;
}

function assertRankingShape(body) {
  assert.deepEqual(sortedKeys(body), RANKING_RESPONSE_KEYS, 'ranking response keys');
  assert.equal(body.topLimit, 10);
  assert.ok(Array.isArray(body.entries));
  assert.equal(body.entries.length, 10, 'entries holds the top 10');
  for (const row of [...body.entries, body.currentUser]) {
    assert.deepEqual(sortedKeys(row), RANKING_ROW_KEYS, 'ranking row keys');
    assert.equal(typeof row.rank, 'number');
    assert.equal(typeof row.learned, 'number');
    assert.equal(typeof row.learning, 'number');
    assert.equal(typeof row.username, 'string');
    assert.equal(typeof row.isCurrentUser, 'boolean');
  }
}

test('[RANK-01] GET /api/ranking requires authentication', async () => {
  const anon = newClient('rank-anon');
  const missing = await anon.get('/api/ranking');
  assert.equal(missing.status, 401, `anonymous GET /api/ranking: ${missing.status} ${missing.text}`);
  assert.equal(missing.body?.error?.code, 'UNAUTHENTICATED');
  assert.equal(missing.body?.entries, undefined, 'no ranking data leaks to anonymous callers');
  assert.equal(missing.body?.currentUser, undefined);
  assert.equal(missing.body?.totalUsers, undefined);

  // A syntactically invalid / unknown cookie is rejected too.
  const forged = newClient('rank-forged');
  const badCookie = await forged.request('GET', '/api/ranking', {
    headers: { Cookie: 'ket_session=not.a.valid.jwt' },
  });
  assert.equal(badCookie.status, 401, `invalid cookie: ${badCookie.status} ${badCookie.text}`);
  assert.equal(badCookie.body?.error?.code, 'UNAUTHENTICATED');

  // A real session stops working after logout.
  const user = await registerUser('rankauth');
  assert.equal((await user.client.get('/api/ranking')).status, 200);
  const logout = await user.client.post('/api/auth/logout', {});
  assert.equal(logout.status, 200, logout.text);
  const afterLogout = await user.client.get('/api/ranking');
  assert.equal(afterLogout.status, 401, `logged-out session: ${afterLogout.status} ${afterLogout.text}`);
  assert.equal(afterLogout.body?.error?.code, 'UNAUTHENTICATED');
});

test('[RANK-01] counts match progress; order, competition ties, top 10, currentUser, totalUsers and privacy', async () => {
  // 13 accounts with high staged totals so the top-10 cutoff, ties and an
  // outside-top-10 caller are all exercised (counts are relative to the other
  // accounts in the DB; every expectation is recomputed from MySQL).
  const specs = [
    { learned: 260, learning: 4 },
    { learned: 250, learning: 3 },
    { learned: 240, learning: 3 },
    { learned: 230, learning: 5 },
    { learned: 230, learning: 5 }, // tie with the previous account
    { learned: 230, learning: 1 },
    { learned: 220, learning: 2 },
    { learned: 220, learning: 2 }, // tie
    { learned: 210, learning: 6 },
    { learned: 210, learning: 0 },
    { learned: 200, learning: 3 },
    { learned: 200, learning: 3 }, // tie, outside the top 10
    { learned: 190, learning: 1 }, // outside the top 10
  ];
  const accounts = [];
  for (const spec of specs) {
    const user = await registerUser('rank');
    stageCounts(user.userId, spec.learned, spec.learning);
    accounts.push({ ...user, ...spec });
  }
  const [a, b, c, d, e, f, g, h, i, j, k, l, m] = accounts;

  const dbBefore = {
    users: countRows('users'),
    progress: countRows('user_entry_progress'),
    sessions: countRows('test_sessions'),
    answers: countRows('test_session_answers'),
  };
  const { ranked: allRows, total } = expectedRanking();
  assert.ok(total > 10, `enough accounts to exercise the top-10 cutoff (totalUsers=${total})`);
  assert.equal(total, dbBefore.users, 'totalUsers counts every registered account');
  assert.ok(
    allRows.some((row) => row.username === 'guest'),
    'the shared guest account is part of the ranking population',
  );

  // Ties share a competition rank; the next distinct count skips a rank.
  const rankOf = (user) => expectedRow(user.userId).rank;
  assert.equal(rankOf(d), rankOf(e), 'identical (learned, learning) share a rank');
  assert.equal(rankOf(f), rankOf(d) + 2, 'two tied accounts skip the next rank (1, 2, 2, 4)');
  assert.equal(rankOf(g), rankOf(h), 'second tie group shares its rank');
  assert.equal(rankOf(k), rankOf(l), 'tie outside the top 10 shares its rank');
  assert.equal(rankOf(m), rankOf(k) + 2, 'tie outside the top 10 skips the next rank');
  assert.ok(rankOf(m) > 10, `the chosen caller must be outside the top 10 (rank ${rankOf(m)})`);

  // Call as every staged account: each response must equal the expected
  // ranking for that caller (top 10, currentUser, totalUsers, flags).
  for (const account of accounts) {
    const res = await account.client.get('/api/ranking');
    assert.equal(res.status, 200, `${account.username}: ${res.status} ${res.text}`);
    assertRankingShape(res.body);
    assert.deepEqual(
      res.body,
      expectedResponse(account.userId),
      `${account.username}: ranking response must match the DB-derived expectation`,
    );
    assert.equal(res.body.totalUsers, dbBefore.users);
    assert.equal(res.body.currentUser.username, account.username);
    assert.equal(res.body.currentUser.learned, account.learned);
    assert.equal(res.body.currentUser.learning, account.learning);
    const currentInEntries = res.body.entries.filter((row) => row.isCurrentUser);
    if (res.body.entries.some((row) => row.username === account.username)) {
      assert.equal(currentInEntries.length, 1, 'caller inside top 10 is flagged once');
      assert.equal(currentInEntries[0].username, account.username);
    } else {
      assert.equal(currentInEntries.length, 0, 'caller outside top 10 is not in entries');
    }
  }

  // Explicit API-level tie assertions inside the top 10 (D/E) and at its edge.
  const dRes = await d.client.get('/api/ranking');
  const dRow = dRes.body.entries.find((row) => row.username === d.username);
  const eRow = dRes.body.entries.find((row) => row.username === e.username);
  const fRow = dRes.body.entries.find((row) => row.username === f.username);
  assert.ok(dRow && eRow && fRow, 'D, E and F are in the top 10');
  assert.equal(dRow.rank, eRow.rank, 'D and E share a rank in the API response');
  assert.equal(fRow.rank, dRow.rank + 2, 'F takes the rank after the D/E tie');
  assert.equal(dRow.isCurrentUser, true);
  assert.equal(eRow.isCurrentUser, false);
  assert.equal(dRow.learned, 230);
  assert.equal(dRow.learning, 5);
  assert.equal(fRow.learned, 230);
  assert.equal(fRow.learning, 1);

  // Ordering: learned DESC then learning DESC, display ties by username.
  for (const account of [a, d, m]) {
    const res = await account.client.get('/api/ranking');
    const entries = res.body.entries;
    for (let index = 0; index < entries.length - 1; index += 1) {
      const left = entries[index];
      const right = entries[index + 1];
      assert.ok(
        left.learned > right.learned ||
          (left.learned === right.learned && left.learning >= right.learning),
        `order must be learned DESC then learning DESC at row ${index}`,
      );
      if (left.learned === right.learned && left.learning === right.learning) {
        assert.ok(
          compareUsernames(left.username, right.username) <= 0,
          'equal-count rows are ordered by username (case-insensitive)',
        );
      }
    }
  }

  // Outside the top 10: M's entries are the global top 10 (all other users),
  // no row is flagged current, and currentUser carries M's own rank/counts.
  const mRes = await m.client.get('/api/ranking');
  assertRankingShape(mRes.body);
  assert.equal(mRes.body.entries.length, 10);
  assert.ok(!mRes.body.entries.some((row) => row.username === m.username), 'M is outside the top 10');
  assert.equal(mRes.body.entries.filter((row) => row.isCurrentUser).length, 0);
  assert.equal(mRes.body.currentUser.username, m.username);
  assert.equal(mRes.body.currentUser.rank, rankOf(m));
  assert.equal(mRes.body.currentUser.isCurrentUser, true);
  assert.equal(mRes.body.currentUser.learned, 190);
  assert.equal(mRes.body.currentUser.learning, 1);
  assert.ok(mRes.body.currentUser.rank > 10);
  assert.equal(mRes.body.totalUsers, dbBefore.users);

  // K and L are tied outside the top 10; both callers see the same shared rank.
  const kRes = await k.client.get('/api/ranking');
  const lRes = await l.client.get('/api/ranking');
  assert.equal(kRes.body.currentUser.rank, lRes.body.currentUser.rank);
  assert.ok(kRes.body.currentUser.rank > 10);
  assert.ok(lRes.body.currentUser.rank > 10);

  // The ranking counts equal GET /api/progress for the same account.
  const progress = await getProgress(m.client);
  assert.equal(mRes.body.currentUser.learned, progress.summary.learned, 'learned matches progress.summary.learned');
  assert.equal(mRes.body.currentUser.learning, progress.summary.learning, 'learning matches progress.summary.learning');
  assert.equal(progress.summary.learned, 190);
  assert.equal(progress.summary.learning, 1);
  const aProgress = await getProgress(a.client);
  assert.equal(aProgress.summary.learned, 260);
  assert.equal(aProgress.summary.learning, 4);

  // The shared guest account is a normal ranking participant: logging in as
  // guest returns guest's own currentUser row and the same total.
  const guestLogin = await loginClient('guest', '12345678', undefined, 'rank-guest');
  const guestRes = await guestLogin.client.get('/api/ranking');
  assert.equal(guestRes.status, 200, guestRes.text);
  assertRankingShape(guestRes.body);
  assert.deepEqual(guestRes.body, expectedResponse(guestLogin.user.id), 'guest sees the DB-derived ranking');
  assert.equal(guestRes.body.currentUser.username, 'guest');
  assert.equal(guestRes.body.totalUsers, dbBefore.users);
  assert.equal(guestRes.body.currentUser.isCurrentUser, true);

  // Privacy: no credentials or private account data anywhere in the response payload.
  for (const account of [a, m, guestLogin]) {
    const res = await account.client.get('/api/ranking');
    for (const { key } of walkKeys(res.body)) {
      assert.doesNotMatch(key, /email|password|hash/i, `ranking must not expose a private field named ${key}`);
    }
    const text = JSON.stringify(res.body);
    assert.ok(!text.includes('@'), 'ranking JSON must not contain a contact identifier');
    assert.ok(!text.includes('QaPassw0rd'), 'ranking JSON must not contain a password');
    for (const row of [...res.body.entries, res.body.currentUser]) {
      assert.deepEqual(sortedKeys(row), RANKING_ROW_KEYS);
    }
  }

  // Read-only: ranking GETs changed no account/progress/session rows.
  assert.deepEqual(
    {
      users: countRows('users'),
      progress: countRows('user_entry_progress'),
      sessions: countRows('test_sessions'),
      answers: countRows('test_session_answers'),
    },
    dbBefore,
    'GET /api/ranking is read-only',
  );
});

test('[RANK-01] zero-progress accounts are ranked with 0 learned / 0 learning', async () => {
  const fresh = await registerUser('rankzero');
  const before = expectedResponse(fresh.userId);
  assert.equal(before.currentUser.learned, 0);
  assert.equal(before.currentUser.learning, 0);

  // No progress rows at all.
  const res = await fresh.client.get('/api/ranking');
  assert.equal(res.status, 200, res.text);
  assertRankingShape(res.body);
  assert.deepEqual(res.body, before, 'a brand-new account has learned 0 / learning 0');
  assert.equal(res.body.currentUser.rank, expectedRow(fresh.userId).rank);
  assert.equal(res.body.totalUsers, countRows('users'), 'totalUsers includes zero-progress accounts');

  // A progress row that has never been seen is still New, not Learning.
  stageZeroSeen(fresh.userId, CATALOGUE[0]);
  const progress = await getProgress(fresh.client);
  assert.equal(progress.summary.learned, 0);
  assert.equal(progress.summary.learning, 0);
  // `new` in the progress summary is totalEntries - (learned + learning); an
  // unseen row is not "practised", so it does not reduce that count.
  assert.equal(progress.summary.new, 2843, 'the zero-seen row is still New (not Learning)');
  const after = await fresh.client.get('/api/ranking');
  assert.equal(after.status, 200, after.text);
  assertRankingShape(after.body);
  assert.deepEqual(after.body, expectedResponse(fresh.userId), 'a zero-seen row does not count as Learning');
  assert.equal(after.body.currentUser.learned, 0);
  assert.equal(after.body.currentUser.learning, 0);
});
