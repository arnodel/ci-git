package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"strings"
)

type NetworkNode struct {
	ID  int64   `json:"id"`
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

type NetworkEdge struct {
	From int64   `json:"from"`
	To   int64   `json:"to"`
	Dist float64 `json:"dist"` // meters
}

type Network struct {
	Nodes []NetworkNode `json:"nodes"`
	Edges []NetworkEdge `json:"edges"`
}

type overpassGeomPoint struct {
	Lat float64 `json:"lat"`
	Lon float64 `json:"lon"`
}

type overpassElement struct {
	Type  string              `json:"type"`
	ID    int64               `json:"id"`
	Lat   float64             `json:"lat"`
	Lon   float64             `json:"lon"`
	Nodes []int64             `json:"nodes"`
	Tags  map[string]string   `json:"tags"`
	Geom  []overpassGeomPoint `json:"geometry"`
}

type overpassResponse struct {
	Elements []overpassElement `json:"elements"`
}

// Same Wikidata entity (Q311) used in graves.go to filter graves by burial place.
const boundaryQuery = `
[out:json][timeout:60];
way["wikidata"="Q311"]["landuse"="cemetery"];
out geom;
`

const pathsQueryTmpl = `
[out:json][timeout:90];
way["highway"~"^(footway|path|pedestrian|steps|service)$"](poly:"%s");
(._;>;);
out body;
`

func haversine(lat1, lng1, lat2, lng2 float64) float64 {
	const earthRadius = 6371000
	toRad := func(deg float64) float64 { return deg * math.Pi / 180 }
	dLat := toRad(lat2 - lat1)
	dLng := toRad(lng2 - lng1)
	a := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(toRad(lat1))*math.Cos(toRad(lat2))*math.Sin(dLng/2)*math.Sin(dLng/2)
	return earthRadius * 2 * math.Atan2(math.Sqrt(a), math.Sqrt(1-a))
}

func runOverpassQuery(query string) overpassResponse {
	form := url.Values{"data": {query}}
	req, _ := http.NewRequest("POST", "https://overpass-api.de/api/interpreter", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", "PereLachaiseBot/2.0")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		log.Fatalf("Request failed: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		log.Fatalf("Overpass returned %d: %s", resp.StatusCode, string(body))
	}

	var result overpassResponse
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		log.Fatalf("JSON decode error: %v", err)
	}
	return result
}

func generatePaths() {
	log.Println("Récupération du mur d'enceinte du cimetière...")
	boundaryResp := runOverpassQuery(boundaryQuery)
	if len(boundaryResp.Elements) == 0 {
		log.Fatal("Boundary way not found")
	}
	geom := boundaryResp.Elements[0].Geom
	polyPoints := make([]string, len(geom))
	for i, p := range geom {
		polyPoints[i] = fmt.Sprintf("%g %g", p.Lat, p.Lon)
	}
	poly := strings.Join(polyPoints, " ")

	log.Println("Requête en cours sur l'API Overpass pour les chemins...")
	overpassResp := runOverpassQuery(fmt.Sprintf(pathsQueryTmpl, poly))

	nodeCoords := make(map[int64][2]float64)
	var ways []overpassElement

	for _, el := range overpassResp.Elements {
		switch el.Type {
		case "node":
			nodeCoords[el.ID] = [2]float64{el.Lat, el.Lon}
		case "way":
			if access := el.Tags["access"]; access == "private" || access == "no" {
				continue
			}
			ways = append(ways, el)
		}
	}

	var network Network
	seenNodes := make(map[int64]bool)
	seenEdges := make(map[[2]int64]bool)

	for _, way := range ways {
		for i := 0; i < len(way.Nodes)-1; i++ {
			a, b := way.Nodes[i], way.Nodes[i+1]
			coordA, okA := nodeCoords[a]
			coordB, okB := nodeCoords[b]
			if !okA || !okB {
				continue
			}

			key := [2]int64{a, b}
			if a > b {
				key = [2]int64{b, a}
			}
			if seenEdges[key] {
				continue
			}
			seenEdges[key] = true

			if !seenNodes[a] {
				network.Nodes = append(network.Nodes, NetworkNode{ID: a, Lat: coordA[0], Lng: coordA[1]})
				seenNodes[a] = true
			}
			if !seenNodes[b] {
				network.Nodes = append(network.Nodes, NetworkNode{ID: b, Lat: coordB[0], Lng: coordB[1]})
				seenNodes[b] = true
			}

			network.Edges = append(network.Edges, NetworkEdge{From: a, To: b, Dist: haversine(coordA[0], coordA[1], coordB[0], coordB[1])})
		}
	}

	f, _ := json.MarshalIndent(network, "", "  ")
	os.WriteFile("network.json", f, 0644)
	log.Printf("Done. %d nodes, %d edges saved to network.json (from %d ways).", len(network.Nodes), len(network.Edges), len(ways))
}
