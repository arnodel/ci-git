import { distance, distanceToLine } from './routing.js';

// The main gate, on Boulevard de Ménilmontant at the end of Avenue Principale.
export const MAIN_ENTRANCE = [48.8599123, 2.3890703];

// The ways in, from the City of Paris: https://www.paris.fr/lieux/cimetiere-du-pere-lachaise-4080
// Those with limited hours are never suggested, only offered.
export const GATES = [
    { id: 'main', name: 'mainEntrance', position: MAIN_ENTRANCE, metro: 'Philippe Auguste' },
    { id: 'gambetta', name: 'gateGambetta', position: [48.86337, 2.397135], metro: 'Gambetta' },
    { id: 'amandiers', name: 'gateAmandiers', position: [48.862573, 2.387908], metro: 'Père Lachaise', isLimited: true },
];
const AT_GATE = 20; // metres
const STREET_DETOUR = 1.3; // streets are not straight

// Where to find everyone in the columbarium whose exact place is unknown. Also in graves.go.
export const COLUMBARIUM = [48.8624, 2.39601];

const CENTER = [48.86, 2.395];
const NEARBY_RADIUS = 1500; // metres

// Whether a position is close enough to the cemetery to be of use for a visit.
// The accuracy, in metres, gives an imprecise position the benefit of the doubt.
export function isNearCemetery(position, accuracy = 0) {
    return distance(position, CENTER) - accuracy <= NEARBY_RADIUS;
}

// The gate that makes the shortest way to a grave, for someone in the streets around, if known.
export function bestGate(network, grave, from = null) {
    let best = null;
    for (const gate of GATES.filter(({ isLimited }) => !isLimited)) {
        const [leg] = network.route(gate.position, [{ id: 'grave', position: grave }]);
        if (!leg) continue;
        const length = leg.dist + (from ? distance(from, gate.position) * STREET_DETOUR : 0);
        if (!best || length < best.length) best = { gate, length };
    }
    return best ? best.gate : GATES[0];
}

// Whether someone is within the wall, and not in the street behind it. Positions are only right
// to some metres: it takes a clear one to change from what it was before, except at a gate.
export function isWithinWall(position, wall, wasWithin = null) {
    if (GATES.some(gate => distance(position, gate.position) <= AT_GATE)) return true;
    const isWithin = contains(wall, position);
    if (wasWithin === null || isWithin === wasWithin) return isWithin;
    return distanceToLine(position, wall) > (isWithin ? 10 : 25) ? isWithin : wasWithin;
}

function contains(polygon, [lat, lng]) {
    let isIn = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [[latA, lngA], [latB, lngB]] = [polygon[i], polygon[j]];
        if ((lngA > lng) !== (lngB > lng) && lat < (latB - latA) * (lng - lngA) / (lngB - lngA) + latA) isIn = !isIn;
    }
    return isIn;
}
