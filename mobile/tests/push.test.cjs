// The daily practice reminder on the phone (src/lib/push.ts), run in Node
// with the native parts stood in for:
//
//   - a build without expo-notifications (1.2.0, which gets this JavaScript
//     over the air) never loads it, asks nothing and is not marked asked;
//   - asked once, after the first finished session: the system's prompt
//     (only if it still may ask), never again whatever the answer, never at
//     start, never with the app in the background; allowed, the native
//     token is registered with its kind (APNs on iOS, FCM on Android), the
//     phone's zone and version; refused, nothing is registered or said;
//   - it never throws and never hangs: a token the system never hands over
//     gives up after TOKEN_WAIT_MS with a log line;
//   - the Android channel is made before permission is asked;
//   - opening the app once asked registers again, never asking; permission
//     taken away in Settings takes the old token off, quietly;
//   - a new token from the system is registered, and the old one taken off;
//   - signing out names the phone; being asked stays;
//   - a tap opens today's session, or the cards; the update notification's
//     opens the App Store page, and only an App Store page;
//   - no settings: no switch, no reminder screen;
//   - the update banner is gone (the update notification replaced it).
require('./ts-hook.cjs');
const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const APNS = 'a1'.repeat(32);
const FCM = 'fcm-token:' + 'A'.repeat(140);

// The stand-ins: which platform, whether this build has the native module,
// what Notifications answers, what the keychain holds, what the API was sent.
const world = {
  os: 'ios', native: true, perm: { granted: false, canAskAgain: true }, askAnswer: { granted: true, canAskAgain: true },
  store: new Map(), local: new Map(), calls: [], requiredNotifications: 0, appNative: true, version: '1.1.0', opened: [],
  appState: 'active', tokenHangs: false, warnings: [],
};
const notificationsFake = {
  AndroidImportance: { DEFAULT: 3 },
  setNotificationChannelAsync: async (id, ch) => { world.calls.push(['channel', id, ch.name]); },
  getPermissionsAsync: async () => { world.calls.push(['perm']); return world.perm; },
  requestPermissionsAsync: async () => { world.calls.push(['ask']); world.perm = world.askAnswer; return world.askAnswer; },
  getDevicePushTokenAsync: async () => {
    world.calls.push(['token']);
    if (world.tokenHangs) return new Promise(() => {});
    return world.os === 'ios' ? { type: 'ios', data: APNS } : { type: 'android', data: FCM };
  },
  setNotificationHandler: () => {},
  getLastNotificationResponseAsync: async () => world.last || null,
  clearLastNotificationResponseAsync: async () => { world.last = null; },
  addNotificationResponseReceivedListener: (fn) => { world.listener = fn; return { remove: () => { world.listener = null; } }; },
  addPushTokenListener: (fn) => { world.tokenListener = fn; return { remove: () => { world.tokenListener = null; } }; },
};
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native') {
    return { Platform: { get OS() { return world.os; }, isPad: false },
      AppState: { get currentState() { return world.appState; } },
      Linking: { openURL: async (url) => { world.opened.push(url); } } };
  }
  if (request === '@react-native-async-storage/async-storage') {
    return { __esModule: true, default: { getItem: async (k) => world.local.get(k) ?? null, setItem: async (k, v) => { world.local.set(k, v); } } };
  }
  if (request === 'expo') {
    return { requireOptionalNativeModule: (name) => ((world.native && name === 'ExpoPushTokenManager') ||
      (world.appNative && name === 'ExpoApplication') ? {} : null) };
  }
  if (request === 'expo-application') return { get nativeApplicationVersion() { return world.version; } };
  if (request === 'expo-notifications') { world.requiredNotifications++; return notificationsFake; }
  if (request === 'expo-secure-store') {
    return { getItemAsync: async (k) => world.store.get(k) ?? null, setItemAsync: async (k, v) => { world.store.set(k, v); },
      deleteItemAsync: async (k) => { world.store.delete(k); } };
  }
  return load.call(this, request, parent, isMain);
};

const push = require('../src/lib/push.ts');
const api = require('../src/lib/api.ts');

