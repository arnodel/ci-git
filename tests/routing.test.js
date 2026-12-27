import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PathNetwork, distance, pathLength } from '../js/routing.js';

const readJSON = name => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url)));

// Builds a network from node positions and pairs of node ids.
function networkOf(positions, pairs) {
    return new PathNetwork({
        nodes: Object.entries(positions).map(([id, [lat, lng]]) => ({ id, lat, lng })),
        edges: pairs.map(([from, to]) => ({ from, to, dist: distance(positions[from], positions[to]) })),
    });
}

const near = (actual, expected, tolerance = 0.5) =>
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

// A square of about 111 m by 73 m, with a detached path beyond its north side.
const SQUARE = { a: [48.860, 2.390], b: [48.861, 2.390], c: [48.861, 2.391], d: [48.860, 2.391], x: [48.8615, 2.390], y: [48.8615, 2.391] };
const square = networkOf(SQUARE, [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a'], ['x', 'y']]);

test('route takes the shortest way round', () => {
    const [leg] = square.route(SQUARE.a, [{ id: 'g', position: [48.861, 2.3902] }]);
    near(leg.dist, distance(SQUARE.a, SQUARE.b) + distance(SQUARE.b, [48.861, 2.3902]));
    near(pathLength(leg.coords), leg.dist);
});

test('route goes straight to a stop on the same path segment', () => {
    const start = [48.8604, 2.390], stop = [48.8605, 2.390];
    const [leg] = square.route(start, [{ id: 'g', position: stop }]);
    near(leg.dist, distance(start, stop));
    assert.equal(leg.coords.length, 2);
});

test('route visits the nearest remaining stop first', () => {
    const legs = square.route(SQUARE.a, [
        { id: 'far', position: SQUARE.c },
        { id: 'near', position: SQUARE.d },
    ]);
    assert.deepEqual(legs.map(leg => leg.id), ['near', 'far']);
});

test('route ignores paths detached from the main network', () => {
    const [leg] = square.route(SQUARE.a, [{ id: 'g', position: [48.8614, 2.3905] }]);
    near(leg.coords.at(-1)[0], 48.861, 1e-6);
});

test('every grave can be reached, close to where it is', () => {
    const network = new PathNetwork(readJSON('network.json'));
    const graves = readJSON('graves.json');
    for (const { id, name_fr, lat, lng } of graves) {
        const [leg] = network.route([48.8606, 2.3907], [{ id, position: [lat, lng] }]);
        assert.ok(leg, `${name_fr} is unreachable`);
        assert.ok(distance(leg.coords.at(-1), [lat, lng]) < 60, `the route to ${name_fr} stops too far away`);
    }
});
