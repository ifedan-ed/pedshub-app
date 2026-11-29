// Creating an account in the app (src/lib/join.ts, src/app/join.tsx; pedshub-go
// docs/signin.md, "Creating an account"): what the server's settings allow,
// what each answer means for the screen, the details step's checks, and that
// the screen says what the website's join page says
// (frontend/src/pages/JoinPage.jsx), step for step.
require('./ts-hook.cjs');
const { test, describe, mock } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const J = require('../src/lib/join.ts');
const SERVER = 'https://pedshub.com';
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const config = (body, status = 200) => async () => ({ status, ok: status < 400, json: async () => body });

describe('the server\'s settings', () => {
  test('who may join and the shortest password, from /auth/signin/config', async () => {
    const real = global.fetch;
    try {
      global.fetch = mock.fn(config({ enabled: true, join: 'open', methods: ['password'], password_rules: { min_length: 6 } }));
      assert.deepEqual(await J.joinSettings(SERVER), { enabled: true, join: 'open', minLength: 6 });
      assert.equal(global.fetch.mock.calls[0].arguments[0], 'https://pedshub.com/api/v1/auth/signin/config');
      // Whatever the server says is the number: never one of the app's own.
      global.fetch = config({ enabled: true, join: 'open', password_rules: { min_length: 10 } });
      assert.equal((await J.joinSettings(SERVER)).minLength, 10);
      // Rules the server could not read: no number; the server says it at the end.
      global.fetch = config({ enabled: true, join: 'open', password_rules: null });
      assert.equal((await J.joinSettings(SERVER)).minLength, null);
      global.fetch = config({ enabled: true, join: 'closed' });
      assert.equal((await J.joinSettings(SERVER)).join, 'closed');
      global.fetch = config({ enabled: true });
      assert.equal((await J.joinSettings(SERVER)).join, 'invitation');
      global.fetch = config({}, 404);
      assert.equal((await J.joinSettings(SERVER)).enabled, false);
      global.fetch = config({}, 502);
      await assert.rejects(J.joinSettings(SERVER));
    } finally { global.fetch = real; }
  });
  test('only "open" lets anyone join from the app; the others say why, in the website\'s words', () => {
    assert.equal(J.joinBlocked({ enabled: true, join: 'open', minLength: 6 }), null);
    assert.equal(J.joinBlocked({ enabled: true, join: 'closed', minLength: 6 }), "New accounts aren't being made on this site right now.");
    assert.equal(J.joinBlocked({ enabled: true, join: 'invitation', minLength: 6 }), 'Joining PedsHub is by invitation: open the link you were sent.');
    assert.equal(J.joinBlocked({ enabled: false, join: 'closed', minLength: null }), 'Sign-in is not set up on this server yet.');
  });
});

