package main

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
)

// Correction is what to use for someone instead of what the sources say. Fixing Wikidata or
// OpenStreetMap is better when possible.
type Correction struct {
	Person string `json:"person"` // only there to help the reader
	Note   string `json:"note"`   // where the correction comes from

	// Why they should not be on the map: their remains were moved, for example.
	Excluded string `json:"excluded"`

	NameFr      string    `json:"name_fr"`
	NameEn      string    `json:"name_en"`
	Position    *Position `json:"position"`
	Columbarium bool      `json:"columbarium"`
	Niche       string    `json:"niche"`

	// Either a day (1810-03-01), or a year when the day is disputed: no age is shown then.
	Born      *date `json:"born"`
	BornCirca bool  `json:"born_circa"`
	Died      *date `json:"died"`
}

//go:embed corrections.json
var correctionsFile []byte

// By Wikidata id.
var corrections = mustParseCorrections(correctionsFile)

func mustParseCorrections(data []byte) map[string]Correction {
	parsed, err := parseCorrections(data)
	if err != nil {
		panic(fmt.Sprintf("corrections.json: %v", err))
	}
	return parsed
}

func parseCorrections(data []byte) (map[string]Correction, error) {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields() // most likely a typo
	var parsed map[string]Correction
	if err := decoder.Decode(&parsed); err != nil {
		return nil, err
	}
	return parsed, nil
}

func (d *date) UnmarshalText(text []byte) error {
	if n, err := fmt.Sscanf(string(text), "%4d-%2d-%2d", &d.year, &d.month, &d.day); err == nil || n == 1 && len(text) == 4 {
		return nil
	}
	return fmt.Errorf("%q is neither a day (1810-03-01) nor a year (1810)", text)
}
