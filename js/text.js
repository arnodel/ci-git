// Lowercases and strips accents, so that "moliere" matches "Molière".
export function normalize(str) {
    return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// Wikidata's French labels carry both genders: "metteur ou metteuse en scène".
// The complement ("en scène") only follows the second form, so it has to be
// carried over to the first one.
export function resolveGender(occupation, gender) {
    const match = gender && occupation.match(/^(.+?)(?:\s+ou\s+|\s*\/\s*)(.+)$/i);
    if (!match) return occupation;

    const [, first, second] = match;
    const complement = second.split(' ').slice(first.split(' ').length).join(' ');
    const firstForm = complement ? `${first} ${complement}` : first;
    // The masculine comes first, with rare exceptions ("infirmière ou infirmier").
    const feminineFirst = /(ière|euse|trice|ienne)$/i.test(first);
    return (gender === 'F') === feminineFirst ? firstForm : second;
}

function splitOccupations(occupations) {
    return occupations ? occupations.split(',').map(o => o.trim()) : [];
}

const MIN_OCCUPATION_SEARCH = 3; // letters

// What to show under a name on the map: what the person is best known for, unless they were
// found by searching for another of their occupations. Words that are in their name, or too
// short to tell, don't count: the label should not change while typing a name.
export function labelOccupation(bestKnownFor, occupations, queryWords, gender, name = '') {
    const all = splitOccupations(occupations).map(o => resolveGender(o, gender));
    const candidates = bestKnownFor ? [bestKnownFor, ...all] : all;
    const searched = queryWords.filter(word => word.length >= MIN_OCCUPATION_SEARCH && !normalize(name).includes(word));
    const startsWord = (occupation, word) => ` ${normalize(occupation).replace(/[^\p{L}]/gu, ' ')}`.includes(` ${word}`);
    const match = candidates.find(o => searched.some(word => startsWord(o, word)));
    return match || candidates[0] || '';
}

// Wikidata's wording for some of the occupations we name differently.
const SYNONYMS = { 'peintre': 'artiste peintre', 'homme politique': 'personnalité politique' };

// Every occupation, starting with what the person is best known for.
export function allOccupations(bestKnownFor, occupations, gender) {
    const others = splitOccupations(occupations)
        .map(o => resolveGender(o, gender))
        .filter(o => o !== bestKnownFor && o !== SYNONYMS[bestKnownFor]);
    return (bestKnownFor ? [bestKnownFor, ...others] : others).join(', ');
}

// Like "28 décembre 2026", from "2026-12-28"
export function formatDate(date, lang) {
    const options = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };
    if (lang !== 'fr') return new Date(date).toLocaleDateString('en-GB', options);
    return new Date(date).toLocaleDateString('fr-FR', options).replace(/^1 /, '1er ');
}

// Like "2026-12-28", where the user is
export function toDate(time) {
    return [time.getFullYear(), time.getMonth() + 1, time.getDate()].map(number => String(number).padStart(2, '0')).join('-');
}

// Like "365 m" or "2,3 km"
export function formatDistance(metres, lang) {
    if (metres < 1000) return `${Math.round(metres)}\u00a0m`;
    const options = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
    return `${(metres / 1000).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB', options)}\u00a0km`;
}

const WALKING_SPEED = 75; // metres per minute, on cobbles

export function formatDuration(metres) {
    const minutes = Math.max(1, Math.round(metres / WALKING_SPEED));
    if (minutes < 60) return `${minutes}\u00a0min`;
    return `${Math.floor(minutes / 60)}\u00a0h\u00a0${String(minutes % 60).padStart(2, '0')}`;
}

// The way to a place in the maps of the phone. Only the place is given, not where the user is.
export function mapsLink([lat, lng], isApple) {
    if (isApple) return `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=r`;
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=transit`;
}

// The years of birth and death: "1810–1849", or "v. 1079–1142" when the first one is approximate.
export function formatYears({ born, born_circa: bornCirca, died }, circa, separator = '–') {
    return [born && bornCirca ? `${circa}\u00a0${born}` : born || '?', died || '?'].join(separator);
}
