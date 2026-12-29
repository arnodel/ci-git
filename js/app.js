/* global L */
import { COLUMBARIUM, MAIN_ENTRANCE, isNearCemetery } from './cemetery.js';
import { pickLanguage, strings } from './i18n.js';
import { Itinerary } from './itinerary.js';
import { labels } from './labels.js';
import { Background, columbariumIcon, createMap, createUserMarker, graveIcon, leaveRoomForPanel } from './map.js';
import { canInstallByHand, keepOffline, watchInstallation } from './offline.js';
import { PathNetwork, distance } from './routing.js';
import { selectForMap, selectLabels } from './selection.js';
import { StoredSet } from './storage.js';
import { allOccupations, formatDate, formatDistance, formatYears, labelOccupation, normalize } from './text.js';
import { BEFORE, ERAS, FIRST_YEAR, countByYear, eraIndex, eraSpan, isAround, isEra, middleOf, yearSpan } from './timeline.js';
import { VERSION } from './version.js';
import { Walk } from './walk.js';
import { reasons, walks } from './walks.js';

const MAX_LABELS = 15;
const LABEL_GAP = 16; // pixels between the centre of a dot and its label
const SCREEN_AREA_PER_DOT = 8000; // in square pixels: about 40 dots on a phone
const NEARBY_DIST = 100; // metres
const SAME_PLACE_DIST = 1.5; // metres: closer than this, dots overlap even when zoomed in
const RESULTS_PADDING = { top: 120, bottom: 90, side: 60 }; // pixels, to clear the buttons
const DOT_MARGIN = 20; // pixels: closer to the side of the screen, a dot is easily missed
const MAX_CONNECTOR_DIST = 300; // further away than this, don't draw a line from the user to the route

const INITIAL_YEAR = 1900; // the timeline opens on its era

// localStorage keys
const STAR_TIP_SEEN = 'starTipSeen';
const WELCOME_SEEN = 'helpSeen';
const LANGUAGE = 'lang';
const MAP_STYLE = 'mapStyle';

const WALK_UPDATE_INTERVAL = 100; // milliseconds between route updates during a preview

const LIST_ICON = '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>';
const MAP_ICON = '<svg viewBox="0 0 24 24"><path d="M9 20l-5-3V4l5 3 6-3 5 3v13l-5-3-6 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 4v16M15 1v16" stroke="currentColor" stroke-width="2"/></svg>';

const BIOS = { fr: 'bios-fr.json', en: 'bios-en.json' };

const $ = id => document.getElementById(id);

const map = createMap('map');
const background = new Background(map);
const saved = new StoredSet('itinerary');
const visited = new StoredSet('visited');

// One entry per grave, most famous first: { grave, card, searchText, matches, distance }
const items = [];
const itemsById = new Map();

// What can be drawn on the map, most famous first: { items, position, marker, labelKey }
// Each spot stands for the people sharing a grave, or for everyone in the columbarium without a
// better position.
const spots = [];
const spotsById = new Map(); // by grave id
let columbarium = null; // the spot of the columbarium

let lang = pickLanguage(localStorage.getItem(LANGUAGE), navigator.languages);
let isMapView = true;
let onlySaved = false;
let onlyNearby = false;
let span = null; // { from, to }: only show the people who were around then; see timeline.js
let lastSpan = null; // before the filter was removed
let lastYear = 0; // of the timeline
let isTimelineOpen = false;
let openGrave = null; // the grave last shown in the bottom sheet
let showEveryone = false; // in the columbarium, whatever the search and the filters
let listedFirst = new Set(); // ids of the people to look for in the columbarium

let isTracking = false;
let isLocationOptional = false; // when true, don't bother the user if it is unavailable
let userPosition = null; // [lat, lng], only ever set near the cemetery
let userMarker = null;

let network = null;
let networkFailed = false;
let isPlanning = false; // a walk is shown before starting it
let plannedWalk = null; // the ready-made walk it comes from, or null for the user's own
let previewLegs = [];
let itinerary = null;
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
const stopNameOf = grave => [nameOf(grave), nicheOf(grave)].filter(Boolean).join(' · ');

// --- Graves: cards, markers and labels ---

