//go:build js && wasm

// WASM entrypoint: exposes alloyParse(src) -> {ok, formatted|error} to JS.
package main

import (
	"bytes"
	"syscall/js"

	"github.com/grafana/alloy/syntax/parser"
	"github.com/grafana/alloy/syntax/printer"
)

func alloyParse(_ js.Value, args []js.Value) any {
	src := []byte(args[0].String())
	f, err := parser.ParseFile("config.alloy", src)
	if err != nil {
		return map[string]any{"ok": false, "error": err.Error()}
	}
	var buf bytes.Buffer
	if err := printer.Fprint(&buf, f); err != nil {
		return map[string]any{"ok": false, "error": err.Error()}
	}
	return map[string]any{"ok": true, "formatted": buf.String()}
}

func main() {
	js.Global().Set("alloyParse", js.FuncOf(alloyParse))
	select {} // keep runtime alive
}
