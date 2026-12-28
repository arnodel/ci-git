package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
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

func TestParseBurials(t *testing.T) {
	places := parsePlaces(bindings(t, `[
		{"place": {"value": "http://www.wikidata.org/entity/Q311"}},
		{"place": {"value": "http://www.wikidata.org/entity/Q10"}, "coords": {"value": "Point(2.396 48.861)"}}
	]`))
	people := parseBurials(bindings(t, `[
		{"person": {"value": "http://www.wikidata.org/entity/Q1"}, "score": {"value": "12"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q311"}, "rank": {"value": "http://wikiba.se/ontology#NormalRank"}, "coords": {"value": "Point(2.395 48.861)"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q1"}, "score": {"value": "12"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q10"}, "rank": {"value": "http://wikiba.se/ontology#PreferredRank"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q2"}, "score": {"value": "13"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q311"}, "rank": {"value": "http://wikiba.se/ontology#NormalRank"}, "coords": {"value": "Point(2.395 48.861)"}, "end": {"value": "1888-01-01"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q3"}, "score": {"value": "14"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q311"}, "rank": {"value": "http://wikiba.se/ontology#NormalRank"}, "coords": {"value": "Point(2.395 48.861)"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q3"}, "score": {"value": "14"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q30"}, "rank": {"value": "http://wikiba.se/ontology#PreferredRank"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q4"}, "score": {"value": "15"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q311"}, "rank": {"value": "http://wikiba.se/ontology#DeprecatedRank"}}
	]`), places)
	if len(people) != 4 {
		t.Fatalf("got %d people, want 4", len(people))
	}
	if p := people[0]; !p.buried || p.moved || p.score != 12 || p.position == nil || p.tomb == nil || len(p.places) != 2 {
		t.Errorf("a preferred tomb in the cemetery should not hide the other record: %+v", p)
	}
	if people[1].buried {
		t.Error("a burial with an end date is over")
	}
	if !people[2].moved {
		t.Error("a preferred burial place elsewhere wins")
	}
	if people[3].buried {
		t.Error("deprecated records should be ignored")
	}
}

func TestParsePoint(t *testing.T) {
	if p := parsePoint("Point(2.395 48.861)"); p == nil || *p != (Position{48.861, 2.395}) {
		t.Errorf("got %v", p)
	}
	for _, s := range []string{"", "Point(5.4 43.3)", "Point(2.394166666 48.861111111)"} {
		if p := parsePoint(s); p != nil {
			t.Errorf("%q is not the position of a grave, got %v", s, p)
		}
	}
}

func TestLocateGraves(t *testing.T) {
	tombs := tombPositions([]overpassElement{
		{Type: "node", Lat: 1, Lon: 1, Tags: map[string]string{"buried:wikidata": "Q1; Q2"}},
		{Type: "way", Center: &overpassGeomPoint{Lat: 2, Lon: 2}, Tags: map[string]string{"wikidata": "Q30"}},
	})
	position := &Position{9, 9}
	graves, unlocated := locateGraves([]*person{
		{id: "Q1", buried: true, position: position},
		{id: "Q2", buried: true, moved: true},
		{id: "Q3", buried: true, places: []string{"Q311", "Q30"}},
		{id: "Q4", buried: true, position: position, tomb: &Position{8, 8}},
		{id: "Q5", buried: true},
		{id: "Q6", position: position},
		{id: "Q44481", buried: true, position: position},
		{id: "Q156268", buried: true},
	}, tombs)

	want := []Grave{
		{ID: "Q1", Lat: 1, Lng: 1},
		{ID: "Q3", Lat: 2, Lng: 2},
		{ID: "Q4", Lat: 9, Lng: 9},
		{ID: "Q156268", Lat: corrections["Q156268"].Position.Lat, Lng: corrections["Q156268"].Position.Lng},
	}
	if !slices.Equal(graves, want) || unlocated != 1 {
		t.Errorf("got %+v and %d unlocated, want %+v and 1", graves, unlocated, want)
	}
}

