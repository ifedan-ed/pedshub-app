// Experimental questions (src/lib/experimental.ts): the learner's setting is
// on unless turned off, a change is saved with only its own key, and a
// refused save (an older server: 422 Unknown setting) puts the switch back.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const API = require('../src/lib/api.ts');
const X = require('../src/lib/experimental.ts');
const SERVER = 'https://pedshub.com';

/** A network that answers each request with the next reply on its list. */
function network(replies) {
  const asked = [];
  global.fetch = async (url, init = {}) => {
    asked.push({ url, method: init.method, body: init.body });
    const next = replies.shift();
    if (!next) throw new Error(`nothing more to answer ${url}`);
    if (next === 'drop') throw new TypeError('Network request failed');
    return new Response(JSON.stringify(next.body ?? {}), { status: next.status ?? 200 });
  };
  return asked;
}

test.beforeEach(() => API.configure(SERVER, { access: 'A', refresh: 'R' }, () => {}, () => {}));

describe('the setting', () => {
  test('is on by default: missing, null or true', async () => {
    assert.equal(X.includesExperimental(undefined), true);
    assert.equal(X.includesExperimental(null), true);
    assert.equal(X.includesExperimental({}), true);
    assert.equal(X.includesExperimental({ include_experimental: null }), true);
    assert.equal(X.includesExperimental({ include_experimental: true }), true);
    // An older server's settings, without the key.
    const asked = network([{ body: { exam_date: '2027-03-12', tts_voice: null } }]);
    assert.equal(X.includesExperimental(await X.loadSettings()), true);
    assert.equal(asked[0].url, `${SERVER}/api/v1/auth/me/settings`);
  });

  test('is off only when the learner turned it off', async () => {
    network([{ body: { include_experimental: false } }]);
    assert.equal(X.includesExperimental(await X.loadSettings()), false);
  });
});

describe('saving', () => {
  test('shows the choice and puts only its own key', async () => {
    for (const on of [false, true]) {
      const asked = network([{ body: { saved: true } }]);
      const shown = [];
      await X.saveIncludeExperimental(on, (v) => shown.push(v));
      assert.deepEqual(shown, [on]);
      assert.equal(asked.length, 1);
      assert.equal(asked[0].method, 'PUT');
      assert.equal(asked[0].url, `${SERVER}/api/v1/auth/me/settings`);
      assert.deepEqual(JSON.parse(asked[0].body), { include_experimental: on });
    }
  });

  test('an older server refusing the key puts the switch back, and says so', async () => {
    network([{ status: 422, body: { detail: 'Unknown setting: include_experimental' } }]);
    const shown = [];
    await assert.rejects(X.saveIncludeExperimental(false, (v) => shown.push(v)), { message: "Couldn't save this setting yet. Try again later." });
    assert.deepEqual(shown, [false, true]);
  });

  test('no connection or a server error puts the switch back too', async () => {
    for (const failure of ['drop', { status: 500, body: { detail: 'Boom' } }]) {
      network([failure]);
      const shown = [];
      await assert.rejects(X.saveIncludeExperimental(true, (v) => shown.push(v)), (e) => e instanceof Error && e.message.length > 0);
      assert.deepEqual(shown, [true, false], JSON.stringify(failure));
    }
  });
});
