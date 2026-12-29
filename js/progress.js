// The walk in progress, which survives page reloads: a phone may close the app at any time.
// Stops are done once they have been reached or skipped.
export class Progress {
    constructor(key) {
        this.key = key;
        const { walk = null, done = [], isActive = false } = JSON.parse(localStorage.getItem(key) || '{}');
        Object.assign(this, { walk, done: new Set(done), isActive });
    }

    // While active, the walk goes on by itself when the app is opened again.
    save(walk, done, isActive) {
        Object.assign(this, { walk, done: new Set(done), isActive });
        localStorage.setItem(this.key, JSON.stringify({ walk, done: [...done], isActive }));
    }

    clear() { this.save(null, [], false); }

    // The stops already done, unless there is nothing to resume.
    doneAmong(walk, stops) {
        const done = walk === this.walk ? stops.filter(id => this.done.has(id)) : [];
        return done.length < stops.length ? done : [];
    }
}
