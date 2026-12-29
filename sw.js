// Keeps the app on the device, so that it works offline.
//
// Every file is listed with its fingerprint. When one changes, so does this script: the browser
// notices, and only downloads the files that changed. The new version waits until the user accepts
// it, or closes the app. A file that does not match its fingerprint is refused, so that old and new
// files are never mixed.

const FILES = {
    'bios-en.json': 'sha256-UJFhGqRF/pme718gSzT3vXt28EXRhlPlaDKCALbCyHo=',
    'bios-fr.json': 'sha256-fgzDnTXRovOiULoqX/P/wG6yipwid+a2804+TsHSV7E=',
    'css/style.css': 'sha256-wSqGCHmK/g7uG6p7/8S0qwFSEoqgQVSA5HLnguZeb1s=',
    'graves.json': 'sha256-dYZdWp7IVXaJ64ScKsTgVLizfBlewlgNdh+e3r5M/Xw=',
    'icons/icon-180.png': 'sha256-ZCO1I4QGcEDE3BtI+bMrwqzP6wrWVmcIL0SQ99ISx0k=',
    'icons/icon-192.png': 'sha256-cj/ouwWp251WlmBOVh2R+phvOrLmzQj2GryMzNC/bY8=',
    'icons/icon-512.png': 'sha256-ZklXThVxLn03xfs2JMKZ16PmdAvmi7hUCvwa5pNE1vs=',
    'icons/icon.svg': 'sha256-M/bdb2VUl2CevemK4Qb+OShIGgS7vnTJ81Xuz0yOr/I=',
    'index.html': 'sha256-fl4AtH7xuYfSUwSKlkmPPddQWktXGUDPul+M+JRycsE=',
    'js/app.js': 'sha256-f1qrkK06Xxo0A2t7fR+m9AQcdpkSi2blDs143rZ4VHw=',
    'js/cemetery.js': 'sha256-Rr7/vm42lcR2YdIVFApA7hA94OfMlSjsJGOPixN3HLc=',
    'js/drawnmap.js': 'sha256-9DVRQZVTVjOgKx6rgAAj4CAOT8W24j3N6lnkVKgVey0=',
    'js/i18n.js': 'sha256-SBIRjfHD5RHinH06FrD5GhXbdvplXEyN1QfSi3nLIaA=',
    'js/itinerary.js': 'sha256-YEsLF3wdD3uEW246Ldg4Zmnh2Up2AMTM4CGx7dykEvs=',
    'js/labels.js': 'sha256-6idkzNDsC8iTVlGtLv7VZByjHFOJ09QC4HLP7/Xu9Bg=',
    'js/lettering.js': 'sha256-U7t8c/ZxVE90YLrX6BGzB4kuX4XJgdk7YS5Mc00+ayU=',
    'js/map.js': 'sha256-b+YbF05wDERgJ1wAJ1KH5GFWQIglCpMdZPFmAtOnxIE=',
    'js/offline.js': 'sha256-GwqBx0PzUNuBLjxVUloqeeZhhLpooDogRTY3k8KAw3g=',
    'js/progress.js': 'sha256-1vBj3NFeCHv4Uks6NN0rEw7SAy8WHcLi7lUbHTtccnE=',
    'js/routing.js': 'sha256-gNgo2naD55Ni0kppbDyRv2anwuFDbh80KJRxBleqhxQ=',
    'js/selection.js': 'sha256-Nx9G8XDZNVwpNCZrcN4IO09PHdOE7UAnNbtcFAa6BFM=',
    'js/storage.js': 'sha256-aDbY3B/UHzt0dtmD1aBH7QVbkSDAfPxRtEG4kzQYhTA=',
    'js/text.js': 'sha256-+KPQhpE6P7tpTlmzu20Vuz5on8M85XS+tOCJm7z9E4g=',
    'js/timeline.js': 'sha256-T/ZLRq08HTLJxYH6M7fxq7ikUkWhnbhoFRWc3E6rcOY=',
    'js/version.js': 'sha256-XI0zU7Re8Om+cUj3neWQCnOdRVvS2tQ9vsFXfLurlnU=',
    'js/walk.js': 'sha256-/DRFYYs/JXWC5H6inXb/3iT03JrIuctDK0IPS08EKLE=',
    'js/walks.js': 'sha256-n9avG4NL1kix73De5CdVF2dfqDd3w0HOCewj+n3sG7s=',
    'manifest.webmanifest': 'sha256-KuxOCXQi2orwt4Smz/4OJpv5jnDXuZMPNP7TlQliTwY=',
    'map.json': 'sha256-+SRMwHxE44iNq+ogRFYQQmfcoEb4acEAjv6Azvs6x3A=',
    'network.json': 'sha256-T99rFTuXKVL9GPhMTZngbgqCG+gdcNuPpRTAX4sIXlc=',
    'vendor/leaflet/leaflet.css': 'sha256-M3v8pcq9A7OYFbJwD+vis7ft9VkhxZzUn4jssyghIwM=',
    'vendor/leaflet/leaflet.js': 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=',
}; // written by `npm run stamp`

const APP = 'ci-git-files';
const PHOTOS = 'ci-git-photos';

// The fingerprint is part of the address, so that two versions can be kept side by side.
const keyOf = path => new URL(`${path}?${encodeURIComponent(FILES[path])}`, self.registration.scope).href;

self.addEventListener('install', event => event.waitUntil(saveFiles()));

self.addEventListener('activate', event => event.waitUntil(removeOldFiles().then(() => self.clients.claim())));

self.addEventListener('message', event => {
    if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.hostname.endsWith('.wikimedia.org')) {
        event.respondWith(photo(request));
        return;
    }
    if (!url.href.startsWith(self.registration.scope)) return;
    const path = decodeURI(url.href.slice(self.registration.scope.length).split(/[?#]/)[0]) || 'index.html';
    if (path in FILES) event.respondWith(file(path, request));
});

async function saveFiles() {
    const cache = await caches.open(APP);
    await Promise.all(Object.entries(FILES).map(async ([path, integrity]) => {
        if (await cache.match(keyOf(path))) return;
        // "no-cache" asks the server whether the browser's own copy is still good.
        const response = await fetch(new URL(path, self.registration.scope), { integrity, cache: 'no-cache' });
        if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
        await cache.put(keyOf(path), response);
    }));
}

async function removeOldFiles() {
    const cache = await caches.open(APP);
    const current = new Set(Object.keys(FILES).map(keyOf));
    for (const { url } of await cache.keys()) {
        if (!current.has(url)) await cache.delete(url);
    }
}

async function file(path, request) {
    const cache = await caches.open(APP);
    return await cache.match(keyOf(path)) || fetch(request);
}

// The photos already seen, and those of the starred graves, which the app asks for in advance
async function photo(request) {
    const cache = await caches.open(PHOTOS);
    const saved = await cache.match(request.url, { ignoreVary: true });
    if (saved) return saved;
    const response = await fetch(request);
    if (response.ok) await cache.put(request.url, response.clone()).catch(() => {}); // no space left
    return response;
}
