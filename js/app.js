/* global L */
import { strings } from './i18n.js';
import { Itinerary } from './itinerary.js';
import { labels } from './labels.js';
import { createMap, createUserMarker, graveIcon } from './map.js';
import { PathNetwork, distance } from './routing.js';
import { selectForMap, selectLabels } from './selection.js';
import { StoredSet } from './storage.js';
import { allOccupations, labelOccupation, normalize } from './text.js';

const MAX_LABELS = 15;
const LABEL_GAP = 16; // pixels between the centre of a dot and its label
const SCREEN_AREA_PER_DOT = 8000; // in square pixels: about 40 dots on a phone
const NEARBY_DIST = 100; // metres
const MAX_CONNECTOR_DIST = 300; // further away than this, don't draw a line from the user to the route

const LIST_ICON = '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';
const MAP_ICON = '<svg viewBox="0 0 24 24"><path d="M9 20l-5-3V4l5 3 6-3 5 3v13l-5-3-6 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v16M15 1v16" stroke="currentColor" stroke-width="2"/></svg>';

const $ = id => document.getElementById(id);

const map = createMap('map');
const saved = new StoredSet('itinerary');
const visited = new StoredSet('visited');

// One entry per grave, most famous first: { grave, marker, card, searchText, matches, distance, labelKey }
const items = [];
const itemsById = new Map();

let lang = 'fr';
let isMapView = true;
let onlySaved = false;
let onlyNearby = false;
let openGrave = null; // the grave last shown in the bottom sheet

let isTracking = false;
let userPosition = null; // [lat, lng]
let userMarker = null;
let afterFirstPosition = null; // action waiting for the first GPS position

let network = null;
let networkFailed = false;
let previewLegs = [];
let itinerary = null;
let routeLine = null;

const t = key => strings[lang][key];
const nameOf = grave => grave[`name_${lang}`];
const occupationsOf = grave => grave[`occupation_${lang}`];
const bestKnownFor = grave => labels[grave.id] && labels[grave.id][lang];
const wikiTitleOf = grave => grave[`wiki_${lang}`];
const positionOf = grave => [grave.lat, grave.lng];

// --- Graves: cards, markers and labels ---

function addGrave(grave) {
    const marker = L.marker(positionOf(grave));
    marker.on('click', () => showGrave(grave));

    const card = document.createElement('div');
    card.className = 'list-card';
    card.innerHTML = `
        <div class="list-card-info">
            <h4><span class="grave-name"></span> <span class="visited-badge">✓</span> <span class="dist-badge" style="display:none;"></span></h4>
            <p></p>
        </div>
        <button class="star-btn">★</button>
    `;
    card.onclick = () => showGrave(grave);
    card.querySelector('.star-btn').onclick = e => {
        e.stopPropagation();
        toggleSaved(grave.id);
    };
    $('list-view').appendChild(card);

    const searchText = normalize([
        grave.name_fr, grave.name_en, grave.occupation_fr, grave.occupation_en,
        ...Object.values(labels[grave.id] || {}),
    ].join(' '));
    const item = { grave, marker, card, searchText, matches: true, distance: Infinity, labelKey: null };
    items.push(item);
    itemsById.set(grave.id, item);
    updateGraveStatus(grave.id);
}

// Reflects the starred and visited status of a grave everywhere it appears.
function updateGraveStatus(id) {
    const { marker, card } = itemsById.get(id);
    const isSaved = saved.has(id), isVisited = visited.has(id);
    marker.setIcon(graveIcon(isSaved, isVisited));
    marker.setZIndexOffset(isSaved ? 1000 : 0);
    card.querySelector('.star-btn').classList.toggle('saved', isSaved);
    card.querySelector('.visited-badge').style.display = isVisited ? 'inline' : 'none';
    if (openGrave && openGrave.id === id) {
        $('sheet-star').classList.toggle('saved', isSaved);
        $('sheet-visited').classList.toggle('visited', isVisited);
    }
}

function toggleSaved(id) {
    saved.toggle(id);
    updateGraveStatus(id);
    updateVisibleGraves();
    updateRouteButton();
}

function toggleVisited(id) {
    visited.toggle(id);
    updateGraveStatus(id);
}

function markVisited(id) {
    visited.set(id, true);
    updateGraveStatus(id);
}

function searchWords() {
    return normalize($('search-bar').value).split(' ').filter(Boolean);
}

// Applies the search and the filters to the list and the map.
function updateVisibleGraves() {
    const words = searchWords();
    for (const item of items) {
        item.matches = words.every(word => item.searchText.includes(word))
            && (!onlySaved || saved.has(item.grave.id))
            && (!onlyNearby || item.distance < NEARBY_DIST);
        item.card.style.display = item.matches ? 'flex' : 'none';
        item.card.style.order = onlyNearby && userPosition ? Math.round(item.distance) : '';
    }
    updateMarkers();
}

