// The Listen player's engine (src/lib/listen/engine.ts) through every case
// the website's own player is tested on (frontend/src/components/listen/
// ListenPlayer.test.jsx), and the app's own: a native queue that moves on by
// itself, the lock screen's buttons, one more piece in the background, a
// request with no answer, a dropped connection, a call. A fake driver stands
// in for the native module, a fake API for the server, a fake clock for time.
require('./ts-hook.cjs');
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const apiModule = require('../src/lib/api.ts');
const { ApiError } = apiModule;
const maps = require('../src/lib/listen/maps.ts');
const {
  createEngine, NO_ANSWER_RETRY_MS, PREPARING_MS, PREVIOUS_RESTART_S, SKIP_SECONDS, WAITING_RETRY_MS,
} = require('../src/lib/listen/engine.ts');

const ORDER = [{ id: 'intro', title: 'Kawasaki disease' }, { id: 'a', title: 'Diagnosis' }, { id: 'b', title: 'Management' }];
const COUNTS = { intro: 1, a: 2, b: 1 };

// Section maps, text only: intro one piece of 150 characters (ten seconds at
// fifteen a second), a two pieces (10 s and 20 s), b one short piece.
const mapPiece = (chars) => ({ chars, words: [[0, 5, 0, 'Hello']], sentences: [[0, 5, 'text', null]], times: null, duration: null });
const MAPS = { intro: [mapPiece(150)], a: [mapPiece(150), mapPiece(300)], b: [mapPiece(30)] };

const flush = async (n = 12) => { for (let i = 0; i < n; i += 1) await new Promise((done) => setImmediate(done)); };

/** A clock the test moves by hand. */
function fakeTimers() {
  let now = 0;
  let id = 0;
  const due = new Map();
  return {
    setTimeout: (fn, ms) => { id += 1; due.set(id, { at: now + ms, fn }); return id; },
    clearTimeout: (t) => { due.delete(t); },
    now: () => now,
    async advance(ms) {
      const until = now + ms;
      for (;;) {
        const next = [...due.entries()].sort((a, b) => a[1].at - b[1].at).find(([, t]) => t.at <= until);
        if (!next) break;
        due.delete(next[0]);
        now = next[1].at;
        next[1].fn();
        await flush();
      }
      now = until;
      await flush();
    },
  };
}

/** The native module, as the engine sees it: it records, and the test plays its events. */
function fakeDriver() {
  const listeners = {};
  const d = {
    calls: [],
    queue: [],
    current: null,
    time: 0,
    duration: 0,
    playing: false,
    startAnswer: { playing: true },
    addListener(event, fn) { (listeners[event] ||= new Set()).add(fn); return { remove: () => listeners[event].delete(fn) }; },
    emit(event, payload) { listeners[event]?.forEach((fn) => fn(payload)); },
    async start(clips, offset, options) {
      d.calls.push(['start', clips.map((c) => c.id), offset, options]);
      d.queue = clips.slice(1);
      d.current = clips[0];
      d.time = offset;
      d.playing = d.startAnswer.playing;
      return d.startAnswer;
    },
    append(clip) { d.calls.push(['append', clip.id]); d.queue.push(clip); },
    play() { d.calls.push(['play']); d.playing = true; },
    pause() { d.calls.push(['pause']); d.playing = false; },
    stop() { d.calls.push(['stop']); d.current = null; d.queue = []; },
    async seek(s) { d.calls.push(['seek', s]); d.time = s; },
    setRate(r) { d.calls.push(['rate', r]); },
    setMuted(m) { d.calls.push(['muted', m]); },
    updateNowPlaying(p) { d.calls.push(['nowPlaying', p]); },
    position() { return { id: d.current?.id ?? null, time: d.time, duration: d.duration, playing: d.playing }; },
    unlock() {},
    /** The current clip played to its end: the next queued one, or the end of the queue. */
    end() {
      const previous = d.current?.id ?? null;
      d.current = d.queue.shift() || null;
      d.time = 0;
      d.emit('onClip', { id: d.current?.id ?? null, previousId: previous });
    },
    started: () => d.calls.filter((c) => c[0] === 'start').map((c) => c[1][0]),
    appended: () => d.calls.filter((c) => c[0] === 'append').map((c) => c[1]),
  };
  return d;
}

