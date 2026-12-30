import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MAIN_ENTRANCE, isNearCemetery } from '../js/cemetery.js';
import { Itinerary } from '../js/itinerary.js';
import { PathNetwork, distance } from '../js/routing.js';
import { Walk } from '../js/walk.js';

const readJSON = name => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url)));
const network = new PathNetwork(readJSON('network.json'));
const graves = readJSON('graves.json');

const ENTRANCE = [48.8606, 2.3907]; // just inside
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

for (const name of ['Jacques Rueff', 'Jacques-Louis David', 'Camille Pissarro']) {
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

test('advance without a position keeps the planned route', () => {
    const itinerary = new Itinerary(network, plan());
    const [, second] = plan();
    itinerary.advance(null);
    assert.deepEqual(itinerary.coords.slice(0, second.coords.length), second.coords);
});

test('an imaginary walk reaches every stop, then ends', () => {
    const legs = plan();
    const walk = new Walk(legs);
    const itinerary = new Itinerary(network, legs);
    const reached = [];
    let seconds = 0;
    while (!walk.finished && seconds < 120) {
        walk.tick(100);
        seconds += 0.1;
        if (!itinerary.finished) reached.push(...itinerary.moveTo(walk.position));
    }
    assert.ok(walk.finished && seconds < 60, `took ${seconds} s`);
    assert.deepEqual(reached, legs.map(leg => leg.id));
    assert.deepEqual(walk.position, legs.at(-1).coords.at(-1));
});

test('only positions around the cemetery are used', () => {
    assert.ok(isNearCemetery(MAIN_ENTRANCE));
    assert.ok(network.snap(MAIN_ENTRANCE).dist < 10);
    assert.ok(!isNearCemetery([51.5, -0.12]));
    assert.ok(!isNearCemetery([48.8867, 2.3431], 100)); // Montmartre
    assert.ok(isNearCemetery([48.8867, 2.3431], 5000)); // could be anywhere in Paris
});

test('a vague position updates the way, but does not count as an arrival', () => {
    const itinerary = new Itinerary(network, plan());
    const first = itinerary.legs[0];
    assert.deepEqual(itinerary.moveTo(first.position, false), []);
    assert.equal(itinerary.currentStopId, first.id);
    assert.ok(itinerary.remainingDistance < 30);
    assert.deepEqual(itinerary.moveTo(first.position), [first.id]);
});
