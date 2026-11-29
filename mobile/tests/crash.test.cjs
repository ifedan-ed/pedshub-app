// What a crash report from the app may carry (src/lib/crashOptions.ts and
// the allow-list shared with the website, src/shared/crash/scrub.ts): the
// app's version, the phone's model and system, the stack. No token, email,
// phone number, IP address, user id, request, breadcrumb, answer or device
// name may survive, and the SDK must be off in development.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { scrubEvent, scrubText } = require('../src/shared/crash/scrub.ts');
const { crashOptions, PLACEHOLDER_DSN, TUNNEL } = require('../src/lib/crashOptions.ts');

const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.c2lnbmF0dXJlLXNpZ25hdHVyZQ';
const EMAIL = 'ada.obi@example.com';
const PHONE = '+234 803 123 4567';

function rawEvent() {
  return {
    event_id: 'e1', platform: 'javascript', level: 'fatal', release: 'com.pedshub.app@1.2.0+8', dist: '8', environment: 'production',
    exception: { values: [{
      type: 'TypeError',
      value: `GET https://pedshub.com/api/decks?token=${TOKEN} failed for ${EMAIL} ${PHONE}`,
      mechanism: { type: 'onerror', handled: false, data: { email: EMAIL } },
      stacktrace: { frames: [{ filename: 'app:///main.jsbundle', function: 'load', lineno: 1, colno: 4242, in_app: true, vars: { t: TOKEN } }] },
    }] },
    threads: { values: [{ id: 1, crashed: true, name: "Ada's sync", stacktrace: { frames: [{ function: 'objc_msgSend', instruction_addr: '0x1a2b' }] } }] },
    user: { id: '4711', email: EMAIL, ip_address: '{{auto}}' },
    request: { url: `https://pedshub.com/api/me?token=${TOKEN}` },
    breadcrumbs: [{ message: PHONE }],
    tags: { email: EMAIL },
    contexts: {
      device: { model: 'iPhone16,2', family: 'iOS', name: "Ada's iPhone", free_memory: 1 },
      os: { name: 'iOS', version: '18.6' },
      app: { app_version: '1.2.0', app_build: '8', app_identifier: 'com.pedshub.app', device_app_hash: 'abc' },
      culture: { timezone: 'Africa/Lagos' },
    },
  };
}

test('sends no token, email, phone, user id, IP, request or device name', () => {
  const out = scrubEvent(rawEvent());
  const json = JSON.stringify(out);
  for (const bad of [TOKEN, EMAIL, '803 123 4567', '4711', '{{auto}}', "Ada's", 'Lagos', 'device_app_hash']) assert.ok(!json.includes(bad), bad);
  for (const k of ['request', 'breadcrumbs', 'tags']) assert.equal(k in out, false, k);
  assert.deepEqual(out.user, { ip_address: null });
});

test('keeps the version, the phone, the stack and which thread crashed', () => {
  const out = scrubEvent(rawEvent());
  assert.equal(out.release, 'com.pedshub.app@1.2.0+8');
  assert.deepEqual(out.contexts.device, { model: 'iPhone16,2', family: 'iOS' });
  assert.deepEqual(out.contexts.app, { app_version: '1.2.0', app_build: '8', app_identifier: 'com.pedshub.app' });
  assert.deepEqual(out.exception.values[0].stacktrace.frames[0], { filename: 'app:///main.jsbundle', function: 'load', lineno: 1, colno: 4242, in_app: true });
  assert.deepEqual(out.exception.values[0].mechanism, { type: 'onerror', handled: false });
  assert.deepEqual(out.threads.values[0], { id: 1, crashed: true, stacktrace: { frames: [{ function: 'objc_msgSend', instruction_addr: '0x1a2b' }] } });
});

test('leaves ordinary words and doses readable', () => {
  assert.equal(scrubText('Cannot read property "dose" of undefined: 10 mg/kg every 8 h'), 'Cannot read property "dose" of undefined: 10 mg/kg every 8 h');
});

test('sends nothing for an event with no error in it', () => {
  assert.equal(scrubEvent({ event_id: 'x' }), null);
});

test('off in development; on in a build, to the app project, nothing extra collected', () => {
  assert.equal(crashOptions(true, 'production').enabled, false);
  const o = crashOptions(false, 'production');
  assert.equal(o.dsn, PLACEHOLDER_DSN);
  assert.equal(o.enabled, true);
  assert.equal(o.environment, 'production');
  assert.equal(crashOptions(false, null).environment, 'no-channel');
  for (const [k, v] of Object.entries({ sendDefaultPii: false, sampleRate: 1, maxBreadcrumbs: 0, attachScreenshot: false, attachViewHierarchy: false, enableCaptureFailedRequests: false, enableAutoSessionTracking: false, enableAutoPerformanceTracing: false, tracesSampleRate: 0, enableNativeCrashHandling: true })) {
    assert.equal(o[k], v, k);
  }
  assert.equal(o.beforeBreadcrumb({ message: EMAIL }), null);
  assert.ok(!JSON.stringify(o.beforeSend(rawEvent(), {})).includes(TOKEN));
});

test('reports go through PedsHub\'s server, and the app holds no key of the collector', () => {
  const transport = () => ({});
  const o = crashOptions(false, 'production', transport);
  // JavaScript errors: the tunnel, by the fetch transport, with the app's header.
  assert.equal(o.tunnel, 'https://pedshub.com/api/v1/errors/app');
  assert.equal(TUNNEL, o.tunnel);
  assert.equal(o.transport, transport);
  assert.deepEqual(o.transportOptions.headers, { 'X-PedsHub-App': '1' });
  // Native crashes: the DSN's own envelope address on PedsHub's server,
  // marked by the placeholder key (the JavaScript SDK's pattern: \w only).
  assert.equal(o.dsn, 'https://pedshub_app@pedshub.com/api/v1/errors/app/0');
  const dsn = new URL(o.dsn);
  assert.match(dsn.username, /^\w+$/);
  const nativeAddress = `${dsn.protocol}//${dsn.host}${dsn.pathname.replace(/\/\d+$/, '')}/api/0/envelope/`;
  assert.equal(nativeAddress, 'https://pedshub.com/api/v1/errors/app/api/0/envelope/');
  assert.doesNotMatch(o.dsn, /[0-9a-f]{32}|errors\.danvics/);
});