let posts;
let gets;
let pieceAnswer;
function fakeApi() {
  posts = [];
  gets = [];
  pieceAnswer = (url) => {
    const [, section, index] = url.match(/sections\/([^/]+)\/pieces\/(\d+)/);
    return { count: COUNTS[section], url: `/listen/audio/${section}${index}`, key: `${section}${index}`, content_type: 'audio/mpeg' };
  };
  const api = {
    post: async (url, body) => {
      posts.push([url, body]);
      if (url.endsWith('/prepare')) return { queued: true };
      if (url.endsWith('/timing')) return { times: null };
      return pieceAnswer(url);
    },
  };
  apiModule.api.get = async (url) => {
    gets.push(url);
    const m = url.match(/sections\/([^/]+)\/map$/);
    if (m) return { count: MAPS[m[1]].length, pieces: MAPS[m[1]].map((p) => ({ ...p })) };
    return {};
  };
  return api;
}

function make(extra = {}) {
  const driver = fakeDriver();
  const timers = fakeTimers();
  const api = fakeApi();
  const sections = [];
  const positions = [];
  const downloads = [];
  const forgotten = [];
  let online = true;
  let appBehind = false;
  const onlineListeners = new Set();
  const engine = createEngine({
    articleId: 50,
    articleTitle: 'Kawasaki disease',
    order: ORDER,
    startAt: 0,
    speed: 1,
    driver,
    api,
    timers,
    clips: {
      clipFile: async (key, url) => { downloads.push(url); return `file:///cache/listen/${key}.mp3`; },
      forgetClip: (key) => forgotten.push(key),
    },
    appActive: () => !(extra.background || appBehind),
    isOnline: () => online,
    onOnlineChange: (fn) => { onlineListeners.add(fn); return () => onlineListeners.delete(fn); },
    onSection: (id) => sections.push(id),
    onPosition: (p) => positions.push(p),
    ...extra,
  });
  return {
    engine, driver, timers, sections, positions, downloads, forgotten,
    setOnline(v) { online = v; onlineListeners.forEach((fn) => fn()); },
    /** The app behind (the phone locked, another app) or back in front, as useArticleListen tells the engine. */
    behind(v) { appBehind = v; if (v) engine.background(); else engine.foreground(); },
    pieces: () => posts.filter(([u]) => /\/pieces\/\d+$/.test(u)).map(([u]) => u.replace(/^.*sections\//, '').replace('/pieces/', ':')),
  };
}

const status = (t) => t.engine.getState().status;

beforeEach(() => { maps.resetMaps(); });

describe('the website\'s player cases', () => {
  test('asks for the first piece of where it starts and plays it; the next is asked for while it plays', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    assert.deepEqual(t.driver.started(), ['a:0']);
    assert.equal(posts[0][0], '/listen/articles/50/sections/a/pieces/0');
    assert.deepEqual(t.downloads[0], '/listen/audio/a0');
    assert.deepEqual(t.sections, ['a']);
    assert.equal(status(t), 'playing');
    assert.deepEqual(t.engine.getState().at, { section: 1, piece: 0 });
    // The next piece is asked for, and queued behind it.
    assert.ok(t.pieces().includes('a:1'));
    assert.deepEqual(t.driver.appended(), ['a:1']);
  });

  test('goes on to the next piece, then the next section, and says when it is done', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    t.driver.end(); // a:0 → a:1, played by the queue itself
    await flush();
    assert.deepEqual(t.engine.getState().at, { section: 1, piece: 1 });
    assert.deepEqual(t.driver.started(), ['a:0'], 'no new start: the queue moved on by itself');
    assert.deepEqual(t.driver.appended(), ['a:1', 'b:0']);
    t.driver.end(); // a:1 → b:0
    await flush();
    assert.deepEqual(t.sections, ['a', 'b']);
    t.driver.end(); // the end
    await flush();
    assert.equal(status(t), 'done');
    assert.equal(t.sections[t.sections.length - 1], null);
    assert.equal(t.positions[t.positions.length - 1], null);
  });

  test('moves between sections with previous and next; next stops at the last', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    t.engine.next();
    await flush();
    assert.deepEqual(t.driver.started(), ['a:0', 'b:0']);
    t.engine.next();
    await flush();
    assert.deepEqual(t.driver.started(), ['a:0', 'b:0'], 'nothing after the last section');
    t.engine.previous();
    await flush();
    assert.deepEqual(t.driver.started(), ['a:0', 'b:0', 'a:0']);
  });

  test('previous restarts the section when a few seconds into it', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    t.driver.time = 4;
    t.engine.previous();
    await flush();
    assert.deepEqual(t.driver.started(), ['a:0', 'a:0']);
    t.driver.time = 1;
    t.engine.previous();
    await flush();
    assert.deepEqual(t.driver.started(), ['a:0', 'a:0', 'intro:0']);
  });

  test('says it is preparing only after a quarter of a second', async () => {
    const t = make();
    let answer;
    pieceAnswer = () => new Promise((done) => { answer = done; });
    t.engine.start();
    await flush();
    await t.timers.advance(PREPARING_MS - 50);
    assert.equal(t.engine.getState().preparing, false);
    await t.timers.advance(100);
    assert.equal(t.engine.getState().preparing, true);
    assert.equal(t.engine.getState().played, false, 'nothing played yet: "Preparing audio…"');
    answer({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    await flush();
    assert.equal(status(t), 'playing');
    assert.equal(t.engine.getState().preparing, false);
  });

  test('shows the site\'s words for a refusal, and tries again', async () => {
    const t = make();
    pieceAnswer = () => { throw new ApiError(503, 'listen_off'); };
    t.engine.start();
    await flush();
    assert.equal(status(t), 'error');
    assert.equal(t.engine.getState().problem, 'error_off');
    pieceAnswer = () => { throw new ApiError(502, 'listen_failed'); };
    t.engine.retry();
    await flush();
    assert.equal(t.engine.getState().problem, 'error_failed');
    pieceAnswer = () => ({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    t.engine.toggle(); // Play, from an error: the same place again
    await flush();
    assert.equal(status(t), 'playing');
    assert.deepEqual(t.driver.started(), ['intro:0']);
  });

  test('sets the speed, and hands it on', async () => {
    const spoken = [];
    const t = make({ speed: 1.25, onSpeed: (s) => spoken.push(s) });
    t.engine.start();
    await flush();
    assert.equal(t.driver.calls.find((c) => c[0] === 'start')[3].rate, 1.25);
    t.engine.changeSpeed(1.75);
    assert.deepEqual(t.driver.calls.filter((c) => c[0] === 'rate'), [['rate', 1.75]]);
    assert.deepEqual(spoken, [1.75]);
    assert.equal(t.engine.getState().speed, 1.75);
  });

  test('pauses, plays, and stops for good when destroyed', async () => {
    const t = make();
    t.engine.start();
    await flush();
    t.engine.toggle();
    assert.equal(status(t), 'paused');
    assert.ok(t.driver.calls.some((c) => c[0] === 'pause'));
    t.engine.toggle();
    assert.equal(status(t), 'playing');
    assert.ok(t.driver.calls.some((c) => c[0] === 'play'));
    t.engine.destroy();
    assert.ok(t.driver.calls.some((c) => c[0] === 'stop'));
    t.driver.end();
    await flush();
    assert.notEqual(status(t), 'done', 'events after the end are not its');
  });

  test('follows a new section once, not every piece of it', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    t.driver.end();
    await flush();
    assert.deepEqual(t.sections, ['a']);
  });

  test('skips a section with nothing to say', async () => {
    const t = make();
    pieceAnswer = (url) => (url.includes('/intro/') ? { count: 0, url: null, key: null } : { count: 1, url: '/listen/audio/a0', key: 'a0' });
    t.engine.start();
    await flush();
    assert.deepEqual(t.driver.started(), ['a:0']);
  });
});

describe('moving about', () => {
  test('a seek bar the length of the section; dragging moves the highlight, letting go plays from there', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    assert.equal(Math.round(t.engine.getState().place.total), 30);
    t.positions.length = 0;
    t.engine.preview(15);
    assert.deepEqual(t.positions[0], { section: 1, sectionId: 'a', piece: 1, time: 5, duration: 0, playing: false, preview: true });
    assert.equal(t.engine.getState().dragging, 15);
    t.engine.commit(15);
    await flush();
    assert.deepEqual(t.driver.calls.filter((c) => c[0] === 'start').pop().slice(1, 3), [['a:1'], 5]);
    assert.equal(t.engine.getState().dragging, null);
  });

  test('a seek inside the clip playing is a seek, not a new start', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    await t.engine.goTo(1, 4);
    assert.deepEqual(t.driver.calls.filter((c) => c[0] === 'seek'), [['seek', 4]]);
    assert.deepEqual(t.driver.started(), ['a:0']);
  });

  test('skips ten seconds across a piece and into the next section and back', async () => {
    const t = make();
    t.engine.start();
    await flush();
    await t.engine.skip(10);
    await flush();
    assert.deepEqual(t.driver.started(), ['intro:0', 'a:0']);
    assert.deepEqual(t.engine.getState().at, { section: 1, piece: 0 });
    await t.engine.skip(-10);
    await flush();
    assert.deepEqual(t.driver.started(), ['intro:0', 'a:0', 'intro:0']);
    // Back from 0 in the first section: its start.
    t.driver.time = 0;
    await t.engine.skip(-10);
    await flush();
    assert.equal(t.driver.calls.filter((c) => c[0] === 'seek').pop()[1], 0);
  });

  test('a tap on a sentence: the same clip seeks and plays, another piece starts there', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    t.engine.toggle(); // paused
    t.engine.jump(1, 0, 3);
    await flush();
    assert.deepEqual(t.driver.calls.filter((c) => c[0] === 'seek').pop(), ['seek', 3]);
    assert.equal(status(t), 'playing');
    t.engine.jump(1, 1, 2);
    await flush();
    assert.deepEqual(t.driver.calls.filter((c) => c[0] === 'start').pop().slice(1, 3), [['a:1'], 2]);
  });

  test('asks for a clip\'s timings in the background when it has none', async () => {
    const t = make();
    pieceAnswer = () => ({ count: 1, url: '/listen/audio/intro0', key: 'intro0', timing: true });
    t.engine.start();
    await flush();
    assert.ok(posts.some(([u]) => u === '/listen/articles/50/sections/intro/pieces/0/timing'));
  });

  test('timings that come with the piece are kept on its map', async () => {
    const t = make();
    pieceAnswer = () => ({ count: 1, url: '/listen/audio/intro0', key: 'intro0', times: [[0, 0.3]], duration: 9 });
    t.engine.start();
    await flush();
    assert.equal(maps.mapNow(50, 'intro').pieces[0].duration, 9);
    assert.equal(Math.round(t.engine.getState().place.total), 9);
  });
});

