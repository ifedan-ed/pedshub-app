// The app's way to the server (src/lib/api.ts), against a stand-in for the
// network: who is handed the sign-in token, and what ends a sign-in.
require('./ts-hook.cjs');
const { test, describe, mock } = require('node:test');
const assert = require('node:assert/strict');

const API = require('../src/lib/api.ts');
const SERVER = 'https://pedshub.com';

describe('pictures', () => {
  test('the token goes only to this server\'s own /uploads', () => {
    API.configure(SERVER, { access: 'A', refresh: 'R' }, () => {}, () => {});
    assert.deepEqual(API.pictureHeaders(API.uploadUrl('media/x.png')), { Authorization: 'Bearer A' });
    assert.deepEqual(API.pictureHeaders(API.uploadUrl('/uploads/media/x.svg', 7, 256)), { Authorization: 'Bearer A' });
    assert.deepEqual(API.pictureHeaders(`${SERVER}/uploads/media/x.png`), { Authorization: 'Bearer A' });
    // A picture in the text can point anywhere: it loads, without the token.
    for (const elsewhere of ['https://other.example/uploads/x.png', 'https://pedshub.com.other.example/uploads/x.png',
      'https://pedshub.com@other.example/uploads/x.png', 'http://pedshub.com/uploads/x.png', `${SERVER}/api/v1/auth/me`]) {
      assert.equal(API.uploadUrl(elsewhere), elsewhere);
      assert.deepEqual(API.pictureHeaders(API.uploadUrl(elsewhere)), {}, elsewhere);
    }
    assert.deepEqual(API.pictureHeaders(undefined), {});
  });
});

// ── Refreshing ───────────────────────────────────────────────────────────────

/** A network that answers each request with the next reply on its list. */
function network(replies) {
  const asked = [];
  global.fetch = async (url, init = {}) => {
    asked.push({ url, auth: init.headers?.Authorization, body: init.body });
    const next = replies.shift();
    if (!next) throw new Error(`nothing more to answer ${url}`);
    if (next === 'drop') throw new TypeError('Network request failed');
    return new Response(JSON.stringify(next.body ?? {}), { status: next.status ?? 200, headers: next.headers });
  };
  return asked;
}

/** Runs the clock along until the call settles (the retry waits a few seconds). */
async function settle(promise) {
  let done = false;
  const out = promise.then((value) => ({ value }), (error) => ({ error })).finally(() => { done = true; });
  for (let i = 0; i < 50 && !done; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    mock.timers.tick(1000);
  }
  return out;
}

describe('a refused token', () => {
  let saved;
  let signedOut;
  const start = () => {
    saved = [];
    signedOut = 0;
    API.configure(SERVER, { access: 'old', refresh: 'R1' }, (t) => saved.push(t), () => { signedOut += 1; });
  };
  test.beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); start(); });
  test.afterEach(() => mock.timers.reset());

  test('is refreshed, and the request goes again with the new one', async () => {
    const asked = network([{ status: 401 }, { body: { access_token: 'new', refresh_token: 'R2' } }, { body: { ok: true } }]);
    const { value } = await settle(API.api.get('/auth/me'));
    assert.deepEqual(value, { ok: true });
    assert.equal(asked[1].url, `${SERVER}/api/v1/auth/refresh`);
    assert.equal(asked[2].auth, 'Bearer new');
    assert.deepEqual(saved, [{ access: 'new', refresh: 'R2' }]);
    assert.equal(signedOut, 0);
  });

  test('a dropped connection or a busy server keeps the sign-in, and is retried once', async () => {
    for (const failure of ['drop', { status: 503 }, { status: 502 }, { status: 429 }]) {
      start();
      const asked = network([{ status: 401 }, failure, failure]);
      const { error } = await settle(API.api.get('/auth/me'));
      assert.equal(error.status, 0, 'waits like an offline change');
      assert.equal(asked.filter((a) => a.url.endsWith('/auth/refresh')).length, 2);
      assert.ok(asked.slice(1).every((a) => JSON.parse(a.body).refresh_token === 'R1'), 'the same refresh token, still kept');
      assert.equal(signedOut, 0, JSON.stringify(failure));
      assert.deepEqual(saved, []);
    }
  });

  test('the retry inside the server\'s grace window gets the new pair', async () => {
    network([{ status: 401 }, 'drop', { body: { access_token: 'new', refresh_token: 'R2' } }, { body: { ok: true } }]);
    const { value } = await settle(API.api.get('/auth/me'));
    assert.deepEqual(value, { ok: true });
    assert.equal(signedOut, 0);
  });

  test('only the server saying the sign-in is over signs out', async () => {
    for (const status of [400, 401]) {
      start();
      network([{ status: 401 }, { status }]);
      const { error } = await settle(API.api.get('/auth/me'));
      assert.equal(error.status, 401);
      assert.equal(signedOut, 1);
    }
  });
});

