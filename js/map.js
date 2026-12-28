/* global L */

// The map cannot be panned outside the cemetery's surroundings.
const BOUNDS = [[48.850, 2.380], [48.870, 2.410]];

export function createMap(elementId) {
    const map = L.map(elementId, {
        zoomControl: false,
        maxBounds: BOUNDS,
        maxBoundsViscosity: 1.0,
        minZoom: 14,
    }).setView([48.861, 2.395], 16);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        detectRetina: true,
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    return map;
}

export function graveIcon(isSaved, isVisited) {
    const size = isSaved ? 20 : 16;
    return L.divIcon({
        className: 'custom-marker-wrapper',
        html: `<div class="marker-dot${isSaved ? ' starred' : ''}${isVisited ? ' visited' : ''}"></div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
    });
}

export function columbariumIcon(isSaved) {
    return L.divIcon({
        className: 'custom-marker-wrapper',
        html: `<div class="columbarium-marker${isSaved ? ' starred' : ''}"><i></i><i></i><i></i><i></i></div>`,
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