function addGrave(grave) {
    const card = document.createElement('div');
    card.className = 'list-card';
    card.innerHTML = `
        <div class="list-card-info">
            <h4><span class="grave-name"></span> <span class="dates"></span> <span class="visited-badge">✓</span> <span class="dist-badge" style="display:none;"></span></h4>
            <p class="occupations"></p>
            <p class="place"></p>
        </div>
        <button class="star-btn">★</button>
    `;
    card.onclick = () => showGraveAlone(grave);
    card.querySelector('.star-btn').onclick = e => {
        e.stopPropagation();
        toggleSaved(grave.id);
    };
    $('list-view').appendChild(card);

    const searchText = normalize([
        grave.name_fr, grave.name_en, grave.occupation_fr, grave.occupation_en,
        ...Object.values(labels[grave.id] || {}),
        ...(grave.columbarium ? ['columbarium', grave.niche] : []),
    ].join(' '));
    const item = { grave, card, searchText, matches: true, distance: Infinity };
    items.push(item);
    itemsById.set(grave.id, item);
    // The columbarium is as famous as the most famous person in it, wherever they are drawn.
    if (grave.columbarium && !columbarium) columbarium = addSpot(COLUMBARIUM, () => openColumbarium());
    addToMap(item);
    updateGraveStatus(grave.id);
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
    spot.marker.on('click', () => onClick(spot));
    spots.push(spot);
    return spot;
}

// The stops of the walk being planned or followed, or null.
function currentStops() {
    if (itinerary) return itinerary.stopIds;
    return isPlanning ? new Set(previewLegs.map(leg => leg.id)) : null;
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
    marker.setIcon(spot === columbarium ? columbariumIcon(isSaved) : graveIcon(isSaved, spot.items.some(item => isVisited(item.grave.id))));
    marker.setZIndexOffset(isSaved ? 1000 : 0);
}

function isVisited(id) {
    return visited.has(id) || (preview !== null && preview.reached.has(id));
}

// Reflects the starred and visited status of a grave everywhere it appears.
function updateGraveStatus(id) {
    const { card } = itemsById.get(id);
    const isSaved = saved.has(id);
    updateSpotIcon(spotsById.get(id));
    card.querySelector('.star-btn').classList.toggle('saved', isSaved);
    card.querySelector('.visited-badge').style.display = isVisited(id) ? 'inline' : 'none';
    if (openGrave && openGrave.id === id) {
        $('sheet-star').classList.toggle('saved', isSaved);
        $('sheet-star').textContent = t(isSaved ? 'removeStar' : 'addStar');
        $('sheet-visited').classList.toggle('visited', isVisited(id));
    }
}

// Ignores the ids of graves that have since been removed from the map.
function savedGraves() {
    return items.map(({ grave }) => grave).filter(grave => saved.has(grave.id));
}

function toggleSaved(id) {
    saved.toggle(id);
    updateGraveStatus(id);
    updateVisibleGraves();
    updateWalksButton();
    if (isPlanning && !plannedWalk) previewRoute(savedGraves());
    else renderPreview();
    if (saved.has(id)) {
        showStarTip();
        keepPhotos();
    }
}

// Explains what stars are for the first time one is used, when it is most useful.
function showStarTip() {
    if (itinerary || isPlanning || !$('star-tip').hidden || localStorage.getItem(STAR_TIP_SEEN)) return;
    openStarTip('starTip');
}

let starTip = 'starTip'; // or 'addStopsTip'

function openStarTip(tip) {
    starTip = tip;
    updateStarTip();
    $('star-tip').hidden = false;
}

function updateStarTip() {
    $('star-tip').classList.toggle('about-walks', starTip === 'addStopsTip');
    $('star-tip-title').textContent = t(`${starTip}Title`);
    $('star-tip-text').textContent = t(starTip);
}

function closeStarTip() {
    if ($('star-tip').hidden) return;
    $('star-tip').hidden = true;
    localStorage.setItem(STAR_TIP_SEEN, 'true');
}

function setOnlySaved(value) {
    onlySaved = value;
    $('btn-saved').classList.toggle('active', onlySaved);
    updateVisibleGraves();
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
            && (!span || currentStops() !== null || isAround(item.grave, span))
            && (!onlySaved || saved.has(item.grave.id))
            && (!onlyNearby || item.distance < NEARBY_DIST);
        item.card.style.display = item.matches ? 'flex' : 'none';
        item.card.style.order = onlyNearby && userPosition ? Math.round(item.distance) : '';
    }
    $('no-starred').hidden = !onlySaved || savedGraves().length > 0;
    updateTimeline();
    renderColumbarium();
    updateMarkers();
}

// --- Timeline ---

function setSpan(value) {
    span = value;
    updateVisibleGraves();
}

function openTimeline(open) {
    isTimelineOpen = open;
    if (open && !span) span = lastSpan || eraSpan(eraIndex(INITIAL_YEAR), lastYear);
    updateVisibleGraves();
}

function clearTimeline() {
    lastSpan = span;
    isTimelineOpen = false;
    setSpan(null);
}

