// Real drawings from the bank (tests/fixtures/bank-svgs: 21 SVGs copied from
// the live store — the three calculus articles', the congenital-anomalies
// figure the owner saw fail in search and the one that replaced it, flashcard
// pictures, the figures/ diagrams coloured by a <style> block, the largest
// and the smallest) loaded the way every screen loads one: its address as
// that screen writes it (lib/api uploadUrl), fetched by lib/svgFetch (the
// one place a drawing is fetched, through Picture's useSvg), made drawable
// (lib/figure phoneSvg), and parsed by react-native-svg's own parser as
// SvgXml and SvgCss do.
//
// The stand-in server answers as pedshub.com does (Go /uploads behind nginx):
// the sign-in token required, the file as it is stored, image/svg+xml, the
// SVG sandbox policy, private and never cached; 404 for a file the reader may
// not have (pedshub-go internal/uploads: a library picture no readable
// article shows).
require('./ts-hook.cjs');
const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const api = require('../src/lib/api.ts');
const { fetchSvg, SvgFetchError } = require('../src/lib/svgFetch.ts');
const { phoneSvg } = require('../src/lib/figure.ts');
const { parseXml, parseCss } = require('./rn-svg.cjs');

const DIR = path.join(__dirname, 'fixtures', 'bank-svgs');
const SERVER = 'https://pedshub.test';
const TOKEN = 'the-access-token';
// A stored path from a fixture's name: media_cards_x.svg -> media/cards/x.svg.
const stored = (file) => file.replace(/^(media|figures)_(cards_)?/, (_, top, cards) => `${top}/${cards ? 'cards/' : ''}`);
const BANK = fs.readdirSync(DIR).filter((f) => f.endsWith('.svg')).map((f) => ({ key: stored(f), bytes: fs.readFileSync(path.join(DIR, f)) }));
const files = new Map(BANK.map((f) => [f.key, f.bytes]));

// The search screen's failing picture (media_assets 4390): still linked to
// congenital-anomalies in article_media, so search lists it, but no article
// shows it any more (6946 took its place in the text), so /uploads refuses it.
const REFUSED = 'media/3721750a33ad43ab9ad5eb08bc182159.svg';

