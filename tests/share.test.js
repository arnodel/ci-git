import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { graveLink, readLink, summarizeNames, walkFrom, walkIdOf, walkLink } from '../js/share.js';
import { walks } from '../js/walks.js';

const PAGE = 'https://example.org/ci-git/';
const searchOf = link => new URL(link).search;

test('a link to a grave leads back to it, wherever it was made', () => {
    assert.equal(graveLink('Q687', PAGE), `${PAGE}?tombe=Q687`);
    assert.equal(graveLink('Q687', `${PAGE}index.html?balade=music#top`), `${PAGE}?tombe=Q687`);
    assert.deepEqual(readLink('?tombe=Q687'), { graveId: 'Q687' });
});

test('a link to a walk leads back to its stops', () => {
    const link = walkLink(walkIdOf(['Q687', 'Q1268']), PAGE);
    assert.equal(link, `${PAGE}?balade=Q687-Q1268`);
    assert.deepEqual(readLink(searchOf(link)).walk, { id: 'Q687-Q1268', isShared: true, stops: ['Q687', 'Q1268'] });
});

test('a ready-made walk keeps its name', () => {
    for (const walk of walks) assert.equal(readLink(searchOf(walkLink(walk.id, PAGE))).walk, walk);
});

test('every grave can be in a link', () => {
    const ids = JSON.parse(readFileSync(new URL('../graves.json', import.meta.url), 'utf8')).map(({ id }) => id);
    assert.deepEqual(walkFrom(walkIdOf(ids)).stops, ids);
});

test('what messaging apps add to links is ignored, and damaged links lead nowhere', () => {
    assert.equal(readLink(''), null);
    assert.equal(readLink('?fbclid=abc'), null);
    assert.equal(readLink('?balade=music&fbclid=abc').walk.id, 'music');
    assert.deepEqual(walkFrom('Q687-Q687-<b>-Q1268').stops, ['Q687', 'Q1268']);
    for (const id of ['', '-', 'own', 'nothing', null]) assert.equal(walkFrom(id), null);
});

test('summarizeNames only counts the others when there are several', () => {
    const others = 'and {count} others';
    assert.equal(summarizeNames(['A'], others), 'A');
    assert.equal(summarizeNames(['A', 'B', 'C', 'D'], others), 'A, B, C, D');
    assert.equal(summarizeNames(['A', 'B', 'C', 'D', 'E'], others), 'A, B, C and 2 others');
});

test('the picture shown by messaging apps is published with the page', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const [, name] = page.match(/property="og:image" content="https:\/\/[^"]+\/([^"/]+)"/);
    assert.ok(existsSync(new URL(`../${name}`, import.meta.url)));
    assert.ok(readFileSync(new URL('../scripts/site.js', import.meta.url), 'utf8').includes(`'${name}'`));
    assert.ok(!page.includes('property="og:url"')); // it would replace the links that people share
});
