import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Itinerary } from '../js/itinerary.js';
import { PathNetwork, distance } from '../js/routing.js';

const readJSON = name => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url)));
const network = new PathNetwork(readJSON('network.json'));
const graves = readJSON('graves.json');

const ENTRANCE = [48.8606, 2.3907];
const stopFor = name => {
    const { id, lat, lng } = graves.find(g => g.name_fr === name);
    return { id, position: [lat, lng] };
};
const STOPS = ['Frédéric Chopin', 'Molière', 'Oscar Wilde'].map(stopFor);
const plan = () => network.route(ENTRANCE, STOPS);

// Repeatable GPS error of up to `size` metres in each direction.
function jitter(size) {
    let seed = 7;
    const next = () => ((seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1) * size;
    return () => [next(), next()];
}

// Walks along coords with a position every 3 m, and returns the stops reached in order.
function walk(itinerary, coords, error = () => [0, 0]) {
    const reached = [];
    for (let i = 1; i < coords.length; i++) {
        const [a, b] = [coords[i - 1], coords[i]];
        const steps = Math.max(1, Math.ceil(distance(a, b) / 3));
        for (let s = 0; s <= steps && !itinerary.finished; s++) {
            const [north, east] = error();
            reached.push(...itinerary.moveTo([
                a[0] + (b[0] - a[0]) * s / steps + north / 111320,
                a[1] + (b[1] - a[1]) * s / steps + east / 73200,
            ]));
        }
    }
    return reached;
}

for (const [name, error] of [
    ['an accurate GPS', undefined],
    ['a noisy GPS', jitter(10)],
    ['a GPS consistently 12 m off', () => [0, 12]],
]) {
    test(`following the route with ${name} reaches every stop`, () => {
        const itinerary = new Itinerary(network, plan());
        const expected = itinerary.legs.map(leg => leg.id);
        assert.deepEqual(walk(itinerary, itinerary.coords, error), expected);
        assert.ok(itinerary.finished);
    });
}

for (const name of ['Miguel Ángel Asturias', 'Jacques-Louis David', 'Camille Pissarro']) {
    test(`a detour via ${name} does not break the itinerary`, () => {
        const itinerary = new Itinerary(network, plan());
        const order = itinerary.legs.map(leg => STOPS.find(stop => stop.id === leg.id));
        const coords = [];
        let from = ENTRANCE;
        for (const stop of [stopFor(name), ...order]) {
            coords.push(...network.route(from, [stop])[0].coords);
            from = coords.at(-1);
        }
        assert.deepEqual(walk(itinerary, coords).sort(), STOPS.map(stop => stop.id).sort());
    });
}

test('advance skips the current stop and reroutes from the current position', () => {
    const itinerary = new Itinerary(network, plan());
    const [, second] = itinerary.legs;
    itinerary.advance(ENTRANCE);
    assert.equal(itinerary.currentStopId, second.id);
    assert.ok(distance(itinerary.coords[0], ENTRANCE) < 30);
});

test('a position far from the cemetery keeps the planned route', () => {
    const itinerary = new Itinerary(network, plan());
    const before = itinerary.coords;
    assert.deepEqual(itinerary.moveTo([48.80, 2.30]), []);
    assert.deepEqual(itinerary.coords, before);
});
