// Writes the list of the app's files, with their fingerprints, in sw.js. To run before every
// release: without it, the people who already have the app would not get the new version.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const LIST = /^const FILES = \{[^}]*\};/m;

const FOLDERS = ['js', 'css', 'icons'];
const OTHERS = [
    'index.html', 'manifest.webmanifest',
    'graves.json', 'map.json', 'network.json', 'bios-fr.json', 'bios-en.json',
    'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js',
];

export function listFiles() {
    const paths = [...OTHERS, ...FOLDERS.flatMap(folder => readdirSync(new URL(folder, ROOT)).filter(name => !name.startsWith('.')).map(name => `${folder}/${name}`))];
    return Object.fromEntries(paths.sort().map(path => {
        const hash = createHash('sha256').update(readFileSync(new URL(path, ROOT))).digest('base64');
        return [path, `sha256-${hash}`];
    }));
}

export function stamp(script) {
    const lines = Object.entries(listFiles()).map(([path, hash]) => `    '${path}': '${hash}',\n`);
    return script.replace(LIST, () => `const FILES = {\n${lines.join('')}};`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const script = new URL('sw.js', ROOT);
    writeFileSync(script, stamp(readFileSync(script, 'utf8')));
}
