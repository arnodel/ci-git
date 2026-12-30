import { walks } from './walks.js';

// Links to a grave ("?tombe=Q687") or to a walk ("?balade=music", or "?balade=Q687-Q1268" for one
// that is not ready-made). They hold everything there is to know: nothing is kept on a server.
const GRAVE = 'tombe';
const WALK = 'balade';

const MAX_NAMES = 4;

export const graveLink = (id, page) => linkTo(GRAVE, id, page);
export const walkLink = (id, page) => linkTo(WALK, id, page);

// A walk that is not ready-made is named after its stops.
export const walkIdOf = stops => stops.join('-');

function linkTo(kind, id, page) {
    const url = new URL('./', page);
    url.search = `${kind}=${id}`;
    return url.href;
}

// What the address of the page leads to: { graveId } or { walk }, both missing when the link is
// damaged, or null when it leads to nothing in particular.
export function readLink(search) {
    const params = new URLSearchParams(search);
    if (params.has(GRAVE)) return { graveId: params.get(GRAVE) };
    return params.has(WALK) ? { walk: walkFrom(params.get(WALK)) } : null;
}

// The ready-made walk with this id, or the one that someone shared, or null.
export function walkFrom(id) {
    const known = walks.find(walk => walk.id === id);
    if (known) return known;
    const stops = [...new Set((id || '').split('-'))].filter(stop => /^Q\d+$/.test(stop));
    return stops.length > 0 ? { id: walkIdOf(stops), isShared: true, stops } : null;
}

// The first names of a list, and how many others there are: "others" is like "and {count} others".
export function summarizeNames(names, others) {
    if (names.length <= MAX_NAMES) return names.join(', ');
    const shown = names.slice(0, MAX_NAMES - 1);
    return `${shown.join(', ')} ${others.replace('{count}', names.length - shown.length)}`;
}
