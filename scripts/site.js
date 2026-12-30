// Copies what has to be published to _site/: the files that sw.js lists, and those that the app itself
// does not use.
import { cpSync, rmSync } from 'node:fs';
import { listFiles, ROOT } from './stamp.js';

const SITE = new URL('_site/', ROOT);

rmSync(SITE, { recursive: true, force: true });
for (const path of [...Object.keys(listFiles()), 'sw.js', 'preview.jpg', 'vendor/leaflet/LICENSE']) cpSync(new URL(path, ROOT), new URL(path, SITE));