describe('a token running out', () => {
  const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
  const inHours = (h) => ({ exp: Math.floor(Date.now() / 1000 + h * 3600) });

  test('is refreshed in its last hour, beside the request, without holding it up', async () => {
    const saved = [];
    API.configure(SERVER, { access: jwt(inHours(0.5)), refresh: 'R1' }, (t) => saved.push(t), () => {});
    // The refresh goes out first, and the request beside it with the token it has.
    const asked = network([{ body: { access_token: 'new', refresh_token: 'R2' } }, { body: { ok: true } }]);
    assert.deepEqual(await API.api.get('/auth/me'), { ok: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(asked.map((a) => a.url), [`${SERVER}/api/v1/auth/refresh`, `${SERVER}/api/v1/auth/me`]);
    assert.ok(asked[1].auth.startsWith('Bearer h.'));
    assert.deepEqual(saved, [{ access: 'new', refresh: 'R2' }]);
  });

  test('is left alone with hours to go', async () => {
    API.configure(SERVER, { access: jwt(inHours(5)), refresh: 'R1' }, () => {}, () => {});
    const asked = network([{ body: { ok: true } }]);
    await API.api.get('/auth/me');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(asked.length, 1);
  });

  test('signs out when the refresh says this phone was signed out', async () => {
    let signedOut = 0;
    API.configure(SERVER, { access: jwt(inHours(0.5)), refresh: 'R1' }, () => {}, () => { signedOut += 1; });
    network([{ status: 401 }, { body: { ok: true } }]);
    await API.api.get('/auth/me');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(signedOut, 1);
  });
});

describe('signing out', () => {
  // As lib/session's forget(): the tokens go from api.ts while replies may
  // still be on their way. The saving function is kept here, to show that
  // the guard, not a no-op, is what keeps them from coming back.
  test('a reply still on its way does not put the tokens back', async () => {
    const saved = [];
    const keep = (t) => saved.push(t);
    API.configure(SERVER, { access: 'old', refresh: 'R1' }, keep, () => {});
    let answer;
    global.fetch = () => new Promise((resolve) => { answer = resolve; });
    const pending = API.api.get('/auth/me');
    API.configure(SERVER, { access: '', refresh: '' }, keep, () => {});
    answer(new Response('{}', { headers: { 'x-new-token': 'renewed' } }));
    await pending;
    assert.deepEqual(saved, []);
    assert.deepEqual(API.pictureHeaders(`${SERVER}/uploads/x.png`), {});
  });

  test('nor does a refresh still on its way, and the next account is not signed out by it', async () => {
    const saved = [];
    let signedOut = 0;
    const keep = (t) => saved.push(t);
    API.configure(SERVER, { access: 'old', refresh: 'R1' }, keep, () => { signedOut += 1; });
    const answers = [];
    global.fetch = () => new Promise((resolve) => answers.push(resolve));
    const pending = API.api.get('/auth/me').catch((e) => e);
    await new Promise((resolve) => setImmediate(resolve));
    answers.shift()(new Response('{}', { status: 401 }));
    await new Promise((resolve) => setImmediate(resolve));
    // Signed out, and somebody else signed in, while the refresh is out.
    API.configure(SERVER, { access: 'theirs', refresh: 'T1' }, keep, () => { signedOut += 1; });
    answers.shift()(new Response(JSON.stringify({ access_token: 'new', refresh_token: 'R2' })));
    const error = await pending;
    assert.equal(error.status, 0);
    assert.deepEqual(saved, []);
    assert.equal(signedOut, 0);
    assert.deepEqual(API.pictureHeaders(`${SERVER}/uploads/x.png`), { Authorization: 'Bearer theirs' });
  });
});

// AI Mode's thread and answers ask for figures by link only (no PNGs
// inline, pedshub-go docs/ai-mode.md "Figures"); nothing else carries it.
test('AI Mode asks for figures by link', async () => {
  API.configure(SERVER, { access: 'A', refresh: 'R' }, () => {}, () => {});
  const seen = [];
  global.fetch = async (url, init = {}) => { seen.push([url, init.headers['X-Figure-Links']]); return new Response('{}', { status: 200 }); };
  await API.api.get('/ai/conversations/4');
  await API.api.get('/sessions');
  assert.deepEqual(seen, [[`${SERVER}/api/v1/ai/conversations/4`, '1'], [`${SERVER}/api/v1/sessions`, undefined]]);
});