// Drawing every grave would be slow and cluttered: see selectForMap for the ones shown.
function updateMarkers() {
    const words = searchWords();
    const stops = itinerary && itinerary.stopIds;
    const isPinned = ({ grave }) => saved.has(grave.id) || (stops !== null && stops.has(grave.id));
    const view = map.getBounds();
    const { x: width, y: height } = map.getSize();
    const selected = selectForMap(items.filter(item => item.matches), {
        limit: Math.round(width * height / SCREEN_AREA_PER_DOT),
        isPinned,
        isInView: ({ grave }) => view.contains(positionOf(grave)),
    });

    for (const item of items) {
        const { grave, marker } = item;
        if (selected.has(item)) {
            marker.addTo(map);
            // During an itinerary only its stops stand out, to keep the route visible.
            marker.setOpacity(stops && !stops.has(grave.id) ? 0.5 : 1);
        } else {
            setLabel(item, null);
            marker.remove();
        }
    }

    // Pinned graves get their label first, then the most famous ones.
    const candidates = [...selected]
        .filter(item => !stops || stops.has(item.grave.id))
        .map(item => {
            const content = labelContent(item.grave, words);
            return { item, content, box: labelBox(item, content) };
        });
    const labelled = selectLabels(candidates, MAX_LABELS);
    for (const item of selected) {
        if (!labelled.has(item)) setLabel(item, null);
    }
    for (const { item, content } of candidates) {
        if (labelled.has(item)) setLabel(item, content);
    }
}

function labelContent(grave, words) {
    const occupation = labelOccupation(bestKnownFor(grave), occupationsOf(grave), words, grave.gender);
    return { name: nameOf(grave), occupation, key: `${nameOf(grave)}\n${occupation}` };
}

function labelElement({ name, occupation }) {
    const element = document.createElement('div');
    element.append(name);
    if (occupation) {
        const span = document.createElement('span');
        span.className = 'label-occ';
        span.textContent = occupation;
        element.append(document.createElement('br'), span);
    }
    return element;
}

const labelSizes = new Map(); // measuring is slow, so each label is only measured once

function labelSize(content) {
    if (!labelSizes.has(content.key)) {
        const element = labelElement(content);
        element.className = 'leaflet-tooltip marker-label';
        map.getContainer().append(element);
        labelSizes.set(content.key, { width: element.offsetWidth, height: element.offsetHeight });
        element.remove();
    }
    return labelSizes.get(content.key);
}

// The area of the map that a grave's label would cover.
function labelBox({ grave }, content) {
    const { x, y } = map.latLngToContainerPoint(positionOf(grave));
    const { width, height } = labelSize(content);
    const bottom = y - LABEL_GAP;
    return { left: x - width / 2, right: x + width / 2, top: bottom - height, bottom };
}

// Shows a label next to a grave's marker; null removes it.
function setLabel(item, content) {
    const key = content && content.key;
    if (key === item.labelKey) return;
    item.labelKey = key;
    item.marker.unbindTooltip();
    if (!content) return;

    item.marker.bindTooltip(labelElement(content), {
        permanent: true,
        direction: 'top',
        className: 'marker-label',
        offset: [0, -10], // Leaflet adds 6 pixels for the arrow, hence LABEL_GAP
        interactive: true, // tapping the label acts like tapping the marker...
        bubblingMouseEvents: false, // ...and not like tapping the map, which closes the sheet
    });
}

function updateDistances() {
    for (const item of items) {
        item.distance = distance(userPosition, positionOf(item.grave));
        const badge = item.card.querySelector('.dist-badge');
        badge.textContent = `${Math.round(item.distance)}m`;
        badge.style.display = 'inline-block';
    }
}

// --- Bottom sheet ---

async function showGrave(grave) {
    openGrave = grave;
    updateGraveStatus(grave.id);
    $('sheet-name').textContent = nameOf(grave);
    $('wiki-bio').textContent = t('loading');
    $('wiki-img').style.display = 'none';
    $('wiki-link').style.display = 'none';
    $('bottom-sheet').classList.add('open');

    const requestedLang = lang;
    const summary = await fetchWikiSummary(wikiTitleOf(grave), lang);
    if (openGrave !== grave || lang !== requestedLang) return; // something else was opened meanwhile

    $('wiki-bio').textContent = (summary && summary.extract) || t('noBio');
    if (summary && summary.thumbnail) {
        $('wiki-img').src = summary.thumbnail.source;
        $('wiki-img').style.display = 'block';
    }
    if (summary && summary.content_urls) {
        $('wiki-link').href = summary.content_urls.desktop.page;
        $('wiki-link').style.display = 'inline-block';
    }
}