// The API, answering 204 and recording what it was sent.
api.configure('https://pedshub.com', { access: 'A', refresh: '' }, () => {}, () => {});
global.fetch = async (url, init) => {
  if (world.offline) throw new TypeError('Network request failed');
  world.calls.push(['api', init.method, String(url).replace('https://pedshub.com/api/v1', ''), init.body ? JSON.parse(init.body) : null]);
  return new Response(null, { status: 204 });
};
const apiCalls = () => world.calls.filter((c) => c[0] === 'api').map((c) => c.slice(1));
const asks = () => world.calls.filter((c) => c[0] === 'ask').length;
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const nonApi = () => world.calls.filter((c) => c[0] !== 'api').map((c) => c[0]);
console.warn = (...a) => { world.warnings.push(a.join(' ')); };

beforeEach(() => {
  Object.assign(world, { os: 'ios', native: true, perm: { granted: false, canAskAgain: true }, askAnswer: { granted: true, canAskAgain: true },
    calls: [], requiredNotifications: 0, last: null, listener: null, tokenListener: null, appNative: true, version: '1.1.0', opened: [], offline: false,
    appState: 'active', tokenHangs: false, warnings: [] });
  world.store.clear();
  world.local.clear();
  push.resetForTests(undefined);
});

describe('a build without expo-notifications (1.2.0)', () => {
  test('never loads it, asks nothing, is not marked asked, does nothing', async () => {
    world.native = false;
    assert.equal(push.notifications(), null);
    await push.askOnceAfterFinish();
    await push.keepRegistered();
    push.followTokenChanges()();
    const cleanup = push.followTaps(() => assert.fail('no taps on this build'));
    cleanup();
    assert.equal(world.requiredNotifications, 0);
    assert.deepEqual(apiCalls(), []);
    assert.equal(asks(), 0);
    assert.equal(world.local.size, 0, 'the 1.3.0 build asks on its first finish');
  });
  test('nor on the web build', async () => {
    world.os = 'web';
    assert.equal(push.notifications(), null);
    await push.askOnceAfterFinish();
    assert.equal(world.requiredNotifications, 0);
  });
});

