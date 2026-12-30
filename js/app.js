/* global L */
import { COLUMBARIUM, GATES, MAIN_ENTRANCE, bestGate, isNearCemetery, isWithinWall } from './cemetery.js';
import { pickLanguage, strings } from './i18n.js';
import { Itinerary } from './itinerary.js';
import { labels } from './labels.js';
import { Background, columbariumIcon, createMap, createUserMarker, graveIcon, leaveRoomForPanel, limitZoomOut } from './map.js';
import { canInstallByHand, isAppleMobile, keepOffline, watchInstallation } from './offline.js';
import { PathNetwork, distance } from './routing.js';
import { Progress } from './progress.js';
import { selectForMap, selectLabels } from './selection.js';
import { graveLink, readLink, summarizeNames, walkFrom, walkIdOf, walkLink } from './share.js';
import { StoredSet, StoredVisits } from './storage.js';
import { formatDate, formatDistance, formatDuration, formatYears, labelOccupation, mapsLink, normalize, toDate } from './text.js';
import { BEFORE, ERAS, FIRST_YEAR, countByYear, eraIndex, eraSpan, isAround, isEra, middleOf, yearSpan } from './timeline.js';
import { VERSION } from './version.js';
import { Walk } from './walk.js';
import { reasons, walks } from './walks.js';

const MAX_LABELS = 15;
const LABEL_GAP = 16; // pixels between the centre of a dot and its label
const SCREEN_AREA_PER_DOT = 8000; // in square pixels: about 40 dots on a phone
const NEARBY_DIST = 100; // metres
const PRECISE = 30; // metres: with a position vaguer than this, stops have to be ticked off by hand
const NEARLY_THERE = 50; // metres: closer than this, the time to walk is of no use
const SAME_PLACE_DIST = 1.5; // metres: closer than this, dots overlap even when zoomed in
const DOT_MARGIN = 20; // pixels: closer to the side of the screen, a dot is easily missed
const MAX_CONNECTOR_DIST = 300; // further away than this, don't draw a line from the user to the route

const MIN_SWIPE = 25; // pixels
const INITIAL_YEAR = 1900; // the timeline opens on its era

// localStorage keys
const WELCOME_SEEN = 'helpSeen';
const LANGUAGE = 'lang';
const MAP_STYLE = 'mapStyle';
const SHARED_WALK = 'sharedWalk'; // the id of the last one received

const TOAST_TIME = 5000; // milliseconds
const WALK_UPDATE_INTERVAL = 100; // milliseconds between route updates during a preview

const BIOS = { fr: 'bios-fr.json', en: 'bios-en.json' };

const $ = id => document.getElementById(id);

const map = createMap('map');
const background = new Background(map);
const saved = new StoredSet('itinerary');
const visited = new StoredVisits('visited');
const progress = new Progress('walk');
// With a column on the left, and the map always visible next to it. Also in style.css.
const columnLayout = matchMedia('(min-width: 800px), (min-width: 560px) and (max-height: 500px)');
const sideways = matchMedia('(min-width: 560px) and (max-height: 500px)'); // a phone, with a short column

// One entry per grave, most famous first: { grave, row, searchText, matches, distance }
const items = [];
const itemsById = new Map();

// What can be drawn on the map, most famous first: { items, position, marker, labelKey }
// Each spot stands for the people sharing a grave, or for everyone in the columbarium without a
// better position.
const spots = [];
const spotsById = new Map(); // by grave id
let columbarium = null; // the spot of the columbarium

let lang = pickLanguage(localStorage.getItem(LANGUAGE), navigator.languages);
let tab = 'explore'; // or 'walks', 'own', 'info'
let isListOpen = false; // above the map, or next to it when there is a column
let onlyNearby = false;
let span = null; // { from, to }: only show the people who were around then; see timeline.js
let lastSpan = null; // before the filter was removed
let lastYear = 0; // of the timeline
let isTimelineOpen = false;
let openGrave = null; // the grave last shown in the bottom sheet
let selectedSpot = null; // where it is, while the sheet is open
let showEveryone = false; // in the columbarium, whatever the search and the filters
let listedFirst = new Set(); // ids of the people to look for in the columbarium

let isTracking = false;
let isLocationOptional = false; // when true, don't bother the user if it is unavailable
let hasLocationFailed = false; // unlike when the user is simply too far away
let userPosition = null; // [lat, lng], only ever set near the cemetery
let isUserInside = null; // the cemetery, once there is a position
let wall = null; // of the cemetery
let userMarker = null;

let network = null;
let networkFailed = false;
const OWN_WALK = 'own'; // its id among the ready-made walks
let isPlanning = false; // a walk is shown before starting it
let plannedWalk = null; // the ready-made walk it comes from, or null for the user's own
let plannedLegs = [];
const removedStops = new Map(); // from the user's own walk since it was opened: id -> place in the list
let isPlanFolded = false; // to see more of the map
let itinerary = null; // when walking
let walkingStops = []; // ids of all its stops, in order, with those already done
let destination = null; // when only showing the way to this grave, which is not a walk
let hasArrived = false; // there
let gate = null; // where to go in to get there, for someone who is not in the cemetery yet
let chosenGate = null; // by the user, instead of the best one
let isStopListOpen = false;
let routeLine = null;
let preview = null; // imaginary walk in progress: { walk, marker, reached, frame }

const t = key => strings[lang][key];
const nameOf = grave => grave[`name_${lang}`];
const occupationsOf = grave => grave[`occupation_${lang}`];
const bestKnownFor = grave => labels[grave.id] && labels[grave.id][lang];
const wikiTitleOf = grave => grave[`wiki_${lang}`];
const positionOf = grave => [grave.lat, grave.lng];
const yearsOf = grave => formatYears(grave, t('circa'));
const nicheOf = grave => (grave.niche ? `${t('niche')} ${grave.niche}` : '');
const placeOf = grave => (grave.columbarium ? [t('columbarium'), nicheOf(grave)].filter(Boolean).join(', ') : '');
const reasonOf = grave => (reasons[grave.id] ? reasons[grave.id][lang] : '');
const joined = (...parts) => parts.filter(Boolean).join(' · ');

// --- Screens ---

// Everything on the screen follows from the current tab, unless a walk is planned or followed.
function currentScreen() {
    if (itinerary || hasArrived) return 'walking';
    return isPlanning ? 'plan' : tab;
}

// Call when something that changes the screen has changed.
function showScreen() {
    const screen = currentScreen();
    $('app-wrapper').dataset.screen = screen;
    for (const button of document.querySelectorAll('#tabs button')) {
        if (button.dataset.tab === tab) button.setAttribute('aria-current', 'page');
        else button.removeAttribute('aria-current');
    }
    $('own-empty').hidden = items.length === 0 || savedGraves().length > 0;
    updateCoveredHeight();
    updateRoomForPanels();
}

function showTab(name) {
    hideToast();
    forgetLink();
    closeSheets();
    if (tab === 'walks') endWelcome();
    const isSame = tab === name && !isPlanning;
    tab = name;
    isPlanning = false;
    hasArrived = false;
    if (name === 'walks') {
        renderWalks();
        $('walks').scrollTop = 0;
    }
    if (name === 'info') {
        $('info').scrollTop = 0;
        drawMapSamples();
    }
    if (name === 'explore' && isSame) uncoverMap();
    onWalkChange();
    if (name === 'own') openOwnWalk();
}

function endWelcome() {
    localStorage.setItem(WELCOME_SEEN, 'true');
    $('walks').classList.remove('welcome');
}

const isOpen = id => $(id).classList.contains('open');

function openList(isOpening) {
    isListOpen = isOpening;
    $('app-wrapper').classList.toggle('list-open', isListOpen);
    $('explore-fold').setAttribute('aria-expanded', isListOpen);
    updateRoomForPanels();
}

// In a column, the list is next to the map, and only folded by its button.
function uncoverMap() {
    if (isListOpen && !columnLayout.matches) openList(false);
}

// The height taken by the tabs and the panel at the bottom: the buttons and the credits go above.
function updateCoveredHeight() {
    const [explore, plan, walking, tabs] = ['explore-top', 'plan', 'walking', 'tabs'].map(id => $(id).offsetHeight);
    const screen = currentScreen();
    const covered = columnLayout.matches ? 0 : { explore: explore + tabs, plan: plan + tabs, walking }[screen] ?? tabs;
    $('app-wrapper').style.setProperty('--covered', `${covered}px`);
    // The short messages stay above everything, as they come from buttons in the panels too
    const sheet = Math.max(0, ...['bottom-sheet', 'columbarium'].filter(isOpen).map(id => $(id).offsetHeight + tabs));
    const panel = screen === 'explore' && isListOpen ? tabs : covered; // the list goes up to the search
    $('app-wrapper').style.setProperty('--below-toast', `${columnLayout.matches ? 0 : sheet || panel}px`);
}

