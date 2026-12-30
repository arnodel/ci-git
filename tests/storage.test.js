import assert from 'node:assert/strict';
import { test } from 'node:test';

const stored = new Map();
globalThis.localStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
};
const { StoredVisits } = await import('../js/storage.js');

test('StoredVisits keeps the last date', () => {
    const visits = new StoredVisits('a');
    visits.add('Q1', '2026-12-28');
    visits.add('Q1', '2026-12-30');
    visits.add('Q2', '2026-12-30');
    visits.remove('Q2');
    const again = new StoredVisits('a');
    assert.equal(again.dateOf('Q1'), '2026-12-30');
    assert.ok(!again.has('Q2'));
    assert.equal(again.dateOf('Q2'), '');
});

test('StoredVisits keeps the visits from before there were dates', () => {
    stored.set('b', '["Q1","Q2"]');
    const visits = new StoredVisits('b');
    visits.add('Q2', '2026-12-30');
    const again = new StoredVisits('b');
    assert.ok(again.has('Q1'));
    assert.equal(again.dateOf('Q1'), '');
    assert.equal(again.dateOf('Q2'), '2026-12-30');
});
