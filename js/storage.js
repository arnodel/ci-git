// A set of grave ids that survives page reloads.
export class StoredSet {
    constructor(key) {
        this.key = key;
        this.ids = new Set(JSON.parse(localStorage.getItem(key) || '[]'));
    }

    has(id) { return this.ids.has(id); }

    set(id, present) {
        if (present) this.ids.add(id);
        else this.ids.delete(id);
        localStorage.setItem(this.key, JSON.stringify([...this.ids]));
    }

    toggle(id) { this.set(id, !this.has(id)); }
}

// When each grave was last visited: a date like "2026-12-28", or nothing when it is unknown. It
// also survives page reloads.
export class StoredVisits {
    constructor(key) {
        this.key = key;
        const stored = JSON.parse(localStorage.getItem(key) || '{}');
        // Until the end of 2026, only the ids were kept
        this.dates = new Map(Array.isArray(stored) ? stored.map(id => [id, '']) : Object.entries(stored));
    }

    has(id) { return this.dates.has(id); }
    dateOf(id) { return this.dates.get(id) || ''; }

    add(id, date) {
        this.dates.set(id, date);
        this.#store();
    }

    remove(id) {
        this.dates.delete(id);
        this.#store();
    }

    #store() { localStorage.setItem(this.key, JSON.stringify(Object.fromEntries(this.dates))); }
}
