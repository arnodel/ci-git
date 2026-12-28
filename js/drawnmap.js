/* global L */
import { MAIN_ENTRANCE } from './cemetery.js';
import { alongLine } from './lettering.js';

// Our own map of the cemetery, drawn from map.json in one of several styles.
//
// Everything is converted once to "units": pixels at the highest zoom level, from an origin near
// the cemetery. Tiles are then drawn by scaling them down.

const MAX_ZOOM = 20;
const UNITS_PER_METRE = 2 ** MAX_ZOOM * 256 / (40075017 * Math.cos(48.86 * Math.PI / 180));
const TILE_SIZE = 256;
const CELL = 1024; // units: size of the squares in which trees are looked up

// Widths of the paths, in metres
const WIDTHS = { major: 13, street: 7, avenue: 5, path: 3, lane: 1.8, steps: 2.4, hedge: 1.2 };
// Radius of the crown of a tree, as a share of its height. Only the heights are known: these are estimates.
const CROWNS = { broadleaf: 0.24, chestnut: 0.25, plane: 0.25, conifer: 0.19 };
const HEIGHT_STEP = 2; // metres: heights are rounded, so that trees can share drawings

const WAYS_BELOW = ['street', 'major', 'lane', 'steps', 'path', 'avenue']; // drawn in this order

const STYLES = {
    engraving: {
        paper: '#e9dcc0',
        speckle: 'rgba(90, 65, 30, 0.10)',
        park: '#dcd9b0',
        ground: '#e6e3c2',
        divisions: ['#dfe0b8', '#e6e2bd', '#dadcb2', '#e3ddb6'],
        divisionLine: 'rgba(91, 70, 48, 0.35)',
        hatching: 'rgba(91, 80, 40, 0.13)',
        wall: '#4f3b26',
        wallGlow: 'rgba(122, 138, 70, 0.35)',
        fill: { major: '#f7efdc', street: '#f4ebd6', avenue: '#fbf5e6', path: '#f9f2e0', lane: '#f3ebd2', steps: '#fbf5e6' },
        casing: { major: '#bda880', street: '#c8b591', avenue: '#8a6f4d', path: '#a08863', lane: '#bba986', steps: '#8a6f4d' },
        casingWidth: 1,
        stepsLine: '#7a6040',
        hedge: '#8b9355',
        building: '#cbb48c',
        buildingLine: '#4f3b26',
        buildingShadow: 'rgba(79, 59, 38, 0.35)',
        tree: engravedTree,
        treeDots: { broadleaf: 'rgba(110, 115, 60, 0.4)', chestnut: 'rgba(110, 105, 50, 0.45)', plane: 'rgba(130, 130, 70, 0.4)', conifer: 'rgba(70, 85, 50, 0.6)' },
        font: 'Georgia, "Times New Roman", serif',
        italic: true,
        names: '#4a3722',
        streetNames: '#8b7452',
        halo: 'rgba(250, 243, 226, 0.9)',
        numbers: 'rgba(95, 72, 40, 0.85)',
        numberWeight: 'normal',
        symbol: '#5b4630',
        water: '#4f7480',
    },
    garden: {
        paper: '#f0ece3',
        park: '#d3e6bf',
        ground: '#d6e8c0',
        divisions: ['#c3dfa9', '#cae3b1', '#bcdba2', '#c6e0b4'],
        divisionLine: 'rgba(255, 255, 255, 0.45)',
        wall: '#8fae78',
        wallGlow: 'rgba(95, 145, 70, 0.25)',
        fill: { major: '#ffffff', street: '#ffffff', avenue: '#fff6df', path: '#fdf2d8', lane: '#f6ebcd', steps: '#fff6df' },
        casing: { major: '#ded6c6', street: '#e2dbcd', avenue: '#dcc99c', path: '#e0d0a6', lane: '#dfd5ae', steps: '#d8c08c' },
        casingWidth: 0.8,
        stepsLine: '#d1b173',
        hedge: '#7fae62',
        building: '#e9bf9a',
        buildingLine: '#c98f63',
        buildingShadow: 'rgba(80, 70, 40, 0.25)',
        tree: roundTree,
        treeDots: { broadleaf: 'rgba(86, 145, 70, 0.55)', chestnut: 'rgba(70, 130, 60, 0.6)', plane: 'rgba(125, 170, 75, 0.6)', conifer: 'rgba(40, 105, 85, 0.65)' },
        font: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        names: '#7a5f2c',
        streetNames: '#9a9184',
        halo: 'rgba(255, 252, 242, 0.9)',
        numbers: 'rgba(74, 120, 55, 0.8)',
        numberWeight: '700',
        symbol: '#5f7f4a',
        water: '#3d8fc4',
    },
};

