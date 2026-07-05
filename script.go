package main

import (
	"encoding/json"
	"fmt"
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

type RawResult struct {
	ID         string
	Name       string
	Occupation string
	Score      int
	Lat        float64
	Lng        float64
}

// Helper to add occupations without creating duplicates like "poète, poète"
func appendOccupation(current string, newOcc string) string {
	if newOcc == "" {
		return current
	}
	if current == "" {
		return newOcc
	}

	// Check if this specific occupation is already in the string
	parts := strings.Split(current, ", ")
	for _, p := range parts {
		if p == newOcc {
			return current
		}
	}
	return current + ", " + newOcc
}

func fetchGraves(langPrefs string) ([]RawResult, error) {
	query := fmt.Sprintf(`
	SELECT ?person ?personLabel ?occupationLabel ?lat ?lng ?score WHERE {
	  ?person wdt:P31 wd:Q5; wdt:P119 wd:Q311; wikibase:sitelinks ?score.
	  FILTER(?score > 10)
	  
	  {
	    ?person p:P119 ?statement.
	    ?statement ps:P119 wd:Q311; pq:P625 ?coords.
	  } UNION {
	    ?person wdt:P119 ?grave.
	    FILTER(?grave != wd:Q311) 
	    ?grave wdt:P625 ?coords.
	  }
	  
	  BIND(geof:latitude(?coords) AS ?lat)
	  BIND(geof:longitude(?coords) AS ?lng)
	  
	  OPTIONAL { ?person wdt:P106 ?occupation. }
	  
	  SERVICE wikibase:label { bd:serviceParam wikibase:language "%s". }
	} ORDER BY DESC(?score)
	`, langPrefs)

	wikidataURL := "https://query.wikidata.org/sparql?query=" + url.QueryEscape(query)

	req, _ := http.NewRequest("GET", wikidataURL, nil)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", "PereLachaiseItineraryBot/1.0 (Contact: your@email.com)")

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	var result map[string]interface{}
	json.Unmarshal(body, &result)

	bindings := result["results"].(map[string]interface{})["bindings"].([]interface{})

	var results []RawResult
	// Maps a person's ID to their index in the 'results' slice so we can update them
	indexMap := make(map[string]int)

	for _, b := range bindings {
		item := b.(map[string]interface{})

		personURI := item["person"].(map[string]interface{})["value"].(string)
		id := personURI[strings.LastIndex(personURI, "/")+1:]

		occ := ""
		if val, ok := item["occupationLabel"]; ok {
			occ = val.(map[string]interface{})["value"].(string)
		}

		// If we've already seen this person, just append the new occupation!
		if idx, exists := indexMap[id]; exists {
			results[idx].Occupation = appendOccupation(results[idx].Occupation, occ)
			continue
		}

		// First time seeing this person, parse all the geo/score data
		scoreStr := item["score"].(map[string]interface{})["value"].(string)
		score, _ := strconv.Atoi(scoreStr)

		latStr := item["lat"].(map[string]interface{})["value"].(string)
		lat, _ := strconv.ParseFloat(latStr, 64)

		lngStr := item["lng"].(map[string]interface{})["value"].(string)
		lng, _ := strconv.ParseFloat(lngStr, 64)

		indexMap[id] = len(results)
		results = append(results, RawResult{
			ID:         id,
			Name:       item["personLabel"].(map[string]interface{})["value"].(string),
			Occupation: occ,
			Score:      score,
			Lat:        lat,
			Lng:        lng,
		})
	}
	return results, nil
}

func main() {
	log.Println("Fetching French dataset...")
	frData, _ := fetchGraves("fr,en")

	log.Println("Fetching English dataset...")
	enData, _ := fetchGraves("en,fr")

	log.Println("Merging datasets...")

	enMap := make(map[string]RawResult)
	for _, g := range enData {
		enMap[g.ID] = g
	}

	var finalGraves []Grave

	for _, fr := range frData {
		enName := fr.Name
		enOcc := fr.Occupation

		if en, ok := enMap[fr.ID]; ok {
			enName = en.Name
			enOcc = en.Occupation
		}

		finalGraves = append(finalGraves, Grave{
			ID:           fr.ID,
			NameFr:       fr.Name,
			NameEn:       enName,
			OccupationFr: fr.Occupation,
			OccupationEn: enOcc,
			Score:        fr.Score,
			Lat:          fr.Lat,
			Lng:          fr.Lng,
		})
	}

	log.Println("Saving bilingual graves.json...")
	finalJSON, _ := json.MarshalIndent(finalGraves, "", "  ")
	os.WriteFile("graves.json", finalJSON, 0644)
	log.Println("Done! Multi-occupation data extraction complete.")
}
