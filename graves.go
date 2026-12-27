package main

import (
	"log"
	"net/http"
	"net/url"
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
}

type wikidataResponse struct {
	Results struct {
		Bindings []wikidataBinding `json:"bindings"`
	} `json:"results"`
}

type wikidataBinding map[string]struct {
	Value string `json:"value"`
}

const entityPrefix = "http://www.wikidata.org/entity/"

var genders = map[string]string{
	"Q6581097": "M", // male
	"Q2449503": "M", // trans man
	"Q6581072": "F", // female
	"Q1052281": "F", // trans woman
}

// Corrections to the labels found in Wikidata.
var overrides = map[string]func(*Grave){
	"Q191305": func(g *Grave) {
		g.NameFr = "Gérard de Nerval"
		g.NameEn = "Gérard de Nerval"
		g.WikiFr = "Gérard de Nerval"
	},
}

// Q5: human, P119: place of burial, Q311: Père Lachaise, P625: coordinates,
// P106: occupation, P21: gender. The score is the number of Wikipedia editions
// (and sister projects) covering the person.
const sparqlQuery = `
SELECT ?person ?nameFr ?nameEn
       (GROUP_CONCAT(DISTINCT ?occFr_; separator=", ") AS ?occFr)
       (GROUP_CONCAT(DISTINCT ?occEn_; separator=", ") AS ?occEn)
       (SAMPLE(?gender_) AS ?gender)
       ?lat ?lng ?score ?wikiFr ?wikiEn WHERE {

  {
    SELECT DISTINCT ?person ?lat ?lng ?score WHERE {
      ?person wdt:P31 wd:Q5; wdt:P119 wd:Q311; wikibase:sitelinks ?score.
      FILTER(?score > 10)
      { ?person p:P119 ?statement. ?statement ps:P119 wd:Q311; pq:P625 ?coords. }
      UNION
      { ?person wdt:P119 ?grave. FILTER(?grave != wd:Q311). ?grave wdt:P625 ?coords. }

      BIND(geof:latitude(?coords) AS ?lat)
      BIND(geof:longitude(?coords) AS ?lng)
    }
    ORDER BY DESC(?score)
    LIMIT 1000
  }

  OPTIONAL { ?person rdfs:label ?nameFr . FILTER(LANG(?nameFr) = "fr") }
  OPTIONAL { ?person rdfs:label ?nameEn . FILTER(LANG(?nameEn) = "en") }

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
GROUP BY ?person ?nameFr ?nameEn ?lat ?lng ?score ?wikiFr ?wikiEn
ORDER BY DESC(?score)
`

func generateGraves(force bool) error {
	log.Println("Querying Wikidata for graves...")
	req, err := http.NewRequest(http.MethodGet, "https://query.wikidata.org/sparql?query="+url.QueryEscape(sparqlQuery), nil)
	if err != nil {
		return err
	}
	req.Header.Set("Accept", "application/sparql-results+json")

	var resp wikidataResponse
	if err := fetchJSON(req, &resp); err != nil {
		return err
	}
	graves := parseGraves(resp.Results.Bindings)

	var existing []Grave
	if err := loadExisting(gravesFile, &existing); err != nil {
		return err
	}
	if err := checkSize(gravesFile, len(graves), len(existing), force); err != nil {
		return err
	}
	if err := saveJSON(gravesFile, graves); err != nil {
		return err
	}
	log.Printf("Saved %d graves to %s.", len(graves), gravesFile)
	return nil
}

// parseGraves keeps one grave per person, within the cemetery's surroundings.
func parseGraves(bindings []wikidataBinding) []Grave {
	var graves []Grave
	seen := make(map[string]bool)

	for _, b := range bindings {
		id := strings.TrimPrefix(b["person"].Value, entityPrefix)

		lat, latErr := strconv.ParseFloat(b["lat"].Value, 64)
		lng, lngErr := strconv.ParseFloat(b["lng"].Value, 64)
		if latErr != nil || lngErr != nil {
			log.Printf("Skipping %s: invalid coordinates", id)
			continue
		}
		if lat < 48.85 || lat > 48.87 || lng < 2.38 || lng > 2.40 {
			continue
		}

		// People with several recorded grave positions appear several times.
		if seen[id] {
			continue
		}
		seen[id] = true

		score, err := strconv.Atoi(b["score"].Value)
		if err != nil {
			log.Printf("%s has an invalid score: %v", id, err)
		}

		grave := Grave{
			ID:           id,
			NameFr:       b["nameFr"].Value,
			NameEn:       b["nameEn"].Value,
			OccupationFr: b["occFr"].Value,
			OccupationEn: b["occEn"].Value,
			Score:        score,
			Lat:          lat,
			Lng:          lng,
			WikiFr:       b["wikiFr"].Value,
			WikiEn:       b["wikiEn"].Value,
			Gender:       genders[strings.TrimPrefix(b["gender"].Value, entityPrefix)],
		}
		if override, ok := overrides[id]; ok {
			override(&grave)
		}
		if grave.NameFr == "" {
			grave.NameFr = id
		}
		if grave.NameEn == "" {
			grave.NameEn = id
		}
		graves = append(graves, grave)
	}
	return graves
}
