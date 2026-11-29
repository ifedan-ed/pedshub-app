// The known-device token (src/lib/knownDevice.ts; pedshub-go
// internal/signin/knowndevice.go): kept from every finished sign-in, sent
// back with the next start, never a reason for a sign-in to fail, and wired
// into the two screens that sign in.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const K = require('../src/lib/knownDevice.ts');
const S = require('../src/lib/signin.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

// A token as the server makes them: "kd1." + base64url body + "." + base64url MAC.
const TOKEN = 'kd1.q83vEjRWeJCrze8SNFZ4kKvN7xI0VniQAAAAAAAAAAAAAAAAAAAAAAAAAAA.' + 'A'.repeat(43);
const NEWER = 'kd1.ZZZZEjRWeJCrze8SNFZ4kKvN7xI0VniQ.' + 'B'.repeat(43);

/** The secure store, in memory; `broken` makes every call throw. */
function memoryStore(broken = false) {
  const kept = new Map();
  return {
    kept,
    async load(k) { if (broken) throw new Error('keychain locked'); return kept.get(k) ?? null; },
    async save(k, v) { if (broken) throw new Error('keychain locked'); kept.set(k, v); },
  };
}

describe('sending', () => {
  test('the kept token goes with the start, beside what was there', async () => {
    const store = memoryStore();
    store.kept.set(K.KNOWN_DEVICE_KEY, TOKEN);
    assert.deepEqual(await K.withKnownDevice(store, { email: 'a@b.c', app: true, device: 'PedsHub for iPhone' }),
      { email: 'a@b.c', app: true, device: 'PedsHub for iPhone', known_device: TOKEN });
  });
  test('nothing kept: the body as it was, no empty field', async () => {
    const body = await K.withKnownDevice(memoryStore(), { email: 'a@b.c' });
    assert.deepEqual(body, { email: 'a@b.c' });
    assert.ok(!('known_device' in body));
  });
  test('an unreadable store never stops the start', async () => {
    assert.deepEqual(await K.withKnownDevice(memoryStore(true), { email: 'a@b.c' }), { email: 'a@b.c' });
  });
  test('something not shaped like the server\'s token, or over its 400, is not sent (the route would refuse the start)', async () => {
    for (const bad of ['junk', 'kd2.abc.def', 'kd1.abc', 'kd1.a b.c', `kd1.${'a'.repeat(400)}.b`]) {
      const store = memoryStore();
      store.kept.set(K.KNOWN_DEVICE_KEY, bad);
      assert.deepEqual(await K.withKnownDevice(store, { email: 'a@b.c' }), { email: 'a@b.c' }, bad);
    }
  });
});

describe('storing', () => {
  test('a signed-in answer\'s token is kept, and the newest replaces the last', async () => {
    const store = memoryStore();
    await K.keepKnownDevice(store, { status: 'signed_in', token: { access_token: 'A', refresh_token: 'R' }, known_device: TOKEN });
    assert.equal(store.kept.get(K.KNOWN_DEVICE_KEY), TOKEN);
    await K.keepKnownDevice(store, { status: 'signed_in', known_device: NEWER });
    assert.equal(store.kept.get(K.KNOWN_DEVICE_KEY), NEWER);
  });
  test('no token, a bad one, or an answer that is not signed in: the kept one stays', async () => {
    const store = memoryStore();
    store.kept.set(K.KNOWN_DEVICE_KEY, TOKEN);
    await K.keepKnownDevice(store, { status: 'signed_in' });
    await K.keepKnownDevice(store, { status: 'signed_in', known_device: '' });
    await K.keepKnownDevice(store, { status: 'signed_in', known_device: 42 });
    await K.keepKnownDevice(store, { status: 'second_step', known_device: NEWER });
    assert.equal(store.kept.get(K.KNOWN_DEVICE_KEY), TOKEN);
  });
  test('a failed save is not the sign-in\'s failure', async () => {
    await K.keepKnownDevice(memoryStore(true), { status: 'signed_in', known_device: TOKEN });
  });
  test('round trip: the token a sign-in kept goes with the next start', async () => {
    const store = memoryStore();
    await K.keepKnownDevice(store, { status: 'signed_in', known_device: TOKEN });
    assert.equal((await K.withKnownDevice(store, { email: 'a@b.c', app: true })).known_device, TOKEN);
  });
  test('the signed-in answer still reads as before with the token beside it', () => {
    assert.deepEqual(S.screenFor({ status: 'signed_in', token: { access_token: 'A', refresh_token: 'R' }, known_device: TOKEN }),
      { name: 'done', tokens: { access: 'A', refresh: 'R' } });
  });
});

describe('the screens', () => {
  test('sign-in sends the token on start and keeps it before signing in', () => {
    const screen = read('src/app/signin.tsx');
    assert.ok(screen.includes('post<Answer>(SERVER, "/auth/signin/start", await withKnownDevice(storage, {'));
    assert.ok(screen.includes('if (next.name === "done") { await keepKnownDevice(storage, a); await setSignedIn(next.tokens); return; }'));
  });
  test('a finished sign-up keeps it too; the join itself sends none (its route takes none)', () => {
    const screen = read('src/app/join.tsx');
    assert.ok(screen.includes('if (next.name === "done") { await keepKnownDevice(storage, a); await setSignedIn(next.tokens); return; }'));
    assert.ok(!screen.includes('withKnownDevice'));
  });
  test('signing out leaves it (it signs nobody in): the session forgets only its own keys', () => {
    const session = read('src/lib/session.tsx');
    assert.ok(!session.includes('known_device') && !session.includes('KNOWN_DEVICE_KEY'));
  });
});