async function fetchWikiSummary(title, wikiLang) {
    if (!title) return null;
    try {
        return await fetchJSON(`https://${wikiLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`);
    } catch {
        return null;
    }
}

function closeSheet() {
    $('bottom-sheet').classList.remove('open');
}

// --- Itineraries ---

// Runs the action once the path network and the user's position are available.
function whenRoutable(action) {
    if (!network) {
        alert(t(networkFailed ? 'networkError' : 'loadingNetwork'));
    } else if (!userPosition) {
        afterFirstPosition = action;
        startTracking();
    } else {
        action();
    }
}

function routeTo(graves) {
    return network.route(userPosition, graves.map(grave => ({ id: grave.id, position: positionOf(grave) })));
}

function startRouteTo(grave) {
    const legs = routeTo([grave]);
    if (legs.length === 0) alert(t('noRoute'));
    else startItinerary(legs);
}

// The app picks the order of the stops; the user can only remove some.
function previewRoute(graves) {
    previewLegs = routeTo(graves);
    $('route-preview').classList.toggle('open', previewLegs.length > 0);
    renderPreview();
}

function renderPreview() {
    $('route-preview-title').textContent = `${t('routePreviewTitle')} (${previewLegs.length})`;
    $('route-preview-list').replaceChildren(...previewLegs.map((leg, index) => {
        const row = document.createElement('div');
        row.className = 'preview-row';
        row.innerHTML = `
            <span class="preview-index">${index + 1}</span>
            <div class="preview-info"><strong></strong><span>${Math.round(leg.dist)} m</span></div>
            <button class="preview-remove">✕</button>
        `;
        row.querySelector('strong').textContent = nameOf(itemsById.get(leg.id).grave);
        row.querySelector('.preview-remove').onclick = () => {
            previewRoute(previewLegs.filter(other => other !== leg).map(other => itemsById.get(other.id).grave));
        };
        return row;
    }));
}

function closePreview() {
    $('route-preview').classList.remove('open');
}

function startItinerary(legs) {
    itinerary = new Itinerary(network, legs);
    setMapView(true);
    onItineraryChange();
    // Centre on the route rather than on the user, who may be far from the cemetery.
    map.fitBounds(routeLine.getBounds(), { padding: [40, 40] });
}

function stopItinerary() {
    itinerary = null;
    onItineraryChange();
}

function advanceItinerary() {
    itinerary.advance(userPosition);
    onItineraryChange();
}

// Call when stops have been added or removed.
function onItineraryChange() {
    if (itinerary && itinerary.finished) itinerary = null;
    drawRoute();
    updateStopCard();
    updateRouteButton();
    updateVisibleGraves();
}

function drawRoute() {
    if (routeLine) routeLine.remove();
    routeLine = null;
    if (!itinerary) return;
    const { coords } = itinerary;
    if (distance(userPosition, coords[0]) <= MAX_CONNECTOR_DIST) coords.unshift(userPosition);
    routeLine = L.polyline(coords, { color: '#4a90e2', weight: 5, opacity: 0.85 }).addTo(map);
}

function updateStopCard() {
    $('current-stop-card').classList.toggle('active', itinerary !== null);
    if (!itinerary) return;
    $('stop-label').textContent = t('nextStop');
    $('stop-name').textContent = nameOf(itemsById.get(itinerary.currentStopId).grave);
    $('stop-dist').textContent = `${Math.round(itinerary.remainingDistance)} m`;
}

// The same button starts the itinerary through starred graves and cancels the current one.
function updateRouteButton() {
    const button = $('btn-route-all');
    const canStart = !isMapView && onlySaved && saved.size > 0;
    button.style.display = itinerary || canStart ? 'flex' : 'none';
    button.classList.toggle('cancel', itinerary !== null);
    button.textContent = itinerary ? t('cancelRoute') : `${t('routeAll')} (${saved.size})`;
}

// --- Geolocation ---

function startTracking() {
    if (isTracking) return;
    isTracking = true;
    $('btn-locate').classList.add('locating');
    map.locate({ watch: true, enableHighAccuracy: true });
}

function stopTracking() {
    isTracking = false;
    $('btn-locate').classList.remove('locating');
    map.stopLocate();
}

