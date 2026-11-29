// The app's own sign-in (src/lib/signin.ts, src/app/signin.tsx and
// src/app/(app)/approve-signin.tsx; pedshub-go docs/signin.md): what each
// answer means for the screen, what a refusal says, how a QR sign-in code is
// read, and what the screens offer.
require('./ts-hook.cjs');
const { test, describe, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const S = require('../src/lib/signin.ts');
const SERVER = 'https://pedshub.com';
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('answers', () => {
  test('signed in: the access and refresh tokens', () => {
    assert.deepEqual(S.screenFor({ status: 'signed_in', token: { access_token: 'A', refresh_token: 'R' } }),
      { name: 'done', tokens: { access: 'A', refresh: 'R' } });
  });
  test('an app sign-in without a refresh token is a fault, not kept', () => {
    assert.throws(() => S.screenFor({ status: 'signed_in', token: { access_token: 'A', refresh_token: null } }), /didn't finish/);
  });
  test('second step, setup, code', () => {
    assert.deepEqual(S.screenFor({ status: 'second_step', methods: ['totp', 'recovery_code'] }), { name: 'second', methods: ['totp', 'recovery_code'] });
    assert.deepEqual(S.screenFor({ status: 'setup_second_step', flow: 'f' }), { name: 'setup' });
    assert.deepEqual(S.screenFor({ status: 'code_sent', flow: 'f' }), { name: 'code' });
  });
  test('an account due to be deleted: "Keep it?", with its day; without one, a fault', () => {
    assert.deepEqual(S.screenFor({ status: 'deletion_pending', flow: 'k', deletion_due: '2026-11-14T10:00:00Z' }),
      { name: 'keep', due: '2026-11-14T10:00:00Z' });
    assert.throws(() => S.screenFor({ status: 'deletion_pending', flow: 'k' }), /didn't finish/);
  });
  test('the sign-in screen asks to keep it, and says the day after asking for deletion', () => {
    const screen = read('src/app/signin.tsx');
    for (const words of ['step === "keep"', 'Your account is due to be deleted on ${deletionDate(due)}. Keep it?', 'Keep my account',
      '"/auth/signin/keep", { flow }', 'label="Sign out"', 'AsyncStorage.getItem(DELETION_NOTICE)', 'AsyncStorage.removeItem(DELETION_NOTICE)',
      'deletionNotice(deleting)']) {
      assert.ok(screen.includes(words), words);
    }
  });
});

describe('refusals', () => {
  test('the server\'s reason and sentence', () => {
    assert.deepEqual(S.refusalOf(403, { detail: { reason: 'locked', message: 'Too many wrong tries' } }), { reason: 'locked', message: 'Too many wrong tries' });
    assert.deepEqual(S.refusalOf(400, { detail: 'Plain words' }), { reason: '', message: 'Plain words' });
    assert.equal(S.refusalOf(429, {}).message, 'Too many attempts. Try again in a minute.');
  });
  test('post: a refusal is a SignInError with its reason; no network is said', async () => {
    const real = global.fetch;
    try {
      global.fetch = mock.fn(async () => ({ ok: false, status: 401, json: async () => ({ detail: { reason: 'wrong_code', message: "That code isn't right." } }) }));
      await assert.rejects(S.post(SERVER, '/auth/signin/code/check', {}), (e) => e instanceof S.SignInError && e.reason === 'wrong_code' && e.status === 401);
      assert.equal(global.fetch.mock.calls[0].arguments[0], 'https://pedshub.com/api/v1/auth/signin/code/check');
      global.fetch = async () => { throw new TypeError('Network request failed'); };
      await assert.rejects(S.post(SERVER, '/auth/signin/start', {}), (e) => e.reason === 'offline');
    } finally { global.fetch = real; }
  });
  test('ownSignIn: 404 is a server without it; enabled says', async () => {
    const real = global.fetch;
    try {
      global.fetch = async () => ({ status: 404, ok: false });
      assert.equal(await S.ownSignIn(SERVER), false);
      global.fetch = async () => ({ status: 200, ok: true, json: async () => ({ enabled: true, join: 'open', methods: ['password', 'email_code', 'passkey', 'qr'] }) });
      assert.deepEqual(await S.ownSignIn(SERVER), { join: 'open', methods: ['password', 'email_code', 'passkey', 'qr'] });
      global.fetch = async () => ({ status: 200, ok: true, json: async () => ({ enabled: true, join: 'invitation', methods: ['email_code'] }) });
      assert.deepEqual(await S.ownSignIn(SERVER), { join: 'invitation', methods: ['email_code'] });
      global.fetch = async () => ({ status: 200, ok: true, json: async () => ({ enabled: true, join: 'closed', methods: ['password'] }) });
      assert.deepEqual(await S.ownSignIn(SERVER), { join: 'closed', methods: ['password'] });
      global.fetch = async () => ({ status: 200, ok: true, json: async () => ({ enabled: false }) });
      assert.equal(await S.ownSignIn(SERVER), false);
      global.fetch = async () => ({ status: 502, ok: false });
      await assert.rejects(S.ownSignIn(SERVER));
    } finally { global.fetch = real; }
  });
});

describe('QR sign-in codes', () => {
  test('scanned from this server\'s link, or typed', () => {
    assert.equal(S.qrCodeFrom('https://pedshub.com/qr#ABCD2345', SERVER), 'ABCD2345');
    assert.equal(S.qrCodeFrom(' abcd-2345 ', SERVER), 'ABCD2345');
    assert.equal(S.qrCodeFrom('abcd 234o', SERVER), 'ABCD2340');
  });
  test('another site\'s link is not a PedsHub sign-in', () => {
    assert.equal(S.qrCodeFrom('https://evil.example/qr#ABCD2345', SERVER), null);
    assert.equal(S.qrCodeFrom('https://pedshub.com.evil.example/qr#ABCD2345', SERVER), null);
    assert.equal(S.qrCodeFrom('ABC', SERVER), null);
    assert.equal(S.qrCodeFrom('ABCDU234', SERVER), null);
  });
});

test('the device names and the key in fours', () => {
  assert.equal(S.deviceLabel('ios'), 'PedsHub for iPhone');
  assert.equal(S.deviceLabel('android'), 'PedsHub for Android');
  assert.equal(S.groupedKey('ABCDEFGHIJKLMN'), 'ABCD EFGH IJKL MN');
});

describe('the screens', () => {
  const screen = read('src/app/signin.tsx') + read('src/components/SignInParts.tsx');
  test('the website\'s choices: password, a code instead, forgot password, the second step, setup', () => {
    for (const words of ['Email me a code instead', 'Forgot password?', 'Use your password instead', 'Send a new code',
      'One more step', 'Add to an authenticator app', 'New to PedsHub? Create an account', 'Recovery code', '"app": true'.replace('"app"', 'app')]) {
      assert.ok(screen.includes(words), words);
    }
  });
  test('the own sign-in only: no PedsHub SSO button, a server without it is unreachable', () => {
    // The /auth/sso/* routes are gone from the server (404), so the old
    // browser-sheet sign-in is gone from the app too.
    assert.doesNotMatch(screen, /mode === "provider"|Sign in with PedsHub SSO|lib\/auth"/);
    assert.match(screen, /setMode\(on \? "own" : "unreachable"\)/);
    assert.match(screen, /ownSignIn\(SERVER\)/);
    // Open sign-up: "Create an account" on the email step opens the app's
    // own join screen (app/join.tsx), with the email typed here; no browser.
    assert.match(screen, /on\.join === "open"/);
    assert.match(screen, /router\.push\(\{ pathname: "\/join", params: email\.trim\(\) \? \{ email: email\.trim\(\) \}/);
    assert.doesNotMatch(screen, /WebBrowser|\/join\?email=/);
  });
  test('the form shows at once: never waiting on the server to draw it (a slow first start)', () => {
    // It opened on "One moment…" until /auth/signin/config answered: 11 s on
    // a slow network in the start-up walk (2026-11-29).
    assert.match(screen, /useState<"loading" \| "own" \| "unreachable">\("own"\)/);
    // The options last given are kept and used until the server answers.
    assert.match(screen, /AsyncStorage\.setItem\(SIGNIN_OPTIONS/);
    assert.match(screen, /AsyncStorage\.getItem\(SIGNIN_OPTIONS\)/);
  });
  test('approving shows the words, the network and both answers', () => {
    const approve = read('src/app/(app)/approve-signin.tsx');
    for (const words of ['/auth/signin/qr/inspect', '/auth/signin/qr/answer', 'req.words', 'same_network', 'label="Approve"', 'label="Deny"',
      'label="Browser" value={req.browser}']) {
      assert.ok(approve.includes(words), words);
    }
    assert.doesNotMatch(approve, /req\.place|DB-IP/);
    assert.match(read('src/app/(app)/(tabs)/more.tsx'), /Approve a sign-in/);
  });
});

describe('the store build (camera and passkeys)', () => {
  const app = JSON.parse(read('app.json')).expo;
  const pkg = JSON.parse(read('package.json'));
  test('passkeys: the app and pedshub.com belong together (iPhone)', () => {
    assert.deepEqual(app.ios.associatedDomains, ['webcredentials:pedshub.com']);
    assert.ok(pkg.dependencies['react-native-passkey']);
    assert.match(read('src/app/signin.tsx'), /Use a passkey instead/);
    assert.match(read('src/app/signin.tsx'), /\/auth\/signin\/passkey\/finish/);
  });
  test('the camera reads the QR, with its permission sentence; typing stays', () => {
    const camera = app.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-camera');
    assert.ok(camera && /computer you are signing in to/.test(camera[1].cameraPermission));
    assert.ok(pkg.dependencies['expo-camera']);
    const approve = read('src/app/(app)/approve-signin.tsx');
    assert.match(approve, /Scan the QR code/);
    assert.match(approve, /Type the code|approve-code/);
  });
});
