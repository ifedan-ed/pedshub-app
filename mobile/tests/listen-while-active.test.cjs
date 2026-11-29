// The article screen's following check runs only with the app in front
// (src/lib/listen/whileActive, used by components/listen/useArticleListen):
// stopped when the phone is locked or another app comes to the front, and
// started again on return. On iPhone JavaScript's timers keep running while
// Listen plays in the background, so without this the 250 ms check would
// measure the screen there for nothing.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { whileActive } = require('../src/lib/listen/whileActive.ts');

function fakeAppState(state) {
  const listeners = new Set();
  return {
    currentState: state,
    addEventListener(_type, fn) { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
    go(next) { this.currentState = next; listeners.forEach((fn) => fn(next)); },
    listening: () => listeners.size,
  };
}

test('runs while in front, stops behind, starts again on return, and stops for good when let go', () => {
  const app = fakeAppState('active');
  const log = [];
  const stop = whileActive(app, () => { log.push('start'); return () => log.push('stop'); });
  assert.deepEqual(log, ['start']);
  app.go('inactive'); // iPhone: on the way behind
  app.go('background');
  assert.deepEqual(log, ['start', 'stop']);
  app.go('active');
  assert.deepEqual(log, ['start', 'stop', 'start']);
  app.go('active');
  assert.deepEqual(log, ['start', 'stop', 'start'], 'not started twice');
  stop();
  assert.deepEqual(log, ['start', 'stop', 'start', 'stop']);
  assert.equal(app.listening(), 0);
});

test('made behind: nothing runs until the app comes to the front', () => {
  const app = fakeAppState('background');
  const log = [];
  const stop = whileActive(app, () => { log.push('start'); return () => log.push('stop'); });
  assert.deepEqual(log, []);
  app.go('active');
  assert.deepEqual(log, ['start']);
  stop();
  assert.deepEqual(log, ['start', 'stop']);
});