// Whether the whole height of the column is taken. The map is then only on the right of it.
// Otherwise, the map takes the whole screen, below the few things that are on the left.
function isColumnFull() {
    const screen = currentScreen();
    return screen === 'walks' || screen === 'info' || (screen === 'explore' && isListOpen) || (screen === 'plan' && !isPlanFolded);
}

// The cemetery can only be moved further when a panel would hide a part of it.
function updateRoomForPanels() {
    const isSheetOpen = isOpen('bottom-sheet') || isOpen('columbarium');
    $('app-wrapper').classList.toggle('sheet-open', isSheetOpen);
    $('app-wrapper').classList.toggle('column-full', isColumnFull());
    map.invalidateSize({ animate: false }); // keeps the same place in the middle
    const isCovered = isPlanning || itinerary !== null || isSheetOpen;
    if (!columnLayout.matches) leaveRoomForPanel(map, isCovered ? 'above' : '');
    else leaveRoomForPanel(map, isCovered && !isColumnFull() ? 'beside' : '');
    updateCoveredHeight();
    limitZoom();
}

function limitZoom() {
    const margins = isColumnFull() ? { left: 20, top: 20, right: 20, bottom: 20 } : mapMargins();
    limitZoomOut(map, columnLayout.matches && !sideways.matches, margins);
}

// What the panels leave of the map, in pixels from each side, with room for a label above a dot
function mapMargins() {
    if (columnLayout.matches && isColumnFull()) return { left: 45, top: 70, right: 70, bottom: 40 };
    const screen = currentScreen();
    const isOnWalk = screen === 'plan' || screen === 'walking';
    const sheet = ['bottom-sheet', 'columbarium'].find(isOpen);
    const isFolded = !sheet && ((screen === 'explore' && !isListOpen) || (screen === 'plan' && isPlanFolded));
    if (sideways.matches || (columnLayout.matches && !isFolded)) {
        return { left: $('plan').offsetWidth + 36, top: 70, right: 70, bottom: 40 };
    }
    const sheetHeight = sheet ? parseFloat(getComputedStyle($(sheet)).maxHeight) : 0; // it grows once the biography is there
    const panel = { explore: 'explore-top', plan: 'plan', walking: 'walking' }[screen];
    const panelHeight = panel ? $(panel).offsetHeight : 0;
    const tabsHeight = screen === 'walking' ? 0 : $('tabs').offsetHeight;
    return { left: 45, top: isOnWalk ? 55 : 165, right: 45, bottom: tabsHeight + Math.max(sheetHeight, panelHeight) + 20 };
}

function showOnMap(coords, maxZoom = 18) {
    const { left, top, right, bottom } = mapMargins();
    map.fitBounds(coords, { paddingTopLeft: [left, top], paddingBottomRight: [right, bottom], maxZoom });
}

// Moves the map only if a place is hidden, or too far away to be told from its neighbours.
function revealOnMap(position, minZoom = 0) {
    const { left, top, right, bottom } = mapMargins();
    const { x: width, y: height } = map.getSize();
    const { x, y } = map.latLngToContainerPoint(position);
    const isVisible = x > left && x < width - right && y > top && y < height - bottom;
    if (isVisible && map.getZoom() >= minZoom) return;
    const zoom = Math.max(map.getZoom(), minZoom);
    const free = L.point((left + width - right) / 2, (top + Math.max(top, height - bottom)) / 2);
    const centre = map.project(position, zoom).subtract(free).add(map.getSize().divideBy(2));
    map.setView(map.unproject(centre, zoom), zoom);
}

// --- Messages ---

let answer = null; // to the question being asked

// Resolves to whether the user agreed, or to 'other' for the other way to do it, if any. With only
// one button, it is just a message.
function ask(text, yes, { canCancel = true, other = '' } = {}) {
    if (answer) answer(false);
    $('message-text').textContent = text;
    $('message-yes').textContent = yes;
    $('message-no').hidden = !canCancel;
    $('message-other').textContent = other;
    $('message-other').hidden = !other;
    if (!$('message').open) $('message').showModal();
    return new Promise(resolve => {
        answer = reply => {
            answer = null;
            $('message').close();
            resolve(reply);
        };
    });
}

const tell = text => ask(text, t('ok'), { canCancel: false });

let toastTimer = 0;

// A short message that goes away by itself, with something to do about it
function showToast(text, action = '', onAction = null) {
    clearTimeout(toastTimer);
    $('toast-text').textContent = text;
    $('toast-action').textContent = action;
    $('toast-action').hidden = !action;
    $('toast-action').onclick = () => {
        hideToast();
        onAction();
    };
    $('toast').hidden = false;
    toastTimer = setTimeout(hideToast, TOAST_TIME);
}

function hideToast() {
    $('toast').hidden = true;
}

// --- Graves: rows, markers and labels ---

// People are shown in the same way in every list. A tap opens their biography.
function personRow(grave, { index = '', detail = '', extra = '', onClick }) {
    const row = document.createElement('div');
    row.className = 'person';
    row.dataset.id = grave.id;
    row.innerHTML = `
        <span class="person-index"></span>
        <div class="person-info">
            <strong><span class="person-name"></span> <span class="dates"></span> <span class="visited-badge">✓</span></strong>
            <p class="person-detail"></p>
            <p class="person-extra"></p>
        </div>
        <button class="star-btn"></button>
    `;
    row.querySelector('.person-index').textContent = index;
    row.querySelector('.person-name').textContent = nameOf(grave);
    row.querySelector('.dates').textContent = yearsOf(grave);
    row.querySelector('.person-detail').textContent = detail;
    row.querySelector('.person-extra').textContent = extra;
    row.onclick = onClick;
    row.querySelector('.star-btn').onclick = e => {
        e.stopPropagation();
        toggleSaved(grave.id);
    };
    updateRowStatus(row);
    return row;
}

function updateRowStatus(row) {
    const { id } = row.dataset;
    const star = row.querySelector('.star-btn');
    star.classList.toggle('saved', saved.has(id));
    star.textContent = saved.has(id) ? '★' : '☆';
    star.setAttribute('aria-label', t(saved.has(id) ? 'removeStar' : 'addStar').slice(2));
    row.querySelector('.visited-badge').hidden = !isVisited(id);
}

function addGrave(grave) {
    const searchText = normalize([
        grave.name_fr, grave.name_en, grave.occupation_fr, grave.occupation_en,
        ...Object.values(labels[grave.id] || {}),
        ...(grave.columbarium ? ['columbarium', grave.niche] : []),
    ].join(' '));
    const item = { grave, row: personRow(grave, { onClick: () => showGraveAlone(grave) }), searchText, matches: true, distance: Infinity };
    $('list-view').append(item.row);
    items.push(item);
    itemsById.set(grave.id, item);
    // The columbarium is as famous as the most famous person in it, wherever they are drawn.
    if (grave.columbarium && !columbarium) columbarium = addSpot(COLUMBARIUM, () => openColumbarium());
    addToMap(item);
    updateSpotIcon(spotsById.get(grave.id));
}

function addToMap(item) {
    const { grave } = item;
    const position = positionOf(grave);
    const spot = grave.approximate ? columbarium : spotAt(position) || addSpot(position, openSpot);
    spot.items.push(item);
    spotsById.set(grave.id, spot);
}

function spotAt(position) {
    return spots.find(spot => spot !== columbarium && distance(spot.position, position) < SAME_PLACE_DIST);
}

function addSpot(position, onClick) {
    const spot = { items: [], position, marker: L.marker(position), labelKey: null };
    spot.marker.on('click', () => {
        uncoverMap();
        onClick(spot);
    });
    spots.push(spot);
    return spot;
}

// The stops of the walk being planned or followed, or null.
function currentStops() {
    if (hasArrived) return new Set([destination.id]);
    if (itinerary) return itinerary.stopIds;
    return isPlanning ? new Set(plannedLegs.map(leg => leg.id)) : null;
}

// The people that a spot currently stands for: the next stops during a walk, otherwise
// those who match the search and the filters.
function shownAt(spot) {
    const stops = currentStops();
    const stopsHere = stops ? spot.items.filter(item => stops.has(item.grave.id)) : [];
    const matching = spot.items.filter(item => item.matches);
    return [stopsHere, matching, spot.items].find(list => list.length > 0);
}

// Opens the most famous person there; the sheet links to the others.
function openSpot(spot) {
    showGraveAlone(shownAt(spot)[0].grave);
}

