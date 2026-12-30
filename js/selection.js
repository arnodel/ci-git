// Picks which graves to draw on the map: the pinned ones wherever they are, then as many
// of the others in view as the limit allows, starting with the preferred ones. Items must be
// sorted by decreasing fame.
// Zooming in leaves fewer graves in view, and so reveals less famous ones.
export function selectForMap(items, { limit, isPinned, isPreferred = () => false, isInView }) {
    const pinned = new Set(items.filter(isPinned));
    const inView = items.filter(isInView);
    let room = limit - inView.filter(item => pinned.has(item)).length;
    const others = inView.filter(item => !pinned.has(item));
    const chosen = new Set();
    for (const item of [...others.filter(isPreferred), ...others]) {
        if (chosen.has(item)) continue;
        if (room-- <= 0) break;
        chosen.add(item);
    }
    return new Set([...pinned, ...others.filter(item => chosen.has(item))]);
}

function overlap(a, b) {
    return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

// Picks which labels to show, given the box each one would occupy on the screen:
// { item, box: { left, top, right, bottom } }, most important first. A label that would
// overlap a more important one is dropped.
export function selectLabels(candidates, limit) {
    const placed = [];
    for (const candidate of candidates) {
        if (placed.length >= limit) break;
        if (!placed.some(other => overlap(candidate.box, other.box))) placed.push(candidate);
    }
    return new Set(placed.map(candidate => candidate.item));
}