describe('the rest of the article', () => {
  test('is asked for on Play, in reading order from where the listener starts', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    assert.deepEqual(posts.find(([u]) => u.endsWith('/prepare')), ['/listen/articles/50/prepare', { sections: ['intro', 'a', 'b'], start: 'a' }]);
  });

  test('waits quietly when the voice\'s limit or credit is reached, and asks again after half a minute, not before', async () => {
    const t = make();
    pieceAnswer = () => { throw new ApiError(503, 'listen_paused'); };
    t.engine.start();
    await flush();
    assert.equal(status(t), 'waiting');
    assert.equal(t.engine.getState().problem, '');
    await t.timers.advance(PREPARING_MS);
    assert.equal(t.engine.getState().preparing, true, '"The rest of the article is being prepared…", quietly');
    const asked = t.pieces().length;
    pieceAnswer = () => ({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    await t.timers.advance(WAITING_RETRY_MS - PREPARING_MS - 1);
    assert.equal(t.pieces().length, asked, 'nothing asked before the 30 s are up');
    await t.timers.advance(1);
    assert.ok(t.pieces().length > asked);
    assert.equal(status(t), 'playing');
  });

  test('the timers are the values docs/limits.md gives (App: Listen A1–A4, A8, A9)', () => {
    const follow = require('../src/lib/listen/follow.ts');
    assert.equal(PREPARING_MS, 250);
    assert.equal(WAITING_RETRY_MS, 30_000);
    assert.equal(PREVIOUS_RESTART_S, 3);
    assert.equal(SKIP_SECONDS, 10);
    assert.equal(NO_ANSWER_RETRY_MS, 2000);
    assert.equal(follow.RESUME_AFTER_MS, 1500);
    assert.equal(follow.BAND_AIM, 0.25);
    assert.equal(follow.BAND_MIN, 80);
    assert.equal(follow.CHECK_MS, 250);
  });
});

describe('the app\'s own', () => {
  test('the native queue moves on: `at` follows without a new request', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    const asked = t.pieces().length;
    t.driver.end();
    await flush();
    assert.deepEqual(t.engine.getState().at, { section: 1, piece: 1 });
    assert.equal(t.pieces().filter((p) => p === 'a:1').length, 1, 'a:1 was asked for once, ahead of time');
    assert.ok(t.pieces().length >= asked);
  });

  test('a clip ready after its turn has gone is not queued', async () => {
    const t = make({ startAt: 1 });
    let late;
    pieceAnswer = (url) => (url.includes('/a/pieces/1')
      ? new Promise((done) => { late = () => done({ count: 2, url: '/listen/audio/a1', key: 'a1' }); })
      : { count: COUNTS[url.match(/sections\/([^/]+)/)[1]], url: '/listen/audio/x', key: url.replace(/\W/g, '') });
    t.engine.start();
    await flush();
    t.engine.next(); // to b, before a:1 has come
    await flush();
    late();
    await flush();
    assert.ok(!t.driver.appended().includes('a:1'));
  });

  test('a jump while an old next piece is still being made queues the new next at once', async () => {
    const t = make({ startAt: 1 });
    pieceAnswer = (url) => (url.includes('/a/pieces/1')
      ? new Promise(() => {}) // never comes
      : { count: COUNTS[url.match(/sections\/([^/]+)/)[1]], url: '/listen/audio/x', key: url.replace(/\W/g, '') });
    t.engine.start();
    await flush();
    assert.ok(t.pieces().includes('a:1'));
    t.engine.jump(0, 0, 0); // back to intro: its next is a:0, already here
    await flush();
    assert.equal(t.driver.started().pop(), 'intro:0');
    assert.deepEqual(t.driver.appended(), ['a:0']);
  });

  test('in the background, one more piece is queued ahead', async () => {
    const t = make({ startAt: 1, background: true });
    t.engine.start();
    await flush();
    assert.deepEqual(t.driver.appended(), ['a:1', 'b:0']);
  });

  test('a piece request with no answer at all is asked again once, two seconds later', async () => {
    const t = make();
    let tries = 0;
    pieceAnswer = () => { tries += 1; if (tries === 1) throw new ApiError(0, 'No connection — check your network'); return { count: 1, url: '/listen/audio/intro0', key: 'intro0' }; };
    t.engine.start();
    await flush();
    assert.equal(tries, 1);
    assert.equal(status(t), 'loading');
    await t.timers.advance(NO_ANSWER_RETRY_MS - 1);
    assert.equal(tries, 1, 'not before the 2 s');
    await t.timers.advance(1);
    assert.equal(t.pieces().filter((p) => p === 'intro:0').length, 2);
    assert.equal(status(t), 'playing');
  });

  test('a second no-answer is the error, and the connection back tries again by itself', async () => {
    const t = make();
    pieceAnswer = () => { throw new ApiError(0, 'No connection — check your network'); };
    t.engine.start();
    await flush();
    await t.timers.advance(NO_ANSWER_RETRY_MS);
    assert.equal(status(t), 'error');
    assert.equal(t.engine.getState().problem, 'error_failed');
    pieceAnswer = () => ({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    t.setOnline(true);
    await flush();
    assert.equal(status(t), 'playing');
  });

  test('an error that was the server is not retried by a reconnect', async () => {
    const t = make();
    pieceAnswer = () => { throw new ApiError(502, 'listen_failed'); };
    t.engine.start();
    await flush();
    const asked = t.pieces().length;
    t.setOnline(true);
    await flush();
    assert.equal(t.pieces().length, asked);
    assert.equal(status(t), 'error');
  });

  test('a clip the phone cannot play is forgotten, so Try again downloads it afresh', async () => {
    const t = make();
    t.engine.start();
    await flush();
    t.driver.emit('onError', { id: 'intro:0', message: 'Cannot Open' });
    await flush();
    assert.equal(status(t), 'error');
    assert.deepEqual(t.forgotten, ['intro0']);
    t.engine.retry();
    await flush();
    assert.equal(t.pieces().filter((p) => p === 'intro:0').length, 2);
  });

  test('a call or a route change pauses; the system resuming plays', async () => {
    const t = make();
    t.engine.start();
    await flush();
    t.driver.emit('onInterruption', { phase: 'began', resumed: false });
    assert.equal(status(t), 'paused');
    t.driver.emit('onState', { playing: true, buffering: false });
    assert.equal(status(t), 'playing');
    t.driver.emit('onRoute', { reason: 'unplugged' });
    assert.equal(status(t), 'paused');
  });

  test('another screen over the article pauses it; a piece on its way is then not played', async () => {
    const t = make();
    let answer;
    pieceAnswer = () => new Promise((done) => { answer = done; });
    t.engine.start();
    await flush();
    t.engine.hold();
    answer({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    await flush();
    assert.equal(status(t), 'paused');
    assert.deepEqual(t.driver.started(), []);
    t.engine.toggle(); // Play on the way back
    await flush();
    assert.deepEqual(t.driver.started(), ['intro:0']);
  });

  test('the lock screen\'s buttons: next, previous, skips and a scrub in the section', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    t.driver.emit('onRemote', { command: 'seekTo', seconds: 12 });
    await flush();
    assert.deepEqual(t.driver.calls.filter((c) => c[0] === 'start').pop().slice(1, 3), [['a:1'], 2]);
    t.driver.emit('onRemote', { command: 'next' });
    await flush();
    assert.equal(t.driver.started().pop(), 'b:0');
    t.driver.emit('onRemote', { command: 'skipBackward', seconds: 10 });
    await flush();
    assert.equal(t.engine.getState().at.section, 1, 'ten seconds back from the top of b is in a');
    // Ten seconds back from b's start is 20 s into a: its second piece, so
    // Previous restarts a (W22), not the section before it.
    assert.deepEqual(t.engine.getState().at, { section: 1, piece: 1 });
    t.driver.emit('onRemote', { command: 'previous' });
    await flush();
    assert.equal(t.driver.started().pop(), 'a:0');
    // At a's first piece and under 3 s in: the section before.
    t.driver.time = PREVIOUS_RESTART_S - 1;
    t.driver.emit('onRemote', { command: 'previous' });
    await flush();
    assert.equal(t.driver.started().pop(), 'intro:0');
  });

  test('the lock screen\'s Play after the end starts again from the top', async () => {
    const t = make({ startAt: 2 });
    t.engine.start();
    await flush();
    t.driver.end();
    await flush();
    assert.equal(status(t), 'done');
    t.driver.emit('onRemote', { command: 'play' });
    await flush();
    assert.equal(t.driver.started().pop(), 'intro:0');
  });

  test('the lock screen is told the section\'s start and length for each clip', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    const start = t.driver.calls.find((c) => c[0] === 'start');
    assert.equal(start[1][0], 'a:0');
    t.driver.end();
    await flush();
    const told = t.driver.calls.filter((c) => c[0] === 'nowPlaying').pop()[1];
    assert.equal(told.id, 'a:1');
    assert.equal(Math.round(told.sectionStart), 10);
    assert.equal(Math.round(told.sectionTotal), 30);
    assert.equal(told.canNext, true);
  });

  test('a browser that will not play without a tap: paused, not failed', async () => {
    const t = make();
    t.driver.startAnswer = { playing: false };
    t.engine.start();
    await flush();
    assert.equal(status(t), 'paused');
  });

  test('a queue that runs dry while the next piece is still being made plays it when it comes', async () => {
    const t = make({ startAt: 1 });
    let late;
    pieceAnswer = (url) => (url.includes('/a/pieces/1')
      ? new Promise((done) => { late = () => done({ count: 2, url: '/listen/audio/a1', key: 'a1' }); })
      : { count: 2, url: '/listen/audio/a0', key: 'a0' });
    t.engine.start();
    await flush();
    t.driver.end(); // a:0 ends, nothing queued yet
    await flush();
    assert.equal(status(t), 'loading');
    late();
    await flush();
    assert.equal(t.driver.started().pop(), 'a:1');
    assert.equal(status(t), 'playing');
  });
});

describe('the end, the background and the lock screen\'s Play', () => {
  /** Played to the end of the article from its last section. */
  async function toTheEnd() {
    const t = make({ startAt: 2 });
    t.engine.start();
    await flush();
    t.driver.end();
    await flush();
    assert.equal(status(t), 'done');
    assert.equal(t.positions[t.positions.length - 1], null, 'the light put out');
    return t;
  }

  test('at the end nothing is lit again: not on coming back to the front, not by a late map or timing (W13)', async () => {
    const t = await toTheEnd();
    const told = t.positions.length;
    const nowPlaying = t.driver.calls.filter((c) => c[0] === 'nowPlaying').length;
    t.behind(true);
    t.behind(false);
    maps.updatePiece(50, 'b', 0, { times: [[0, 1]], duration: 2 });
    t.engine.tick();
    await flush();
    assert.equal(t.positions.length, told, 'no position after the end');
    assert.equal(t.driver.calls.filter((c) => c[0] === 'nowPlaying').length, nowPlaying, 'the lock screen is not told of a clip either');
    assert.deepEqual(t.driver.started(), ['b:0'], 'and nothing starts');
  });

  test('the lock screen\'s Play after an error tries the same place again', async () => {
    const t = make({ startAt: 1 });
    pieceAnswer = () => { throw new ApiError(502, 'listen_failed'); };
    t.engine.start();
    await flush();
    assert.equal(status(t), 'error');
    const asked = t.pieces().length;
    pieceAnswer = (url) => ({ count: 2, url: '/listen/audio/x', key: url.replace(/\W/g, '') });
    t.driver.emit('onRemote', { command: 'play' });
    await flush();
    assert.ok(t.pieces().length > asked);
    assert.equal(t.driver.started().pop(), 'a:0');
    assert.equal(status(t), 'playing');
  });

  test('the lock screen\'s Play while waiting on the voice asks again at once, not after the half minute', async () => {
    const t = make();
    pieceAnswer = () => { throw new ApiError(503, 'listen_paused'); };
    t.engine.start();
    await flush();
    assert.equal(status(t), 'waiting');
    pieceAnswer = () => ({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    t.driver.emit('onRemote', { command: 'play' });
    await flush();
    assert.equal(t.driver.started().pop(), 'intro:0');
    assert.equal(status(t), 'playing');
  });

  test('the lock screen\'s Play with the queue run dry asks nothing more, and the piece plays when it comes', async () => {
    const t = make({ startAt: 1 });
    let late;
    pieceAnswer = (url) => (url.includes('/a/pieces/1')
      ? new Promise((done) => { late = () => done({ count: 2, url: '/listen/audio/a1', key: 'a1' }); })
      : { count: 2, url: '/listen/audio/a0', key: 'a0' });
    t.engine.start();
    await flush();
    t.driver.end(); // a:0 played out with a:1 still being made
    await flush();
    assert.equal(status(t), 'loading');
    const asked = t.pieces().length;
    t.driver.emit('onRemote', { command: 'play' });
    await flush();
    assert.equal(t.pieces().length, asked, 'the piece on its way is not asked for twice');
    late();
    await flush();
    assert.equal(t.driver.started().pop(), 'a:1');
    assert.equal(status(t), 'playing');
  });

  test('the lock screen\'s Play after another screen held it plays from where it was', async () => {
    const t = make();
    let answer;
    pieceAnswer = () => new Promise((done) => { answer = done; });
    t.engine.start();
    await flush();
    t.engine.hold();
    answer({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    await flush();
    assert.equal(status(t), 'paused');
    pieceAnswer = () => ({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    t.driver.emit('onRemote', { command: 'play' });
    await flush();
    assert.equal(t.driver.started().pop(), 'intro:0');
  });

  test('the lock screen\'s Pause while a piece is being made holds it: it does not play when it comes', async () => {
    const t = make();
    let answer;
    pieceAnswer = () => new Promise((done) => { answer = done; });
    t.engine.start();
    await flush();
    t.driver.emit('onRemote', { command: 'pause' });
    answer({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    await flush();
    assert.equal(status(t), 'paused');
    assert.deepEqual(t.driver.started(), []);
  });

  test('another screen opened while a new turn loads pauses the clip still playing from before', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    pieceAnswer = () => new Promise(() => {}); // the next section's piece never comes
    t.engine.next();
    await flush();
    assert.equal(status(t), 'loading');
    assert.equal(t.engine.isLive(), false);
    const pauses = t.driver.calls.filter((c) => c[0] === 'pause').length;
    t.engine.hold();
    assert.equal(t.driver.calls.filter((c) => c[0] === 'pause').length, pauses + 1, 'the old clip paused');
    assert.equal(status(t), 'paused');
  });

  test('started in front, then behind: one more piece is queued (A6); back in front it reports at once', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    assert.deepEqual(t.driver.appended(), ['a:1'], 'one ahead in front');
    t.behind(true);
    await flush();
    assert.deepEqual(t.driver.appended(), ['a:1', 'b:0'], 'two ahead behind');
    const told = t.positions.length;
    t.driver.time = 4;
    t.behind(false);
    assert.equal(t.positions.length, told + 1, 'the highlight told at once');
    assert.equal(t.positions[t.positions.length - 1].time, 4);
    assert.equal(Math.round(t.engine.getState().place.time), 4, 'and the seek bar');
  });

  test('behind, the seek bar is not moved (the screen would be drawn again for nothing); back in front it catches up', async () => {
    const t = make({ startAt: 1 });
    t.engine.start();
    await flush();
    t.behind(true);
    let changes = 0;
    const off = t.engine.subscribe(() => { changes += 1; });
    for (let s = 1; s <= 8; s += 1) {
      t.driver.time = s * 0.25;
      t.driver.emit('onPosition', { id: 'a:0', time: s * 0.25, duration: 10 });
    }
    assert.equal(changes, 0, 'no state change for four reports a second');
    assert.equal(t.engine.getState().place.time, 0);
    t.behind(false);
    assert.equal(t.engine.getState().place.time, 2);
    off();
  });

  test('a start that comes back paused (an iPhone during a call) plays when the player does, and queues the next then', async () => {
    const t = make({ startAt: 1 });
    t.driver.startAnswer = { playing: false };
    t.engine.start();
    await flush();
    assert.equal(status(t), 'paused');
    assert.equal(t.engine.getState().problem, '');
    t.driver.emit('onState', { playing: true, buffering: false });
    await flush();
    assert.equal(status(t), 'playing');
    assert.deepEqual(t.driver.appended(), ['a:1']);
  });

  test('the lock screen is handed the icon with each update, so one read after the start still shows', async () => {
    let icon = null;
    const t = make({ startAt: 1, artworkUri: () => icon });
    t.engine.start();
    await flush();
    assert.equal(t.driver.calls.find((c) => c[0] === 'start')[3].artworkUri, null);
    icon = 'file:///bundle/icon.png';
    t.driver.end();
    await flush();
    assert.equal(t.driver.calls.filter((c) => c[0] === 'nowPlaying').pop()[1].artworkUri, 'file:///bundle/icon.png');
  });

  test('the retries are timed by the clock handed over (the app\'s is native: Android holds JS timers back in the background)', async () => {
    const t = make();
    pieceAnswer = () => { throw new ApiError(503, 'listen_paused'); };
    t.engine.start();
    await flush();
    pieceAnswer = () => ({ count: 1, url: '/listen/audio/intro0', key: 'intro0' });
    // Only the fake clock moves: had the engine used the global setTimeout, nothing would come.
    await t.timers.advance(WAITING_RETRY_MS);
    assert.equal(status(t), 'playing');
  });
});

describe('one Listen app-wide (lib/listen/session)', () => {
  const { listenSession } = require('../src/lib/listen/session.ts');

  test('Listen on a second article stops the first; signing out stops the one there is', async () => {
    const first = make();
    first.engine.start();
    await flush();
    listenSession.claim('article:50', first.engine);
    assert.equal(listenSession.isActive(), true);
    const second = make();
    second.engine.start();
    await flush();
    listenSession.claim('article:51', second.engine);
    assert.ok(first.driver.calls.some((c) => c[0] === 'stop'), 'the first was stopped');
    assert.equal(listenSession.owner(), 'article:51');
    listenSession.stop();
    assert.ok(second.driver.calls.some((c) => c[0] === 'stop'));
    assert.equal(listenSession.isActive(), false);
  });

  test('signing out stops the one playing and deletes the clips (lib/session.tsx forget)', async () => {
    const { createClipStore } = require('../src/lib/listen/clipStore.ts');
    const files = new Map([['intro0.mp3', 1000], ['a0.mp3', 1000]]);
    const store = createClipStore({
      fs: {
        ensureDir() {}, exists: (n) => files.has(n), uri: (n) => `file:///cache/listen/${n}`,
        async download() {}, move() {}, remove: (n) => files.delete(n),
        list: () => [...files.entries()].map(([name, size]) => ({ name, size, modified: 0 })),
        removeAll: () => files.clear(),
      },
      server: () => 'https://pedshub.com', headers: () => ({}), renew: async () => false,
    });
    const t = make();
    t.engine.start();
    await flush();
    listenSession.claim('article:50', t.engine);
    listenSession.signOut(store.wipeClips);
    assert.ok(t.driver.calls.some((c) => c[0] === 'stop'), 'the player stopped');
    assert.equal(listenSession.isActive(), false);
    assert.equal(files.size, 0, 'every clip deleted');
    assert.equal(t.positions[t.positions.length - 1], null, 'the light out');
    // And the sign-out does it, in that order, before it says signed out.
    const source = require('fs').readFileSync(require('path').join(__dirname, '../src/lib/session.tsx'), 'utf8');
    const forget = source.slice(source.indexOf('const forget = useCallback'), source.indexOf('setSigned(false)', source.indexOf('const forget = useCallback')));
    assert.match(forget, /listenSession\.signOut\(wipeClips\)/);
  });

  test('a screen letting go of its own engine leaves another\'s alone', async () => {
    const mine = make();
    const theirs = make();
    listenSession.claim('article:1', theirs.engine);
    listenSession.release(mine.engine);
    assert.equal(listenSession.owner(), 'article:1');
    listenSession.release(theirs.engine);
    assert.equal(listenSession.isActive(), false);
  });
});
