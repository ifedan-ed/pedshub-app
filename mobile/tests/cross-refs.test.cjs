// PedsHub's cross-references ([[404|vulvovaginitis]], [[Label|slug]],
// [[slug]], [[deck:7|Cards]]) as the app shows them (src/lib/crossRefs):
// live links where a summary is prose (an article's head, drawn by
// Markdown through linkify), and only their words where the summary sits
// inside something already tappable (a library row, a search result, a
// card), as the website's plainWikiText. Never brackets or a number.
// Plain Node: `npm test`.
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { learnArticleTitles, linkify, plainLine, plainWikiText } = require('../src/lib/crossRefs.ts');

// One of the 22 live summaries with a link (Trichomoniasis, article 402).
const SUMMARY = 'A sexually transmitted infection; in a child, think of abuse and of [[404|vulvovaginitis]].';
const leaks = (text) => /\[\[|\]\]|\|/.test(text);

describe('in a row or card: only the words', () => {
  test('an id link reads as its label', () => {
    const plain = plainWikiText(SUMMARY);
    assert.equal(plain, 'A sexually transmitted infection; in a child, think of abuse and of vulvovaginitis.');
    assert.ok(!leaks(plain));
    assert.ok(!plain.includes('404'));
  });

  test('every shape of link, as the article head names it', () => {
    learnArticleTitles([{ id: 102, slug: 'bronchiolitis', title: 'Bronchiolitis' }]);
    assert.equal(plainWikiText('[[Wheeze|bronchiolitis]]'), 'Wheeze');
    assert.equal(plainWikiText('[[bronchiolitis]]'), 'Bronchiolitis');
    assert.equal(plainWikiText('[[264#treatment|the treatment]]'), 'the treatment');
    assert.equal(plainWikiText('[[deck:7|Croup cards]]'), 'Croup cards');
    assert.equal(plainWikiText('[[deck:7]]'), 'flashcards');
    // A slug no title is known for reads as words, not an address.
    assert.equal(plainWikiText('[[febrile-seizures]]'), 'Febrile seizures');
  });

  test('a row line also loses HTML and Markdown marks', () => {
    assert.equal(plainLine('Give <mark>**oral**</mark> steroid; see [[404|vulvovaginitis]].'), 'Give oral steroid; see vulvovaginitis.');
    assert.equal(plainLine(null), '');
  });
});

describe('at the head of an article: live links', () => {
  test('the summary\'s link opens the article it names, under its words', () => {
    assert.equal(linkify(SUMMARY),
      'A sexually transmitted infection; in a child, think of abuse and of [vulvovaginitis](pedshub-article:404).');
  });

  test('a deck reference is words only (the app has no deck link)', () => {
    assert.equal(linkify('See [[deck:7|Croup cards]].'), 'See Croup cards.');
  });
});