func TestColumbarium(t *testing.T) {
	people := parseBurials(bindings(t, `[
		{"person": {"value": "http://www.wikidata.org/entity/Q1"}, "score": {"value": "12"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q3006253"}, "rank": {"value": "http://wikiba.se/ontology#NormalRank"}, "number": {"value": "40 499"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q2"}, "score": {"value": "12"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q3006253"}, "rank": {"value": "http://wikiba.se/ontology#NormalRank"}, "coords": {"value": "Point(2.3954 48.8625)"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q3"}, "score": {"value": "12"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q3006253"}, "rank": {"value": "http://wikiba.se/ontology#NormalRank"}, "coords": {"value": "Point(2.39603 48.86231)"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q213581"}, "score": {"value": "12"}, "burialPlace": {"value": "http://www.wikidata.org/entity/Q311"}, "rank": {"value": "http://wikiba.se/ontology#NormalRank"}, "number": {"value": "99"}}
	]`), map[string]*Position{"Q311": nil, "Q3006253": nil})
	graves, unlocated := locateGraves(people, map[string]Position{"Q3006253": {1, 1}})
	want := []Grave{
		{ID: "Q1", Score: 12, Lat: columbarium.Lat, Lng: columbarium.Lng, Columbarium: true, Niche: "40499", Approximate: true},
		{ID: "Q2", Score: 12, Lat: 48.8625, Lng: 2.3954, Columbarium: true},
		{ID: "Q3", Score: 12, Lat: columbarium.Lat, Lng: columbarium.Lng, Columbarium: true, Approximate: true},
		{ID: "Q213581", Score: 12, Lat: columbarium.Lat, Lng: columbarium.Lng, Columbarium: true, Niche: "15994", Approximate: true},
	}
	if !slices.Equal(graves, want) || unlocated != 0 {
		t.Errorf("got %+v and %d unlocated, want %+v and 0", graves, unlocated, want)
	}
}

func TestAddDetails(t *testing.T) {
	details := bindings(t, `[
		{"person": {"value": "http://www.wikidata.org/entity/Q1"}, "nameFr": {"value": "Une"}, "gender": {"value": "http://www.wikidata.org/entity/Q6581072"}},
		{"person": {"value": "http://www.wikidata.org/entity/Q2"}, "nameMul": {"value": "Same"}}
	]`)
	graves := []Grave{{ID: "Q1"}, {ID: "Q2"}}
	if err := addDetails(graves, details); err != nil {
		t.Fatal(err)
	}
	if g := graves[0]; g.NameFr != "Une" || g.NameEn != "Une" || g.Gender != "F" {
		t.Errorf("unexpected first grave: %+v", g)
	}
	if g := graves[1]; g.NameFr != "Same" || g.NameEn != "Same" || g.Gender != "" {
		t.Errorf("unexpected second grave: %+v", g)
	}
	if err := addDetails([]Grave{{ID: "Q3"}}, details); err == nil {
		t.Error("a missing person should be an error")
	}
}

func TestCorrections(t *testing.T) {
	for id, c := range corrections {
		if !strings.HasPrefix(id, "Q") || c.Person == "" {
			t.Errorf("%s: an id and the name of the person are needed", id)
		}
		if c.Niche != "" && !c.Columbarium {
			t.Errorf("%s has a niche, but is not in the columbarium", id)
		}
		if p := c.Position; p != nil && parsePoint(fmt.Sprintf("Point(%g %g)", p.Lng, p.Lat)) == nil {
			t.Errorf("%s: %v is not the position of a grave", id, *p)
		}
	}
	parsed, err := parseCorrections([]byte(`{"Q1": {"born": "1810-03-01", "died": "1849"}}`))
	if err != nil || *parsed["Q1"].Born != (date{1810, 3, 1}) || *parsed["Q1"].Died != (date{year: 1849}) {
		t.Errorf("got %+v, %v", parsed, err)
	}
	for _, bad := range []string{`{"Q1": {"birth": "1810"}}`, `{"Q1": {"born": "March 1810"}}`, `{"Q1": {"born": "1810-03"}}`} {
		if _, err := parseCorrections([]byte(bad)); err == nil {
			t.Errorf("%s should be an error", bad)
		}
	}
}

