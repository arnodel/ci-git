import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { COLUMBARIUM } from '../js/cemetery.js';
import { labels } from '../js/labels.js';
import { allOccupations, labelOccupation, normalize, resolveGender } from '../js/text.js';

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
