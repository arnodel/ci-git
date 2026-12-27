// A set of grave ids that survives page reloads.
export class StoredSet {
    constructor(key) {
        this.key = key;
        this.ids = new Set(JSON.parse(localStorage.getItem(key) || '[]'));
    }

    get size() { return this.ids.size; }
    has(id) { return this.ids.has(id); }

    set(id, present) {
        if (present) this.ids.add(id);
        else this.ids.delete(id);
        localStorage.setItem(this.key, JSON.stringify([...this.ids]));
    }

    toggle(id) { this.set(id, !this.has(id)); }
}