describe('asked once, after the first finished session', () => {
  test('opening the app before any finish never asks or registers, even where notifications are allowed', async () => {
    world.perm = { granted: true, canAskAgain: true }; // Android 12 and older, or allowed in Settings
    await push.keepRegistered();
    assert.equal(asks(), 0);
    assert.deepEqual(apiCalls(), []);
  });
  test('the first finish: the system prompt, then the APNs token registered in this zone', async () => {
    await push.askOnceAfterFinish();
    assert.deepEqual(nonApi(), ['perm', 'ask', 'token']);
    assert.deepEqual(apiCalls(), [['POST', '/me/push-devices', { kind: 'apns', token: APNS, time_zone: ZONE, app_version: '1.1.0' }]]);
    assert.ok(world.local.get('push-asked'));
  });
  test('allowed: a second finish asks nothing more', async () => {
    await push.askOnceAfterFinish();
    world.calls = [];
    await push.askOnceAfterFinish();
    assert.deepEqual(world.calls, []);
  });
  test('refused: nothing registered, nothing said, never asked again', async () => {
    world.askAnswer = { granted: false, canAskAgain: false };
    await push.askOnceAfterFinish();
    assert.deepEqual(apiCalls(), []);
    assert.equal(asks(), 1);
    world.askAnswer = { granted: false, canAskAgain: true }; // Android may ask again: the app does not
    world.perm = world.askAnswer;
    await push.askOnceAfterFinish();
    await push.keepRegistered();
    assert.equal(asks(), 1);
    assert.deepEqual(apiCalls(), []);
    assert.deepEqual(world.warnings, []);
  });
  test('two finishes at once: one prompt', async () => {
    await Promise.all([push.askOnceAfterFinish(), push.askOnceAfterFinish()]);
    assert.equal(asks(), 1);
    assert.equal(apiCalls().length, 1);
  });
  test('allowed already: registered at the first finish without a prompt', async () => {
    world.perm = { granted: true, canAskAgain: true };
    await push.askOnceAfterFinish();
    assert.equal(asks(), 0);
    assert.equal(apiCalls().length, 1);
  });
  test('refused before (no prompt any more): nothing shown, nothing registered', async () => {
    world.perm = { granted: false, canAskAgain: false };
    await push.askOnceAfterFinish();
    assert.equal(asks(), 0);
    assert.deepEqual(apiCalls(), []);
  });
  test('a finish with the app in the background (a hand-in sent later): not asked, not marked; the next finish asks', async () => {
    world.appState = 'background';
    await push.askOnceAfterFinish();
    assert.equal(asks(), 0);
    assert.equal(world.local.size, 0);
    world.appState = 'active';
    await push.askOnceAfterFinish();
    assert.equal(asks(), 1);
  });
  test('Android: the channel first, then the FCM token', async () => {
    world.os = 'android';
    await push.askOnceAfterFinish();
    assert.deepEqual(nonApi(), ['channel', 'perm', 'ask', 'token']);
    assert.deepEqual(world.calls[0], ['channel', 'daily-practice', 'Daily practice']);
    assert.deepEqual(apiCalls(), [['POST', '/me/push-devices', { kind: 'fcm', token: FCM, time_zone: ZONE, app_version: '1.1.0' }]]);
  });
  test('the server out of reach: never throws, logged, still asked (registered at the next start)', async () => {
    world.offline = true;
    await push.askOnceAfterFinish();
    assert.equal(world.warnings.length, 1);
    world.offline = false;
    world.calls = [];
    await push.keepRegistered();
    assert.equal(asks(), 0);
    assert.equal(apiCalls().length, 1);
  });
  test('a phone without push services: the token request gives up after the time limit, logged, no hang', async () => {
    world.tokenHangs = true;
    const t0 = Date.now();
    const realSetTimeout = global.setTimeout;
    global.setTimeout = (fn, ms, ...rest) => realSetTimeout(fn, ms === push.TOKEN_WAIT_MS ? 5 : ms, ...rest);
    try {
      await push.askOnceAfterFinish();
    } finally {
      global.setTimeout = realSetTimeout;
    }
    assert.ok(Date.now() - t0 < 2000);
    assert.equal(push.TOKEN_WAIT_MS, 15000);
    assert.deepEqual(apiCalls(), []);
    assert.match(world.warnings.join('\n'), /no notification token from the system within 15 s/);
    assert.equal(await push.signOutDevice(), null, 'nothing registered');
  });
});

describe('this phone, once asked', () => {
  test('opening the app registers it again, never asking', async () => {
    await push.askOnceAfterFinish();
    world.calls = [];
    await push.keepRegistered();
    assert.equal(asks(), 0);
    assert.deepEqual(apiCalls(), [['POST', '/me/push-devices', { kind: 'apns', token: APNS, time_zone: ZONE, app_version: '1.1.0' }]]);
  });
  test('permission taken away in Settings: the old token taken off, quietly; allowed again, registered again', async () => {
    await push.askOnceAfterFinish();
    world.calls = [];
    world.perm = { granted: false, canAskAgain: false };
    await push.keepRegistered();
    assert.deepEqual(apiCalls(), [['DELETE', `/me/push-devices/apns/${APNS}`, null]]);
    assert.equal(asks(), 0);
    world.calls = [];
    await push.keepRegistered();
    assert.deepEqual(apiCalls(), [], 'nothing more while it stays off');
    world.perm = { granted: true, canAskAgain: true };
    await push.keepRegistered();
    assert.equal(apiCalls().length, 1);
    assert.equal(asks(), 0);
  });
  test('a new token from the system: registered, the old one taken off (an FCM token encoded)', async () => {
    world.os = 'android';
    await push.askOnceAfterFinish();
    world.calls = [];
    const stop = push.followTokenChanges();
    const NEW = 'fcm-new:' + 'B'.repeat(140);
    world.tokenListener({ type: 'android', data: NEW });
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(apiCalls(), [
      ['POST', '/me/push-devices', { kind: 'fcm', token: NEW, time_zone: ZONE, app_version: '1.1.0' }],
      ['DELETE', `/me/push-devices/fcm/${encodeURIComponent(FCM)}`, null]]);
    assert.deepEqual(await push.signOutDevice(), { kind: 'fcm', address: NEW });
    stop();
    assert.equal(world.tokenListener, null);
  });
  test('a new token on a phone never registered: nothing', async () => {
    const stop = push.followTokenChanges();
    world.tokenListener({ type: 'ios', data: 'b2'.repeat(32) });
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(apiCalls(), []);
    stop();
  });
  test('signing out names it; being asked stays, so the next account is registered without a prompt', async () => {
    assert.equal(await push.signOutDevice(), null);
    await push.askOnceAfterFinish();
    assert.deepEqual(await push.signOutDevice(), { kind: 'apns', address: APNS });
    assert.equal(await push.signOutDevice(), null);
    world.calls = [];
    await push.keepRegistered();
    assert.equal(asks(), 0);
    assert.equal(apiCalls().length, 1);
  });
});

