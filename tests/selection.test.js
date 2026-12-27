import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectForMap } from '../js/selection.js';

const items = [1, 2, 3, 4, 5, 6, 7, 8]; // most famous first
const select = options => [...selectForMap(items, { limit: 3, isPinned: () => false, isInView: () => true, ...options })].sort();

test('the most famous graves in view are selected, up to the limit', () => {
    assert.deepEqual(select({}), [1, 2, 3]);
});

test('zooming in reveals less famous graves', () => {
    assert.deepEqual(select({ isInView: i => i >= 5 }), [5, 6, 7]);
    assert.deepEqual(select({ isInView: i => i >= 7 }), [7, 8]);
});

test('pinned graves are always selected, and count towards the limit when in view', () => {
    assert.deepEqual(select({ isPinned: i => i === 8 }), [1, 2, 8]);
    assert.deepEqual(select({ isPinned: i => i >= 4 }), [4, 5, 6, 7, 8]);
});

test('pinned graves out of view do not take room from those in view', () => {
    assert.deepEqual(select({ isPinned: i => i === 8, isInView: i => i < 8 }), [1, 2, 3, 8]);
});
