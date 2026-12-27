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

// The occupation matching the current search, or else the main one.
export function mainOccupation(occupations, queryWords, gender) {
    const all = splitOccupations(occupations);
    if (all.length === 0) return '';
    const match = all.find(o => queryWords.some(word => normalize(o).includes(word)));
    return resolveGender(match || all[0], gender);
}

export function allOccupations(occupations, gender) {
    return splitOccupations(occupations).map(o => resolveGender(o, gender)).join(', ');
}
