// Audio auto-play setting persistence + isolation (plan: AUDIO-02 API side, AUDIO-05 API side).
// Browser behavior of the switch/auto-play is verified in t8; here we prove the server-side
// per-user flag that the switch persists to.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  registerUser, loginClient, toggleSetting, userRow, snapshotUserState, getProgress, ENTRIES, answerCorrect,
} from './helpers.mjs';

test('[AUDIO-02] toggling autoPlayAudio persists immediately to MySQL and is restored on fresh logins/reads', async () => {
  const u = await registerUser('audio02');
  // Default off.
  assert.equal((await u.client.get('/api/auth/me')).body.user.autoPlayAudio, false);
  assert.equal(Number(userRow(u.userId).auto_play_audio), 0);

  // Toggle ON: PATCH response, /me, DB and fresh login all agree.
  let res = await toggleSetting(u.client, true);
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.user.autoPlayAudio, true);
  assert.equal((await u.client.get('/api/auth/me')).body.user.autoPlayAudio, true);
  assert.equal(Number(userRow(u.userId).auto_play_audio), 1);
  const fresh = await loginClient(u.username, u.password);
  assert.equal(fresh.user.autoPlayAudio, true, 'fresh login restores the persisted setting');
  assert.equal((await fresh.client.get('/api/auth/me')).body.user.autoPlayAudio, true);

  // Reload equivalent: a new client with the same cookie sees true.
  const secondRead = await fresh.client.get('/api/auth/me');
  assert.equal(secondRead.body.user.autoPlayAudio, true);

  // Toggle OFF: persists too.
  res = await toggleSetting(u.client, false);
  assert.equal(res.status, 200);
  assert.equal(res.body.user.autoPlayAudio, false);
  assert.equal(Number(userRow(u.userId).auto_play_audio), 0);
  assert.equal((await loginClient(u.username, u.password)).user.autoPlayAudio, false);

  // Invalid toggles never change the persisted value.
  await toggleSetting(u.client, true);
  for (const body of [{ autoPlayAudio: 'true' }, { autoPlayAudio: 1 }, { autoPlayAudio: null }, {}, { autoPlayAudio: true, extra: 1 }]) {
    const r = await u.client.patch('/api/auth/settings', body);
    assert.equal(r.status, 400, `${JSON.stringify(body)}: ${r.status} ${r.text}`);
    assert.equal(r.body?.error?.code, 'VALIDATION_ERROR');
  }
  assert.equal(Number(userRow(u.userId).auto_play_audio), 1, 'invalid toggles leave the DB value unchanged');
  assert.equal((await u.client.get('/api/auth/me')).body.user.autoPlayAudio, true);

  // The setting survives normal activity and cross-session reads; it is not part of progress.
  await answerCorrect(u.client, ENTRIES.abroad, 'en-zh');
  const progress = await getProgress(u.client);
  assert.deepEqual(progress.entries[ENTRIES.abroad.id].learned, false);
  assert.equal((await loginClient(u.username, u.password)).user.autoPlayAudio, true);

  // Logout does not reset the persisted setting.
  await u.client.post('/api/auth/logout');
  const afterLogout = await loginClient(u.username, u.password);
  assert.equal(afterLogout.user.autoPlayAudio, true);
  assert.equal(Number(userRow(u.userId).auto_play_audio), 1);
});

test('[AUDIO-05] autoPlayAudio is isolated per user: Alice ON does not affect Bob (and vice versa)', async () => {
  const alice = await registerUser('audA');
  const bob = await registerUser('audB');
  assert.equal((await bob.client.get('/api/auth/me')).body.user.autoPlayAudio, false);
  // Alice ON.
  assert.equal((await toggleSetting(alice.client, true)).status, 200);
  assert.equal(Number(userRow(alice.userId).auto_play_audio), 1);
  assert.equal(Number(userRow(bob.userId).auto_play_audio), 0);
  assert.equal((await bob.client.get('/api/auth/me')).body.user.autoPlayAudio, false, 'Bob default stays off');
  // Bob ON independently.
  assert.equal((await toggleSetting(bob.client, true)).status, 200);
  assert.equal((await bob.client.get('/api/auth/me')).body.user.autoPlayAudio, true);
  assert.equal((await alice.client.get('/api/auth/me')).body.user.autoPlayAudio, true);
  // Alice OFF does not change Bob.
  assert.equal((await toggleSetting(alice.client, false)).status, 200);
  assert.equal((await alice.client.get('/api/auth/me')).body.user.autoPlayAudio, false);
  assert.equal((await bob.client.get('/api/auth/me')).body.user.autoPlayAudio, true, 'Bob remains ON');
  assert.equal(Number(userRow(alice.userId).auto_play_audio), 0);
  assert.equal(Number(userRow(bob.userId).auto_play_audio), 1);
  // Bob's cookie/identity cannot flip Alice's flag.
  const before = snapshotUserState(alice.userId);
  await toggleSetting(bob.client, true);
  await bob.client.patch('/api/auth/settings', { autoPlayAudio: false, userId: alice.userId });
  assert.deepEqual(snapshotUserState(alice.userId), before);
  assert.equal(Number(userRow(alice.userId).auto_play_audio), 0);
  // Fresh logins restore each user's own value.
  assert.equal((await loginClient(alice.username, alice.password)).user.autoPlayAudio, false);
  assert.equal((await loginClient(bob.username, bob.password)).user.autoPlayAudio, true);
});