function updateSpotIcon(spot) {
    const { marker } = spot;
    const isSaved = spot.items.some(item => saved.has(item.grave.id));
    const isSelected = spot === selectedSpot;
    marker.setIcon(spot === columbarium
        ? columbariumIcon({ isSaved, isSelected })
        : graveIcon({ isSaved, isSelected, isVisited: spot.items.some(item => isVisited(item.grave.id)) }));
    marker.setZIndexOffset(isSelected ? 1500 : isSaved ? 1000 : 0);
}

// Makes the grave whose biography is open stand out; null when there is none.
function selectSpot(spot) {
    const previous = selectedSpot;
    if (spot === previous) return;
    selectedSpot = spot;
    if (previous) updateSpotIcon(previous);
    if (spot) updateSpotIcon(spot);
    updateMarkers();
}

function isVisited(id) {
    return visited.has(id) || (preview !== null && preview.reached.has(id));
}

// Reflects the starred and visited status of a grave everywhere it appears.
function updateGraveStatus(id) {
    updateSpotIcon(spotsById.get(id));
    for (const row of document.querySelectorAll(`.person[data-id="${id}"]`)) updateRowStatus(row);
    if (openGrave && openGrave.id === id) {
        $('sheet-star').classList.toggle('saved', saved.has(id));
        $('sheet-star').textContent = t(saved.has(id) ? 'removeStar' : 'addStar');
        $('sheet-visited').classList.toggle('visited', visited.has(id));
        $('sheet-visited').textContent = visitOf(id);
    }
}

// Ignores the ids of graves that have since been removed from the map.
function savedGraves() {
    return items.map(({ grave }) => grave).filter(grave => saved.has(grave.id));
}

function toggleSaved(id) {
    const isAdded = !saved.has(id);
    const isOwnPlan = isPlanning && !plannedWalk;
    if (isAdded) removedStops.delete(id);
    else if (isOwnPlan) removedStops.set(id, planRows().indexOf(id));
    setSaved([id], isAdded);
    if (isOwnPlan) {
        planRoute(savedGraves(), { keepView: true });
    } else if (isAdded && !isPlanning && !itinerary) {
        if (tab === 'own') openOwnWalk();
        else showToast(t('added'), t('see'), () => showTab('own'));
    }
}

// The starred graves are the user's own walk.
function setSaved(ids, isSaved) {
    for (const id of ids) {
        saved.set(id, isSaved);
        updateGraveStatus(id);
    }
    const count = savedGraves().length;
    $('own-count').textContent = count;
    $('own-count').hidden = count === 0;
    $('own-empty').hidden = count > 0;
    updateMarkers();
    if (isPlanning) renderPlan();
    if (isSaved) keepPhotos();
}

function visitOf(id) {
    if (!visited.has(id)) return t('markVisited');
    const date = visited.dateOf(id);
    if (!date) return t('visitedBefore');
    return date === toDate(new Date()) ? t('visitedToday') : t('visitedOn').replace('{date}', formatDate(date, lang));
}

// A visit from another day can be replaced with one today. A tap by mistake is undone with another.
async function changeVisit(id) {
    const isOld = visited.has(id) && visited.dateOf(id) !== toDate(new Date());
    const reply = isOld ? await ask(visitOf(id), t('visitedAgain'), { other: t('unmarkVisited') }) : !visited.has(id) || 'other';
    if (!reply) return;
    if (reply !== 'other') {
        markVisited(id);
        return;
    }
    for (const other of visitedWith(id)) {
        visited.remove(other);
        updateGraveStatus(other);
    }
}

// Those who share a grave are visited together, unlike those of the columbarium.
function visitedWith(id) {
    return graveOf(id).columbarium ? [id] : spotsById.get(id).items.map(({ grave }) => grave.id);
}

function markVisited(id) {
    for (const other of visitedWith(id)) {
        visited.add(other, toDate(new Date()));
        updateGraveStatus(other);
    }
}

function searchWords() {
    return normalize($('search-bar').value).split(' ').filter(Boolean);
}

// Applies the search and the filters to the list and the map. Walks suspend them, to show all
// their stops.
function updateVisibleGraves() {
    const words = searchWords();
    const isFiltering = currentStops() === null;
    for (const item of items) {
        item.matches = !isFiltering || (words.every(word => item.searchText.includes(word))
            && (!span || isAround(item.grave, span))
            && (!onlyNearby || item.distance < NEARBY_DIST));
        item.row.hidden = !item.matches;
        item.row.style.order = onlyNearby && userPosition ? Math.round(item.distance) : '';
        if (item.matches) updateListRow(item, words);
    }
    const count = items.filter(item => item.matches).length;
    const isSingular = count === 1 || (count === 0 && lang === 'fr');
    $('explore-count').textContent = items.length === 0 ? t('loading') : `${count} ${t(isSingular ? 'grave' : 'graves')}`;
    $('no-results').hidden = items.length === 0 || count > 0;
    $('search-clear').hidden = $('search-bar').value === '';
    updateFilters();
    renderColumbarium();
    updateMarkers();
}

function updateListRow({ grave, row, distance: metres }, words) {
    row.querySelector('.person-detail').textContent = labelContent(grave, words).occupation;
    row.querySelector('.person-extra').textContent = joined(userPosition && formatDistance(metres, lang), placeOf(grave));
}

function clearFilters() {
    $('search-bar').value = '';
    onlyNearby = false;
    if (span) clearTimeline();
    else updateVisibleGraves();
}

// --- Filters: period and distance ---

function setSpan(value) {
    span = value;
    updateVisibleGraves();
}

function openTimeline(open) {
    isTimelineOpen = open;
    if (open) closeSheets(); // both do not fit on small screens
    if (open && !span) span = lastSpan || eraSpan(eraIndex(INITIAL_YEAR), lastYear);
    updateVisibleGraves();
}

function clearTimeline() {
    lastSpan = span;
    isTimelineOpen = false;
    setSpan(null);
}

// A filter is always shown while it applies, so that it is clear why some graves are missing.
function updateFilters() {
    const isOpenOnTop = span !== null && isTimelineOpen;
    $('timeline').hidden = !isOpenOnTop;
    $('filters').hidden = isOpenOnTop;
    $('app-wrapper').classList.toggle('timeline-open', isOpenOnTop);
    $('filter-nearby').classList.toggle('active', onlyNearby);
    $('filter-nearby').classList.toggle('waiting', onlyNearby && !userPosition);
    $('filter-period').classList.toggle('active', span !== null);
    $('filter-period-name').textContent = t('period');
    if (span) updateTimeline();
}

function updateTimeline() {
    const era = eraIndex(span.from);
    const eraName = t(ERAS[era].name);
    const isWholeEra = isEra(span);
    const years = isWholeEra ? `${span.from}–${span.to}` : span.from;
    $('timeline').classList.toggle('whole-era', isWholeEra);
    $('timeline-era').textContent = eraName;
    $('timeline-years').textContent = span.from < FIRST_YEAR ? '' : years;
    $('timeline-count').textContent = `${items.filter(item => item.matches).length} ${t('alive')}`;
    $('filter-period-name').textContent = isWholeEra ? eraName : span.from;
    $('timeline-slider').value = middleOf(span);
    $('timeline-slider').setAttribute('aria-valuetext', isWholeEra ? eraName : `${span.from}, ${eraName}`);
    $('timeline-previous').disabled = era === 0;
    $('timeline-next').disabled = era === ERAS.length - 1;
    [...$('timeline-curve').children].forEach((shape, index) => shape.classList.toggle('current', isWholeEra && index === era));
}

function selectEra(step) {
    setSpan(eraSpan(eraIndex(span.from) + step, lastYear));
}

// Draws the number of people around in each year, with a different shade for each era.
function setUpTimeline() {
    const graves = items.map(item => item.grave);
    lastYear = Math.max(...graves.map(grave => grave.died || 0));
    $('timeline-slider').min = BEFORE;
    $('timeline-slider').max = lastYear;

    const counts = countByYear(graves, lastYear);
    const top = Math.max(...counts);
    $('timeline-curve').setAttribute('viewBox', `0 0 ${lastYear - BEFORE} ${top}`);
    $('timeline-curve').innerHTML = ERAS.map(({ from }, index) => {
        const to = index + 1 < ERAS.length ? ERAS[index + 1].from : lastYear;
        const points = counts.slice(from - BEFORE, to - BEFORE + 1).map((count, i) => `${from - BEFORE + i},${top - count}`);
        return `<polygon class="era" points="${from - BEFORE},${top} ${points.join(' ')} ${to - BEFORE},${top}"/>`;
    }).join('');

    $('timeline-axis').replaceChildren(...[1800, 1900, 2000].map(century => {
        const mark = document.createElement('span');
        mark.textContent = century;
        mark.style.left = `${(century - BEFORE) / (lastYear - BEFORE) * 100}%`;
        return mark;
    }));
}

