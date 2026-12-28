import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { alongLine } from '../js/lettering.js';

const letters = [...'abc'].map(letter => ({ letter, width: 10 }));
const textOf = glyphs => glyphs.map(({ text }) => text).join('');

test('alongLine writes in the middle of a line, from left to right', () => {
    for (const line of [[[0, 0], [100, 0]], [[100, 0], [0, 0]]]) {
        const [glyphs, ...others] = alongLine(line, letters);
        assert.equal(others.length, 0);
        assert.equal(textOf(glyphs), 'abc');
        assert.ok(glyphs[0].x < glyphs[1].x && glyphs[1].x < glyphs[2].x);
        assert.ok(Math.abs(glyphs[1].x - 50) < 12);
        for (const { y, angle } of glyphs) assert.ok(Math.abs(y) < 1e-9 && Math.abs(angle) < 1e-9);
    }
});

test('alongLine writes nothing on a line that is too short', () => {
    assert.deepEqual(alongLine([[0, 0], [30, 0]], letters), []);
});

test('alongLine avoids sharp corners, and repeats the name on long lines', () => {
    const [glyphs] = alongLine([[0, 0], [50, 0], [50, 200]], letters);
    assert.ok(new Set(glyphs.map(({ angle }) => angle.toFixed(1))).size === 1);
    assert.equal(alongLine([[0, 0], [2100, 0]], letters).length, 3);
});

test('the map has every division of the cemetery', () => {
    const { divisions, wall } = JSON.parse(readFileSync(new URL('../map.json', import.meta.url)));
    assert.deepEqual(divisions.map(({ number }) => Number(number)).sort((a, b) => a - b), Array.from({ length: 97 }, (_, i) => i + 1));
    assert.deepEqual(wall[0], wall[wall.length - 1]);
});