// --- Trees: drawn once per zoom level and style, then copied ---

// A few shapes, so that they don't all look the same. The random numbers are always the same ones.
function random(seed) {
    const x = Math.sin(seed * 127.1) * 43758.5453;
    return x - Math.floor(x);
}

function crown(context, radius, seed, bumps, depth) {
    context.beginPath();
    const steps = bumps * 6;
    for (let i = 0; i < steps; i++) {
        const angle = i / steps * 2 * Math.PI;
        const r = radius * (1 - depth + depth * Math.abs(Math.sin(angle * bumps / 2 + seed)));
        context.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    context.closePath();
}

// A conifer from above
function star(context, radius, seed, points, depth) {
    context.beginPath();
    for (let i = 0; i < 2 * points; i++) {
        const angle = i / points * Math.PI + seed;
        const r = radius * (i % 2 ? 1 - depth : 1);
        context.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    context.closePath();
}

// Points spread evenly over a crown, for leaves or flowers
function spread(count, seed) {
    return Array.from({ length: count }, (_, i) => {
        const angle = i * 2.4 + seed;
        const distance = 0.78 * Math.sqrt((i + 0.5) / count);
        return [Math.cos(angle) * distance, Math.sin(angle) * distance];
    });
}

const ENGRAVED = {
    broadleaf: ['#c3c78d', '#b7be84', '#cbca97'],
    chestnut: ['#b3b577', '#abb072', '#bab97f'],
    plane: ['#d3d2a0', '#cdd09c', '#d8d5a8'],
    conifer: ['#8d9a68', '#869463', '#96a06f'],
};

function engravedTree(context, radius, kind, seed) {
    context.fillStyle = 'rgba(79, 59, 38, 0.25)';
    context.beginPath();
    context.ellipse(radius * 0.25, radius * 0.3, radius * 0.95, radius * 0.88, 0, 0, 2 * Math.PI);
    context.fill();
    if (kind === 'conifer') star(context, radius, seed, 10, 0.32);
    else if (kind === 'plane') crown(context, radius, seed, 12, 0.13);
    else if (kind === 'chestnut') crown(context, radius, seed, 10, 0.16);
    else crown(context, radius, seed, 7 + Math.floor(random(seed) * 3), 0.2);
    context.fillStyle = ENGRAVED[kind][seed % 3];
    context.fill();
    context.strokeStyle = '#5a4c2a';
    context.lineWidth = Math.min(Math.max(0.5, radius * 0.09), 1.8);
    context.stroke();
    if (radius < 5) return;

    context.save();
    context.clip();
    context.lineWidth = Math.min(Math.max(0.4, radius * 0.06), 1.2);
    context.beginPath();
    if (kind === 'conifer') {
        // Branches
        for (let i = 0; i < 10; i++) {
            const angle = i / 5 * Math.PI + seed;
            context.moveTo(Math.cos(angle) * radius * 0.15, Math.sin(angle) * radius * 0.15);
            context.lineTo(Math.cos(angle) * radius * 0.8, Math.sin(angle) * radius * 0.8);
        }
    } else if (kind === 'chestnut') {
        // Bunches of leaves
        for (const [x, y] of spread(9, seed)) {
            const size = radius * 0.15;
            context.moveTo(x * radius + size, y * radius);
            context.arc(x * radius, y * radius, size, 0, Math.PI);
        }
    } else {
        // Hatching on the side away from the light
        for (let i = 0; i < 6; i++) {
            const offset = radius * (0.15 + i * 0.17);
            context.moveTo(offset + radius * 0.5, -radius * 0.55 + offset * 0.5);
            context.lineTo(offset - radius * 0.7, radius * 0.75 + offset * 0.3);
        }
    }
    context.stroke();
    if (kind === 'plane') {
        crown(context, radius * 0.55, seed + 1, 8, 0.18);
        context.stroke();
    }
    context.restore();
}

// Dark, main and light colours
const ROUND = {
    broadleaf: [['#5f9a4c', '#7db863', '#a5d486'], ['#6aa352', '#8bc06c', '#b2da90'], ['#589650', '#74b062', '#9ccd84']],
    chestnut: [['#4a8544', '#619f55', '#83b970'], ['#50894a', '#68a45b', '#8abd75'], ['#457f42', '#5c9952', '#7eb46c']],
    plane: [['#86ad4e', '#a5c768', '#c6de90'], ['#8db254', '#adcd70', '#cce298'], ['#7fa64a', '#9dc062', '#bfd98a']],
    conifer: [['#2f6f5b', '#418a70', '#62a88b'], ['#336b52', '#468667', '#67a483'], ['#2b6858', '#3c826c', '#5ca087']],
};

function roundTree(context, radius, kind, seed) {
    const [dark, main, light] = ROUND[kind][seed % 3];
    const disc = (x, y, r, colour) => {
        context.fillStyle = colour;
        context.beginPath();
        context.arc(x * radius, y * radius, r * radius, 0, 2 * Math.PI);
        context.fill();
    };
    disc(0.2, 0.26, 0.95, 'rgba(50, 80, 35, 0.22)');
    if (kind === 'conifer') {
        [[1, dark], [0.72, main], [0.4, light]].forEach(([size, colour], i) => {
            star(context, radius * size, seed + i * 0.3, 10, 0.28);
            context.fillStyle = colour;
            context.fill();
        });
        return;
    }
    disc(0, 0, 0.95, dark);
    disc(-0.08, -0.1, 0.8, main);
    if (radius <= 4) return;
    disc(-0.28, -0.32, 0.36, light);
    if (kind === 'chestnut') for (const [x, y] of spread(8, seed)) disc(x, y, 0.075, '#fff3df'); // in flower
    if (kind === 'plane') for (const [x, y] of spread(5, seed)) disc(x, y, 0.16, 'rgba(255, 255, 220, 0.28)');
}

// --- The map ---

function createCanvas(size) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return canvas;
}

// Converts map.json to what the layers draw.
export function prepareMap(data) {
    const origin = L.CRS.EPSG3857.latLngToPoint(L.latLng(data.wall[0]), MAX_ZOOM).floor();
    const toUnits = position => {
        const { x, y } = L.CRS.EPSG3857.latLngToPoint(L.latLng(position), MAX_ZOOM);
        return [x - origin.x, y - origin.y];
    };
    const addLine = (path, line, isClosed) => {
        line.map(toUnits).forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
        if (isClosed) path.closePath();
        return path;
    };
    // One path per kind, to draw each at once
    const byKind = (kinds, shapes, isClosed) => {
        const paths = Object.fromEntries(kinds.map(kind => [kind, new Path2D()]));
        for (const { kind, line } of shapes) addLine(paths[kind], line, isClosed);
        return paths;
    };
    const trees = new Map(); // by square
    const allTrees = Object.entries(data.trees).flatMap(([kind, list]) => list.map(([lat, lng, height], i) => {
        const [x, y] = toUnits([lat, lng]);
        const rounded = Math.max(1, Math.round(height / HEIGHT_STEP)) * HEIGHT_STEP;
        return { x, y, kind, height, radius: rounded * CROWNS[kind] * UNITS_PER_METRE, seed: i % 3 };
    }));
    for (const tree of allTrees) {
        const key = `${Math.floor(tree.x / CELL)},${Math.floor(tree.y / CELL)}`;
        if (!trees.has(key)) trees.set(key, []);
        trees.get(key).push(tree);
    }
    return {
        origin,
        trees,
        widestTree: Math.max(...allTrees.map(({ radius }) => radius)),
        wall: addLine(new Path2D(), data.wall, true),
        entrance: toUnits(MAIN_ENTRANCE),
        divisions: data.divisions.map(({ number, centre, line }) => ({ number, at: toUnits(centre), path: addLine(new Path2D(), line, true) })),
        areas: byKind(['building', 'park', 'grass'], data.areas, true),
        ways: byKind(Object.keys(WIDTHS), data.ways, false),
        names: data.names.map(({ kind, name, line }) => ({ kind, name, line: line.map(toUnits) })),
        places: data.places.map(({ kind, name, at }) => ({ kind, name, at: toUnits(at) })),
    };
}

const DrawnLayer = L.GridLayer.extend({
    initialize(style, options) {
        L.setOptions(this, options);
        this.style = STYLES[style];
        this.labels = new Map(); // by zoom level
        this.sprites = new Map(); // by radius
        this.entranceName = '';
        this.ratio = Math.min(window.devicePixelRatio || 1, 2);
    },

    setGeometry(geometry) {
        Object.assign(this, geometry);
        this.redraw();
    },

    // In the language of the user
    setEntranceName(name) {
        this.entranceName = name;
        this.labels.clear();
        if (this._map) this.redraw();
    },

    createTile({ x, y, z }) {
        const canvas = createCanvas(TILE_SIZE * this.ratio);
        const scale = 2 ** (z - MAX_ZOOM);
        if (this.wall) this.draw(canvas, x * TILE_SIZE - this.origin.x * scale, y * TILE_SIZE - this.origin.y * scale, z);
        return canvas;
    },

    // Draws what is around a position, outside of the map.
    drawSample(canvas, position, zoom) {
        const { x, y } = L.CRS.EPSG3857.latLngToPoint(L.latLng(position), zoom);
        const scale = 2 ** (zoom - MAX_ZOOM);
        const [width, height] = [canvas.width / this.ratio, canvas.height / this.ratio];
        this.draw(canvas, x - this.origin.x * scale - width / 2, y - this.origin.y * scale - height / 2, zoom);
    },

    // The position of the corner is in pixels from the origin.
    draw(canvas, left, top, z) {
        const context = canvas.getContext('2d');
        const scale = 2 ** (z - MAX_ZOOM);
        // Two ways of drawing: in units, for shapes, and in pixels, for what does not scale.
        const inUnits = () => context.setTransform(this.ratio * scale, 0, 0, this.ratio * scale, -left * this.ratio, -top * this.ratio);
        const inPixels = () => context.setTransform(this.ratio, 0, 0, this.ratio, -left * this.ratio, -top * this.ratio);
        const view = { left, top, right: left + canvas.width / this.ratio, bottom: top + canvas.height / this.ratio };

        inUnits();
        this.drawGround(context, scale, view);
        this.drawWays(context, scale);
        this.drawBuildings(context, scale);
        inPixels();
        this.drawTrees(context, scale, view, z);
        this.drawLabels(context, view, z);
    },

    drawGround(context, scale, view) {
        const { style } = this;
        const pixel = 1 / scale;
        context.fillStyle = style.paper;
        context.fillRect(view.left * pixel, view.top * pixel, (view.right - view.left) * pixel, (view.bottom - view.top) * pixel);
        context.fillStyle = style.park;
        context.fill(this.areas.park);
        context.fillStyle = style.ground;
        context.fill(this.wall);
        this.divisions.forEach(({ path, number }) => {
            context.fillStyle = style.divisions[number % style.divisions.length];
            context.fill(path);
            if (style.hatching && scale >= 2 ** -4) {
                context.fillStyle = this.hatching(context, number, scale);
                context.fill(path);
            }
            context.strokeStyle = style.divisionLine;
            context.lineWidth = pixel * 0.7;
            context.stroke(path);
        });
        context.fillStyle = style.park;
        context.fill(this.areas.grass);

        // A wash of colour along the wall, on the inside
        context.save();
        context.clip(this.wall);
        context.strokeStyle = style.wallGlow;
        for (const width of [18, 10]) {
            context.lineWidth = pixel * width;
            context.stroke(this.wall);
        }
        context.restore();
        if (style.speckle) {
            context.fillStyle = this.speckle(context, scale);
            context.fillRect(view.left * pixel, view.top * pixel, (view.right - view.left) * pixel, (view.bottom - view.top) * pixel);
        }
    },

    // Fine parallel lines, in a different direction for neighbouring divisions.
    hatching(context, number, scale) {
        if (!this.hatchingTile) {
            this.hatchingTile = createCanvas(8);
            const tile = this.hatchingTile.getContext('2d');
            tile.fillStyle = this.style.hatching;
            tile.fillRect(0, 0, 8, 1.4);
        }
        const pattern = context.createPattern(this.hatchingTile, 'repeat');
        pattern.setTransform(new DOMMatrix().scale(0.55 / scale).rotate([20, 65, 110, 155][number % 4]));
        return pattern;
    },

    // The grain of old paper
    speckle(context, scale) {
        if (!this.speckleTile) {
            this.speckleTile = createCanvas(256);
            const tile = this.speckleTile.getContext('2d');
            tile.fillStyle = this.style.speckle;
            for (let i = 0; i < 900; i++) tile.fillRect(random(i) * 255, random(i + 5000) * 255, 1 + random(i + 9000), 1);
        }
        const pattern = context.createPattern(this.speckleTile, 'repeat');
        pattern.setTransform(new DOMMatrix().scale(1 / scale));
        return pattern;
    },

    drawWays(context, scale) {
        const { style, ways } = this;
        const pixel = 1 / scale;
        const isVisible = kind => (scale >= 2 ** -4 || !['lane', 'steps'].includes(kind));
        const widthOf = kind => Math.max(WIDTHS[kind] * UNITS_PER_METRE, pixel * (kind === 'lane' ? 1 : 1.8));
        context.lineJoin = 'round';
        const strokeAll = (kinds, colours, extra) => {
            for (const kind of kinds.filter(isVisible)) {
                context.lineCap = kind === 'steps' ? 'butt' : 'round';
                context.strokeStyle = colours[kind];
                context.lineWidth = widthOf(kind) + extra * pixel;
                context.stroke(ways[kind]);
            }
        };
        // All the edges first, so that they don't cross the junctions.
        strokeAll(WAYS_BELOW, style.casing, 2 * style.casingWidth);
        strokeAll(WAYS_BELOW, style.fill, 0);

        if (isVisible('steps')) {
            context.lineCap = 'butt';
            context.strokeStyle = style.stepsLine;
            context.lineWidth = widthOf('steps');
            context.setLineDash([0.3 * UNITS_PER_METRE, 0.6 * UNITS_PER_METRE]);
            context.stroke(ways.steps);
            context.setLineDash([]);
        }
        context.strokeStyle = style.hedge;
        context.lineWidth = widthOf('hedge');
        context.stroke(ways.hedge);

        context.strokeStyle = style.wall;
        context.lineWidth = pixel * Math.max(1.6, 24 * scale);
        context.stroke(this.wall);
    },

    drawBuildings(context, scale) {
        const { style } = this;
        const shadow = 1.6 * UNITS_PER_METRE;
        context.save();
        context.translate(shadow, shadow);
        context.fillStyle = style.buildingShadow;
        context.fill(this.areas.building);
        context.restore();
        context.fillStyle = style.building;
        context.fill(this.areas.building);
        context.strokeStyle = style.buildingLine;
        context.lineWidth = 1 / scale;
        context.stroke(this.areas.building);
    },

    drawTrees(context, scale, view, zoom) {
        if (zoom < 16) return;
        const margin = 1.6 * this.widestTree * scale; // with the shadow
        const cell = value => Math.floor(value / scale / CELL);
        const trees = [];
        for (let row = cell(view.top - margin); row <= cell(view.bottom + margin); row++) {
            for (let column = cell(view.left - margin); column <= cell(view.right + margin); column++) {
                trees.push(...this.trees.get(`${column},${row}`) || []);
            }
        }
        // The tallest cover the others. The order is the same in every tile, or trees would be cut at the edges.
        trees.sort((a, b) => a.height - b.height || a.x - b.x);
        for (const { x, y, kind, radius, seed } of trees) {
            if (zoom < 17) {
                context.fillStyle = this.style.treeDots[kind];
                context.beginPath();
                context.arc(x * scale, y * scale, Math.max(radius * scale, 1), 0, 2 * Math.PI);
                context.fill();
                continue;
            }
            const sprite = this.treeSprite(Math.max(radius * scale, 1.5), kind, seed);
            const size = sprite.width / this.ratio;
            context.drawImage(sprite, x * scale - size / 2, y * scale - size / 2, size, size);
        }
    },

    treeSprite(radius, kind, seed) {
        const key = `${radius.toFixed(2)},${kind},${seed}`;
        if (!this.sprites.has(key)) {
            const size = Math.ceil(radius * 2.6 * this.ratio);
            const sprite = createCanvas(size);
            const context = sprite.getContext('2d');
            context.setTransform(this.ratio, 0, 0, this.ratio, size / 2, size / 2);
            this.style.tree(context, radius, kind, seed);
            this.sprites.set(key, sprite);
        }
        return this.sprites.get(key);
    },

    // --- Names, numbers and symbols ---

    drawLabels(context, view, zoom) {
        if (!this.labels.has(zoom)) this.labels.set(zoom, this.layOutLabels(context, zoom));
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.lineJoin = 'round';
        for (const label of this.labels.get(zoom)) {
            const { box } = label;
            if (box.right < view.left || box.left > view.right || box.bottom < view.top || box.top > view.bottom) continue;
            if (label.symbol) this.drawSymbol(context, label);
            if (!label.glyphs) continue;
            context.font = label.font;
            context.fillStyle = label.colour;
            context.strokeStyle = this.style.halo;
            context.lineWidth = 3;
            const each = draw => label.glyphs.forEach(({ text, x, y, angle }) => {
                context.save();
                context.translate(x, y);
                context.rotate(angle);
                draw(text);
                context.restore();
            });
            if (label.hasHalo) each(text => context.strokeText(text, 0, 0));
            each(text => context.fillText(text, 0, 0));
        }
    },

    // Chooses what to write at a zoom level, and where, without overlaps. Most important first.
    layOutLabels(context, zoom) {
        const { style } = this;
        const scale = 2 ** (zoom - MAX_ZOOM);
        const labels = [];
        const taken = [];
        const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const place = (label, boxes) => {
            const box = {
                left: Math.min(...boxes.map(one => one.left)), right: Math.max(...boxes.map(one => one.right)),
                top: Math.min(...boxes.map(one => one.top)), bottom: Math.max(...boxes.map(one => one.bottom)),
            };
            // Few labels are close enough to need comparing letter by letter.
            const close = taken.filter(other => overlaps(box, other.box));
            if (close.some(other => boxes.some(one => other.boxes.some(another => overlaps(one, another))))) return;
            taken.push({ box, boxes });
            labels.push({ ...label, box });
        };
        const boxAround = (x, y, width, height) => ({ left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 });

        const entrance = { kind: 'gate', name: this.entranceName, at: this.entrance };
        for (const { kind, name, at } of [entrance, ...this.places]) {
            if (zoom < { metro: 15, gate: 16, water: 18, toilets: 17 }[kind]) continue;
            const [x, y] = at.map(value => value * scale);
            const label = { symbol: kind, x, y, colour: kind === 'metro' ? style.streetNames : style.names, hasHalo: true, font: `600 11px ${style.font}` };
            const boxes = [boxAround(x, y, 18, 18)];
            if (name) {
                context.font = label.font;
                const width = context.measureText(name).width;
                label.glyphs = [{ text: name, x, y: y + 17, angle: 0 }];
                boxes.push(boxAround(x, y + 17, width + 6, 14));
            }
            place(label, boxes);
        }

        if (zoom >= 16) {
            const size = { 16: 10, 17: 14, 18: 19, 19: 26, 20: 34 }[zoom];
            for (const { number, at } of this.divisions) {
                const [x, y] = at.map(value => value * scale);
                place({ glyphs: [{ text: number, x, y, angle: 0 }], colour: style.numbers, hasHalo: true, font: `${style.numberWeight} ${size}px ${style.font}` }, [boxAround(x, y, size * 1.2, size)]);
            }
        }

        const widths = new Map(); // measuring is slow
        const widthOf = (font, letter) => {
            const key = font + letter;
            if (!widths.has(key)) widths.set(key, context.measureText(letter).width + 0.4);
            return widths.get(key);
        };
        const minZoom = { major: 15, avenue: 16, street: 17, path: 18 };
        const order = ['major', 'avenue', 'street', 'path'];
        const names = this.names.filter(({ kind }) => zoom >= minZoom[kind]).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.line.length - a.line.length);
        for (const { kind, name, line } of names) {
            const size = { major: 11, street: 10, avenue: 10, path: 9.5 }[kind] + (zoom - 17) * 0.8;
            const isStreet = kind === 'major' || kind === 'street';
            const font = `${style.italic && !isStreet ? 'italic ' : ''}${kind === 'avenue' && !style.italic ? '600 ' : ''}${size}px ${style.font}`;
            context.font = font;
            const text = name.replace('Avenue des Combattants Étrangers Morts Pour la France', 'Av. des Combattants Étrangers');
            const letters = [...text].map(letter => ({ letter, width: widthOf(font, letter) }));
            for (const glyphs of alongLine(line.map(([x, y]) => [x * scale, y * scale]), letters)) {
                place({ glyphs, font, colour: isStreet ? style.streetNames : style.names, hasHalo: true }, glyphs.map(({ x, y }) => boxAround(x, y, size, size)));
            }
        }
        return labels;
    },

    drawSymbol(context, { symbol, x, y }) {
        const { style } = this;
        const disc = (radius, colour) => {
            context.fillStyle = colour;
            context.beginPath();
            context.arc(x, y, radius, 0, 2 * Math.PI);
            context.fill();
        };
        const write = (text, colour, size) => {
            context.fillStyle = colour;
            context.font = `700 ${size}px ${style.font}`;
            context.fillText(text, x, y + 0.5);
        };
        if (symbol === 'metro') {
            disc(9, style.halo);
            disc(8, style.streetNames);
            write('M', 'white', 10);
        } else if (symbol === 'toilets') {
            disc(8, style.halo);
            disc(7, style.symbol);
            write('WC', 'white', 6.5);
        } else if (symbol === 'water') {
            context.fillStyle = style.water;
            context.beginPath();
            context.moveTo(x, y - 7);
            context.bezierCurveTo(x + 7, y + 2, x + 4, y + 6, x, y + 6);
            context.bezierCurveTo(x - 4, y + 6, x - 7, y + 2, x, y - 7);
            context.fill();
        } else if (symbol === 'gate') {
            disc(8, style.halo);
            context.fillStyle = style.names;
            context.fillRect(x - 6, y - 5, 3, 10);
            context.fillRect(x + 3, y - 5, 3, 10);
            context.strokeStyle = style.names;
            context.lineWidth = 1.3;
            context.beginPath();
            context.arc(x, y - 1, 4, Math.PI, 0);
            context.stroke();
        }
    },
});

export function createDrawnLayer(style) {
    return new DrawnLayer(style, {
        maxZoom: MAX_ZOOM,
        keepBuffer: 3,
        attribution: '© OpenStreetMap', // must stay visible; the link to the licence is in the help screen
    });
}
