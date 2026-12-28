package main

import (
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// Bio is the beginning of a Wikipedia article. It comes with the app, to be readable offline.
type Bio struct {
	Text  string `json:"text"`
	Image string `json:"image,omitempty"`
}

type wikipediaRename struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type wikipediaPage struct {
	Title     string `json:"title"`
	Extract   string `json:"extract"`
	Thumbnail struct {
		Source string `json:"source"`
	} `json:"thumbnail"`
}

type wikipediaResponse struct {
	Query struct {
		Normalized []wikipediaRename `json:"normalized"`
		Redirects  []wikipediaRename `json:"redirects"`
		Pages      []wikipediaPage   `json:"pages"`
	} `json:"query"`
}

// Wikipedia soon refuses to answer those who send many requests, so ask for as many articles at
// once as it allows.
const (
	biosPerRequest = 20
	bioPause       = 6 * time.Second // between two requests
	bioRetryPause  = time.Minute
	bioAttempts    = 4
	bioImageWidth  = "330" // pixels
)

func biosFile(lang string) string { return fmt.Sprintf("bios-%s.json", lang) }

func (g Grave) wikipediaTitle(lang string) string {
	if lang == "fr" {
		return g.WikiFr
	}
	return g.WikiEn
}

func generateBios(force bool) error {
	var graves []Grave
	if err := loadExisting(gravesFile, &graves); err != nil {
		return err
	}
	for _, lang := range []string{"fr", "en"} {
		if err := generateBiosIn(lang, graves, force); err != nil {
			return err
		}
	}
	return nil
}

func generateBiosIn(lang string, graves []Grave, force bool) error {
	log.Printf("Reading the biographies on %s.wikipedia.org...", lang)
	graves = slices.DeleteFunc(slices.Clone(graves), func(g Grave) bool { return g.wikipediaTitle(lang) == "" })
	bios := make(map[string]Bio)
	for batch := range slices.Chunk(graves, biosPerRequest) {
		var titles []string
		for _, grave := range batch {
			titles = append(titles, grave.wikipediaTitle(lang))
		}
		response, err := fetchArticles(lang, titles)
		if err != nil {
			return err
		}
		found := response.biosByTitle(titles)
		for _, grave := range batch {
			if bio, ok := found[grave.wikipediaTitle(lang)]; ok {
				bios[grave.ID] = bio
			} else {
				log.Printf("Nothing about %q in %s.", grave.wikipediaTitle(lang), lang)
			}
		}
		time.Sleep(bioPause)
	}

	path := biosFile(lang)
	var existing map[string]Bio
	if err := loadExisting(path, &existing); err != nil {
		return err
	}
	if err := checkSize(path, len(bios), len(existing), force); err != nil {
		return err
	}
	if err := saveJSON(path, bios); err != nil {
		return err
	}
	log.Printf("Saved %d biographies to %s.", len(bios), path)
	return nil
}

// fetchArticles waits and tries again when Wikipedia is busy, or finds us too hasty.
func fetchArticles(lang string, titles []string) (wikipediaResponse, error) {
	address := fmt.Sprintf("https://%s.wikipedia.org/w/api.php?%s", lang, url.Values{
		"action": {"query"}, "format": {"json"}, "formatversion": {"2"}, "redirects": {"1"},
		"prop":    {"extracts|pageimages"},
		"exintro": {"1"}, "explaintext": {"1"}, "exlimit": {"max"},
		"piprop": {"thumbnail"}, "pithumbsize": {bioImageWidth}, "pilimit": {"max"},
		"titles": {strings.Join(titles, "|")},
	}.Encode())
	for attempt := 1; ; attempt++ {
		var response wikipediaResponse
		req, err := http.NewRequest(http.MethodGet, address, nil)
		if err != nil {
			return response, err
		}
		err = fetchJSON(req, &response)
		var status *statusError
		isBusy := errors.As(err, &status) && (status.code == http.StatusTooManyRequests || status.code >= 500)
		if !isBusy || attempt == bioAttempts {
			return response, err
		}
		log.Printf("%s.wikipedia.org is busy, trying again in %s.", lang, bioRetryPause)
		time.Sleep(bioRetryPause)
	}
}

// biosByTitle finds the articles by the titles we asked for, which are not always their own.
func (r wikipediaResponse) biosByTitle(titles []string) map[string]Bio {
	pages := make(map[string]wikipediaPage)
	for _, page := range r.Query.Pages {
		pages[page.Title] = page
	}
	bios := make(map[string]Bio)
	for _, title := range titles {
		current := title
		for _, rename := range slices.Concat(r.Query.Normalized, r.Query.Redirects) {
			if rename.From == current {
				current = rename.To
			}
		}
		if bio := newBio(pages[current]); bio.Text != "" {
			bios[title] = bio
		}
	}
	return bios
}

func newBio(page wikipediaPage) Bio {
	image, _, _ := strings.Cut(page.Thumbnail.Source, "?") // without the tracking parameters
	return Bio{Text: summaryOf(page.Extract), Image: image}
}

var spaces = regexp.MustCompile(`[ \t]+`)

// summaryOf returns the first paragraph of an article without its long parentheses: they contain
// the pronunciation, and the dates that we already show.
func summaryOf(extract string) string {
	text := ""
	for line := range strings.Lines(extract) {
		text = strings.Trim(text+" "+line, invisible)
		// Some articles have line breaks in the middle of a sentence.
		if last, _ := utf8.DecodeLastRuneInString(text); text != "" && strings.ContainsRune(".!?…»”\")", last) {
			break
		}
	}
	return removeParentheses(text)
}

const invisible = " \t\n\u00a0\u200b"

// removeParentheses keeps those of a single word, like "Melbourne (Floride)".
func removeParentheses(text string) string {
	var kept strings.Builder
	depth, start := 0, 0
	for i, char := range text {
		switch {
		case char == '(':
			if depth == 0 {
				kept.WriteString(text[start:i])
				start = i
			}
			depth++
		case char == ')' && depth > 0:
			depth--
			if depth == 0 {
				if group := text[start : i+1]; group != "()" && !strings.ContainsAny(group, " \u00a0") {
					kept.WriteString(group)
				}
				start = i + 1
			}
		}
	}
	kept.WriteString(text[start:])
	cleaned := spaces.ReplaceAllString(kept.String(), " ")
	return strings.TrimSpace(strings.NewReplacer(" ,", ",", " .", ".").Replace(cleaned))
}
