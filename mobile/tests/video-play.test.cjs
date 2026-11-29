// Which address plays a video on the phone (src/lib/videoTarget.ts): the
// app has no player of its own, so a video opens in the phone's browser
// view, which plays HLS on an iPhone and an MP4 everywhere.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { absolute, videoTarget } = require('../src/lib/videoTarget.ts');

const link = '/m/s/1/sig/media/a.mp4';
const made = { store: 'minio', state: 'ready', original: true, hls: '/m/h/1/s/v/a/b/master.m3u8', mp4: '/m/h/1/s/v/a/b/video.mp4' };

test('an iPhone plays the HLS ladder; Android its MP4', () => {
  assert.deepEqual(videoTarget(link, made, 'ios'), { url: made.hls });
  assert.deepEqual(videoTarget(link, made, 'android'), { url: made.mp4 });
});

test('a video with no playback, or not made yet, plays its own file', () => {
  assert.deepEqual(videoTarget(link, null, 'ios'), { url: link });
  assert.deepEqual(videoTarget(link, { store: 'minio', state: 'processing', original: true }, 'android'), { url: link });
});

test('a Stream video opens Stream’s player page on both', () => {
  const play = { store: 'stream', state: 'ready', stream: 'https://customer-x.cloudflarestream.com/t/iframe' };
  assert.deepEqual(videoTarget(null, play, 'ios'), { url: play.stream });
  assert.deepEqual(videoTarget(null, play, 'android'), { url: play.stream });
});

test('a Stream upload not ready yet says so, never opens a file it does not have', () => {
  const waiting = videoTarget(link, { store: 'stream', state: 'queued', original: false }, 'ios');
  assert.match(waiting.problem, /being prepared/);
  assert.match(videoTarget(link, { store: 'stream', state: 'failed', original: false }, 'ios').problem, /couldn't be prepared/);
  assert.match(videoTarget(link, { state: 'unavailable' }, 'ios').problem, /can't play it/);
});

test('no link, no video: the person may not open it here', () => {
  assert.match(videoTarget(null, null, 'ios').problem, /can't open/);
});

test('a server address is made whole; a whole one is left alone', () => {
  assert.equal(absolute('/m/h/1/x/master.m3u8', 'https://pedshub.com/'), 'https://pedshub.com/m/h/1/x/master.m3u8');
  assert.equal(absolute('https://customer-x.cloudflarestream.com/t/iframe', 'https://pedshub.com'), 'https://customer-x.cloudflarestream.com/t/iframe');
});