describe('the version it reports', () => {
  test('the native version on every registration: after an update from the store, the new one', async () => {
    await push.askOnceAfterFinish();
    world.version = '1.3.0';
    await push.keepRegistered();
    assert.deepEqual(apiCalls().map((c) => c[2].app_version), ['1.1.0', '1.3.0']);
  });
  test('a build without expo-application registers nothing (never a made-up version), and never loads it', async () => {
    world.appNative = false;
    world.perm = { granted: true, canAskAgain: true };
    assert.equal(push.nativeVersion(), null);
    await push.askOnceAfterFinish();
    await push.keepRegistered();
    assert.deepEqual(apiCalls(), []);
  });
  test('none on the web build', () => {
    world.os = 'web';
    assert.equal(push.nativeVersion(), null);
  });
});

describe('a tap', () => {
  const response = (data) => ({ notification: { request: { content: { data } } } });
  test('opens today’s session, or the cards', async () => {
    const went = [];
    world.last = response({ open: 'daily-practice', url: '/practice/daily' });
    const cleanup = push.followTaps((s) => went.push(s));
    await new Promise((r) => setTimeout(r, 0));
    world.listener(response({ open: 'cards' }));
    world.listener(response({ open: 'something-else' }));
    world.listener(response(undefined));
    assert.deepEqual(went, ['/daily-practice', '/review']);
    assert.equal(world.last, null, 'the tap that opened the app is followed once');
    cleanup();
    assert.equal(world.listener, null);
  });
});

describe('a tap on the update notification', () => {
  const response = (data) => ({ notification: { request: { content: { data } } } });
  const PAGE = 'https://apps.apple.com/us/app/pedshub/id6819116004?uo=4';
  test('opens the App Store page, and no screen', async () => {
    const went = [];
    world.last = response({ open: 'app-store', url: PAGE });
    const cleanup = push.followTaps((s) => went.push(s));
    await new Promise((r) => setTimeout(r, 0));
    world.listener(response({ open: 'app-store', url: 'itms-apps://apps.apple.com/app/id6819116004' }));
    assert.deepEqual(world.opened, [PAGE, 'itms-apps://apps.apple.com/app/id6819116004']);
    assert.deepEqual(went, []);
    cleanup();
  });
  test('opens nothing but an App Store page', () => {
    const went = [];
    const cleanup = push.followTaps((s) => went.push(s));
    for (const url of ['https://evil.example/apps.apple.com/', 'http://apps.apple.com/app/x', 'javascript:alert(1)', 42, undefined]) {
      world.listener(response({ open: 'app-store', url }));
    }
    assert.deepEqual(world.opened, []);
    assert.deepEqual(went, []);
    assert.equal(push.storeFor({ open: 'daily-practice', url: PAGE }), null, 'only the update notification opens the store');
    cleanup();
  });
  test('a build without expo-notifications follows no taps', () => {
    world.native = false;
    push.followTaps(() => assert.fail('no taps on this build'));
    assert.equal(world.listener, null);
    assert.equal(world.requiredNotifications, 0);
  });
});

