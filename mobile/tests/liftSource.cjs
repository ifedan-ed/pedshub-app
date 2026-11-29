// What the website's own widgets computed, for the widget parity tests.
//
// Each widgets-*.test.cjs holds a piece of the app's maths to what the
// website's own widget (frontend/src/components/widgets/*.jsx) computed for
// the same inputs. It did that by lifting a named piece of that widget's
// source text (a function, a constant, a run of statements) and running it
// beside the app's, rather than retyping its formula.
//
// The website's own widgets are gone: every article widget on the site is
// the app's own component now (docs/internals/app-widgets-on-the-site.md).
// Before they were deleted, every answer each lifted piece gave, for every
// input a test asked of it, was recorded from the website's last copies
// (commit "test: record what the site's own widgets showed, before they
// go"), into tests/site-widgets/<widget>.json. The lifts here give those
// answers back. So each test still compares the app's numbers with the
// website's (the website's as they were) and fails if one moves.
//
// A number that is meant to change (a fix in the app's maths) is changed in
// the app and in its own tests; the recorded answer it no longer matches is
// then edited by hand, or its check dropped, in the same commit.
//
// siteSource(file) is the website file a test read. Its lifts (liftValue,
// liftFunction, liftArrow, liftSpan) and its text searches (match, exec,
// assertMatch) answer in the order the test asks, question by question.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const RECORD_DIR = path.join(__dirname, 'site-widgets');

// The record is JSON, with what JSON cannot hold tagged: NaN, ±Infinity, -0
// and undefined as {"$": "NaN"} and so on, a Set as {"$set": [...]}.
function decode(v) {
  if (Array.isArray(v)) return v.map(decode);
  if (v && typeof v === 'object') {
    if (Object.keys(v).length === 1 && '$set' in v) return new Set(v.$set.map(decode));
    if (Object.keys(v).length === 1 && '$' in v) return { undefined, NaN, Infinity, '-Infinity': -Infinity, '-0': -0 }[v.$];
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x)]));
  }
  return v;
}

/** The website file `file` (it was frontend/src/components/widgets/<file>), as its recorded answers. */
function siteSource(file) {
  // `answers`: each distinct answer once; `asked`: for each question (a
  // lift, a search), its answers in the order it was asked, as places in
  // `answers`.
  const record = path.join(RECORD_DIR, `${file.replace(/\.[a-z]+$/, '')}.json`);
  const { answers, asked } = JSON.parse(fs.readFileSync(record, 'utf8'));
  const counts = {};
  // The n-th answer to the same question.
  function answer(key) {
    const n = (counts[key] = (counts[key] ?? -1) + 1);
    const entry = answers[asked[key]?.[n]];
    assert.ok(entry, `no recorded answer from ${file} for ${key} #${n} (tests/site-widgets/; see liftSource.cjs)`);
    if (entry.threw !== undefined) throw new Error(entry.threw);
    return decode(entry.value);
  }
  return {
    answer,
    /** `text.match(re)`, as a plain array (or null). */
    match: (re) => answer(`match ${re}`),
    /** `re.exec(text)`, as a plain array (or null). */
    exec: (re) => answer(`exec ${re}`),
    /** assert.match(text, re). */
    assertMatch: (re) => assert.ok(answer(`test ${re}`), `website source ${file} did not match ${re}`),
  };
}

// The lifts, as the tests call them. A lifted function's parameter names
// (and the free identifiers it was handed) mattered only to run the real
// source; what is left is what it gave, call by call.

/** A top-level `const NAME = <literal>`: its value. */
function liftValue(src, name) {
  return src.answer(`value ${name}`);
}

/** A `function name(params) { ... }` (or a block such as `const here = useMemo(() => {`), as a function. */
function liftFunction(src, signature) {
  return () => src.answer(`function ${signature}`);
}

/** A one-expression `const NAME = (params) => expr`, as a function. */
function liftArrow(src, name) {
  return () => src.answer(`arrow ${name}`);
}

/** A run of statements from `startMarker` to the line with its end marker, as a function returning its locals. */
function liftSpan(src, startMarker) {
  return () => src.answer(`span ${startMarker}`);
}

module.exports = { siteSource, liftFunction, liftValue, liftArrow, liftSpan };