function onPosition({ latlng }) {
    const isFirst = !userPosition;
    userPosition = [latlng.lat, latlng.lng];
    if (isFirst) {
        map.setView(userPosition, 18);
        userMarker = createUserMarker(userPosition).addTo(map);
    } else {
        userMarker.setLatLng(userPosition);
    }

    updateDistances();
    if (onlyNearby) updateVisibleGraves();

    if (itinerary) {
        const reached = itinerary.moveTo(userPosition);
        reached.forEach(markVisited);
        if (reached.length > 0) {
            onItineraryChange();
        } else {
            drawRoute();
            updateStopCard();
        }
    }

    if (afterFirstPosition) {
        const action = afterFirstPosition;
        afterFirstPosition = null;
        action();
    }
}

function onPositionError({ code }) {
    // Once a position is known, a lost signal is usually temporary: keep listening.
    const PERMISSION_DENIED = 1;
    if (userPosition && code !== PERMISSION_DENIED) return;

    stopTracking();
    afterFirstPosition = null;
    onlyNearby = false;
    $('btn-nearby').classList.remove('active');
    updateVisibleGraves();
    alert(t('locError'));
}

// --- Views and language ---

function setMapView(showMap) {
    isMapView = showMap;
    $('list-view').classList.toggle('active', !isMapView);
    updateViewToggle();
    updateRouteButton();
}

function updateViewToggle() {
    $('view-toggle').innerHTML = `${isMapView ? LIST_ICON : MAP_ICON} <span>${isMapView ? t('list') : t('map')}</span>`;
}

function updateLanguage() {
    document.title = t('title');
    $('sheet-intro').textContent = t('hereLies');
    $('search-bar').placeholder = t('search');
    $('btn-lang').textContent = lang.toUpperCase();
    $('load-error').textContent = t('loadError');
    $('sheet-directions').textContent = t('directions');
    $('route-preview-start').textContent = t('startItinerary');
    $('stop-visited-btn').textContent = t('visitedBtn');
    $('stop-skip-btn').textContent = t('skipBtn');
    for (const { grave, card } of items) {
        card.querySelector('.grave-name').textContent = nameOf(grave);
        card.querySelector('p').textContent = allOccupations(occupationsOf(grave), grave.gender) || '...';
    }
    updateViewToggle();
    updateRouteButton();
    updateStopCard();
    updateVisibleGraves();
    renderPreview();
    if ($('bottom-sheet').classList.contains('open')) showGrave(openGrave);
}

// --- Data ---

async function fetchJSON(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.json();
}

async function loadGraves() {
    try {
        (await fetchJSON('graves.json')).forEach(addGrave);
        updateLanguage();
    } catch (err) {
        console.error('Unable to load the graves:', err);
        $('load-error').hidden = false;
    }
}

async function loadNetwork() {
    try {
        network = new PathNetwork(await fetchJSON('network.json'));
    } catch (err) {
        console.error('Unable to load the path network:', err);
        networkFailed = true;
    }
}

// --- Events ---

$('search-bar').oninput = updateVisibleGraves;

$('btn-nearby').onclick = () => {
    onlyNearby = !onlyNearby;
    $('btn-nearby').classList.toggle('active', onlyNearby);
    if (onlyNearby && !userPosition) {
        startTracking(); // the filter applies once the position is known
        return;
    }
    if (onlyNearby) map.setView(userPosition, 18);
    updateVisibleGraves();
};

$('btn-saved').onclick = () => {
    onlySaved = !onlySaved;
    $('btn-saved').classList.toggle('active', onlySaved);
    updateVisibleGraves();
    updateRouteButton();
};

$('btn-lang').onclick = () => {
    lang = lang === 'fr' ? 'en' : 'fr';
    updateLanguage();
};

$('view-toggle').onclick = () => {
    closeSheet();
    setMapView(!isMapView);
};

$('btn-locate').onclick = () => (isTracking ? stopTracking() : startTracking());

$('btn-route-all').onclick = () => {
    if (itinerary) stopItinerary();
    else whenRoutable(() => previewRoute(items.filter(i => saved.has(i.grave.id)).map(i => i.grave)));
};

$('route-preview-close').onclick = closePreview;
$('route-preview-start').onclick = () => {
    closePreview();
    startItinerary(previewLegs);
};

$('stop-visited-btn').onclick = () => {
    markVisited(itinerary.currentStopId);
    advanceItinerary();
};
$('stop-skip-btn').onclick = advanceItinerary;

$('sheet-star').onclick = () => toggleSaved(openGrave.id);
$('sheet-visited').onclick = () => toggleVisited(openGrave.id);
$('sheet-directions').onclick = () => {
    const grave = openGrave;
    whenRoutable(() => startRouteTo(grave));
};
$('close-sheet').onclick = closeSheet;

map.on('click', closeSheet);
map.on('moveend', updateMarkers);
map.on('locationfound', onPosition);
map.on('locationerror', onPositionError);

updateLanguage();
loadGraves();
loadNetwork();
