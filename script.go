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
}

// Add any stubborn missing data here
var overrides = map[string]map[string]string{
	"Q191305": {"nameFr": "Gérard de Nerval", "nameEn": "Gérard de Nerval"},
}

func appendOccupation(current, newOcc string) string {
	if newOcc == "" || strings.Contains(current, newOcc) {
		return current
	}
	if current == "" {
		return newOcc
	}
	return current + ", " + newOcc
}

func main() {
	query := `
	SELECT DISTINCT ?person ?nameFr ?nameEn ?occFr ?occEn ?lat ?lng ?score WHERE {
	  ?person wdt:P31 wd:Q5; wdt:P119 wd:Q311; wikibase:sitelinks ?score.
	  FILTER(?score > 10)
	  { ?person p:P119 ?statement. ?statement ps:P119 wd:Q311; pq:P625 ?coords. }
	  UNION
	  { ?person wdt:P119 ?grave. FILTER(?grave != wd:Q311). ?grave wdt:P625 ?coords. }
	  BIND(geof:latitude(?coords) AS ?lat)
	  BIND(geof:longitude(?coords) AS ?lng)
	  OPTIONAL { ?person rdfs:label ?nameFr. FILTER(LANG(?nameFr) = "fr") }
	  OPTIONAL { ?person rdfs:label ?nameEn. FILTER(LANG(?nameEn) = "en") }
	  OPTIONAL { ?person wdt:P106 ?occ. ?occ rdfs:label ?occFr. FILTER(LANG(?occFr) = "fr") }
	  OPTIONAL { ?person wdt:P106 ?occ. ?occ rdfs:label ?occEn. FILTER(LANG(?occEn) = "en") }
	} ORDER BY DESC(?score)`

	wikidataURL := "https://query.wikidata.org/sparql?query=" + url.QueryEscape(query)
	req, _ := http.NewRequest("GET", wikidataURL, nil)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "PereLachaiseBot/1.0")

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		log.Fatalf("Request failed: %v", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	var result map[string]interface{}
	json.Unmarshal(body, &result)

	resultsMap, ok := result["results"].(map[string]interface{})
	if !ok {
		log.Fatal("No results found in API response")
	}
	bindings := resultsMap["bindings"].([]interface{})

	var finalGraves []Grave
	indexMap := make(map[string]int)

	for _, b := range bindings {
		item := b.(map[string]interface{})

		getVal := func(key string) string {
			if v, ok := item[key]; ok {
				return v.(map[string]interface{})["value"].(string)
			}
			return ""
		}

		id := strings.TrimPrefix(getVal("person"), "http://www.wikidata.org/entity/")

		fields := map[string]string{
			"nameFr": getVal("nameFr"),
			"nameEn": getVal("nameEn"),
			"occFr":  getVal("occFr"),
			"occEn":  getVal("occEn"),
		}

		// Process fields with smart logging
		for key, val := range fields {
			if val == "" || strings.HasPrefix(val, "http") {
				if overrideVal, found := overrides[id][key]; found {
					log.Printf("[OVERRIDE] Applied %s for %s", key, id)
					fields[key] = overrideVal
				} else {
					log.Printf("[MISSING DATA] %s is empty for %s", key, id)
					if key == "nameFr" || key == "nameEn" {
						fields[key] = id
					}
				}
			} else if _, found := overrides[id][key]; found {
				log.Printf("[UNNECESSARY OVERRIDE] %s is already present for %s", key, id)
			}
		}

		if idx, exists := indexMap[id]; exists {
			finalGraves[idx].OccupationFr = appendOccupation(finalGraves[idx].OccupationFr, fields["occFr"])
			finalGraves[idx].OccupationEn = appendOccupation(finalGraves[idx].OccupationEn, fields["occEn"])
			continue
		}

		score, _ := strconv.Atoi(getVal("score"))
		lat, _ := strconv.ParseFloat(getVal("lat"), 64)
		lng, _ := strconv.ParseFloat(getVal("lng"), 64)

		indexMap[id] = len(finalGraves)
		finalGraves = append(finalGraves, Grave{id, fields["nameFr"], fields["nameEn"], fields["occFr"], fields["occEn"], score, lat, lng})
	}

	f, _ := json.MarshalIndent(finalGraves, "", "  ")
	os.WriteFile("graves.json", f, 0644)
	log.Println("Done. Check terminal for missing data/override logs.")
}
