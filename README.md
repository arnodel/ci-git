# Ci-gît

A mobile-friendly guide to the famous graves of the Père Lachaise cemetery in Paris, in French and English.

*Ci-gît* ("here lies") is the traditional opening of a French epitaph. It has nothing to do with CI, or with git.

- Find your way on a hand-drawn style map, as an old engraving or as a garden
- Search graves by name or occupation, on a map or in a list
- Read a short Wikipedia biography of each person, with their dates and age at death
- See who is in the columbarium, with the number of their niche
- Drag a timeline to see who was around in a given year, or during a whole period
- Choose a ready-made walk, or star the graves you want to see and get a route through them. A ready-made walk can
  be the start of your own
- Follow the route with your phone's GPS; graves are ticked off as you reach them
- Leave a walk at any time, and resume it later from the same stop
- Switch language or map style, and get help, in the "Infos" tab. The first visit starts with the choice of a walk
- Share a grave or a walk with a link
- Install it on a phone, and use it without a connection
- Plan and preview a visit from anywhere, starting at the main entrance

## Running it

The app is a static site with no build step, but it has to be served over HTTP:

    python3 -m http.server 8000

Then open <http://localhost:8000>. To use it from a phone it must be served over HTTPS, because browsers
only share the location with secure sites (and `localhost`).

## Code

| File | Role |
| --- | --- |
| `js/app.js` | User interface and state |
| `js/itinerary.js` | Progress along an itinerary: arrival, rerouting |
| `js/share.js` | Links to a grave or to a walk, which hold everything there is to know |
| `js/progress.js` | The walk in progress, kept in the browser to be resumed |
| `js/walk.js` | Imaginary walk, to preview an itinerary |
| `js/walks.js` | Ready-made walks, and why to stop at each grave, edited by hand |
| `js/cemetery.js` | Main entrance, columbarium, and whether the user is at the cemetery |
| `js/routing.js` | Shortest routes over the path network |
| `js/map.js` | Leaflet map, its background and markers |
| `js/drawnmap.js` | Draws the background from `map.json`, in two styles |
| `js/lettering.js` | Writes names along the paths |
| `js/selection.js` | Which graves and labels to show on the map |
| `js/timeline.js` | Who was around in a given year or period |
| `js/labels.js` | What each person is best known for, edited by hand |
| `js/text.js` | Search normalisation, French occupation labels |
| `js/i18n.js` | Interface strings, and which language to use |
| `js/offline.js` | Installation, offline use and new versions |
| `sw.js` | Service worker: keeps the app's files, and the photos seen, on the device |
| `js/version.js` | Version of the app, written by `npm run stamp` |
| `js/storage.js` | Starred and visited graves, kept in the browser |
| `*.go` | Scripts generating the data files |
| `corrections.json` | What the scripts should use instead of what the sources say, person by person |

`preview.jpg` is the picture that messaging apps show with a link, which `index.html` refers to.

Leaflet 1.9.4 is bundled in `vendor/`.

## Releasing

    npm run stamp

This lists the app's files in `sw.js`, with their fingerprints. Run it after changing any of them, as the last
step before a commit: it is how the people who already have the app get the new version. A test fails if it
was forgotten. They are told that there is a new version, and only download the files that changed.

Then push to `main`: GitHub runs the tests, and publishes the site if they pass (`.github/workflows/release.yml`).

The version is shown at the bottom of the "Infos" tab, with its date and a code that depends on the content of
the files. To find its commit:

    git log -S <code> -- js/version.js

On `localhost` the app is not kept offline, so that changes show up at once, except on port 8191:

    python3 -m http.server 8191

## Tests

    npm test        # needs Node.js 22 or later, no dependencies to install
    go test ./...

## Refreshing the data

    go run . graves   # graves.json, from Wikidata and OpenStreetMap
    go run . paths    # network.json, from OpenStreetMap
    go run . map      # map.json, from OpenStreetMap
    go run . bios     # bios-fr.json and bios-en.json, from Wikipedia; run it after graves

A file is left unchanged if the request fails, returns nothing, or returns less than 80% of the existing
entries (`-force` overrides the last check).

Never edit `graves.json` by hand: the change would be lost the next time. Graves are added and updated, and the changes are listed. People who are no longer found stay on the map
("Kept" in the output), because Wikidata is not always right: check whether they were moved. To remove
someone, or to correct a name or a position, edit `corrections.json`. Check the new people too, as Wikidata
does not always know that remains were moved, and add them to `js/labels.js`: a test fails until
everyone has a label.

The ready-made walks are in `js/walks.js`. A test fails when one of their stops is no longer in `graves.json`, or when
their length has changed.

Years of birth and death come from Wikidata too. When it has several years for the same event, "Check the
dates of" appears in the output: put the right one in `corrections.json`. A test fails until everyone has both years.
The age at death is only shown when the dates leave no doubt.

People in the columbarium are listed with the number of their niche. Without a position of their own, they
share the columbarium's. Niches are emptied when their concession expires, which Wikidata rarely records: check new
people against the [list on Wikipedia](https://fr.wikipedia.org/wiki/Liste_de_personnalités_au_columbarium_du_Père-Lachaise)
("case reprise").

## Sources

- Graves: [Wikidata](https://www.wikidata.org) (CC0)
- Some niche numbers: [Wikipedia](https://fr.wikipedia.org/wiki/Liste_de_personnalités_au_columbarium_du_Père-Lachaise) (CC BY-SA)
- Positions of most graves, paths and map: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
- Biographies: [Wikipedia](https://www.wikipedia.org) (CC BY-SA)
