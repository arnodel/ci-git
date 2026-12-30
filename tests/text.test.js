import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COLUMBARIUM } from '../js/cemetery.js';
import { labels } from '../js/labels.js';
import { allOccupations, formatDate, formatDuration, formatYears, labelOccupation, mapsLink, normalize, resolveGender, toDate } from '../js/text.js';

test('normalize strips accents and case', () => {
    assert.equal(normalize('Molière'), 'moliere');
});

test('resolveGender picks the right form and keeps its complement', () => {
    const cases = [
        ['acteur ou actrice', 'acteur', 'actrice'],
        ['metteur ou metteuse en scène', 'metteur en scène', 'metteuse en scène'],
        ['physicien théoricien ou physicienne théoricienne', 'physicien théoricien', 'physicienne théoricienne'],
        ["chef ou cheffe d'orchestre ou de chœur", "chef d'orchestre ou de chœur", "cheffe d'orchestre ou de chœur"],
        ["homme ou femme d'État", "homme d'État", "femme d'État"],
        ['infirmière ou infirmier', 'infirmier', 'infirmière'],
        ['journaliste', 'journaliste', 'journaliste'],
    ];
    for (const [label, masculine, feminine] of cases) {
        assert.equal(resolveGender(label, 'M'), masculine);
        assert.equal(resolveGender(label, 'F'), feminine);
    }
});

test('resolveGender keeps both forms when the gender is unknown', () => {
    assert.equal(resolveGender('acteur ou actrice', ''), 'acteur ou actrice');
});

test('labelOccupation shows what the person is known for, or what is being searched', () => {
    const occupations = 'poète ou poétesse, acteur ou actrice de théâtre';
    assert.equal(labelOccupation('chanteuse', occupations, [], 'F'), 'chanteuse');
    assert.equal(labelOccupation('chanteuse', occupations, ['theatre'], 'F'), 'actrice de théâtre');
    assert.equal(labelOccupation('actrice', occupations, ['actrice'], 'F'), 'actrice');
    assert.equal(labelOccupation('chanteuse', occupations, ['dupont'], 'F'), 'chanteuse');
});

test('labelOccupation does not change while typing a name', () => {
    const occupations = 'playwright, theatre manager, actor';
    for (const word of ['m', 'mo', 'mol', 'man', 'act']) {
        const expected = { man: 'theatre manager', act: 'actor' }[word] || 'playwright';
        assert.equal(labelOccupation('playwright', occupations, [word], 'M', 'Molière'), expected, word);
    }
    // In the middle of a word, or in the name.
    assert.equal(labelOccupation('playwright', occupations, ['tre'], 'M', 'Molière'), 'playwright');
    assert.equal(labelOccupation('playwright', occupations, ['act'], 'M', 'Actarus'), 'playwright');
});

test('nobody loses their hand-written label while their name is being typed', () => {
    const graves = JSON.parse(readFileSync(new URL('../graves.json', import.meta.url)));
    for (const grave of graves) {
        for (const lang of ['fr', 'en']) {
            const name = grave[`name_${lang}`];
            const best = labels[grave.id][lang];
            for (let length = 1; length <= name.length; length++) {
                const words = normalize(name.slice(0, length)).split(' ').filter(Boolean);
                assert.equal(labelOccupation(best, grave[`occupation_${lang}`], words, grave.gender, name), best, `${name}: ${words}`);
            }
        }
    }
});

test('labelOccupation falls back to the first Wikidata occupation', () => {
    assert.equal(labelOccupation(undefined, 'poète ou poétesse, peintre', [], 'F'), 'poétesse');
    assert.equal(labelOccupation(undefined, '', [], 'F'), '');
});

test('the hand-written labels are short, in both languages', () => {
    for (const [id, { fr, en }] of Object.entries(labels)) {
        assert.ok(fr && fr.length <= 20, `${id}: ${fr}`);
        assert.ok(en && en.length <= 20, `${id}: ${en}`);
    }
});

test('everyone on the map has a hand-written label, and the other way round', () => {
    const graves = JSON.parse(readFileSync(new URL('../graves.json', import.meta.url)));
    assert.deepEqual(Object.keys(labels).sort(), graves.map(grave => grave.id).sort());
});

test('people without a better position are at the columbarium', () => {
    const graves = JSON.parse(readFileSync(new URL('../graves.json', import.meta.url)));
    const approximate = graves.filter(grave => grave.approximate);
    assert.ok(approximate.length > 0);
    for (const { id, columbarium, lat, lng } of approximate) {
        assert.ok(columbarium, id);
        assert.deepEqual([lat, lng], COLUMBARIUM, id);
    }
});

test('allOccupations resolves every occupation', () => {
    assert.equal(allOccupations(undefined, 'poète ou poétesse, acteur ou actrice', 'M'), 'poète, acteur');
    assert.equal(allOccupations(undefined, '', 'M'), '');
});

test('allOccupations starts with the best known one, without repeating it', () => {
    assert.equal(allOccupations('acteur', 'poète ou poétesse, acteur ou actrice', 'M'), 'acteur, poète');
    assert.equal(allOccupations('peintre', 'graveur, artiste peintre', 'M'), 'peintre, graveur');
});

test('formatYears marks what is approximate or unknown', () => {
    assert.equal(formatYears({ born: 1810, died: 1849 }, 'v.'), '1810–1849');
    assert.equal(formatYears({ born: 1810, died: 1849 }, 'v.', ' – '), '1810 – 1849');
    assert.equal(formatYears({ born: 1079, born_circa: true, died: 1142 }, 'v.'), 'v.\u00a01079–1142');
    assert.equal(formatYears({ died: 1142 }, 'v.'), '?–1142');
});

test('everyone has years of birth and death that make sense', () => {
    const graves = JSON.parse(readFileSync(new URL('../graves.json', import.meta.url)));
    for (const { id, born, died, age } of graves) {
        assert.ok(born > 1000 && died > born && died - born < 110, `${id}: ${born}-${died}`);
        if (age !== undefined) assert.ok([died - born, died - born - 1].includes(age), `${id}: ${age}`);
    }
});

test('formatDate writes the date in the language of the user', () => {
    assert.equal(formatDate('2026-12-28', 'fr'), '28 décembre 2026');
    assert.equal(formatDate('2026-12-28', 'en'), '28 December 2026');
});

test('formatDuration gives the time to walk', () => {
    assert.equal(formatDuration(10), '1\u00a0min');
    assert.equal(formatDuration(750), '10\u00a0min');
    assert.equal(formatDuration(4800), '1\u00a0h\u00a004');
});

test('mapsLink only gives the destination', () => {
    assert.equal(mapsLink([48.86, 2.39], true), 'https://maps.apple.com/?daddr=48.86,2.39&dirflg=r');
    assert.equal(mapsLink([48.86, 2.39], false), 'https://www.google.com/maps/dir/?api=1&destination=48.86,2.39&travelmode=transit');
});

test('dates are those of where the user is, and the first of the month is right in French', () => {
    assert.equal(toDate(new Date(2027, 0, 1, 0, 30)), '2027-01-01');
    assert.equal(toDate(new Date(2026, 11, 31, 23, 30)), '2026-12-31');
    assert.equal(formatDate('2027-01-01', 'fr'), '1er janvier 2027');
    assert.equal(formatDate('2027-01-11', 'fr'), '11 janvier 2027');
});
