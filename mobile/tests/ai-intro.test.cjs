// AI Mode's opening (src/app/(app)/ai.tsx): Dr Ike's introduction and the
// questions to start with are the study objective's own, from GET /ai/intro
// (pedshub-go docs/ai-mode.md). None of it is written into the app, so a
// learner on USMLE Step 2 CK or Basic Sciences never gets the pediatrics
// openers, and an objective that is not set up shows none.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', '(app)', 'ai.tsx'), 'utf8');

test('no openers are written into the app', () => {
  assert.doesNotMatch(src, /const STARTERS\s*=/);
  assert.doesNotMatch(src, /pyloric stenosis|Kawasaki|bronchiolitis/i);
});

test("the openers are the server's, and only drawn when there are some", () => {
  assert.match(src, /intro\.data\?\.starters/);
  assert.match(src, /starters\.length > 0 &&/);
  // "Show more" only when there is more than the four shown.
  assert.match(src, /starters\.length > STARTERS_SHOWN &&/);
});

test('the introduction is asked for under the key every objective switch resets', () => {
  // exam.tsx resets every query on a switch, so the next objective's own is read.
  assert.match(src, /queryKey: \["ai-intro"\]/);
  const exam = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', '(app)', 'exam.tsx'), 'utf8');
  assert.match(exam, /qc\.resetQueries\(\)/);
});

test("switching objective closes the open chat: chats are separate per objective", () => {
  // The screen stays mounted across a switch; the chat open on it belongs to
  // the objective left behind (the server answers "not found" for it now).
  assert.match(src, /const objective = intro\.data\?\.exam_id;/);
  const reset = src.slice(src.indexOf('const objectiveSeen'), src.indexOf('}, [objective]);'));
  assert.match(reset, /objectiveSeen\.current !== undefined && objectiveSeen\.current !== objective/);
  // Closed to a new chat, as on arriving: no chat opens by itself.
  assert.match(reset, /startThread\(\);\s*\}/);
  assert.doesNotMatch(src, /autoOpen|threads\.data\?\.\[0\]/);
  // No objective label on the chats: every chat listed is the current objective's.
  assert.doesNotMatch(src, /\.objective\b/);
});