describe('answers', () => {
  test('code sent, details needed, setup, signed in', () => {
    assert.deepEqual(J.joinScreenFor({ status: 'code_sent', flow: 'f' }), { name: 'code' });
    assert.deepEqual(J.joinScreenFor({ status: 'details_needed', flow: 'f' }), { name: 'details' });
    assert.deepEqual(J.joinScreenFor({ status: 'setup_second_step', flow: 'f' }), { name: 'setup' });
    assert.deepEqual(J.joinScreenFor({ status: 'signed_in', token: { access_token: 'A', refresh_token: 'R' } }),
      { name: 'done', tokens: { access: 'A', refresh: 'R' } });
  });
  test('signed in without a refresh token for this phone is a fault, not kept', () => {
    assert.throws(() => J.joinScreenFor({ status: 'signed_in', token: { access_token: 'A', refresh_token: null } }), /didn't finish/);
  });
  test('an answer a sign-up never gives is not a step', () => {
    assert.throws(() => J.joinScreenFor({ status: 'second_step', methods: ['totp'] }));
  });
});

describe('the details step', () => {
  test('the line under the password: the server\'s length, then codes', () => {
    assert.equal(J.passwordHint(6), 'At least 6 characters. Or leave it empty and sign in with emailed codes.');
    assert.equal(J.passwordHint(null), 'Or leave it empty and sign in with emailed codes.');
  });
  test('no password is a choice; a short one or two different ones are said', () => {
    assert.equal(J.detailsProblem('', '', 6), null);
    assert.equal(J.detailsProblem('abcdef', 'abcdef', 6), null);
    assert.equal(J.detailsProblem('abcde', 'abcde', 6), 'Your password needs at least 6 characters.');
    assert.equal(J.detailsProblem('abcdef', 'abcdeg', 6), 'The two passwords are not the same.');
    assert.equal(J.detailsProblem('abc', 'abd', null), 'The two passwords are not the same.');
    // Characters, not bytes: six accented letters are six.
    assert.equal(J.detailsProblem('éééééé', 'éééééé', 6), null);
  });
});

describe('the screen says what the website says', () => {
  const screen = read('src/app/join.tsx');
  const site = (() => {
    const p = path.join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'JoinPage.jsx');
    if (!fs.existsSync(p)) return null;
    const text = fs.readFileSync(p, 'utf8');
    // A checkout whose website page is older than open sign-up (invitation
    // only, no password) has nothing to compare: the app follows the newer.
    return text.includes('/auth/signin/join/finish') && text.includes('Repeat password') ? text : null;
  })();
  const WORDS = [
    'Create your account', 'Email', 'Email me a code',
    "We'll email you a code to confirm the address. No password needed unless you want one.",
    'Code from the email', 'Continue',
    'Your email is confirmed. Last thing: your name.', 'Your name', 'Password (optional)', 'Repeat password',
    'Create my account', 'You already have a PedsHub account.', 'Already have an account?', 'Sign in',
    'PedsHub asks everyone for two-step verification. Set up an authenticator app to finish.',
  ];
  test('every step\'s words', () => {
    for (const w of WORDS) assert.ok(screen.includes(w), w);
    assert.ok(screen.includes("`We've sent a code to ${email.trim()}. Type it here.`"));
  });
  test('the same words as the website\'s page, where this checkout has it', { skip: !site && 'no website join page with open sign-up in this checkout' }, () => {
    for (const w of WORDS) assert.ok(site.includes(w), `website: ${w}`);
    assert.ok(site.includes("We've sent a code to {email}. Type it here."));
    assert.ok(site.includes('The two passwords are not the same.'));
    assert.ok(site.includes("`At least ${min} characters. `"));
  });
  test('no number of minutes of its own: the email says how long the code works', () => {
    assert.doesNotMatch(screen.replace(/^\s*\/\/.*$/gm, ''), /minute/i);
    assert.doesNotMatch(read('src/lib/join.ts').replace(/^\s*\/\/.*$/gm, ''), /\b(6|six) characters\b/);
  });
  test('the website\'s API, as the app (a refresh token for this phone)', () => {
    assert.match(screen, /post\(SERVER, "\/auth\/signin\/join", \{ email: email\.trim\(\), app: true, device: deviceLabel\(Platform\.OS\) \}\)/);
    assert.match(screen, /"\/auth\/signin\/code\/check", \{ flow, code: code\.trim\(\) \}/);
    assert.match(screen, /"\/auth\/signin\/join\/finish", \{ flow, name, password \}/);
    assert.match(screen, /"\/auth\/signin\/totp\/setup"/);
  });
  test('it ends signed in as the sign-in screen does, by the session', () => {
    // Both keep the known-device token first (lib/knownDevice, tests/known-device.test.cjs).
    const done = /if \(next\.name === "done"\) \{ await keepKnownDevice\(storage, a\); await setSignedIn\(next\.tokens\); return; \}/;
    assert.match(screen, done);
    assert.match(read('src/app/signin.tsx'), done);
  });
  test('Repeat password only once a password is typed', () => {
    assert.match(screen, /\{password \? \(\s*<Field label="Repeat password"/);
  });
  test('the email comes in from the sign-in screen, and goes back with Sign in', () => {
    assert.match(screen, /useLocalSearchParams<\{ email\?: string \}>\(\)\.email/);
    assert.match(screen, /router\.dismissTo\(\{ pathname: "\/signin", params: email\.trim\(\) \? \{ email: email\.trim\(\) \}/);
    assert.match(read('src/app/signin.tsx'), /useLocalSearchParams<\{ email\?: string \}>\(\)\.email/);
  });
  test('labelled fields with testIDs; the sign-in screen\'s look and keyboard room', () => {
    for (const id of ['join-email', 'join-start', 'join-code', 'join-check', 'join-name', 'join-password', 'join-repeat', 'join-finish', 'join-to-signin']) {
      assert.ok(screen.includes(`testID="${id}"`), id);
    }
    assert.match(screen, /<SignedOutPage>/);
    const parts = read('src/components/SignInParts.tsx');
    assert.match(parts, /<KeyboardRoom>/);
    assert.match(parts, /export function Backdrop/);
    assert.match(parts, /accessibilityLabel=\{label\}/);
    assert.match(read('src/app/signin.tsx'), /<SignedOutPage>/);
    // A signed-out screen, beside the sign-in screen.
    assert.match(read('src/app/_layout.tsx'), /<Stack\.Protected guard=\{!signedIn\}>\s*<Stack\.Screen name="signin"[^>]*\/>\s*<Stack\.Screen name="join" \/>/);
  });
});