// While it filters the graves, the timeline is either open or reduced to a tag, so that it is
// always clear why some are missing. Walks suspend it, to show all their stops.
function updateTimeline() {
    const isOnWalk = currentStops() !== null;
    $('btn-timeline').hidden = isOnWalk;
    $('btn-timeline').classList.toggle('active', span !== null);
    $('timeline').hidden = !span || !isTimelineOpen || isOnWalk;
    $('timeline-tag').hidden = !span || isTimelineOpen || isOnWalk;
    if (!span) return;

    const era = eraIndex(span.from);
    const eraName = t(ERAS[era].name);
    const isWholeEra = isEra(span);
    const years = isWholeEra ? `${span.from}–${span.to}` : span.from;
    $('timeline').classList.toggle('whole-era', isWholeEra);
    $('timeline-era').textContent = eraName;
    $('timeline-years').textContent = span.from < FIRST_YEAR ? '' : years;
    $('timeline-count').textContent = `${items.filter(item => item.matches).length} ${t('alive')}`;
    $('timeline-tag-name').textContent = isWholeEra ? eraName : span.from;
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

// Moves the map to the graves found, unless some of them can already be seen.
function showResults() {
    if (itinerary || searchWords().length === 0) return;
    const found = spots.filter(spot => spot.items.some(item => item.matches)).map(spot => spot.position);
    const { x: width, y: height } = map.getSize();
    const isInSight = position => {
        const { x, y } = map.latLngToContainerPoint(position);
        return x > DOT_MARGIN && x < width - DOT_MARGIN && y > RESULTS_PADDING.top && y < height - RESULTS_PADDING.bottom;
    };
    if (found.length === 0 || found.some(isInSight)) return;
    map.fitBounds(found, {
        paddingTopLeft: [RESULTS_PADDING.side, RESULTS_PADDING.top],
        paddingBottomRight: [RESULTS_PADDING.side, RESULTS_PADDING.bottom],
        maxZoom: Math.max(map.getZoom(), 17),
    });
}

// Drawing every grave would be slow and cluttered: see selectForMap for the ones shown.
function updateMarkers() {
    const words = searchWords();
    const stops = currentStops();
    const isStop = spot => stops !== null && spot.items.some(({ grave }) => stops.has(grave.id));
    const isPinned = spot => isStop(spot) || spot.items.some(({ grave }) => saved.has(grave.id));
    const view = map.getBounds();
    const { x: width, y: height } = map.getSize();
    const selected = selectForMap(spots.filter(spot => isStop(spot) || spot.items.some(item => item.matches)), {
        limit: Math.round(width * height / SCREEN_AREA_PER_DOT),
        isPinned,
        isInView: ({ position }) => view.contains(position),
    });

    for (const spot of spots) {
        if (selected.has(spot)) {
            spot.marker.addTo(map);
            // During a walk only its stops stand out, to keep the route visible.
            spot.marker.setOpacity(stops && !isStop(spot) ? 0.5 : 1);
        } else {
            setLabel(spot, null);
            spot.marker.remove();
        }
    }

    // Pinned graves get their label first, then the most famous ones.
    const candidates = [...selected]
        .filter(spot => !stops || isStop(spot))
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
    for (const item of items) {
        item.distance = distance(userPosition, positionOf(item.grave));
        const badge = item.card.querySelector('.dist-badge');
        badge.textContent = `${Math.round(item.distance)}m`;
        badge.style.display = 'inline-block';
    }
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
    $('bottom-sheet').classList.add('open');

    const requestedLang = lang;
    const bio = (await loadBios(lang))[grave.id];
    if (openGrave !== grave || lang !== requestedLang) return; // something else was opened meanwhile

    $('wiki-bio').textContent = bio ? bio.text : t('noBio');
    if (bio && bio.image) $('wiki-img').src = bio.image; // shown once loaded
    if (wikiTitleOf(grave)) {
        $('wiki-link').href = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(wikiTitleOf(grave).replace(/ /g, '_'))}`;
        $('wiki-link').style.display = 'inline-block';
    }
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
    $('bottom-sheet').classList.remove('open');
}

function closeSheets() {
    closeSheet();
    $('columbarium').classList.remove('open');
}

// --- Columbarium ---

function openColumbarium({ everyone = false, stops = [] } = {}) {
    showEveryone = everyone;
    listedFirst = new Set([...savedGraves().map(grave => grave.id), ...stops]);
    closeSheet();
    $('columbarium').classList.add('open');
    renderColumbarium();
    $('columbarium-content').scrollTop = 0;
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
        ...[...shown.filter(isFirst), ...shown.filter(item => !isFirst(item))].map(columbariumRow),
    );
}

function columbariumRow({ grave }) {
    const row = document.createElement('div');
    row.className = 'columbarium-row';
    row.innerHTML = `
        <div class="preview-info"><strong><span class="grave-name"></span> <span class="dates"></span> <span class="visited-badge">✓</span></strong><span class="occupation"></span></div>
        <span class="niche-badge"></span>
        <button class="star-btn">★</button>
    `;
    row.querySelector('.grave-name').textContent = nameOf(grave);
    row.querySelector('.dates').textContent = yearsOf(grave);
    row.querySelector('.visited-badge').hidden = !isVisited(grave.id);
    row.querySelector('.occupation').textContent = labelContent(grave, searchWords()).occupation;
    row.querySelector('.niche-badge').textContent = nicheOf(grave);
    row.querySelector('.niche-badge').hidden = !grave.niche;
    row.querySelector('.star-btn').classList.toggle('saved', saved.has(grave.id));
    row.querySelector('.star-btn').onclick = e => {
        e.stopPropagation();
        toggleSaved(grave.id);
    };
    row.onclick = () => showGrave(grave);
    return row;
}

// --- Itineraries ---

function canRoute() {
    if (!network) alert(t(networkFailed ? 'networkError' : 'loadingNetwork'));
    return network !== null;
}

// Routes start from the user, or from the main entrance when they are not at the cemetery.
function routeTo(graves) {
    return network.route(userPosition || MAIN_ENTRANCE, graves.map(grave => ({ id: grave.id, position: positionOf(grave) })));
}

const gravesOf = legs => legs.map(leg => itemsById.get(leg.id).grave);

function startRouteTo(grave) {
    const legs = routeTo([grave]);
    plannedWalk = null;
    if (legs.length === 0) alert(t('noRoute'));
    else startItinerary(legs);
}

// Shows a walk before starting it. The app picks the order of the stops.
function previewRoute(graves) {
    previewLegs = routeTo(graves);
    isPlanning = previewLegs.length > 0;
    $('route-preview').classList.toggle('open', isPlanning);
    leaveRoomForPanel(map, isPlanning);
    renderPreview();
    if (isPlanning) setMapView(true);
    onItineraryChange();
    if (isPlanning) showOnMap(previewLegs.flatMap(leg => leg.coords));
}

function renderPreview() {
    const isOwn = plannedWalk === null;
    $('route-preview').classList.toggle('own', isOwn);
    const areAllSaved = previewLegs.every(leg => saved.has(leg.id));
    $('route-preview-add').hidden = !isOwn;
    $('route-preview-clear').hidden = !isOwn;
    $('route-preview-add-all').hidden = isOwn;
    $('route-preview-add-all').disabled = areAllSaved;
    $('route-preview-add-all').textContent = t(areAllSaved ? 'allAdded' : 'addAll');
    $('route-preview-make-own').hidden = isOwn;
    $('route-preview-make-own').disabled = areAllSaved && savedGraves().length === previewLegs.length;
    const total = previewLegs.reduce((sum, leg) => sum + leg.dist, 0);
    $('route-preview-title').textContent = `${plannedWalk ? plannedWalk.name[lang] : t('ownWalk')} (${previewLegs.length})`;
    $('route-preview-from').textContent = `${t(userPosition ? 'fromPosition' : 'fromEntrance')} · ${formatDistance(total, lang)}`;
    $('route-preview-list').replaceChildren(...previewLegs.map((leg, index) => {
        const { grave } = itemsById.get(leg.id);
        const row = document.createElement('div');
        row.className = 'preview-row';
        row.innerHTML = `
            <span class="preview-index">${index + 1}</span>
            <div class="preview-info"><strong><span class="grave-name"></span> <span class="dates"></span></strong><p class="reason"></p><span class="distance"></span></div>
            <button class="star-btn">★</button>
            <button class="preview-remove">✕</button>
        `;
        row.querySelector('.grave-name').textContent = nameOf(grave);
        row.querySelector('.dates').textContent = yearsOf(grave);
        row.querySelector('.reason').textContent = reasonOf(grave);
        row.querySelector('.distance').textContent = [formatDistance(leg.dist, lang), nicheOf(grave)].filter(Boolean).join(' · ');
        row.onclick = () => showGrave(grave);
        // The user can take people out of their own walk, or pick some from a ready-made one.
        row.querySelector('.preview-remove').hidden = !isOwn;
        row.querySelector('.star-btn').hidden = isOwn;
        row.querySelector('.star-btn').classList.toggle('saved', saved.has(grave.id));
        for (const button of row.querySelectorAll('button')) {
            button.onclick = e => {
                e.stopPropagation();
                toggleSaved(grave.id);
            };
        }
        return row;
    }));
}

function closePreview() {
    if (!isPlanning) return;
    isPlanning = false;
    $('route-preview').classList.remove('open');
    leaveRoomForPanel(map, false);
    onItineraryChange();
}

// The starred graves are the user's own walk. Adds all the stops of a ready-made one.
function addAllToOwnWalk() {
    setSaved(previewLegs.map(leg => leg.id), true);
    renderPreview();
    updateWalksButton();
    updateMarkers();
    keepPhotos();
}

// Replaces the user's own walk with a ready-made one, and shows it.
function makeOwnWalk() {
    const stops = new Set(previewLegs.map(leg => leg.id));
    const others = savedGraves().map(grave => grave.id).filter(id => !stops.has(id));
    if (others.length > 0 && !confirm(t('replaceOwnConfirm'))) return;
    setSaved(others, false);
    setSaved(stops, true);
    keepPhotos();
    showOwnWalk();
}

function clearOwnWalk() {
    if (!confirm(t('clearOwnConfirm'))) return;
    closePreview();
    setSaved(savedGraves().map(grave => grave.id), false);
    updateVisibleGraves();
    updateWalksButton();
}

function setSaved(ids, isSaved) {
    for (const id of ids) {
        saved.set(id, isSaved);
        updateGraveStatus(id);
    }
}

function showOwnWalk() {
    plannedWalk = null;
    $('route-preview-list').scrollTop = 0;
    previewRoute(savedGraves());
}

// Goes back to the map, to choose other graves.
function lookForStops() {
    const coords = previewLegs.flatMap(leg => leg.coords);
    closePreview();
    setOnlySaved(false);
    showOnMap(coords);
    openStarTip('addStopsTip');
}

function startItinerary(legs) {
    itinerary = new Itinerary(network, legs);
    closeSheets();
    setMapView(true);
    onItineraryChange();
    showOnMap(itinerary.coords);
    startTracking({ optional: true });
}

function stopItinerary() {
    itinerary = null;
    onItineraryChange();
}

function advanceItinerary() {
    itinerary.advance(userPosition);
    onItineraryChange();
    // Without a GPS position to follow, show the way to the next stop instead.
    if (itinerary && !userPosition) showOnMap(itinerary.legs[0].coords);
}

// Call when a walk is planned, started or stopped, or when its stops have changed.
function onItineraryChange() {
    if (itinerary && itinerary.finished) itinerary = null;
    drawRoute();
    updateStopCard();
    updateWalksButton();
    updateUpdateNotice();
    updateVisibleGraves(); // the timeline does not apply during a walk
}

// Fits the path between the next-stop card and the buttons at the bottom, or in what the list of
// stops leaves of the map.
function showOnMap(coords) {
    const top = isPlanning ? 85 : $('current-stop-card').offsetHeight + 115;
    const bottom = isPlanning ? $('route-preview').offsetHeight + 15 : 100;
    map.fitBounds(coords, { paddingTopLeft: [40, top], paddingBottomRight: [40, bottom], maxZoom: 18 });
}

function drawRoute() {
    if (routeLine) routeLine.remove();
    routeLine = null;
    if (!itinerary && !isPlanning) return;
    const coords = itinerary ? itinerary.coords : previewLegs.flatMap(leg => leg.coords);
    const position = preview ? preview.walk.position : userPosition;
    if (position && distance(position, coords[0]) <= MAX_CONNECTOR_DIST) coords.unshift(position);
    routeLine = L.polyline(coords, { color: '#4a90e2', weight: 5, opacity: 0.85 }).addTo(map);
}

function updateStopCard() {
    $('current-stop-card').classList.toggle('active', itinerary !== null);
    if (!itinerary) return;
    $('stop-label').textContent = t(preview ? 'walkNextStop' : 'nextStop');
    $('stop-name').textContent = stopNameOf(itemsById.get(itinerary.currentStopId).grave);
    $('stop-reason').textContent = reasonOf(itemsById.get(itinerary.currentStopId).grave);
    $('stop-dist').textContent = formatDistance(itinerary.remainingDistance, lang);
    $('stop-actions').hidden = preview !== null;
}

// The same button offers the walks and cancels the current one.
function updateWalksButton() {
    const button = $('btn-walks');
    const isActive = itinerary !== null || preview !== null;
    const savedCount = savedGraves().length;
    button.classList.toggle('cancel', isActive);
    if (isActive) button.textContent = t(preview ? 'walkStop' : 'cancelRoute');
    else button.textContent = savedCount > 0 ? `${t('walks')} ★ ${savedCount}` : t('walks');
}

// --- Choice of a walk ---

function openWalks() {
    const isWelcome = !localStorage.getItem(WELCOME_SEEN);
    $('walks').classList.toggle('welcome', isWelcome);
    renderWalks();
    $('walks').showModal();
    $('walks').querySelector('.help-content').scrollTop = 0;
}

function renderWalks() {
    const savedCount = savedGraves().length;
    const own = savedCount > 0 ? [walkCard(null, t('ownWalk'), t('ownWalkAbout'), `${savedCount} ★`)] : [];
    $('walks-list').replaceChildren(...own, ...walks.map(walk => walkCard(
        walk,
        walk.name[lang],
        walk.about[lang],
        `${walk.stops.length} ${t('graves')} · ${formatDistance(walk.length * 1000, lang)}`,
    )));
    $('own-walk-help').hidden = savedCount > 0;
}

// The user's own walk goes through the starred graves.
function walkCard(walk, name, about, size) {
    const card = document.createElement('button');
    card.className = walk ? 'walk-card' : 'walk-card own';
    for (const [className, text] of [['walk-name', name], ['walk-size', size], ['walk-about', about]]) {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = text;
        card.append(span);
    }
    card.onclick = () => chooseWalk(walk, card);
    return card;
}

// On a first visit, the graves and the paths may still be loading.
async function chooseWalk(walk, card) {
    card.classList.add('waiting');
    await dataLoaded;
    card.classList.remove('waiting');
    if (!$('walks').open) return; // closed meanwhile
    $('walks').close();
    if (!canRoute()) return;
    closeSheets();
    if (!walk) {
        showOwnWalk();
        return;
    }
    plannedWalk = walk;
    $('route-preview-list').scrollTop = 0;
    previewRoute(walk.stops.filter(id => itemsById.has(id)).map(id => itemsById.get(id).grave));
}

// Plays the itinerary with an imaginary walker. Nothing is recorded as visited.
function startWalk(legs) {
    const walk = new Walk(legs);
    preview = { walk, marker: createUserMarker(walk.position, 'imaginary').addTo(map), reached: new Set(), frame: null };
    itinerary = new Itinerary(network, legs);
    setMapView(true);
    onItineraryChange();
    showOnMap(legs[0].coords);

    let lastFrame = performance.now();
    let sinceUpdate = 0;
    const animate = now => {
        const elapsed = Math.min(Math.max(now - lastFrame, 0), 100); // don't jump ahead after a stall
        lastFrame = now;
        sinceUpdate += elapsed;

        const { legIndex } = walk;
        walk.tick(elapsed);
        preview.marker.setLatLng(walk.position);
        if (itinerary && (sinceUpdate >= WALK_UPDATE_INTERVAL || walk.legIndex !== legIndex)) {
            sinceUpdate = 0;
            moveAlongItinerary(walk.position, id => {
                preview.reached.add(id);
                updateGraveStatus(id);
            });
        }
        if (walk.legIndex !== legIndex && walk.legIndex < legs.length) showOnMap(legs[walk.legIndex].coords);

        if (walk.finished) stopWalk();
        else preview.frame = requestAnimationFrame(animate);
    };
    preview.frame = requestAnimationFrame(animate);
}

// Ends the imaginary walk and goes back to the itinerary it was previewing.
function stopWalk() {
    const { marker, reached, frame } = preview;
    cancelAnimationFrame(frame);
    marker.remove();
    preview = null;
    reached.forEach(updateGraveStatus);
    closeSheets();
    stopItinerary();
    previewRoute(gravesOf(previewLegs));
}

// Updates the itinerary for a new position, real or imaginary. Returns the ids of the stops reached.
function moveAlongItinerary(position, onReached) {
    const reached = itinerary.moveTo(position);
    reached.forEach(onReached);
    if (reached.length > 0) {
        onItineraryChange();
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
    updateDistances();
    if (onlyNearby) updateVisibleGraves();
    if (isFirst) {
        userMarker = createUserMarker(userPosition).addTo(map);
        onFirstPosition();
    } else {
        userMarker.setLatLng(userPosition);
    }
    if (itinerary && !preview) {
        const reached = moveAlongItinerary(userPosition, markVisited);
        // Finding someone's niche takes their number, even once their stop is ticked off.
        const inColumbarium = reached.filter(id => itemsById.get(id).grave.columbarium);
        const isOpen = $('columbarium').classList.contains('open');
        if (inColumbarium.length > 0 && !isOpen) openColumbarium({ everyone: true, stops: inColumbarium });
    }
}

// Anything planned from the main entrance is planned again from where the user is.
function onFirstPosition() {
    if (preview) return; // stopping the imaginary walk plans the route again
    if (isPlanning) previewRoute(gravesOf(previewLegs));
    if (itinerary) {
        itinerary = new Itinerary(network, routeTo(gravesOf(itinerary.legs)));
        onItineraryChange();
        showOnMap([userPosition, ...itinerary.coords]);
    } else {
        map.setView(userPosition, 18);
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
    if (onlyNearby) {
        onlyNearby = false;
        $('btn-nearby').classList.remove('active');
        updateVisibleGraves();
    }
    if (!isLocationOptional) alert(t(reason));
}

// --- Views and language ---

function setMapView(showMap) {
    isMapView = showMap;
    $('list-view').classList.toggle('active', !isMapView);
    updateViewToggle();
}

function updateViewToggle() {
    $('view-toggle').innerHTML = `${isMapView ? LIST_ICON : MAP_ICON} <span>${isMapView ? t('list') : t('map')}</span>`;
}

function updateLanguage() {
    document.title = t('title');
    $('sheet-intro').textContent = t('hereLies');
    $('search-bar').placeholder = t('search');
    document.documentElement.lang = lang;
    background.setEntranceName(t('mainEntrance'));
    for (const element of document.querySelectorAll('dialog [data-text]')) element.textContent = t(element.dataset.text);
    for (const button of document.querySelectorAll('dialog [data-lang]')) button.setAttribute('aria-pressed', button.dataset.lang === lang);
    $('help-close').setAttribute('aria-label', t('close'));
    $('walks-close').setAttribute('aria-label', t('close'));
    $('btn-help').setAttribute('aria-label', t('help'));
    $('btn-help').title = t('help');
    $('load-error').textContent = t('loadError');
    $('sheet-directions').textContent = t('directions');
    $('btn-saved').setAttribute('aria-label', t('saved'));
    $('btn-timeline').setAttribute('aria-label', t('timeline'));
    $('btn-timeline').title = t('timeline');
    $('timeline-slider').setAttribute('aria-label', t('timeline'));
    $('timeline-clear').setAttribute('aria-label', t('clearTimeline'));
    $('timeline-tag-clear').setAttribute('aria-label', t('clearTimeline'));
    $('timeline-fold').setAttribute('aria-label', t('foldTimeline'));
    $('timeline-previous').setAttribute('aria-label', t('previousEra'));
    $('timeline-next').setAttribute('aria-label', t('nextEra'));
    $('no-starred-title').textContent = t('noStarred');
    $('no-starred-text').textContent = t('noStarredHelp');
    $('no-starred-show-all').textContent = t('showAll');
    $('columbarium-help').textContent = t('columbariumHelp');
    $('columbarium-show-all').textContent = t('showEveryone');
    $('help-version').textContent = `${t('version').replace('{date}', formatDate(VERSION.date, lang))} · ${VERSION.code}`;
    $('update-text').textContent = t('updateText');
    $('update-now').textContent = t('updateNow');
    $('update-later').setAttribute('aria-label', t('close'));
    updateStarTip();
    $('star-tip-close').textContent = t('starTipClose');
    $('route-preview-start').textContent = t('startItinerary');
    $('route-preview-walk').textContent = t('walkStart');
    $('route-preview-add').textContent = t('addStops');
    $('route-preview-clear').textContent = t('clearOwn');
    $('route-preview-make-own').textContent = t('makeOwn');
    $('stop-visited-btn').textContent = t('visitedBtn');
    $('stop-skip-btn').textContent = t('skipBtn');
    for (const { grave, card } of items) {
        card.querySelector('.grave-name').textContent = nameOf(grave);
        card.querySelector('.dates').textContent = yearsOf(grave);
        card.querySelector('.place').textContent = placeOf(grave);
        card.querySelector('.occupations').textContent = allOccupations(bestKnownFor(grave), occupationsOf(grave), grave.gender) || '...';
    }
    updateViewToggle();
    updateWalksButton();
    renderWalks();
    updateStopCard();
    updateVisibleGraves();
    renderPreview();
    if ($('bottom-sheet').classList.contains('open')) showGrave(openGrave);
}

// --- Help ---

const SAMPLE = [48.86052, 2.39478]; // near Molière

function openHelp() {
    $('help').showModal();
    $('help').querySelector('.help-content').scrollTop = 0;
    drawMapSamples();
}

function drawMapSamples() {
    if (!background.isReady) return;
    for (const canvas of document.querySelectorAll('#help canvas')) background.drawSample(canvas.parentElement.dataset.style, canvas, SAMPLE, 18);
}

function setMapStyle(chosen) {
    const style = background.styles.includes(chosen) ? chosen : background.styles[0];
    localStorage.setItem(MAP_STYLE, style);
    background.show(style);
    for (const button of document.querySelectorAll('#help [data-style]')) button.setAttribute('aria-pressed', button.dataset.style === style);
}

// --- Offline use and new versions ---

let startUpdate = null; // when there is a new version

// Updating reloads the page, which would lose the itinerary.
function updateUpdateNotice() {
    $('update').hidden = !startUpdate || Boolean(itinerary);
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
        keepPhotos();
    } catch (err) {
        console.error('Unable to load the graves:', err);
        $('load-error').hidden = false;
    }
}

async function loadMap() {
    try {
        background.setData(await fetchJSON('map.json'));
        if ($('help').open) drawMapSamples();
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

$('search-bar').oninput = () => {
    closeStarTip(); // it would cover the first results
    updateVisibleGraves();
    showResults();
};

$('btn-timeline').onclick = () => {
    if (items.length > 0) openTimeline(!isTimelineOpen);
};
$('timeline-tag-open').onclick = () => openTimeline(true);
$('timeline-fold').onclick = () => openTimeline(false);
$('timeline-clear').onclick = clearTimeline;
$('timeline-tag-clear').onclick = clearTimeline;
$('timeline-previous').onclick = () => selectEra(-1);
$('timeline-next').onclick = () => selectEra(1);
$('timeline-era').onclick = () => selectEra(0);

let isYearPending = false;
$('timeline-slider').oninput = () => {
    if (isYearPending) return; // dragging sends more events than can be drawn
    isYearPending = true;
    requestAnimationFrame(() => {
        isYearPending = false;
        if (span) setSpan(yearSpan(Number($('timeline-slider').value)));
    });
};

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
    closeStarTip();
    setOnlySaved(!onlySaved);
};
$('no-starred-show-all').onclick = () => setOnlySaved(false);
$('star-tip-close').onclick = closeStarTip;

$('wiki-img').onload = () => { $('wiki-img').style.display = 'block'; };

$('update-now').onclick = () => startUpdate();
$('update-later').onclick = () => {
    startUpdate = null; // it will be offered again the next time the app is opened
    updateUpdateNotice();
};

$('btn-help').onclick = openHelp;
for (const button of document.querySelectorAll('#help [data-style]')) button.onclick = () => setMapStyle(button.dataset.style);
$('help-close').onclick = () => $('help').close();
$('help-start').onclick = () => $('help').close();
$('walks-close').onclick = () => $('walks').close();
$('walks-explore').onclick = () => $('walks').close();
$('walks-help').onclick = () => {
    $('walks').close();
    openHelp();
};
$('walks').onclick = e => {
    if (e.target === $('walks')) $('walks').close(); // outside of its content
};
$('walks').onclose = () => localStorage.setItem(WELCOME_SEEN, 'true');
$('help').onclick = e => {
    if (e.target === $('help')) $('help').close(); // outside of its content
};
for (const button of document.querySelectorAll('dialog [data-lang]')) {
    button.onclick = () => {
        lang = button.dataset.lang;
        localStorage.setItem(LANGUAGE, lang);
        updateLanguage();
    };
}

$('view-toggle').onclick = () => {
    closeSheets();
    setMapView(!isMapView);
};

$('btn-locate').onclick = () => (isTracking ? stopTracking() : startTracking());

$('btn-walks').onclick = () => {
    closeStarTip();
    if (preview) stopWalk();
    else if (itinerary) stopItinerary();
    else openWalks();
};

$('route-preview-close').onclick = closePreview;
$('route-preview-add').onclick = lookForStops;
$('route-preview-add-all').onclick = addAllToOwnWalk;
$('route-preview-make-own').onclick = makeOwnWalk;
$('route-preview-clear').onclick = clearOwnWalk;
$('route-preview-start').onclick = () => {
    closePreview();
    startItinerary(previewLegs);
};
$('route-preview-walk').onclick = () => {
    closePreview();
    startWalk(previewLegs);
};

$('stop-visited-btn').onclick = () => {
    markVisited(itinerary.currentStopId);
    advanceItinerary();
};
$('stop-skip-btn').onclick = advanceItinerary;

$('sheet-star').onclick = () => toggleSaved(openGrave.id);
$('sheet-visited').onclick = () => toggleVisited(openGrave.id);
$('sheet-directions').onclick = () => {
    if (preview) stopWalk();
    closePreview();
    if (canRoute()) startRouteTo(openGrave);
};
$('sheet-place').onclick = () => openColumbarium({ everyone: true });
$('close-sheet').onclick = closeSheet;
$('close-columbarium').onclick = closeSheets;
$('columbarium-show-all').onclick = () => openColumbarium({ everyone: true });

map.on('click', () => {
    closeSheets();
    if (isTimelineOpen) openTimeline(false);
});
map.on('moveend', updateMarkers);
map.on('locationfound', onPosition);
map.on('locationerror', onPositionError);

updateLanguage();
setMapStyle(localStorage.getItem(MAP_STYLE));
if (!localStorage.getItem(WELCOME_SEEN)) openWalks();
const dataLoaded = Promise.all([loadGraves(), loadNetwork()]);
loadMap();

$('help-install-ios').hidden = !canInstallByHand();
watchInstallation(install => {
    $('help-install-button').hidden = !install;
    $('help-install-button').onclick = install;
});
// The page first, then the copies for later
window.addEventListener('load', () => keepOffline({
    onReady: () => {
        $('help-offline-ready').hidden = false;
        keepPhotos();
    },
    onUpdate: start => {
        startUpdate = start;
        updateUpdateNotice();
    },
}));
