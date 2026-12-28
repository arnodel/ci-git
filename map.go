package main

import (
	"errors"
	"log"
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

const mapFile = "map.json"

type mapPoint [2]float64 // latitude, longitude

type mapTree [3]float64 // latitude, longitude, height in metres

// MapData is what js/drawnmap.js draws. The kinds are listed there too.
type MapData struct {
	Wall      []mapPoint    `json:"wall"` // around the cemetery
	Divisions []MapDivision `json:"divisions"`
	Areas     []MapShape    `json:"areas"`  // building, park, grass
	Ways      []MapShape    `json:"ways"`   // major, street, avenue, path, lane, steps, hedge
	Names     []MapShape    `json:"names"`  // of ways, whose pieces are joined
	Places    []MapPlace    `json:"places"` // metro, gate, water, toilets

	Trees map[string][]mapTree `json:"trees"` // by kind: broadleaf, chestnut, plane, conifer
}

type MapDivision struct {
	Number string     `json:"number"`
	Centre mapPoint   `json:"centre"` // where to write the number
	Line   []mapPoint `json:"line"`
}

type MapShape struct {
	Kind string     `json:"kind"`
	Name string     `json:"name,omitempty"`
	Line []mapPoint `json:"line"`
}

type MapPlace struct {
	Kind string   `json:"kind"`
	Name string   `json:"name,omitempty"`
	At   mapPoint `json:"at"`
}

// The surroundings are limited to the streets, parks and metro stations.
const mapQuery = `
[out:json][timeout:90][bbox:48.8545,2.3835,48.8675,2.4040];
way["wikidata"="Q311"]["landuse"="cemetery"]->.wall;
.wall out tags geom;
.wall map_to_area->.inside;
(
  way(area.inside);
  way["highway"~"^(primary|secondary|tertiary|residential|unclassified|living_street|pedestrian)$"];
  way["leisure"~"^(park|garden)$"];
  node(area.inside)["natural"="tree"];
  node(area.inside)["amenity"~"^(toilets|drinking_water)$"];
  node(area.inside)["man_made"="water_tap"];
  node["barrier"="gate"]["name"];
  node["station"="subway"];
);
out tags geom;
`

func generateMap(force bool) error {
	log.Println("Querying OpenStreetMap for the map...")
	elements, err := queryOverpass(mapQuery)
	if err != nil {
		return err
	}
	data, err := buildMap(elements)
	if err != nil {
		return err
	}
	var existing MapData
	if err := loadExisting(mapFile, &existing); err != nil {
		return err
	}
	for _, count := range [][2]int{
		{len(data.Ways), len(existing.Ways)},
		{data.treeCount(), existing.treeCount()},
		{len(data.Divisions), len(existing.Divisions)},
	} {
		if err := checkSize(mapFile, count[0], count[1], force); err != nil {
			return err
		}
	}
	if err := saveCompactJSON(mapFile, data); err != nil {
		return err
	}
	log.Printf("Saved %d divisions, %d ways and %d trees to %s.", len(data.Divisions), len(data.Ways), data.treeCount(), mapFile)
	return nil
}

func buildMap(elements []overpassElement) (MapData, error) {
	data := MapData{Trees: make(map[string][]mapTree)}
	i := slices.IndexFunc(elements, func(el overpassElement) bool { return el.Tags["wikidata"] == "Q311" })
	if i < 0 {
		return data, errors.New("cemetery boundary not found")
	}
	data.Wall = pointsOf(elements[i])

	type key struct {
		elementType string
		id          int64
	}
	type name struct{ kind, name string }
	seen := map[key]bool{{elements[i].Type, elements[i].ID}: true}
	pieces := make(map[name][][]mapPoint)
	for _, el := range elements {
		if seen[key{el.Type, el.ID}] {
			continue
		}
		seen[key{el.Type, el.ID}] = true
		if el.Type == "node" {
			data.addNode(el)
			continue
		}
		line := pointsOf(el)
		if len(line) < 2 {
			continue
		}
		middle := mapPoint{(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2}
		isInside := contains(data.Wall, middle) || contains(data.Wall, line[len(line)/2])
		isClosed := line[0] == line[len(line)-1]

		if el.Tags["cemetery"] == "sector" {
			number := el.Tags["ref"]
			if number == "" {
				number = strings.TrimPrefix(el.Tags["name"], "Division ")
			}
			data.Divisions = append(data.Divisions, MapDivision{number, centreOf(line), line})
		} else if kind := areaKind(el.Tags, isInside); kind != "" && isClosed {
			data.Areas = append(data.Areas, MapShape{Kind: kind, Line: line})
		} else if el.Tags["amenity"] == "toilets" && isInside {
			data.Places = append(data.Places, MapPlace{Kind: "toilets", At: middle.rounded()})
		} else if kind := wayKind(el.Tags, isInside); kind != "" {
			data.Ways = append(data.Ways, MapShape{Kind: kind, Line: line})
			if el.Tags["name"] != "" {
				if kind == "steps" {
					kind = "path"
				}
				key := name{kind, el.Tags["name"]}
				pieces[key] = append(pieces[key], line)
			}
		}
	}

	keys := slices.SortedFunc(maps.Keys(pieces), func(a, b name) int {
		return strings.Compare(a.name+a.kind, b.name+b.kind)
	})
	for _, key := range keys {
		for _, line := range joinLines(pieces[key]) {
			data.Names = append(data.Names, MapShape{Kind: key.kind, Name: key.name, Line: line})
		}
	}
	return data, nil
}

func (data *MapData) addNode(el overpassElement) {
	at := mapPoint{el.Lat, el.Lon}
	isInside := contains(data.Wall, at)
	place := MapPlace{At: at.rounded()}
	switch {
	case el.Tags["natural"] == "tree":
		kind, position := treeKind(el.Tags), at.rounded()
		data.Trees[kind] = append(data.Trees[kind], mapTree{position[0], position[1], treeHeight(el.Tags)})
		return
	case el.Tags["station"] == "subway":
		place.Kind, place.Name = "metro", el.Tags["name"]
	case el.Tags["barrier"] == "gate" && strings.HasPrefix(strings.ToLower(el.Tags["name"]), "porte") && el.Tags["access"] != "no":
		place.Kind, place.Name = "gate", capitalize(el.Tags["name"])
	case isInside && el.Tags["amenity"] == "toilets":
		place.Kind = "toilets"
	case isInside && (el.Tags["amenity"] == "drinking_water" || el.Tags["man_made"] == "water_tap"):
		place.Kind = "water"
	default:
		return
	}
	data.Places = append(data.Places, place)
}

func (data *MapData) treeCount() int {
	count := 0
	for _, trees := range data.Trees {
		count += len(trees)
	}
	return count
}

func treeKind(tags map[string]string) string {
	genus, _, _ := strings.Cut(tags["species"], " ")
	if genus == "" {
		genus = tags["genus"]
	}
	switch {
	case genus == "Aesculus":
		return "chestnut"
	case genus == "Platanus":
		return "plane"
	case tags["leaf_type"] == "needleleaved":
		return "conifer"
	}
	return "broadleaf"
}

func treeHeight(tags map[string]string) float64 {
	const median = 10 // for the few trees without a height
	height, err := strconv.ParseFloat(strings.TrimSpace(strings.TrimSuffix(tags["height"], "m")), 64)
	if err != nil || height <= 0 {
		return median
	}
	return height
}

func areaKind(tags map[string]string, isInside bool) string {
	switch {
	case isInside && (tags["building"] != "" || tags["cemetery"] == "columbarium"):
		return "building"
	case tags["leisure"] == "park" || tags["leisure"] == "garden":
		return "park"
	case isInside && tags["landuse"] == "grass":
		return "grass"
	}
	return ""
}

func wayKind(tags map[string]string, isInside bool) string {
	highway, name := tags["highway"], tags["name"]
	switch {
	case isInside && tags["barrier"] == "hedge":
		return "hedge"
	case highway == "" || tags["area"] == "yes" || tags["indoor"] != "" || tags["tunnel"] == "yes" || tags["tunnel"] == "building_passage":
		return ""
	case isInside && highway == "steps":
		return "steps"
	case isInside && (strings.HasPrefix(name, "Avenue") || highway == "service" && !strings.HasPrefix(name, "Chemin")):
		return "avenue"
	case isInside && name != "":
		return "path"
	case isInside:
		return "lane"
	}
	switch highway {
	case "primary", "secondary", "tertiary":
		return "major"
	case "residential", "unclassified", "living_street", "pedestrian":
		return "street"
	}
	return ""
}

func capitalize(s string) string {
	first, size := utf8.DecodeRuneInString(s)
	return string(unicode.ToUpper(first)) + s[size:]
}

// --- Geometry ---

// rounded keeps 6 decimals: about 10 cm.
func (p mapPoint) rounded() mapPoint {
	return mapPoint{math.Round(p[0]*1e6) / 1e6, math.Round(p[1]*1e6) / 1e6}
}

func pointsOf(el overpassElement) []mapPoint {
	points := make([]mapPoint, len(el.Geom))
	for i, p := range el.Geom {
		points[i] = mapPoint{p.Lat, p.Lon}.rounded()
	}
	return points
}

func contains(ring []mapPoint, p mapPoint) bool {
	isInside := false
	for i := 1; i < len(ring); i++ {
		a, b := ring[i-1], ring[i]
		if (a[0] > p[0]) != (b[0] > p[0]) && p[1] < (b[1]-a[1])*(p[0]-a[0])/(b[0]-a[0])+a[1] {
			isInside = !isInside
		}
	}
	return isInside
}

// centreOf returns the point the furthest from the edges, among those of a grid.
func centreOf(ring []mapPoint) mapPoint {
	low, high := ring[0], ring[0]
	for _, p := range ring {
		for axis := range p {
			low[axis], high[axis] = min(low[axis], p[axis]), max(high[axis], p[axis])
		}
	}
	const steps = 24
	centre, best := ring[0], -1.0
	for i := 1; i < steps; i++ {
		for j := 1; j < steps; j++ {
			p := mapPoint{low[0] + (high[0]-low[0])*float64(i)/steps, low[1] + (high[1]-low[1])*float64(j)/steps}
			if !contains(ring, p) {
				continue
			}
			nearest := math.Inf(1)
			for k := 1; k < len(ring); k++ {
				nearest = min(nearest, distanceToSegment(p, ring[k-1], ring[k]))
			}
			if nearest > best {
				centre, best = p, nearest
			}
		}
	}
	return centre.rounded()
}

// distanceToSegment is in degrees of latitude.
func distanceToSegment(p, a, b mapPoint) float64 {
	shrink := math.Cos(p[0] * math.Pi / 180) // of the degrees of longitude
	px, py := (p[1]-a[1])*shrink, p[0]-a[0]
	dx, dy := (b[1]-a[1])*shrink, b[0]-a[0]
	t := 0.0
	if length := dx*dx + dy*dy; length > 0 {
		t = max(0, min(1, (px*dx+py*dy)/length))
	}
	return math.Hypot(px-t*dx, py-t*dy)
}

// joinLines joins the lines that share an end, whatever their direction.
func joinLines(lines [][]mapPoint) [][]mapPoint {
	lines = slices.Clone(lines)
	for i := 0; i < len(lines); i++ {
		for j := i + 1; j < len(lines); j++ {
			joined := join(lines[i], lines[j])
			if joined == nil {
				continue
			}
			lines[i] = joined
			lines = slices.Delete(lines, j, j+1)
			j = i // the longer line may now touch the ones already seen
		}
	}
	return lines
}

func join(a, b []mapPoint) []mapPoint {
	reversed := func(line []mapPoint) []mapPoint {
		line = slices.Clone(line)
		slices.Reverse(line)
		return line
	}
	switch {
	case a[len(a)-1] == b[0]:
		return slices.Concat(a, b[1:])
	case a[len(a)-1] == b[len(b)-1]:
		return slices.Concat(a, reversed(b)[1:])
	case a[0] == b[len(b)-1]:
		return slices.Concat(b, a[1:])
	case a[0] == b[0]:
		return slices.Concat(reversed(b), a[1:])
	}
	return nil
}
