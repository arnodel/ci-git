import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allOccupations, mainOccupation, normalize, resolveGender } from '../js/text.js';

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

test('mainOccupation prefers the one being searched for', () => {
    const occupations = 'poète ou poétesse, acteur ou actrice de théâtre';
    assert.equal(mainOccupation(occupations, [], 'F'), 'poétesse');
    assert.equal(mainOccupation(occupations, ['theatre'], 'F'), 'actrice de théâtre');
    assert.equal(mainOccupation('', ['theatre'], 'F'), '');
});

test('allOccupations resolves every occupation', () => {
    assert.equal(allOccupations('poète ou poétesse, acteur ou actrice', 'M'), 'poète, acteur');
    assert.equal(allOccupations('', 'M'), '');
});
