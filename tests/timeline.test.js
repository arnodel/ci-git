import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strings } from '../js/i18n.js';
import { BEFORE, ERAS, FIRST_YEAR, countByYear, eraIndex, eraSpan, isAround, isEra, middleOf, yearSpan } from '../js/timeline.js';

const chopin = { born: 1810, died: 1849 };
const moliere = { born: 1622, died: 1673 };
const messier = { born: 1730, died: 1817 };

test('people are around from the age of 20 until the year they died', () => {
    assert.deepEqual([1829, 1830, 1849, 1850].map(year => isAround(chopin, yearSpan(year))), [false, true, true, false]);
});

test('the start of the timeline shows everyone who was around before it', () => {
    assert.ok(isAround(moliere, yearSpan(BEFORE)));
    assert.ok(!isAround(moliere, yearSpan(FIRST_YEAR)));
    assert.ok(!isAround(messier, yearSpan(BEFORE)));
    assert.ok(isAround(messier, yearSpan(FIRST_YEAR)));
});

test('people with an unknown year are never around', () => {
    assert.ok(!isAround({ born: 1810 }, yearSpan(1830)));
    assert.ok(!isAround({ died: 1849 }, yearSpan(1830)));
    assert.ok(!isAround({ died: 1700 }, yearSpan(BEFORE)));
});

test('people are around during an era if they were for part of it', () => {
    const around = (from, to) => isAround(chopin, { from, to });
    assert.ok(around(1815, 1830));
    assert.ok(around(1849, 1851));
    assert.ok(around(1800, 1900));
    assert.ok(!around(1815, 1829));
    assert.ok(!around(1850, 1851));
});

test('eras follow each other', () => {
    assert.deepEqual(eraSpan(eraIndex(1900), 2024), { from: 1871, to: 1913 });
    assert.deepEqual(eraSpan(ERAS.length - 1, 2024), { from: 1975, to: 2024 });
    ERAS.forEach((_, index) => assert.ok(isEra(eraSpan(index, 2024))));
    assert.ok(!isEra(yearSpan(1900)));
});

test('every year belongs to an era, and jumping to an era lands in it', () => {
    assert.equal(ERAS[eraIndex(BEFORE)].name, 'eraBefore');
    assert.equal(ERAS[eraIndex(1788)].name, 'eraAncienRegime');
    assert.equal(ERAS[eraIndex(1789)].name, 'eraRevolution');
    assert.equal(ERAS[eraIndex(2020)].name, 'eraRecent');
    ERAS.forEach((_, index) => assert.equal(eraIndex(middleOf(eraSpan(index, 2024))), index));
});

test('every era has a name in both languages', () => {
    for (const { name } of ERAS) assert.ok(strings.fr[name] && strings.en[name], name);
});

test('countByYear has one number per year', () => {
    const counts = countByYear([chopin, moliere, messier], 1900);
    assert.equal(counts.length, 1900 - BEFORE + 1);
    assert.equal(counts[0], 1);
    assert.equal(counts[1830 - BEFORE], 1);
    assert.equal(counts[1900 - BEFORE], 0);
});
