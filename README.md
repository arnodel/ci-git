# Ci-gît

A mobile-friendly guide to the famous graves of the Père Lachaise cemetery in Paris, in French and English.

*Ci-gît* ("here lies") is the traditional opening of a French epitaph. It has nothing to do with CI, or with git.

- Search graves by name or occupation, on a map or in a list
- Read a short Wikipedia biography of each person
- Star the graves you want to see, and get a walking route through them
- Follow the route with your phone's GPS; graves are ticked off as you reach them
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
| `js/walk.js` | Imaginary walk, to preview an itinerary |
| `js/cemetery.js` | Main entrance, and whether the user is at the cemetery |
| `js/routing.js` | Shortest routes over the path network |
| `js/map.js` | Leaflet map and markers |
| `js/selection.js` | Which graves and labels to show on the map |
| `js/labels.js` | What each person is best known for, edited by hand |
| `js/text.js` | Search normalisation, French occupation labels |
| `js/i18n.js` | Interface strings |
| `js/storage.js` | Starred and visited graves, kept in the browser |
| `*.go` | Scripts generating the data files |

Leaflet 1.9.4 is bundled in `vendor/`.

## Tests

    npm test        # needs Node.js 22 or later, no dependencies to install
    go test ./...

## Refreshing the data

    go run . graves   # graves.json, from Wikidata
    go run . paths    # network.json, from OpenStreetMap

A file is left unchanged if the request fails, returns nothing, or returns less than 80% of the existing
entries (`-force` overrides the last check). Smaller losses are not detected, so review `git diff` before
committing: people can disappear when their Wikidata entry changes. Add new
people to `js/labels.js`, or their label will show the first occupation Wikidata happens to list.

## Sources

- Graves: [Wikidata](https://www.wikidata.org) (CC0)
- Paths and map tiles: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
- Biographies: [Wikipedia](https://www.wikipedia.org) (CC BY-SA)
