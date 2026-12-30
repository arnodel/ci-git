import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectForMap, selectLabels } from '../js/selection.js';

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

const label = (item, left, top) => ({ item, box: { left, top, right: left + 100, bottom: top + 30 } });

test('a label overlapping a more important one is dropped', () => {
    const labels = [label('first', 0, 0), label('covered', 50, 10), label('clear', 0, 40)];
    assert.deepEqual([...selectLabels(labels, 10)], ['first', 'clear']);
});

test('a dropped label does not hide others', () => {
    const labels = [label('first', 0, 0), label('covered', 90, 0), label('clear', 110, 0)];
    assert.deepEqual([...selectLabels(labels, 10)], ['first', 'clear']);
});

test('labels stop at the limit', () => {
    assert.equal(selectLabels([label('a', 0, 0), label('b', 0, 40), label('c', 0, 80)], 2).size, 2);
});

test('selectForMap takes the preferred ones first, but keeps the order of fame', () => {
    const items = ['a', 'b', 'c', 'd'];
    const selected = selectForMap(items, { limit: 2, isPinned: () => false, isPreferred: item => item === 'd', isInView: () => true });
    assert.deepEqual([...selected], ['a', 'd']);
});
