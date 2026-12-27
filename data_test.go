package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func bindings(t *testing.T, data string) []wikidataBinding {
	t.Helper()
	var result []wikidataBinding
	if err := json.Unmarshal([]byte(data), &result); err != nil {
		t.Fatal(err)
	}
	return result
}

func TestParseGraves(t *testing.T) {
	graves := parseGraves(bindings(t, `[
		{"person": {"value": "http://www.wikidata.org/entity/Q1"}, "nameFr": {"value": "Une"}, "lat": {"value": "48.861"}, "lng": {"value": "2.395"}, "score": {"value": "12"}, "gender": {"value": "http://www.wikidata.org/entity/Q6581072"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q1"}, "nameFr": {"value": "Duplicate"}, "lat": {"value": "48.862"}, "lng": {"value": "2.395"}, "score": {"value": "12"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q2"}, "nameFr": {"value": "Elsewhere"}, "lat": {"value": "43.3"}, "lng": {"value": "5.4"}, "score": {"value": "12"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q3"}, "nameFr": {"value": "Nowhere"}, "score": {"value": "12"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q4"}, "nameFr": {"value": "Unknown"}, "lat": {"value": "48.861"}, "lng": {"value": "2.395"}, "score": {"value": "11"}}
	]`))

	if len(graves) != 2 {
		t.Fatalf("got %d graves, want 2: %+v", len(graves), graves)
	}
	if g := graves[0]; g.ID != "Q1" || g.NameFr != "Une" || g.NameEn != "Q1" || g.Gender != "F" || g.Score != 12 {
		t.Errorf("unexpected first grave: %+v", g)
	}
	if g := graves[1]; g.ID != "Q4" || g.Gender != "" {
		t.Errorf("an unknown gender should stay empty: %+v", g)
	}
}

func TestBuildNetwork(t *testing.T) {
	network := buildNetwork([]overpassElement{
		{Type: "way", Nodes: []int64{1, 2, 3}},
		{Type: "way", Nodes: []int64{2, 1}}, // same edge, other direction
		{Type: "way", Nodes: []int64{3, 4}, Tags: map[string]string{"access": "private"}},
		{Type: "way", Nodes: []int64{3, 99}}, // unknown node
		{Type: "node", ID: 1, Lat: 48.860, Lon: 2.39},
		{Type: "node", ID: 2, Lat: 48.861, Lon: 2.39},
		{Type: "node", ID: 3, Lat: 48.862, Lon: 2.39},
		{Type: "node", ID: 4, Lat: 48.863, Lon: 2.39},
	})
	if len(network.Nodes) != 3 || len(network.Edges) != 2 {
		t.Fatalf("got %d nodes and %d edges, want 3 and 2", len(network.Nodes), len(network.Edges))
	}
	if d := network.Edges[0].Dist; d < 111 || d > 112 {
		t.Errorf("got a distance of %f m, want about 111", d)
	}
}

func TestCheckSize(t *testing.T) {
	for _, c := range []struct {
		count, existing int
		force, ok       bool
	}{
		{0, 0, false, false},
		{0, 100, true, false},
		{100, 0, false, true},
		{95, 100, false, true},
		{50, 100, false, false},
		{50, 100, true, true},
	} {
		if err := checkSize("f.json", c.count, c.existing, c.force); (err == nil) != c.ok {
			t.Errorf("checkSize(%d, %d, force=%t) = %v", c.count, c.existing, c.force, err)
		}
	}
}

func TestSaveAndLoad(t *testing.T) {
	path := filepath.Join(t.TempDir(), "graves.json")
	var graves []Grave
	if err := loadExisting(path, &graves); err != nil || graves != nil {
		t.Fatalf("a missing file should load as empty, got %v, %v", graves, err)
	}
	if err := saveJSON(path, []Grave{{ID: "Q1"}}); err != nil {
		t.Fatal(err)
	}
	if err := loadExisting(path, &graves); err != nil || len(graves) != 1 || graves[0].ID != "Q1" {
		t.Fatalf("got %v, %v", graves, err)
	}
	if _, err := os.Stat(path + ".tmp"); !os.IsNotExist(err) {
		t.Error("the temporary file was left behind")
	}
}
