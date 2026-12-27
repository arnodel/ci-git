// Picks which graves to draw on the map: the pinned ones wherever they are, then as many
// of the others in view as the limit allows. Items must be sorted by decreasing fame.
// Zooming in leaves fewer graves in view, and so reveals less famous ones.
export function selectForMap(items, { limit, isPinned, isInView }) {
    const pinned = new Set(items.filter(isPinned));
    const inView = items.filter(isInView);
    let room = limit - inView.filter(item => pinned.has(item)).length;
    const selected = new Set(pinned);
    for (const item of inView) {
        if (pinned.has(item)) continue;
        if (room-- <= 0) break;
        selected.add(item);
    }
    return selected;
}