function showNearby(isOn) {
    onlyNearby = isOn;
    if (onlyNearby && !userPosition) startTracking(); // the filter applies once the position is known
    if (onlyNearby && userPosition) revealOnMap(userPosition, 18);
    updateVisibleGraves();
}

// Moves the map to the graves found, unless some of them can already be seen.
function showResults() {
    if (searchWords().length === 0) return;
    const found = spots.filter(spot => spot.items.some(item => item.matches)).map(spot => spot.position);
    const { x: width, y: height } = map.getSize();
    const { left, top, bottom } = mapMargins();
    const isInSight = position => {
        const { x, y } = map.latLngToContainerPoint(position);
        return x > left - DOT_MARGIN && x < width - DOT_MARGIN && y > top && y < height - bottom;
    };
    if (found.length > 0 && !found.some(isInSight)) showOnMap(found, Math.max(map.getZoom(), 17));
}

// Drawing every grave would be slow and cluttered: see selectForMap for the ones shown.
function updateMarkers() {
    const words = searchWords();
    const stops = currentStops();
    const isStop = spot => stops !== null && spot.items.some(({ grave }) => stops.has(grave.id));
    const isPinned = spot => spot === selectedSpot || isStop(spot) || spot.items.some(({ grave }) => saved.has(grave.id));
    const view = map.getBounds();
    const { x: width, y: height } = map.getSize();
    const selected = selectForMap(spots.filter(spot => spot === selectedSpot || isStop(spot) || (!isPlanning && spot.items.some(item => item.matches))), {
        limit: Math.round(width * height / SCREEN_AREA_PER_DOT),
        isPinned,
        isPreferred: spot => spot.items.some(({ grave }) => isVisited(grave.id)),
        isInView: ({ position }) => view.contains(position),
    });

    for (const spot of spots) {
        if (selected.has(spot)) {
            spot.marker.addTo(map);
            // Before a walk only its stops are shown. During it they stand out, to keep the route visible.
            spot.marker.setOpacity(stops && !isStop(spot) && spot !== selectedSpot ? 0.5 : 1);
        } else {
            setLabel(spot, null);
            spot.marker.remove();
        }
    }

    // The selected grave gets its label first, then the pinned ones, then the most famous.
    const candidates = [...selected]
        .filter(spot => !stops || isStop(spot) || spot === selectedSpot)
        .sort((a, b) => (b === selectedSpot) - (a === selectedSpot))
        .map(spot => {
            const content = spot === columbarium ? columbariumLabel() : spotLabel(spot, words);
            return { item: spot, content, box: labelBox(spot, content) };
        });
    const labelled = selectLabels(candidates, MAX_LABELS);
    for (const spot of selected) {
        if (!labelled.has(spot)) setLabel(spot, null);
    }
    for (const { item, content } of candidates) {
        if (labelled.has(item)) setLabel(item, content);
    }
}

function labelContent(grave, words) {
    const occupation = labelOccupation(bestKnownFor(grave), occupationsOf(grave), words, grave.gender, nameOf(grave));
    return { name: nameOf(grave), occupation, key: `${nameOf(grave)}\n${occupation}` };
}

// Two people sharing a grave are both named; more are counted.
function spotLabel(spot, words) {
    const [first, ...others] = shownAt(spot).map(item => item.grave);
    if (others.length === 0) return labelContent(first, words);
    const alsoThere = others.length === 1 ? `& ${nameOf(others[0])}` : `+ ${others.length} ${t('others')}`;
    return { name: nameOf(first), alsoThere, key: `${nameOf(first)}\n${alsoThere}` };
}

// Names the person there when the search or the filters leave only one, and the stops of a walk.
function columbariumLabel() {
    const stops = currentStops();
    const stopsHere = stops ? columbarium.items.filter(({ grave }) => stops.has(grave.id)) : [];
    if (stopsHere.length > 0) {
        const names = stopsHere.map(({ grave }) => nameOf(grave)).join(', ');
        return { name: t('columbarium'), occupation: names, key: `${t('columbarium')}\n${names}` };
    }
    const matching = items.filter(item => item.grave.columbarium && item.matches);
    const detail = matching.length === 1 ? nameOf(matching[0].grave) : `${matching.length} ${t('people')}`;
    return { name: t('columbarium'), occupation: detail, key: `${t('columbarium')}\n${detail}` };
}

