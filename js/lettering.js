// Writes names along the paths of the map.

const REPEAT = 700; // pixels between two occurrences of a name on a line

// Places letters along a line, where it bends the least, once every REPEAT pixels.
export function alongLine(line, letters) {
    const lengths = [0];
    for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    const total = lengths[lengths.length - 1];
    const width = letters.reduce((sum, { width: w }) => sum + w, 0);
    if (total < width + 10) return [];

    const pointAt = distance => {
        let i = 1;
        let last = line.length - 1;
        while (i < last) {
            const middle = (i + last) >> 1;
            if (lengths[middle] < distance) i = middle + 1;
            else last = middle;
        }
        const t = (distance - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
        const [[x1, y1], [x2, y2]] = [line[i - 1], line[i]];
        return { x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t };
    };
    const layOut = start => {
        const from = pointAt(start);
        const to = pointAt(start + width);
        const isReversed = to.x < from.x;
        let offset = 0;
        const glyphs = letters.map(({ letter, width: w }) => {
            const at = position => pointAt(isReversed ? start + width - position : start + position);
            const middle = at(offset + w / 2);
            // The direction over a few letters, to smooth corners
            const before = at(Math.max(offset - 3, 0));
            const after = at(Math.min(offset + w + 3, width));
            offset += w;
            return { text: letter, x: middle.x, y: middle.y, angle: Math.atan2(after.y - before.y, after.x - before.x) };
        });
        let bend = 0;
        for (let i = 1; i < glyphs.length; i++) bend = Math.max(bend, Math.abs(Math.sin((glyphs[i].angle - glyphs[i - 1].angle) / 2)) * 2);
        return { glyphs, bend };
    };

    const sections = Math.max(1, Math.round(total / REPEAT));
    const results = [];
    for (let section = 0; section < sections; section++) {
        const [begin, end] = [total * section / sections, total * (section + 1) / sections];
        let best = null;
        const step = Math.max(12, (end - begin) / 25);
        for (let start = Math.max(begin, 5); start + width <= Math.min(end, total - 5); start += step) {
            const candidate = layOut(start);
            const distanceFromMiddle = Math.abs(start + width / 2 - (begin + end) / 2) / total;
            candidate.cost = candidate.bend + 0.2 * distanceFromMiddle;
            if (candidate.bend < 0.4 && (!best || candidate.cost < best.cost)) best = candidate;
        }
        if (best) results.push(best.glyphs);
    }
    return results;
}
