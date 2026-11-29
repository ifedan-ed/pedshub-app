// Library pictures Dr Ike showed in AI Mode (src/lib/aiPictures.ts,
// components/AiPictures.tsx, src/app/(app)/ai.tsx): each picture an answer
// carries is shown as its article shows it, with its title, caption and a
// link to its article and section; a message from before pictures, or one
// with nothing usable, shows none and never throws.
require('./ts-hook.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { shownPictures } = require('../src/lib/aiPictures.ts');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const steeple = {
  id: 501, path: 'media/steeple.png', title: 'The steeple sign of croup', caption: 'Frontal neck radiograph in croup.',
  article_id: 21, article_slug: 'croup', article_title: 'Croup', section_id: 'abc123',
};

test('a picture is shown with its title, caption, article and section', () => {
  assert.deepEqual(shownPictures([steeple]), [{
    key: '501-21', path: 'media/steeple.png', title: 'The steeple sign of croup', caption: 'Frontal neck radiograph in croup.',
    articleId: 21, articleTitle: 'Croup', sectionId: 'abc123',
  }]);
});

test('a message from before pictures, or nothing usable, shows none', () => {
  for (const raw of [undefined, null, 'x', {}, [null], [{ id: 1 }], [{ ...steeple, path: '' }], [{ ...steeple, article_id: 0 }],
    [{ ...steeple, path: 'https://elsewhere.test/x.png' }]]) {
    assert.deepEqual(shownPictures(raw), [], JSON.stringify(raw));
  }
});

// the owner, 2026-11-10: a picture opens in the viewer, not its article. As
// in an article: AuthImage, which opens the figure viewer when tapped.
test('the AI screen shows the pictures under the answer, opening in the figure viewer as an article\'s do', () => {
  const screen = read('src/app/(app)/ai.tsx');
  assert.match(screen, /<AiPictures pictures=\{m\.pictures\} \/>/);
  const comp = read('src/components/AiPictures.tsx');
  assert.match(comp, /<AuthImage path=\{p\.path\} alt=\{p\.caption \|\| p\.title\} \/>/);
  assert.match(read('src/components/Markdown.tsx'), /<AuthImage path=\{src\}/);
  assert.match(comp, /pathname: "\/article\/\[ref\]"/);
});
