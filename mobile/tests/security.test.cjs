// More → Sign-in & security (src/lib/security.ts, src/app/(app)/security.tsx):
// the website's Settings panel in the app by the same API (pedshub-go
// internal/server/signin.go): what a refusal says, the password check, the
// authenticator link, a sign-in's line, and what the screen offers.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const S = require('../src/lib/security.ts');
const { ApiError } = require('../src/lib/api.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('refusals', () => {
  test('a recent sign-in wanted: confirmed in place, not sent to the website', () => {
    const p = S.problemOf(new ApiError(403, 'For your safety, sign in again before changing this.', 'reauth'));
    assert.equal(p.confirm, true);
    assert.doesNotMatch(p.message, /pedshub\.com/);
  });
  test('any other refusal: the server\'s own sentence', () => {
    assert.deepEqual(S.problemOf(new ApiError(422, "Your current password isn't right.", 'wrong_password')),
      { message: "Your current password isn't right.", confirm: false });
    assert.equal(S.problemOf({}).message, 'Something went wrong. Try again.');
  });
});

describe('the API keeps the server\'s reason', () => {
  test('{ detail: { reason, message } } becomes ApiError.reason', async () => {
    const api = require('../src/lib/api.ts');
    api.configure('https://pedshub.com', { access: 'A', refresh: '' }, () => {}, () => {});
    const real = global.fetch;
    global.fetch = async () => new Response(JSON.stringify({ detail: { reason: 'reauth', message: 'For your safety, sign in again before changing this.' },
      error: { code: 'forbidden', message: 'For your safety, sign in again before changing this.' } }), { status: 403 });
    try {
      await assert.rejects(api.api.post('/auth/me/totp'), (e) => e.status === 403 && e.reason === 'reauth' && /For your safety/.test(e.message));
    } finally { global.fetch = real; }
  });
});

describe('a new access token for the same sign-in', () => {
  test('replaces the access token and keeps the refresh token', () => {
    const api = require('../src/lib/api.ts');
    let saved = null;
    api.configure('https://pedshub.com', { access: 'OLD', refresh: 'R' }, (t) => { saved = t; }, () => {});
    api.replaceAccessToken('NEW');
    assert.deepEqual(saved, { access: 'NEW', refresh: 'R' });
    api.replaceAccessToken('');
    assert.deepEqual(saved, { access: 'NEW', refresh: 'R' });
  });
});

describe('confirming it\'s you with a passkey', () => {
  test('offered first only on an iPhone or iPad that uses passkeys, for an account that has one', () => {
    assert.equal(S.confirmsWithPasskeyHere('ios', true, 1), true);
    assert.equal(S.confirmsWithPasskeyHere('ios', true, 0), false, 'no passkey: the password or code');
    assert.equal(S.confirmsWithPasskeyHere('ios', false, 2), false, 'the phone cannot use passkeys');
    assert.equal(S.confirmsWithPasskeyHere('android', true, 2), false, 'Android: the password or code until passkeys land there');
    assert.equal(S.confirmsWithPasskeyHere('web', true, 2), false);
  });
});

describe('passkeys made in the app', () => {
  test('on an iPhone, iPad or Android phone that makes passkeys; elsewhere on pedshub.com', () => {
    assert.equal(S.addsPasskeysHere('ios', true), true);
    assert.equal(S.addsPasskeysHere('ios', false), false);
    assert.equal(S.addsPasskeysHere('android', true), true);
    assert.equal(S.addsPasskeysHere('android', false), false);
    assert.equal(S.addsPasskeysHere('web', true), false);
  });
  test('named for the device, as danitex names them', () => {
    assert.equal(S.appPasskeyName('ios', false), 'iPhone');
    assert.equal(S.appPasskeyName('ios', true), 'iPad');
    assert.equal(S.appPasskeyName('android', false), 'Android phone');
    assert.equal(S.appPasskeyName('web', false), 'Passkey');
  });
});

describe('a new password', () => {
  test('as the website checks it: long enough, typed the same twice', () => {
    assert.equal(S.passwordProblem('abc', 'abc', 6), 'At least 6 characters.');
    assert.equal(S.passwordProblem('abcdef', 'abcdeg', 6), 'The two passwords are not the same.');
    assert.equal(S.passwordProblem('abcdef', 'abcdef', 6), null);
    assert.equal(S.passwordProblem('a', 'a', undefined), null);
  });
});

describe('the authenticator link', () => {
  test('only an otpauth://totp/ address is opened', () => {
    const u = 'otpauth://totp/PedsHub:a%40b.test?secret=ABCD&issuer=PedsHub';
    assert.equal(S.authenticatorLink(u), u);
    assert.equal(S.authenticatorLink('https://evil.example/'), null);
    assert.equal(S.authenticatorLink('javascript:alert(1)'), null);
    assert.equal(S.authenticatorLink(undefined), null);
  });
});

