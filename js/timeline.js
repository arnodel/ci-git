// The timeline shows who was around in a given year, or during a whole era.

const ADULT_AGE = 20;

// Few people lived before this year, so they are all shown together at the start of the timeline,
// which stands for the years before.
export const FIRST_YEAR = 1750;
export const BEFORE = FIRST_YEAR - 1;

// Each era lasts until the next one. The names are those of the strings in i18n.js.
export const ERAS = [
    { name: 'eraBefore', from: BEFORE },
    { name: 'eraAncienRegime', from: FIRST_YEAR },
    { name: 'eraRevolution', from: 1789 },
    { name: 'eraEmpire', from: 1804 },
    { name: 'eraRestoration', from: 1815 },
    { name: 'eraJulyMonarchy', from: 1830 },
    { name: 'eraSecondRepublic', from: 1848 },
    { name: 'eraSecondEmpire', from: 1852 },
    { name: 'eraBelleEpoque', from: 1871 },
    { name: 'eraFirstWar', from: 1914 },
    { name: 'eraInterwar', from: 1919 },
    { name: 'eraSecondWar', from: 1939 },
    { name: 'eraPostwar', from: 1946 },
    { name: 'eraRecent', from: 1975 },
];

// Whether someone was alive, and an adult, at some point between two years.
export function isAround({ born, died }, { from, to }) {
    if (from < FIRST_YEAR) return born + ADULT_AGE < FIRST_YEAR;
    return born + ADULT_AGE <= to && from <= died;
}

export function eraIndex(year) {
    return ERAS.findLastIndex(era => era.from <= year);
}

export function eraSpan(index, lastYear) {
    const next = ERAS[index + 1];
    return { from: ERAS[index].from, to: next ? next.from - 1 : lastYear };
}

export const yearSpan = year => ({ from: year, to: year });
export const isEra = ({ from, to }) => from < FIRST_YEAR || from !== to;
export const middleOf = ({ from, to }) => Math.floor((from + to) / 2);

// The number of people around in each year of the timeline.
export function countByYear(graves, lastYear) {
    return Array.from({ length: lastYear - BEFORE + 1 }, (_, i) => graves.filter(grave => isAround(grave, yearSpan(BEFORE + i))).length);
}
