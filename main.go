package main

import (
	"fmt"
	"log"
	"os"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Println("Usage: go run . <graves|paths>")
		os.Exit(1)
	}

	switch os.Args[1] {
	case "graves":
		generateGraves()
	case "paths":
		generatePaths()
	default:
		log.Fatalf("Unknown command %q (expected graves or paths)", os.Args[1])
	}
}
