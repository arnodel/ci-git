package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
)

// A new file with less than this share of the existing entries is probably incomplete.
const minKeptShare = 0.8

// checkSize guards against replacing good data with an empty or partial response.
func checkSize(path string, count, existing int, force bool) error {
	if count == 0 {
		return fmt.Errorf("no results: %s left unchanged", path)
	}
	if !force && float64(count) < minKeptShare*float64(existing) {
		return fmt.Errorf("only %d entries, down from %d: %s left unchanged (use -force to save anyway)", count, existing, path)
	}
	return nil
}

// loadExisting reads a data file into v, which is left as is if there is no such file.
func loadExisting(path string, v any) error {
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, v); err != nil {
		return fmt.Errorf("reading the existing %s: %w", path, err)
	}
	return nil
}

// saveJSON writes to a temporary file first, so that a failure cannot damage the existing one.
func saveJSON(path string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return replaceFile(path, data)
}

// saveCompactJSON is for long lists of numbers.
func saveCompactJSON(path string, v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return replaceFile(path, data)
}

func replaceFile(path string, data []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
