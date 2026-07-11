package main

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
)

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
	Gender       string  `json:"gender"` // <-- NOUVEAU CHAMP
}

type WikidataResponse struct {
	Results struct {
		Bindings []map[string]struct {
			Value string `json:"value"`
		} `json:"bindings"`
	} `json:"results"`
}

var overrides = map[string]map[string]string{
	"Q191305": {"nameFr": "Gérard de Nerval", "nameEn": "Gérard de Nerval", "wikiFr": "Gérard de Nerval"},
}

const sparqlQuery = `
SELECT ?person ?nameFr ?nameEn 
       (GROUP_CONCAT(DISTINCT ?occFr_; separator=", ") AS ?occFr) 
       (GROUP_CONCAT(DISTINCT ?occEn_; separator=", ") AS ?occEn) 
       (SAMPLE(?genderLabel_) AS ?genderLabel) # <-- NOUVELLE EXTRACTION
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

  # <-- RECHERCHE DU GENRE (P21)
  OPTIONAL {
    ?person wdt:P21 ?genderEntity .
    ?genderEntity rdfs:label ?genderLabel_ . FILTER(LANG(?genderLabel_) = "fr")
  }
  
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

func main() {
	log.Println("Requête en cours sur l'endpoint SPARQL de Wikidata...")

	endpointURL := "https://query.wikidata.org/sparql?query=" + url.QueryEscape(sparqlQuery)
	req, _ := http.NewRequest("GET", endpointURL, nil)
	req.Header.Set("Accept", "application/sparql-results+json")
	req.Header.Set("User-Agent", "PereLachaiseBot/2.0")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		log.Fatalf("Request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		log.Fatalf("Wikidata returned %d: %s", resp.StatusCode, string(body))
	}

	var wikiResp WikidataResponse
	if err := json.NewDecoder(resp.Body).Decode(&wikiResp); err != nil {
		log.Fatalf("JSON decode error: %v", err)
	}

	var finalGraves []Grave

	// Track seen IDs to prevent duplicates (like the 3 Chopins)
	seenIDs := make(map[string]bool)

	for _, b := range wikiResp.Results.Bindings {
		getVal := func(key string) string {
			if val, ok := b[key]; ok {
				return val.Value
			}
			return ""
		}

		rawID := getVal("person")
		id := strings.TrimPrefix(rawID, "http://www.wikidata.org/entity/")

		lat, _ := strconv.ParseFloat(getVal("lat"), 64)
		lng, _ := strconv.ParseFloat(getVal("lng"), 64)

		// 1. Spatial Filter: Père Lachaise Bounding Box
		if lat < 48.85 || lat > 48.87 || lng < 2.38 || lng > 2.40 {
			continue
		}

		// 2. Deduplication Filter
		if _, exists := seenIDs[id]; exists {
			continue
		}

		score, _ := strconv.Atoi(getVal("score"))

		// <-- PARSAGE DU GENRE
		rawGender := getVal("genderLabel")
		gender := "M" // Par défaut
		if rawGender == "féminin" {
			gender = "F"
		}

		grave := Grave{
			ID:           id,
			NameFr:       getVal("nameFr"),
			NameEn:       getVal("nameEn"),
			OccupationFr: getVal("occFr"),
			OccupationEn: getVal("occEn"),
			Lat:          lat,
			Lng:          lng,
			Score:        score,
			WikiFr:       getVal("wikiFr"),
			WikiEn:       getVal("wikiEn"),
			Gender:       gender, // Assignation
		}

		if overrideData, exists := overrides[id]; exists {
			if val, ok := overrideData["nameFr"]; ok {
				grave.NameFr = val
			}
			if val, ok := overrideData["nameEn"]; ok {
				grave.NameEn = val
			}
			if val, ok := overrideData["wikiFr"]; ok {
				grave.WikiFr = val
			}
			if val, ok := overrideData["wikiEn"]; ok {
				grave.WikiEn = val
			}
		}

		if grave.NameFr == "" || strings.HasPrefix(grave.NameFr, "http") {
			grave.NameFr = id
		}
		if grave.NameEn == "" || strings.HasPrefix(grave.NameEn, "http") {
			grave.NameEn = id
		}

		seenIDs[id] = true
		finalGraves = append(finalGraves, grave)
	}

	f, _ := json.MarshalIndent(finalGraves, "", "  ")
	os.WriteFile("graves.json", f, 0644)
	log.Printf("Done. %d unique graves strictly within Père Lachaise saved.", len(finalGraves))
}
