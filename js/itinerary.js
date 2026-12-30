import { distance, pathLength } from './routing.js';

export const ARRIVAL_DIST = 15; // a stop counts as reached within this distance, in metres

// An itinerary in progress. The first leg is the current one: it is recomputed from the
// walker's actual position, so the route stays right when they leave the suggested path.
export class Itinerary {
    constructor(network, legs) {
        this.network = network;
        this.legs = legs.map(leg => ({ ...leg }));
    }

    get finished() { return this.legs.length === 0; }
    get currentStopId() { return this.finished ? null : this.legs[0].id; }
    get stopIds() { return new Set(this.legs.map(leg => leg.id)); }
    get coords() { return this.legs.flatMap(leg => leg.coords); }
    get remainingDistance() { return this.finished ? 0 : pathLength(this.legs[0].coords); }

    // Call on each new position. Returns the ids of the stops just reached: none when the position
    // is too vague to tell.
    moveTo(position, isPrecise = true) {
        const reached = [];
        while (isPrecise && !this.finished && this.#hasArrived(position)) reached.push(this.legs.shift().id);
        this.#reroute(position);
        return reached;
    }

    // Moves on to the next stop, whether or not the current one was reached. Without a
    // position, the next leg starts from the previous stop, as planned.
    advance(position) {
        this.legs.shift();
        if (position) this.#reroute(position);
    }

    // Either at the grave itself, or at the point of the path closest to it.
    #hasArrived(position) {
        const { coords, position: grave } = this.legs[0];
        return distance(position, coords[coords.length - 1]) < ARRIVAL_DIST
            || distance(position, grave) < ARRIVAL_DIST;
    }

    #reroute(position) {
        if (this.finished) return;
        const [leg] = this.network.route(position, [this.legs[0]]);
        if (leg) this.legs[0] = leg;
    }
}