describe('the update banner is gone', () => {
  const root = path.join(__dirname, '..');
  test('no banner, no lib, no call to the old route', () => {
    assert.ok(!fs.existsSync(path.join(root, 'src', 'components', 'UpdateBanner.tsx')));
    assert.ok(!fs.existsSync(path.join(root, 'src', 'lib', 'appUpdate.ts')));
    const files = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) files.push(p);
    });
    walk(path.join(root, 'src'));
    const left = files.filter((f) => /latest-version|UpdateBanner|appUpdate/.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(left, []);
  });
  test('expo-application is a dependency', () => {
    assert.ok(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies['expo-application']);
  });
});

describe('the app', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  test('expo-notifications is a dependency, with its config plugin and channel', () => {
    const pkg = JSON.parse(read('package.json'));
    const app = JSON.parse(read('app.json')).expo;
    assert.ok(pkg.dependencies['expo-notifications']);
    const plugin = app.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-notifications');
    assert.equal(plugin?.[1].defaultChannel, push.CHANNEL);
  });
  test('no settings: no switch, no reminder screen, nothing in More', () => {
    assert.ok(!fs.existsSync(path.join(__dirname, '..', 'src', 'components', 'ReminderSwitch.tsx')));
    assert.ok(!fs.existsSync(path.join(__dirname, '..', 'src', 'app', '(app)', 'notifications.tsx')));
    assert.doesNotMatch(read('src/app/(app)/(tabs)/more.tsx'), /[Rr]eminder|lib\/push|Switch/);
    assert.doesNotMatch(read('src/lib/push.ts'), /turnOn|turnOff|reminderOn/);
  });
  test('the session screen asks at its two finish points, never waiting on it; nothing else asks', () => {
    const screen = read('src/app/(app)/session/[quizId].tsx');
    assert.equal((screen.match(/void askOnceAfterFinish\(\)/g) || []).length, 2);
    assert.doesNotMatch(screen, /await askOnceAfterFinish/);
    const files = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) files.push(p);
    });
    walk(path.join(__dirname, '..', 'src'));
    const askers = files.filter((f) => /askOnceAfterFinish|requestPermissionsAsync/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(path.join(__dirname, '..'), f)).sort();
    assert.deepEqual(askers, [path.join('src', 'app', '(app)', 'session', '[quizId].tsx'), path.join('src', 'lib', 'push.ts')].sort());
  });
  test('native tokens only: never an Expo push token', () => {
    assert.doesNotMatch(read('src/lib/push.ts'), /getExpoPushTokenAsync/);
  });
  test('Android: the notification icon and google-services.json from the EAS file variable', () => {
    const app = JSON.parse(read('app.json')).expo;
    const plugin = app.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-notifications');
    assert.equal(plugin[1].icon, './assets/notification-icon.png');
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', 'notification-icon.png')));
    const config = require('../app.config.js');
    const before = { ...process.env };
    try {
      delete process.env.GOOGLE_SERVICES_JSON;
      process.env.EAS_BUILD_PLATFORM = 'android';
      assert.throws(() => config({ config: app }), /GOOGLE_SERVICES_JSON/);
      process.env.EAS_BUILD_PLATFORM = 'ios';
      assert.equal(config({ config: app }).android.googleServicesFile, undefined);
      process.env.GOOGLE_SERVICES_JSON = '/x/google-services.json';
      process.env.EAS_BUILD_PLATFORM = 'android';
      assert.equal(config({ config: app }).android.googleServicesFile, '/x/google-services.json');
    } finally {
      for (const k of ['GOOGLE_SERVICES_JSON', 'EAS_BUILD_PLATFORM']) { if (k in before) process.env[k] = before[k]; else delete process.env[k]; }
    }
  });
  test('nothing imports expo-notifications but lib/push, and it only by require after the check', () => {
    const files = [];
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else if (/\.tsx?$/.test(e.name)) files.push(p);
    });
    walk(path.join(__dirname, '..', 'src'));
    const importers = files.filter((f) => /from ["']expo-notifications["']|require\(["']expo-notifications["']\)/.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(importers.map((f) => path.relative(path.join(__dirname, '..'), f)), [path.join('src', 'lib', 'push.ts')]);
    assert.doesNotMatch(read('src/lib/push.ts'), /^import[^;]*from ["']expo-notifications["']/m, 'a top-level import would run on builds without it');
  });
});
