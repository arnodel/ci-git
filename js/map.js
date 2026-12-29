/* global L */
import { createDrawnLayer, prepareMap } from './drawnmap.js';

// The map cannot be panned outside the cemetery's surroundings.
const BOUNDS = [[48.850, 2.380], [48.870, 2.410]];
// The same, when a panel covers the lower half of the screen
const BOUNDS_ABOVE_PANEL = [[48.820, 2.380], [48.870, 2.410]];

export function createMap(elementId) {
    const map = L.map(elementId, {
        zoomControl: false,
        maxBounds: BOUNDS,
        maxBoundsViscosity: 1.0,
        minZoom: 14,
    }).setView([48.861, 2.395], 16);

    map.attributionControl.setPrefix(false); // no link to Leaflet, easily tapped by mistake
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    return map;
}

// Lets the cemetery move up, above a panel.
export function leaveRoomForPanel(map, isOpen) {
    map.setMaxBounds(isOpen ? BOUNDS_ABOVE_PANEL : BOUNDS);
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
    const size = isSaved ? 20 : 16;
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
