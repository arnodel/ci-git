package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

const userAgent = "PereLachaiseBot/2.0"

// Longer than the 90s that Overpass is given to run the slowest query.
var httpClient = &http.Client{Timeout: 2 * time.Minute}

type statusError struct {
	code    int
	message string
}

func (e *statusError) Error() string { return e.message }

// fetchJSON sends the request and decodes the JSON response into result.
func fetchJSON(req *http.Request, result any) error {
	req.Header.Set("User-Agent", userAgent)

	resp, err := httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1000))
		return &statusError{resp.StatusCode, fmt.Sprintf("%s returned %s: %s", req.URL.Host, resp.Status, body)}
	}
	if err := json.NewDecoder(resp.Body).Decode(result); err != nil {
		return fmt.Errorf("decoding the response from %s: %w", req.URL.Host, err)
	}
	return nil
}
