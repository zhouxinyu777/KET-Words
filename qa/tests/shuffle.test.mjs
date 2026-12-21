// Shuffle option verification (v3 feature): ordering only, never the selected set.
import test from 'node:test';
import assert from 'node:assert/strict';
import { allEntries, loadVocab } from '../lib/fixtures.mjs';
import { answerWrong, registerUser, startSession } from './helpers.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('[SHUFFLE-01] shuffle randomizes saved order without changing the selected entries', async () => {
  const { client } = await registerUser('shuffle01');
  const vocab = await loadVocab();
  const prefixes = vocab.roots.entries.filter((entry) => entry.groupId === 'prefixes').map((entry) => entry.id);
  assert.equal(prefixes.length, 19);

  // Default (omitted) and explicit false: All is deterministic source order.
  const defaultOrder = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 'all',
  });
  assert.deepEqual(defaultOrder.entryIds, prefixes, 'omitted shuffle keeps source order');
  const ordered = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 'all', shuffle: false,
  });
  assert.deepEqual(ordered.entryIds, prefixes, 'shuffle=false keeps source order');

  // shuffle=true: same selected set, randomized order.
  const shuffled = await startSession(client, {
    scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 'all', shuffle: true,
  });
  assert.equal(shuffled.plannedCount, prefixes.length);
  assert.deepEqual([...shuffled.entryIds].sort(), [...prefixes].sort(), 'shuffle keeps the same entries');
  assert.notDeepEqual(shuffled.entryIds, prefixes, 'shuffle=true must change a 19-entry order');

  // A 10/20 selection without shuffle is in source order, not selection order.
  const sourceOrder = vocab.units.entries.map((entry) => entry.id);
  const selection = await startSession(client, {
    scopeType: 'library', libraryId: 'units', mode: 'mixed', plannedCount: 20, shuffle: false,
  });
  const positions = selection.entryIds.map((id) => sourceOrder.indexOf(id));
  assert.equal(selection.entryIds.length, 20);
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'shuffle=false orders a library selection by source order');

  // Mistakes re-test: newest-first without shuffle, randomized with shuffle; same set either way.
  const entries = await allEntries();
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  await answerWrong(client, byId.get('units:unit-01:abroad'), 'en-zh');
  await sleep(15);
  await answerWrong(client, byId.get('units:unit-01:able'), 'zh-en');
  const mistakesOrdered = await startSession(client, {
    scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all', shuffle: false,
  });
  assert.deepEqual(
    mistakesOrdered.entryIds,
    ['units:unit-01:able', 'units:unit-01:abroad'],
    'shuffle=false keeps newest-first mistake order',
  );
  const mistakesShuffled = await startSession(client, {
    scopeType: 'mistakes', mode: 'en-zh', plannedCount: 'all', shuffle: true,
  });
  assert.deepEqual([...mistakesShuffled.entryIds].sort(), ['units:unit-01:able', 'units:unit-01:abroad']);

  // Strict boolean validation.
  for (const bad of ['true', 1, null, {}]) {
    const res = await client.post('/api/sessions', {
      scopeType: 'group', libraryId: 'roots', groupId: 'prefixes', mode: 'en-zh', plannedCount: 'all', shuffle: bad,
    });
    assert.equal(res.status, 400, `shuffle=${JSON.stringify(bad)} must be rejected`);
    assert.equal(res.body?.error?.code, 'VALIDATION_ERROR');
    assert.ok(
      res.body?.error?.details?.some((issue) => issue.field === 'shuffle'),
      'validation details name shuffle',
    );
  }
});