describe('a sign-in\'s line', () => {
  test('its name and day; this phone said', () => {
    const r = { family: 'f', label: 'PedsHub for iPhone', started_at: '2026-11-07T10:00:00', expires_at: '2027-02-05T10:00:00' };
    assert.equal(S.sessionLine(r).title, 'PedsHub for iPhone');
    assert.match(S.sessionLine(r).sub, /^since /);
    assert.match(S.sessionLine({ ...r, current: true }).sub, /^This phone · since /);
    assert.equal(S.sessionLine({ ...r, label: null, started_at: 'nonsense' }).title, 'PedsHub app');
    assert.equal(S.sessionLine({ ...r, label: null, started_at: 'nonsense' }).sub, '');
  });
});

describe('the screen', () => {
  const screen = read('src/app/(app)/security.tsx');
  test('the website\'s calls', () => {
    for (const call of ['"/auth/me/signin"', '"/auth/me/email"', '"/auth/me/email/verify"', '"/auth/me/password"', '"/auth/me/totp"',
      '"/auth/me/totp/verify"', 'api.del("/auth/me/totp")', '"/auth/me/recovery-codes"', '`/auth/me/passkeys/${', '"/auth/sessions"', '`/auth/sessions/${']) {
      assert.ok(screen.includes(call), call);
    }
  });
  test('the website\'s words', () => {
    for (const words of ['Change email', 'Send a code to it', 'Code from the email', 'Repeat password', 'At least ${min} characters.',
      'Set a password', 'Change password', 'Current password', 'Set up an authenticator app', 'Open in authenticator app',
      'Or type this key into the app', 'Your recovery codes.', 'I have kept them', 'New recovery codes', 'Passkeys', 'Signed in on', 'Sign out']) {
      assert.ok(screen.includes(words), words);
    }
  });
  test('a reauth is confirmed in place (password or emailed code), the new token kept, the change made again', () => {
    for (const words of ['"/auth/me/confirm"', '"/auth/me/confirm/send"', 'replaceAccessToken(token)', 'done(r.access_token)', 'onConfirmed={retry}',
      'Your password', 'Email me a code instead', 'confirm it’s you']) {
      assert.ok(screen.includes(words), words);
    }
    // pedshub.com only for adding a passkey (and a server without these settings).
    assert.equal((screen.match(/WEB_SECURITY/g) || []).length, 3);
    assert.ok(!screen.includes('renewToken'));
  });
  test('passkeys, as danitex adds them: no name asked, named for the device, renamed; added here on an iPhone or Android phone', () => {
    // Added here: started (a stale sign-in confirmed first, then the start
    // made again), made on the phone's sheet, named for the device.
    assert.ok(screen.includes('api.post<{ id: string; options: unknown }>("/auth/me/passkeys"), undefined, make)'));
    assert.ok(screen.includes('makePasskey(begin.options)'));
    assert.ok(screen.includes('{ credential, name }'));
    assert.ok(screen.includes('appPasskeyName(Platform.OS'));
    assert.ok(!/Name it|Name for the passkey/.test(screen), 'no name asked');
    assert.ok(screen.includes('Passkey added as “${name}”. You can rename it.'));
    // Renamed by PATCH; only where the phone can make one is it added here.
    assert.ok(screen.includes('api.patch(`/auth/me/passkeys/${encodeURIComponent(renaming.id)}`, { name: renaming.name })'));
    assert.ok(screen.includes('New name for the passkey'));
    assert.ok(screen.includes('addsPasskeysHere(Platform.OS, passkeysSupported())'));
    assert.ok(screen.includes('Add a passkey on'));
    assert.ok(screen.includes('in a browser.'));
    // The native module stays in lib/passkey.ts, out of the screen.
    assert.ok(!/react-native-passkey|Passkey\.create/.test(screen));
    assert.match(read('src/lib/passkey.ts'), /Passkey\.create\(request\)/);
  });
  test('confirm it\'s you with a passkey: first on an iPhone with a passkey on the account, the password and code still there', () => {
    // Started, answered on the phone's own passkey sheet (lib/passkey.ts),
    // finished; the answer is the same sign-in's token, kept, and the change made again.
    for (const words of ['"/auth/me/confirm/passkey"', '`/auth/me/confirm/passkey/${encodeURIComponent(begin.id)}`, { credential }',
      'askPasskey(begin.options)', 'Use your passkey', 'Use your password', 'Email me a code instead',
      'confirmsWithPasskeyHere(Platform.OS, passkeysSupported(), useContext(PasskeyCount))', '(canPasskey ? "passkey" : "password")',
      '<PasskeyCount.Provider value={info.data?.passkeys?.length ?? 0}>', 'e?.reason === "no_passkey"',
      'The passkey was not used. Try again, or use your password or an emailed code.']) {
      assert.ok(screen.includes(words), words);
    }
    assert.ok(!/Passkey\.get/.test(screen), 'the native module stays in lib/passkey.ts');
  });
  test('no QR to scan: the key as text and the otpauth link', () => {
    assert.ok(!/qr_svg|Camera|BarCode/i.test(screen));
    assert.match(screen, /groupedKey\(setup\.secret\)/);
    assert.match(screen, /authenticatorLink\(setup\?\.uri\)/);
  });
  test('reached from More', () => {
    const more = read('src/app/(app)/(tabs)/more.tsx');
    assert.match(more, /title="Sign-in & security"/);
    assert.match(more, /router\.push\("\/security"\)/);
  });
});

