// Recent searches (src/lib/searchHistory.ts, src/app/(app)/search.tsx): the
// account's list on the server, the same as the website's; the phone's old
// AsyncStorage list moved up once and then removed; nothing kept on the
// phone, nothing shown from it.
require('./ts-hook.cjs');
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const api = require('../src/lib/api.ts');
const H = require('../src/lib/searchHistory.ts');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

// A stand-in server (newest first, six kept, one per word whatever its
// capitals: the real rules are tested in pedshub-go) behind fetch.
let server; let calls; let failPost;
function serve() {
  server = []; calls = []; failPost = 0;
  let id = 0;
  api.configure('https://pedshub.test', { access: 'A', refresh: '' }, () => {}, () => {});
  global.fetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    const p = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: p, body });
    const json = (v, status = 200) => new Response(JSON.stringify(v), { status });
    if (p === '/api/v1/me/search-history' && method === 'GET') return json({ searches: server });
    if (p === '/api/v1/me/search-history' && method === 'POST') {
      if (failPost > 0) { failPost -= 1; return json({ detail: 'busy' }, 503); }
      server = [{ id: ++id, query: body.query }, ...server.filter((s) => s.query.toLowerCase() !== body.query.toLowerCase())].slice(0, 6);
      return json({ searches: server });
    }
    if (p === '/api/v1/me/search-history' && method === 'DELETE') { server = []; return new Response(null, { status: 204 }); }
    const one = p.match(/^\/api\/v1\/me\/search-history\/(\d+)$/);
    if (one && method === 'DELETE') { server = server.filter((s) => s.id !== Number(one[1])); return new Response(null, { status: 204 }); }
    return json({ detail: 'Not Found' }, 404);
  };
}
function phone(saved) {
  const m = new Map(saved === undefined ? [] : [[H.OLD_KEY, saved]]);
  return { m, getItem: async (k) => (m.has(k) ? m.get(k) : null), removeItem: async (k) => { m.delete(k); } };
}
const words = (list) => list.map((s) => s.query);

beforeEach(() => { H.resetMove(); serve(); });

describe('the account\'s list', () => {
  test('read from the server', async () => {
    server = [{ id: 1, query: 'febrile' }];
    assert.deepEqual(await H.listSearches(phone()), [{ id: 1, query: 'febrile' }]);
  });
  test('a search is added, trimmed, and the list comes back', async () => {
    assert.deepEqual(words(await H.addSearch('  stridor ', phone())), ['stridor']);
    assert.deepEqual(calls.at(-1), { method: 'POST', path: '/api/v1/me/search-history', body: { query: 'stridor' } });
  });
  test('one removed, and all cleared', async () => {
    const d = phone();
    await H.addSearch('one', d); await H.addSearch('two', d);
    await H.removeSearch(server[0].id);
    assert.deepEqual(words(server), ['one']);
    await H.clearSearches();
    assert.deepEqual(server, []);
  });
  test('a failure is a failure: no list made up instead', async () => {
    global.fetch = async () => new Response(JSON.stringify({ detail: 'down' }), { status: 503 });
    await assert.rejects(H.listSearches(phone()));
    // An answer that is not the list (another server, a proxy's page) too.
    global.fetch = async () => new Response(JSON.stringify({ detail: 'Not Found' }), { status: 200 });
    await assert.rejects(H.listSearches(phone()), /not a list/);
  });
});

