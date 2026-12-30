/* global L */
import { createDrawnLayer, prepareMap } from './drawnmap.js';

// The map cannot be panned outside the cemetery's surroundings.
const BOUNDS = [[48.850, 2.380], [48.870, 2.410]];
// The same, when a panel covers the lower half of the screen
const BOUNDS_ABOVE_PANEL = [[48.820, 2.380], [48.870, 2.410]];
// The same, when a panel covers the left of the screen
const BOUNDS_BESIDE_PANEL = [[48.850, 2.340], [48.870, 2.410]];
const CEMETERY = [[48.8575, 2.3879], [48.8648, 2.4005]]; // its wall
const START_ZOOM = 16;
const MIN_ZOOM = 14;

export function createMap(elementId) {
    const map = L.map(elementId, {
        zoomControl: false,
        maxBounds: BOUNDS,
        maxBoundsViscosity: 1.0,
        minZoom: MIN_ZOOM,
    }).setView([48.861, 2.395], START_ZOOM);

    map.attributionControl.setPrefix(false); // no link to Leaflet, easily tapped by mistake
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    return map;
}

// Lets the cemetery move 'above' a panel, or 'beside' one that is on the left.
export function leaveRoomForPanel(map, side) {
    map.setMaxBounds({ above: BOUNDS_ABOVE_PANEL, beside: BOUNDS_BESIDE_PANEL }[side] || BOUNDS);
}

// On a large screen, there is no point in zooming out once the whole cemetery is visible. The
// margins are what the panels cover, in pixels.
export function limitZoomOut(map, isLarge, { left, top, right, bottom }) {
    const { x: width, y: height } = map.getSize();
    const fits = zoom => {
        const [southWest, northEast] = CEMETERY.map(corner => map.project(corner, zoom));
        return northEast.x - southWest.x <= width - left - right && southWest.y - northEast.y <= height - top - bottom;
    };
    let zoom = MIN_ZOOM;
    while (isLarge && zoom < START_ZOOM && fits(zoom + 1)) zoom++;
    if (map.getMinZoom() !== zoom) map.setMinZoom(zoom);
}

// Our own map, in the styles that the user can choose from. The first one is the default.
export class Background {
    constructor(map) {
        this.map = map;
        this.layers = { engraving: createDrawnLayer('engraving'), garden: createDrawnLayer('garden') };
        this.isReady = false;
    }

    get styles() { return Object.keys(this.layers); }

    setData(data) {
        const geometry = prepareMap(data);
        for (const layer of Object.values(this.layers)) layer.setGeometry(geometry);
        this.isReady = true;
    }

    setEntranceName(name) {
        for (const layer of Object.values(this.layers)) layer.setEntranceName(name);
    }

    show(style) {
        for (const [name, layer] of Object.entries(this.layers)) {
            if (name === style) layer.addTo(this.map);
            else layer.remove();
            this.map.getContainer().classList.toggle(`style-${name}`, name === style);
        }
    }

    // Fills a canvas with a sample of a style.
    drawSample(style, canvas, position, zoom) {
        const layer = this.layers[style];
        canvas.width = canvas.clientWidth * layer.ratio;
        canvas.height = canvas.clientHeight * layer.ratio;
        layer.drawSample(canvas, position, zoom);
    }
}

export function graveIcon({ isSaved, isVisited, isSelected }) {
    const size = isSaved || isVisited ? 20 : 16;
    return L.divIcon({
        className: 'custom-marker-wrapper',
        html: `<div class="marker-dot${isSaved ? ' starred' : ''}${isVisited ? ' visited' : ''}${isSelected ? ' selected' : ''}"></div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
    });
}

export function columbariumIcon({ isSaved, isSelected }) {
    return L.divIcon({
        className: 'custom-marker-wrapper',
        html: `<div class="columbarium-marker${isSaved ? ' starred' : ''}${isSelected ? ' selected' : ''}"><i></i><i></i><i></i><i></i></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
    });
}

export function createUserMarker(position, extraClass = '') {
    return L.marker(position, {
        icon: L.divIcon({ className: 'user-dot-wrapper', html: `<div class="user-dot ${extraClass}"></div>`, iconSize: [24, 24], iconAnchor: [12, 12] }),
        zIndexOffset: 2000,
    });
}
