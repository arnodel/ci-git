import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { pickLanguage, strings } from '../js/i18n.js';

test('pickLanguage prefers the language chosen earlier, then those of the browser', () => {
    assert.equal(pickLanguage('en', ['fr-FR']), 'en');
    assert.equal(pickLanguage(null, ['fr-CA', 'en']), 'fr');
    assert.equal(pickLanguage(null, ['de-DE', 'fr', 'en']), 'fr');
    assert.equal(pickLanguage(null, ['EN-gb', 'fr']), 'en');
    assert.equal(pickLanguage(null, ['de']), 'en');
    assert.equal(pickLanguage('xx', []), 'en');
});

test('both languages have the same strings', () => {
    assert.deepEqual(Object.keys(strings.fr).sort(), Object.keys(strings.en).sort());
});

test('every text of the page exists', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const names = [...page.matchAll(/data-text="(\w+)"/g)].map(match => match[1]);
    assert.ok(names.length > 0);
    for (const name of names) assert.ok(strings.fr[name], name);
});