function labelElement({ name, occupation, alsoThere }) {
    const element = document.createElement('div');
    element.append(name);
    if (alsoThere) element.append(document.createElement('br'), alsoThere);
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

// The area of the map that a label would cover.
function labelBox({ position }, content) {
    const { x, y } = map.latLngToContainerPoint(position);
    const { width, height } = labelSize(content);
    const bottom = y - LABEL_GAP;
    return { left: x - width / 2, right: x + width / 2, top: bottom - height, bottom };
}

// Shows a label next to a marker; null removes it.
function setLabel(spot, content) {
    const key = content && content.key;
    if (key === spot.labelKey) return;
    spot.labelKey = key;
    spot.marker.unbindTooltip();
    if (!content) return;

    spot.marker.bindTooltip(labelElement(content), {
        permanent: true,
        direction: 'top',
        className: 'marker-label',
        offset: [0, -10], // Leaflet adds 6 pixels for the arrow, hence LABEL_GAP
        interactive: true, // tapping the label acts like tapping the marker...
        bubblingMouseEvents: false, // ...and not like tapping the map, which closes the sheet
    });
}

function updateDistances() {
    for (const item of items) item.distance = distance(userPosition, positionOf(item.grave));
}

// --- Bottom sheet ---

// Unlike showGrave, does not leave the columbarium's list open underneath.
function showGraveAlone(grave) {
    closeSheets();
    showGrave(grave);
}

async function showGrave(grave) {
    openGrave = grave;
    updateGraveStatus(grave.id);
    $('sheet-name').textContent = nameOf(grave);
    $('sheet-years').textContent = formatYears(grave, t('circa'), ' – ');
    $('sheet-age').textContent = grave.age ? t('ageAtDeath').replace('{age}', grave.age) : '';
    renderAlsoHere(grave);
    $('sheet-place').textContent = `${placeOf(grave)} ›`;
    $('sheet-place').hidden = !grave.columbarium;
    $('wiki-bio').textContent = t('loading');
    $('wiki-img').style.display = 'none';
    $('wiki-img').removeAttribute('src');
    $('wiki-link').style.display = 'none';
    if (tab === 'walks' && !isPlanning && !itinerary) endWelcome();
    $('bottom-sheet').classList.add('open');
    $('bottom-sheet').querySelector('.panel-content').scrollTop = 0;
    if (isTimelineOpen) openTimeline(false); // leaves more room for the map
    selectSpot(spotsById.get(grave.id));
    updateRoomForPanels();
    if (!preview) revealOnMap(selectedSpot.position);

    const requestedLang = lang;
    const bio = (await loadBios(lang))[grave.id];
    if (openGrave !== grave || lang !== requestedLang) return; // something else was opened meanwhile

    $('wiki-bio').textContent = bio ? bio.text : t('noBio');
    if (bio && bio.image) $('wiki-img').src = bio.image; // shown once loaded
    if (wikiTitleOf(grave)) {
        $('wiki-link').href = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(wikiTitleOf(grave).replace(/ /g, '_'))}`;
        $('wiki-link').style.display = 'inline-block';
    }
    updateCoveredHeight();
}

// Links to the other people in the same grave.
function renderAlsoHere(grave) {
    const spot = spotsById.get(grave.id);
    const others = spot === columbarium ? [] : spot.items.map(item => item.grave).filter(other => other !== grave);
    $('sheet-also').hidden = others.length === 0;
    $('sheet-also').replaceChildren(t('alsoHere'), ...others.map(other => {
        const link = document.createElement('button');
        link.textContent = `${nameOf(other)} ›`;
        link.onclick = () => showGrave(other);
        return link;
    }));
}

const bios = {}; // promises, by language

function loadBios(biosLang) {
    bios[biosLang] ||= fetchJSON(BIOS[biosLang]).catch(err => {
        console.error('Unable to load the biographies:', err);
        delete bios[biosLang]; // try again next time
        return {};
    });
    return bios[biosLang];
}

// Loads the photos of the starred graves, for sw.js to keep them for later.
async function keepPhotos() {
    if (!navigator.serviceWorker?.controller || !navigator.onLine) return;
    const starred = savedGraves();
    if (starred.length === 0) return;
    const people = await loadBios(lang);
    for (const { id } of starred) {
        const image = people[id]?.image;
        if (image) await fetch(image).catch(() => {}); // without it, the biography is still there
    }
}

function closeSheet() {
    if (!isPlanning) forgetLink();
    $('bottom-sheet').classList.remove('open');
    selectSpot(null);
    updateRoomForPanels();
}

function closeSheets() {
    $('columbarium').classList.remove('open');
    closeSheet();
}

// --- Columbarium ---

function openColumbarium({ everyone = false, stops = [] } = {}) {
    showEveryone = everyone;
    listedFirst = new Set([...savedGraves().map(grave => grave.id), ...stops]);
    closeSheet();
    $('columbarium').classList.add('open');
    if (isTimelineOpen) openTimeline(false);
    updateRoomForPanels();
    renderColumbarium();
    $('columbarium-content').scrollTop = 0;
    revealOnMap(COLUMBARIUM);
}

// Lists the people matching the search and the filters. The order does not change while it is open.
function renderColumbarium() {
    if (!$('columbarium').classList.contains('open')) return;
    const everyone = items.filter(item => item.grave.columbarium);
    const matching = everyone.filter(item => item.matches);
    const shown = showEveryone || matching.length === 0 ? everyone : matching;
    const isFirst = ({ grave }) => listedFirst.has(grave.id);

    $('columbarium-title').textContent = `${t('columbarium')} (${shown.length})`;
    $('columbarium-show-all').hidden = shown.length === everyone.length;
    $('columbarium-list').replaceChildren(
        ...[...shown.filter(isFirst), ...shown.filter(item => !isFirst(item))].map(({ grave }) => personRow(grave, {
            detail: labelContent(grave, searchWords()).occupation,
            extra: nicheOf(grave),
            onClick: () => showGrave(grave),
        })),
    );
}

// --- Planning a walk ---

function canRoute() {
    if (networkFailed) tell(t('networkError'));
    return !networkFailed;
}

// Routes start from the user, or from the main entrance when they are not at the cemetery.
function routeTo(graves, defaultStart = MAIN_ENTRANCE) {
    return routeFrom(userPosition || defaultStart, graves);
}

function routeFrom(start, graves) {
    return network.route(start, graves.map(grave => ({ id: grave.id, position: positionOf(grave) })));
}

const graveOf = id => itemsById.get(id).grave;
const gravesOf = legs => legs.map(leg => graveOf(leg.id));

const plannedId = () => (plannedWalk ? plannedWalk.id : OWN_WALK);
const nameOfWalk = walk => (walk ? (walk.isShared ? t('sharedWalk') : walk.name[lang]) : t('ownWalk'));
const stopsOf = walk => (walk ? walk.stops.filter(id => itemsById.has(id)).map(graveOf) : savedGraves());

// Shows a walk before starting it: a ready-made one, or the user's own when null.
function planWalk(walk) {
    if (!canRoute()) return;
    plannedWalk = walk;
    removedStops.clear();
    foldPlan(false);
    for (const id of ['plan', 'plan-list']) $(id).scrollTop = 0; // which one scrolls depends on the layout
    planRoute(stopsOf(walk));
}

// The app picks the order of the stops.
function planRoute(graves, { keepView = false } = {}) {
    plannedLegs = routeTo(graves);
    isPlanning = plannedLegs.length + removedStops.size > 0;
    if (isPlanning) renderPlan();
    onWalkChange();
    if (!keepView) showPlanOnMap();
}

function showPlanOnMap() {
    if (isPlanning && plannedLegs.length > 0) showOnMap(plannedLegs.flatMap(leg => leg.coords));
}

// To see the part of the map that the panel hides
function foldPlan(isFolded) {
    isPlanFolded = isFolded;
    $('plan').classList.toggle('folded', isFolded);
    $('plan-fold').setAttribute('aria-expanded', !isFolded);
    updateRoomForPanels();
}

// The ids in the list of the planned walk. Those just removed stay at the same place, to be able
// to put them back.
function planRows() {
    const ids = plannedLegs.map(leg => leg.id).filter(id => !removedStops.has(id));
    for (const [id, index] of [...removedStops].sort((a, b) => a[1] - b[1])) ids.splice(index, 0, id);
    return ids;
}

// Without any starred grave, the tab explains how to make a walk.
async function openOwnWalk() {
    await dataLoaded;
    if (tab === 'own' && !itinerary && savedGraves().length > 0) planWalk(null);
}

const doneInPlan = () => progress.doneAmong(plannedId(), plannedLegs.map(leg => leg.id));

function renderPlan() {
    const isOwn = plannedWalk === null;
    const areAllSaved = plannedLegs.every(leg => saved.has(leg.id));
    $('plan-back').hidden = isOwn;
    const isEmpty = plannedLegs.length === 0; // everyone was just removed
    $('plan-clear').hidden = !isOwn && !plannedWalk.isShared;
    $('plan-clear').title = t(isOwn ? 'clearOwn' : 'forgetShared');
    $('plan-clear').setAttribute('aria-label', $('plan-clear').title);
    $('plan-share').disabled = isEmpty;
    $('plan-clear').disabled = isEmpty;
    $('plan-changes').hidden = isOwn;
    $('plan-add-all').classList.toggle('saved', areAllSaved);
    $('plan-add-all').textContent = areAllSaved ? `${t('removeStar')} ›` : t('addAll');

    const done = doneInPlan().length;
    $('plan-preview').hidden = done > 0;
    $('plan-restart').hidden = done === 0;
    $('plan-start').disabled = isEmpty;
    $('plan-preview').disabled = isEmpty;
    $('plan-start').textContent = done > 0 ? `${t('resume')} · ${plannedLegs.length - done} ${t('remaining')}` : t('start');

    const total = plannedLegs.reduce((sum, leg) => sum + leg.dist, 0);
    $('plan-title').textContent = nameOfWalk(plannedWalk);
    const size = `${plannedLegs.length} ${t(plannedLegs.length === 1 ? 'grave' : 'graves')} · ${formatDistance(total, lang)} · ${formatDuration(total)}`;
    const start = t(userPosition ? 'fromPosition' : 'fromEntrance');
    // Always on two lines next to the button, for the list not to move when stops are removed
    $('plan-summary').textContent = isEmpty ? `${t('ownEmpty')}\n\u00a0` : `${size}\n${start}`;
    $('plan-list').replaceChildren(...planRows().map(id => {
        if (removedStops.has(id)) return removedRow(graveOf(id));
        const index = plannedLegs.findIndex(leg => leg.id === id);
        return stopRow(graveOf(id), index, formatDistance(plannedLegs[index].dist, lang));
    }));
}

function stopRow(grave, index, dist = '') {
    return personRow(grave, { index: index + 1, detail: reasonOf(grave), extra: joined(dist, nicheOf(grave)), onClick: () => showGrave(grave) });
}

// As high as the row of a stop, for nothing to move when a star is tapped
function removedRow(grave) {
    const row = personRow(grave, { index: '–', detail: reasonOf(grave), extra: t('removed'), onClick: () => showGrave(grave) });
    row.classList.add('removed');
    return row;
}

// Adds a ready-made walk to the user's own, or replaces it. Once it is there, shows it.
async function addPlannedWalk() {
    const stops = plannedLegs.map(leg => leg.id);
    if (stops.every(id => saved.has(id))) {
        showTab('own');
        return;
    }
    const others = savedGraves().map(grave => grave.id).filter(id => !stops.includes(id));
    if (others.length > 0) {
        const reply = await ask(t('addOrReplace'), t('add'), { other: t('replace') });
        if (!reply) return;
        if (reply === 'other') setSaved(others, false);
    }
    setSaved(stops, true);
}

async function clearPlannedWalk() {
    if (plannedWalk) await forgetSharedWalk(plannedWalk);
    else await clearOwnWalk();
}

async function forgetSharedWalk({ id }) {
    if (!await ask(t('forgetSharedConfirm'), t('remove'))) return;
    localStorage.removeItem(SHARED_WALK);
    if (progress.walk === id) progress.clear();
    showTab('walks');
}

async function clearOwnWalk() {
    if (!await ask(t('clearOwnConfirm'), t('removeAll'))) return;
    isPlanning = false;
    setSaved(savedGraves().map(grave => grave.id), false);
    onWalkChange();
}

// --- Walking ---

// Starts or resumes the planned walk. Without a GPS position, resumes from the last stop.
function startPlannedWalk() {
    const done = doneInPlan();
    const remaining = gravesOf(plannedLegs).filter(grave => !done.includes(grave.id));
    const lastDone = [...progress.done].filter(id => done.includes(id)).at(-1);
    startWalking(routeTo(remaining, lastDone && positionOf(graveOf(lastDone))), { done });
}

function startWalking(legs, { done = [], to = null } = {}) {
    itinerary = new Itinerary(network, legs);
    walkingStops = [...done, ...legs.map(leg => leg.id)];
    destination = to;
    hasArrived = false;
    if (!to) gate = null;
    isStopListOpen = false;
    isPlanning = false;
    closeSheets();
    onWalkChange();
    showOnMap(to ? [...(gate && userPosition ? [userPosition] : []), ...itinerary.coords] : itinerary.legs[0].coords);
    if (preview) return;
    forgetLink(); // from now on, the walk is resumed as any other
    startTracking({ optional: true });
}

// Shows the way to a grave, from the best gate for someone who is not in the cemetery.
function startRouteTo(grave) {
    const position = positionOf(grave);
    gate = userPosition && isUserInside ? null : chosenGate || bestGate(network, position, userPosition);
    const legs = routeFrom(gate ? gate.position : userPosition, [grave]);
    if (legs.length === 0) {
        tell(t('noRoute'));
        return;
    }
    uncoverMap();
    startWalking(legs, { to: grave });
}

// A walk that was going on when the app was closed
function resumeWalk() {
    const walk = walkFrom(progress.walk);
    if (!progress.isActive || networkFailed || (!walk && progress.walk !== OWN_WALK)) return;
    tab = walk ? 'walks' : 'own';
    planWalk(walk);
    if (isPlanning) startPlannedWalk();
}

// The walk can be resumed later from where it was left.
function quitWalking() {
    if (preview) {
        stopPreview();
        return;
    }
    itinerary = null;
    if (destination) {
        showTab('explore');
        return;
    }
    if (progress.done.size > 0) progress.save(progress.walk, progress.done, false);
    else progress.clear();
    closeSheets();
    planWalk(plannedWalk);
}

function finishWalking() {
    itinerary = null;
    if (destination) {
        hasArrived = true;
        gate = null;
        onWalkChange();
        return;
    }
    showToast(t('finished'));
    progress.clear();
    planWalk(plannedWalk);
}

function advanceItinerary() {
    itinerary.advance(userPosition);
    if (itinerary.finished) {
        finishWalking();
        return;
    }
    onWalkChange();
    // Without a GPS position to follow, show the way to the next stop instead.
    if (!userPosition) showOnMap(itinerary.legs[0].coords);
}

// Call when a walk is planned, started or stopped, or when its stops have changed.
function onWalkChange() {
    if (itinerary && !preview && !destination) {
        progress.save(plannedId(), walkingStops.filter(id => !itinerary.stopIds.has(id)), true);
    }
    updateStopCard();
    renderWalkingStops();
    showScreen();
    drawRoute();
    updateUpdateNotice();
    updateVisibleGraves(); // the filters do not apply during a walk
}

function drawRoute() {
    if (routeLine) routeLine.remove();
    routeLine = null;
    const coords = itinerary ? itinerary.coords : isPlanning ? plannedLegs.flatMap(leg => leg.coords) : [];
    if (coords.length === 0) return;
    const position = preview ? preview.walk.position : userPosition;
    if (position && distance(position, coords[0]) <= MAX_CONNECTOR_DIST) coords.unshift(position);
    routeLine = L.polyline(coords, { color: '#4a90e2', weight: 5, opacity: 0.85 }).addTo(map);
}

function updateStopCard() {
    if (!hasArrived && (!itinerary || itinerary.finished)) return;
    const grave = hasArrived ? destination : graveOf(itinerary.currentStopId);
    $('walking').classList.toggle('arrived', hasArrived);
    if (hasArrived || destination) {
        $('stop-label').textContent = t(hasArrived ? 'arrived' : 'goingTo');
    } else {
        const number = walkingStops.length - itinerary.legs.length + 1;
        $('stop-label').textContent = `${t(preview ? 'previewing' : 'nextStop')} · ${number}/${walkingStops.length}`;
    }
    $('stop-name').textContent = nameOf(grave);
    $('stop-reason').textContent = reasonOf(grave);
    const metres = hasArrived ? 0 : itinerary.remainingDistance;
    $('stop-distance').textContent = joined(!hasArrived && formatDistance(metres, lang), metres >= NEARLY_THERE && formatDuration(metres), nicheOf(grave));
    $('walking-quit').hidden = hasArrived;
    $('walking-list').hidden = destination !== null;
    $('stop-skip').hidden = destination !== null || preview !== null;
    $('stop-visited').hidden = hasArrived || preview !== null;
    $('stop-visited').textContent = t(destination ? 'found' : 'visitedBtn');
    $('stop-visited').classList.toggle('main', !gate);
    $('arrived-done').hidden = !hasArrived;
    $('arrived-bio').hidden = !hasArrived;
    $('no-position').hidden = !hasLocationFailed || hasArrived || preview !== null;
    updateGate();
}

const aboutGate = ({ metro, isLimited }) => joined(t('metro').replace('{name}', metro), isLimited && t('gateLimited'));

function updateGate() {
    $('gate').hidden = !gate;
    $('gate-link').hidden = !gate;
    if (!gate) return;
    $('gate-choice').replaceChildren(...GATES.map(({ id, name }) => new Option(t(name), id, false, id === gate.id)));
    $('gate-metro').textContent = aboutGate(gate);
    $('gate-link').href = mapsLink(gate.position, isAppleMobile());
}

function renderWalkingStops() {
    $('walking-stops').hidden = !isStopListOpen;
    $('walking-list').textContent = t(isStopListOpen ? 'hideStops' : 'stops');
    if (!itinerary || !isStopListOpen) return;
    $('walking-stops').replaceChildren(...walkingStops.map((id, index) => {
        const row = stopRow(graveOf(id), index);
        row.classList.toggle('done', !itinerary.stopIds.has(id));
        row.classList.toggle('current', id === itinerary.currentStopId);
        return row;
    }));
}

function toggleStopList() {
    isStopListOpen = !isStopListOpen;
    renderWalkingStops();
    if (isStopListOpen) $('walking-stops').querySelector('.current')?.scrollIntoView({ block: 'nearest' });
}

// --- Choice of a walk ---

function renderWalks() {
    const shared = walkFrom(localStorage.getItem(SHARED_WALK));
    const isKnown = shared !== null && stopsOf(shared).length > 0; // once the graves are loaded
    $('walks-list').replaceChildren(...[...(isKnown ? [shared] : []), ...walks].map(walk => {
        const card = document.createElement('button');
        card.className = 'walk-card';
        const stops = walk.isShared ? stopsOf(walk).map(grave => grave.id) : walk.stops;
        const done = progress.doneAmong(walk.id, stops).length;
        const size = joined(`${stops.length} ${t(stops.length === 1 ? 'grave' : 'graves')}`, walk.length && formatDistance(walk.length * 1000, lang));
        const about = walk.isShared ? summarizeStops(stops.map(graveOf)) : walk.about[lang];
        const texts = { 'walk-name': nameOfWalk(walk), 'walk-size': done > 0 ? `${t('inProgress')} · ${done}/${stops.length}` : size, 'walk-about': about };
        for (const [className, text] of Object.entries(texts)) {
            const span = document.createElement('span');
            span.className = className;
            span.textContent = text;
            card.append(span);
        }
        card.onclick = () => chooseWalk(walk, card);
        return card;
    }));
}

// On a first visit, the graves and the paths may still be loading.
async function chooseWalk(walk, card) {
    card.classList.add('waiting');
    await dataLoaded;
    card.classList.remove('waiting');
    if (currentScreen() !== 'walks') return; // left meanwhile
    endWelcome();
    closeSheets();
    planWalk(walk);
}

// --- Sharing ---

const summarizeStops = graves => summarizeNames(graves.map(nameOf), t('andOthers'));

// With the menu of the phone. On a computer, a link is easier to paste.
async function share(text, url) {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ title: 'Ci-gît', text, url });
            return;
        } catch (err) {
            if (err.name === 'AbortError') return; // the user changed their mind
            console.error('Unable to share:', err);
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        showToast(t('linkCopied'));
    } catch {
        tell(url); // to be copied by hand
    }
}

function shareGrave(grave) {
    share(t('shareGrave').replace('{name}', nameOf(grave)).replace('{years}', yearsOf(grave)), graveLink(grave.id, location.href));
}

// Only the stops are shared: the way to them is worked out again, from where the others are.
function sharePlannedWalk() {
    const stops = plannedLegs.map(leg => leg.id);
    const isReadyMade = plannedWalk !== null && !plannedWalk.isShared;
    const intro = isReadyMade ? t('shareReadyMade').replace('{name}', nameOfWalk(plannedWalk)) : t(plannedWalk ? 'shareWalk' : 'shareOwn');
    share(`${intro} ${summarizeStops(gravesOf(plannedLegs))}`, walkLink(isReadyMade ? plannedWalk.id : walkIdOf(stops), location.href));
}

// Shows what a link leads to. Returns whether there was one. The user's own walk is left alone, and
// so is a walk in progress, which can still be resumed.
function openLink() {
    const link = readLink(location.search);
    if (!link || items.length === 0) return false;
    const { graveId, walk } = link;
    if (itemsById.has(graveId)) {
        showGrave(graveOf(graveId));
        revealOnMap(selectedSpot.position, 18);
    } else if (walk && stopsOf(walk).length > 0) {
        if (!canRoute()) return true;
        if (walk.isShared) localStorage.setItem(SHARED_WALK, walk.id);
        renderWalks();
        tab = 'walks';
        planWalk(walk);
    } else {
        forgetLink();
        tell(t('badLink'));
        return false;
    }
    return true;
}

// The link stays in the address as long as what it leads to is shown, for it to be there again when
// the phone has to reload the page.
function forgetLink() {
    if (readLink(location.search)) history.replaceState(null, '', location.pathname);
}

// --- Preview ---

// Plays the itinerary with an imaginary walker. Nothing is recorded as visited.
function startPreview(legs) {
    const walk = new Walk(legs);
    preview = { walk, marker: createUserMarker(walk.position, 'imaginary').addTo(map), reached: new Set(), frame: null };
    startWalking(legs);

    let lastFrame = performance.now();
    let sinceUpdate = 0;
    const animate = now => {
        const elapsed = Math.min(Math.max(now - lastFrame, 0), 100); // don't jump ahead after a stall
        lastFrame = now;
        sinceUpdate += elapsed;

        const { legIndex } = walk;
        walk.tick(elapsed);
        preview.marker.setLatLng(walk.position);
        if (!itinerary.finished && (sinceUpdate >= WALK_UPDATE_INTERVAL || walk.legIndex !== legIndex)) {
            sinceUpdate = 0;
            moveAlongItinerary(walk.position, id => {
                preview.reached.add(id);
                updateGraveStatus(id);
            });
        }
        if (walk.legIndex !== legIndex && walk.legIndex < legs.length) showOnMap(legs[walk.legIndex].coords);

        if (walk.finished) stopPreview();
        else preview.frame = requestAnimationFrame(animate);
    };
    preview.frame = requestAnimationFrame(animate);
}

// Ends the imaginary walk and goes back to the plan.
function stopPreview() {
    const { marker, reached, frame } = preview;
    cancelAnimationFrame(frame);
    marker.remove();
    preview = null;
    itinerary = null;
    reached.forEach(updateGraveStatus);
    closeSheets();
    planWalk(plannedWalk);
}

// Updates the itinerary for a new position, real or imaginary. Returns the ids of the stops reached.
function moveAlongItinerary(position, onReached, isPrecise = true) {
    const reached = itinerary.moveTo(position, isPrecise);
    reached.forEach(onReached);
    if (itinerary.finished && !preview) {
        finishWalking();
    } else if (reached.length > 0) {
        onWalkChange();
    } else {
        drawRoute();
        updateStopCard();
    }
    return reached;
}

// --- Geolocation ---

// When the location is optional, the user is not told if it is unavailable.
function startTracking({ optional = false } = {}) {
    isLocationOptional = isTracking ? isLocationOptional && optional : optional;
    if (isTracking) return;
    isTracking = true;
    hasLocationFailed = false;
    updateStopCard();
    $('btn-locate').classList.add('locating');
    map.locate({ watch: true, enableHighAccuracy: true });
}

function stopTracking() {
    isTracking = false;
    $('btn-locate').classList.remove('locating');
    map.stopLocate();
}

function onPosition({ latlng, accuracy }) {
    const position = [latlng.lat, latlng.lng];
    if (!isNearCemetery(position)) {
        // A vague first position may still turn out to be at the cemetery: wait for the next one.
        if (!userPosition && !isNearCemetery(position, accuracy)) giveUpLocation('farAway');
        return;
    }

    const isFirst = !userPosition;
    userPosition = position;
    isUserInside = !wall || isWithinWall(position, wall, isUserInside);
    updateDistances();
    updateVisibleGraves(); // the list shows the distances
    if (isFirst) {
        userMarker = createUserMarker(userPosition).addTo(map);
        onFirstPosition();
    } else {
        userMarker.setLatLng(userPosition);
    }
    if (itinerary && !preview && destination && !isUserInside) {
        if (!gate) startRouteTo(destination); // gone out
    } else if (itinerary && !preview) {
        gate = null;
        const reached = moveAlongItinerary(userPosition, markVisited, accuracy <= PRECISE);
        // Finding someone's niche takes their number, even once their stop is ticked off.
        const inColumbarium = reached.filter(id => itemsById.get(id).grave.columbarium);
        if (inColumbarium.length > 0 && !isOpen('columbarium')) openColumbarium({ everyone: true, stops: inColumbarium });
    }
}

// Anything planned from the main entrance is planned again from where the user is.
function onFirstPosition() {
    if (preview) return; // stopping the imaginary walk plans the route again
    if (isPlanning) {
        planRoute(gravesOf(plannedLegs));
    } else if (itinerary && destination) {
        startRouteTo(destination);
    } else if (itinerary) {
        const legs = routeTo(gravesOf(itinerary.legs));
        const done = walkingStops.filter(id => !itinerary.stopIds.has(id));
        walkingStops = [...done, ...legs.map(leg => leg.id)];
        itinerary = new Itinerary(network, legs);
        onWalkChange();
        showOnMap([userPosition, ...itinerary.legs[0].coords]);
    } else {
        revealOnMap(userPosition, 18);
    }
}

function onPositionError({ code }) {
    // Once a position is known, a lost signal is usually temporary: keep listening.
    const PERMISSION_DENIED = 1;
    if (userPosition && code !== PERMISSION_DENIED) return;
    giveUpLocation('locError');
}

function giveUpLocation(reason) {
    stopTracking();
    hasLocationFailed = reason === 'locError';
    updateStopCard();
    if (onlyNearby) showNearby(false);
    if (!isLocationOptional) tell(t(reason));
}

// --- Language ---

function updateLanguage() {
    document.title = t('title');
    document.documentElement.lang = lang;
    background.setEntranceName(t('mainEntrance'));
    for (const element of document.querySelectorAll('[data-text]')) element.textContent = t(element.dataset.text);
    for (const button of document.querySelectorAll('[data-lang]')) button.setAttribute('aria-pressed', button.dataset.lang === lang);
    const names = {
        'search-bar': 'search', 'search-clear': 'clearSearch', 'btn-locate': 'locate', 'plan-back': 'back', 'plan-share': 'share', 'plan-fold': 'stops', 'explore-fold': 'list',
        'timeline-slider': 'timeline', 'timeline-previous': 'previousEra', 'timeline-next': 'nextEra',
        'filter-period-clear': 'clearFilter', 'filter-nearby-clear': 'clearFilter',
        'update-later': 'close', 'close-sheet': 'close', 'close-columbarium': 'close',
    };
    for (const [id, name] of Object.entries(names)) {
        $(id).setAttribute('aria-label', t(name));
        if (id !== 'search-bar') $(id).title = t(name);
    }
    $('search-bar').placeholder = t('search');
    $('sheet-intro').textContent = t('hereLies');
    $('load-error').textContent = t('loadError');
    $('filter-nearby-name').textContent = t('nearby');
    $('filter-nearby-toggle').title = t('nearby');
    $('info-version').textContent = `${t('version').replace('{date}', formatDate(VERSION.date, lang))} · ${VERSION.code}`;
    $('info-gates').replaceChildren(...GATES.map(entrance => {
        const [line, name] = ['li', 'strong'].map(tag => document.createElement(tag));
        name.textContent = t(entrance.name);
        line.append(name, ` · ${aboutGate(entrance)}`);
        return line;
    }));
    $('update-text').textContent = t('updateText');
    $('update-now').textContent = t('updateNow');
    for (const { grave, row } of items) {
        row.querySelector('.person-name').textContent = nameOf(grave);
        row.querySelector('.dates').textContent = yearsOf(grave);
        updateRowStatus(row);
    }
    renderWalks();
    if (isPlanning) renderPlan();
    onWalkChange();
    if (isOpen('bottom-sheet')) showGrave(openGrave);
}

// --- Help ---

const SAMPLE = [48.86052, 2.39478]; // near Molière

// Skips the settings, at the top of the page
function openHelp() {
    showTab('info');
    $('info').scrollTop = $('info-how').offsetTop - 20;
}

function drawMapSamples() {
    if (!background.isReady) return;
    for (const canvas of document.querySelectorAll('#info canvas')) background.drawSample(canvas.parentElement.dataset.style, canvas, SAMPLE, 18);
}

function setMapStyle(chosen) {
    const style = background.styles.includes(chosen) ? chosen : background.styles[0];
    localStorage.setItem(MAP_STYLE, style);
    background.show(style);
    for (const button of document.querySelectorAll('#info [data-style]')) button.setAttribute('aria-pressed', button.dataset.style === style);
}

// --- Offline use and new versions ---

let startUpdate = null; // when there is a new version

// Updating reloads the page: not in the middle of a walk.
function updateUpdateNotice() {
    $('update').hidden = !startUpdate || itinerary !== null;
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
        setUpTimeline();
        updateLanguage();
        setSaved([], false); // counts the starred graves
        keepPhotos();
    } catch (err) {
        console.error('Unable to load the graves:', err);
        $('load-error').hidden = false;
    }
}

async function loadMap() {
    try {
        const data = await fetchJSON('map.json');
        wall = data.wall;
        background.setData(data);
        if (tab === 'info') drawMapSamples();
    } catch (err) {
        console.error('Unable to load the map:', err); // the graves and the itineraries still work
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

for (const button of document.querySelectorAll('#tabs button')) button.onclick = () => showTab(button.dataset.tab);

$('search-bar').oninput = () => {
    $('list-view').scrollTop = 0;
    updateVisibleGraves();
    showResults();
};
$('search-clear').onclick = () => {
    $('search-bar').value = '';
    updateVisibleGraves();
    $('search-bar').focus();
};
$('no-results-clear').onclick = clearFilters;

$('filter-period-open').onclick = () => { if (items.length > 0) openTimeline(true); };
$('filter-period-clear').onclick = clearTimeline;
$('filter-nearby-toggle').onclick = () => showNearby(!onlyNearby);
$('filter-nearby-clear').onclick = () => showNearby(false);
$('timeline-done').onclick = () => openTimeline(false);
$('timeline-clear').onclick = clearTimeline;
$('timeline-previous').onclick = () => selectEra(-1);
$('timeline-next').onclick = () => selectEra(1);
$('timeline-era').onclick = () => selectEra(0);

// A tap next to the timeline only closes it: it must not also open or star what is underneath.
// The map can still be moved and zoomed meanwhile.
$('app-wrapper').addEventListener('click', e => {
    if (!isTimelineOpen || !e.target.closest('#map, #list-view') || e.target.closest('.leaflet-control')) return;
    if (e.target.closest('#map') && map.dragging.moved()) return; // the end of a drag with the mouse
    e.stopPropagation();
    openTimeline(false);
}, true);

let isYearPending = false;
$('timeline-slider').oninput = () => {
    if (isYearPending) return; // dragging sends more events than can be drawn
    isYearPending = true;
    requestAnimationFrame(() => {
        isYearPending = false;
        if (span) setSpan(yearSpan(Number($('timeline-slider').value)));
    });
};

$('wiki-img').onload = () => { $('wiki-img').style.display = 'block'; };

$('update-now').onclick = () => startUpdate();
$('update-later').onclick = () => {
    startUpdate = null; // it will be offered again the next time the app is opened
    updateUpdateNotice();
};

$('message-yes').onclick = () => answer(true);
$('message-no').onclick = () => answer(false);
$('message-other').onclick = () => answer('other');
$('message').oncancel = e => { // with the Escape key, or Android's back button
    e.preventDefault();
    answer(false);
};

$('walks-help').onclick = openHelp;
for (const button of document.querySelectorAll('#info [data-style]')) button.onclick = () => setMapStyle(button.dataset.style);
for (const button of document.querySelectorAll('[data-lang]')) {
    button.onclick = () => {
        lang = button.dataset.lang;
        localStorage.setItem(LANGUAGE, lang);
        updateLanguage();
    };
}

$('btn-locate').onclick = () => {
    if (userPosition && isTracking) map.setView(userPosition, Math.max(map.getZoom(), 17));
    else if (isTracking) stopTracking();
    else startTracking();
};

$('own-empty-walks').onclick = () => showTab('walks');
$('own-empty-map').onclick = () => {
    uncoverMap();
    showTab('explore');
};

$('plan-back').onclick = () => showTab('walks');
$('plan-add-all').onclick = addPlannedWalk;
$('plan-clear').onclick = clearPlannedWalk;
$('plan-share').onclick = sharePlannedWalk;

// The top of a panel folds and unfolds it, with a tap or a swipe.
function makeFoldable(top, { isFolded, fold }) {
    let start = 0;
    let isSwipe = false;
    const isOtherButton = e => e.target.closest('button:not(.fold-handle)') !== null;
    top.onpointerdown = e => {
        start = e.clientY;
        isSwipe = false;
        if (!isOtherButton(e)) top.setPointerCapture(e.pointerId); // a mouse leaves it while swiping
    };
    top.onpointerup = e => {
        isSwipe = Math.abs(e.clientY - start) > MIN_SWIPE;
        const isDown = e.clientY > start;
        if (isSwipe && isDown !== isFolded()) fold(isDown);
    };
    top.onclick = e => {
        if (!isSwipe && !isOtherButton(e)) fold(!isFolded());
        isSwipe = false;
    };
}
makeFoldable($('explore-top'), { isFolded: () => !isListOpen, fold: isDown => openList(!isDown) });
makeFoldable($('plan-top'), {
    isFolded: () => isPlanFolded,
    fold: isDown => {
        foldPlan(isDown);
        showPlanOnMap();
    },
});

$('plan-start').onclick = startPlannedWalk;
$('plan-restart').onclick = () => {
    progress.clear();
    startPlannedWalk();
};
$('plan-preview').onclick = () => startPreview(plannedLegs);

$('walking-quit').onclick = quitWalking;
$('walking-list').onclick = toggleStopList;
$('stop-card').onclick = () => showGrave(hasArrived ? destination : graveOf(itinerary.currentStopId));
$('gate-choice').onchange = () => {
    chosenGate = GATES.find(({ id }) => id === $('gate-choice').value);
    startRouteTo(destination);
};
$('position-retry').onclick = () => startTracking(); // and says so if it fails again
$('arrived-bio').onclick = () => showGrave(destination);
$('arrived-done').onclick = () => showTab('explore');
$('stop-visited').onclick = () => {
    markVisited(itinerary.currentStopId);
    advanceItinerary();
};
$('stop-skip').onclick = advanceItinerary;

$('sheet-star').onclick = () => toggleSaved(openGrave.id);
$('sheet-share').onclick = () => shareGrave(openGrave);
$('sheet-visited').onclick = () => changeVisit(openGrave.id);
$('sheet-directions').onclick = async () => {
    await dataLoaded;
    chosenGate = null;
    if (canRoute()) startRouteTo(openGrave);
};
$('sheet-place').onclick = () => openColumbarium({ everyone: true });
$('close-sheet').onclick = closeSheet;
$('close-columbarium').onclick = closeSheets;
$('columbarium-show-all').onclick = () => openColumbarium({ everyone: true });

map.on('click', closeSheets);
// The list comes back after a biography opened from it, unless the map was used meanwhile.
map.on('click dragstart', uncoverMap);
map.on('moveend', updateMarkers);
map.on('resize', limitZoom);
map.on('locationfound', onPosition);
map.on('locationerror', onPositionError);

const panelSizes = new ResizeObserver(updateCoveredHeight);
for (const id of ['explore-top', 'plan', 'walking', 'tabs', 'bottom-sheet', 'columbarium']) panelSizes.observe($(id));
// The list starts open where it leaves enough of the map, and the rest of the column, visible.
const resetList = () => openList(columnLayout.matches && !sideways.matches);
columnLayout.onchange = () => {
    resetList();
    updateRoomForPanels();
};
sideways.onchange = resetList;
resetList();

const dataLoaded = Promise.all([loadGraves(), loadNetwork()]);
if (!localStorage.getItem(WELCOME_SEEN)) {
    $('walks').classList.add('welcome');
    if (!readLink(location.search)) tab = 'walks';
}
updateLanguage();
setMapStyle(localStorage.getItem(MAP_STYLE));
dataLoaded.then(() => openLink() || resumeWalk());
loadMap();

$('info-install-ios').hidden = !canInstallByHand();
watchInstallation(install => {
    $('info-install-button').hidden = !install;
    $('info-install-button').onclick = install;
});
// The page first, then the copies for later
window.addEventListener('load', () => keepOffline({
    onReady: () => {
        $('info-offline-ready').hidden = false;
        keepPhotos();
    },
    onUpdate: start => {
        startUpdate = start;
        updateUpdateNotice();
    },
}));
