import { distance } from './routing.js';

// The main gate, on Boulevard de Ménilmontant at the end of Avenue Principale.
export const MAIN_ENTRANCE = [48.8599123, 2.3890703];

// Where to find everyone in the columbarium whose exact place is unknown. Also in graves.go.
export const COLUMBARIUM = [48.8624, 2.39601];

const CENTER = [48.86, 2.395];
const NEARBY_RADIUS = 1500; // metres

// Whether a position is close enough to the cemetery to be of use for a visit.
// The accuracy, in metres, gives an imprecise position the benefit of the doubt.
export function isNearCemetery(position, accuracy = 0) {
    return distance(position, CENTER) - accuracy <= NEARBY_RADIUS;
}