let asked;
before(() => {
  api.configure(SERVER, { access: TOKEN, refresh: '' }, () => {}, () => {});
  global.fetch = async (url, init = {}) => {
    const u = new URL(url);
    asked.push(u.pathname + u.search);
    const auth = (init.headers || {}).Authorization;
    const key = decodeURIComponent(u.pathname.replace(/^\/uploads\//, ''));
    const json = (status, detail) => new Response(JSON.stringify({ detail }), { status, headers: { 'Content-Type': 'application/json' } });
    if (u.origin !== SERVER || !u.pathname.startsWith('/uploads/')) return json(404, 'Not Found');
    if (auth !== `Bearer ${TOKEN}`) return json(401, 'Could not validate credentials');
    const w = u.searchParams.get('w');
    if (w && w !== '256' && w !== '640') return json(400, 'Width must be one of 256, 640');
    if (key === REFUSED || !files.has(key)) return json(404, 'File not found');
    // A drawing has no smaller copy: ?w= sends the original.
    return new Response(files.get(key), { status: 200, headers: {
      'Content-Type': 'image/svg+xml', 'Content-Length': String(files.get(key).length),
      'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  };
});

// Every screen that shows a drawing, and the address it hands on (the
// component that loads it, then uploadUrl's arguments).
const SCREENS = {
  'article figure (Markdown → AuthImage)': (key) => api.uploadUrl(`/uploads/${key}`),
  'AI Mode answer picture (Markdown → AuthImage)': (key) => api.uploadUrl(`/uploads/${key}`),
  'search result picture (AuthImage)': (key) => api.uploadUrl(key),
  'question picture in a sitting (AuthImage, attempt)': (key) => api.uploadUrl(key, 501),
  'explanation picture in results (AuthImage, attempt)': (key) => api.uploadUrl(key, 501),
  'flashcard picture (AuthImage)': (key) => api.uploadUrl(key),
  'flashcard image occlusion (OcclusionImage)': (key) => api.uploadUrl(key),
  'figure viewer (Stage)': (key) => api.uploadUrl(key, null),
  'viewer strip (Thumb)': (key) => api.uploadUrl(key, null),
  'a full address in a text': (key) => api.uploadUrl(`${SERVER}/uploads/${key}`),
};

describe('every real drawing loads and parses on every screen', () => {
  for (const [screen, address] of Object.entries(SCREENS)) {
    test(screen, async () => {
      for (const { key, bytes } of BANK) {
        if (key === REFUSED) continue;
        asked = [];
        const text = await fetchSvg(address(key));
        assert.equal(text, bytes.toString('utf8'), `${key}: the file as stored`);
        const drawn = phoneSvg(text);
        const xml = parseXml(drawn);
        assert.equal(xml?.tag, 'svg', `${key}: SvgXml parses it`);
        assert.ok(xml.children.length > 0, `${key}: and finds something to draw`);
        if (/<style[\s>]/.test(drawn)) assert.equal(parseCss(drawn)?.tag, 'svg', `${key}: SvgCss parses it`);
        assert.equal(asked.length, 1, `${key}: asked for once`);
      }
    });
  }
});

describe('what the drawings are', () => {
  test('the set covers the cases', () => {
    assert.ok(BANK.length >= 20);
    const texts = BANK.map((f) => f.bytes.toString('utf8'));
    assert.ok(texts.some((t) => t.startsWith("<?xml version='1.0'")), "an XML declaration in single quotes");
    assert.ok(texts.some((t) => /<style[\s>]/.test(t)), 'a <style> block');
    assert.ok(BANK.some((f) => f.key.startsWith('media/cards/')), 'a flashcard picture');
    assert.ok(BANK.some((f) => f.bytes.length > 100_000), 'one over 100 kB');
    for (const calculus of ['media/4971b456ce164c90ab8584c88967a289.svg', 'media/c742d5e7156247d18a0166171a8f8c89.svg', 'media/5f991155a7754476bcd27710a37c98cd.svg']) {
      assert.ok(files.has(calculus), calculus);
    }
  });
  test('the parser is not a pass-through: what it can\'t read gives nothing to draw', () => {
    const drawable = (x) => { try { return parseXml(x)?.tag === 'svg'; } catch { return false; } };
    assert.equal(drawable('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>'), true);
    assert.equal(drawable('<svg><g></svg>'), false);
    assert.equal(drawable('no drawing at all'), false);
  });
});

describe('a drawing that can\'t be had is a failure with its reason, never a blank', () => {
  test('refused by the server (the search picture no article shows): 404', async () => {
    await assert.rejects(fetchSvg(api.uploadUrl(REFUSED)), (e) => e instanceof SvgFetchError && e.status === 404);
  });
  test('asked for again past any copy of the failed one', async () => {
    asked = [];
    await fetchSvg(api.uploadUrl('media/1264ca67e967469787c72b04ce2c66ba.svg'), 2);
    assert.deepEqual(asked, ['/uploads/media/1264ca67e967469787c72b04ce2c66ba.svg?_retry=2']);
  });
  test('no answer, and an answer with no drawing in it', async () => {
    const real = global.fetch;
    try {
      global.fetch = async () => { throw new TypeError('Network request failed'); };
      await assert.rejects(fetchSvg(api.uploadUrl('media/x.svg')), (e) => e instanceof SvgFetchError && e.status === 0);
      global.fetch = async () => new Response('', { status: 200 });
      await assert.rejects(fetchSvg(api.uploadUrl('media/x.svg')), SvgFetchError);
      global.fetch = async () => new Response('<html>a proxy page</html>', { status: 200 });
      await assert.rejects(fetchSvg(api.uploadUrl('media/x.svg')), SvgFetchError);
    } finally {
      global.fetch = real;
    }
  });
  test('the token goes only to this server\'s /uploads', async () => {
    const real = global.fetch;
    const seen = [];
    try {
      global.fetch = async (url, init) => { seen.push([url, init.headers]); return new Response('<svg/>', { status: 200 }); };
      await fetchSvg('https://elsewhere.example/x.svg');
      await fetchSvg(api.uploadUrl('media/x.svg'));
      assert.deepEqual(seen.map(([, h]) => h), [{}, { Authorization: `Bearer ${TOKEN}` }]);
    } finally {
      global.fetch = real;
    }
  });
});

describe('one way to load a drawing', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  test('only lib/svgFetch fetches one; every component goes through Picture\'s useSvg', () => {
    for (const p of ['src/components/Picture.tsx', 'src/components/Figure.tsx', 'src/components/CardFaces.tsx', 'src/components/Markdown.tsx']) {
      assert.doesNotMatch(read(p), /\bfetch\(/, `${p} fetches nothing itself`);
    }
    assert.match(read('src/components/Picture.tsx'), /fetchSvg\(uri, tries\)/);
    assert.match(read('src/components/Figure.tsx'), /useSvg\(vector \? uri : ""\)/);
    assert.match(read('src/components/CardFaces.tsx'), /useSvg\(svg \? uri : ""\)/);
  });
  test('and each says so when it fails, with Try again (the page, the viewer, an occlusion card)', () => {
    assert.match(read('src/components/Picture.tsx'), /if \(failed\) return <Unavailable style=\{box\} onRetry=\{retry\} \/>/);
    assert.match(read('src/components/Figure.tsx'), /vector && svg\.failed \? <Unavailable/);
    assert.match(read('src/components/CardFaces.tsx'), /svg && drawing\.failed\) return <Unavailable/);
  });
});