func TestAddDates(t *testing.T) {
	claim := func(person, event, date, precision, rank string) string {
		return fmt.Sprintf(`{"person": {"value": "http://www.wikidata.org/entity/%s"}, "event": {"value": "%s"}, "date": {"value": "%sT00:00:00Z"}, "precision": {"value": "%s"}, "rank": {"value": "http://wikiba.se/ontology#%sRank"}}`,
			person, event, date, precision, rank)
	}
	dates := bindings(t, "["+strings.Join([]string{
		// The birthday comes after the day of death.
		claim("Q1", "birth", "1810-03-01", "11", "Normal"),
		claim("Q1", "death", "1849-02-17", "11", "Normal"),
		// The preferred date wins, and two days that give the same age are fine.
		claim("Q2", "birth", "1700-01-01", "11", "Normal"),
		claim("Q2", "birth", "1800-01-01", "11", "Preferred"),
		claim("Q2", "death", "1850-05-01", "11", "Normal"),
		claim("Q2", "death", "1850-01-01", "9", "Normal"),
		claim("Q2", "death", "1850-05-03", "11", "Normal"),
		claim("Q2", "death", "1860-05-03", "11", "Deprecated"),
		// Only the year is known, or the days leave a doubt about the age.
		claim("Q3", "birth", "1800-01-01", "9", "Normal"),
		claim("Q3", "death", "1850-05-01", "11", "Normal"),
		claim("Q4", "birth", "1800-05-02", "11", "Normal"),
		claim("Q4", "death", "1850-05-01", "11", "Normal"),
		claim("Q4", "death", "1850-05-03", "11", "Normal"),
		// Different years, and a century.
		claim("Q5", "birth", "1800-05-02", "11", "Normal"),
		claim("Q5", "birth", "1801-05-02", "11", "Normal"),
		claim("Q5", "death", "1900-01-01", "7", "Normal"),
	}, ",")+"]")
	graves := []Grave{{ID: "Q1"}, {ID: "Q2"}, {ID: "Q3"}, {ID: "Q4"}, {ID: "Q5"}}
	addDates(graves, dates)
	want := []Grave{
		{ID: "Q1", Born: 1810, Died: 1849, Age: 38},
		{ID: "Q2", Born: 1800, Died: 1850, Age: 50},
		{ID: "Q3", Born: 1800, Died: 1850},
		{ID: "Q4", Born: 1800, Died: 1850},
		{ID: "Q5"},
	}
	if !slices.Equal(graves, want) {
		t.Errorf("got %+v, want %+v", graves, want)
	}
}

