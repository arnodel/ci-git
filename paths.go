package main

import (
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/url"
	"strings"
)

const networkFile = "network.json"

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
	Type   string              `json:"type"`
	ID     int64               `json:"id"`
	Lat    float64             `json:"lat"`
	Lon    float64             `json:"lon"`
	Center *overpassGeomPoint  `json:"center"` // of ways and relations, on request
	Nodes  []int64             `json:"nodes"`
	Tags   map[string]string   `json:"tags"`
	Geom   []overpassGeomPoint `json:"geometry"`
}

type overpassResponse struct {
	Elements []overpassElement `json:"elements"`
	// Set when the query failed part-way, even though the HTTP status is 200.
	Remark string `json:"remark"`
}

// Same Wikidata entity (Q311) as in graves.go.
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

func queryOverpass(query string) ([]overpassElement, error) {
	form := url.Values{"data": {query}}
	req, err := http.NewRequest(http.MethodPost, "https://overpass-api.de/api/interpreter", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	var resp overpassResponse
	if err := fetchJSON(req, &resp); err != nil {
		return nil, err
	}
	if resp.Remark != "" {
		return nil, fmt.Errorf("incomplete response from Overpass: %s", resp.Remark)
	}
	return resp.Elements, nil
}

func generatePaths(force bool) error {
	log.Println("Querying OpenStreetMap for the cemetery boundary...")
	boundary, err := queryOverpass(boundaryQuery)
	if err != nil {
		return err
	}
	if len(boundary) == 0 {
		return errors.New("cemetery boundary not found")
	}
	var points []string
	for _, p := range boundary[0].Geom {
		points = append(points, fmt.Sprintf("%g %g", p.Lat, p.Lon))
	}

	log.Println("Querying OpenStreetMap for the paths...")
	elements, err := queryOverpass(fmt.Sprintf(pathsQueryTmpl, strings.Join(points, " ")))
	if err != nil {
		return err
	}
	network := buildNetwork(elements)

	var existing Network
	if err := loadExisting(networkFile, &existing); err != nil {
		return err
	}
	if err := checkSize(networkFile, len(network.Edges), len(existing.Edges), force); err != nil {
		return err
	}
	if err := saveJSON(networkFile, network); err != nil {
		return err
	}
	log.Printf("Saved %d nodes and %d edges to %s.", len(network.Nodes), len(network.Edges), networkFile)
	return nil
}

// buildNetwork links the consecutive nodes of every publicly accessible way.
func buildNetwork(elements []overpassElement) Network {
	nodes := make(map[int64]NetworkNode)
	for _, el := range elements {
		if el.Type == "node" {
			nodes[el.ID] = NetworkNode{ID: el.ID, Lat: el.Lat, Lng: el.Lon}
		}
	}

	var network Network
	seenNodes := make(map[int64]bool)
	seenEdges := make(map[[2]int64]bool)
	addNode := func(node NetworkNode) {
		if !seenNodes[node.ID] {
			seenNodes[node.ID] = true
			network.Nodes = append(network.Nodes, node)
		}
	}

	for _, el := range elements {
		if el.Type != "way" || el.Tags["access"] == "private" || el.Tags["access"] == "no" {
			continue
		}
		for i := 1; i < len(el.Nodes); i++ {
			a, okA := nodes[el.Nodes[i-1]]
			b, okB := nodes[el.Nodes[i]]
			key := [2]int64{min(a.ID, b.ID), max(a.ID, b.ID)}
			if !okA || !okB || seenEdges[key] {
				continue
			}
			seenEdges[key] = true
			addNode(a)
			addNode(b)
			network.Edges = append(network.Edges, NetworkEdge{From: a.ID, To: b.ID, Dist: haversine(a.Lat, a.Lng, b.Lat, b.Lng)})
		}
	}
	return network
}
