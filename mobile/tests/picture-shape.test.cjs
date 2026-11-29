// A picture's shape known before it loads (src/lib/pictureShape.ts), so its
// box is the picture's size from the first frame it is drawn: from the sizes
// an article sends beside its text (`figure_dims`), or from the picture as it
// loaded earlier in the session.
require('./ts-hook.cjs');
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const shapes = require('../src/lib/pictureShape.ts');
const { clipShape, forgetPictureShapes, knownPictureShape, learnPictureSizes, rememberPictureShape, shapeOf, UNKNOWN_CLIP_SHAPE } = shapes;

beforeEach(() => forgetPictureShapes());

test('a shape is width over height, of two positive numbers only', () => {
  assert.equal(shapeOf(600, 300), 2);
  assert.equal(shapeOf(300, 400), 0.75);
  for (const [w, h] of [[0, 300], [600, 0], [null, 300], [600, undefined], [-600, 300], [NaN, 1], [Infinity, 1]]) {
    assert.equal(shapeOf(w, h), undefined, `${w} × ${h}`);
  }
});

test('nothing is known of a picture never seen', () => {
  assert.equal(knownPictureShape('/uploads/media/x.png'), undefined);
  assert.equal(knownPictureShape(''), undefined);
  assert.equal(knownPictureShape(undefined), undefined);
});

test('an article\'s figure sizes are found however the text writes the path', () => {
  // As backend/app/routers/articles.py sends them: by the stored path.
  learnPictureSizes({ 'media/croup-child.png': { width: 600, height: 300 }, 'media/steeple.svg': { width: 400, height: 500 } });
  for (const written of ['/uploads/media/croup-child.png', 'uploads/media/croup-child.png', 'media/croup-child.png',
    '/uploads/media/croup-child.png?attempt_id=7', '//uploads/media/croup-child.png#zoom']) {
    assert.equal(knownPictureShape(written), 2, written);
  }
  assert.equal(knownPictureShape('/uploads/media/steeple.svg'), 0.8);
  assert.equal(knownPictureShape('/uploads/media/other.png'), undefined);
});

test('a figure with no size, or a size of nothing, teaches nothing', () => {
  learnPictureSizes({ 'media/a.png': { width: null, height: null }, 'media/b.png': null, 'media/c.png': { width: 0, height: 10 } });
  learnPictureSizes(null);
  learnPictureSizes(undefined);
  learnPictureSizes({});
  for (const path of ['media/a.png', 'media/b.png', 'media/c.png']) assert.equal(knownPictureShape(path), undefined, path);
});

test('a picture that has loaded is its own size every time it is drawn again', () => {
  rememberPictureShape('/uploads/media/meter.png', 400, 400);
  assert.equal(knownPictureShape('/uploads/media/meter.png'), 1);
  // The same picture inside a question's review, or tried again.
  assert.equal(knownPictureShape('media/meter.png?attempt_id=3'), 1);
  // A load that reported no size changes nothing.
  rememberPictureShape('/uploads/media/meter.png', 0, 0);
  assert.equal(knownPictureShape('/uploads/media/meter.png'), 1);
  // A picture from elsewhere is kept by its whole address.
  rememberPictureShape('https://example.org/figures/x.png', 800, 200);
  assert.equal(knownPictureShape('https://example.org/figures/x.png'), 4);
  assert.equal(knownPictureShape('/uploads/figures/x.png'), undefined);
});

test('the picture as it loaded wins over what the server said, whichever came first', () => {
  learnPictureSizes({ 'media/swapped.png': { width: 600, height: 300 } });
  rememberPictureShape('/uploads/media/swapped.png', 300, 300);
  assert.equal(knownPictureShape('/uploads/media/swapped.png'), 1);
  // The article read again later says the old size: the picture still knows better.
  learnPictureSizes({ 'media/swapped.png': { width: 600, height: 300 } });
  assert.equal(knownPictureShape('/uploads/media/swapped.png'), 1);
});

// A clip is never loaded by the app (it has no player), so its box is the
// shape the server gave it — 1200×800 is 3:2, not the 16:9 every clip used
// to be drawn at — and 16:9 only when nothing gave one.
test('a clip\'s box is its stored shape, however the text writes its path', () => {
  learnPictureSizes({ 'media/cushions.mp4': { width: 1200, height: 800 }, 'media/avsd.webm': { width: 647, height: 480 } });
  for (const written of ['/uploads/media/cushions.mp4', 'media/cushions.mp4', '/uploads/media/cushions.mp4?attempt_id=4']) {
    assert.equal(clipShape(written), 1.5, written);
  }
  assert.equal(clipShape('/uploads/media/avsd.webm'), 647 / 480);
});

test('a clip with no size from its article takes the one sent with it, then 16:9', () => {
  assert.equal(UNKNOWN_CLIP_SHAPE, 16 / 9);
  // A collection's or the viewer's figure carries its own width and height.
  assert.equal(clipShape('/uploads/media/loop.mp4', 960 / 540), 960 / 540);
  for (const given of [undefined, null, 0, -1, NaN, Infinity]) {
    assert.equal(clipShape('/uploads/media/loop.mp4', given), 16 / 9, String(given));
  }
  assert.equal(clipShape(undefined), 16 / 9);
  assert.equal(clipShape(''), 16 / 9);
});

test('a clip\'s size from its article wins over one sent with it, as for a picture', () => {
  learnPictureSizes({ 'media/heart.mp4': { width: 1200, height: 800 } });
  assert.equal(clipShape('/uploads/media/heart.mp4', 16 / 9), 1.5);
});
