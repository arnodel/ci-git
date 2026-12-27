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

// What to show under a name on the map: what the person is best known for, unless the
// current search matches another of their occupations.
export function labelOccupation(bestKnownFor, occupations, queryWords, gender) {
    const all = splitOccupations(occupations).map(o => resolveGender(o, gender));
    const candidates = bestKnownFor ? [bestKnownFor, ...all] : all;
    const match = candidates.find(o => queryWords.some(word => normalize(o).includes(word)));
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
