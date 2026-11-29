// Compatible API: every request the app makes is one the server's published
// API accepts. openapi.json is the server's own description of itself
// (`npm run api:pull` refreshes it from pedshub.com). For each request:
//  - the path exists with that method, and its {params} sit where the
//    server's do;
//  - every query parameter is one the server declares, with a value its
//    schema accepts;
//  - the body validates against the server's request schema, and carries no
//    field the server doesn't know (FastAPI would silently ignore one, so a
//    renamed field would otherwise go unnoticed).
//
// The app's request functions (src/lib) run here against a recorder in place
// of the network; every API call written anywhere in src is also found by
// reading the source, so a screen's own call can't escape the path check.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Ajv = require('ajv/dist/2020').default;

const SPEC = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'openapi.json'), 'utf8').replace(/"#\/components\//g, '"spec#/components/'));
const ajv = new Ajv({ strict: false, allErrors: true });
ajv.addSchema({ $id: 'spec', components: SPEC.components });

const ROUTES = Object.entries(SPEC.paths).map(([p, ops]) => ({ path: p, ops, segs: p.split('/') }));
const isParam = (seg) => /^\{.+\}$/.test(seg);

/** The server's route for a request the app makes (a path under /api/v1). */
function route(method, url) {
  const segs = `/api/v1${url.split('?')[0]}`.split('/');
  const hits = ROUTES.filter((r) => r.segs.length === segs.length && r.ops[method.toLowerCase()]
    && r.segs.every((s, i) => s === segs[i] || (isParam(s) && segs[i] !== '')));
  // A literal segment beats a parameter: /flashcards/queue, not /flashcards/{deck_id}.
  hits.sort((a, b) => b.segs.filter((s) => !isParam(s)).length - a.segs.filter((s) => !isParam(s)).length);
  return hits[0] || null;
}

const resolve = (schema) => {
  let s = schema;
  for (let i = 0; s && s.$ref && i < 10; i += 1) s = s.$ref.replace(/^spec#\//, '').split('/').reduce((o, k) => o[k], SPEC);
  return s;
};

/** What is wrong with one request, or [] when the server would take it as meant. */
function problems(method, url, body) {
  const r = route(method, url);
  if (!r) return [`${method} ${url}: no such route on the server`];
  const op = r.ops[method.toLowerCase()];
  const out = [];
  const params = Object.fromEntries((op.parameters || []).filter((p) => p.in === 'query').map((p) => [p.name, p]));
  const query = new URLSearchParams(url.split('?')[1] || '');
  const coerce = (schema, raw) => {
    const types = [schema.type, ...(schema.anyOf || []).map((a) => resolve(a).type)].filter(Boolean);
    if (types.includes('integer') || types.includes('number')) return Number(raw);
    if (types.includes('boolean')) return raw === 'true' ? true : raw === 'false' ? false : raw;
    return raw;
  };
  for (const name of new Set(query.keys())) {
    const p = params[name];
    if (!p) { out.push(`${method} ${r.path}: query "${name}" is not a parameter the server reads`); continue; }
    const schema = resolve(p.schema) || {};
    const list = [schema, ...(schema.anyOf || []).map(resolve)].find((x) => x.type === 'array');
    const raws = query.getAll(name);
    // A list parameter is the name repeated (?ids=1&ids=2); anything else is one value.
    const value = list ? raws.map((raw) => coerce(resolve(list.items) || {}, raw)) : coerce(schema, raws[raws.length - 1]);
    if (!list && raws.length > 1) out.push(`${method} ${r.path}: query "${name}" sent ${raws.length} times`);
    if (!ajv.validate(p.schema, value)) out.push(`${method} ${r.path}: query ${name}=${raws.join(',')}: ${ajv.errorsText()}`);
  }
  for (const p of op.parameters || []) {
    if (p.in === 'query' && p.required && !query.has(p.name)) out.push(`${method} ${r.path}: required query "${p.name}" missing`);
  }
  const schema = op.requestBody?.content?.['application/json']?.schema;
  if (body !== undefined && body !== null && schema) {
    if (!ajv.validate(schema, body)) out.push(`${method} ${r.path}: body ${JSON.stringify(body)}: ${ajv.errorsText()}`);
    const shape = resolve(schema);
    if (shape?.properties && body && typeof body === 'object' && !Array.isArray(body)) {
      for (const key of Object.keys(body)) if (!(key in shape.properties)) out.push(`${method} ${r.path}: body field "${key}" is not one the server reads`);
    }
  } else if (op.requestBody?.required && (body === undefined || body === null)) {
    out.push(`${method} ${r.path}: the server needs a body`);
  }
  return out;
}

// ── The app's request functions, recorded ────────────────────────────────────

const apiModule = require('../src/lib/api.ts');
const sent = [];
const replies = { GET: () => ({}), POST: () => ({ id: 1 }), PUT: () => ({}), PATCH: () => ({}), DELETE: () => null };
for (const [name, method] of [['get', 'GET'], ['post', 'POST'], ['put', 'PUT'], ['patch', 'PATCH'], ['del', 'DELETE']]) {
  apiModule.api[name] = async (url, body) => {
    sent.push({ method, url, body: method === 'GET' || method === 'DELETE' ? undefined : body });
    return replies[method](url);
  };
}
async function record(fn) {
  sent.length = 0;
  await fn();
  return [...sent];
}

describe('the app asks the server only what it publishes', () => {
  test('known bad requests are caught (the checker itself)', () => {
    assert.ok(problems('GET', '/flashcards/nowhere/at/all').length);
    assert.ok(problems('POST', '/flashcards/queue').length, 'wrong method');
    assert.ok(problems('GET', '/flashcards/queue?tz=0&nonsense=1').length, 'unknown query');
    assert.ok(problems('GET', '/flashcards/queue?tz=999999').length, 'query out of range');
    assert.ok(problems('PUT', '/deck-study/decks/3', { preset: 4 }).length, 'unknown body field');
    assert.ok(problems('POST', '/flashcards/cards/1/review', { rating: 'good' }).length, 'wrong body type');
    assert.deepEqual(problems('GET', '/flashcards/queue?tz=-60&limit=500&summary=true'), []);
  });

  test('session builder (lib/sessions)', async () => {
    const S = require('../src/lib/sessions.ts');
    replies.GET = () => ({ count: 120, difficulties: { easy: 10, medium: 20, hard: 5 } });
    const filters = { state: 'incorrect', difficulty: 'hard', categoryIds: [3, 9], tagIds: [12], systemIds: [7], articleIds: [288] };
    const calls = await record(async () => {
      await S.count(filters);
      await S.startSession({ ...filters, title: 'Custom test from Oct 4, 9 PM', count: 25, mode: 'timed', timeLimit: 40, adaptive: true }, 120);
      await S.startSession({ ...filters, state: 'all', difficulty: '', categoryIds: [], tagIds: [], systemIds: [], articleIds: [], title: 'x', count: 1, mode: 'learning', timeLimit: null, adaptive: false }, 5);
      await S.quickSession('unused', 'Unused questions');
    });
    assert.ok(calls.length >= 5);
    for (const c of calls) assert.deepEqual(problems(c.method, c.url, c.body), [], `${c.method} ${c.url}`);
    // A system travels in the field built for it, in both directions.
    const counted = calls.find((c) => c.method === 'GET' && c.url.startsWith('/questions/builder/count'));
    assert.match(counted.url, /[?&]system_ids=7(&|$)/);
    const built = calls.find((c) => c.method === 'POST' && c.url === '/questions/builder');
    assert.deepEqual(built.body.system_ids, [7]);
    replies.GET = () => ({});
  });

  test('studying cards (lib/study, lib/sitting)', async () => {
    const study = require('../src/lib/study.ts');
    const sitting = require('../src/lib/sitting.ts');
    replies.GET = () => ({ learning: [], review: [], new: [], cards: [], total: 0 });
    const calls = await record(async () => {
      for (const p of [{}, { deck: '3' }, { deck: '3', all: '1' }, { exam: '1' }, { exam: '1', decks: '1,2' }, { custom: 'is:due tag:cardio' }, { custom: '', deck: '3', order: 'random' }]) {
        await study.loadStudy(p, -60);
      }
      await study.undoRating(5);
      await study.flagCard(5, 'bury', -60);
      await study.flagCard(5, 'suspend', 300);
      await study.todayCounts(-60);
    });
    calls.push({ method: 'POST', url: study.reviewPath(5), body: sitting.pressBody(3, 'a1b2c3', Date.now() - 4000) });
    for (const c of calls) assert.deepEqual(problems(c.method, c.url, c.body), [], `${c.method} ${c.url}`);
  });

  test('decks, settings, presets, scheduler, browse and statistics (lib/deckStudy)', async () => {
    const DS = require('../src/lib/deckStudy.ts');
    replies.GET = () => ({});
    const calls = await record(async () => {
      await DS.setDeckSettings(3, { preset_id: 4 });
      await DS.setDeckSettings(3, { preset_id: null });
      await DS.setDeckSettings(3, { in_today: false });
      await DS.rateDeck(3, 4);
      await DS.deckProgress(3);
      await DS.resetDeck(3);
      await DS.undoBulk(17);
      await DS.removeDeck(3);
      await DS.addDeck(3);
      await DS.examPlan();
      await DS.setExam({ exam_date: '2027-03-12' });
      await DS.setExam({ exam_date: null });
      await DS.setExam({ ramp: true });
      await DS.studyCopy();
      await DS.presets();
      await DS.savePreset('Night shifts');
      await DS.deletePreset(9);
      await DS.applyPreset(9);
      await DS.prefs();
      await DS.setPrefs({ desired_retention: 0.9, new_per_day: 20, reviews_per_day: 200, learning_steps: [1, 10], relearning_steps: [10], maximum_interval: 36500, bury_siblings: true });
      await DS.setPrefs({ new_per_day: 35 });
      await DS.fsrs();
      await DS.optimise();
      await DS.resetFsrs();
      await DS.job('6f1c0c1e-8a7e-4bd6-9a51-0d3c2f1b6a11');
      await DS.customStudy('rated:1:1', '', 1);
      await DS.customStudy('is:due', '3', 200, 'added');
      await DS.browse('croup', '', 0);
      await DS.browse('', '3', 50, 50);
      await DS.browseIds('croup', '3');
      for (const action of ['suspend', 'unsuspend', 'bury', 'reset']) await DS.bulk(action, [1, 2, 3]);
      await DS.stats('', 30);
      await DS.stats('3', 365);
    });
    assert.ok(calls.length >= 36);
    for (const c of calls) assert.deepEqual(problems(c.method, c.url, c.body), [], `${c.method} ${c.url}`);
  });

  test('Listen: config, maps, pieces, timings, prepare and the clip (lib/listen)', async () => {
    const maps = require('../src/lib/listen/maps.ts');
    const { createEngine } = require('../src/lib/listen/engine.ts');
    maps.resetMaps();
    const piece = { count: 1, url: `/listen/audio/${'b'.repeat(64)}`, key: 'b'.repeat(64), content_type: 'audio/mpeg', timing: true };
    replies.POST = (url) => (url.endsWith('/prepare') ? { queued: true } : url.endsWith('/timing') ? { times: null } : piece);
    replies.GET = (url) => (url.endsWith('/map') ? { count: 1, pieces: [{ chars: 5, words: [], sentences: [] }] } : { enabled: true });
    const downloads = [];
    const listeners = {};
    const driver = {
      addListener: (e, fn) => { listeners[e] = fn; return { remove() {} }; },
      start: async () => ({ playing: true }), append() {}, play() {}, pause() {}, stop() {}, seek: async () => {},
      setRate() {}, setMuted() {}, updateNowPlaying() {}, position: () => ({ id: null, time: 0, duration: 0, playing: false }), unlock() {},
    };
    const calls = await record(async () => {
      await apiModule.api.get('/listen/config');
      const engine = createEngine({
        articleId: 288, articleTitle: 'Croup', order: [{ id: 'intro', title: 'Croup' }, { id: 'long-intro', title: 'Introduction' }],
        speed: 1, driver, clips: { clipFile: async (key, url) => { downloads.push(url); return `file:///${key}.mp3`; }, forgetClip() {} },
      });
      engine.start();
      for (let i = 0; i < 10; i += 1) await new Promise((done) => setImmediate(done));
      engine.destroy();
    });
    const kinds = calls.map((c) => `${c.method} ${c.url.replace(/\/\d+\//, '/N/')}`);
    for (const want of ['GET /listen/config', 'GET /listen/articles/N/sections/intro/map', 'POST /listen/articles/N/sections/intro/pieces/0',
      'POST /listen/articles/N/sections/intro/pieces/0/timing', 'POST /listen/articles/N/prepare']) {
      assert.ok(kinds.includes(want), `${want} in ${kinds.join(', ')}`);
    }
    for (const c of calls) assert.deepEqual(problems(c.method, c.url, c.body), [], `${c.method} ${c.url}`);
    // The piece and its timings are named by the path alone: nothing in the body.
    for (const c of calls.filter((x) => /\/pieces\//.test(x.url))) assert.deepEqual(c.body ?? {}, {}, c.url);
    assert.deepEqual(calls.find((c) => c.url.endsWith('/prepare')).body, { sections: ['intro', 'long-intro'], start: 'intro' });
    // The clip itself, fetched outside the client (downloaded to a file), is a route too.
    assert.ok(downloads.length >= 1 && downloads.every((u) => u === piece.url), downloads.join(', '));
    assert.deepEqual(problems('GET', piece.url), []);
  });
});

// ── Every API call written in the source ─────────────────────────────────────

/** Each `api.get(...)`, `send("POST", ...)` or `enqueue(id, "POST", ...)` in src, with the paths written in it. */
function callsInSource() {
  const out = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).isDirectory()) walk(file);
      else if (/\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(file);
    }
  };
  walk(path.join(__dirname, '..', 'src'));
  const found = [];
  for (const file of out) {
    const src = fs.readFileSync(file, 'utf8');
    const re = /\bapi\.(get|post|put|patch|del)\b(?:<[^>()]*(?:<[^>]*>)?[^>()]*>)?\(|\bsend\(\s*"(POST|PUT|DELETE)"\s*,|\benqueue\([^,]+,\s*"(POST|PUT|DELETE)"\s*,/g;
    for (const m of src.matchAll(re)) {
      const method = m[1] ? { get: 'GET', post: 'POST', put: 'PUT', patch: 'PATCH', del: 'DELETE' }[m[1]] : (m[2] || m[3]);
      // The call's own text, to its closing bracket.
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < src.length && depth) { if (src[i] === '(') depth += 1; else if (src[i] === ')') depth -= 1; i += 1; }
      const args = src.slice(start, i - 1);
      for (const lit of args.matchAll(/`(\/[^`]*)`|"(\/[^"]*)"/g)) {
        const raw = lit[1] || lit[2];
        // A ${…} inside the path stands for one value: a number will do for the check.
        const url = raw.replace(/\$\{[^}]*\}/g, (expr, at) => (raw[at - 1] === '?' || raw[at - 1] === '&' || raw.slice(0, at).includes('?') ? '' : '1'));
        found.push({ file: path.relative(path.join(__dirname, '..'), file), method, url: url.replace(/\?$/, '') });
      }
    }
  }
  return found;
}

describe('every call in the source has a route on the server', () => {
  test('paths and methods', () => {
    const calls = callsInSource();
    assert.ok(calls.length > 40, `found ${calls.length} calls`);
    // The Go server's own sign-in (pedshub-go docs/signin.md) has routes the
    // Python backend never had, so they are not in its openapi.json: listed
    // here by name, each one, rather than let through by pattern.
    // The sign-in settings (src/app/(app)/security.tsx) are the Go server's
    // /auth/me/... routes (pedshub-go internal/server/signin.go).
    const goOnly = new Set(['POST /auth/signin/qr/inspect', 'POST /auth/signin/qr/answer',
      'GET /auth/me/signin', 'POST /auth/me/email', 'POST /auth/me/email/verify', 'POST /auth/me/password',
      'POST /auth/me/totp', 'POST /auth/me/totp/verify', 'DELETE /auth/me/totp', 'POST /auth/me/recovery-codes',
      'DELETE /auth/me/passkeys/1', 'POST /auth/me/confirm', 'POST /auth/me/confirm/send',
      // Confirming it's you with a passkey, on an iPhone (pedshub-go internal/signin/stepup.go).
      'POST /auth/me/confirm/passkey', 'POST /auth/me/confirm/passkey/1',
      // Passkeys added in the app on an iPhone, and renamed.
      'POST /auth/me/passkeys', 'POST /auth/me/passkeys/1', 'PATCH /auth/me/passkeys/1',
      // Delete my account (pedshub-go docs/signin.md "Deleting your account").
      'POST /auth/me/delete',
      // Recent searches, kept with the account (pedshub-go docs/search-history.md).
      'GET /me/search-history', 'POST /me/search-history', 'DELETE /me/search-history', 'DELETE /me/search-history/1',
      // AI Mode's pinned chats (pedshub-go docs/ai-mode.md "Threads", migration 0022).
      'PUT /ai/conversations/1/pin', 'DELETE /ai/conversations/1/pin',
      // The daily practice notification, and the phone's version for the
      // update notification (pedshub-go docs/daily-practice.md,
      // docs/update-notify.md).
      'POST /me/daily-practice/start', 'POST /me/push-devices']);
    const bad = calls.filter((c) => !route(c.method, c.url) && !goOnly.has(`${c.method} ${c.url}`)).map((c) => `${c.file}: ${c.method} ${c.url}`);
    assert.deepEqual(bad, []);
  });
});
