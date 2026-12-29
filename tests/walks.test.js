import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MAIN_ENTRANCE } from '../js/cemetery.js';
import { PathNetwork } from '../js/routing.js';
import { reasons, walks } from '../js/walks.js';

const read = name => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const graves = new Map(read('graves.json').map(grave => [grave.id, grave]));
const network = new PathNetwork(read('network.json'));

for (const walk of walks) {
    test(`the walk "${walk.id}" can be followed, and has the length it says`, () => {
        assert.equal(new Set(walk.stops).size, walk.stops.length, 'a stop is there twice');
        for (const id of walk.stops) assert.ok(graves.has(id), `${id} is not in graves.json`);
        const legs = network.route(MAIN_ENTRANCE, walk.stops.map(id => ({ id, position: [graves.get(id).lat, graves.get(id).lng] })));
        assert.equal(legs.length, walk.stops.length);
        assert.equal((legs.reduce((sum, leg) => sum + leg.dist, 0) / 1000).toFixed(1), walk.length.toFixed(1));
    });
}

test('every stop has a reason, in both languages, and no reason is left over', () => {
    const stops = new Set(walks.flatMap(walk => walk.stops));
    assert.deepEqual(Object.keys(reasons).sort(), [...stops].sort());
    for (const text of [...Object.values(reasons), ...walks.flatMap(walk => [walk.name, walk.about])]) assert.ok(text.fr && text.en);
});
