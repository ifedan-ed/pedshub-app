// Listen's clips on the phone (src/lib/listen/clipStore): named by the
// clip's key and type, downloaded once and used again, never kept half
// downloaded, kept under 200 MB with the oldest deleted first, the sign-in
// token renewed once on a 401, and every one deleted at sign-out. A fake
// file system stands in for expo-file-system.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { CLIP_CACHE_BYTES, createClipStore, extensionFor, refusedSignIn } = require('../src/lib/listen/clipStore.ts');

function fakeFs() {
  const files = new Map();
  const log = [];
  let clock = 0;
  let refuse = 0;
  let cut = false;
  return {
    files, log,
    refuse(n) { refuse = n; },
    cutNext() { cut = true; },
    put(name, size, modified) { files.set(name, { size, modified }); },
    fs: {
      ensureDir() {},
      exists: (name) => files.has(name),
      uri: (name) => `file:///cache/listen/${name}`,
      async download(url, name, headers) {
        log.push({ url, name, headers });
        if (refuse > 0) { refuse -= 1; throw new Error('Unable to download a file: response has status 401'); }
        if (cut) { cut = false; files.set(name, { size: 10, modified: (clock += 1) }); throw new Error('The network connection was lost.'); }
        files.set(name, { size: 1000, modified: (clock += 1) });
      },
      move(from, to) { files.set(to, files.get(from)); files.delete(from); },
      remove(name) { files.delete(name); },
      list: () => [...files.entries()].map(([name, f]) => ({ name, size: f.size, modified: f.modified })),
      removeAll() { files.clear(); },
    },
  };
}

function store(fake, extra = {}) {
  let renewed = 0;
  const s = createClipStore({
    fs: fake.fs,
    server: () => 'https://pedshub.com',
    headers: (url) => (url.startsWith('https://pedshub.com/api/v1/') ? { Authorization: `Bearer t${renewed}` } : {}),
    renew: async () => { renewed += 1; return true; },
    ...extra,
  });
  return { s, renewed: () => renewed };
}

describe('naming and reuse', () => {
  test('the file is the clip\'s key and its type\'s extension', () => {
    assert.equal(extensionFor('audio/mpeg'), 'mp3');
    assert.equal(extensionFor('audio/wav'), 'wav');
    assert.equal(extensionFor('audio/x-wav'), 'wav');
    assert.equal(extensionFor('audio/mp4'), 'm4a');
    assert.equal(extensionFor('audio/aac'), 'm4a');
    assert.equal(extensionFor('audio/flac'), 'flac');
    assert.equal(extensionFor('audio/ogg'), 'ogg');
    assert.equal(extensionFor('audio/mpeg; charset=binary'), 'mp3');
    assert.equal(extensionFor(null), 'mp3');
  });

  test('downloaded once from this server\'s API with the token, then used as it is', async () => {
    const fake = fakeFs();
    const { s } = store(fake);
    const key = 'a'.repeat(64);
    const uri = await s.clipFile(key, `/listen/audio/${key}`, 'audio/mpeg');
    assert.equal(uri, `file:///cache/listen/${key}.mp3`);
    assert.equal(fake.log.length, 1);
    assert.equal(fake.log[0].url, `https://pedshub.com/api/v1/listen/audio/${key}`);
    assert.deepEqual(fake.log[0].headers, { Authorization: 'Bearer t0' });
    assert.equal(await s.clipFile(key, `/listen/audio/${key}`, 'audio/mpeg'), uri);
    assert.equal(fake.log.length, 1, 'no second download');
  });

  test('two asks at once share one download', async () => {
    const fake = fakeFs();
    const { s } = store(fake);
    await Promise.all([s.clipFile('k1', '/listen/audio/k1', 'audio/wav'), s.clipFile('k1', '/listen/audio/k1', 'audio/wav')]);
    assert.equal(fake.log.length, 1);
  });

  test('a download cut off half-way is never taken for the clip', async () => {
    const fake = fakeFs();
    const { s } = store(fake);
    fake.cutNext();
    await assert.rejects(s.clipFile('k2', '/listen/audio/k2', 'audio/mpeg'));
    assert.equal(fake.files.has('k2.mp3'), false);
    assert.equal(fake.files.has('k2.mp3.part'), false);
    await s.clipFile('k2', '/listen/audio/k2', 'audio/mpeg');
    assert.equal(fake.files.get('k2.mp3').size, 1000);
  });

  test('a 401 renews the token once and downloads again; a second 401 is the error', async () => {
    const fake = fakeFs();
    const { s, renewed } = store(fake);
    fake.refuse(1);
    await s.clipFile('k3', '/listen/audio/k3', 'audio/mpeg');
    assert.equal(renewed(), 1);
    assert.deepEqual(fake.log.map((l) => l.headers.Authorization), ['Bearer t0', 'Bearer t1']);
    fake.refuse(2);
    await assert.rejects(s.clipFile('k4', '/listen/audio/k4', 'audio/mpeg'));
    assert.equal(renewed(), 2);
    assert.ok(refusedSignIn(new Error('Unable to download a file: response has status: 401')));
    assert.ok(!refusedSignIn(new Error('Unable to download a file: response has status 404')));
  });

  test('a clip the player could not play is deleted', async () => {
    const fake = fakeFs();
    const { s } = store(fake);
    await s.clipFile('k5', '/listen/audio/k5', 'audio/ogg');
    s.forgetClip('k5', 'audio/ogg');
    assert.equal(fake.files.has('k5.ogg'), false);
  });
});

describe('the cap, and sign-out', () => {
  test('over CLIP_CACHE_BYTES the oldest are deleted first, until the rest fit', () => {
    assert.equal(CLIP_CACHE_BYTES, 200 * 1024 * 1024);
    const fake = fakeFs();
    const { s } = store(fake, { cap: 2500 });
    fake.put('old.mp3', 1000, 1);
    fake.put('mid.mp3', 1000, 2);
    fake.put('new.mp3', 1000, 3);
    assert.equal(s.pruneClips(), 1);
    assert.deepEqual([...fake.files.keys()].sort(), ['mid.mp3', 'new.mp3']);
    assert.equal(s.pruneClips(), 0);
  });

  test('signing out deletes them all', async () => {
    const fake = fakeFs();
    const { s } = store(fake);
    await s.clipFile('k6', '/listen/audio/k6', 'audio/mpeg');
    s.wipeClips();
    assert.equal(fake.files.size, 0);
  });
});
