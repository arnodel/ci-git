import { pathLength, pointAlong } from './routing.js';

const SPEED = 40; // metres per second: a whole visit in under a minute
const PAUSE = 1200; // milliseconds at the start and at each stop

// An imaginary walk along the legs of an itinerary, to preview it from anywhere.
export class Walk {
    constructor(legs) {
        this.paths = legs.map(leg => ({ coords: leg.coords, length: pathLength(leg.coords) }));
        this.legIndex = 0;
        this.travelled = 0; // along the current leg, in metres
        this.pause = PAUSE;
    }

    get finished() { return this.legIndex === this.paths.length && this.pause <= 0; }

    get position() {
        if (this.legIndex === this.paths.length) return this.paths.at(-1).coords.at(-1);
        return pointAlong(this.paths[this.legIndex].coords, this.travelled);
    }

    // Lets some time pass, in milliseconds.
    tick(elapsed) {
        if (this.pause > 0) {
            this.pause -= elapsed;
        } else if (!this.finished) {
            this.travelled += SPEED * elapsed / 1000;
            if (this.travelled >= this.paths[this.legIndex].length) {
                this.legIndex++;
                this.travelled = 0;
                this.pause = PAUSE;
            }
        }
    }
}
