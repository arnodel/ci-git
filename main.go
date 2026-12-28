// Command ci-git regenerates the app's data files from public sources.
package main

import (
	"flag"
	"fmt"
	"log"
	"os"
)

func main() {
	force := flag.Bool("force", false, "save the result even if it is much smaller than the existing file")
	flag.Usage = func() {
		fmt.Fprintln(os.Stderr, "Usage: go run . [-force] <graves|paths|map|bios>")
		flag.PrintDefaults()
	}
	flag.Parse()

	var err error
	switch flag.Arg(0) {
	case "graves":
		err = generateGraves(*force)
	case "paths":
		err = generatePaths(*force)
	case "map":
		err = generateMap(*force)
	case "bios":
		err = generateBios(*force)
	default:
		flag.Usage()
		os.Exit(2)
	}
	if err != nil {
		log.Fatal(err)
	}
}