func TestMergeGraves(t *testing.T) {
	existing := []Grave{{ID: "Q44481", Score: 50}, {ID: "Q1", Score: 10, OccupationFr: "a, b", OccupationEn: "a"}, {ID: "Q2", Score: 30}}
	found := []Grave{{ID: "Q1", Score: 20, OccupationFr: "b, a", OccupationEn: "a, c"}, {ID: "Q3", Score: 40}}
	want := []Grave{{ID: "Q3", Score: 40}, {ID: "Q2", Score: 30}, {ID: "Q1", Score: 20, OccupationFr: "a, b", OccupationEn: "a, c"}}
	if merged := mergeGraves(existing, found, nil); !slices.Equal(merged, want) {
		t.Errorf("got %+v, want %+v", merged, want)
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

func TestBuildMap(t *testing.T) {
	way := func(id int64, tags map[string]string, points ...overpassGeomPoint) overpassElement {
		return overpassElement{Type: "way", ID: id, Tags: tags, Geom: points}
	}
	square := func(size float64) []overpassGeomPoint {
		return []overpassGeomPoint{{0, 0}, {0, size}, {size, size}, {size, 0}, {0, 0}}
	}
	wall := way(1, map[string]string{"wikidata": "Q311"}, square(1)...)
	data, err := buildMap([]overpassElement{
		wall,
		wall,
		way(2, map[string]string{"cemetery": "sector", "ref": "7"}, square(0.5)...),
		way(3, map[string]string{"highway": "service", "name": "Chemin A"}, overpassGeomPoint{0.1, 0.1}, overpassGeomPoint{0.2, 0.1}),
		way(4, map[string]string{"highway": "steps", "name": "Chemin A"}, overpassGeomPoint{0.3, 0.1}, overpassGeomPoint{0.2, 0.1}),
		way(5, map[string]string{"highway": "footway"}, overpassGeomPoint{0.3, 0.3}, overpassGeomPoint{0.4, 0.3}),
		way(6, map[string]string{"highway": "footway"}, overpassGeomPoint{3, 3}, overpassGeomPoint{4, 3}),
		way(7, map[string]string{"highway": "primary"}, overpassGeomPoint{3, 3}, overpassGeomPoint{4, 3}),
		way(8, map[string]string{"building": "yes"}, square(0.2)...),
		{Type: "node", ID: 1, Lat: 0.5, Lon: 0.5, Tags: map[string]string{"natural": "tree"}},
		{Type: "node", ID: 2, Lat: 1, Lon: 0.5, Tags: map[string]string{"barrier": "gate", "name": "porte B"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	var kinds []string
	for _, way := range data.Ways {
		kinds = append(kinds, way.Kind)
	}
	if want := []string{"path", "steps", "lane", "major"}; !slices.Equal(kinds, want) {
		t.Errorf("got ways %v, want %v", kinds, want)
	}
	if len(data.Names) != 1 || len(data.Names[0].Line) != 3 {
		t.Errorf("the pieces of a path should be joined, got %+v", data.Names)
	}
	if len(data.Divisions) != 1 || data.Divisions[0].Number != "7" || data.Divisions[0].Centre != (mapPoint{0.25, 0.25}) {
		t.Errorf("got divisions %+v", data.Divisions)
	}
	if len(data.Areas) != 1 || data.treeCount() != 1 || len(data.Places) != 1 || data.Places[0].Name != "Porte B" {
		t.Errorf("got %+v, %+v and %+v", data.Areas, data.Trees, data.Places)
	}
	if _, err := buildMap(nil); err == nil {
		t.Error("a missing boundary should be an error")
	}
}

func TestTrees(t *testing.T) {
	for _, test := range []struct {
		tags   map[string]string
		kind   string
		height float64
	}{
		{map[string]string{"species": "Aesculus hippocastanum", "leaf_type": "broadleaved", "height": "14.5"}, "chestnut", 14.5},
		{map[string]string{"genus": "Platanus", "height": "20 m"}, "plane", 20},
		{map[string]string{"species": "Taxus baccata", "leaf_type": "needleleaved"}, "conifer", 10},
		{map[string]string{"height": "tall"}, "broadleaf", 10},
	} {
		if kind, height := treeKind(test.tags), treeHeight(test.tags); kind != test.kind || height != test.height {
			t.Errorf("%v: got %s, %g m", test.tags, kind, height)
		}
	}
}

func TestJoinLines(t *testing.T) {
	a, b, c, d := mapPoint{0, 0}, mapPoint{0, 1}, mapPoint{0, 2}, mapPoint{0, 3}
	got := joinLines([][]mapPoint{{c, d}, {a, b}, {c, b}, {{5, 5}, {6, 6}}})
	if len(got) != 2 || len(got[0]) != 4 {
		t.Errorf("got %v", got)
	}
}

func TestBiosByTitle(t *testing.T) {
	var response wikipediaResponse
	response.Query.Normalized = []wikipediaRename{{"a_b", "A b"}}
	response.Query.Redirects = []wikipediaRename{{"A b", "C"}}
	page := wikipediaPage{Title: "C", Extract: "\nFirst paragraph.\nSecond."}
	page.Thumbnail.Source = "https://example.org/a%3Fb.jpg?utm_source=x"
	response.Query.Pages = []wikipediaPage{page, {Title: "Missing"}}

	got := response.biosByTitle([]string{"a_b", "Missing"})
	if want := (Bio{"First paragraph.", "https://example.org/a%3Fb.jpg"}); len(got) != 1 || got["a_b"] != want {
		t.Errorf("got %+v", got)
	}
}

func TestSummaryOf(t *testing.T) {
	for extract, want := range map[string]string{
		"First.\u200b\nSecond.":          "First.",
		"\n\nIt was a\nlong one.\nNext.": "It was a long one.",
		"No full stop":                   "No full stop",
		"":                               "",
	} {
		if got := summaryOf(extract); got != want {
			t.Errorf("%q: got %q, want %q", extract, got, want)
		}
	}
}

func TestRemoveParentheses(t *testing.T) {
	for text, want := range map[string]string{
		"A (born B; 1 March 1810 – 1849) was":           "A was",
		"né à Melbourne (Floride) et mort":              "né à Melbourne (Floride) et mort",
		"né à Wola (duché de Varsovie), est":            "né à Wola, est",
		"B ( BAL-zak; French: [d(ə) balzak]) wrote":     "B wrote",
		"Gilbert Bécaud (), est un chanteur":            "Gilbert Bécaud, est un chanteur",
		"an unclosed ( parenthesis":                     "an unclosed ( parenthesis",
		"a closed one) before (another\u00a0one) after": "a closed one) before after",
	} {
		if got := removeParentheses(text); got != want {
			t.Errorf("%q: got %q, want %q", text, got, want)
		}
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
