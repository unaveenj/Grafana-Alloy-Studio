//go:build !js

// alloy-syntax-cli: parse Alloy config from stdin, print canonical formatting
// to stdout. Exit 1 with diagnostics on stderr for invalid syntax.
// The same parser/printer pair is exported to the browser via wasm_main.go.
package main

import (
	"bytes"
	"fmt"
	"io"
	"os"

	"github.com/grafana/alloy/syntax/parser"
	"github.com/grafana/alloy/syntax/printer"
)

func main() {
	src, _ := io.ReadAll(os.Stdin)
	f, err := parser.ParseFile("stdin.alloy", src)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	var buf bytes.Buffer
	if err := printer.Fprint(&buf, f); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	os.Stdout.Write(buf.Bytes())
}