describe('the phone\'s old list, moved up once', () => {
  test('sent oldest first when the account has none, then removed from the phone', async () => {
    const d = phone(JSON.stringify(['newest', 'middle', 'oldest']));
    assert.deepEqual(words(await H.listSearches(d)), ['newest', 'middle', 'oldest']);
    assert.deepEqual(calls.filter((c) => c.method === 'POST').map((c) => c.body.query), ['oldest', 'middle', 'newest']);
    assert.equal(d.m.has(H.OLD_KEY), false);
    await H.listSearches(d);
    assert.equal(calls.filter((c) => c.method === 'POST').length, 3, 'only once');
  });
  test('not sent over a list the account already has; removed all the same', async () => {
    server = [{ id: 9, query: 'from the website' }];
    const d = phone(JSON.stringify(['from this phone']));
    assert.deepEqual(words(await H.listSearches(d)), ['from the website']);
    assert.equal(calls.some((c) => c.method === 'POST'), false);
    assert.equal(d.m.has(H.OLD_KEY), false);
  });
  test('a failed move keeps the copy, is tried again, and the copy is never shown', async () => {
    failPost = 1;
    const d = phone(JSON.stringify(['febrile']));
    assert.deepEqual(await H.listSearches(d), []);
    assert.equal(d.m.has(H.OLD_KEY), true);
    assert.deepEqual(words(await H.listSearches(d)), ['febrile']);
    assert.equal(d.m.has(H.OLD_KEY), false);
  });
  test('entries the server would refuse are left out; an unreadable copy is dropped', async () => {
    const d = phone(JSON.stringify(['x', 7, 'kawasaki', 'y'.repeat(201)]));
    await H.listSearches(d);
    assert.deepEqual(calls.filter((c) => c.method === 'POST').map((c) => c.body.query), ['kawasaki']);
    H.resetMove();
    const bad = phone('{not json');
    await H.listSearches(bad);
    assert.equal(bad.m.has(H.OLD_KEY), false);
  });
});

describe('the search screen', () => {
  const src = read('src/app/(app)/search.tsx');
  test('keeps nothing on the phone: AsyncStorage is only handed to the move', () => {
    assert.doesNotMatch(src, /AsyncStorage\.(setItem|getItem|removeItem)/);
  });
  test('"Search history" (the website\'s heading) with Clear, and a × on each', () => {
    assert.match(src, />Search history</);
    assert.match(src, /onPress=\{clearHistory\}[^>]*>.*Clear</s);
    assert.match(src, /accessibilityLabel=\{`Remove \$\{past\.query\}`\}/);
  });
  // As the website: its results page (Enter) records a search that found
  // something, a suggestion followed records the words typed; typing alone
  // records nothing ("feb", "febr" on the way to "febrile").
  test('records nothing as the words are typed', () => {
    // The one call that records is in remember(), and remember runs only for
    // a submitted search or a result opened.
    assert.equal(src.match(/addSearch\(/g).length, 1);
    assert.match(src, /const remember = \(words: string\) => \{\s*if \(!fits\(words\)/);
    assert.equal(src.match(/remember\(/g).length, 2, 'called on submit and on opening, nowhere else');
    assert.match(src, /onChangeText=\{type\}/);
    assert.match(src, /const type = \(next: string\) => \{ setText\(next\); setSubmitted\(""\); \};/);
  });
  test('records on the keyboard\'s search key, once its results found something', () => {
    assert.match(src, /onSubmitEditing=\{submit\}/);
    assert.match(src, /if \(submitted && submitted === q && res\.data\?\.total\) remember\(q\)/);
  });
  test('records when a result is opened: an article, a deck, a picture, a picture\'s article', () => {
    assert.match(src, /const opening = \(\) => remember\(q\);/);
    assert.match(src, /<Card key=\{a\.id\} onPress=\{\(\) => \{ opening\(\); router\.push/);
    assert.match(src, /<Card key=\{f\.id\} onPress=\{\(\) => \{ opening\(\); router\.push/);
    assert.match(src, /<AuthImage [^>]*onOpen=\{opening\}/);
    assert.match(src, /if \(!m\.article_id\) return; opening\(\); router\.push/);
    // Not the tutor: a question for AI Mode is not a search (the website's too).
    assert.match(src, /<Card onPress=\{\(\) => router\.push\(\{ pathname: "\/ai"/);
  });
  test('a past search tapped is put back in the box and searched, not recorded again by that', () => {
    assert.match(src, /onPress=\{\(\) => \{ setText\(past\.query\); setQ\(past\.query\); \}\}/);
  });
});
