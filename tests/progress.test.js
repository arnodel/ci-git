import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Progress } from '../js/progress.js';

beforeEach(() => {
    const values = new Map();
    globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
});

test('a walk in progress survives a reload', () => {
    new Progress('walk').save('music', ['a', 'b'], true);
    const progress = new Progress('walk');
    assert.ok(progress.isActive);
    assert.deepEqual(progress.doneAmong('music', ['a', 'b', 'c']), ['a', 'b']);
});

test('there is nothing to resume in another walk, or once every stop is done', () => {
    const progress = new Progress('walk');
    assert.deepEqual(progress.doneAmong('music', ['a']), []);
    progress.save('music', ['a', 'b'], false);
    assert.deepEqual(progress.doneAmong('writers', ['a', 'b', 'c']), []);
    assert.deepEqual(progress.doneAmong('music', ['a', 'b']), []);
});

test("changing the stops of one's own walk keeps those already done", () => {
    const progress = new Progress('walk');
    progress.save('own', ['a', 'b'], false);
    assert.deepEqual(progress.doneAmong('own', ['b', 'c']), ['b']);
});

test('a cleared walk is forgotten', () => {
    const progress = new Progress('walk');
    progress.save('music', ['a'], true);
    progress.clear();
    assert.equal(new Progress('walk').isActive, false);
    assert.deepEqual(new Progress('walk').doneAmong('music', ['a', 'b']), []);
});
