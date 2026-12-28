package main

import (
	"cmp"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

const gravesFile = "graves.json"

type Grave struct {
	ID           string  `json:"id"`
	NameFr       string  `json:"name_fr"`
	NameEn       string  `json:"name_en"`
	OccupationFr string  `json:"occupation_fr"`
	OccupationEn string  `json:"occupation_en"`
	Score        int     `json:"score"`
	Lat          float64 `json:"lat"`
	Lng          float64 `json:"lng"`
	WikiFr       string  `json:"wiki_fr"`
	WikiEn       string  `json:"wiki_en"`
	Gender       string  `json:"gender"` // "M", "F", or empty if unknown

	// Years, and the age at death if the dates are precise enough. Zero if unknown.
	Born      int  `json:"born,omitempty"`
	BornCirca bool `json:"born_circa,omitempty"`
	Died      int  `json:"died,omitempty"`
	Age       int  `json:"age,omitempty"`

	// Whether their ashes are in the columbarium, and the number of their niche there if known.
	Columbarium bool   `json:"columbarium,omitempty"`
	Niche       string `json:"niche,omitempty"`
	// Whether the position is that of the columbarium, for lack of a better one.
	Approximate bool `json:"approximate,omitempty"`
}

type Position struct{ Lat, Lng float64 }

// The columbarium is made of galleries around the crematorium, and of others underground.
// Its position is also in js/cemetery.js.
const columbariumID = "Q3006253"

var columbarium = Position{48.8624, 2.39601}

// The galleries are further than this from the centre, in metres. Positions closer to it only
// stand for the building.
const columbariumCourtyard = 28

type wikidataResponse struct {
	Results struct {
		Bindings []wikidataBinding `json:"bindings"`
	} `json:"results"`
}

type wikidataBinding map[string]struct {
	Value string `json:"value"`
}

func (b wikidataBinding) entity(name string) string {
	return strings.TrimPrefix(b[name].Value, "http://www.wikidata.org/entity/")
}

var genders = map[string]string{
	"Q6581097": "M", // male
	"Q2449503": "M", // trans man
	"Q6581072": "F", // female
	"Q1052281": "F", // trans woman
}

// The cemetery and the places in it (P361, P276, P131), or in one of its divisions, where someone
// is buried (P119).
const placesPattern = `
  { BIND(wd:Q311 AS ?place) }
  UNION { ?place wdt:P361|wdt:P276|wdt:P131 wd:Q311 . }
  UNION { ?division wdt:P361|wdt:P276 wd:Q311 . ?place wdt:P361|wdt:P276|wdt:P131 ?division . }
  ?record ps:P119 ?place .
`

// The types are those of a tomb, as opposed to a division or to the columbarium, whose position
// says little about where the person is.
const placesQuery = `
SELECT DISTINCT ?place ?coords WHERE {
  hint:Query hint:optimizer "None" .
` + placesPattern + `
  OPTIONAL {
    ?place wdt:P31 ?type ; wdt:P625 ?coords .
    FILTER(?type IN (wd:Q173387, wd:Q381885, wd:Q1424583, wd:Q56054867))
  }
}
`

// Every burial record of the people who have at least one at the cemetery. The score is the number
// of Wikipedia editions (and sister projects) covering the person.
const burialsQuery = `
SELECT DISTINCT ?person ?score ?burialPlace ?rank ?end ?coords ?number WHERE {
  hint:Query hint:optimizer "None" .
  {
    SELECT DISTINCT ?person ?score WHERE {
` + placesPattern + `
      ?person p:P119 ?record ; wikibase:sitelinks ?score .
      FILTER(?score > 10)
    }
  }
  ?person p:P119 ?statement .
  ?statement ps:P119 ?burialPlace ; wikibase:rank ?rank .
  OPTIONAL { ?statement pq:P582 ?end . }
  OPTIONAL { ?statement pq:P625 ?coords . }
  OPTIONAL { ?statement pq:P528 ?number . }
}
`

// P106: occupation, P21: gender. Names that are the same in all languages may only be under "mul".
const detailsQueryTmpl = `
SELECT ?person ?nameFr ?nameEn ?nameMul
       (GROUP_CONCAT(DISTINCT ?occFr_; separator=", ") AS ?occFr)
       (GROUP_CONCAT(DISTINCT ?occEn_; separator=", ") AS ?occEn)
       (SAMPLE(?gender_) AS ?gender)
       ?wikiFr ?wikiEn WHERE {
  VALUES ?person { %s }

  OPTIONAL { ?person rdfs:label ?nameFr . FILTER(LANG(?nameFr) = "fr") }
  OPTIONAL { ?person rdfs:label ?nameEn . FILTER(LANG(?nameEn) = "en") }
  OPTIONAL { ?person rdfs:label ?nameMul . FILTER(LANG(?nameMul) = "mul") }

  OPTIONAL {
    ?person wdt:P106 ?occ .
    ?occ rdfs:label ?occFr_ . FILTER(LANG(?occFr_) = "fr")
  }
  OPTIONAL {
    ?person wdt:P106 ?occ .
    ?occ rdfs:label ?occEn_ . FILTER(LANG(?occEn_) = "en")
  }

  OPTIONAL { ?person wdt:P21 ?gender_ . }

  OPTIONAL {
    ?articleFr schema:about ?person ; schema:isPartOf <https://fr.wikipedia.org/> ; schema:name ?wikiFr .
  }
  OPTIONAL {
    ?articleEn schema:about ?person ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?wikiEn .
  }
}
GROUP BY ?person ?nameFr ?nameEn ?nameMul ?wikiFr ?wikiEn
`

// P569: date of birth, P570: date of death. The precision is 11 for a day, 10 for a month, 9 for a year.
const datesQueryTmpl = `
SELECT ?person ?event ?date ?precision ?rank WHERE {
  VALUES ?person { %s }
  VALUES (?event ?claim ?value) { ("birth" p:P569 psv:P569) ("death" p:P570 psv:P570) }
  ?person ?claim ?statement .
  ?statement ?value ?time ; wikibase:rank ?rank .
  ?time wikibase:timeValue ?date ; wikibase:timePrecision ?precision .
}
`

// Tombs that say who is buried in them, or that have their own Wikidata entry.
const tombsQuery = `
[out:json][timeout:60][bbox:48.8565,2.3860,48.8655,2.4010];
(
  nwr["buried:wikidata"];
  nwr["subject:wikidata"];
  nwr["historic"]["wikidata"];
);
out tags center;
`

func queryWikidata(query string) ([]wikidataBinding, error) {
	form := url.Values{"query": {query}}
	req, err := http.NewRequest(http.MethodPost, "https://query.wikidata.org/sparql", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/sparql-results+json")

	var resp wikidataResponse
	if err := fetchJSON(req, &resp); err != nil {
		return nil, err
	}
	return resp.Results.Bindings, nil
}

func generateGraves(force bool) error {
	var existing []Grave
	if err := loadExisting(gravesFile, &existing); err != nil {
		return err
	}

	log.Println("Querying Wikidata for the people buried at Père Lachaise...")
	places, err := queryWikidata(placesQuery)
	if err != nil {
		return err
	}
	burials, err := queryWikidata(burialsQuery)
	if err != nil {
		return err
	}
	log.Println("Querying OpenStreetMap for the positions of the tombs...")
	tombs, err := queryOverpass(tombsQuery)
	if err != nil {
		return err
	}
	if len(tombs) == 0 {
		return errors.New("no tombs found in OpenStreetMap")
	}
	if len(places) == 0 {
		return errors.New("no burial places found in Wikidata")
	}
	people := parseBurials(burials, parsePlaces(places))
	graves, unlocated := locateGraves(people, tombPositions(tombs))
	log.Printf("%d people have a known grave, %d do not.", len(graves), unlocated)
	if err := checkSize(gravesFile, len(graves), len(existing), force); err != nil {
		return err
	}

	log.Println("Querying Wikidata for their names, occupations and dates...")
	details, err := queryWikidata(fmt.Sprintf(detailsQueryTmpl, wikidataIDs(graves)))
	if err != nil {
		return err
	}
	if err := addDetails(graves, details); err != nil {
		return err
	}

	merged := mergeGraves(existing, graves, people)
	dates, err := queryWikidata(fmt.Sprintf(datesQueryTmpl, wikidataIDs(merged)))
	if err != nil {
		return err
	}
	addDates(merged, dates)
	if err := saveJSON(gravesFile, merged); err != nil {
		return err
	}
	log.Printf("Saved %d graves to %s.", len(merged), gravesFile)
	return nil
}

func wikidataIDs(graves []Grave) string {
	ids := make([]string, len(graves))
	for i, grave := range graves {
		ids[i] = "wd:" + grave.ID
	}
	return strings.Join(ids, " ")
}

// person gathers what the burial records say about someone.
type person struct {
	id       string
	score    int
	buried   bool      // has a current burial record at the cemetery
	moved    bool      // the preferred burial record is somewhere else
	position *Position // of the grave, according to the burial record
	tomb     *Position // of the tomb that the burial record points to
	places   []string  // the cemetery, or tombs in it
	niche    string    // number in the columbarium
}

func (p *person) inColumbarium() bool {
	return corrections[p.id].Columbarium || slices.Contains(p.places, columbariumID)
}

// parsePlaces maps the places in the cemetery to their position, or to nil if they are not a tomb
// with a known position.
func parsePlaces(bindings []wikidataBinding) map[string]*Position {
	places := make(map[string]*Position)
	for _, b := range bindings {
		id := b.entity("place")
		if position := parsePoint(b["coords"].Value); position != nil || places[id] == nil {
			places[id] = position
		}
	}
	return places
}

func parseBurials(bindings []wikidataBinding, places map[string]*Position) []*person {
	var people []*person
	byID := make(map[string]*person)
	preferredInside := make(map[string]bool)

	for _, b := range bindings {
		id := b.entity("person")
		p := byID[id]
		if p == nil {
			score, err := strconv.Atoi(b["score"].Value)
			if err != nil {
				log.Printf("%s has an invalid score: %v", id, err)
			}
			p = &person{id: id, score: score}
			byID[id] = p
			people = append(people, p)
		}

		_, hasEnded := b["end"]
		rank := b["rank"].Value
		isPreferred := strings.HasSuffix(rank, "PreferredRank")
		if strings.HasSuffix(rank, "DeprecatedRank") || hasEnded {
			continue
		}
		place := b.entity("burialPlace")
		tomb, isInside := places[place]
		if !isInside {
			p.moved = p.moved || isPreferred
			continue
		}
		p.buried = true
		preferredInside[id] = preferredInside[id] || isPreferred
		p.places = append(p.places, place)
		if number := b["number"].Value; place == columbariumID && number != "" {
			p.niche = strings.ReplaceAll(number, " ", "")
		}
		if position := parsePoint(b["coords"].Value); position != nil {
			p.position = position
		}
		if tomb != nil {
			p.tomb = tomb
		}
	}
	for _, p := range people {
		p.moved = p.moved && !preferredInside[p.id]
	}
	return people
}

// The position of the cemetery itself, sometimes given as that of a grave.
var cemeteryCentre = Position{48.861111111, 2.394166666}

// parsePoint reads "Point(longitude latitude)", ignoring positions that cannot be those of a grave.
func parsePoint(s string) *Position {
	var p Position
	if _, err := fmt.Sscanf(s, "Point(%g %g)", &p.Lng, &p.Lat); err != nil {
		return nil
	}
	if p.Lat < 48.85 || p.Lat > 48.87 || p.Lng < 2.38 || p.Lng > 2.401 {
		return nil
	}
	if haversine(p.Lat, p.Lng, cemeteryCentre.Lat, cemeteryCentre.Lng) < 0.5 {
		return nil
	}
	return &p
}

// tombPositions maps the Wikidata ids found on tombs, of people or of the tombs themselves.
func tombPositions(elements []overpassElement) map[string]Position {
	positions := make(map[string]Position)
	for _, tag := range []string{"buried:wikidata", "subject:wikidata", "wikidata"} {
		for _, el := range elements {
			position := Position{el.Lat, el.Lon}
			if el.Center != nil {
				position = Position{el.Center.Lat, el.Center.Lon}
			}
			for _, id := range strings.Split(el.Tags[tag], ";") {
				id = strings.TrimSpace(id)
				if _, found := positions[id]; id != "" && !found {
					positions[id] = position
				}
			}
		}
	}
	return positions
}

// locateGraves returns the graves whose position is known, and the number of the others.
// OpenStreetMap comes first: its tombs line up with the paths and with the map itself.
func locateGraves(people []*person, tombs map[string]Position) (graves []Grave, unlocated int) {
	for _, p := range people {
		correction := corrections[p.id]
		if !p.buried || p.moved || correction.Excluded != "" {
			continue
		}
		position := p.position
		if position == nil {
			position = p.tomb
		}
		for _, id := range append(slices.Clone(p.places), p.id) {
			if tomb, ok := tombs[id]; ok && id != "Q311" && id != columbariumID {
				position = &tomb
			}
		}
		if correction.Position != nil {
			position = correction.Position
		}
		grave := Grave{ID: p.id, Score: p.score}
		if p.inColumbarium() {
			grave.Columbarium = true
			grave.Niche = cmp.Or(correction.Niche, p.niche)
			if position == nil || haversine(position.Lat, position.Lng, columbarium.Lat, columbarium.Lng) < columbariumCourtyard {
				position = &columbarium
				grave.Approximate = true
			}
		}
		if position == nil {
			unlocated++
			continue
		}
		grave.Lat, grave.Lng = position.Lat, position.Lng
		graves = append(graves, grave)
	}
	return graves, unlocated
}

func addDetails(graves []Grave, bindings []wikidataBinding) error {
	byID := make(map[string]wikidataBinding)
	for _, b := range bindings {
		byID[b.entity("person")] = b
	}
	for i := range graves {
		g := &graves[i]
		b, ok := byID[g.ID]
		if !ok {
			return fmt.Errorf("incomplete response from Wikidata: nothing about %s", g.ID)
		}
		g.NameFr = cmp.Or(b["nameFr"].Value, b["nameMul"].Value, b["nameEn"].Value, g.ID)
		g.NameEn = cmp.Or(b["nameEn"].Value, b["nameMul"].Value, b["nameFr"].Value, g.ID)
		g.OccupationFr = b["occFr"].Value
		g.OccupationEn = b["occEn"].Value
		g.WikiFr = b["wikiFr"].Value
		g.WikiEn = b["wikiEn"].Value
		g.Gender = genders[b.entity("gender")]
		correction := corrections[g.ID]
		g.NameFr = cmp.Or(correction.NameFr, g.NameFr)
		g.NameEn = cmp.Or(correction.NameEn, g.NameEn)
	}
	return nil
}

// date is a day, or a whole year if the month is zero.
type date struct{ year, month, day int }

// parseDate reads "1810-03-01T00:00:00Z", keeping only the year if the precision is less than a day.
func parseDate(value, precision string) (date, bool) {
	var d date
	if _, err := fmt.Sscanf(value, "%d-%d-%dT", &d.year, &d.month, &d.day); err != nil {
		return date{}, false
	}
	switch precision {
	case "11":
		return d, true
	case "10", "9":
		return date{year: d.year}, true
	}
	return date{}, false // a decade or a century
}

// addDates sets the years and ages. Wikidata sometimes has several dates for the same event: they
// have to agree on the year, or be settled in corrections.json.
func addDates(graves []Grave, bindings []wikidataBinding) {
	type event struct{ person, name string }
	preferred := make(map[event][]date)
	normal := make(map[event][]date)
	for _, b := range bindings {
		d, ok := parseDate(b["date"].Value, b["precision"].Value)
		if !ok {
			continue
		}
		e := event{b.entity("person"), b["event"].Value}
		switch rank := b["rank"].Value; {
		case strings.HasSuffix(rank, "PreferredRank"):
			preferred[e] = append(preferred[e], d)
		case strings.HasSuffix(rank, "NormalRank"):
			normal[e] = append(normal[e], d)
		}
	}
	find := func(e event) []date {
		if len(preferred[e]) > 0 {
			return mostPrecise(preferred[e])
		}
		return mostPrecise(normal[e])
	}

	for i := range graves {
		g := &graves[i]
		births, deaths := find(event{g.ID, "birth"}), find(event{g.ID, "death"})
		correction := corrections[g.ID]
		if correction.Born != nil {
			births = []date{*correction.Born}
		}
		if correction.Died != nil {
			deaths = []date{*correction.Died}
		}
		g.Born, g.Died = commonYear(births), commonYear(deaths)
		g.BornCirca = correction.BornCirca
		if g.Born == 0 || g.Died == 0 {
			log.Printf("Check the dates of %s (%s): born %v, died %v", g.NameEn, g.ID, births, deaths)
		} else if !g.BornCirca {
			g.Age = ageAtDeath(births, deaths)
		}
	}
}

// mostPrecise drops the years that are repeated by a full date.
func mostPrecise(dates []date) []date {
	return slices.DeleteFunc(slices.Clone(dates), func(d date) bool {
		return d.month == 0 && slices.ContainsFunc(dates, func(other date) bool {
			return other.month != 0 && other.year == d.year
		})
	})
}

// commonYear returns zero if the dates are not all in the same year.
func commonYear(dates []date) int {
	if len(dates) == 0 {
		return 0
	}
	for _, d := range dates {
		if d.year != dates[0].year {
			return 0
		}
	}
	return dates[0].year
}

// ageAtDeath returns zero if the dates leave a doubt.
func ageAtDeath(births, deaths []date) int {
	age := 0
	for _, birth := range births {
		for _, death := range deaths {
			if birth.month == 0 || death.month == 0 {
				return 0
			}
			years := death.year - birth.year
			if death.month < birth.month || death.month == birth.month && death.day < birth.day {
				years--
			}
			if age != 0 && years != age {
				return 0
			}
			age = years
		}
	}
	return age
}

// mergeGraves adds and updates graves, but only removes the excluded ones: people who are no
// longer found are kept and reported, because Wikidata is not always right.
func mergeGraves(existing, found []Grave, people []*person) []Grave {
	previous := make(map[string]Grave)
	for _, g := range existing {
		previous[g.ID] = g
	}
	isFound := make(map[string]bool)
	for _, g := range found {
		isFound[g.ID] = true
		if old, ok := previous[g.ID]; !ok {
			log.Printf("Added %s (%s)", g.NameEn, g.ID)
		} else if d := haversine(old.Lat, old.Lng, g.Lat, g.Lng); d > 20 {
			log.Printf("Moved %s (%s) by %.0f m", g.NameEn, g.ID, d)
		}
	}
	byID := make(map[string]*person)
	for _, p := range people {
		byID[p.id] = p
	}

	merged := slices.Clone(found)
	for i := range merged {
		g := &merged[i]
		old := previous[g.ID]
		g.OccupationFr = keepOrder(old.OccupationFr, g.OccupationFr)
		g.OccupationEn = keepOrder(old.OccupationEn, g.OccupationEn)
	}
	for _, g := range existing {
		if isFound[g.ID] {
			continue
		}
		if reason := corrections[g.ID].Excluded; reason != "" {
			log.Printf("Removed %s (%s): %s", g.NameEn, g.ID, reason)
			continue
		}
		reason := "no known position"
		if p := byID[g.ID]; p == nil {
			reason = "no burial record at Père Lachaise"
		} else if !p.buried || p.moved {
			reason = "buried somewhere else according to Wikidata"
		}
		log.Printf("Kept %s (%s): %s", g.NameEn, g.ID, reason)
		merged = append(merged, g)
	}

	slices.SortStableFunc(merged, func(a, b Grave) int {
		return cmp.Or(cmp.Compare(b.Score, a.Score), cmp.Compare(a.ID, b.ID))
	})
	return merged
}

// keepOrder returns the old list if the new one has the same elements: Wikidata returns them in a
// different order every time.
func keepOrder(old, new string) string {
	sorted := func(list string) []string { return slices.Sorted(slices.Values(strings.Split(list, ", "))) }
	if slices.Equal(sorted(old), sorted(new)) {
		return old
	}
	return new
}