test('the store build (1.1) carries the camera and passkeys the sign-in screens use', () => {
  // 1.0.1 had neither, so its over-the-air updates could not use them; 1.1
  // is a new store build with both.
  const pkg = JSON.parse(read('package.json'));
  for (const name of ['expo-camera', 'react-native-passkey']) assert.ok(pkg.dependencies[name], name);
});

// Delete my account (pedshub-go docs/signin.md "Deleting your account"):
// seven days, confirmed as every sensitive change, DELETE typed.
describe('deleting the account', () => {
  test('only DELETE confirms it', () => {
    assert.equal(S.deleteConfirmed('DELETE'), true);
    assert.equal(S.deleteConfirmed('  DELETE '), true);
    assert.equal(S.deleteConfirmed('delete'), false);
    assert.equal(S.deleteConfirmed(''), false);
    assert.equal(S.deleteConfirmed(undefined), false);
  });
  test('the day in this phone\'s terms, and the sentence after signing out', () => {
    const iso = '2026-11-14T10:00:00Z';
    const day = new Date(iso).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    assert.equal(S.deletionDate(iso), day);
    assert.match(day, /2026/);
    assert.equal(S.deletionNotice(iso), `Your account will be deleted on ${day}. Sign in before then to keep it.`);
  });
  test('the phone\'s time zone is an IANA name', () => {
    assert.match(S.deviceTimeZone(), /^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$|^UTC$/);
  });
  test('the screen: at the foot, explained, confirmed in place, DELETE typed, then signed out', () => {
    const screen = read('src/app/(app)/security.tsx');
    assert.ok(screen.indexOf('<DeleteBlock />') > screen.indexOf('<SessionsBlock />'), 'at the foot, after Signed in on');
    for (const words of ['Delete my account', 'What is deleted: ', 'your progress, your answers, your flashcard reviews',
      'sign-in methods', 'What stays: ', 'without your name on them', 'This cannot be undone', 'Type DELETE to confirm',
      '"/auth/me/delete"', 'confirm: DELETE_WORD, time_zone: deviceTimeZone()', 'disabled={!confirmed}',
      'AsyncStorage.setItem(DELETION_NOTICE, r.due_at)', 'await signOut()']) {
      assert.ok(screen.includes(words), words);
    }
    // The same inline "confirm it's you" as every other change: its refusal
    // goes through Say with retry.
    const block = screen.slice(screen.indexOf('function DeleteBlock'));
    assert.match(block, /<Say problem=\{problem\} retry=\{retry\} \/>/);
  });
});

describe('a changed password', () => {
  test('says the other devices were signed out when the server did it', () => {
    assert.equal(S.passwordSaved({ status: 'changed', others_signed_out: true, access_token: 'NEW' }),
      'Your password is saved. Your other devices were signed out.');
    // An older server's answer, with no token: only saved.
    assert.equal(S.passwordSaved({ status: 'changed' }), 'Your password is saved.');
    assert.equal(S.passwordSaved(undefined), 'Your password is saved.');
  });
  test('this phone carries on with the new token the answer brings', () => {
    const src = read('src/app/(app)/security.tsx');
    const block = src.slice(src.indexOf('function PasswordBlock('), src.indexOf('return (', src.indexOf('function PasswordBlock(')));
    assert.match(block, /api\.post<PasswordChanged>\("\/auth\/me\/password"/);
    assert.match(block, /if \(r\?\.access_token\) \{\s*replaceAccessToken\(r\.access_token\);/);
    assert.match(block, /setDone\(passwordSaved\(r\)\)/);
  });
});
