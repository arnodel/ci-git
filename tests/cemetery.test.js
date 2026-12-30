import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GATES, MAIN_ENTRANCE, bestGate, isWithinWall } from '../js/cemetery.js';
import { PathNetwork, distance } from '../js/routing.js';

const readJSON = name => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url)));
const network = new PathNetwork(readJSON('network.json'));
const graves = readJSON('graves.json');
const { wall } = readJSON('map.json');
const positionOf = name => {
    const grave = graves.find(({ name_fr: nameFr }) => nameFr === name);
    return [grave.lat, grave.lng];
};

test('every gate is on a path', () => {
    for (const { id, position } of GATES) assert.ok(network.snap(position).dist < 5, id);
});

test('bestGate makes the way shorter', () => {
    assert.equal(bestGate(network, positionOf('Édith Piaf')).id, 'gambetta');
    assert.equal(bestGate(network, positionOf('Frédéric Chopin')).id, 'main');
});

test('bestGate takes the way to the gate into account', () => {
    const middle = positionOf('Molière');
    assert.equal(bestGate(network, middle, [48.8649, 2.398]).id, 'gambetta');
    assert.equal(bestGate(network, middle, [48.8582, 2.3902]).id, 'main');
});

test('bestGate never suggests a gate with limited hours', () => {
    for (const { lat, lng } of graves) assert.ok(!bestGate(network, [lat, lng]).isLimited);
});

test('isWithinWall tells the cemetery from the streets around', () => {
    assert.ok(isWithinWall(positionOf('Molière'), wall));
    assert.ok(isWithinWall(MAIN_ENTRANCE, wall));
    assert.ok(!isWithinWall([48.8582, 2.3902], wall)); // Philippe Auguste
    assert.ok(!isWithinWall([48.8649, 2.398], wall)); // Gambetta
});

test('isWithinWall does not change its mind because of an imprecise position', () => {
    // From the outside to the inside, across the wall and away from the gates
    const [a, b] = [wall[60], wall[61]];
    const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const inwards = [48.861 - middle[0], 2.394 - middle[1]];
    const length = distance(middle, [48.861, 2.394]);
    const at = metres => [middle[0] + inwards[0] * metres / length, middle[1] + inwards[1] * metres / length];
    assert.equal(isWithinWall(at(3), wall, false), false);
    assert.equal(isWithinWall(at(60), wall, false), true);
    assert.equal(isWithinWall(at(-5), wall, true), true);
    assert.equal(isWithinWall(at(-60), wall, true), false);
});
