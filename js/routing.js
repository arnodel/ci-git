// Shortest walking routes over the cemetery's path network.
// Positions are [lat, lng] arrays; distances are in metres.

const EARTH_RADIUS = 6371000;
const REF_LAT = 48.861; // for the local flat projection: accurate enough over such a small area

const toRad = deg => deg * Math.PI / 180;

export function distance(a, b) {
    const sinLat = Math.sin(toRad(b[0] - a[0]) / 2);
    const sinLng = Math.sin(toRad(b[1] - a[1]) / 2);
    const h = sinLat * sinLat + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * sinLng * sinLng;
    return 2 * EARTH_RADIUS * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function pathLength(coords) {
    let total = 0;
    for (let i = 1; i < coords.length; i++) total += distance(coords[i - 1], coords[i]);
    return total;
}

// The point reached after walking the given distance along coords.
export function pointAlong(coords, walked) {
    let left = walked;
    for (let i = 1; i < coords.length; i++) {
        const [a, b] = [coords[i - 1], coords[i]];
        const length = distance(a, b);
        if (left < length) return [a[0] + (b[0] - a[0]) * left / length, a[1] + (b[1] - a[1]) * left / length];
        left -= length;
    }
    return coords[coords.length - 1];
}

function toLocalXY([lat, lng]) {
    return [toRad(lng) * Math.cos(toRad(REF_LAT)) * EARTH_RADIUS, toRad(lat) * EARTH_RADIUS];
}

function closestPointOnSegment(p, a, b) {
    const [px, py] = toLocalXY(p);
    const [ax, ay] = toLocalXY(a);
    const [bx, by] = toLocalXY(b);
    const dx = bx - ax, dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));
    return {
        t,
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        dist: Math.hypot(px - (ax + dx * t), py - (ay + dy * t)),
    };
}

// How far a position is from a line, in metres.
export function distanceToLine(position, coords) {
    return Math.min(...coords.slice(1).map((end, i) => closestPointOnSegment(position, coords[i], end).dist));
}

class MinHeap {
    items = [];

    get size() { return this.items.length; }

    push(item) {
        const { items } = this;
        items.push(item);
        let i = items.length - 1;
        while (i > 0) {
            const parent = (i - 1) >> 1;
            if (items[parent].dist <= items[i].dist) break;
            [items[parent], items[i]] = [items[i], items[parent]];
            i = parent;
        }
    }

    pop() {
        const { items } = this;
        const top = items[0];
        const last = items.pop();
        if (items.length === 0) return top;
        items[0] = last;
        let i = 0;
        while (true) {
            const left = 2 * i + 1, right = left + 1;
            let smallest = i;
            if (left < items.length && items[left].dist < items[smallest].dist) smallest = left;
            if (right < items.length && items[right].dist < items[smallest].dist) smallest = right;
            if (smallest === i) return top;
            [items[smallest], items[i]] = [items[i], items[smallest]];
            i = smallest;
        }
    }
}

function dijkstra(neighbours, source) {
    const dist = new Map([[source, 0]]);
    const prev = new Map();
    const done = new Set();
    const heap = new MinHeap();
    heap.push({ id: source, dist: 0 });

    while (heap.size) {
        const { id, dist: d } = heap.pop();
        if (done.has(id)) continue;
        done.add(id);
        for (const { to, dist: length } of neighbours(id)) {
            const candidate = d + length;
            if (!dist.has(to) || candidate < dist.get(to)) {
                dist.set(to, candidate);
                prev.set(to, id);
                heap.push({ id: to, dist: candidate });
            }
        }
    }
    return { dist, prev };
}

export class PathNetwork {
    // data: { nodes: [{ id, lat, lng }], edges: [{ from, to, dist }] }
    constructor({ nodes, edges }) {
        this.coords = new Map(nodes.map(n => [n.id, [n.lat, n.lng]]));
        this.adjacency = new Map(nodes.map(n => [n.id, []]));
        for (const { from, to, dist } of edges) {
            this.adjacency.get(from).push({ to, dist });
            this.adjacency.get(to).push({ to: from, dist });
        }
        // A few paths are isolated from the rest in OpenStreetMap. Snapping a grave to
        // one of them would make it unreachable, so only the main component is used.
        const main = this.#mainComponent();
        this.edges = edges.filter(e => main.has(e.from));
    }

    #mainComponent() {
        const seen = new Set();
        let main = new Set();
        for (const start of this.adjacency.keys()) {
            if (seen.has(start)) continue;
            const component = new Set([start]);
            const stack = [start];
            while (stack.length) {
                for (const { to } of this.adjacency.get(stack.pop())) {
                    if (component.has(to)) continue;
                    component.add(to);
                    stack.push(to);
                }
            }
            component.forEach(id => seen.add(id));
            if (component.size > main.size) main = component;
        }
        return main;
    }

    // Projects a position onto the nearest path.
    snap(position) {
        let best = null;
        for (const edge of this.edges) {
            const res = closestPointOnSegment(position, this.coords.get(edge.from), this.coords.get(edge.to));
            if (!best || res.dist < best.dist) best = { edge, ...res };
        }
        return best;
    }

    // Route from a position through every stop ({ id, position }), always walking to the
    // nearest remaining one. Returns one leg per reachable stop, in walking order:
    // { id, position, coords, dist }.
    route(start, stops) {
        if (this.edges.length === 0) return [];

        // The start and the stops become temporary nodes inserted along their nearest path.
        const extraLinks = new Map();
        const extraCoords = new Map();
        const placed = [];
        const link = (from, to, dist) => {
            if (!extraLinks.has(from)) extraLinks.set(from, []);
            extraLinks.get(from).push({ to, dist });
        };
        const linkBoth = (a, b, dist) => { link(a, b, dist); link(b, a, dist); };
        const insert = (key, position) => {
            const { edge, t, point } = this.snap(position);
            extraCoords.set(key, point);
            linkBoth(key, edge.from, t * edge.dist);
            linkBoth(key, edge.to, (1 - t) * edge.dist);
            // Points on the same path segment are reachable directly, without going via its ends.
            for (const other of placed) {
                if (other.edge === edge) linkBoth(key, other.key, Math.abs(other.t - t) * edge.dist);
            }
            placed.push({ key, edge, t });
        };
        const neighbours = id => [...(this.adjacency.get(id) || []), ...(extraLinks.get(id) || [])];

        insert('start', start);
        const remaining = new Map();
        for (const stop of stops) {
            const key = `stop:${stop.id}`;
            insert(key, stop.position);
            remaining.set(key, stop);
        }

        const legs = [];
        let current = 'start';
        while (remaining.size > 0) {
            const { dist, prev } = dijkstra(neighbours, current);
            let next = null;
            for (const key of remaining.keys()) {
                if (dist.has(key) && (next === null || dist.get(key) < dist.get(next))) next = key;
            }
            if (next === null) break;

            const path = [];
            for (let id = next; id !== undefined; id = prev.get(id)) path.push(id);
            const { id, position } = remaining.get(next);
            legs.push({
                id,
                position,
                coords: path.reverse().map(key => extraCoords.get(key) || this.coords.get(key)),
                dist: dist.get(next),
            });
            remaining.delete(next);
            current = next;
        }
        return legs;
    }
}
