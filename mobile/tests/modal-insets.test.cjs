// Full-screen modal screens keep clear of the status bar and the home
// indicator by the root provider's insets (components/ModalScreen), not by
// SafeAreaView, which measured no top inset there on the iPhone: the card
// study's header sat under the clock and its Undo under the battery
// (2026-11-28 walkthrough). Native layout, so these hold the wiring; the
// walk's part B photographs the study screen on an iPhone (b04-b07).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('ModalScreen pads by the window\'s insets, top and bottom', () => {
  const src = read('src/components/ModalScreen.tsx');
  assert.match(src, /const insets = useSafeAreaInsets\(\);/);
  assert.match(src, /paddingTop: insets\.top, paddingBottom: insets\.bottom/);
});

test('every full-screen modal screen is drawn in a ModalScreen, never a SafeAreaView', () => {
  const layout = read('src/app/(app)/_layout.tsx');
  const modals = [...layout.matchAll(/<Stack\.Screen name="([^"]+)" options=\{\{[^}]*presentation: "fullScreenModal"/g)].map((m) => m[1]);
  assert.deepEqual(modals, ['review']);
  for (const name of modals) {
    const src = read(`src/app/(app)/${name}.tsx`);
    assert.match(src, /<ModalScreen background=/, name);
    assert.doesNotMatch(src, /SafeAreaView/, name);
  }
});
